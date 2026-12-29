// 构建多平台适配包（不修改根目录主版本与 dist/）：node tools/build-adapters.mjs
// 产物：publish/{taptap-play,xiaohongshu,bilibili-toy,taptap-platform,pages,common}
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const ART_DIR = path.join(ROOT, 'public', 'assets', 'art');
const PUB = path.join(ROOT, 'publish');

const ART_KEYS = [
  'tiles/2.png', 'tiles/4.png', 'tiles/8.png', 'tiles/16.png', 'tiles/32.png', 'tiles/64.png',
  'tiles/128.png', 'tiles/256.png', 'tiles/512.png', 'tiles/1024.png', 'tiles/2048.png', 'tiles/4096.png',
  'board/base.png', 'board/frame.png',
  'fx/bud.png', 'fx/seed.png', 'fx/petal.png', 'fx/leaf.png', 'fx/dust.png',
  'actors/sprout-idle.png', 'actors/sprout-cheer.png', 'actors/sprout-sleep.png', 'actors/bird.png',
  'bg/sky.webp', 'bg/forest.webp', 'bg/grass.webp',
  'bg/tree-0.webp', 'bg/tree-32.webp', 'bg/tree-128.webp', 'bg/tree-512.webp', 'bg/tree-2048.webp',
  'hud/pause.png', 'hud/cloud.png', 'hud/danger.png', 'hud/hold.png', 'hud/next.png',
  'hud/key-left.png', 'hud/key-right.png', 'hud/key-rotate.png', 'hud/key-soft.png',
  'hud/key-hard.png', 'hud/key-hold.png',
];

// ---------------- 迷你打包器（与 scripts/build.mjs 同规则，输出经典脚本 IIFE） ----------------

function resolveImport(fromId, spec) {
  const baseDir = path.posix.dirname(fromId);
  let resolved = path.posix.normalize(path.posix.join(baseDir, spec));
  if (!resolved.endsWith('.js')) resolved += '.js';
  return resolved;
}
function transformModule(id, source) {
  let code = source;
  const imports = [];
  code = code.replace(/^[ \t]*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/gm, (m, names, spec) => {
    const target = resolveImport(id, spec);
    const binding = names.split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => s.replace(/\s+as\s+/, ': ')).join(', ');
    imports.push(target);
    return `const { ${binding} } = __require(${JSON.stringify(target)});`;
  });
  code = code.replace(/^[ \t]*export\s*\*\s*from\s*['"]([^'"]+)['"]\s*;?/gm, (m, spec) => {
    const target = resolveImport(id, spec);
    imports.push(target);
    return `Object.assign(__exports, __require(${JSON.stringify(target)}));`;
  });
  code = code.replace(/^[ \t]*export\s*\{([\s\S]*?)\}\s*;?/gm, (m, names) => {
    const pairs = names.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      const mm = s.match(/^(\w+)\s+as\s+(\w+)$/);
      return mm ? `${mm[2]}: ${mm[1]}` : s;
    }).join(', ');
    return `Object.assign(__exports, { ${pairs} });`;
  });
  code = code.replace(/^[ \t]*export\s+default\s+([^;]+);/gm, (m, expr) => `Object.assign(__exports, { default: ${expr} });`);
  const exportedNames = [];
  code = code.replace(/^[ \t]*export\s+(class|function\*?|async\s+function|const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (m, kind, name) => {
    exportedNames.push(name);
    return `${kind} ${name}`;
  });
  if (exportedNames.length) code += `\nObject.assign(__exports, { ${exportedNames.join(', ')} });\n`;
  return { code, imports };
}
function buildBundle() {
  const modules = new Map();
  const visiting = new Set();
  function visit(id) {
    if (modules.has(id) || visiting.has(id)) return;
    visiting.add(id);
    const file = path.join(SRC, ...id.split('/'));
    const source = fs.readFileSync(file, 'utf8');
    const { code, imports } = transformModule(id, source);
    for (const imp of imports) visit(imp);
    modules.set(id, code);
  }
  visit('main.js');
  let out = '';
  for (const [id, code] of modules) out += `__modules[${JSON.stringify(id)}] = function(__require, __exports) {\n${code}\n};\n`;
  let bundle = `(function () {\n'use strict';\nconst __modules = {};\n${out}const __cache = {};\nfunction __require(id) {\n  if (__cache[id]) return __cache[id];\n  const fn = __modules[id];\n  if (!fn) throw new Error('module missing: ' + id);\n  const exports = {};\n  __cache[id] = exports;\n  fn(__require, exports);\n  return exports;\n}\n__require("main.js");\n})();`;
  // Chrome 61 / ES2017 兼容：去掉空值合并
  bundle = bundle.replace(/fixedSeed \?\? undefined/g, '(fixedSeed === null ? undefined : fixedSeed)');
  return bundle;
}

