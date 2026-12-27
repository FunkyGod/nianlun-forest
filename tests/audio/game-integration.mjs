// 与真实游戏页面的集成冒烟测试：加载 /src/index.html?skipintro=1，模拟手势解锁并执行操作，检查无报错且音频状态正常
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(root, urlPath);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find((p) => fs.existsSync(p));
if (!chrome) { console.error('No Chrome'); server.close(); process.exit(1); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nianlun-game-'));
const pageUrl = `http://127.0.0.1:${port}/src/index.html?skipintro=1`;
const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--window-size=390,844', '--remote-debugging-port=0', '--user-data-dir=' + profile, pageUrl], { stdio: ['ignore', 'ignore', 'pipe'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let exitCode = 0;
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  let dbgPort = 0;
  for (let i = 0; i < 100 && !dbgPort; i++) { if (fs.existsSync(portFile)) dbgPort = Number(fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/)[0]); if (!dbgPort) await sleep(100); }
  let target = null;
  for (let i = 0; i < 50 && !target; i++) { try { const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json(); target = list.find((t) => t.type === 'page'); } catch {} if (!target) await sleep(100); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const consoleErrors = []; const pageErrors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description || ''));
  };
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
  await send('Runtime.enable');
  for (let i = 0; i < 80; i++) { if (await evaluate('!!(window.__nianlun && window.__nianlun.ready)')) break; await sleep(100); }
  const R = {};
  R.ready = await evaluate('!!(window.__nianlun && window.__nianlun.ready)');
  await evaluate(`(() => { window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); })()`);
  await sleep(300);
  R.audioAfterGesture = await evaluate(`(() => { const a = window.__nianlun.audio; const s = a.getState ? a.getState() : { unlocked: a.unlocked, state: a.state }; return { unlocked: a.unlocked, state: a.state, ctxState: s.contextState, master: s.master, wind: s.windLevel }; })()`);
  R.overlay = await evaluate('window.__nianlun.overlay');
  R.mode = await evaluate('window.__nianlun.mode');
  // 如果仍在开始界面，点击开始
  if (await evaluate('window.__nianlun.overlay === "start"')) {
    await evaluate('window.__nianlun.actions.handleOverlayAction("start")');
    await sleep(300);
    if (await evaluate('window.__nianlun.mode === "tutorial"')) { await evaluate('window.__nianlun.actions.startNewGame()'); await sleep(200); }
  }
  R.modeAfterStart = await evaluate('window.__nianlun.mode');
  // 执行多次操作：移动/旋转/硬降/暂存
  await evaluate(`(async () => {
    const n = window.__nianlun;
    for (let i = 0; i < 12; i++) {
      n.actions.actMove(i % 2 ? 1 : -1);
      n.actions.actRotate();
      await new Promise(r => setTimeout(r, 60));
      n.actions.actHardDrop();
      await new Promise(r => setTimeout(r, 180));
    }
  })()`);
  await sleep(300);
  R.gameAfterActions = await evaluate(`(() => { const g = window.__nianlun.game; return { locked: g.lockedCount, state: g.state, maxTile: g.maxTile, score: g.score }; })()`);
  R.audioState = await evaluate(`(() => { const a = window.__nianlun.audio; return a.getState(); })()`);
  R.pauseTest = await evaluate(`(async () => { const a = window.__nianlun.audio; a.setPaused(true); await new Promise(r => setTimeout(r, 350)); const s1 = a.state; a.setPaused(false); await new Promise(r => setTimeout(r, 400)); const s2 = a.state; return { paused: s1, resumed: s2 }; })()`);
  R.consoleErrors = consoleErrors;
  R.pageErrors = pageErrors;
  console.log(JSON.stringify(R, null, 2));
  ws.close();
} catch (e) {
  console.error('FAILED:', e.message);
  exitCode = 1;
} finally {
  try { child.kill(); } catch {}
  server.close();
  await sleep(200);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(exitCode);
}
