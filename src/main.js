// 《年轮之森》主入口：状态机、渲染循环、输入动作、界面与存档

import {
  W, H, VISIBLE_ROWS, PARTICLE_CAP, MILESTONES, baseForLevel, windName, seasonName,
  COMPACT_CHROME, NORMAL_CHROME, COMPACT_BREAKPOINT,
} from './core/config.js';
import { Game } from './core/engine.js';
import { loadStore, saveStore } from './core/storage.js';
import { TUTORIAL_STEPS, setupTutorialStep } from './core/tutorial.js';
import { ParticlePool } from './render/particles.js';
import { BackgroundRenderer } from './render/background.js';
import { BoardRenderer } from './render/board.js';
import { setupMiniCanvas, drawNext, drawHold, drawSprite, miniMetrics } from './render/mini.js';
import { AudioEngine } from './audio/audio.js';
import { attachInput } from './ui/input.js';
import { loadArt, assetUrl } from './render/assets.js';
import { PALETTE, fontSizeFor, contrastRatio, canvasFont, FONT_STACK, ICON_STAGES, stageIndex } from './render/palette.js';

const $ = (id) => document.getElementById(id);
const els = {
  app: $('app'), ui: $('ui'), bg: $('bg'), hud: $('hud'), score: $('score'), best: $('best'),
  levelPlaque: $('levelPlaque'), season: $('season'), wind: $('wind'), windName: $('windName'),
  pauseBtn: $('pauseBtn'), tray: $('tray'), holdGroup: $('holdGroup'),
  holdCanvas: $('holdCanvas'), nextCanvas: $('nextCanvas'), spriteCanvas: $('spriteCanvas'),
  cloudLine: $('cloudLine'), cloudPill: $('cloudPill'), previewInfo: $('previewInfo'),
  stage: $('stage'), board: $('board'), frameCanvas: $('frameCanvas'), controls: $('controls'), hint: $('hint'),
  nextGroup: $('nextGroup'),
  skipTutorial: $('skipTutorial'), buttons: $('buttons'),
  toast: $('toast'), overlay: $('overlay'), sheet: $('sheet'), winShowcase: $('winShowcase'),
  goalHint: $('goalHint'),
};

const params = new URLSearchParams(location.search);
const fixedSeed = params.has('seed') ? Number(params.get('seed')) : null;

const store = loadStore();
let settings = store.settings;
const pool = new ParticlePool(PARTICLE_CAP);
const bg = new BackgroundRenderer(els.bg, {});
bg.setPool(pool);
const board = new BoardRenderer(els.board, { frameCanvas: els.frameCanvas, art: {} });
let art = {};
let artUrls = { cloud: null, danger: null };
const audio = new AudioEngine();
audio.setSfx(settings.sfx);
audio.setMusic(settings.music);

let game = new Game({ seed: fixedSeed ?? undefined, slowStart: store.gamesPlayed === 0 });
game.setPaused(true);

let mode = 'idle';            // idle | game | tutorial
let overlay = null;           // start | pause | over | win | settings | help
let overlayBack = null;
let softDropping = false;
let tutorialIndex = 0;
let tutorialBusy = false;
let tutorialTimer = null;
let milestoneIdx = 0;
let prevLocked = 0;
let winShown = false;
let lastStats = null;
let lastNewBest = false;
let happyUntil = 0;
let lastTime = performance.now();
let toastTimer = null;
let miniKey = '';
let lastHud = {};
let layout = { cell: 48, dpr: 1, w: 320, h: 568 };
let holdCtx = null;
let nextCtx = null;
let miniDpr = 0;
let resizeQueued = false;
let lastCloudDanger = false;
let showcaseActive = false;
let showcaseTimer = null;
let measureCtx = null;
let firstGameActive = false;   // 首局：完成/跳过教学后开始的第一局普通游戏（store.gamesPlayed 从 0 起算）
let pendingHoldHint = false;
let holdHintTimer = null;
let lastDraw = { preview: false, hideActive: false };
const MINI = { hold: 40, nextW: 162, nextH: 42, sprite: 38 };

const fmt = (n) => Number(n || 0).toLocaleString('en-US');

// ---------------- 布局 ----------------

function computeLayout() {
  resizeQueued = false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  bg.resize(vw, vh, dpr);
  // Lead 决议布局公式：cell = clamp(44, 64, min(0.92*vw/6, (availH - chrome)/9))
  // 可用高 < 640 用紧凑 chrome=156，否则常规 chrome=232
  const uiH = els.ui ? els.ui.clientHeight : (window.innerHeight - (parseFloat(getComputedStyle(els.app).paddingTop) || 0) - (parseFloat(getComputedStyle(els.app).paddingBottom) || 0));
  const availH = Math.max(320, uiH || vh);
  const chrome = availH < COMPACT_BREAKPOINT ? COMPACT_CHROME : NORMAL_CHROME;
  const raw = Math.min(0.92 * vw / W, (availH - chrome) / VISIBLE_ROWS);
  const cell = Math.max(44, Math.min(64, raw));
  if (Math.abs(cell - layout.cell) > 0.001 || dpr !== layout.dpr) {
    board.resize(cell, dpr);
    layout = { cell, dpr, w: vw, h: vh };
  }
  if (miniDpr !== dpr || !holdCtx) {
    miniDpr = dpr;
    holdCtx = setupMiniCanvas(els.holdCanvas, MINI.hold, MINI.hold, dpr);
    nextCtx = setupMiniCanvas(els.nextCanvas, MINI.nextW, MINI.nextH, dpr);
    miniKey = '';
  }
  // 云线锚定棋盘框顶（盘顶上方 11px，紧贴框顶，不再随 stage 居中漂移）
  const uiRect = els.ui.getBoundingClientRect();
  const stageRect = els.stage.getBoundingClientRect();
  const boardH = VISIBLE_ROWS * cell;
  const boardTop = stageRect.top - uiRect.top + (stageRect.height - boardH) / 2;
  const cloudTop = Math.round(boardTop - 11);
  els.cloudLine.style.top = `${cloudTop}px`;
  fitHud();
}