// ---------------- 资源与通用文件 ----------------

function copyDir(from, to, filter = () => true) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const f = path.join(from, name);
    const t = path.join(to, name);
    if (fs.statSync(f).isDirectory()) copyDir(f, t, filter);
    else if (filter(f, name)) fs.copyFileSync(f, t);
  }
}

function write(pathname, data) {
  fs.mkdirSync(path.dirname(pathname), { recursive: true });
  fs.writeFileSync(pathname, data);
}

const COMMON_ART = path.join(PUB, 'common', 'art');
const ART_MAP = JSON.parse(fs.readFileSync(path.join(PUB, 'common', 'art-map.json'), 'utf8'));
const ASSET_MANIFEST = JSON.stringify(Object.fromEntries(ART_KEYS.map((k) => [k, `./assets/art/${ART_MAP[k]}`])), null, 0);

// 通用多文件包骨架；返回 HTML
function buildMultiFile(outDir, opts = {}) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 复制压缩后的运行素材（WebP）
  for (const key of ART_KEYS) {
    const from = path.join(COMMON_ART, ART_MAP[key]);
    const to = path.join(outDir, 'assets', 'art', ART_MAP[key]);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }

  // CSS：Chrome 61 回退 + 可选 TapTap 安全区
  let css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8');
  css = css.replace(/^(\s*)inset: 0;/gm, '$1top: 0; right: 0; bottom: 0; left: 0; inset: 0;');
  css = css.replace(/^(\s*)height: 100dvh;/gm, '$1height: 100vh;\n$1height: 100dvh;');
  // 启动静态首屏
  css += `
/* 适配包：JS 执行前的静态首屏（标题与提示），启动完成后淡出 */
#bootSplash {
  position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 50;
  display: flex; align-items: center; justify-content: center;
  background: radial-gradient(circle at 50% 38%, #3d5a48 0%, #2b3d33 62%, #22312a 100%);
  color: #f6ecd3; text-align: center; transition: opacity .28s ease;
  padding: 24px;
}
#bootSplash.bs-hide { opacity: 0; pointer-events: none; }
.bs-card { max-width: 320px; }
.bs-mark { font-size: 46px; line-height: 1; margin-bottom: 14px; }
.bs-title { font-size: 34px; font-weight: 900; letter-spacing: 3px; margin: 0 0 10px; color: #ffe9a8; }
.bs-sub { font-size: 14px; line-height: 1.7; margin: 0; color: #e6f0d8; opacity: .92; }
.bs-loading { margin-top: 18px; font-size: 12px; letter-spacing: 1px; opacity: .7; }
`;
  if (opts.tapSafe) {
    css += `
/* TapTap Play 宿主安全区 */
:root { --tap-t: 0px; --tap-b: 0px; --tap-r: 0px; --tap-l: 0px; }
#app {
  padding-top: calc(env(safe-area-inset-top, 0px) + var(--tap-t));
  padding-bottom: calc(env(safe-area-inset-bottom, 0px) + var(--tap-b));
  padding-left: calc(env(safe-area-inset-left, 0px) + var(--tap-l));
  padding-right: calc(env(safe-area-inset-right, 0px) + var(--tap-r));
}
`;
  }
  write(path.join(outDir, 'css', 'styles.css'), css);

  // 脚本
  const bundle = buildBundle();
  write(path.join(outDir, 'js', 'game.js'), bundle + '\n');
  write(path.join(outDir, 'js', 'assets-data.js'), `window.__ASSETS__ = ${ASSET_MANIFEST};\n`);
  write(path.join(outDir, 'js', 'boot.js'), `(function () {
  'use strict';
  var t0 = Date.now();
  function hide() {
    var el = document.getElementById('bootSplash');
    if (!el || el.className.indexOf('bs-hide') >= 0) return;
    el.className += ' bs-hide';
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 320);
  }
  function check() {
    if (window.__nianlun && window.__nianlun.ready) { hide(); return; }
    if (Date.now() - t0 > 15000) { return; }
    setTimeout(check, 60);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
  else check();
})();
`);

  // HTML
  let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  html = html.replace('<link rel="stylesheet" href="./styles.css">', '<link rel="stylesheet" href="./css/styles.css">');
  if (opts.removeIcon) html = html.replace(/\s*<link rel="icon"[^>]*>/, '\n  <link rel="icon" href="data:,">');
  const splash = `
  <div id="bootSplash" role="status" aria-label="年轮之森">
    <div class="bs-card">
      <div class="bs-mark" aria-hidden="true">🌳</div>
      <h1 class="bs-title">年轮之森</h1>
      <p class="bs-sub">2048 × 俄罗斯方块<br>拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存</p>
      <div class="bs-loading">森林正在醒来…</div>
    </div>
  </div>`;
  html = html.replace('<body>', `<body>${splash}`);
  if (opts.ads) {
    write(path.join(outDir, 'js', 'tap-reward-ad.js'), fs.readFileSync(path.join(ROOT, 'tools', 'tap-reward-ad.js')));
  }
  const scripts = [
    ...(opts.tapBridge ? ['<script src="./tap-host-bridge.js"></script>'] : []),
    '<script src="./js/assets-data.js"></script>',
    '<script src="./js/game.js"></script>',
    '<script src="./js/boot.js"></script>',
    ...(opts.ads ? ['<script src="./js/tap-reward-ad.js"></script>'] : []),
  ].join('\n  ');
  html = html.replace('  <script type="module" src="./main.js"></script>', `  ${scripts}`);
  write(path.join(outDir, 'index.html'), html);
  return html;
}

