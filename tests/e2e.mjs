// 《年轮之森》真实浏览器端到端验收（Playwright + 系统 Chrome）
// 运行：PLAYWRIGHT_PATH=<playwright 模块目录> node tests/e2e.mjs
// 覆盖：启动/教学、三档视口布局与可读性、键盘/按钮/触控手势、Hold、预览开关、
//       胜利冻结与继续、树眠重开、localStorage、音频解锁/静音/隐藏挂起、帧率、单文件离线版。

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  const cand = process.env.PLAYWRIGHT_PATH;
  if (cand) ({ chromium } = require(cand));
  else {
    console.error('需要 Playwright：请设置 PLAYWRIGHT_PATH 指向 playwright 模块目录');
    process.exit(2);
  }
}

const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) {
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    results.push({ name, ok: false, detail });
    console.log(`  ✗ ${name} ${detail ? '— ' + detail : ''}`);
  }
}
function section(title) { console.log(`\n== ${title} ==`); }

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let done = false;
    child.stdout.on('data', (d) => { if (!done && String(d).includes('[serve]')) { done = true; resolve(child); } });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', (code) => { if (!done) reject(new Error('server exited ' + code)); });
    setTimeout(() => { if (!done) { done = true; resolve(child); } }, 1500);
  });
}

async function newPage(browser, viewport, url, opts = {}) {
  const ctx = await browser.newContext({
    viewport, deviceScaleFactor: opts.dpr || 2, hasTouch: true, isMobile: true,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 12000 });
  await page.waitForTimeout(opts.wait == null ? 300 : opts.wait);
  return { ctx, page, errors };
}

const state = (page) => page.evaluate(() => {
  const n = window.__nianlun; const g = n.game;
  return {
    mode: n.mode, overlay: n.overlay, state: g.state, score: g.score, level: g.level,
    locked: g.lockedCount, active: g.active ? {
      type: g.active.type, x: g.active.x, y: g.active.y, rot: g.active.rot,
      cells: g.active.cells.map((c) => ({ ...c })),
    } : null,
    hold: g.hold, holdUsed: g.holdUsed, paused: g.paused, winPending: g.winPending,
    winAcked: g.winAcknowledged, queue: g.queue.slice(0, 3), cell: n.layout.cell,
    particleLen: n.pool.length, particleCap: n.pool.cap, dpr: n.layout.dpr,
    sheetLen: document.getElementById('sheet').innerHTML.length,
    overlayHidden: document.getElementById('overlay').hidden,
  };
});

const setT = (page, extra = '') => page.evaluate((extra) => {
  const g = window.__nianlun.game;
  g.debugSetActive('T', [
    { x: 1, y: 9, v: 2 }, { x: 2, y: 9, v: 4 }, { x: 3, y: 9, v: 2 }, { x: 2, y: 10, v: 2 },
  ], 2, 9);
  g.dropTimer = 0; g.lockTimer = 0; g.lockResets = 0;
  if (extra === 'clearHold') { g.hold = null; g.holdUsed = false; }
}, extra);

