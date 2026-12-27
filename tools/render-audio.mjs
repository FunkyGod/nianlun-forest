// 离线渲染程序化音效为音频文件（供抖音小站适配版播放，避免运行时合成）
// 运行：PLAYWRIGHT_PATH=... node tools/render-audio.mjs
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
const FFMPEG = ['D:/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe', '/d/Code/remotion/demo/node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe'].find((p) => fs.existsSync(p)) || 'ffmpeg';

const OUTWAV = path.join(ROOT, 'publish', 'douyin-audio-wav');
const OUTMP3 = path.join(ROOT, 'publish', 'common', 'audio');
fs.rmSync(OUTWAV, { recursive: true, force: true });
fs.mkdirSync(OUTWAV, { recursive: true });
fs.mkdirSync(OUTMP3, { recursive: true });

const MIME = { '.js': 'application/javascript; charset=utf-8', '.html': 'text/html' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/src/index.html`, { waitUntil: 'domcontentloaded' });
const sounds = await page.evaluate(async () => {
  const mod = await import('/src/audio/index.js');
  const ForestAudio = mod.ForestAudio;
  const SR = 44100;
  const defs = [
    ['button', 0.35, (a) => a.playButton()],
    ['lock', 0.7, (a) => a.playLock()],
    ['harddrop', 0.55, (a) => a.playHardDrop()],
    ['merge', 0.9, (a) => a.playMerge(16, 1, 0)],
    ['bloom', 1.8, (a) => a.playBloom(1)],
    ['hold', 0.9, (a) => a.playHold()],
    ['softdrop', 0.3, (a) => a.playSoftDrop()],
    ['milestone', 1.6, (a) => a.playMilestone(128)],
    ['win', 3.2, (a) => a.playVictory()],
    ['sleep', 3.2, (a) => a.playSleep()],
  ];
  const out = {};
  for (const [name, dur, fn] of defs) {
    const ctx = new OfflineAudioContext(1, Math.ceil(SR * dur), SR);
    const a = new ForestAudio({ context: ctx, autoUnlock: false, persist: false, settings: { music: 0, sfx: 1, mute: false } });
    try { fn(a); } catch (e) { console.warn(name, e); }
    const buf = await ctx.startRendering();
    const data = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    const scale = peak > 0.95 ? 0.95 / peak : 1;
    const bytes = new Uint8Array(44 + data.length * 2);
    const dv = new DataView(bytes.buffer);
    const wstr = (o, s) => { for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i); };
    wstr(0, 'RIFF'); dv.setUint32(4, 36 + data.length * 2, true); wstr(8, 'WAVEfmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, SR, true); dv.setUint32(28, SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    wstr(36, 'data'); dv.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i] * scale)) * 32767, true);
    let bin = ''; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    out[name] = btoa(bin);
  }
  return out;
});
for (const [name, b64] of Object.entries(sounds)) {
  const wav = path.join(OUTWAV, name + '.wav');
  fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
  const mp3 = path.join(OUTMP3, name + '.mp3');
  execFileSync(FFMPEG, ['-y', '-i', wav, '-ac', '1', '-ar', '44100', '-b:a', '64k', mp3], { stdio: 'ignore' });
  console.log(name, (fs.statSync(mp3).size / 1024).toFixed(1) + ' KB');
}
await browser.close();
server.close();