// ---------------- TapTap Play ----------------

const BRIDGE = `/*
 * TapTap Play host bridge for 《年轮之森》
 * classic script; postMessage only (__h host -> __g game); feedStore localStorage shim;
 * safe area CSS vars --tap-t/b/r/l; ready + state heartbeat.
 */
(function () {
  'use strict';
  var IN_FEED = window.parent !== window;
  var host = { inFeed: IN_FEED, mode: 'human', running: !IN_FEED, muted: false, safe: { top: 0, bottom: 0, right: 0, left: 0 }, ready: false };
  window.__TAP_PLAY__ = host;
  function send(type, payload) {
    if (!IN_FEED) return;
    try {
      var msg = { __g: 1, type: type };
      if (payload) for (var k in payload) if (Object.prototype.hasOwnProperty.call(payload, k)) msg[k] = payload[k];
      parent.postMessage(msg, '*');
    } catch (e) { /* ignore */ }
  }
  var feedStore = {};
  if (IN_FEED) {
    try { feedStore = (JSON.parse(window.name || '{}').feedStore) || {}; } catch (e) { feedStore = {}; }
    var shim = {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(feedStore, key) ? feedStore[key] : null; },
      setItem: function (key, val) { feedStore[key] = String(val); send('store', { data: feedStore }); },
      removeItem: function (key) { delete feedStore[key]; send('store', { data: feedStore }); },
      clear: function () { feedStore = {}; send('store', { data: feedStore }); },
      key: function (i) { var keys = Object.keys(feedStore); return i >= 0 && i < keys.length ? keys[i] : null; }
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } }); }
    catch (e) { try { window.localStorage = shim; } catch (e2) { /* ignore */ } }
  }
  function applySafe(s) {
    s = s || {};
    host.safe = { top: Number(s.top) || 0, bottom: Number(s.bottom) || 0, right: Number(s.right) || 0, left: Number(s.left) || 0 };
    var st = document.documentElement.style;
    st.setProperty('--tap-t', host.safe.top + 'px');
    st.setProperty('--tap-b', host.safe.bottom + 'px');
    st.setProperty('--tap-r', host.safe.right + 'px');
    st.setProperty('--tap-l', host.safe.left + 'px');
  }
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.__h !== 1 || (IN_FEED && e.source !== window.parent)) return;
    if (m.type === 'init') { if (m.safe) applySafe(m.safe); host.mode = m.mode || 'human'; host.muted = !!m.muted; }
    else if (m.type === 'run') host.running = !!m.on;
    else if (m.type === 'mode') host.mode = m.mode || 'human';
    else if (m.type === 'safe') applySafe(m.safe || {});
    else if (m.type === 'mute') host.muted = !!m.muted;
  });
  function markReady() {
    if (host.ready) return;
    host.ready = true;
    send('ready', { state: 'start' });
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(markReady, 0);
  else window.addEventListener('DOMContentLoaded', markReady);
  setInterval(function () {
    if (!IN_FEED || !host.ready || !host.running) return;
    send('state', { state: 'playing' });
  }, 1000);
})();
`;

