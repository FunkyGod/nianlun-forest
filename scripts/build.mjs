// 单文件离线构建：迷你 ES Module 打包器 + CSS/美术素材内联 + dist/ + zip
// 运行：node scripts/build.mjs

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const ART_DIR = path.join(ROOT, 'public', 'assets', 'art');
const OUT_HTML = path.join(ROOT, 'nianlun-forest.html');
const DIST = path.join(ROOT, 'dist');
const ZIP_PATH = path.join(ROOT, 'nianlun-forest-h5.zip');

const ENTRY = 'main.js';

// ---------------- 迷你打包器 ----------------

function toPosix(p) { return p.split(path.sep).join('/'); }

function resolveImport(fromId, spec) {
  const baseDir = path.posix.dirname(fromId);
  let resolved = path.posix.normalize(path.posix.join(baseDir, spec));
  if (!resolved.endsWith('.js')) resolved += '.js';
  return resolved;
}

function transformModule(id, source) {
  let code = source;
  const imports = [];
  // import { a, b as c } from './x.js';
  code = code.replace(/^[ \t]*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/gm, (m, names, spec) => {
    const target = resolveImport(id, spec);
    const binding = names
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.replace(/\s+as\s+/, ': '))
      .join(', ');
    imports.push(target);
    return `const { ${binding} } = __require(${JSON.stringify(target)});`;
  });
  // export * from './x.js';
  code = code.replace(/^[ \t]*export\s*\*\s*from\s*['"]([^'"]+)['"]\s*;?/gm, (m, spec) => {
    const target = resolveImport(id, spec);
    imports.push(target);
    return `Object.assign(__exports, __require(${JSON.stringify(target)}));`;
  });
  // export { a, b };  (possibly multiline)
  code = code.replace(/^[ \t]*export\s*\{([\s\S]*?)\}\s*;?/gm, (m, names) => {
    const pairs = names
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const mm = s.match(/^(\w+)\s+as\s+(\w+)$/);
        return mm ? `${mm[2]}: ${mm[1]}` : s;
      })
      .join(', ');
    return `Object.assign(__exports, { ${pairs} });`;
  });
  // export default <expr>;
  code = code.replace(/^[ \t]*export\s+default\s+([^;]+);/gm, (m, expr) => `Object.assign(__exports, { default: ${expr} });`);
  // export class / function / const / let / var
  const exportedNames = [];
  code = code.replace(/^[ \t]*export\s+(class|function\*?|async\s+function|const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (m, kind, name) => {
    exportedNames.push(name);
    return `${kind} ${name}`;
  });
  // 兼容 export async function（上面 async function 已被 kind 捕获）
  if (exportedNames.length) {
    code += `\nObject.assign(__exports, { ${exportedNames.join(', ')} });\n`;
  }
  return { code, imports };
}

function collectModules(entryId) {
  const modules = new Map();
  const visiting = new Set();
  function visit(id) {
    if (modules.has(id)) return;
    if (visiting.has(id)) return;
    visiting.add(id);
    const file = path.join(SRC, ...id.split('/'));
    if (!fs.existsSync(file)) throw new Error(`Module not found: ${id} (${file})`);
    const source = fs.readFileSync(file, 'utf8');
    const { code, imports } = transformModule(id, source);
    for (const imp of imports) visit(imp);
    modules.set(id, code);
  }
  visit(entryId);
  return modules;
}

function buildBundle() {
  const modules = collectModules(ENTRY);
  let out = '';
  for (const [id, code] of modules) {
    out += `__modules[${JSON.stringify(id)}] = function(__require, __exports) {\n${code}\n};\n`;
  }
  return `(function () {\n'use strict';\nconst __modules = {};\n${out}const __cache = {};\nfunction __require(id) {\n  if (__cache[id]) return __cache[id];\n  const fn = __modules[id];\n  if (!fn) throw new Error('module missing: ' + id);\n  const exports = {};\n  __cache[id] = exports;\n  fn(__require, exports);\n  return exports;\n}\n__require(${JSON.stringify(ENTRY)});\n})();`;
}

// ---------------- 素材内联 ----------------

const MIME = {
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};