function queueLayout() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(computeLayout);
}

// ---------------- 音效解锁 ----------------

function ensureAudio() {
  if (audio.unlocked) return;
  audio.setSfx(settings.sfx);
  audio.setMusic(settings.music);
  audio.unlock();
  if (audio.ctx) audio.setLevel(game ? game.level : 1);
}

// ---------------- 界面状态 ----------------

function toast(text, ms = 1400) {
  els.toast.textContent = text;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

/** 两行提示：说明与算式分行，避免中文词组在窄屏被拆开换行 */
function toastLines(line, formula, ms = 1600) {
  els.toast.innerHTML = `<span class="toast-line">${line}</span>${formula ? `<span class="toast-formula">${formula}</span>` : ''}`;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

function popEl(el) {
  if (!el) return;
  el.classList.remove('score-pop');
  void el.offsetWidth;
  el.classList.add('score-pop');
}

function applySettings() {
  store.settings = settings;
  audio.setMuted(!!settings.mute);
  audio.setSfx(settings.sfx);
  audio.setMusic(settings.music);
  updateFooter();
}

function updateFooter() {
  const tutorial = mode === 'tutorial';
  const showButtons = !!settings.buttons && !tutorial && mode === 'game';
  els.buttons.hidden = !showButtons;
  els.hint.hidden = showButtons;
  els.skipTutorial.hidden = !tutorial;
  els.buttons.classList.toggle('left-hand', !!settings.leftHand);
  if (!showButtons) {
    if (tutorial && TUTORIAL_STEPS[tutorialIndex]) {
      const s = TUTORIAL_STEPS[tutorialIndex];
      els.hint.textContent = `教学 ${tutorialIndex + 1}/3：${s.hint}`;
    } else {
      els.hint.textContent = '拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存';
    }
  }
}

function refreshMini(force = false) {
  if (!holdCtx || !nextCtx) return;
  const base = baseForLevel(game.level);
  const key = `${game.hold}|${game.queue.slice(0, 3).join(',')}|${base}|${game.holdUsed}|${miniDpr}`;
  if (!force && key === miniKey) return;
  miniKey = key;
  drawHold(holdCtx, MINI.hold, MINI.hold, game.hold, base, game.holdUsed);
  drawNext(nextCtx, MINI.nextW, MINI.nextH, game.queue, base);
  els.holdGroup.classList.toggle('used', game.holdUsed);
}

function fitPlaque(el, text, maxSize, minSize, availWidth) {
  if (!el) return;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  const parent = el.parentElement;
  const cs = getComputedStyle(parent);
  const padL = parseFloat(cs.paddingLeft) || 0;
  const padR = parseFloat(cs.paddingRight) || 0;
  const avail = Math.max(16, (availWidth == null ? parent.clientWidth : availWidth) - padL - padR - 1);
  let size = maxSize;
  measureCtx.font = `900 ${size}px ${FONT_STACK}`;
  while (size > minSize && measureCtx.measureText(text).width > avail) {
    size -= 0.5;
    measureCtx.font = `900 ${size}px ${FONT_STACK}`;
  }
  el.style.fontSize = `${size}px`;
}

/** 按可用宽自适应分数/最高分字号，保证大分数不溢出木牌 */
function fitHud() {
  if (!els.hud || !els.score) return;
  const hasGoal = els.score.parentElement && els.score.parentElement.classList.contains('has-goal');
  fitPlaque(els.score, els.score.textContent || '0', hasGoal ? 16 : 19, 10.5);
  // 最高分牌按 HUD 宽度 36% 封顶，字号最小 10px
  const hudW = els.hud.clientWidth || 300;
  fitPlaque(els.best, els.best.textContent || '0', 14, 10, hudW * 0.36);
}

function updateHud(preview) {
  const score = game ? game.score : 0;
  const best = Math.max(store.bestScore, score);
  const level = game ? game.level : 1;
  if (lastHud.score !== score) {
    if (lastHud.score !== undefined && score > lastHud.score) popEl(els.score);
    els.score.textContent = fmt(score);
    lastHud.score = score;
  }
  if (lastHud.best !== best) {
    els.best.textContent = fmt(best);
    lastHud.best = best;
  }
  // 首局 HUD 目标提示：目标：合出 128 → 随里程碑更新到 2048
  if (els.goalHint) {
    let goalText = '';
    if (mode === 'game' && firstGameActive && game && !game.winAcknowledged) {
      const next = MILESTONES.find((m) => (game.maxTile || 0) < m);
      goalText = next ? `目标：合出 ${next}` : '目标达成！';
    }
    if (lastHud.goal !== goalText) {
      lastHud.goal = goalText;
      els.goalHint.textContent = goalText;
      els.goalHint.hidden = !goalText;
      els.score.parentElement.classList.toggle('has-goal', !!goalText);
      lastHud.fitKey = null;
    }
  }
  if (lastHud.fitKey !== `${score}|${best}`) {
    lastHud.fitKey = `${score}|${best}`;
    fitHud();
  }
  if (lastHud.level !== level) {
    els.season.textContent = seasonName(level);
    els.wind.textContent = `风级 ${level}`;
    els.windName.textContent = windName(level);
    lastHud.level = level;
  }
  const top = game && mode === 'game' && game.state === 'playing' ? game.topRow() : -1;
  els.cloudLine.classList.toggle('warn', top === 7);
  els.cloudLine.classList.toggle('danger', top >= 8);
  if (artUrls.cloud) {
    const dangerNow = top >= 8;
    if (dangerNow !== lastCloudDanger) {
      lastCloudDanger = dangerNow;
      els.cloudLine.style.backgroundImage = `url(${dangerNow && artUrls.danger ? artUrls.danger : artUrls.cloud})`;
    }
  }

  let info = '';
  if (mode === 'tutorial') {
    info = `教学 ${tutorialIndex + 1}/3`;
  } else if (mode === 'game' && game.state === 'playing' && game.active) {
    if (!settings.preview) info = '预览已关闭';
    else if (preview) {
      if (preview.bloomCount > 0) info = `开花 ×${preview.bloomCount} · 合并 ×${preview.mergeCount} · +${preview.scoreGain}`;
      else if (preview.mergeCount > 0) info = `合并 ×${preview.mergeCount}${preview.chain >= 2 ? ` · 回响 ×${Math.min(preview.chain, 4)}` : ''} · +${preview.scoreGain}`;
      else info = '无合并';
    }
  }
  if (lastHud.info !== info) {
    els.previewInfo.textContent = info;
    lastHud.info = info;
  }
}

// ---------------- 弹层 ----------------

function showOverlay(name, html, back = null) {
  overlay = name;
  overlayBack = back;
  els.sheet.innerHTML = html;
  els.overlay.hidden = false;
  els.sheet.scrollTop = 0;
}

function hideOverlay() {
  overlay = null;
  els.overlay.hidden = true;
  els.sheet.innerHTML = '';
}

function statsHtml(s) {
  return `<div class="stats-grid">
    <div class="stat"><span class="k">分数</span><span class="v">${fmt(s.score)}</span></div>
    <div class="stat"><span class="k">最高年轮</span><span class="v">${s.maxTile || '—'}</span></div>
    <div class="stat"><span class="k">锁定块数</span><span class="v">${s.lockedCount}</span></div>
    <div class="stat"><span class="k">最长连锁</span><span class="v">${s.maxChain || '—'}</span></div>
    <div class="stat"><span class="k">最高回响</span><span class="v">${s.maxEcho >= 2 ? `×${s.maxEcho}` : '—'}</span></div>
    <div class="stat"><span class="k">开花行数</span><span class="v">${s.rowsCleared}</span></div>
  </div>`;
}

function sheetArt(kind) {
  if (!art || !art['bg/tree-0.webp']) return '';
  if (kind === 'start') {
    return `<div class="sheet-art"><img class="tree" src="${assetUrl('bg/tree-0.webp')}" alt=""><img class="sprout" src="${assetUrl('actors/sprout-idle.png')}" alt=""></div>`;
  }
  if (kind === 'win') {
    return `<div class="sheet-art tall"><img class="tree" src="${assetUrl('bg/tree-2048.webp')}" alt=""><img class="sprout" src="${assetUrl('actors/sprout-cheer.png')}" alt=""></div>`;
  }
  if (kind === 'over') {
    return `<div class="sheet-art small"><img class="tree" src="${assetUrl('bg/tree-0.webp')}" alt=""><img class="sprout" src="${assetUrl('actors/sprout-sleep.png')}" alt=""></div>`;
  }
  if (kind === 'pause') {
    return `<div class="sheet-art small"><img class="sprout" src="${assetUrl('actors/sprout-idle.png')}" alt="" style="margin-left:0"></div>`;
  }
  return '';
}

function showStart() {
  showOverlay('start', `
    <div class="title-wrap">
      ${sheetArt('start')}
      <h1>年轮之森</h1>
      <p class="subtitle">让同数相拥，满行开花<br>把一枚年轮长到 2048，唤醒眠树</p>
      <div class="best-line">最高分 <b>${fmt(store.bestScore)}</b> · 最高年轮 <b>${store.bestTile || '—'}</b> · 最长连锁 <b>${store.bestChain || '—'}</b></div>
    </div>
    <button class="btn primary" data-action="start">开始游戏</button>
    <button class="btn" data-action="tutorial">三步教学</button>
    <div class="row">
      <button class="btn ghost" data-action="settings">设置</button>
      <button class="btn ghost" data-action="help">操作说明</button>
    </div>
    <p class="tiny">${store.tutorialDone
      ? '拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存'
      : '首次进入会先带你走一遍「合年 → 开花 → 种子」三步，可随时跳过。'}</p>
  `);
}

function showPause() {
  const s = game.stats();
  showOverlay('pause', `
    ${sheetArt('pause')}
    <h2>风停了</h2>
    <p class="subtitle">歇一会儿，种子会等你。</p>
    ${statsHtml(s)}
    <button class="btn primary" data-action="resume">继续游戏</button>
    <button class="btn" data-action="restart">重新开始</button>
    <div class="row">
      <button class="btn ghost" data-action="settings">设置</button>
      <button class="btn ghost" data-action="help">操作说明</button>
    </div>
  `);
}

function suggestionFor(s) {
  if (s.lockedCount < 16) return '试着让同数先相拥：把两块相同数字靠在一起，它们会自动合并翻倍。';
  if (s.rowsCleared === 0) return '把一行补满 6 格就会开花：最大的数字会结成种子留在盘面，其余变成分数。';
  if (s.maxTile < 512) return '种子可以继续和同数合并；给它留一条同数通道，云线就不会压下来。';
  return '云线附近很挤时，优先让同数相拥腾出空间，再考虑补满一行开花。';
}

function showOver() {
  const s = lastStats || game.stats();
  showOverlay('over', `
    ${sheetArt('over')}
    <h2>树眠</h2>
    <p class="subtitle">种子堆到了云线，眠树安静地睡去，<br>等下一阵风再醒来。</p>
    ${statsHtml(s)}
    ${lastNewBest ? '<div class="new-record">新纪录！最高分刷新</div>' : ''}
    <p class="suggestion">${suggestionFor(s)}</p>
    <button class="btn primary" data-action="restart">再来一局</button>
    <div class="row">
      <button class="btn ghost" data-action="help">操作说明</button>
      <button class="btn ghost" data-action="settings">设置</button>
    </div>
  `);
}

function showWin() {
  const s = game.stats();
  lastStats = s;
  showOverlay('win', `
    ${sheetArt('win')}
    <h1>千年轮</h1>
    <p class="subtitle">2048 年轮亮起，眠树醒来，山谷开花。<br>可继续「四季轮回」，向 4096 出发。</p>
    ${statsHtml(s)}
    <button class="btn primary" data-action="endless">继续无尽</button>
    <button class="btn" data-action="restart">重新开始</button>
  `);
}

function settingsHtml() {
  const rows = [
    ['mute', '静音', '关闭全部声音（保留各项开关）'],
    ['sfx', '音效', '合并、开花、锁定与提示音'],
    ['music', '风底噪', '随风级变化的环境风声'],
    ['vibrate', '触觉反馈', '支持振动的设备上轻微震动'],
    ['preview', '落点预览', '显示合并结果、开花行与得分'],
    ['buttons', '按钮模式', '底部 6 个木牌按钮，可切换左右手'],
    ['leftHand', '左手布局', '按钮栏左右镜像'],
    ['reduceMotion', '减少动效', '缩短动画与粒子，保留数字变化'],
  ];
  return `<h2>设置</h2>
    <div class="settings-list">
      ${rows.map(([k, label, desc]) => `
        <div class="setting-row">
          <span>${label}<span class="desc">${desc}</span></span>
          <button class="toggle" data-action="toggle:${k}" aria-pressed="${settings[k] ? 'true' : 'false'}">${settings[k] ? '开' : '关'}</button>
        </div>`).join('')}
    </div>
    <button class="btn" data-action="tutorial">重看三步教学</button>
    <button class="btn ghost" data-action="back">返回</button>`;
}

function helpHtml() {
  return `<h2>操作说明</h2>
    <ul class="help-list">
      <li><b>左右拖动</b><span>移动骨牌：每越过半格移动 1 列（阈值 max(14px, 0.5 格)），可连续移动</span></li>
      <li><b>轻点棋盘</b><span>等待约 0.33 秒确认不是双击后，顺时针旋转（带墙踢）</span></li>
      <li><b>双击棋盘</b><span>两次轻点间隔 ≤320ms 且位置接近 → 硬降，<b>不会先旋转</b></span></li>
      <li><b>按住下拖</b><span>下滑超过 0.55 格进入软降（T/12 秒每行），每格 +1 分，松手停止</span></li>
      <li><b>快速下滑</b><span>松手时下滑 ≥1.5 格且速度 ≥0.6px/ms → 硬降立即落底，每格 +2 分（与双击独立）</span></li>
      <li><b>向上滑动</b><span>上滑超过 0.9 格 → 暂存 / 换出（每块一次）</span></li>
      <li><b>键盘</b><span>←→ 移动 · ↑/X 旋转 · Z 逆时针 · ↓ 软降 · 空格 硬降 · C 暂存 · P 暂停</span></li>
    </ul>
    <div class="help-rules">
      <b>三条规则：</b><br>
      1. 同数相拥就生长：相邻同数自动合并翻倍，连锁得分 = 新值 × min(连锁, 4)。<br>
      2. 满行开花留种子：一行 6 格全满时，最大数字结成种子留在盘面，其余化为分数。<br>
      3. 风越大越要稳：每 12 块升 1 级，速度与基数随之提升；新块出生位被占即「树眠」。<br>
      <b>叶袋（Hold）是冲 2048 的关键：</b>上滑棋盘或按 C 可暂存当前块一次，换出块按当前等级重新赋值；换出块出生位被占则取消且不判负。把暂时不合适的形状先存起来，往往就是活下去、把大年轮合上去的那一步。
    </div>
    <button class="btn primary" data-action="back">明白了</button>`;
}

// ---------------- 动作 ----------------

function canAct() {
  return mode !== 'idle' && !!game && overlay === null && !tutorialBusy && !game.paused
    && game.state === 'playing' && !game.winPending;
}

function actMove(dx) {
  if (!canAct()) return false;
  return game.move(dx);
}

function actRotate(dir) {
  if (!canAct()) return false;
  return game.rotate(dir);
}

function actSoftStart() {
  ensureAudio();
  if (!canAct()) return;
  softDropping = true;
}

function actSoftEnd() {
  softDropping = false;
}

function actHardDrop() {
  ensureAudio();
  if (!canAct()) return false;
  const before = game.active.cells.map((c) => ({ ...c }));
  const prev = game.lockedCount;
  const dist = game.hardDrop();
  if (game.lockedCount > prev || game.state === 'over') {
    processLock(before, dist, 0);
  }
  return true;
}

function actHold() {
  ensureAudio();
  if (mode === 'tutorial') {
    if (!tutorialBusy) toast('教学完成后就能用叶袋啦', 1000);
    return false;
  }
  if (!canAct()) return false;
  const res = game.holdPiece();
  if (res.ok) {
    audio.playHold();
    refreshMini(true);
    return true;
  }
  if (res.reason === 'blocked') {
    toast('叶袋里的块换不出来，位置被占住了', 1200);
    els.holdGroup.classList.remove('shake');
    void els.holdGroup.offsetWidth;
    els.holdGroup.classList.add('shake');
    audio.playButton();
  } else if (res.reason === 'used') {
    toast('这一块已经暂存过了', 900);
  }
  return false;
}

function togglePause() {
  if (mode === 'idle' || showcaseActive) return;
  if (overlay === 'pause') {
    handleOverlayAction('resume');
    return;
  }
  if (overlay === null && mode === 'game' && game.state === 'playing') {
    game.setPaused(true);
    softDropping = false;
    audio.setPaused(true);
    persist();
    showPause();
  }
}

function processLock(beforeCells, dropDist) {
  const res = game.lastResolve;
  prevLocked = game.lockedCount;
  if (!res) return;
  const fast = game.dropInterval(false) < 0.45;
  board.pushResolve(res, { level: game.level, reducedMotion: settings.reduceMotion, fast, pool });
  if (beforeCells && beforeCells.length) {
    board.lockFx(beforeCells, settings.reduceMotion);
    if (dropDist > 0) {
      const minX = Math.min(...beforeCells.map((c) => c.x));
      const maxX = Math.max(...beforeCells.map((c) => c.x));
      const maxY = Math.max(...beforeCells.map((c) => c.y));
      const minY = Math.min(...beforeCells.map((c) => c.y));
      board.hardDropFx((minX + maxX) / 2, maxY, Math.max(0, minY - dropDist), settings.reduceMotion);
    }
  }
  // 音效
  if (dropDist > 0) audio.playHardDrop();
  audio.playLock();
  const merges = res.events.filter((e) => e.type === 'merge');
  if (merges.length) {
    const pick = merges.slice(-3);
    pick.forEach((m, i) => audio.playMerge(m.value, m.chain, i * 0.05));
  }
  for (const e of res.events) if (e.type === 'bloom') audio.playBloom(e.rows.length);
  if (settings.vibrate && typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      if (res.bloomCount) navigator.vibrate(18);
      else if (res.mergeCount) navigator.vibrate(8);
    } catch (e) { /* ignore */ }
  }
  if (res.chain >= 2 || res.bloomCount > 0) happyUntil = performance.now() + 1000;

  // 里程碑
  while (milestoneIdx < MILESTONES.length && game.maxTile >= MILESTONES[milestoneIdx]) {
    const m = MILESTONES[milestoneIdx++];
    // 本次锁定直接合成 2048 时由千年轮展示接管，不再叠加里程碑飘字
    if (m < 2048 && !res.reached2048) {
      toast(`年轮长到 ${m}！眠树又长高了一点`, 1400);
      audio.playMilestone();
    }
  }

  if (mode === 'tutorial') {
    tutorialAfterLock(res);
    return;
  }

  // 首局 Hold 提示：第一次落子后提示一次（叶袋是胜负关键）
  if (pendingHoldHint && game.lockedCount >= 1 && game.state === 'playing' && !game.winPending) {
    pendingHoldHint = false;
    store.holdHintShown = true;
    saveStore(localStorage, store);
    clearTimeout(holdHintTimer);
    holdHintTimer = setTimeout(() => {
      holdHintTimer = null;
      if (mode !== 'game' || overlay !== null || showcaseActive || game.paused) return;
      toastLines('试试叶袋（Hold）', '上滑棋盘或按 C 暂存当前块，每块一次', 2500);
      els.holdGroup.classList.remove('hold-hint');
      void els.holdGroup.offsetWidth;
      els.holdGroup.classList.add('hold-hint');
      setTimeout(() => els.holdGroup.classList.remove('hold-hint'), 2500);
    }, 520);
  }

  if (game.winPending && !winShown) {
    winShown = true;
    game.setPaused(true);
    softDropping = false;
    audio.playWin();
    persist();
    // 先短暂展示花树（可点击跳过），再弹出千年轮结算卡
    startWinShowcase();
    return;
  }
  if (game.state === 'over') finalizeOver();
}

function finalizeOver() {
  softDropping = false;
  const s = game.stats();
  const isNewBest = s.score > store.bestScore;
  store.bestScore = Math.max(store.bestScore, s.score);
  store.bestTile = Math.max(store.bestTile, s.maxTile);
  store.bestChain = Math.max(store.bestChain, s.maxChain);
  store.bestPieces = Math.max(store.bestPieces, s.lockedCount);
  saveStore(localStorage, store);
  lastStats = s;
  lastNewBest = isNewBest;
  audio.playSleep();
  showOver();
}

function startNewGame(opts = {}) {
  resetShowcase();
  // 首局定义：store.gamesPlayed === 0 时开始的这一局普通游戏。
  // 开新局即计入已开始局数，因此暂停重开 / 胜利后重开 / 树眠后重开都不会再享受 ×0.85。
  const isFirst = store.gamesPlayed === 0 && !opts.noSlow;
  store.gamesPlayed += 1;
  saveStore(localStorage, store);
  const slowStart = isFirst;
  game = new Game({ seed: fixedSeed ?? undefined, slowStart });
  mode = 'game';
  firstGameActive = isFirst;
  // Hold 提示：任意一局首次落子时若尚未提示过就提示一次（首局未落子即重开也能补出）
  pendingHoldHint = !store.holdHintShown;
  clearTimeout(holdHintTimer);
  holdHintTimer = null;
  softDropping = false;
  winShown = false;
  milestoneIdx = 0;
  prevLocked = 0;
  lastHud = {};
  miniKey = '';
  board.clearFx();
  pool.clear();
  hideOverlay();
  updateFooter();
  refreshMini(true);
  updateHud(null);
  audio.setPaused(false);
  audio.setLevel(game.level);
  lastTime = performance.now();
}

// ---------------- 教学 ----------------

function startTutorial() {
  resetShowcase();
  mode = 'tutorial';
  firstGameActive = false;
  pendingHoldHint = false;
  clearTimeout(holdHintTimer);
  holdHintTimer = null;
  tutorialBusy = false;
  softDropping = false;
  lastHud = {};
  miniKey = '';
  board.clearFx();
  pool.clear();
  hideOverlay();
  setupTutorialStepUI(0);
  audio.setPaused(false);
  lastTime = performance.now();
}

function setupTutorialStepUI(i) {
  tutorialIndex = i;
  tutorialBusy = false;
  softDropping = false;
  const step = setupTutorialStep(game, i);
  prevLocked = game.lockedCount;
  winShown = false;
  milestoneIdx = 0;
  lastHud = {};
  board.clearFx();
  pool.clear();
  audio.setLevel(1);
  updateFooter();
  refreshMini(true);
  updateHud(game.preview());
  toast(`${step.title}：${step.guide}`, 2200);
}

function tutorialAfterLock(res) {
  tutorialBusy = true;
  game.setPaused(true);
  softDropping = false;
  const step = TUTORIAL_STEPS[tutorialIndex];
  const ok = step.check ? step.check(res, game.grid) : true;
  clearTimeout(tutorialTimer);
  if (ok) {
    toastLines(step.done, step.formula, 1650);
    tutorialTimer = setTimeout(() => {
      tutorialTimer = null;
      if (mode !== 'tutorial') return;
      if (tutorialIndex + 1 < TUTORIAL_STEPS.length) setupTutorialStepUI(tutorialIndex + 1);
      else finishTutorial();
    }, 1750);
  } else {
    // 落子结果与预期不符：提示重试并重置该步（不消耗教学进度）
    toastLines('还差一点，再试一次', step.retry || step.hint, 1650);
    tutorialTimer = setTimeout(() => {
      tutorialTimer = null;
      if (mode !== 'tutorial') return;
      setupTutorialStepUI(tutorialIndex);
    }, 1750);
  }
}

function finishTutorial() {
  clearTimeout(tutorialTimer);
  tutorialTimer = null;
  tutorialBusy = false;
  store.tutorialDone = true;
  saveStore(localStorage, store);
  startNewGame();
}

// ---------------- 设置 / 弹层动作 ----------------

function toggleSetting(key) {
  if (!(key in settings)) return;
  settings[key] = !settings[key];
  store.settings = settings;
  applySettings();
  saveStore(localStorage, store);
  const btn = els.sheet.querySelector(`[data-action="toggle:${key}"]`);
  if (btn) {
    btn.setAttribute('aria-pressed', settings[key] ? 'true' : 'false');
    btn.textContent = settings[key] ? '开' : '关';
  }
  if (key === 'buttons' || key === 'leftHand') {
    // 底部按钮栏高度不变，无需重排棋盘
    if (mode === 'game' && overlay === null) computeLayout();
  }
}

function startWinShowcase() {
  showcaseActive = true;
  clearTimeout(toastTimer);
  els.toast.hidden = true;
  els.app.classList.add('showcase');
  els.winShowcase.hidden = false;
  hideOverlay();
  clearTimeout(showcaseTimer);
  const dur = settings.reduceMotion ? 700 : 2400;
  showcaseTimer = setTimeout(() => endWinShowcase(), dur);
}

function endWinShowcase() {
  if (!showcaseActive) return;
  showcaseActive = false;
  clearTimeout(showcaseTimer);
  showcaseTimer = null;
  els.app.classList.remove('showcase');
  els.winShowcase.hidden = true;
  showWin();
}

function resetShowcase() {
  showcaseActive = false;
  clearTimeout(showcaseTimer);
  showcaseTimer = null;
  els.app.classList.remove('showcase');
  if (els.winShowcase) els.winShowcase.hidden = true;
}

function handleOverlayAction(action) {
  ensureAudio();
  audio.playButton();
  if (action === 'start') {
    if (!store.tutorialDone) startTutorial();
    else startNewGame();
  } else if (action === 'tutorial') {
    startTutorial();
  } else if (action === 'resume') {
    hideOverlay();
    game.setPaused(false);
    audio.setPaused(false);
    lastTime = performance.now();
  } else if (action === 'restart') {
    startNewGame();
  } else if (action === 'settings') {
    showOverlay('settings', settingsHtml(), overlay);
  } else if (action === 'help') {
    showOverlay('help', helpHtml(), overlay);
  } else if (action === 'back') {
    const b = overlayBack;
    overlayBack = null;
    if (b === 'pause') showPause();
    else if (b === 'over') showOver();
    else if (b === 'win') showWin();
    else showStart();
  } else if (action === 'endless') {
    const ok = game.continueEndless();
    hideOverlay();
    if (!ok || game.state === 'over') {
      finalizeOver();
    } else {
      game.setPaused(false);
      audio.setPaused(false);
      lastTime = performance.now();
    }
  } else if (action.startsWith('toggle:')) {
    toggleSetting(action.slice(7));
  }
}

function onConfirm() {
  if (overlay) {
    const primary = els.sheet.querySelector('.btn.primary') || els.sheet.querySelector('[data-action]');
    if (primary) primary.click();
  }
}

function persist() {
  if (game && mode === 'game') {
    store.bestScore = Math.max(store.bestScore, game.score);
    store.bestTile = Math.max(store.bestTile, game.maxTile);
    store.bestChain = Math.max(store.bestChain, game.maxChain);
    store.bestPieces = Math.max(store.bestPieces, game.lockedCount);
  }
  store.settings = settings;
  saveStore(localStorage, store);
}

// ---------------- 主循环 ----------------

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;

  if (mode === 'game' && overlay === null && !tutorialBusy && !game.paused && game.state === 'playing' && !game.winPending) {
    const beforeCells = game.active ? game.active.cells.map((c) => ({ ...c })) : null;
    const prevScore = game.score;
    const prevLockedCount = game.lockedCount;
    const soft = softDropping;
    game.tick(dt, soft);
    if (game.lockedCount > prevLockedCount) {
      processLock(beforeCells, 0);
    } else if (soft && game.score > prevScore) {
      audio.playSoftDrop();
    }
  } else if (mode === 'tutorial' && overlay === null && !tutorialBusy && !game.paused && game.state === 'playing') {
    // 教学：只关普通重力；软降、0.5s 锁定延迟、硬降都可用
    const beforeCells = game.active ? game.active.cells.map((c) => ({ ...c })) : null;
    const prevScore = game.score;
    const prevLockedCount = game.lockedCount;
    const soft = softDropping;
    game.tick(dt, soft, false);
    if (game.lockedCount > prevLockedCount) {
      processLock(beforeCells, 0);
    } else if (soft && game.score > prevScore) {
      audio.playSoftDrop();
    }
  }

  board.update(dt);
  pool.update(dt);

  // 过渡动画期间（教学落子后的提示/重试）隐藏 lockActive 预生成下一块的 ghost 与当前块
  const hideActive = mode === 'tutorial' && tutorialBusy;
  const preview = game && mode !== 'idle' && game.active && settings.preview && !hideActive ? game.preview() : null;
  lastDraw = { preview: !!preview, hideActive };
  bg.draw(dt, {
    level: game ? game.level : 1,
    maxTile: game ? game.maxTile : 0,
    topRow: game ? game.topRow() : -1,
    paused: !game || (game.paused && !showcaseActive) || (overlay !== null && !showcaseActive) || mode === 'idle',
    reducedMotion: settings.reduceMotion,
    winCelebration: !!(game && game.winReached && (game.winAcknowledged || overlay === 'win' || showcaseActive)),
    gameOver: !!(game && game.state === 'over'),
  });
  board.draw(game, preview, {
    showPreview: settings.preview,
    reducedMotion: settings.reduceMotion,
    pool,
    hideActive,
  });
  updateHud(preview);
  refreshMini();

  let mood = 'idle';
  if (game && game.state === 'over') mood = 'sleepy';
  else if (now < happyUntil) mood = 'happy';
  else if (game && game.topRow() >= 8) mood = 'sleepy';
  else if (game && game.topRow() >= 7) mood = 'worried';
  drawSprite(els.spriteCanvas, {
    size: MINI.sprite, dpr: layout.dpr, time: now / 1000, mood, reducedMotion: settings.reduceMotion, art,
  });
}