const LOCALE_META = {
  'zh-CN': { title: '年轮之森', desc: '2048 × 俄罗斯方块：带数字的四格骨牌落下，同数相拥翻倍，满行开花留种子，把年轮合到 2048 唤醒眠树。', howto: ['左右拖动移动骨牌，轻点旋转，下滑硬降，上滑暂存', '同数相邻自动合并翻倍，连锁越长得分越高', '一行填满会开花：最大数字结成种子留在盘面', '合出 2048 唤醒眠树，堆到云线则树眠'], hint: '拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存', tags: ['益智','数字','休闲','2048'] },
  'zh-TW': { title: '年輪之森', desc: '2048 × 俄羅斯方塊：帶數字的四格骨牌落下，同數相擁翻倍，滿行開花留種子，把年輪合到 2048 喚醒眠樹。', howto: ['左右拖動移動骨牌，輕點旋轉，下滑硬降，上滑暫存', '同數相鄰自動合併翻倍，連鎖越長得分越高', '一行填滿會開花：最大數字結成種子留在盤面', '合出 2048 喚醒眠樹，堆到雲線則樹眠'], hint: '拖動移動 · 輕點旋轉 · 下滑硬降 · 上滑暫存', tags: ['益智','數字','休閒','2048'] },
  en: { title: 'Year Ring Forest', desc: '2048 meets falling blocks: drop numbered tetrominoes, merge matching tiles, bloom full rows into seeds, and grow a ring to 2048 to wake the sleeping tree.', howto: ['Drag left/right to move; tap to rotate; swipe down to hard drop; swipe up to hold', 'Adjacent matching numbers merge and double; longer chains score more', 'A full row blooms: the largest tile stays as a seed', 'Reach 2048 to wake the tree; stack to the cloud line and the forest sleeps'], hint: 'Drag to move · Tap to rotate · Swipe down to drop', tags: ['Puzzle','Numbers','Casual','2048'] },
  ja: { title: '年輪の森', desc: '2048 × テトリスの縦画面パズル。数字のテトリミノを落とし、同じ数字を合体、列を咲かせて種を残し、2048 で眠る木を目覚めさせよう。', howto: ['左右ドラッグで移動、タップで回転、下スワイプで即落下、上スワイプで保留', '隣り合う同じ数字は合体して倍に。連鎖でより高得点', '一行が埋まると開花：最大の数字が種として残る', '2048 を作ると木が目覚める。雲の線まで積むと眠る'], hint: 'ドラッグ移動 · タップ回転 · 下スワイプ落下', tags: ['パズル','数字','カジュアル','2048'] },
  ko: { title: '연륜의 숲', desc: '2048 × 테트리스 세로형 퍼즐. 숫자 블록을 떨어뜨리고 같은 숫자를 합치고 가득 찬 줄을 꽃피워 씨앗을 남겨 2048을 만들어 잠든 나무를 깨우세요.', howto: ['좌우 드래그로 이동, 탭으로 회전, 아래로 스와이프해 즉시 낙하, 위로 스와이프해 보관', '인접한 같은 숫자는 합쳐져 두 배로, 연쇄가 길수록 고득점', '한 줄이 가득 차면 개화: 가장 큰 숫자가 씨앗으로 남음', '2048을 만들면 나무가 깨어나고 구름 선까지 쌓이면 숲이 잠듭니다'], hint: '드래그 이동 · 탭 회전 · 아래로 스와이프 낙하', tags: ['퍼즐','숫자','캐주얼','2048'] },
  es: { title: 'Bosque de Anillos', desc: '2048 × bloques que caen: coloca tetrominós numerados, fusiona números iguales, haz florecer filas llenas y llega a 2048 para despertar al árbol dormido.', howto: ['Arrastra para mover, toca para girar, desliza abajo para caída rápida, arriba para guardar', 'Los números iguales adyacentes se fusionan y duplican; las cadenas largas dan más puntos', 'Una fila llena florece: el número mayor queda como semilla', 'Llega a 2048 para despertar el árbol; si llega a la nube, el bosque duerme'], hint: 'Arrastra para mover · Toca para girar', tags: ['Puzzle','Números','Casual','2048'] },
  fr: { title: 'Forêt des Anneaux', desc: '2048 × tetris : faites tomber des tétrominos numérotés, fusionnez les nombres identiques, faites fleurir les lignes pleines et atteignez 2048 pour réveiller l’arbre.', howto: ['Glissez pour déplacer, touchez pour pivoter, glissez vers le bas pour poser, vers le haut pour garder', 'Les nombres identiques voisins fusionnent et doublent ; les longues chaînes rapportent plus', 'Une ligne pleine fleurit : le plus grand nombre reste comme graine', 'Atteignez 2048 pour réveiller l’arbre ; jusqu’à la ligne des nuages, la forêt s’endort'], hint: 'Glissez pour déplacer · Touchez pour pivoter', tags: ['Puzzle','Chiffres','Casual','2048'] },
  de: { title: 'Jahresring-Wald', desc: '2048 trifft Fallblöcke: Lasse nummerierte Tetrominos fallen, verschmelze gleiche Zahlen, lass volle Reihen erblühen und wecke mit 2048 den schlafenden Baum.', howto: ['Ziehen zum Bewegen, Tippen zum Drehen, nach unten wischen zum Fallen, nach oben zum Halten', 'Gleiche benachbarte Zahlen verschmelzen und verdoppeln sich; längere Ketten bringen mehr', 'Eine volle Reihe erblüht: die größte Zahl bleibt als Samen', 'Erreiche 2048, um den Baum zu wecken; bis zur Wolkenlinie schläft der Wald'], hint: 'Ziehen zum Bewegen · Tippen zum Drehen', tags: ['Puzzle','Zahlen','Casual','2048'] },
  'pt-BR': { title: 'Floresta dos Anéis', desc: '2048 × blocos caindo: solte tetraminós numerados, junte números iguais, faça linhas cheias florescerem e chegue a 2048 para acordar a árvore adormecida.', howto: ['Arraste para mover, toque para girar, deslize para baixo para cair, para cima para guardar', 'Números iguais adjacentes se juntam e dobram; combos maiores dão mais pontos', 'Uma linha cheia floresce: o maior número vira semente', 'Chegue a 2048 para acordar a árvore; até a linha das nuvens, a floresta dorme'], hint: 'Arraste para mover · Toque para girar', tags: ['Puzzle','Números','Casual','2048'] },
  ru: { title: 'Лес годовых колец', desc: '2048 × тетрис: роняйте пронумерованные тетромино, соединяйте одинаковые числа, расцветайте полные ряды в семена и соберите 2048, чтобы разбудить спящее дерево.', howto: ['Тяните влево/вправо, нажмите для поворота, свайп вниз — сброс, вверх — удержание', 'Соседние одинаковые числа соединяются и удваиваются; длинные цепочки дают больше очков', 'Полный ряд расцветает: самое большое число остаётся семенем', 'Соберите 2048, чтобы разбудить дерево; до линии облаков лес засыпает'], hint: 'Тяните для движения · Нажмите для поворота', tags: ['Головоломка','Числа','Казуальная','2048'] },
  id: { title: 'Hutan Cincin Tahun', desc: '2048 × balok jatuh: jatuhkan tetromino bernomor, gabungkan angka sama, buat baris penuh berbunga menjadi benih, dan capai 2048 untuk membangunkan pohon tidur.', howto: ['Seret kiri/kanan untuk bergerak, ketuk untuk memutar, geser bawah untuk jatuh cepat, geser atas untuk menyimpan', 'Angka sama yang berdekatan bergabung dan berlipat; rantai lebih panjang memberi skor besar', 'Baris penuh berbunga: angka terbesar tetap sebagai benih', 'Capai 2048 untuk membangunkan pohon; jika menumpuk ke garis awan, hutan tertidur'], hint: 'Seret untuk bergerak · Ketuk untuk memutar', tags: ['Puzzle','Angka','Santai','2048'] },
  th: { title: 'ป่านิ้วปี', desc: '2048 × ตัวต่อหล่น: ปล่อยตัวต่อตัวเลข รวมตัวเลขเดียวกัน ให้แถวเต็มผลิบานเป็นเมล็ด และทำถึง 2048 เพื่อปลุกต้นไม้หลับใหล', howto: ['ลากซ้าย/ขวาเพื่อเคลื่อน ยกแตะเพื่อหมุน ปัดลงเพื่อหล่นเร็ว ปัดขึ้นเพื่อพัก', 'ตัวเลขเดียวกันที่อยู่ติดกันจะรวมและเพิ่มเป็นสองเท่า คอมโบยาวได้คะแนนมาก', 'แถวเต็มจะผลิบาน ตัวเลขที่มากที่สุดกลายเป็นเมล็ด', 'ทำถึง 2048 เพื่อปลุกต้นไม้ ถ้าซ้อนถึงเส้นเมฆ ป่าจะหลับ'], hint: 'ลากเพื่อเคลื่อน · แตะเพื่อหมุน', tags: ['ปริศนา','ตัวเลข','สบายๆ','2048'] },
  vi: { title: 'Rừng Vòng Năm', desc: '2048 × gạch rơi: thả tetromino mang số, gộp số giống nhau, làm hàng đầy nở hoa thành hạt và đạt 2048 để đánh thức cây ngủ.', howto: ['Kéo trái/phải để di chuyển, chạm để xoay, vuốt xuống để rơi nhanh, vuốt lên để giữ', 'Số giống nhau kề nhau sẽ gộp và nhân đôi; chuỗi càng dài điểm càng cao', 'Hàng đầy nở hoa: số lớn nhất ở lại thành hạt', 'Đạt 2048 để đánh thức cây; chất đến vạch mây thì rừng ngủ'], hint: 'Kéo để di chuyển · Chạm để xoay', tags: ['Giải đố','Số','Giải trí','2048'] },
  ar: { title: 'غابة حلقات السنين', desc: '2048 × قطع متساقطة: أسقط القطع المرقّمة، ادمج الأرقام المتشابهة، اجعل الصفوف الممتلئة تتفتح بذورًا، واصنع 2048 لإيقاظ الشجرة النائمة.', howto: ['اسحب يمينًا/يسارًا للتحريك، اضغط للتدوير، اسحب للأسفل للسقوط السريع، وللأعلى للاحتفاظ', 'الأرقام المتشابهة المتجاورة تندمج وتتضاعف، والسلاسل الأطول تمنح نقاطًا أكثر', 'الصف الممتلئ يتفتح: أكبر رقم يبقى بذرة', 'اصنع 2048 لإيقاظ الشجرة؛ وعند الوصول لخط السحب تنام الغابة'], hint: 'اسحب للتحريك · اضغط للتدوير', tags: ['ألغاز','أرقام','ترفيهي','2048'] },
};

