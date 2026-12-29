// 本地无头验证 TapTap 开发者平台 H5 激励视频入口：无 SDK 降级 / 模拟 SDK 发奖与失败降级
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) {
  const cand = process.env.PLAYWRIGHT_PATH;
  if (cand) ({ chromium } = require(cand));
  else { console.error('需要 Playwright：请设置 PLAYWRIGHT_PATH'); process.exit(2); }
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DIR = path.join(ROOT, 'publish', 'taptap-platform-h5');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2',
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(DIR, p);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});

let ok = true;
const check = (cond, msg, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} [tap-ad] ${msg}${cond ? '' : ' — ' + detail}`);
  if (!cond) ok = false;
};
const MOCK_SDK = `
window.__adMock = { createCalls: [], loadCalls: 0, showCalls: 0, closeCb: null, errorCb: null, opts: null };
window.tap = {
  createRewardedVideoAd: function (opts) {
    window.__adMock.createCalls.push(opts);
    window.__adMock.opts = opts;
    return {
      onLoad: function () {},
      onError: function (cb) { window.__adMock.errorCb = cb; },
      onClose: function (cb) { window.__adMock.closeCb = cb; },
      load: function () { window.__adMock.loadCalls++; return Promise.resolve(); },
      show: function () { window.__adMock.showCalls++; return Promise.resolve(); },
      destroy: function () {}
    };
  }
};
`;

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  if (opts.mock) await page.addInitScript(MOCK_SDK);
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}

// 1) 无 SDK：入口不出现，原流程正常
{
  const { ctx, page, errors } = await newPage();
  const info = await page.evaluate(() => ({
    sdk: window.__nianlunTapAd.sdkAvailable(),
    slot: !!document.querySelector('.tap-ad-slot'),
    overlay: window.__nianlun.overlay,
  }));
  check(info.sdk === false && info.slot === false, '无 SDK：广告入口不显示', JSON.stringify(info));
  await page.locator('[data-action="start"]').click();
  await page.waitForTimeout(300);
  await page.locator('#skipTutorial').click();
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({ mode: window.__nianlun.mode, overlay: window.__nianlun.overlay, state: window.__nianlun.game.state }));
  check(st.mode === 'game' && st.overlay === null && st.state === 'playing', '无 SDK：开始→跳过教学→对局正常', JSON.stringify(st));
  check(errors.length === 0, '无 SDK：无控制台错误', errors.join('; '));
  await ctx.close();
}

// 2) 模拟 SDK：不自动弹；取消不发奖；看完发奖并每日限一次；刷新持久化
{
  const { ctx, page, errors } = await newPage({ mock: true });
  let info = await page.evaluate(() => ({
    sdk: window.__nianlunTapAd.sdkAvailable(),
    creates: window.__adMock.createCalls.length,
    loads: window.__adMock.loadCalls,
    shows: window.__adMock.showCalls,
    btn: !!document.querySelector('[data-tap-ad-claim]'),
  }));
  check(info.sdk && info.btn && info.creates === 0 && info.loads === 0 && info.shows === 0,
    '模拟 SDK：入口可见且启动不自动创建/加载/展示广告', JSON.stringify(info));
  await page.locator('[data-tap-ad-claim]').click();
  await page.waitForTimeout(200);
  info = await page.evaluate(() => ({
    creates: window.__adMock.createCalls.length, loads: window.__adMock.loadCalls, shows: window.__adMock.showCalls,
    opts: window.__adMock.opts, stamps: window.__nianlunTapAd.state().stamps,
  }));
  check(info.creates === 1 && info.loads === 1 && info.shows === 1 && info.opts && info.opts.adUnitId === '1065042' && info.adTag !== 0,
    '点击后按官方先 load 再 show，使用广告位 1065042', JSON.stringify(info));
  // 提前关闭：不发奖
  await page.evaluate(() => window.__adMock.closeCb({ isEnded: false }));
  await page.waitForTimeout(250);
  let st = await page.evaluate(() => ({ ad: window.__nianlunTapAd.state(), claimed: window.__nianlunTapAd.claimedToday(), btn: !!document.querySelector('[data-tap-ad-claim]'), toast: document.getElementById('toast').textContent }));
  check(st.ad.stamps === 0 && st.claimed === false && st.btn === true && /未看完/.test(st.toast),
    '提前关闭：不发奖且入口仍可再试', JSON.stringify(st));
  // 再次点击并看完：发奖
  await page.locator('[data-tap-ad-claim]').click();
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__adMock.closeCb({ isEnded: true }));
  await page.waitForTimeout(300);
  st = await page.evaluate(() => ({ ad: window.__nianlunTapAd.state(), claimed: window.__nianlunTapAd.claimedToday(), btn: !!document.querySelector('[data-tap-ad-claim]'), text: document.querySelector('.tap-ad-slot') ? document.querySelector('.tap-ad-slot').textContent : '' }));
  check(st.claimed === true && st.ad.stamps === 1 && st.btn === false && /已领取/.test(st.text) && /×1/.test(st.text),
    '完整观看：发放 1 枚年轮印记并标记今日已领取', JSON.stringify(st));
  // 刷新：持久化，仍不自动弹广告
  const before = await page.evaluate(() => window.__adMock.showCalls);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  st = await page.evaluate(() => ({ ad: window.__nianlunTapAd.state(), btn: !!document.querySelector('[data-tap-ad-claim]'), text: document.querySelector('.tap-ad-slot') ? document.querySelector('.tap-ad-slot').textContent : '', shows: window.__adMock.showCalls }));
  check(st.ad.stamps === 1 && st.btn === false && /今日林礼已领取/.test(st.text) && st.shows === 0,
    '刷新后保持今日已领取，且不自动弹广告', JSON.stringify(st));
  check(errors.length === 0, '模拟 SDK：无控制台错误', errors.join('; '));
  await ctx.close();
}

// 3) 模拟 SDK 报错：友好降级，不发奖，原流程不受影响
{
  const { ctx, page, errors } = await newPage({ mock: true });
  await page.locator('[data-tap-ad-claim]').click();
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__adMock.errorCb({ errno: -1, errCode: 1004, errMsg: 'no fill' }));
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({
    ad: window.__nianlunTapAd.state(), claimed: window.__nianlunTapAd.claimedToday(),
    toast: document.getElementById('toast').textContent, btn: !!document.querySelector('[data-tap-ad-claim]'),
    overlay: window.__nianlun.overlay,
  }));
  check(st.ad.stamps === 0 && st.claimed === false && /1004/.test(st.toast) && st.btn === true && st.overlay === 'start',
    '广告错误 1004：优雅提示、不发奖、停留开始页', JSON.stringify(st));
  await page.locator('[data-action="start"]').click();
  await page.waitForTimeout(300);
  await page.locator('#skipTutorial').click();
  await page.waitForTimeout(300);
  const flow = await page.evaluate(() => ({ mode: window.__nianlun.mode, state: window.__nianlun.game.state, overlay: window.__nianlun.overlay }));
  check(flow.mode === 'game' && flow.state === 'playing' && flow.overlay === null, '广告报错后原流程正常进入对局', JSON.stringify(flow));
  check(errors.length === 0, '广告报错：无控制台错误', errors.join('; '));
  await ctx.close();
}

await browser.close();
server.close();
if (!ok) process.exit(1);
console.log('TAP AD VERIFY OK');