// ---------------- 事件绑定 ----------------

function bindEvents() {
  window.addEventListener('resize', queueLayout);
  window.addEventListener('orientationchange', queueLayout);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', queueLayout);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => queueLayout());
    ro.observe(els.stage);
  }

  // 首次手势解锁音频
  const unlock = () => ensureAudio();
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
  // 花树展示期间：任意点击/按键跳过，直接进入千年轮结算卡
  window.addEventListener('pointerdown', (e) => {
    if (!showcaseActive) return;
    e.preventDefault();
    e.stopPropagation();
    endWinShowcase();
  }, { capture: true, passive: false });
  window.addEventListener('keydown', (e) => {
    if (!showcaseActive) return;
    e.preventDefault();
    e.stopPropagation();
    endWinShowcase();
  }, { capture: true });

  els.pauseBtn.addEventListener('click', (e) => {
    e.preventDefault();
    ensureAudio();
    togglePause();
  });

  els.skipTutorial.addEventListener('click', (e) => {
    e.preventDefault();
    if (mode === 'tutorial') finishTutorial();
  });

  els.sheet.addEventListener('click', (e) => {
    const btn = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!btn) return;
    e.preventDefault();
    handleOverlayAction(btn.dataset.action);
  });

  // 按钮栏
  const ctrlBtns = Array.from(els.buttons.querySelectorAll('.ctrl'));
  for (const btn of ctrlBtns) {
    const act = btn.dataset.act;
    const down = (e) => {
      e.preventDefault();
      ensureAudio();
      btn.classList.add('pressed');
      if (act === 'left') actMove(-1);
      else if (act === 'right') actMove(1);
      else if (act === 'rotate') actRotate(1);
      else if (act === 'drop') actHardDrop();
      else if (act === 'hold') actHold();
      else if (act === 'soft') actSoftStart();
    };
    const up = (e) => {
      if (e) e.preventDefault();
      btn.classList.remove('pressed');
      if (act === 'soft') actSoftEnd();
    };
    btn.addEventListener('pointerdown', down, { passive: false });
    btn.addEventListener('pointerup', up, { passive: false });
    btn.addEventListener('pointercancel', up, { passive: false });
    btn.addEventListener('pointerleave', up, { passive: false });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // 页面隐藏自动暂停并挂起音频
  document.addEventListener('visibilitychange', () => {
    const hidden = document.hidden;
    audio.handleVisibility(hidden);
    if (hidden) {
      softDropping = false;
      persist();
      if (mode === 'game' && overlay === null && game.state === 'playing' && !game.paused) {
        game.setPaused(true);
        audio.setPaused(true);
        showPause();
      }
    }
  });
  window.addEventListener('pagehide', () => persist());
  window.addEventListener('beforeunload', () => persist());
}