function buildTapTapPlay() {
  const out = path.join(PUB, 'taptap-play');
  buildMultiFile(out, { tapSafe: true, tapBridge: true });
  write(path.join(out, 'tap-host-bridge.js'), BRIDGE);
  const game = {
    title: '年轮之森',
    slug: 'nianlun-forest',
    desc: '2048×俄罗斯方块：同数合并翻倍，满行开花留种子，合到 2048 唤醒眠树。',
    category: 'puzzle',
    tags: ['益智', '数字', '休闲', '2048'],
    howto: LOCALE_META['zh-CN'].howto,
    hint: LOCALE_META['zh-CN'].hint,
    inputs: ['drag', 'tap', 'swipe', 'mouse', 'keyboard'],
    platforms: ['mobile', 'desktop'],
    orientation: 'portrait',
    cover: 'cover.webp',
    poster: '#2B3D33',
    mark: '🌳',
    ai: false,
    devModel: 'undisclosed',
  };
  write(path.join(out, 'game.json'), JSON.stringify(game, null, 2) + '\n');
  for (const [lang, m] of Object.entries(LOCALE_META)) {
    const pack = { _meta: { title: m.title, desc: m.desc, howto: m.howto, hint: m.hint, tags: m.tags }, ui: {} };
    write(path.join(out, 'locales', `${lang}.json`), JSON.stringify(pack, null, 2) + '\n');
  }
  // 封面由 make-materials.py 生成后复制
  const coverWebp = path.join(PUB, 'materials', 'cover-600x800.webp');
  if (fs.existsSync(coverWebp)) fs.copyFileSync(coverWebp, path.join(out, 'cover.webp'));
  const coverJpg = path.join(PUB, 'materials', 'cover-600x800.jpg');
  if (fs.existsSync(coverJpg)) fs.copyFileSync(coverJpg, path.join(out, 'cover.jpg'));
  return out;
}

