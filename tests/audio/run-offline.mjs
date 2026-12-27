// 无依赖离线音频渲染测试：本地静态服务器 + 无头 Chrome + CDP，运行 offline-test.html 并提取 JSON 结果
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(root, urlPath);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const chrome = candidates.find((p) => fs.existsSync(p));
if (!chrome) { console.error('No Chrome/Edge found'); server.close(); process.exit(1); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nianlun-audio-'));
const pageArg = (process.argv.find((a) => a.startsWith('--page=')) || '--page=offline-test.html').slice(7);
const pageUrl = `http://127.0.0.1:${port}/tests/audio/${pageArg}`;
const args = [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--mute-audio',
  '--autoplay-policy=no-user-gesture-required',
  '--remote-debugging-port=0',
  '--user-data-dir=' + profile,
  pageUrl,
];

const child = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
let stderr = '';
child.stderr.on('data', (d) => (stderr += d));

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForDevtools() {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (fs.existsSync(portFile)) {
      const lines = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      if (lines[0]) return Number(lines[0]);
    }
    await sleep(100);
  }
  throw new Error('DevTools port not found: ' + stderr.slice(-500));
}

let exitCode = 0;
try {
  const dbgPort = await waitForDevtools();
  let target = null;
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes(pageArg)) || list.find((t) => t.type === 'page');
      if (target) break;
    } catch (_) {}
    await sleep(100);
  }
  if (!target) throw new Error('No page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let msgId = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const id = ++msgId;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  let result = null;
  const timeoutMs = Number((process.argv.find((a) => a.startsWith('--timeout=')) || '--timeout=90000').slice(10));
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const err = await evaluate('window.__ERROR__ || null');
    if (err) throw new Error('Page error: ' + err);
    result = await evaluate('window.__RESULT__ || null');
    if (result) break;
    await sleep(250);
  }
  if (!result) {
    const status = await evaluate('document.getElementById("out").textContent');
    throw new Error('Timeout. Last status: ' + String(status).slice(0, 500));
  }
  console.log(JSON.stringify(result, null, 2));
  if (process.argv.includes('--json-out')) {
    fs.writeFileSync(path.join(__dirname, 'offline-report.json'), JSON.stringify(result, null, 2));
  }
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