// ---------------- 美术界面装饰 ----------------

function applyArtChrome(loaded) {
  art = loaded || {};
  const has = (k) => !!art[k];
  // 芽灵尺寸随素材调整
  if (has('hud/pause.png')) {
    els.pauseBtn.classList.add('has-art');
    els.pauseBtn.style.backgroundImage = `url(${assetUrl('hud/pause.png')})`;
    els.pauseBtn.textContent = '';
  }
  const keyMap = {
    left: 'hud/key-left.png', right: 'hud/key-right.png', rotate: 'hud/key-rotate.png',
    soft: 'hud/key-soft.png', drop: 'hud/key-hard.png', hold: 'hud/key-hold.png',
  };
  const labels = { left: '左移', right: '右移', rotate: '旋转', soft: '软降', drop: '硬降', hold: '暂存' };
  for (const btn of els.buttons.querySelectorAll('.ctrl')) {
    const act = btn.dataset.act;
    if (keyMap[act] && has(keyMap[act])) {
      btn.classList.add('has-art');
      btn.style.backgroundImage = `url(${assetUrl(keyMap[act])})`;
      btn.textContent = '';
      btn.setAttribute('aria-label', labels[act] || act);
    }
  }
  if (has('hud/hold.png') && has('hud/next.png')) {
    els.tray.classList.add('has-art');
    els.holdGroup.style.backgroundImage = `url(${assetUrl('hud/hold.png')})`;
    els.nextGroup.style.backgroundImage = `url(${assetUrl('hud/next.png')})`;
  }
  if (has('hud/cloud.png')) {
    artUrls.cloud = assetUrl('hud/cloud.png');
    artUrls.danger = has('hud/danger.png') ? assetUrl('hud/danger.png') : artUrls.cloud;
    els.cloudLine.classList.add('has-art');
    els.cloudLine.style.backgroundImage = `url(${artUrls.cloud})`;
    lastCloudDanger = false;
  }
}