// ---------------- TapTap 开发者平台 H5（仅此包启用激励视频） ----------------

function buildTapTapPlatform() {
  const out = path.join(PUB, 'taptap-platform-h5');
  buildMultiFile(out, { ads: true });
  return out;
}

// ---------------- 小红书 / B站 Toy ----------------

function buildXhs() {
  const out = path.join(PUB, 'xiaohongshu');
  buildMultiFile(out, { removeIcon: true });
  return out;
}

function buildBilibiliToy() {
  const out = path.join(PUB, 'bilibili-toy');
  buildMultiFile(out);
  for (const [src, dst] of [['toy-1200x900.jpg', 'cover.jpg'], ['icon-512.png', 'icon.png']]) {
    const f = path.join(PUB, 'materials', src);
    if (fs.existsSync(f)) fs.copyFileSync(f, path.join(out, dst));
  }
  return out;
}

// ---------------- ZIP ----------------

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
  const chunks = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const content = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const compressed = zlib.deflateRawSync(content, { level: 9 });
    const crc = crc32(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, compressed);
    central.push({ nameBuf, crc, csize: compressed.length, usize: content.length, offset });
    offset += 30 + nameBuf.length + compressed.length;
  }
  const centralChunks = []; let centralSize = 0;
  for (const e of central) {
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0, 14);
    c.writeUInt32LE(e.crc, 16); c.writeUInt32LE(e.csize, 20); c.writeUInt32LE(e.usize, 24);
    c.writeUInt16LE(e.nameBuf.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36); c.writeUInt32LE(0, 38); c.writeUInt32LE(e.offset, 42);
    centralChunks.push(c, e.nameBuf); centralSize += 46 + e.nameBuf.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, ...centralChunks, end]);
}

