// 录制 TapTap 开发者平台实机视频 v3：node tools/record-gameplay.mjs
// 输出：publish/taptap-platform/materials/gameplay-demo.mp4（780×1688，H.264，约 30s，全程连续真实对局）
// 说明：用固定种子直接进入真实对局，自动规划器只决定按键（旋转/平移/硬降），画面 100% 真实游戏，
// 不包含开始菜单、教学、浏览器 UI 或树眠结算界面；全程持续落子、合并、开满行、得分。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { planMove } from './gameplay-bot.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')); }

const SEED = Number(process.env.RECORD_SEED || 4);
const TARGET_SECONDS = Number(process.env.RECORD_SECONDS || 30.8);
const DIR = path.join(ROOT, 'publish', 'taptap-play');
const FRAMES = path.join(ROOT, 'publish', 'taptap-platform', 'video-frames');
const OUTDIR = path.join(ROOT, 'publish', 'taptap-platform', 'materials');
const LOGFILE = path.join(ROOT, 'publish', 'taptap-platform', 'video-record-log.json');
const FFMPEG = ['D:/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe', 'D:/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe'].find((p) => fs.existsSync(p)) || 'ffmpeg';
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
// 使用真实 GPU 渲染（本机无头 Chrome 可硬件加速 ~60fps；swiftshader 仅 ~10fps 会明显卡顿）
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
// 固定种子 + skipintro=1：直接进入真实对局（跳过开始页和教学），保证录屏从第一帧就是游玩画面
await page.goto(`http://127.0.0.1:${port}/index.html?seed=${SEED}&skipintro=1`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
await page.waitForTimeout(700);

const readState = () => page.evaluate(() => {
  const g = window.__nianlun.game;
  return {
    grid: g.grid,
    active: g.active ? { type: g.active.type, x: g.active.x, y: g.active.y, rot: g.active.rot, cells: g.active.cells } : null,
    queue: g.queue, bag: g.bag, hold: g.hold, holdUsed: g.holdUsed,
    level: g.level, lockedCount: g.lockedCount, state: g.state, winPending: g.winPending,
    slowStart: !!g.opts.slowStart, score: g.score, maxTile: g.maxTile, bloomCount: g.bloomCount, top: g.topRow(),
    overlay: window.__nianlun.overlay, mode: window.__nianlun.mode,
  };
});
const init = await readState();
if (init.mode !== 'game' || init.state !== 'playing' || init.overlay !== null) {
  throw new Error(`unexpected init state: ${JSON.stringify({ mode: init.mode, state: init.state, overlay: init.overlay })}`);
}

const cdp = await ctx.newCDPSession(page);
const frames = [];
let recording = true;
const t0 = Date.now();
cdp.on('Page.screencastFrame', async (ev) => {
  if (recording) {
    const ts = Date.now() - t0;
    // 限制源帧约 33fps（60fps 渲染下按时间抽稀，控制内存并保持流畅）
    if (!frames.length || ts - frames[frames.length - 1].ts >= 29) frames.push({ ts, data: ev.data });
  }
  try { await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch (e) { /* ignore */ }
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1, maxWidth: 780, maxHeight: 1688 });
const wait = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

const log = [];
let endedBy = 'target';
while (true) {
  const elapsed = Date.now() - t0;
  if (elapsed >= TARGET_SECONDS * 1000) break;
  const st = await readState();
  if (st.state !== 'playing' || st.winPending || st.overlay !== null || !st.active) { endedBy = `state:${st.state}/overlay:${st.overlay}`; break; }
  const plan = planMove(st);
  if (!plan) { endedBy = 'no-plan'; break; }
  const pieceType = st.active.type;
  const pieceStart = Date.now();
  // 旋转（可见的逐次旋转）
  for (let r = 0; r < plan.rot; r++) { await page.keyboard.press('ArrowUp'); await wait(125); }
  // 左右平移（可见的滑动）
  const dir = plan.dx > 0 ? 'ArrowRight' : 'ArrowLeft';
  for (let m = 0; m < Math.abs(plan.dx); m++) { await page.keyboard.press(dir); await wait(110); }
  // 硬降前稍作停顿，让落点预览（幽灵块）清晰可见
  await wait(pieceStart + 680 - Date.now());
  await page.keyboard.press(' ');
  // 控制节奏：每块约 1.05~1.15s，留出落子/合并/开花动画时间
  const after = await readState();
  const lockedAt = Date.now();
  log.push({
    t: +((lockedAt - t0) / 1000).toFixed(2),
    lock: after.lockedCount,
    piece: pieceType,
    rot: plan.rot,
    dx: plan.dx,
    score: after.score,
    maxTile: after.maxTile,
    blooms: after.bloomCount,
    top: after.top,
    state: after.state,
  });
  console.log(`[${((lockedAt - t0) / 1000).toFixed(1)}s] lock#${after.lockedCount} ${pieceType} rot${plan.rot} dx${plan.dx} score=${after.score} max=${after.maxTile} blooms=${after.bloomCount} top=${after.top} state=${after.state}`);
  const pieceEnd = Math.max(pieceStart + 1080, lockedAt + 420);
  await wait(pieceEnd - Date.now());
  if (after.state !== 'playing' || after.winPending) { endedBy = `late-state:${after.state}`; break; }
}
// 让最后一帧动画再稳定少量时间后停止
await wait(160);
recording = false;
const total = Date.now() - t0;
try { await cdp.send('Page.stopScreencast'); } catch (e) { /* ignore */ }
console.log(`captured=${frames.length} duration=${(total / 1000).toFixed(2)}s endedBy=${endedBy} locks=${log.length}`);

const duration = total / 1000;
const outFps = 30;
const count = Math.floor(duration * outFps);
let fi = 0, written = 0;
for (let i = 0; i < count; i++) {
  const t = i * (1000 / outFps);
  while (fi + 1 < frames.length && frames[fi + 1].ts <= t) fi++;
  if (!frames.length) break;
  fs.writeFileSync(path.join(FRAMES, `f_${String(written).padStart(4, '0')}.jpg`), Buffer.from(frames[fi].data, 'base64'));
  written++;
}
const mp4 = path.join(OUTDIR, 'gameplay-demo.mp4');
execFileSync(FFMPEG, [
  '-y', '-framerate', String(outFps), '-i', path.join(FRAMES, 'f_%04d.jpg'),
  '-vf', 'scale=780:1688:flags=lanczos,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-movflags', '+faststart', '-r', String(outFps),
  '-an', mp4,
], { stdio: 'ignore' });
const stat = fs.statSync(mp4);
const summary = {
  seed: SEED, recordedAt: new Date().toISOString(), durationSec: +(total / 1000).toFixed(2),
  sampledFrames: written, outputFps: outFps, outBytes: stat.size,
  endedBy, locks: log.length,
  finalState: log.length ? log[log.length - 1] : null,
  firstLockAt: log.length ? log[0].t : null,
  lastLockAt: log.length ? log[log.length - 1].t : null,
  bloomLocks: log.filter((x, i) => x.blooms > (i ? log[i - 1].blooms : 0)).map((x) => ({ t: x.t, lock: x.lock, blooms: x.blooms })),
  log,
};
fs.writeFileSync(LOGFILE, JSON.stringify(summary, null, 2));
console.log('video:', mp4, (stat.size / 1048576).toFixed(2) + ' MB', 'log:', LOGFILE);
await browser.close();
server.close();
