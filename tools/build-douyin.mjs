// 构建抖音小站适配工程：node tools/build-douyin.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const TPL = path.join(ROOT, 'tools', 'douyin');
const OUT = path.join(ROOT, 'publish', 'douyin');
const COMMON = path.join(ROOT, 'publish', 'common');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const f = path.join(from, name), t = path.join(to, name);
    if (fs.statSync(f).isDirectory()) copyDir(f, t);
    else fs.copyFileSync(f, t);
  }
}

// 1) 引擎与渲染模块副本（去掉 canvas.style 赋值、替换 ctx.clip）
copyDir(path.join(SRC, 'core'), path.join(OUT, 'game', 'core'));
copyDir(path.join(SRC, 'render'), path.join(OUT, 'game', 'render'));
copyDir(path.join(SRC, 'ui'), path.join(OUT, 'game', 'ui'));
for (const rel of ['game/render/board.js', 'game/render/background.js']) {
  const p = path.join(OUT, rel);
  let s = fs.readFileSync(p, 'utf8');
  s = s.split('\n').filter((line) => !/this\.canvas\.style\.(width|height)\s*=/.test(line) && !/this\.frameCanvas\.style\.(width|height)\s*=/.test(line)).join('\n');
  if (rel.endsWith('board.js')) {
    s = s.replace(/ctx\.clip\(\);/g, 'void 0;');
    s = s.replace(/ctx\.fillRect\(0, 0, w, cell \* 2\.2\);/g, 'ctx.fillRect(inset * 0.5, inset * 0.5, w - inset, cell * 2.2);');
  }
  fs.writeFileSync(p, s);
}

// 2) 模板文件（main / ui / scenes / assets / audio / pointer / sdk / html / openplay）
for (const rel of ['main.js', 'ui.js', 'pointer-coordinates.js', 'index.html', 'openplay.json', 'douyin-interact-bridge-sdk.js']) {
  fs.copyFileSync(path.join(TPL, rel), path.join(OUT, rel));
}
copyDir(path.join(TPL, 'scenes'), path.join(OUT, 'scenes'));
copyDir(path.join(TPL, 'game'), path.join(OUT, 'game'));

// 3) 压缩素材 → assets/art（WebP），预渲染音频 → assets/audio
copyDir(path.join(COMMON, 'art'), path.join(OUT, 'assets', 'art'));
copyDir(path.join(COMMON, 'audio'), path.join(OUT, 'assets', 'audio'));

let files = 0, bytes = 0;
const walk = (d) => {
  for (const name of fs.readdirSync(d)) {
    const f = path.join(d, name);
    if (fs.statSync(f).isDirectory()) walk(f);
    else { files++; bytes += fs.statSync(f).size; }
  }
};
walk(OUT);
console.log(`[douyin] ${files} files, ${(bytes / 1024).toFixed(1)} KB -> ${OUT}`);