// ---------------- 启动 ----------------

function init() {
  applySettings();
  updateFooter();
  computeLayout();
  bindEvents();
  attachInput({
    stage: els.stage,
    getCell: () => layout.cell,
    handlers: {
      isBlocked: () => !canAct(),
      move: (dx) => actMove(dx),
      rotate: (dir) => actRotate(dir),
      softStart: () => actSoftStart(),
      softEnd: () => actSoftEnd(),
      hardDrop: () => actHardDrop(),
      hold: () => actHold(),
      pause: () => togglePause(),
      confirm: () => onConfirm(),
    },
  });
  game.setPaused(true);
  showStart();
  lastTime = performance.now();
  requestAnimationFrame(frame);
  // 布局兜底（字体/样式加载后）
  requestAnimationFrame(computeLayout);

  window.__nianlun = {
    version: '3.0.0',
    get game() { return game; },
    get mode() { return mode; },
    get overlay() { return overlay; },
    get settings() { return settings; },
    get layout() { return layout; },
    store,
    audio,
    pool,
    boardRenderer: board,
    bgRenderer: bg,
    actions: {
      startNewGame, startTutorial, finishTutorial, actMove, actRotate, actHardDrop, actHold,
      actSoftStart, actSoftEnd, togglePause, processLock, handleOverlayAction, toggleSetting,
      showStart, showPause, showOver, showWin,
    },
    debug: {
      PALETTE, fontSizeFor, contrastRatio, canvasFont, FONT_STACK, ICON_STAGES, stageIndex,
      miniMetrics, nextAlphas: [1, 0.95, 0.9], mini: { ...MINI },
    },
    get showcase() { return showcaseActive; },
    get lastDraw() { return lastDraw; },
    get firstGame() { return firstGameActive; },
    ready: true,
  };

  if (params.get('skipintro') === '1') {
    startNewGame();
  }
}

async function boot() {
  try {
    const loaded = await loadArt(4500);
    bg.art = loaded || {};
    board.refreshArt(loaded || {});
    applyArtChrome(loaded || {});
  } catch (e) {
    // 素材加载失败时使用程序化占位美术
  }
  init();
  computeLayout();
}

boot();
