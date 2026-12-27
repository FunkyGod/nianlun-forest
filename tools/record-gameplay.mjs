// 录制 TapTap 开发者平台实机视频 v2：node tools/record-gameplay.mjs
// 输出：publish/taptap-platform/materials/gameplay-demo.mp4（780×1688，H.264，≥15s，≥10s 连续核心玩法）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')); }

const DIR = path.join(ROOT, 'publish', 'taptap-play');
const FRAMES = path.join(ROOT, 'publish', 'taptap-platform', 'video-frames');
const OUTDIR = path.join(ROOT, 'publish', 'taptap-platform', 'materials');
const FFMPEG = ['D:/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe', '/d/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe'].find((p) => fs.existsSync(p)) || 'ffmpeg';
fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(OUTDIR, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(DIR, p);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
await page.waitForTimeout(400);

// 直接进入详情页并点击实际开始按钮（不伪造画面）
await page.locator('[data-action="start"]').click(); // 首次 → 三步教学
await page.waitForTimeout(650);
await page.locator('#skipTutorial').click(); // 跳过教学 → 进入对局
await page.waitForTimeout(500);

const cdp = await ctx.newCDPSession(page);
const frames = [];
let recording = true;
const t0 = Date.now();
cdp.on('Page.screencastFrame', async (ev) => {
  if (recording) frames.push({ ts: Date.now() - t0, data: ev.data });
  try { await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch (e) { /* ignore */ }
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 1) 连续核心玩法 18s：移动 / 旋转 / 软降 / 硬降 / 暂存
const moves = [
  ['ArrowLeft', 'Space'], ['ArrowRight', 'ArrowUp', 'Space'], ['ArrowLeft', 'ArrowLeft', 'Space'],
  ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Space'], ['ArrowLeft', 'Space'], ['ArrowUp', 'ArrowRight', 'Space'],
  ['ArrowLeft', 'ArrowLeft', 'ArrowUp', 'Space'], ['ArrowRight', 'Space'], ['ArrowRight', 'ArrowRight', 'Space'],
  ['ArrowLeft', 'ArrowUp', 'Space'], ['ArrowRight', 'ArrowLeft', 'Space'], ['ArrowUp', 'ArrowUp', 'Space'],
  ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Space'], ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Space'],
  ['ArrowLeft', 'Space'], ['ArrowRight', 'ArrowUp', 'Space'], ['ArrowLeft', 'ArrowLeft', 'Space'],
  ['ArrowRight', 'ArrowRight', 'Space'], ['ArrowUp', 'ArrowLeft', 'Space'], ['ArrowLeft', 'Space'],
  ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Space'], ['ArrowLeft', 'Space'], ['ArrowUp', 'Space'],
  ['ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Space'],
  ['ArrowLeft', 'Space'], ['ArrowUp', 'ArrowRight', 'Space'], ['ArrowLeft', 'ArrowLeft', 'Space'],
  ['ArrowRight', 'ArrowUp', 'ArrowUp', 'Space'], ['ArrowLeft', 'Space'], ['ArrowRight', 'ArrowRight', 'Space'],
  ['ArrowLeft', 'ArrowUp', 'Space'], ['ArrowRight', 'Space'], ['ArrowLeft', 'ArrowLeft', 'ArrowUp', 'Space'],
  ['ArrowRight', 'ArrowRight', 'Space'], ['ArrowUp', 'Space'], ['ArrowLeft', 'Space'],
];
for (const seq of moves) {
  for (const key of seq) {
    await page.keyboard.press(key);
    await wait(70);
  }
  await wait(240);
}

// 2) 满行开花：教学第 2 步盘面（真实引擎渲染与动画）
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
await wait(200);
await page.keyboard.press('Space');
await wait(1700);

// 3) 合成 2048 → 花树展示（短暂）→ 千年轮结算卡
await page.evaluate(() => {
  const g = window.__nianlun.game;
  const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
  grid[0][0] = 1024;
  g.debugSetGrid(grid);
  g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }], 0, 1);
  g.queue[0] = 'T';
});
await wait(200);
await page.keyboard.press('Space');
await wait(2500);
await wait(900);

recording = false;
const total = Date.now() - t0;
try { await cdp.send('Page.stopScreencast'); } catch (e) { /* ignore */ }
const duration = total / 1000;
const outFps = 20;
const count = Math.floor(duration * outFps);
let fi = 0, written = 0;
for (let i = 0; i < count; i++) {
  const t = i * (1000 / outFps);
  while (fi + 1 < frames.length && frames[fi + 1].ts <= t) fi++;
  if (!frames.length) break;
  fs.writeFileSync(path.join(FRAMES, `f_${String(written).padStart(4, '0')}.jpg`), Buffer.from(frames[fi].data, 'base64'));
  written++;
}
console.log(`captured=${frames.length} sampled=${written} duration=${duration.toFixed(1)}s`);
const mp4 = path.join(OUTDIR, 'gameplay-demo.mp4');
execFileSync(FFMPEG, [
  '-y', '-framerate', String(outFps), '-i', path.join(FRAMES, 'f_%04d.jpg'),
  '-vf', 'scale=780:1688:flags=lanczos,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-movflags', '+faststart', '-r', '30',
  '-an', mp4,
], { stdio: 'ignore' });
console.log('video:', mp4, (fs.statSync(mp4).size / 1048576).toFixed(2) + ' MB');
await browser.close();
server.close();