function zipDir(dir, prefix = '') {
  const entries = [];
  const walk = (d, rel) => {
    for (const name of fs.readdirSync(d).sort()) {
      const f = path.join(d, name);
      const r = rel ? `${rel}/${name}` : name;
      if (fs.statSync(f).isDirectory()) walk(f, r);
      else entries.push({ name: `${prefix}${r}`, data: fs.readFileSync(f) });
    }
  };
  walk(dir, '');
  return makeZip(entries);
}

function buildZips() {
  // 小红书：根目录即 index.html
  const xhsDir = path.join(PUB, 'xiaohongshu');
  const xhsZip = path.join(PUB, 'nianlun-forest-xhs-1.0.0.zip');
  fs.writeFileSync(xhsZip, zipDir(xhsDir));
  // TapTap 开发者平台 H5：独立广告启用包，单目录 nianlun-forest/index.html
  const tpDir = path.join(PUB, 'taptap-platform');
  fs.mkdirSync(tpDir, { recursive: true });
  const tpZip = path.join(tpDir, 'nianlun-forest-h5.zip');
  fs.writeFileSync(tpZip, zipDir(path.join(PUB, 'taptap-platform-h5'), 'nianlun-forest/'));
  // B站 Toy zip
  const toyDir = path.join(PUB, 'bilibili-toy');
  const toyZip = path.join(PUB, 'nianlun-forest-toy.zip');
  fs.writeFileSync(toyZip, zipDir(toyDir));
  return { xhsZip, tpZip, toyZip };
}

// ---------------- pages ----------------

function buildPages() {
  const out = path.join(PUB, 'pages');
  fs.mkdirSync(out, { recursive: true });
  const single = fs.readFileSync(path.join(ROOT, 'nianlun-forest.html'));
  fs.writeFileSync(path.join(out, 'index.html'), single);
  return out;
}

function main() {
  buildTapTapPlay();
  buildTapTapPlatform();
  buildXhs();
  buildBilibiliToy();
  buildPages();
  const z = buildZips();
  const size = (p) => `${(fs.statSync(p).size / 1024).toFixed(1)} KB`;
  console.log('[adapters] taptap-play index:', size(path.join(PUB, 'taptap-play', 'index.html')), 'total:', size(path.join(PUB, 'taptap-play', 'js', 'game.js')));
  console.log('[adapters] xhs zip:', size(z.xhsZip));
  console.log('[adapters] taptap-platform zip:', size(z.tpZip), 'entries dir:', path.join(PUB, 'taptap-platform-h5'));
  console.log('[adapters] bilibili-toy zip:', size(z.toyZip), 'entry:', size(path.join(PUB, 'bilibili-toy', 'index.html')));
}

main();
