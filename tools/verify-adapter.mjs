// 适配包无头手机验收：node tools/verify-adapter.mjs <目录> [平台名]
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
  else {
    try { ({ chromium } = require('playwright')); }
    catch (e2) {
      console.error('需要 Playwright：请设置 PLAYWRIGHT_PATH 指向 playwright 模块目录');
      process.exit(2);
    }
  }
}

const DIR = path.resolve(process.argv[2] || '.');
const NAME = process.argv[3] || path.basename(DIR);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'publish', 'verify');
fs.mkdirSync(OUT, { recursive: true });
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
const allErrors = [];
for (const [w, h] of [[390, 844], [320, 568]]) {
  const label = `${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(`http://127.0.0.1:${port}/`) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  const check = (cond, msg, detail = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} [${NAME} ${label}] ${msg}${cond ? '' : ' — ' + detail}`);
    if (!cond) ok = false;
  };
  const state = () => page.evaluate(() => {
    const n = window.__nianlun; const g = n.game;
    return {
      mode: n.mode, overlay: n.overlay, state: g.state, score: g.score, locked: g.lockedCount,
      active: g.active ? { type: g.active.type, x: g.active.x, y: g.active.y } : null,
      showcase: n.showcase, ready: n.ready,
      scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
      cell: n.layout.cell,
    };
  });

  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  let s = await state();
  check(s.ready && s.mode === 'idle' && s.overlay === 'start', '启动完成并显示开始页', JSON.stringify(s));
  check(s.scrollW <= w && s.scrollH <= h, '无页面滚动/溢出', JSON.stringify({ sw: s.scrollW, sh: s.scrollH }));
  const splashGone = await page.evaluate(() => !document.getElementById('bootSplash'));
  check(splashGone, '静态首屏在启动后移除');
  const art = await page.evaluate(() => ({
    tiles: document.querySelector('#sheet .sheet-art img') ? 1 : 0,
    bgLoaded: Object.keys(window.__ASSETS__ || {}).length,
    boardTop: document.getElementById('board').getBoundingClientRect().top,
    boardBottom: document.getElementById('board').getBoundingClientRect().bottom,
  }));
  check(art.bgLoaded >= 42 && art.boardBottom <= h + 1 && art.boardTop >= 0, '素材就绪且棋盘完整可见', JSON.stringify(art));
  await page.screenshot({ path: path.join(OUT, `${NAME}-${label}-start.png`) });

  // 开始游戏（首次进入教学 → 跳过教学进入首局）
  await page.locator('[data-action="start"]').click();
  await page.waitForTimeout(400);
  s = await state();
  check(s.mode === 'tutorial', '点击开始进入教学', JSON.stringify(s));
  await page.locator('#skipTutorial').click();
  await page.waitForTimeout(320);
  s = await state();
  check(s.mode === 'game' && s.overlay === null && s.state === 'playing' && s.active, '跳过教学进入对局', JSON.stringify(s));

  // 触控：左滑移动
  const box = await page.locator('#stage').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });
  const x0 = (await state()).active.x;
  await touch('touchStart', cx, cy);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', cx - i * 12, cy); await page.waitForTimeout(16); }
  await touch('touchEnd', 0, 0);
  await page.waitForTimeout(180);
  const x1 = (await state()).active.x;
  check(x1 < x0, `触控左滑移动骨牌（x ${x0} → ${x1}）`, `${x0}->${x1}`);
  // 旋转（键盘/按钮都可；用方向键确保确定性）
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(80);
  // 硬降
  await page.keyboard.press('Space');
  await page.waitForTimeout(350);
  s = await state();
  check(s.locked === 1 && s.active, '旋转 + 硬降落子成功', JSON.stringify(s));
  check(s.score >= 0, 'HUD 分数可用', String(s.score));
  await page.screenshot({ path: path.join(OUT, `${NAME}-${label}-game.png`) });

  // 合并 + 打分（使用调试盘面确定性触发 4+4）
  await page.evaluate(() => {
    const g = window.__nianlun.game;
    const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
    grid[0][0] = 4;
    g.debugSetGrid(grid);
    g.debugSetActive('T', [{ x: 0, y: 1, v: 4 }], 0, 1);
  });
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  s = await state();
  const merged = await page.evaluate(() => ({ v: window.__nianlun.game.grid[0][0], score: window.__nianlun.game.score }));
  check(merged.v === 8 && merged.score > 0, `同数合并翻倍并得分（${merged.v}, ${merged.score}）`, JSON.stringify(merged));

  // 满行开花（教学第 2 步同款确定性盘面）
  await page.evaluate(() => {
    const g = window.__nianlun.game;
    const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
    [2, 4, 2, 4, 2, 0].forEach((v, x) => { grid[0][x] = v; });
    g.debugSetGrid(grid);
    g.debugSetActive('I', [
      { x: 4, y: 3, v: 4 }, { x: 4, y: 4, v: 2 }, { x: 4, y: 5, v: 4 }, { x: 4, y: 6, v: 2 },
    ], 4, 5);
  });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(60);
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  const bloom = await page.evaluate(() => ({ blooms: window.__nianlun.game.lastResolve.bloomCount, seed: window.__nianlun.game.grid[0][1] }));
  check(bloom.blooms === 1 && bloom.seed === 4, `满行开花并保留种子（seed=${bloom.seed}）`, JSON.stringify(bloom));
  await page.screenshot({ path: path.join(OUT, `${NAME}-${label}-bloom.png`) });

  // 暂停 / 继续
  await page.locator('#pauseBtn').click();
  await page.waitForTimeout(200);
  s = await state();
  check(s.overlay === 'pause', '暂停弹层可打开', JSON.stringify(s));
  await page.locator('[data-action="resume"]').click();
  await page.waitForTimeout(180);
  s = await state();
  check(s.overlay === null && s.mode === 'game', '继续游戏恢复对局', JSON.stringify(s));

  // 2048 胜利 → 花树展示 → 千年轮结算
  await page.evaluate(() => {
    const g = window.__nianlun.game;
    const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
    grid[0][0] = 1024;
    g.debugSetGrid(grid);
    g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }], 0, 1);
    g.queue[0] = 'T';
  });
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  s = await state();
  check(s.showcase === true && s.overlay === null, '合成 2048 触发花树展示', JSON.stringify(s));
  await page.waitForTimeout(2600);
  s = await state();
  check(s.overlay === 'win' && s.showcase === false, '展示结束进入千年轮结算卡', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, `${NAME}-${label}-win.png`) });
  await page.locator('[data-action="endless"]').click();
  await page.waitForTimeout(220);
  s = await state();
  check(s.overlay === null && s.active, '继续无尽恢复对局', JSON.stringify(s));

  // 树眠结算 → 重开
  await page.evaluate(() => {
    const g = window.__nianlun.game;
    const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
    grid[10][2] = 2; grid[10][3] = 4;
    g.debugSetGrid(grid);
    g.queue[0] = 'O';
    g.debugSetActive('T', [{ x: 0, y: 0, v: 2 }], 0, 0);
  });
  await page.waitForTimeout(80);
  await page.keyboard.press('Space');
  await page.waitForTimeout(360);
  s = await state();
  check(s.state === 'over' && s.overlay === 'over', '出生位被占触发树眠结算', JSON.stringify(s));
  await page.screenshot({ path: path.join(OUT, `${NAME}-${label}-over.png`) });
  await page.locator('[data-action="restart"]').click();
  await page.waitForTimeout(260);
  s = await state();
  check(s.overlay === null && s.mode === 'game' && s.score === 0 && s.locked === 0 && s.state === 'playing', '再来一局状态归零', JSON.stringify(s));

  check(external.length === 0, '零外部网络请求', external.join(', '));
  check(errors.length === 0, '无控制台错误', errors.join(' | '));
  allErrors.push(...errors, ...external);
  await ctx.close();
}
await browser.close();
server.close();
console.log(ok && allErrors.length === 0 ? `ADAPTER OK: ${NAME}` : `ADAPTER FAILED: ${NAME}`);
process.exit(ok && allErrors.length === 0 ? 0 : 1);