async function layoutMetrics(page) {
  return page.evaluate(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const n = window.__nianlun;
    const board = document.getElementById('board');
    const frame = document.getElementById('frameCanvas');
    const stage = document.getElementById('stage');
    const hudItems = [
      document.querySelector('.score-plaque'), document.querySelector('.best-plaque'),
      document.querySelector('.level-plaque'), document.getElementById('pauseBtn'),
    ];
    const plaques = [
      document.querySelector('.score-plaque'), document.querySelector('.best-plaque'),
      document.querySelector('.level-plaque'),
    ];
    const ctrls = Array.from(document.querySelectorAll('#buttons .ctrl')).filter((b) => b.offsetParent !== null);
    return {
      vw: innerWidth, vh: innerHeight,
      scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
      cell: n.layout.cell, dpr: n.layout.dpr,
      board: rect(board), frame: rect(frame), stage: rect(stage),
      tray: rect(document.getElementById('tray')), cloud: rect(document.getElementById('cloudLine')),
      hud: hudItems.map(rect), plaques: plaques.map(rect),
      pause: rect(document.getElementById('pauseBtn')),
      controls: rect(document.getElementById('controls')),
      ctrls: ctrls.map((b) => ({ act: b.dataset.act, ...rect(b) })),
      hint: { hidden: document.getElementById('hint').hidden, text: document.getElementById('hint').textContent },
      buttonsHidden: document.getElementById('buttons').hidden,
      overflow: plaques.map((p) => ({ sw: p.scrollWidth, cw: p.clientWidth })),
      boardPixels: (() => {
        const ctx = board.getContext('2d');
        const d = ctx.getImageData(Math.floor(board.width / 2), Math.floor(board.height / 2), 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      })(),
      framePixels: (() => {
        const c = frame.getContext('2d');
        const d = c.getImageData(2, Math.floor(frame.height / 2), 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      })(),
    };
  });
}

function rectsOverlap(a, b) {
  return a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5;
}

async function run() {
  const server = await startServer();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    // ============================================================
    section('T1 启动界面 + 三步教学 + 首局减速（320×568）');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 320, height: 568 }, `${BASE}/src/index.html?seed=2024`);
      let s = await state(page);
      check('首次进入显示开始弹层', s.mode === 'idle' && s.overlay === 'start' && s.sheetLen > 100);
      const startFit = await page.evaluate(() => { const sh = document.getElementById('sheet'); return { ch: sh.clientHeight, sh: sh.scrollHeight }; });
      check('开始卡片在 320×568 完整显示不滚动', startFit.sh <= startFit.ch + 1, JSON.stringify(startFit));
      const startArt = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('#sheet .sheet-art img'));
        return imgs.map((im) => ({ src: im.getAttribute('src').slice(-22), w: im.naturalWidth, h: im.naturalHeight, shown: im.getBoundingClientRect().height }));
      });
      check('开始卡片含眠树 + 芽灵插画且已加载', startArt.length >= 2 && startArt.every((i) => i.w > 0 && i.shown > 30), JSON.stringify(startArt));
      const before = await page.evaluate(() => ({ ctx: window.__nianlun.audio.ctx, unlocked: window.__nianlun.audio.unlocked }));
      check('首次手势前 AudioContext 未创建/未解锁', !before.ctx && before.unlocked === false);
      await page.screenshot({ path: path.join(SHOTS, 'start-320.png') });

      await page.locator('[data-action="start"]').click();
      await page.waitForTimeout(250);
      s = await state(page);
      check('首次点击开始进入教学第 1 步', s.mode === 'tutorial' && s.overlay === null);
      check('教学提示与跳过按钮可见', await page.evaluate(() => !document.getElementById('skipTutorial').hidden && document.getElementById('hint').textContent.includes('教学 1/3')));
      const audioAfter = await page.evaluate(() => ({ unlocked: window.__nianlun.audio.unlocked, ctx: window.__nianlun.audio.ctx ? window.__nianlun.audio.ctx.state : 'none' }));
      check('首次手势后音频解锁并 running', audioAfter.unlocked && audioAfter.ctx === 'running', JSON.stringify(audioAfter));
      await page.waitForTimeout(150);
      const gain = await page.evaluate(() => window.__nianlun.audio.engine.masterGain ? window.__nianlun.audio.engine.masterGain.gain.value : -1);
      check('主增益不超过 0.8（无爆音）', gain > 0 && gain <= 0.801, `gain=${gain}`);

      const skipRect = await page.evaluate(() => { const r = document.getElementById('skipTutorial').getBoundingClientRect(); return { w: r.width, h: r.height }; });
      check('教学跳过按钮 ≥44px', skipRect.h >= 44 && skipRect.w >= 44, JSON.stringify(skipRect));

      // 步骤 1 错误操作：直接硬降（未旋转/未拖到第 3 列）→ 校验失败，提示重试并重置该步
      await page.keyboard.press('Space');
      await page.waitForTimeout(180);
      const wrong = await page.evaluate(() => {
        const n = window.__nianlun;
        const t = document.getElementById('toast');
        return {
          toast: t.textContent, line: t.querySelector('.toast-line') ? t.querySelector('.toast-line').textContent : '',
          formula: t.querySelector('.toast-formula') ? t.querySelector('.toast-formula').textContent : '',
          hideActive: n.lastDraw.hideActive, preview: n.lastDraw.preview,
          busy: n.game.paused, stepHint: document.getElementById('hint').textContent,
        };
      });
      check('教学错误操作被拦截：提示重试并校验失败', wrong.line.includes('还差一点') && wrong.formula.includes('第 3 列') && wrong.busy === true && wrong.stepHint.includes('教学 1/3'), JSON.stringify(wrong));
      check('教学过渡动画期间隐藏预生成下一块的 ghost/当前块', wrong.hideActive === true && wrong.preview === false, JSON.stringify({ hideActive: wrong.hideActive, preview: wrong.preview }));
      await page.waitForTimeout(1850);
      const reset = await page.evaluate(() => {
        const n = window.__nianlun;
        return { hint: document.getElementById('hint').textContent, hideActive: n.lastDraw.hideActive, preview: n.lastDraw.preview, active: n.game.active ? n.game.active.cells.map((c) => c.x + ',' + c.y).join(' ') : '' };
      });
      check('错误后重置该步：回到教学 1/3 且恢复幽灵预览', reset.hint.includes('教学 1/3') && reset.hideActive === false && reset.preview === true && reset.active.includes('1,10'), JSON.stringify(reset));

      // 步骤 1 正确操作：轻点/↑ 旋转成竖块 → 右拖到第 3 列 → 硬降 → 2+2→4→4+4→8
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Space');
      await page.waitForTimeout(140);
      let g = await page.evaluate(() => ({ grid: window.__nianlun.game.grid, chain: window.__nianlun.game.lastResolve.chain, score: window.__nianlun.game.lastResolve.score }));
      check('教学 1：旋转 + 拖到第 3 列 + 硬降 → 同数相拥 2+2→4→4+4→8', g.grid[0][2] === 8 && g.chain === 2 && g.score === 20, JSON.stringify({ c: g.grid[0][2], chain: g.chain, score: g.score }));
      const toastInfo = await page.evaluate(() => {
        const t = document.getElementById('toast');
        const line = t.querySelector('.toast-line');
        const formula = t.querySelector('.toast-formula');
        if (!line || !formula) return { ok: false };
        const lr = line.getBoundingClientRect();
        const fr = formula.getBoundingClientRect();
        const tr = t.getBoundingClientRect();
        return {
          ok: true, lineText: line.textContent, formulaText: formula.textContent,
          lineRects: line.getClientRects().length, lineW: lr.width, toastInnerW: tr.width - 32,
          stacked: fr.top >= lr.bottom - 1, overflow: t.scrollWidth > t.clientWidth + 1,
          visible: !t.hidden,
        };
      });
      check('教学反馈说明与算式分行、不折词、不溢出', toastInfo.ok && toastInfo.lineText === '同数相拥，年轮翻倍！' && toastInfo.formulaText === '2+2→4，4+4→8' && toastInfo.lineRects === 1 && toastInfo.lineW <= toastInfo.toastInnerW + 1 && toastInfo.stacked && !toastInfo.overflow && toastInfo.visible, JSON.stringify(toastInfo));
      await page.screenshot({ path: path.join(SHOTS, 'tutorial-320.png') });
      await page.waitForTimeout(1850);
      check('教学推进到第 2 步', (await page.evaluate(() => document.getElementById('hint').textContent)).includes('教学 2/3'));

      // 步骤 2：右拖到最右列，按住 ↓ 软降 + 0.5s 锁定延迟（验证教学允许软降与锁定延迟）
      await page.keyboard.press('ArrowRight');
      await page.keyboard.down('ArrowDown');
      await page.waitForTimeout(1050);
      await page.keyboard.up('ArrowDown');
      await page.waitForTimeout(150);
      g = await page.evaluate(() => ({ grid: window.__nianlun.game.grid, blooms: window.__nianlun.game.lastResolve.bloomCount, score: window.__nianlun.game.score }));
      check('教学 2：拖到最右列后软降+锁定延迟 → 满行开花，种子 4 留在 (1,0)', g.blooms === 1 && g.grid[0][1] === 4 && g.score > 0, JSON.stringify({ blooms: g.blooms, seed: g.grid[0][1], score: g.score }));
      await page.waitForTimeout(1850);
      check('教学推进到第 3 步', (await page.evaluate(() => document.getElementById('hint').textContent)).includes('教学 3/3'));

      // 步骤 3：左拖 1 格到种子旁 → 硬降 → 4+4→8
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Space');
      await page.waitForTimeout(140);
      g = await page.evaluate(() => ({ grid: window.__nianlun.game.grid, merges: window.__nianlun.game.lastResolve.mergeCount }));
      check('教学 3：拖到种子旁 → 种子继续生长 4+4→8', g.merges === 1 && g.grid[0][2] === 8, JSON.stringify(g));
      await page.waitForTimeout(1950);
      s = await state(page);
      check('教学完成进入正式游戏并标记 tutorialDone', s.mode === 'game' && s.overlay === null && await page.evaluate(() => window.__nianlun.store.tutorialDone === true));
      const slow = await page.evaluate(() => ({
        normal: window.__nianlun.game.dropInterval(false), soft: window.__nianlun.game.dropInterval(true),
        locked: window.__nianlun.game.lockedCount, gamesPlayed: window.__nianlun.store.gamesPlayed,
        firstGame: window.__nianlun.firstGame, goal: document.getElementById('goalHint').textContent,
        goalHidden: document.getElementById('goalHint').hidden,
      }));
      check('首局定义：教学后第一局计入 gamesPlayed=1 且前 20 块 ×0.85（软降仍 T/12）', Math.abs(slow.normal - 0.85) < 1e-9 && Math.abs(slow.soft - 1 / 12) < 1e-9 && slow.gamesPlayed === 1 && slow.firstGame === true, JSON.stringify(slow));
      check('首局 HUD 目标提示「目标：合出 128」可见', slow.goal === '目标：合出 128' && slow.goalHidden === false, JSON.stringify({ goal: slow.goal, hidden: slow.goalHidden }));

      // 首局 Hold 提示：第一次落子后提示一次
      await page.keyboard.press('Space');
      await page.waitForTimeout(850);
      const holdHint = await page.evaluate(() => ({
        toast: document.getElementById('toast').textContent,
        line: document.querySelector('#toast .toast-line') ? document.querySelector('#toast .toast-line').textContent : '',
        formula: document.querySelector('#toast .toast-formula') ? document.querySelector('#toast .toast-formula').textContent : '',
        shown: window.__nianlun.store.holdHintShown,
        pulse: document.getElementById('holdGroup').classList.contains('hold-hint'),
      }));
      check('首局首次落子后出现一次 Hold 提示（含脉冲高亮）', holdHint.line.includes('Hold') && holdHint.formula.includes('每块一次') && holdHint.shown === true && holdHint.pulse === true, JSON.stringify(holdHint));
      await page.screenshot({ path: path.join(SHOTS, 'hold-hint-320.png') });
      check('T1 无控制台错误', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ============================================================
    section('T1b Hold 提示边界（首局未落子即重开仍能补出）');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 375, height: 667 }, `${BASE}/src/index.html?seed=11&skipintro=1`);
      const init = await page.evaluate(() => ({
        first: window.__nianlun.firstGame, goalHidden: document.getElementById('goalHint').hidden,
        goal: document.getElementById('goalHint').textContent, holdShown: window.__nianlun.store.holdHintShown,
        games: window.__nianlun.store.gamesPlayed, locked: window.__nianlun.game.lockedCount,
      }));
      check('首局初始：目标提示可见、Hold 尚未提示', init.first === true && init.goalHidden === false && init.goal === '目标：合出 128' && init.holdShown === false && init.games === 1 && init.locked === 0, JSON.stringify(init));
      // 首局未落子直接暂停重开
      await page.keyboard.press('p');
      await page.waitForTimeout(160);
      await page.locator('#sheet [data-action="restart"]').click();
      await page.waitForTimeout(220);
      const after = await page.evaluate(() => ({
        first: window.__nianlun.firstGame, goalHidden: document.getElementById('goalHint').hidden,
        holdShown: window.__nianlun.store.holdHintShown, games: window.__nianlun.store.gamesPlayed,
        interval: window.__nianlun.game.dropInterval(false),
      }));
      check('首局未落子即重开：进入非首局（不再 ×0.85、目标隐藏），Hold 仍待提示', after.first === false && after.goalHidden === true && after.holdShown === false && after.games >= 2 && Math.abs(after.interval - 1.0) < 1e-9, JSON.stringify(after));
      // 新局首次落子 → Hold 提示补出
      await page.keyboard.press('Space');
      await page.waitForTimeout(850);
      const hint = await page.evaluate(() => ({
        line: document.querySelector('#toast .toast-line') ? document.querySelector('#toast .toast-line').textContent : '',
        formula: document.querySelector('#toast .toast-formula') ? document.querySelector('#toast .toast-formula').textContent : '',
        shown: window.__nianlun.store.holdHintShown, pulse: document.getElementById('holdGroup').classList.contains('hold-hint'),
      }));
      check('任意一局首次落子时若未提示过 Hold → 补出 Hold 提示并高亮叶袋', hint.line.includes('Hold') && hint.formula.includes('每块一次') && hint.shown === true && hint.pulse === true, JSON.stringify(hint));
      // 只提示一次：等提示消失后再落一块，不再出现 Hold 提示
      await page.waitForTimeout(2700);
      await page.keyboard.press('Space');
      await page.waitForTimeout(850);
      const again = await page.evaluate(() => ({
        text: document.getElementById('toast').textContent, hidden: document.getElementById('toast').hidden,
        pulse: document.getElementById('holdGroup').classList.contains('hold-hint'),
      }));
      check('Hold 提示只出现一次（后续落子不重复）', (again.hidden || !again.text.includes('Hold')) && !again.pulse, JSON.stringify(again));
      check('T1b 无控制台错误', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ============================================================
    section('T2 三档视口布局与可读性（320×568 / 375×667 / 390×844）');
    {
      const cases = [
        { w: 320, h: 568, expect: 45.78 },
        { w: 375, h: 667, expect: 48.33 },
        { w: 390, h: 844, expect: 59.8 },
      ];
      for (const c of cases) {
        const { ctx, page, errors } = await newPage(browser, { width: c.w, height: c.h }, `${BASE}/src/index.html?seed=7&skipintro=1`);
        const m = await layoutMetrics(page);
        const tag = `${c.w}×${c.h}`;
        check(`${tag} cell=${m.cell.toFixed(2)} 在 [44,64] 且符合公式`, m.cell >= 44 && m.cell <= 64 && Math.abs(m.cell - c.expect) < 0.08, `cell=${m.cell}`);
        check(`${tag} 不滚动`, m.scrollW <= c.w && m.scrollH <= c.h, `${m.scrollW}×${m.scrollH}`);
        check(`${tag} 棋盘完整可见且在 stage 内`, m.board.x >= 0 && m.board.y >= 0 && m.board.right <= c.w + 0.5 && m.board.bottom <= c.h + 0.5 && m.board.h <= m.stage.h + 0.5, JSON.stringify({ board: m.board, stage: m.stage }));
        check(`${tag} 装饰外框不超出视口`, m.frame.x >= -1 && m.frame.right <= c.w + 1 && m.frame.y >= -1 && m.frame.bottom <= c.h + 1, JSON.stringify(m.frame));
        check(`${tag} HUD 元素不重叠且不溢出`, m.hud.every((r) => r.x >= 0 && r.right <= c.w + 0.5 && r.y >= 0 && r.bottom <= 44) && !rectsOverlap(m.hud[0], m.hud[1]) && !rectsOverlap(m.hud[1], m.hud[2]) && !rectsOverlap(m.hud[2], m.hud[3]), JSON.stringify(m.hud));
        check(`${tag} HUD 文字不裁切`, m.overflow.every((o) => o.sw <= o.cw + 1), JSON.stringify(m.overflow));
        check(`${tag} 云线锚定框顶/盘顶（不再悬空）`, Math.abs(m.cloud.bottom - m.board.y) <= 1.6 && m.cloud.y >= m.tray.bottom - 1.5 && m.cloud.y >= 0, JSON.stringify({ cloud: m.cloud, trayBottom: m.tray.bottom, boardTop: m.board.y }));
        check(`${tag} 暂停按钮 ≥44px`, m.pause.w >= 44 && m.pause.h >= 44);
        check(`${tag} 棋盘与边框已绘制（非空白）`, m.boardPixels[3] > 0 && (m.boardPixels[0] + m.boardPixels[1] + m.boardPixels[2]) > 0 && m.framePixels[3] > 0, JSON.stringify({ b: m.boardPixels, f: m.framePixels }));
        check(`${tag} DPR 上限 2`, m.dpr <= 2);
        const read = await page.evaluate(() => {
          const n = window.__nianlun; const d = n.debug; const cell = n.layout.cell;
          const cvs = document.createElement('canvas'); const ctx = cvs.getContext('2d');
          const fs = d.fontSizeFor(2048, cell);
          ctx.font = `800 ${fs}px ${d.FONT_STACK}`;
          const width2048 = ctx.measureText('2048').width;
          const contrasts = {};
          for (const k of Object.keys(d.PALETTE)) contrasts[k] = d.contrastRatio(d.PALETTE[k].bg, d.PALETTE[k].fg);
          const art = n.boardRenderer.art;
          return {
            fs, width2048, cell, contrasts,
            tile2048: !!art['tiles/2048.png'] && art['tiles/2048.png'].naturalWidth === 160,
            tile2: !!art['tiles/2.png'] && art['tiles/2.png'].naturalWidth === 160,
            bg: !!art['bg/sky.webp'] && art['bg/sky.webp'].naturalWidth === 864,
            icons: d.ICON_STAGES.length,
          };
        });
        check(`${tag} 2048 字号 ≥14px 且宽度不超出内板`, read.fs >= 14 && read.width2048 <= read.cell * 0.84, `fs=${read.fs} w=${read.width2048.toFixed(1)} cell=${read.cell}`);
        check(`${tag} 全部数值档对比度 ≥4.5`, Object.values(read.contrasts).every((r) => r >= 4.5), JSON.stringify(read.contrasts));
        check(`${tag} 美术素材已加载（木牌/背景/阶段图标 11 阶）`, read.tile2048 && read.tile2 && read.bg && read.icons === 11);
        const extra = await page.evaluate(() => {
          const n = window.__nianlun; const d = n.debug;
          const art = n.boardRenderer.art;
          // 256 木牌实际像素应为 #B5523A（181,82,58）
          const cvs = document.createElement('canvas'); cvs.width = 160; cvs.height = 160;
          const c2 = cvs.getContext('2d'); c2.drawImage(art['tiles/256.png'], 0, 0, 160, 160);
          const px = Array.from(c2.getImageData(80, 80, 1, 1).data);
          const pal256 = d.PALETTE[256].bg;
          // Next 迷你骨牌指标：L7+ I 形 16/32
          const mm = d.miniMetrics('I', 16, d.mini.nextW / 3, d.mini.nextH);
          const mctx = document.createElement('canvas').getContext('2d');
          mctx.font = `800 ${mm.fontSize}px ${d.FONT_STACK}`;
          const digitW = mctx.measureText('32').width;
          // 第三枚数字不透明：采样 nextCanvas 三个槽位的最大 alpha
          const nc = document.getElementById('nextCanvas'); const nctx = nc.getContext('2d');
          const img = nctx.getImageData(0, 0, nc.width, nc.height).data;
          const slotMax = [0, 0, 0];
          for (let y = 0; y < nc.height; y++) for (let x = 0; x < nc.width; x++) {
            const a = img[(y * nc.width + x) * 4 + 3];
            const slot = Math.min(2, Math.floor(x / (nc.width / 3)));
            if (a > slotMax[slot]) slotMax[slot] = a;
          }
          const nr = document.getElementById('nextCanvas').getBoundingClientRect();
          return {
            px, pal256, mm, digitW, slotMax,
            nextCss: { w: nr.width, h: nr.height },
            nextAlphas: d.nextAlphas,
          };
        });
        check(`${tag} 256 木牌内板像素 = #B5523A 且与调色板一致`, extra.px[0] === 181 && extra.px[1] === 82 && extra.px[2] === 58 && extra.pal256 === '#B5523A', JSON.stringify({ px: extra.px, pal: extra.pal256 }));
        check(`${tag} Next 扩大到约 150×44 且 L7+ I 形数字 ≥8px 不相粘`, extra.nextCss.w >= 150 && extra.nextCss.h >= 40 && extra.mm.tile >= 11 && extra.mm.fontSize >= 8 && extra.digitW <= extra.mm.inner, JSON.stringify({ css: extra.nextCss, tile: +extra.mm.tile.toFixed(2), fs: +extra.mm.fontSize.toFixed(2), digitW: +extra.digitW.toFixed(2), inner: +extra.mm.inner.toFixed(2) }));
        check(`${tag} Next 三枚透明度 ≥0.9 且第三枚数字不透明`, extra.nextAlphas.every((a) => a >= 0.9) && extra.slotMax[2] === 255 && extra.slotMax[0] === 255, JSON.stringify({ alphas: extra.nextAlphas, slotMax: extra.slotMax }));
        // 首局 HUD 目标提示：128 → 随里程碑更新到 2048
        const goalSteps = [];
        for (const mt of [0, 128, 256, 512, 1024, 2048]) {
          const gtxt = await page.evaluate(async (mt) => {
            const n = window.__nianlun; n.game.maxTile = mt;
            await new Promise((r) => setTimeout(r, 110));
            const el = document.getElementById('goalHint');
            const sp = document.querySelector('.score-plaque').getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return { text: el.textContent, hidden: el.hidden, inside: r.left >= sp.left && r.right <= sp.right && r.bottom <= sp.bottom + 0.5 };
          }, mt);
          goalSteps.push({ mt, ...gtxt });
        }
        const goalExpect = ['目标：合出 128', '目标：合出 256', '目标：合出 512', '目标：合出 1024', '目标：合出 2048', '目标达成！'];
        check(`${tag} 首局目标提示随里程碑 128→256→512→1024→2048 更新且不溢出木牌`, goalSteps.every((g, i) => !g.hidden && g.text === goalExpect[i] && g.inside), JSON.stringify(goalSteps.map((g) => g.text)));
        await page.evaluate(() => { window.__nianlun.game.maxTile = 0; });

        // 大分数压力：风级 12 + 123,456 / 12,345（首局目标提示同时显示）
        for (const val of [123456, 12345]) {
          const stress = await page.evaluate(async (val) => {
            const n = window.__nianlun; const g = n.game;
            g.score = val; g.level = 12; n.store.bestScore = val;
            await new Promise((r) => setTimeout(r, 160));
            const rr = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, top: b.top, bottom: b.bottom, right: b.right, left: b.left, w: b.width, h: b.height }; };
            const tr = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); const b = rg.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width, h: b.height }; };
            const scoreP = rr(document.querySelector('.score-plaque'));
            const bestP = rr(document.querySelector('.best-plaque'));
            const levelP = rr(document.querySelector('.level-plaque'));
            const pauseP = rr(document.getElementById('pauseBtn'));
            const scoreT = tr(document.getElementById('score'));
            const bestT = tr(document.getElementById('best'));
            const goalEl = document.getElementById('goalHint');
            const goalT = goalEl.hidden ? null : tr(goalEl);
            const goalR = goalEl.hidden ? null : rr(goalEl);
            const scoreBox = rr(document.getElementById('score'));
            return {
              scoreP, bestP, levelP, pauseP, scoreT, bestT, goalT, goalR, scoreBox,
              vw: innerWidth,
              scoreText: document.getElementById('score').textContent,
              bestText: document.getElementById('best').textContent,
              levelText: document.getElementById('levelPlaque').innerText.replace(/\s+/g, ' ').trim(),
              fontScore: getComputedStyle(document.getElementById('score')).fontSize,
              fontBest: getComputedStyle(document.getElementById('best')).fontSize,
            };
          }, val);
          const insideScore = stress.scoreT.left >= stress.scoreP.left + 1 && stress.scoreT.right <= stress.scoreP.right - 1;
          const insideBest = stress.bestT.left >= stress.bestP.left + 1 && stress.bestT.right <= stress.bestP.right - 1;
          const goalInside = !stress.goalT || (stress.goalT.left >= stress.scoreP.left + 1 && stress.goalT.right <= stress.scoreP.right - 1 && stress.goalR.top >= stress.scoreBox.bottom - 0.5 && stress.goalR.bottom <= stress.scoreP.bottom + 0.5);
          const noOverlap = stress.scoreP.right <= stress.bestP.left + 0.5 && stress.bestP.right <= stress.levelP.left + 0.5 && stress.levelP.right <= stress.pauseP.left + 0.5;
          const inView = stress.pauseP.right <= stress.vw + 0.5 && stress.scoreP.left >= 0;
          check(`${tag} HUD 大分数 ${val.toLocaleString('en-US')} 不溢出木牌/不重叠（风级 12，含目标小字）`, insideScore && insideBest && goalInside && noOverlap && inView && stress.scoreText === val.toLocaleString('en-US'), JSON.stringify({ insideScore, insideBest, goalInside, noOverlap, inView, scoreP: stress.scoreP, scoreT: stress.scoreT, bestP: stress.bestP, bestT: stress.bestT, levelP: stress.levelP, levelText: stress.levelText, fontScore: stress.fontScore, fontBest: stress.fontBest, goalT: stress.goalT, goalR: stress.goalR }));
          // 截图时机：趁该数值仍在屏上时立即截图（文件名与内容严格对应）
          await page.screenshot({ path: path.join(SHOTS, `hud-${val}-${c.w}x${c.h}.png`) });
        }
        await page.evaluate(() => { const n = window.__nianlun; n.game.score = 0; n.game.level = 1; n.game.maxTile = 0; n.store.bestScore = 0; });
        await page.waitForTimeout(120);
        // 按钮模式：≥48px 且不溢出
        await page.evaluate(() => window.__nianlun.actions.toggleSetting('buttons'));
        await page.waitForTimeout(150);
        const m2 = await layoutMetrics(page);
        check(`${tag} 按钮模式：6 个按钮可见且 ≥48px`, m2.ctrls.length === 6 && m2.ctrls.every((b) => b.w >= 48 && b.h >= 48 && b.x >= 0 && b.right <= c.w + 0.5 && b.bottom <= c.h + 0.5), JSON.stringify(m2.ctrls));
        const bgSizes = await page.evaluate(() => ({
          ctrls: Array.from(document.querySelectorAll('#buttons .ctrl')).map((b) => getComputedStyle(b).backgroundSize),
          pause: getComputedStyle(document.getElementById('pauseBtn')).backgroundSize,
        }));
        check(`${tag} 按钮/暂停图标使用 contain（不拉伸变形）`, bgSizes.ctrls.every((v) => v === 'contain') && bgSizes.pause === 'contain', JSON.stringify(bgSizes));
        check(`${tag} 按钮模式：不滚动且棋盘不缩小`, m2.scrollW <= c.w && m2.scrollH <= c.h && Math.abs(m2.cell - m.cell) < 0.01);
        await page.evaluate(() => window.__nianlun.actions.toggleSetting('buttons'));
        check(`${tag} 无控制台错误`, errors.length === 0, errors.join(' | '));
        await page.screenshot({ path: path.join(SHOTS, `game-${c.w}x${c.h}.png`) });
        await ctx.close();
      }
    }

    // ============================================================
    section('T2b 暗角顺序四角采样 + 眠树可见性/居中（320×568 / 390×844）');
    {
      for (const c of [{ w: 320, h: 568 }, { w: 390, h: 844 }]) {
        const { ctx, page, errors } = await newPage(browser, { width: c.w, height: c.h }, `${BASE}/src/index.html?seed=7&skipintro=1`);
        const tag = `${c.w}×${c.h}`;
        const vig = await page.evaluate(async () => {
          const n = window.__nianlun; const g = n.game;
          const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
          grid[0][0] = 256; grid[0][5] = 256; grid[8][0] = 256; grid[8][5] = 256; grid[4][2] = 256;
          g.debugSetGrid(grid); g.active = null; g.paused = true;
          await new Promise((r) => setTimeout(r, 220));
          const cvs = document.getElementById('board'); const bctx = cvs.getContext('2d');
          const cell = n.layout.cell, dpr = n.layout.dpr;
          const pts = [[0, 0], [5, 0], [0, 8], [5, 8], [2, 4]];
          const out = [];
          for (const [x, y] of pts) {
            const px = x * cell, py = (8 - y) * cell;
            const sx = Math.round((px + 0.14 * cell) * dpr);
            const sy = Math.round((py + 0.5 * cell) * dpr);
            const d = bctx.getImageData(sx, sy, 1, 1).data;
            const hex = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
            out.push({ cell: [x, y], rgb: [d[0], d[1], d[2]], contrast: n.debug.contrastRatio(hex, '#FFF7E2') });
          }
          return { cell, out };
        });
        check(`${tag} 256 木牌四角+中心实际渲染像素对比度 ≥4.5（暗角在木牌之下）`,
          vig.out.length === 5 && vig.out.every((p) => p.contrast >= 4.5 && Math.abs(p.rgb[0] - 181) <= 2 && Math.abs(p.rgb[1] - 82) <= 2 && Math.abs(p.rgb[2] - 58) <= 2),
          JSON.stringify(vig.out.map((p) => ({ c: p.cell, rgb: p.rgb, cr: +p.contrast.toFixed(2) }))));
        const tree = await page.evaluate(async () => {
          const n = window.__nianlun; const g = n.game; const bg = n.bgRenderer;
          g.paused = true;
          g.debugSetGrid(Array.from({ length: 11 }, () => new Array(6).fill(0)));
          g.active = null;
          const board = document.getElementById('board').getBoundingClientRect();
          const dpr = n.layout.dpr; const W = bg.canvas.width; const H = Math.floor(board.top * dpr);
          const grab = () => new Uint8ClampedArray(bg.ctx.getImageData(0, 0, W, H).data);
          const snap = async (mt) => { g.maxTile = mt; await new Promise((r) => setTimeout(r, 200)); return grab(); };
          const a = await snap(128); const b = await snap(512); const c = await snap(2048);
          const diff = (p, q) => {
            let count = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
            for (let i = 0; i < p.length; i += 4) {
              const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
              if (d > 24) {
                count++;
                const px = (i / 4) % W, py = Math.floor((i / 4) / W);
                if (px < minX) minX = px; if (px > maxX) maxX = px;
                if (py < minY) minY = py; if (py > maxY) maxY = py;
              }
            }
            return { count, minX, maxX, minY, maxY };
          };
          const d12 = diff(a, b), d23 = diff(b, c), d13 = diff(a, c);
          const centerX = (d13.minX + d13.maxX) / 2 / W;
          return { W, H, d12, d23, d13, centerX, boardTop: board.top };
        });
        const minDiff = c.w === 320 ? 500 : 3000;
        check(`${tag} 眠树 128→512→2048 在盘顶上方可见（色差>24 像素）`, tree.d12.count >= minDiff && tree.d23.count >= minDiff, JSON.stringify({ d12: tree.d12.count, d23: tree.d23.count, H: tree.H }));
        check(`${tag} 眠树水平居中（色差包围盒中心≈屏宽 1/2）`, tree.centerX >= 0.38 && tree.centerX <= 0.62, `centerX=${tree.centerX.toFixed(3)} bbox=[${tree.d13.minX},${tree.d13.maxX}] W=${tree.W}`);
        // 截图时机：在眠树 2048 状态、空盘、无弹层时立即截取（早于预览擦除与 showWin）
        await page.screenshot({ path: path.join(SHOTS, `tree-${c.w}x${c.h}.png`) });
        if (c.w === 320) {
          const cleared = await page.evaluate(async () => {
            const n = window.__nianlun; const g = n.game;
            const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
            grid[0][1] = 4; grid[0][2] = 4;
            g.debugSetGrid(grid); g.active = null; g.paused = true; g.level = 1;
            g.debugSetActive('I', [{ x: 0, y: 0, v: 4 }], 0, 0);
            await new Promise((r) => setTimeout(r, 240));
            const p = g.preview();
            const cvs = document.getElementById('board'); const bctx = cvs.getContext('2d');
            const cell = n.layout.cell, dpr = n.layout.dpr;
            const sample = (cx, cy) => {
              const d = bctx.getImageData(Math.round((cx * cell + 0.25 * cell) * dpr), Math.round(((8 - cy) * cell + 0.5 * cell) * dpr), 1, 1).data;
              return [d[0], d[1], d[2]];
            };
            return {
              clearedCells: p.clearedCells, resultCells: p.resultCells, grid: p.grid[0].slice(0, 3),
              clearedPx: sample(1, 0), resultPx: sample(0, 0), keptPx: sample(2, 0),
            };
          });
          const lum = (rgb) => { const a = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
          check('预览擦除：被合并清空的旧格覆盖暗色（不残留旧牌），结果格/保留格显示正常',
            cleared.clearedCells.length === 1 && cleared.clearedCells[0].x === 1 && cleared.clearedCells[0].y === 0 && cleared.clearedCells[0].value === 4
            && cleared.resultCells.some((r) => r.x === 0 && r.y === 0 && r.v === 8)
            && cleared.grid[0] === 8 && cleared.grid[1] === 0 && cleared.grid[2] === 4
            && lum(cleared.clearedPx) < 0.06 && lum(cleared.resultPx) > 0.45 && lum(cleared.keptPx) > 0.45,
            JSON.stringify({ clearedCells: cleared.clearedCells, resultCells: cleared.resultCells, clearedPx: cleared.clearedPx, resultPx: cleared.resultPx, keptPx: cleared.keptPx }));
          const winFit = await page.evaluate(async () => {
            window.__nianlun.actions.showWin();
            await new Promise((r) => setTimeout(r, 350));
            const sh = document.getElementById('sheet');
            const imgs = Array.from(sh.querySelectorAll('.sheet-art img')).map((im) => ({ w: im.naturalWidth, h: im.getBoundingClientRect().height }));
            return { ch: sh.clientHeight, sh: sh.scrollHeight, imgs, overlay: window.__nianlun.overlay };
          });
          check('320×568 千年轮卡片完整显示不滚动（含花树+芽灵插画）', winFit.sh <= winFit.ch + 1 && winFit.overlay === 'win' && winFit.imgs.length >= 2 && winFit.imgs.every((i) => i.w > 0 && i.h > 30), JSON.stringify(winFit));
          await page.screenshot({ path: path.join(SHOTS, 'win-320x568.png') });
        }
        check(`${tag} 无控制台错误`, errors.length === 0, errors.join(' | '));
        await ctx.close();
      }
    }

    // ============================================================
    section('T3 键盘 / 按钮 / Hold / 暂停 / 预览开关（375×667）');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 375, height: 667 }, `${BASE}/src/index.html?seed=99&skipintro=1`);
      await setT(page);
      let s0 = await state(page);
      await page.keyboard.press('ArrowRight');
      let s1 = await state(page);
      check('键盘 → 右移一格', s1.active.x === s0.active.x + 1);
      await page.keyboard.press('ArrowLeft');
      s1 = await state(page);
      check('键盘 ← 左移一格', s1.active.x === s0.active.x);
      await page.keyboard.press('ArrowUp');
      s1 = await state(page);
      check('键盘 ↑ 顺时针旋转（T 型）', s1.active.rot === 1 && s1.active.cells.some((c) => c.x === 2 && c.y === 8 && c.y < 9));
      await page.keyboard.press('z');
      s1 = await state(page);
      check('键盘 Z 逆时针旋转', s1.active.rot === 0);
      await page.keyboard.press('Space');
      s1 = await state(page);
      check('空格硬降立即锁定', s1.locked === s0.locked + 1 && s1.score > s0.score);

      // Hold
      await setT(page, 'clearHold');
      await page.keyboard.press('c');
      s1 = await state(page);
      check('C 暂存当前块', s1.hold === 'T' && s1.holdUsed === true);
      const holdBefore = s1.hold;
      await page.keyboard.press('c');
      await page.waitForTimeout(60);
      s1 = await state(page);
      const toastText = await page.evaluate(() => document.getElementById('toast').textContent);
      check('同一块第二次 Hold 被忽略并提示', s1.hold === holdBefore && s1.holdUsed === true && toastText.includes('暂存'));

      // 暂停
      await page.keyboard.press('p');
      await page.waitForTimeout(150);
      s1 = await state(page);
      check('P 暂停并显示暂停弹层', s1.overlay === 'pause' && s1.paused === true);
      const cellsBefore = JSON.stringify(s1.active.cells);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Space');
      const s2 = await state(page);
      check('暂停时输入不改变盘面', JSON.stringify(s2.active.cells) === cellsBefore && s2.locked === s1.locked);
      await page.locator('[data-action="resume"]').click();
      await page.waitForTimeout(100);
      s1 = await state(page);
      check('点击继续恢复游戏', s1.overlay === null && s1.paused === false);

      // 预览开关
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('preview'));
      await page.waitForTimeout(120);
      const pOff = await page.evaluate(() => document.getElementById('previewInfo').textContent);
      check('关闭预览显示「预览已关闭」', pOff.includes('预览已关闭'), pOff);
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('preview'));
      await page.waitForTimeout(120);
      const pOn = await page.evaluate(() => document.getElementById('previewInfo').textContent);
      check('开启预览显示合并/开花/得分提示', pOn.length > 0 && !pOn.includes('预览已关闭'), pOn);

      // 按钮栏
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('buttons'));
      await page.waitForTimeout(120);
      await setT(page, 'clearHold');
      const b0 = await state(page);
      await page.locator('#buttons [data-act="right"]').click();
      let b1 = await state(page);
      check('按钮 ▶ 右移', b1.active.x === b0.active.x + 1);
      await page.locator('#buttons [data-act="left"]').click();
      await page.locator('#buttons [data-act="rotate"]').click();
      b1 = await state(page);
      check('按钮 ◀ / ⟳ 左移并旋转', b1.active.x === b0.active.x && b1.active.rot === 1);
      await page.locator('#buttons [data-act="hold"]').click();
      b1 = await state(page);
      check('按钮 叶 暂存', b1.hold === 'T' && b1.holdUsed === true);
      await setT(page, 'clearHold');
      const b2 = await state(page);
      // 按住软降按钮
      const softBox = await page.locator('#buttons [data-act="soft"]').boundingBox();
      await page.mouse.move(softBox.x + softBox.width / 2, softBox.y + softBox.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(320);
      await page.mouse.up();
      await page.waitForTimeout(80);
      const b3 = await state(page);
      check('按钮 ▼ 按住软降并计分', b3.score > b2.score && b3.locked === b2.locked, `${b2.score}->${b3.score}`);
      await setT(page);
      await page.locator('#buttons [data-act="drop"]').click();
      const b4 = await state(page);
      check('按钮 ⤓ 硬降锁定', b4.locked === b3.locked + 1);
      // 左手布局
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('leftHand'));
      await page.waitForTimeout(100);
      const reversed = await page.evaluate(() => document.getElementById('buttons').classList.contains('left-hand'));
      check('左手布局切换生效', reversed === true);
      // 操作说明：手势阈值、双击不先旋转、Hold 重要性
      await page.keyboard.press('p');
      await page.waitForTimeout(160);
      await page.locator('#sheet [data-action="help"]').click();
      await page.waitForTimeout(160);
      const helpText = await page.evaluate(() => document.getElementById('sheet').innerText);
      check('操作说明：双击不先旋转/快速下滑阈值分开说明/手势阈值/Hold 重要性', ['不会先旋转', '≥1.5 格', '≥0.6px/ms', '0.33 秒', '0.55 格', '0.9 格', '叶袋（Hold）是冲 2048 的关键'].every((t) => helpText.includes(t)), helpText.slice(0, 140));
      await page.locator('#sheet [data-action="back"]').click();
      await page.waitForTimeout(140);
      await page.locator('#sheet [data-action="resume"]').click();
      await page.waitForTimeout(140);
      check('T3 无控制台错误', errors.length === 0, errors.join(' | '));
      await page.screenshot({ path: path.join(SHOTS, 'buttons-375.png') });
      await ctx.close();
    }

    // ============================================================
    section('T4 触控手势：轻点旋转 / 拖动 / 快速下滑 / 双击 / 上滑暂存 / 按住软降');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 375, height: 667 }, `${BASE}/src/index.html?seed=123&skipintro=1`);
      const box = await page.locator('#stage').boundingBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const cell = (await state(page)).cell;

      // 轻点旋转：延迟约 0.33s 确认不是双击
      await setT(page);
      let a = await state(page);
      await page.mouse.click(cx, cy, { delay: 30 });
      await page.waitForTimeout(110);
      const midTap = await state(page);
      check('轻点后约 0.33s 内暂不旋转（等待区分双击）', midTap.active.rot === 0 && midTap.locked === a.locked, `rot=${midTap.active.rot}`);
      await page.waitForTimeout(330);
      let b = await state(page);
      check('轻点棋盘（未双击）→ 延迟后顺时针旋转', b.active.rot === 1 && b.locked === a.locked, `rot=${b.active.rot}`);

      // 轻点 → 320ms 内同点再次按下并拖动：先补执行待旋转，再执行拖动（最终既旋转又移动）
      await setT(page);
      a = await state(page);
      await page.mouse.click(cx, cy, { delay: 20 });
      await page.waitForTimeout(80);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + cell * 0.6, cy, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(450);
      b = await state(page);
      check('轻点→320ms 内同点按下拖动：最终既旋转又移动（不丢第一击旋转）', b.active.rot === 1 && b.active.x === a.active.x + 1 && b.locked === a.locked, JSON.stringify({ rot: b.active.rot, x0: a.active.x, x1: b.active.x, locked: b.locked }));

      // 水平拖动 1.2 格 → 右移 2 格
      await setT(page);
      a = await state(page);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + cell * 1.2, cy, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      b = await state(page);
      check('水平拖动 1.2 格 → 右移 2 格', b.active.x === a.active.x + 2, `${a.active.x} -> ${b.active.x}`);
      // 左拖
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - cell * 0.6, cy, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      const c = await state(page);
      check('左拖 0.6 格 → 左移 1 格', c.active.x === b.active.x - 1, `${b.active.x} -> ${c.active.x}`);

      // 快速下滑硬降
      await setT(page);
      a = await state(page);
      const topY = cy - cell * 2;
      await page.mouse.move(cx, topY);
      await page.mouse.down();
      await page.mouse.move(cx, topY + cell * 2.2, { steps: 3 });
      await page.mouse.up();
      await page.waitForTimeout(120);
      b = await state(page);
      check('快速下滑（≥1.5 格且 ≥0.6px/ms）→ 硬降锁定', b.locked === a.locked + 1, `locked ${a.locked} -> ${b.locked}`);

      // 双击硬降：不先旋转
      await page.evaluate(() => {
        const g = window.__nianlun.game;
        g.debugSetGrid(Array.from({ length: 11 }, () => new Array(6).fill(0)));
        g.score = 0;
      });
      await setT(page);
      a = await state(page);
      await page.mouse.click(cx, cy, { delay: 20 });
      await page.waitForTimeout(70);
      await page.mouse.click(cx, cy, { delay: 20 });
      await page.waitForTimeout(160);
      b = await state(page);
      const dtGrid = await page.evaluate(() => window.__nianlun.game.grid);
      const uprightT = dtGrid[0][1] === 2 && dtGrid[0][2] === 4 && dtGrid[0][3] === 2 && dtGrid[1][2] === 2 && dtGrid[0][0] === 0 && dtGrid[1][1] === 0;
      check('双击 → 直接硬降且不先旋转（T 正立落底）', b.locked === a.locked + 1 && uprightT, JSON.stringify({ locked: [a.locked, b.locked], row0: dtGrid[0], row1: dtGrid[1] }));
      await page.waitForTimeout(380);
      const afterDouble = await state(page);
      check('双击后不补触发旋转', afterDouble.active.rot === 0, `rot=${afterDouble.active.rot}`);

      // 上滑暂存
      await setT(page, 'clearHold');
      a = await state(page);
      await page.mouse.move(cx, cy + cell);
      await page.mouse.down();
      await page.mouse.move(cx, cy + cell - cell * 1.4, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(120);
      b = await state(page);
      check('上滑 → 暂存（Hold）', b.hold === 'T' && b.holdUsed === true, JSON.stringify({ hold: b.hold, used: b.holdUsed }));

      // 按住下拖软降
      await setT(page, 'clearHold');
      a = await state(page);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx, cy + cell * 0.7, { steps: 3 });
      await page.waitForTimeout(300);
      const during = await state(page);
      await page.mouse.up();
      await page.waitForTimeout(120);
      const after = await state(page);
      await page.waitForTimeout(250);
      const later = await state(page);
      check('按住下拖 → 软降并每格 +1 分', during.score > a.score && during.locked === a.locked, `${a.score} -> ${during.score}`);
      check('松手后停止软降（分数不再增加）', later.score === after.score, `${after.score} -> ${later.score}`);
      check('T4 无控制台错误', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ============================================================
    section('T5 胜利冻结/继续无尽、树眠重开、localStorage 持久化');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 375, height: 667 }, `${BASE}/src/index.html?seed=42&skipintro=1`);
      await page.evaluate(() => {
        const g = window.__nianlun.game;
        const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
        grid[0][0] = 1024;
        g.debugSetGrid(grid);
        g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }], 0, 1);
        g.queue[0] = 'T';
      });
      await page.keyboard.press('Space');
      await page.waitForTimeout(350);
      let s = await state(page);
      const g1 = await page.evaluate(() => ({ grid: window.__nianlun.game.grid, score: window.__nianlun.game.score, maxTile: window.__nianlun.game.maxTile }));
      const showcase = await page.evaluate(() => ({
        active: window.__nianlun.showcase,
        hidden: document.getElementById('winShowcase').hidden,
        title: document.querySelector('#winShowcase .ws-title').textContent,
        sub: document.querySelector('#winShowcase .ws-sub').textContent,
        uiOpacity: getComputedStyle(document.getElementById('ui')).opacity,
        toastHidden: document.getElementById('toast').hidden,
      }));
      check('合成 2048：先展示花树（冻结、不生成下一块、不弹结算卡）', g1.grid[0][0] === 2048 && g1.score === 2048 && s.winPending === true && s.active === null && s.overlay === null && showcase.active && !showcase.hidden && showcase.title === '千年轮' && showcase.toastHidden, JSON.stringify({ overlay: s.overlay, winPending: s.winPending, active: s.active, showcase }));
      check('胜利冻结：队列未消耗', s.queue[0] === 'T', JSON.stringify(s.queue));
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(SHOTS, 'win-showcase-375.png') });
      const frozen = await page.evaluate(() => {
        const n = window.__nianlun;
        return { move: n.actions.actMove(-1), drop: n.actions.actHardDrop(), hold: n.actions.actHold(), paused: n.game.paused, active: n.game.active, showcase: n.showcase };
      });
      check('花树展示期间输入被冻结', frozen.move === false && frozen.drop === false && frozen.hold === false && frozen.paused === true && frozen.active === null && frozen.showcase === true, JSON.stringify(frozen));
      // 点击任意处跳过花树展示 → 千年轮结算卡
      await page.mouse.click(187, 333);
      await page.waitForTimeout(420);
      s = await state(page);
      const winArt = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet .sheet-art img')).map((im) => ({ w: im.naturalWidth, h: im.getBoundingClientRect().height })));
      check('点击跳过展示 → 显示千年轮结算卡（含花树+芽灵插画）', s.overlay === 'win' && s.sheetLen > 100 && winArt.length >= 2 && winArt.every((i) => i.w > 0 && i.h > 30), JSON.stringify({ overlay: s.overlay, winArt }));
      const winStats = await page.evaluate(() => { const out = {}; document.querySelectorAll('#sheet .stat').forEach((st) => { out[st.querySelector('.k').textContent] = st.querySelector('.v').textContent; }); return out; });
      check('千年轮结算：最高回响 maxEcho<2 显示「—」而非 ×1', winStats['最高回响'] === '—' && winStats['最长连锁'] === '1', JSON.stringify(winStats));
      await page.screenshot({ path: path.join(SHOTS, 'win-375.png') });
      const snap = await page.evaluate(() => ({ grid: JSON.stringify(window.__nianlun.game.grid), score: window.__nianlun.game.score, locked: window.__nianlun.game.lockedCount }));
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Space');
      await page.waitForTimeout(120);
      const snap2 = await page.evaluate(() => ({ grid: JSON.stringify(window.__nianlun.game.grid), score: window.__nianlun.game.score, locked: window.__nianlun.game.lockedCount, active: !!window.__nianlun.game.active }));
      check('胜利弹窗期间输入被冻结', snap2.grid === snap.grid && snap2.score === snap.score && snap2.locked === snap.locked && snap2.active === false);

      await page.locator('[data-action="endless"]').click();
      await page.waitForTimeout(200);
      s = await state(page);
      check('继续无尽：解除冻结且只生成一块', s.overlay === null && s.active !== null && s.active.type === 'T' && s.winAcked === true && s.winPending === false && s.locked === 1, JSON.stringify({ active: s.active && s.active.type, locked: s.locked }));
      const queueLen = await page.evaluate(() => window.__nianlun.game.queue.length);
      check('继续后队列补足到 5 且不重复生成', queueLen === 5);
      await page.keyboard.press('Space');
      await page.waitForTimeout(150);
      s = await state(page);
      check('继续后可正常落子', s.locked === 2 && s.overlay === null);

      // 树眠
      await page.evaluate(() => {
        const g = window.__nianlun.game;
        const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
        grid[10][2] = 2; grid[10][3] = 4;
        g.debugSetGrid(grid);
        g.queue[0] = 'O';
        g.debugSetActive('T', [{ x: 0, y: 0, v: 2 }], 0, 0);
      });
      await page.keyboard.press('Space');
      await page.waitForTimeout(350);
      s = await state(page);
      const overArt = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet .sheet-art img')).map((im) => ({ w: im.naturalWidth, h: im.getBoundingClientRect().height })));
      check('出生位被占 → 树眠结算弹层（含眠树+瞌睡芽灵插画）', s.state === 'over' && s.overlay === 'over' && s.sheetLen > 100 && overArt.length >= 2 && overArt.every((i) => i.w > 0 && i.h > 30), JSON.stringify(overArt));
      await page.screenshot({ path: path.join(SHOTS, 'over-375.png') });
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('nianlun-forest-v3')));
      check('树眠后 localStorage 写入最高分/年轮/块数/设置', stored && stored.bestScore >= 2048 && stored.bestTile >= 2048 && stored.bestPieces >= 2 && stored.gamesPlayed >= 1, JSON.stringify(stored && { bestScore: stored.bestScore, bestTile: stored.bestTile, bestPieces: stored.bestPieces, gamesPlayed: stored.gamesPlayed }));

      await page.locator('[data-action="restart"]').click();
      await page.waitForTimeout(200);
      s = await state(page);
      check('再来一局：新局状态归零', s.overlay === null && s.mode === 'game' && s.score === 0 && s.locked === 0 && s.state === 'playing' && s.active !== null);
      const afterRestart = await page.evaluate(() => ({
        interval: window.__nianlun.game.dropInterval(false), soft: window.__nianlun.game.dropInterval(true),
        games: window.__nianlun.store.gamesPlayed, first: window.__nianlun.firstGame,
        goalHidden: document.getElementById('goalHint').hidden,
      }));
      check('树眠后重开不再 ×0.85（首局仅一局）且隐藏首局目标提示', Math.abs(afterRestart.interval - 1.0) < 1e-9 && Math.abs(afterRestart.soft - 1 / 12) < 1e-9 && afterRestart.games >= 2 && afterRestart.first === false && afterRestart.goalHidden === true, JSON.stringify(afterRestart));
      // 暂停重开：也不应回到 ×0.85
      await page.keyboard.press('p');
      await page.waitForTimeout(160);
      await page.locator('#sheet [data-action="restart"]').click();
      await page.waitForTimeout(200);
      const pauseRestart = await page.evaluate(() => ({
        interval: window.__nianlun.game.dropInterval(false), games: window.__nianlun.store.gamesPlayed,
        first: window.__nianlun.firstGame, overlay: window.__nianlun.overlay, score: window.__nianlun.game.score,
      }));
      check('暂停重开不再 ×0.85 且 gamesPlayed 递增', Math.abs(pauseRestart.interval - 1.0) < 1e-9 && pauseRestart.games >= 3 && pauseRestart.first === false && pauseRestart.overlay === null && pauseRestart.score === 0, JSON.stringify(pauseRestart));

      // 设置持久化：静音 + 预览关闭 + 按钮模式
      await page.keyboard.press('p');
      await page.waitForTimeout(150);
      await page.locator('#sheet [data-action="settings"]').click();
      await page.waitForTimeout(120);
      await page.locator('[data-action="toggle:mute"]').click();
      await page.locator('[data-action="toggle:preview"]').click();
      await page.locator('[data-action="toggle:buttons"]').click();
      await page.waitForTimeout(120);
      await page.locator('[data-action="back"]').click();
      await page.waitForTimeout(120);
      await page.locator('[data-action="resume"]').click();
      await page.waitForTimeout(120);
      const stored2 = await page.evaluate(() => JSON.parse(localStorage.getItem('nianlun-forest-v3')).settings);
      check('设置变更写入 localStorage', stored2.mute === true && stored2.preview === false && stored2.buttons === true, JSON.stringify(stored2));
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 12000 });
      await page.waitForTimeout(300);
      const afterReload = await page.evaluate(() => ({ overlay: window.__nianlun.overlay, settings: window.__nianlun.settings, best: window.__nianlun.store.bestScore, buttonsHidden: document.getElementById('buttons').hidden, muted: window.__nianlun.audio.muted }));
      check('刷新后保留最高分与设置', afterReload.best >= 2048 && afterReload.settings.mute === true && afterReload.settings.preview === false && afterReload.settings.buttons === true && afterReload.muted === true, JSON.stringify(afterReload));
      check('T5 无控制台错误', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ============================================================
    section('T6 音频状态、页面隐藏暂停、帧率与性能');
    {
      const { ctx, page, errors } = await newPage(browser, { width: 375, height: 667 }, `${BASE}/src/index.html?seed=5&skipintro=1`);
      const pre = await page.evaluate(() => ({ ctx: window.__nianlun.audio.ctx === null, state: window.__nianlun.audio.state }));
      check('初始音频未创建（suspended/none）', pre.ctx && (pre.state === 'none' || pre.state === 'suspended'), JSON.stringify(pre));

      // 首次点击解锁
      await page.mouse.click(180, 330);
      await page.waitForTimeout(250);
      const unlocked = await page.evaluate(() => ({ unlocked: window.__nianlun.audio.unlocked, state: window.__nianlun.audio.ctx && window.__nianlun.audio.ctx.state }));
      check('首次 pointerdown 后解锁并 running', unlocked.unlocked && unlocked.state === 'running', JSON.stringify(unlocked));

      // 静音
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('mute'));
      await page.waitForTimeout(220);
      const muted = await page.evaluate(() => ({ muted: window.__nianlun.audio.engine.getState().muted, gain: window.__nianlun.audio.engine.masterGain.gain.value }));
      check('静音后主增益降为 0', muted.muted === true && muted.gain <= 0.001, JSON.stringify(muted));
      await page.evaluate(() => window.__nianlun.actions.toggleSetting('mute'));
      await page.waitForTimeout(220);
      const unmuted = await page.evaluate(() => window.__nianlun.audio.engine.masterGain.gain.value);
      check('取消静音后主增益恢复（≤0.8）', unmuted > 0.05 && unmuted <= 0.801, `gain=${unmuted}`);

      // 暂停挂起
      await page.keyboard.press('p');
      await page.waitForTimeout(320);
      let a = await page.evaluate(() => ({ overlay: window.__nianlun.overlay, ctx: window.__nianlun.audio.ctx.state }));
      check('暂停后音频 suspend', a.overlay === 'pause' && a.ctx === 'suspended', JSON.stringify(a));
      await page.locator('[data-action="resume"]').click();
      await page.waitForTimeout(250);
      a = await page.evaluate(() => window.__nianlun.audio.ctx.state);
      check('继续后音频恢复 running', a === 'running', a);

      // 页面隐藏自动暂停
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(350);
      a = await page.evaluate(() => ({ overlay: window.__nianlun.overlay, paused: window.__nianlun.game.paused, ctx: window.__nianlun.audio.ctx.state, locked: window.__nianlun.game.lockedCount }));
      check('页面隐藏 → 自动暂停并挂起音频', a.overlay === 'pause' && a.paused === true && a.ctx === 'suspended', JSON.stringify(a));
      await page.waitForTimeout(300);
      const a2 = await page.evaluate(() => ({ locked: window.__nianlun.game.lockedCount, score: window.__nianlun.game.score }));
      check('隐藏期间 tick 不推进', a2.locked === a.locked);
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(250);
      a = await page.evaluate(() => ({ overlay: window.__nianlun.overlay, paused: window.__nianlun.game.paused, ctx: window.__nianlun.audio.ctx.state }));
      check('恢复可见后保持暂停等待玩家继续', a.overlay === 'pause' && a.paused === true && a.ctx === 'suspended', JSON.stringify(a));
      await page.locator('[data-action="resume"]').click();
      await page.waitForTimeout(250);
      a = await page.evaluate(() => window.__nianlun.audio.ctx.state);
      check('玩家点击继续后音频恢复', a === 'running', a);

      // 帧率
      const fps = await page.evaluate(() => new Promise((resolve) => {
        let frames = 0; const t0 = performance.now();
        function tick(t) { frames++; if (t - t0 < 1200) requestAnimationFrame(tick); else resolve({ frames, ms: t - t0 }); }
        requestAnimationFrame(tick);
      }));
      const fpsVal = fps.frames / (fps.ms / 1000);
      check('中端/桌面无头浏览器帧率 ≥ 45fps', fpsVal >= 45, `${fpsVal.toFixed(1)} fps (${fps.frames} frames)`);

      // 页内 preview + 落子模拟耗时
      const perf = await page.evaluate(() => {
        const n = window.__nianlun; const g = n.game;
        const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
        const pats = [[2, 4, 2, 4, 2, 4], [4, 2, 4, 2, 4, 2]];
        for (let y = 0; y < 4; y++) grid[y] = pats[y % 2].slice();
        g.debugSetGrid(grid);
        g.debugSetActive('T', [{ x: 1, y: 4, v: 2 }, { x: 2, y: 4, v: 4 }, { x: 3, y: 4, v: 2 }, { x: 2, y: 5, v: 2 }], 2, 4);
        const times = [];
        for (let i = 0; i < 400; i++) {
          const t0 = performance.now();
          const p = g.preview();
          times.push(performance.now() - t0);
          if (!p) break;
        }
        times.sort((a, b) => a - b);
        return { avg: times.reduce((a, b) => a + b, 0) / times.length, p99: times[Math.floor(times.length * 0.99)], n: times.length };
      });
      check('页内单次预览模拟平均 <1ms', perf.avg < 1, JSON.stringify(perf));

      // 粒子上限：触发开花/合并后粒子 ≤40
      const poolInfo = await page.evaluate(async () => {
        const n = window.__nianlun;
        for (let i = 0; i < 6; i++) n.actions.actHardDrop();
        return { len: n.pool.length, cap: n.pool.cap };
      });
      check('粒子池上限 40 且实际 ≤40', poolInfo.cap === 40 && poolInfo.len <= 40, JSON.stringify(poolInfo));
      check('T6 无控制台错误', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }

    // ============================================================
    section('T7 单文件离线版（file:// 直接打开，无外部网络请求）');
    {
      const fileUrl = 'file:///' + path.join(ROOT, 'nianlun-forest.html').replace(/\\/g, '/') + '?seed=7&skipintro=1';
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      const errors = []; const reqs = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
      page.on('request', (r) => { if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) reqs.push(r.url()); });
      await page.goto(fileUrl, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__nianlun && window.__nianlun.ready, null, { timeout: 15000 });
      await page.waitForTimeout(500);
      const info = await page.evaluate(() => {
        const n = window.__nianlun; const art = n.boardRenderer.art;
        return {
          assets: Object.keys(window.__ASSETS__ || {}).length,
          tiles: art['tiles/2048.png'] ? art['tiles/2048.png'].naturalWidth : 0,
          base: art['board/base.png'] ? art['board/base.png'].naturalWidth : 0,
          frame: art['board/frame.png'] ? art['board/frame.png'].naturalWidth : 0,
          sky: art['bg/sky.webp'] ? art['bg/sky.webp'].naturalWidth : 0,
          cell: n.layout.cell, mode: n.mode, overlay: n.overlay,
          scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
        };
      });
      check('单文件内联全部素材（55 项）且全部解码成功', info.assets >= 55 && info.tiles === 160 && info.base === 768 && info.frame === 832 && info.sky === 864, JSON.stringify(info));
      check('单文件版布局正确（390×844 cell≈59.8，不滚动）', Math.abs(info.cell - 59.8) < 0.08 && info.scrollW <= 390 && info.scrollH <= 844, JSON.stringify(info));
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Space');
      await page.waitForTimeout(200);
      const s = await state(page);
      check('单文件版可正常操作与落子', s.locked === 1 && s.overlay === null);
      const anchor = await page.evaluate(() => {
        const b = document.getElementById('board').getBoundingClientRect();
        const c = document.getElementById('cloudLine').getBoundingClientRect();
        const t = document.getElementById('tray').getBoundingClientRect();
        return { boardTop: b.top, cloudBottom: c.bottom, cloudTop: c.top, trayBottom: t.bottom };
      });
      check('单文件版云线锚定框顶/盘顶', Math.abs(anchor.cloudBottom - anchor.boardTop) <= 1.6 && anchor.cloudTop >= anchor.trayBottom - 1.5, JSON.stringify(anchor));
      // 千年轮花树展示自动结束（不点击也进入结算卡）
      await page.evaluate(() => {
        const g = window.__nianlun.game;
        const grid = Array.from({ length: 11 }, () => new Array(6).fill(0));
        grid[0][0] = 1024;
        g.debugSetGrid(grid);
        g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }], 0, 1);
        g.queue[0] = 'T';
      });
      await page.keyboard.press('Space');
      await page.waitForTimeout(350);
      const sc1 = await page.evaluate(() => ({ showcase: window.__nianlun.showcase, overlay: window.__nianlun.overlay }));
      await page.waitForTimeout(2700);
      const sc2 = await page.evaluate(() => ({ showcase: window.__nianlun.showcase, overlay: window.__nianlun.overlay, hidden: document.getElementById('winShowcase').hidden, sheetLen: document.getElementById('sheet').innerHTML.length }));
      check('花树展示约 2.4s 后自动进入千年轮结算卡', sc1.showcase === true && sc2.showcase === false && sc2.overlay === 'win' && sc2.hidden === true && sc2.sheetLen > 100, JSON.stringify({ sc1, sc2 }));
      await page.screenshot({ path: path.join(SHOTS, 'singlefile-win-390x844.png') });
      await page.locator('[data-action="restart"]').click();
      await page.waitForTimeout(260);
      const sfRestart = await page.evaluate(() => ({
        interval: window.__nianlun.game.dropInterval(false), games: window.__nianlun.store.gamesPlayed,
        first: window.__nianlun.firstGame, overlay: window.__nianlun.overlay,
      }));
      check('单文件版：胜利后重开不再 ×0.85（gamesPlayed 递增）', Math.abs(sfRestart.interval - 1.0) < 1e-9 && sfRestart.games >= 2 && sfRestart.first === false && sfRestart.overlay === null, JSON.stringify(sfRestart));
      check('单文件版零外部网络请求', reqs.length === 0, reqs.join(', '));
      check('单文件版无控制台错误', errors.length === 0, errors.join(' | '));
      await page.screenshot({ path: path.join(SHOTS, 'singlefile-390x844.png') });
      await ctx.close();
    }

    // 构建产物存在性
    section('T8 交付物检查');
    {
      for (const f of ['nianlun-forest.html', 'dist/index.html', 'nianlun-forest-h5.zip', 'README.md', 'docs/ACCEPTANCE.md']) {
        check(`存在 ${f}`, fs.existsSync(path.join(ROOT, f)));
      }
      const zip = fs.readFileSync(path.join(ROOT, 'nianlun-forest-h5.zip'));
      check('zip 魔数 PK 且包含 index.html', zip[0] === 0x50 && zip[1] === 0x4b && zip.includes(Buffer.from('index.html')));
      const guide = fs.readFileSync(path.join(ROOT, 'docs', 'ART_GUIDE.md'), 'utf8');
      check('ART_GUIDE 已同步 #B5523A/4.64（无过期 #B0552F/4.69）', guide.includes('#B5523A') && guide.includes('4.64') && !guide.includes('#B0552F') && !guide.includes('4.69'));
      const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
      check('README 同步 Hold 关键性 / 双击不先旋转 / 首局定义 / 触控尺寸', ['Hold', '双击', '首局', '48px', '44px'].every((t) => readme.includes(t)));
      const palJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'assets', 'art', 'palette.json'), 'utf8'));
      const paletteSrc = fs.readFileSync(path.join(ROOT, 'src', 'render', 'palette.js'), 'utf8');
      check('palette.json / palette.js 256 档一致为 #B5523A', palJson['256'].fill === '#B5523A' && Math.abs(palJson['256'].ratio - 4.64) < 0.02 && paletteSrc.includes("256: { bg: '#B5523A'"), JSON.stringify(palJson['256']));
    }
  } finally {
    await browser.close();
    try { server.kill(); } catch (e) { /* ignore */ }
  }

  console.log(`\n===== E2E 汇总：${results.length - failed}/${results.length} 通过，${failed} 失败 =====`);
  fs.writeFileSync(path.join(ROOT, 'docs', 'e2e-last-run.json'), JSON.stringify({ at: new Date().toISOString(), total: results.length, failed, results }, null, 2));
  if (failed > 0) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
