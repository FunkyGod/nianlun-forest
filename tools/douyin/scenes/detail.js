// 抖音小站版详情页：完整《年轮之森》玩法（单画布渲染 + Canvas UI）
import { W, VISIBLE_ROWS, PARTICLE_CAP, MILESTONES, baseForLevel, windName, seasonName } from '../game/core/config.js';
import { Game } from '../game/core/engine.js';
import { TUTORIAL_STEPS, setupTutorialStep } from '../game/core/tutorial.js';
import { ParticlePool } from '../game/render/particles.js';
import { BackgroundRenderer } from '../game/render/background.js';
import { BoardRenderer } from '../game/render/board.js';
import { drawNext, drawHold } from '../game/render/mini.js';
import { attachInput } from '../game/ui/input.js';

const FONT_UI = '"Nunito", "Baloo 2", "Arial Rounded MT Bold", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createDetail(ctx) {
  const { canvas, ui, audio, store, persist } = ctx;
  const settings = store.settings;
  const pool = new ParticlePool(PARTICLE_CAP);

  // 离屏画布（背景 / 棋盘 / 外框 / 叶袋 / 种子袋）
  const mk = () => document.createElement('canvas');
  const bgCanvas = mk();
  const boardCanvas = mk();
  const frameCanvas = mk();
  const holdCanvas = mk();
  const nextCanvas = mk();
  const bg = new BackgroundRenderer(bgCanvas, {});
  bg.setPool(pool);
  const board = new BoardRenderer(boardCanvas, { frameCanvas, art: {} });
  board.refreshArt(ctx.art || {});

  let game = new Game({ slowStart: store.gamesPlayed === 0 });
  game.setPaused(true);
  const fixedSeed = null;

  let mode = 'idle';
  let overlay = 'start';
  let overlayBack = null;
  let tutorialIndex = 0;
  let tutorialBusy = false;
  let tutorialTimer = null;
  let softDropping = false;
  let pendingHoldHint = false;
  let holdHintTimer = null;
  let showcaseActive = false;
  let showcaseUntil = 0;
  let winShown = false;
  let firstGameActive = false;
  let happyUntil = 0;
  let lastStats = null;
  let lastNewBest = false;
  let toast = null; // { line, formula, until }
  let layout = null;
  let mounted = false;
  let detachInput = null;
  let uiListener = null;
  let holdCtx = null, nextCtx = null;
  let miniSize = { hold: 40, nextW: 150, nextH: 38 };
  let lastLevel = 1;
  let lastHud = {};
  let milestonesSeen = 0;

  const $ = (id) => null; // 无 DOM 节点
  void $;

  // ---------------- 布局 ----------------
  function computeLayout() {
    const safe = ui.safe;
    const padX = 8;
    const availW = Math.max(160, safe.right - safe.left - padX * 2);
    const availH = Math.max(260, safe.bottom - safe.top);
    const chrome = 44 + 4 + 52 + 4 + 18 + 6 + 38;
    const cell = Math.max(40, Math.min(64, Math.min(availW / W, (availH - chrome) / VISIBLE_ROWS)));
    const boardW = cell * W, boardH = cell * VISIBLE_ROWS;
    const totalH = chrome + boardH;
    let y = safe.top + Math.max(0, (availH - totalH) / 2);
    const cx = (safe.left + safe.right) / 2;
    const hud = { x: safe.left + padX, y, w: availW, h: 44 };
    y += 44 + 4;
    const tray = { x: safe.left + padX, y, w: availW, h: 52 };
    y += 52 + 4;
    const cloud = { x: cx - boardW / 2, y: y - 9, w: boardW, h: 20 };
    y += 18 + 6;
    const boardRect = { x: cx - boardW / 2, y, w: boardW, h: boardH };
    y += boardH + 4;
    const footer = { x: safe.left + padX, y, w: availW, h: Math.max(28, safe.bottom - y) };
    layout = { cell, dpr: ui.dpr, boardRect, hud, tray, cloud, footer, W: ui.W, H: ui.H };
    miniSize = {
      hold: Math.min(44, Math.max(32, cell * 0.76)),
      nextW: Math.min(156, Math.max(110, tray.w * 0.44)),
      nextH: Math.min(38, Math.max(30, cell * 0.66)),
    };
    bg.resize(ui.W, ui.H, ui.dpr);
    board.resize(cell, ui.dpr);
    if (!holdCtx) {
      holdCtx = holdCanvas.getContext('2d');
      nextCtx = nextCanvas.getContext('2d');
    }
  }

  function ensureMini(canvasEl, c2d, w, h) {
    const dpr = layout.dpr;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvasEl.width !== pw || canvasEl.height !== ph) {
      canvasEl.width = pw; canvasEl.height = ph;
    }
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2d.clearRect(0, 0, w, h);
  }

  // ---------------- 存档 / 结束 ----------------
  function persistStats() {
    if (!game) return;
    store.bestScore = Math.max(store.bestScore || 0, game.score);
    store.bestTile = Math.max(store.bestTile || 0, game.maxTile || 0);
    store.bestChain = Math.max(store.bestChain || 0, game.maxChain || 0);
    store.bestPieces = Math.max(store.bestPieces || 0, game.lockedCount);
    store.settings = settings;
    persist();
  }

  // ---------------- 弹层状态 ----------------
  function showOverlay(name, back = null) {
    overlay = name;
    overlayBack = back;
    if (name === 'pause') audio.setPaused(true);
  }
  function hideOverlay() {
    overlay = null;
    overlayBack = null;
    audio.setPaused(false);
  }

  function setToast(line, formula, ms) {
    toast = { line, formula: formula || '', until: nowMs() + (ms || 1400) };
  }

  function showStart() { mode = 'idle'; overlay = 'start'; overlayBack = null; }

  function startNewGame() {
    showcaseActive = false;
    const isFirst = (store.gamesPlayed || 0) === 0;
    store.gamesPlayed = (store.gamesPlayed || 0) + 1;
    persist();
    game = new Game({ seed: fixedSeed == null ? undefined : fixedSeed, slowStart: isFirst });
    mode = 'game';
    firstGameActive = isFirst;
    pendingHoldHint = !store.holdHintShown;
    clearTimeout(holdHintTimer);
    holdHintTimer = null;
    softDropping = false;
    winShown = false;
    tutorialBusy = false;
    clearTimeout(tutorialTimer); tutorialTimer = null;
    toast = null;
    lastStats = null;
    lastHud = {};
    lastLevel = game.level;
    milestonesSeen = 0;
    board.clearFx();
    pool.clear();
    hideOverlay();
    audio.setPaused(false);
    audio.play('button', 0.4);
  }

  // ---------------- 教学 ----------------
  function setupTutorialUI(i) {
    tutorialIndex = i;
    tutorialBusy = false;
    softDropping = false;
    toast = null;
    const step = setupTutorialStep(game, i);
    winShown = false;
    lastHud = {};
    lastLevel = 1;
    milestonesSeen = 0;
    board.clearFx();
    pool.clear();
    setToast(`${step.title}：${step.guide}`, '', 2200);
  }

  function startTutorial() {
    showcaseActive = false;
    mode = 'tutorial';
    firstGameActive = false;
    pendingHoldHint = false;
    clearTimeout(holdHintTimer); holdHintTimer = null;
    clearTimeout(tutorialTimer); tutorialTimer = null;
    tutorialBusy = false;
    softDropping = false;
    lastHud = {};
    board.clearFx();
    pool.clear();
    hideOverlay();
    audio.setPaused(false);
    setupTutorialUI(0);
  }

  function finishTutorial() {
    clearTimeout(tutorialTimer); tutorialTimer = null;
    tutorialBusy = false;
    store.tutorialDone = true;
    persist();
    startNewGame();
  }

  function tutorialAfterLock(res) {
    tutorialBusy = true;
    game.setPaused(true);
    softDropping = false;
    const step = TUTORIAL_STEPS[tutorialIndex];
    const ok = step.check ? step.check(res, game.grid) : true;
    clearTimeout(tutorialTimer);
    if (ok) {
      setToast(step.done, step.formula, 1650);
      tutorialTimer = setTimeout(() => {
        tutorialTimer = null;
        if (mode !== 'tutorial') return;
        if (tutorialIndex + 1 < TUTORIAL_STEPS.length) setupTutorialUI(tutorialIndex + 1);
        else finishTutorial();
      }, 1750);
    } else {
      setToast('还差一点，再试一次', step.retry || step.hint, 1650);
      tutorialTimer = setTimeout(() => {
        tutorialTimer = null;
        if (mode !== 'tutorial') return;
        setupTutorialUI(tutorialIndex);
      }, 1750);
    }
  }

  // ---------------- 动作 ----------------
  function canAct() {
    return mode !== 'idle' && !!game && overlay === null && !tutorialBusy && !game.paused
      && game.state === 'playing' && !game.winPending && !showcaseActive;
  }

  function actMove(dx) {
    if (!canAct()) return false;
    const ok = game.move(dx);
    if (ok) audio.play('softdrop', 0.25);
    return ok;
  }
  function actRotate(dir) {
    if (!canAct()) return false;
    const ok = game.rotate(dir);
    if (ok) audio.play('softdrop', 0.22);
    return ok;
  }
  function actSoftStart() { if (!canAct()) return; softDropping = true; }
  function actSoftEnd() { softDropping = false; }

  function actHardDrop() {
    if (!canAct()) return false;
    const before = game.active ? game.active.cells.map((c) => ({ ...c })) : null;
    const prev = game.lockedCount;
    const dist = game.hardDrop();
    if (game.lockedCount > prev || game.state === 'over') {
      if (dist > 0) audio.play('harddrop');
      processLock(before, dist);
    }
    return true;
  }

  function actHold() {
    if (!canAct()) return false;
    const res = game.holdPiece();
    if (res.ok) {
      audio.play('hold');
      lastHud = {};
      return true;
    }
    if (res.reason === 'blocked') setToast('叶袋里的块换不出来，位置被占住了', '', 1200);
    else if (res.reason === 'used') setToast('这一块已经暂存过了', '', 900);
    return false;
  }

  function togglePause() {
    if (mode === 'idle' || showcaseActive) return;
    if (overlay === 'pause') {
      overlay = null;
      game.setPaused(false);
      audio.setPaused(false);
      audio.play('button', 0.4);
      return;
    }
    if (overlay === null && mode === 'game' && game.state === 'playing') {
      game.setPaused(true);
      softDropping = false;
      persistStats();
      audio.play('button', 0.4);
      showOverlay('pause');
    }
  }

  function finalizeOver() {
    softDropping = false;
    const s = game.stats();
    const isNewBest = s.score > (store.bestScore || 0);
    lastStats = s;
    lastNewBest = isNewBest;
    persistStats();
    audio.play('sleep');
    showOverlay('over');
  }

  function endWinShowcase() {
    if (!showcaseActive) return;
    showcaseActive = false;
    showOverlay('win');
  }
  function startWinShowcase() {
    showcaseActive = true;
    showcaseUntil = nowMs() + (settings.reduceMotion ? 700 : 2400);
    toast = null;
    overlay = null;
    audio.play('win');
  }

  function processLock(beforeCells, dropDist) {
    const res = game.lastResolve;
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
    audio.play('lock');
    if (res.mergeCount > 0) audio.play('merge');
    if (res.bloomCount > 0) audio.play('bloom');
    if (res.chain >= 2 || res.bloomCount > 0) happyUntil = nowMs() + 1000;
    if (typeof dy !== 'undefined' && typeof dy.vibrateShort === 'function') {
      try { if (res.bloomCount || res.mergeCount) dy.vibrateShort({}); } catch (e) { /* ignore */ }
    }
    // 里程碑
    while (milestonesSeen < MILESTONES.length && game.maxTile >= MILESTONES[milestonesSeen]) {
      const m = MILESTONES[milestonesSeen++];
      if (m < 2048 && !res.reached2048) {
        setToast(`年轮长到 ${m}！眠树又长高了一点`, '', 1400);
        audio.play('milestone', 0.6);
      }
    }
    if (mode === 'tutorial') { tutorialAfterLock(res); return; }
    if (pendingHoldHint && game.lockedCount >= 1 && game.state === 'playing' && !game.winPending) {
      pendingHoldHint = false;
      store.holdHintShown = true;
      persist();
      clearTimeout(holdHintTimer);
      holdHintTimer = setTimeout(() => {
        holdHintTimer = null;
        if (mode !== 'game' || overlay !== null || showcaseActive || game.paused) return;
        setToast('试试叶袋（Hold）：上滑棋盘暂存当前块，每块一次', '', 2500);
      }, 520);
    }
    if (game.winPending && !winShown) {
      winShown = true;
      game.setPaused(true);
      softDropping = false;
      persistStats();
      startWinShowcase();
      return;
    }
    if (game.state === 'over') finalizeOver();
  }

  function handleOverlayAction(id) {
    audio.play('button', 0.5);
    if (id === 'start') {
      if (!store.tutorialDone) startTutorial(); else startNewGame();
    } else if (id === 'tutorial') {
      startTutorial();
    } else if (id === 'resume') {
      hideOverlay();
      game.setPaused(false);
      audio.setPaused(false);
    } else if (id === 'restart') {
      startNewGame();
    } else if (id === 'settings') {
      showOverlay('help', overlay);
    } else if (id === 'help') {
      showOverlay('help', overlay);
    } else if (id === 'back') {
      const b = overlayBack;
      overlayBack = null;
      showOverlay(b || 'start', null);
      if (overlay === 'pause') game.setPaused(true);
    } else if (id === 'endless') {
      const ok = game.continueEndless();
      overlay = null;
      if (!ok || game.state === 'over') finalizeOver();
      else { game.setPaused(false); audio.setPaused(false); }
    } else if (id === 'mute') {
      settings.mute = !settings.mute;
      store.settings = settings;
      audio.setMuted(!!settings.mute);
      persist();
    } else if (id === 'skipTutorial') {
      finishTutorial();
    }
  }

  // ---------------- 输入 ----------------
  function onUiPointerDown(e) {
    if (!mounted) return;
    if (!ui.hitTest) return;
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const x = ((e.clientX - rect.left) / rect.width) * ui.W;
    const y = ((e.clientY - rect.top) / rect.height) * ui.H;
    if (showcaseActive) {
      e.preventDefault(); e.stopImmediatePropagation();
      endWinShowcase();
      return;
    }
    const hit = ui.hitTest(x, y);
    if (hit) {
      e.preventDefault(); e.stopImmediatePropagation();
      handleOverlayAction(hit.id);
      return;
    }
    if (overlay !== null) {
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (mode === 'tutorial' && e.target === canvas) {
      // 教学期也可跳过（跳过按钮命中已在上方处理）
    }
  }

  function bindInput() {
    if (uiListener) return;
    uiListener = (e) => onUiPointerDown(e);
    canvas.addEventListener('pointerdown', uiListener, { capture: true, passive: false });
    detachInput = attachInput({
      stage: canvas,
      getCell: () => (layout ? layout.cell : 48),
      handlers: {
        isBlocked: () => !canAct(),
        move: (dx) => actMove(dx),
        rotate: (dir) => actRotate(dir),
        softStart: () => actSoftStart(),
        softEnd: () => actSoftEnd(),
        hardDrop: () => actHardDrop(),
        hold: () => actHold(),
        pause: () => togglePause(),
        confirm: () => {
          if (overlay) {
            const first = ui.hits.find((h) => h.id !== 'mute') || ui.hits[0];
            if (first) handleOverlayAction(first.id);
          }
        },
      },
    });
  }
  function unbindInput() {
    if (uiListener) {
      canvas.removeEventListener('pointerdown', uiListener, { capture: true });
      uiListener = null;
    }
    if (detachInput) { detachInput(); detachInput = null; }
  }

  // ---------------- HUD / 面板绘制 ----------------
  function drawPlaque(x, y, w, h, label, value, opts = {}) {
    ui.panel(x, y, w, h, { radius: 10, fill: '#F6ECD3', stroke: '#8A6A45', lineWidth: 2, shadow: false });
    ui.text(label, x + w / 2, y + 11, { size: 8.5, weight: 800, color: '#6A5438' });
    const maxW = w - 10;
    const fs = ui.fitText(value, maxW, opts.big ? 18 : 14, 9.5, 900);
    ui.text(value, x + w / 2, y + (opts.goal ? 26 : h / 2 + 5), { size: fs, weight: 900, color: '#3B2E1E' });
    if (opts.goal) ui.text(opts.goal, x + w / 2, y + 38, { size: 7.8, weight: 800, color: '#5C452B' });
  }

  function drawHud() {
    const { hud } = layout;
    const score = game ? game.score : 0;
    const best = Math.max(store.bestScore || 0, score);
    const level = game ? game.level : 1;
    const pauseW = Math.min(40, hud.h);
    const gap = 4;
    const usable = hud.w - pauseW - gap;
    const scoreW = Math.round(usable * 0.41);
    const bestW = Math.round(usable * 0.24);
    const levelW = usable - scoreW - bestW - gap * 2;
    const goal = (mode === 'game' && firstGameActive && game && !game.winAcknowledged)
      ? (() => { const next = MILESTONES.find((m) => (game.maxTile || 0) < m); return next ? `目标：合出 ${next}` : '目标达成！'; })()
      : '';
    drawPlaque(hud.x, hud.y, scoreW, hud.h, '分数', fmt(score), { big: true, goal });
    drawPlaque(hud.x + scoreW + gap, hud.y, bestW, hud.h, '最高', fmt(best), {});
    // 等级木牌（深色底 + 浅字）
    const lx = hud.x + scoreW + bestW + gap * 2;
    ui.panel(lx, hud.y, levelW, hud.h, { radius: 10, fill: '#2B3D33', stroke: '#FFE9A8', lineWidth: 1.5, shadow: false });
    const seasonTxt = seasonName(level);
    const ls1 = ui.fitText(`${seasonTxt} 风级 ${level}`, levelW - 12, 11.5, 8, 900);
    ui.text(`${seasonTxt} 风级 ${level}`, lx + levelW / 2, hud.y + hud.h / 2 - 7, { size: ls1, weight: 900, color: '#FFE9A8' });
    ui.text(windName(level), lx + levelW / 2, hud.y + hud.h / 2 + 10, { size: 10, weight: 700, color: '#E6F0D8' });
    // 暂停按钮
    const px = hud.x + hud.w - pauseW;
    const pyy = hud.y + (hud.h - pauseW) / 2;
    ui.ctx.save();
    ui.rr(px, pyy, pauseW, pauseW, pauseW / 2);
    ui.ctx.fillStyle = '#F6ECD3'; ui.ctx.fill();
    ui.ctx.strokeStyle = '#8A6A45'; ui.ctx.lineWidth = 2; ui.ctx.stroke();
    ui.ctx.fillStyle = '#5C452B';
    ui.rr(px + pauseW * 0.32, pyy + pauseW * 0.28, pauseW * 0.12, pauseW * 0.44, 2); ui.ctx.fill();
    ui.rr(px + pauseW * 0.56, pyy + pauseW * 0.28, pauseW * 0.12, pauseW * 0.44, 2); ui.ctx.fill();
    ui.ctx.restore();
    ui.addHit('pause', px - 4, pyy - 4, pauseW + 8, pauseW + 8);
    lastHud = { score, best, level, goal };
  }

  function drawTray() {
    const { tray } = layout;
    const ctx2 = ui.ctx;
    const base = baseForLevel(game.level);
    const hSize = miniSize.hold, nW = miniSize.nextW, nH = miniSize.nextH;
    const holdX = tray.x, holdY = tray.y + (tray.h - hSize) / 2;
    // 叶袋
    ui.panel(holdX, holdY, hSize + 12, hSize + 4, { radius: 10, fill: 'rgba(43,61,51,0.72)', stroke: 'rgba(255,233,168,0.7)', lineWidth: 1.5, shadow: false });
    ensureMini(holdCanvas, holdCtx, hSize, hSize);
    drawHold(holdCtx, hSize, hSize, game.hold, base, game.holdUsed);
    ctx2.drawImage(holdCanvas, holdX + 6, holdY + 2, hSize, hSize);
    ui.text('叶袋', holdX + 19, holdY + 7, { size: 7.5, weight: 800, color: '#FFE9A8' });
    // 种子袋
    const nextX = tray.x + tray.w - nW - 4, nextY = tray.y + (tray.h - nH) / 2;
    ui.panel(nextX, nextY, nW, nH + 4, { radius: 10, fill: 'rgba(43,61,51,0.72)', stroke: 'rgba(255,233,168,0.7)', lineWidth: 1.5, shadow: false });
    ensureMini(nextCanvas, nextCtx, nW, nH);
    drawNext(nextCtx, nW, nH, game.queue, base);
    ctx2.drawImage(nextCanvas, nextX, nextY + 2, nW, nH);
    ui.text('种子袋', nextX + nW - 22, nextY + 7, { size: 7.5, weight: 800, color: '#FFE9A8' });
    // 芽灵
    const sp = Math.min(44, layout.cell * 0.82);
    const spx = (holdX + hSize + 12 + nextX) / 2;
    const spy = tray.y + tray.h / 2 + 2 + Math.sin(ui.time || 0) * 1.2;
    let mood = 'idle';
    if (game && game.state === 'over') mood = 'sleepy';
    else if (nowMs() < happyUntil) mood = 'happy';
    else if (game && game.topRow() >= 8) mood = 'sleepy';
    else if (game && game.topRow() >= 7) mood = 'worried';
    const actorKey = mood === 'happy' ? 'actors/sprout-cheer.png' : (mood === 'sleepy' ? 'actors/sprout-sleep.png' : 'actors/sprout-idle.png');
    const actor = (ctx.art && (ctx.art[actorKey] || ctx.art['actors/sprout-idle.png']));
    if (actor) ui.drawFit(actor, spx, spy, sp, sp);
  }

  function drawCloud(preview) {
    const { cloud, boardRect } = layout;
    const c2 = ui.ctx;
    const top = boardRect.y - 9;
    const img = (ctx.art && ctx.art['hud/cloud.png']);
    const danger = game && mode === 'game' && game.state === 'playing' && game.topRow() >= 8;
    const img2 = danger && ctx.art && ctx.art['hud/danger.png'] ? ctx.art['hud/danger.png'] : img;
    if (img2) {
      c2.save();
      c2.globalAlpha = 0.96;
      c2.drawImage(img2, cloud.x, top - 3, cloud.w, 20);
      c2.restore();
    } else {
      ui.panel(cloud.x, top - 3, cloud.w, 20, { radius: 10, fill: 'rgba(43,61,51,0.8)', stroke: 'rgba(255,233,168,0.6)', lineWidth: 1, shadow: false });
    }
    ui.text('☁ 云线', cloud.x + 26, top + 7, { size: 10, weight: 800, color: '#3B2E1E' });
    let info = '';
    if (mode === 'tutorial') info = `教学 ${tutorialIndex + 1}/3`;
    else if (mode === 'game' && game.state === 'playing' && game.active) {
      if (!settings.preview) info = '预览已关闭';
      else if (preview) {
        if (preview.bloomCount > 0) info = `开花 ×${preview.bloomCount} · 合并 ×${preview.mergeCount} · +${preview.scoreGain}`;
        else if (preview.mergeCount > 0) info = `合并 ×${preview.mergeCount}${preview.chain >= 2 ? ` · 回响 ×${Math.min(preview.chain, 4)}` : ''} · +${preview.scoreGain}`;
        else info = '无合并';
      }
    }
    if (info) {
      const fs = ui.fitText(info, cloud.w * 0.66, 10, 7.5, 800);
      ui.text(info, cloud.x + cloud.w - 10, top + 7, { size: fs, weight: 800, color: '#FFF3CF', align: 'right', stroke: 'rgba(30,46,37,0.8)', strokeW: 2.5 });
    }
  }

  function drawFooter() {
    const { footer } = layout;
    const tutorial = mode === 'tutorial';
    if (tutorial && TUTORIAL_STEPS[tutorialIndex]) {
      const s = TUTORIAL_STEPS[tutorialIndex];
      const txt = `教学 ${tutorialIndex + 1}/3：${s.hint}`;
      const fs = ui.fitText(txt, footer.w - 76, 12, 9, 800);
      ui.text(txt, footer.x + (footer.w - 66) / 2, footer.y + footer.h / 2, { size: fs, weight: 800, color: '#FFF8E8', stroke: 'rgba(24,38,30,0.85)', strokeW: 3 });
      const bw = 60, bh = 34;
      ui.button('skipTutorial', '跳过', footer.x + footer.w - bw, footer.y + (footer.h - bh) / 2, bw, bh, 'normal', { radius: 12, size: 13 });
    } else {
      const txt = '拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存';
      const fs = ui.fitText(txt, footer.w - 16, 12, 9, 800);
      ui.text(txt, footer.x + footer.w / 2, footer.y + footer.h / 2, { size: fs, weight: 800, color: '#FFF8E8', stroke: 'rgba(24,38,30,0.85)', strokeW: 3 });
    }
  }

  function drawStatsGrid(x, y, w, stats) {
    const items = [
      ['分数', fmt(stats.score)], ['最高年轮', stats.maxTile || '—'],
      ['锁定块数', stats.lockedCount], ['最长连锁', stats.maxChain || '—'],
      ['最高回响', stats.maxEcho >= 2 ? '×' + stats.maxEcho : '—'], ['开花行数', stats.rowsCleared],
    ];
    const gap = 6;
    const cw = (w - gap) / 2, ch = 34;
    for (let i = 0; i < items.length; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const bx = x + col * (cw + gap), by = y + row * (ch + gap);
      ui.panel(bx, by, cw, ch, { radius: 9, fill: '#EAD9B4', stroke: false, shadow: false });
      ui.text(items[i][0], bx + 8, by + 10, { size: 9, weight: 800, color: '#6A5438', align: 'left' });
      ui.text(items[i][1], bx + 8, by + 24, { size: 14, weight: 900, color: '#2B3D33', align: 'left' });
    }
    return y + 3 * (ch + gap);
  }

  function drawOverlay() {
    if (!overlay) return;
    const c2 = ui.ctx;
    const { W, H } = ui;
    c2.save();
    c2.fillStyle = 'rgba(18, 28, 22, 0.58)';
    c2.fillRect(0, 0, W, H);
    c2.restore();

    const safe = ui.safe;
    const safeW = safe.right - safe.left;
    const safeH = safe.bottom - safe.top;
    const pw = Math.min(360, safeW - 12);
    const px = (safe.left + safe.right) / 2 - pw / 2;
    const pad = 14;
    const innerW = pw - pad * 2;

    if (overlay === 'start') {
      const ph = Math.min(safeH - 8, 412);
      const py = safe.top + Math.max(0, (safeH - ph) / 2);
      ui.panel(px, py, pw, ph, { radius: 20, fill: '#F6ECD3', stroke: '#8A6A45', lineWidth: 3 });
      // 插画：树 + 芽灵
      const artY = py + 48;
      if (ctx.art && ctx.art['bg/tree-0.webp']) ui.drawFit(ctx.art['bg/tree-0.webp'], px + pw / 2 - 58, artY, 86, 78);
      if (ctx.art && ctx.art['actors/sprout-idle.png']) ui.drawFit(ctx.art['actors/sprout-idle.png'], px + pw / 2 + 46, artY + 4, 74, 74);
      let y = py + 92;
      ui.text('年轮之森', px + pw / 2, y + 10, { size: 30, weight: 900, color: '#2F4A38' });
      y += 34;
      ui.text('让同数相拥，满行开花', px + pw / 2, y + 6, { size: 13.5, weight: 800, color: '#5C452B' });
      y += 20;
      ui.text('把一枚年轮长到 2048，唤醒眠树', px + pw / 2, y + 6, { size: 13.5, weight: 800, color: '#5C452B' });
      y += 26;
      // 最高记录条
      const bestLine = `最高分 ${fmt(store.bestScore || 0)} · 最高年轮 ${store.bestTile || '—'} · 最长连锁 ${store.bestChain || '—'}`;
      ui.panel(px + pad, y, innerW, 28, { radius: 9, fill: '#EAD9B4', stroke: false, shadow: false });
      const bfs = ui.fitText(bestLine, innerW - 12, 11.5, 8, 800);
      ui.text(bestLine, px + pw / 2, y + 14.5, { size: bfs, weight: 800, color: '#5C452B' });
      y += 38;
      // 开始按钮
      const bw = innerW, bh = 46;
      ui.button('start', '开始游戏', px + pad, y, bw, bh, 'primary', { radius: 14, size: 19 });
      y += bh + 10;
      ui.button('tutorial', '三步教学', px + pad, y, bw, 42, 'normal', { radius: 13, size: 17 });
      y += 52;
      const halfW = (innerW - 8) / 2;
      ui.button('help', '操作说明', px + pad, y, halfW, 38, 'ghost', { radius: 12, size: 14 });
      ui.button('mute', settings.mute ? '音效：关' : '音效：开', px + pad + halfW + 8, y, halfW, 38, 'ghost', { radius: 12, size: 14 });
      y += 48;
      const tiny = store.tutorialDone
        ? '拖动移动 · 轻点旋转 · 下滑硬降 · 上滑暂存'
        : '首次进入会先带你走一遍「合年 → 开花 → 种子」三步，可随时跳过。';
      const lines = ui.wrap(tiny, innerW - 6, 11, 700);
      for (let i = 0; i < lines.length; i++) ui.text(lines[i], px + pw / 2, y + i * 15, { size: 11, weight: 700, color: '#6A5438' });
      return;
    }

    if (overlay === 'help') {
      const ph = Math.min(safeH - 8, 440);
      const py = safe.top + Math.max(0, (safeH - ph) / 2);
      ui.panel(px, py, pw, ph, { radius: 20, fill: '#F6ECD3', stroke: '#8A6A45', lineWidth: 3 });
      let y = py + 16;
      ui.text('操作说明', px + pw / 2, y + 10, { size: 22, weight: 900, color: '#2F4A38' });
      y += 34;
      const items = [
        ['左右拖动', '移动骨牌：每越过半格移动 1 列，可连续移动'],
        ['轻点棋盘', '约 0.33 秒后顺时针旋转（带墙踢）'],
        ['双击棋盘', '硬降立即落底，不会先旋转'],
        ['按住下拖', '软降，每格 +1 分，松手停止'],
        ['快速下滑', '硬降，每格 +2 分'],
        ['向上滑动', '暂存 / 换出当前块（每块一次）'],
        ['满行开花', '最大数字结成种子留在盘面，其余化作分数'],
        ['叶袋', '把暂时不合适的形状存起来，往往就是活下去的关键'],
      ];
      for (const [k, v] of items) {
        const lines = ui.wrap(v, innerW - 78, 11, 700);
        ui.text(k, px + pad + 40, y + 6, { size: 12, weight: 900, color: '#2F4A38', align: 'left' });
        for (let i = 0; i < lines.length; i++) ui.text(lines[i], px + pad + 78, y + 6 + i * 14, { size: 11, weight: 700, color: '#5C452B', align: 'left' });
        y += Math.max(24, lines.length * 14 + 8);
      }
      y = Math.min(y + 4, py + ph - 56);
      ui.button('back', '明白了', px + pad, py + ph - 54, innerW, 42, 'primary', { radius: 13, size: 17 });
      return;
    }

    if (overlay === 'pause') {
      const ph = Math.min(safeH - 8, 344);
      const py = safe.top + Math.max(0, (safeH - ph) / 2);
      ui.panel(px, py, pw, ph, { radius: 20, fill: '#F6ECD3', stroke: '#8A6A45', lineWidth: 3 });
      let y = py + 16;
      if (ctx.art && ctx.art['actors/sprout-idle.png']) ui.drawFit(ctx.art['actors/sprout-idle.png'], px + pw / 2, y + 26, 60, 60);
      y += 62;
      ui.text('风停了', px + pw / 2, y + 8, { size: 24, weight: 900, color: '#2F4A38' });
      y += 28;
      ui.text('歇一会儿，种子会等你。', px + pw / 2, y + 6, { size: 13, weight: 700, color: '#6A5438' });
      y += 22;
      const s = game.stats();
      y = drawStatsGrid(px + pad, y, innerW, s);
      ui.button('resume', '继续游戏', px + pad, y + 4, innerW, 42, 'primary', { radius: 13, size: 17 });
      const half = (innerW - 8) / 2;
      ui.button('restart', '重新开始', px + pad, y + 52, half, 36, 'ghost', { radius: 12, size: 13 });
      ui.button('help', '操作说明', px + pad + half + 8, y + 52, half, 36, 'ghost', { radius: 12, size: 13 });
      return;
    }

    if (overlay === 'over' || overlay === 'win') {
      const isWin = overlay === 'win';
      const ph = Math.min(safeH - 8, isWin ? 372 : 390);
      const py = safe.top + Math.max(0, (safeH - ph) / 2);
      ui.panel(px, py, pw, ph, { radius: 20, fill: '#F6ECD3', stroke: '#8A6A45', lineWidth: 3 });
      let y = py + 14;
      const treeKey = isWin ? 'bg/tree-2048.webp' : 'bg/tree-0.webp';
      const sproutKey = isWin ? 'actors/sprout-cheer.png' : 'actors/sprout-sleep.png';
      if (ctx.art && ctx.art[treeKey]) ui.drawFit(ctx.art[treeKey], px + pw / 2 - 56, y + 34, 86, 72);
      if (ctx.art && ctx.art[sproutKey]) ui.drawFit(ctx.art[sproutKey], px + pw / 2 + 48, y + 36, 70, 70);
      y += 72;
      ui.text(isWin ? '千年轮' : '树眠', px + pw / 2, y + 12, { size: 28, weight: 900, color: '#2F4A38' });
      y += 32;
      ui.text(isWin ? '2048 年轮亮起，眠树醒来，山谷开花。' : '种子堆到了云线，眠树安静地睡去。', px + pw / 2, y + 6, { size: 12, weight: 800, color: '#5C452B' });
      y += 20;
      if (!isWin && lastNewBest) { ui.text('新纪录！最高分刷新', px + pw / 2, y + 6, { size: 12, weight: 900, color: '#B5523A' }); y += 18; }
      const s = lastStats || game.stats();
      y = drawStatsGrid(px + pad, y + 2, innerW, s);
      if (isWin) {
        ui.button('endless', '继续无尽', px + pad, y + 4, innerW, 44, 'primary', { radius: 13, size: 18 });
        ui.button('restart', '重新开始', px + pad, y + 54, innerW, 40, 'normal', { radius: 13, size: 16 });
      } else {
        ui.button('restart', '再来一局', px + pad, y + 4, innerW, 44, 'primary', { radius: 13, size: 18 });
        const half = (innerW - 8) / 2;
        ui.button('help', '操作说明', px + pad, y + 54, half, 36, 'ghost', { radius: 12, size: 13 });
        ui.button('mute', settings.mute ? '音效：关' : '音效：开', px + pad + half + 8, y + 54, half, 36, 'ghost', { radius: 12, size: 13 });
      }
      return;
    }
  }

  function drawShowcase() {
    const c2 = ui.ctx;
    const { W, H } = ui;
    c2.save();
    c2.fillStyle = 'rgba(18, 28, 22, 0.72)';
    c2.fillRect(0, 0, W, H);
    c2.restore();
    if (ctx.art && ctx.art['bg/tree-2048.webp']) {
      ui.drawFit(ctx.art['bg/tree-2048.webp'], W / 2, H * 0.42, Math.min(W * 0.82, 330), Math.min(W * 0.72, 300));
    }
    ui.text('千年轮', W / 2, H * 0.62, { size: 34, weight: 900, color: '#FFE9A8', stroke: '#263E30', strokeW: 6 });
    ui.text('眠树醒来，整座山谷开花', W / 2, H * 0.62 + 34, { size: 14, weight: 800, color: '#FFF3CF' });
    ui.text('点击任意处跳过', W / 2, H * 0.9, { size: 12, weight: 700, color: 'rgba(255,248,232,0.85)' });
  }

  // ---------------- 渲染 ----------------
  function render(time, dt) {
    ui.time = time;
    if (!layout) return;
    ui.begin();
    const c2 = ui.ctx;
    const { W, H } = ui;
    // 更新背景与棋盘离屏
    const preview = game && mode !== 'idle' && game.active && settings.preview && !(mode === 'tutorial' && tutorialBusy) ? game.preview() : null;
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
      hideActive: mode === 'tutorial' && tutorialBusy,
    });
    c2.drawImage(bgCanvas, 0, 0, W, H);
    // 棋盘 + 外框
    const br = layout.boardRect;
    c2.drawImage(boardCanvas, br.x, br.y, br.w, br.h);
    if (frameCanvas.width > 0) {
      const fw = layout.cell * 6.5, fh = layout.cell * 9.5;
      c2.drawImage(frameCanvas, br.x - layout.cell * 0.25, br.y - layout.cell * 0.25, fw, fh);
    }
    drawHud();
    drawTray();
    drawCloud(preview);
    drawFooter();
    if (toast && nowMs() < toast.until) {
      const lines = ui.wrap(toast.line, W - 64, 13, 800);
      const tw = Math.min(W - 34, Math.max(120, ...lines.map((l) => {
        c2.save(); c2.font = ui.font(13, 800); const w = c2.measureText(l).width; c2.restore(); return w + 32;
      })));
      const th = 14 + lines.length * 18 + (toast.formula ? 16 : 0) + 6;
      const ty = br.y + br.h * 0.5 - th / 2;
      ui.panel(W / 2 - tw / 2, ty, tw, th, { radius: 12, fill: 'rgba(40, 60, 48, 0.94)', stroke: 'rgba(255,233,168,0.7)', lineWidth: 1.5, shadow: false });
      for (let i = 0; i < lines.length; i++) ui.text(lines[i], W / 2, ty + 18 + i * 18, { size: 13, weight: 800, color: '#FFF8E8' });
      if (toast.formula) ui.text(toast.formula, W / 2, ty + 18 + lines.length * 18 + 2, { size: 11.5, weight: 700, color: '#FFE9A8' });
    }
    if (overlay) drawOverlay();
    if (showcaseActive) drawShowcase();
  }

  // ---------------- 更新 ----------------
  function update(dt, time) {
    if (!layout) return;
    if (showcaseActive && nowMs() >= showcaseUntil) endWinShowcase();
    if (mode === 'game' && overlay === null && !tutorialBusy && !game.paused && game.state === 'playing' && !game.winPending) {
      const before = game.active ? game.active.cells.map((c) => ({ ...c })) : null;
      const prevScore = game.score, prevLocked = game.lockedCount;
      const soft = softDropping;
      game.tick(dt, soft);
      if (game.lockedCount > prevLocked) processLock(before, 0);
      else if (soft && game.score > prevScore) audio.play('softdrop', 0.3);
    } else if (mode === 'tutorial' && overlay === null && !tutorialBusy && !game.paused && game.state === 'playing') {
      const before = game.active ? game.active.cells.map((c) => ({ ...c })) : null;
      const prevScore = game.score, prevLocked = game.lockedCount;
      const soft = softDropping;
      game.tick(dt, soft, false);
      if (game.lockedCount > prevLocked) processLock(before, 0);
      else if (soft && game.score > prevScore) audio.play('softdrop', 0.3);
    }
    board.update(dt);
    pool.update(dt);
  }

  // ---------------- 生命周期 ----------------
  function mount() {
    if (mounted) return;
    mounted = true;
    ui.applySnapshot(ctx.snapshot);
    computeLayout();
    bindInput();
    if (mode === 'idle' && overlay === 'start') {
      // 首次进入详情显示开始页
    }
  }
  function unmount() {
    if (!mounted) return;
    mounted = false;
    unbindInput();
    if (mode === 'game' && overlay === null && game && game.state === 'playing' && !game.paused) {
      game.setPaused(true);
      softDropping = false;
      audio.play('button', 0.3);
      showOverlay('pause');
    }
  }
  function layoutNow() {
    computeLayout();
  }

  return {
    mount, unmount,
    layout: layoutNow,
    update, render,
    pointerDown() {},
    pointerMove() {},
    pointerUp() {},
    onHide() {
      if (mode === 'game' && overlay === null && game && game.state === 'playing' && !game.paused) {
        game.setPaused(true);
        softDropping = false;
        showOverlay('pause');
      }
    },
    onShow() {},
    get mode() { return mode; },
    get overlay() { return overlay; },
    get game() { return game; },
    get showcase() { return showcaseActive; },
    get store() { return store; },
    get layoutInfo() { return layout; },
    get hits() { return ui.hits; },
    get btnRects() { return ui.hits.slice(); },
    showStart,
  };
}
