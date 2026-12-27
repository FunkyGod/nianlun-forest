// 构建 Cloudflare Pages 静态站点：把单文件成品复制到 dist/pages/index.html
// 运行：node tools/build-pages.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(ROOT, 'nianlun-forest.html');
const out = path.join(ROOT, 'dist', 'pages');
if (!fs.existsSync(src)) {
  console.error('缺少 nianlun-forest.html，请先运行 node scripts/build.mjs');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(src, path.join(out, 'index.html'));
console.log(`[pages] dist/pages/index.html (${(fs.statSync(src).size / 1024).toFixed(1)} KB)`);