function collectAssets(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const full = path.join(d, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full);
      else {
        const ext = path.extname(name).toLowerCase();
        if (!MIME[ext] || ext === '.json') continue;
        const key = toPosix(path.relative(ART_DIR, full));
        out[key] = `data:${MIME[ext]};base64,${fs.readFileSync(full).toString('base64')}`;
      }
    }
  };
  walk(dir);
  return out;
}

// ---------------- 极简 ZIP 写入（deflate） ----------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const content = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const compressed = zlib.deflateRawSync(content, { level: 9 });
    const crc = crc32(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8
    local.writeUInt16LE(8, 8);      // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, compressed);
    central.push({ nameBuf, crc, csize: compressed.length, usize: content.length, offset });
    offset += 30 + nameBuf.length + compressed.length;
  }
  const centralChunks = [];
  let centralSize = 0;
  for (const e of central) {
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(0x031e, 4); // version made by (unix)
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12);
    c.writeUInt16LE(0, 14);
    c.writeUInt32LE(e.crc, 16);
    c.writeUInt32LE(e.csize, 20);
    c.writeUInt32LE(e.usize, 24);
    c.writeUInt16LE(e.nameBuf.length, 28);
    c.writeUInt16LE(0, 30);
    c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34);
    c.writeUInt16LE(0, 36);
    c.writeUInt32LE(0, 38);
    c.writeUInt32LE(e.offset, 42);
    centralChunks.push(c, e.nameBuf);
    centralSize += 46 + e.nameBuf.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, ...centralChunks, end]);
}

// ---------------- 主流程 ----------------

function main() {
  const t0 = Date.now();
  const bundle = buildBundle();
  const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');
  const assets = collectAssets(ART_DIR);
  let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');

  const styleTag = `<style>\n${css}\n</style>`;
  const assetsTag = `<script>\nwindow.__ASSETS__ = ${JSON.stringify(assets)};\n</script>`;
  const bundleTag = `<script>\n${bundle}\n</script>`;

  if (!html.includes('<link rel="stylesheet" href="./styles.css">')) throw new Error('index.html 缺少 styles.css 链接');
  if (!html.includes('<script type="module" src="./main.js"></script>')) throw new Error('index.html 缺少 main.js 入口');
  html = html.replace('<link rel="stylesheet" href="./styles.css">', styleTag);
  html = html.replace('<script type="module" src="./main.js"></script>', `${assetsTag}\n${bundleTag}`);

  // 单文件离线版
  fs.writeFileSync(OUT_HTML, html, 'utf8');

  // dist/
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(DIST, 'nianlun-forest.html'), html, 'utf8');
  // dist 附多文件资源（供需要拆分部署时使用；index.html 本身已完全自包含）
  const distAssets = path.join(DIST, 'assets', 'art');
  fs.mkdirSync(distAssets, { recursive: true });
  if (fs.existsSync(ART_DIR)) {
    const copyDir = (from, to) => {
      fs.mkdirSync(to, { recursive: true });
      for (const name of fs.readdirSync(from)) {
        const f = path.join(from, name);
        const t = path.join(to, name);
        if (fs.statSync(f).isDirectory()) copyDir(f, t);
        else fs.copyFileSync(f, t);
      }
    };
    copyDir(ART_DIR, distAssets);
  }

  // zip
  const entries = [{ name: 'index.html', data: html }];
  for (const extra of ['README.md', 'docs/ACCEPTANCE.md']) {
    const f = path.join(ROOT, extra);
    if (fs.existsSync(f)) entries.push({ name: extra, data: fs.readFileSync(f) });
  }
  const zip = makeZip(entries);
  fs.writeFileSync(ZIP_PATH, zip);

  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  console.log(`[build] bundle modules: ${collectModules(ENTRY).size}`);
  console.log(`[build] assets inlined: ${Object.keys(assets).length} (${kb(JSON.stringify(assets).length)} base64)`);
  console.log(`[build] ${path.relative(ROOT, OUT_HTML)}: ${kb(Buffer.byteLength(html))}`);
  console.log(`[build] dist/index.html: ${kb(Buffer.byteLength(html))}`);
  console.log(`[build] nianlun-forest-h5.zip: ${kb(zip.length)}`);
  console.log(`[build] done in ${Date.now() - t0} ms`);
}

main();
