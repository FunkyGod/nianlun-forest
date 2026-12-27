import { UI } from './ui.js';
import { loadArt } from './game/assets.js';
import { DouyinAudio } from './game/audio.js';
import { defaultStore } from './game/core/storage.js';
import { createFeed } from './scenes/feed.js';

const ready = dy.deferFeedReady();
if (typeof dy.setPreferredFramesPerSecond === 'function') {
  try { dy.setPreferredFramesPerSecond(60); } catch (e) { /* ignore */ }
}

const canvas = document.getElementById('game');
const ui = new UI(canvas);
const audio = new DouyinAudio();
const state = { time: 0, dt: 0, visible: true, scene: 'feed' };
const store = defaultStore();

// ---------------- 云存档 ----------------
let cloudLoaded = false;
let saveTimer = null;
let pendingSnapshot = null;
let saving = false;

function mergeStore(data) {
  if (!data || typeof data !== 'object') return;
  for (const k of ['bestScore', 'bestTile', 'bestChain', 'bestPieces', 'gamesPlayed']) {
    if (Number.isFinite(data[k]) && data[k] >= 0) store[k] = Math.max(store[k] || 0, Math.floor(data[k]));
  }
  store.tutorialDone = !!(store.tutorialDone || data.tutorialDone);
  store.holdHintShown = !!(store.holdHintShown || data.holdHintShown);
  if (data.settings && typeof data.settings === 'object') {
    for (const k of Object.keys(store.settings)) {
      if (typeof data.settings[k] === 'boolean') store.settings[k] = data.settings[k];
    }
  }
}

async function loadCloud() {
  try {
    if (typeof dy.loadArchive !== 'function') return;
    const r = await dy.loadArchive();
    if (r && r.ok && r.exist && typeof r.archive === 'string') {
      try { mergeStore(JSON.parse(r.archive)); } catch (e) { /* ignore broken archive */ }
    }
    cloudLoaded = true;
    if (pendingSnapshot) scheduleSave();
  } catch (e) { /* keep in-memory */ }
}

function scheduleSave() {
  if (!pendingSnapshot) return;
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    if (saving) { scheduleSave(); return; }
    if (!cloudLoaded || typeof dy.saveArchive !== 'function') return;
    const text = pendingSnapshot;
    pendingSnapshot = null;
    saving = true;
    try {
      const r = await dy.saveArchive(text);
      if (!r || !r.ok) console.warn('[nianlun] saveArchive failed', r && r.code, r && r.logid);
    } catch (e) { /* ignore */ }
    saving = false;
    if (pendingSnapshot) scheduleSave();
  }, 3000);
}

function persist() {
  pendingSnapshot = JSON.stringify(store);
  scheduleSave();
}

const ctx = { canvas, ui, audio, art: {}, store, persist, state, snapshot: null, onEnterDetail: null };
window.__nianlunApp = { ctx, state, ui, showScene: null };

// ---------------- 场景管理 ----------------
let active = null;
let activeName = '';
let detailScene = null;
let detailPromise = null;
let detailEntering = false;
const feed = createFeed(ctx);

function loadDetail() {
  if (detailScene) return Promise.resolve(detailScene);
  if (!detailPromise) {
    detailPromise = import('./scenes/detail.js')
      .then((mod) => {
        detailScene = mod.createDetail(ctx);
        window.__nianlunD = detailScene;
        if (state.scene === 'detail') showScene('detail');
        return detailScene;
      })
      .catch((err) => {
        detailPromise = null;
        console.warn('[nianlun] detail load failed', err);
        return null;
      });
  }
  return detailPromise;
}

function showScene(name) {
  if (activeName === name && active) return;
  if (active) active.unmount && active.unmount();
  if (name === 'feed') {
    active = feed;
    activeName = 'feed';
    active.mount && active.mount();
  } else if (detailScene) {
    active = detailScene;
    activeName = 'detail';
    active.mount && active.mount();
  } else {
    active = null;
    activeName = '';
    loadDetail();
  }
}

if (typeof window !== 'undefined' && window.__nianlunApp) window.__nianlunApp.showScene = showScene;

function layoutAll() {
  ui.applySnapshot(ctx.snapshot);
  if (active && active.layout) active.layout();
}

function resize() {
  const W = Math.max(1, window.innerWidth || 390);
  const H = Math.max(1, window.innerHeight || 844);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ui.resize(W, H, dpr);
  layoutAll();
}

// ---------------- 指针 ----------------
function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0 && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
    return { x: ((event.clientX - rect.left) / rect.width) * ui.W, y: ((event.clientY - rect.top) / rect.height) * ui.H };
  }
  return null;
}

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const p = pointerPos(event);
  if (!p) return;
  if (activeName === 'feed') {
    active.pointerDown(p.x, p.y);
  } else if (active && active.pointerDown && event.target === canvas) {
    // 详情的 UI 命中由场景内部 capture 监听处理；这里不重复处理
  }
}, { passive: false });

canvas.addEventListener('pointerup', (event) => {
  const p = pointerPos(event);
  if (activeName === 'feed') {
    const action = active.pointerUp(p ? p.x : 0, p ? p.y : 0);
    if (action === 'enter-detail' && !detailEntering) {
      detailEntering = true;
      Promise.resolve()
        .then(() => (typeof dy.enterDetail === 'function' ? dy.enterDetail() : null))
        .catch(() => {})
        .finally(() => { detailEntering = false; });
    }
  }
}, { passive: false });

canvas.addEventListener('pointercancel', () => {
  if (activeName === 'feed') active.pointerCancel && active.pointerCancel();
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault && e.preventDefault());

// ---------------- 主循环 ----------------
let rafId = null;
let lastTime = performance.now();
let firstFrame = false;
let disposed = false;

function frame(now) {
  if (disposed) return;
  rafId = requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  state.dt = dt;
  state.time += dt;
  if (active) {
    if (active.update) active.update(dt, state.time);
    if (active.render) active.render(state.time, dt);
    if (!firstFrame && active) {
      firstFrame = true;
      if (!readySent) {
        readySent = true;
        try { ready(); } catch (e) { /* ignore */ }
        // 首屏就绪后再预加载详情场景与云存档
        setTimeout(() => { loadDetail(); }, 300);
      }
    }
  }
}

let readySent = false;

function boot() {
  resize();
  try {
    if (typeof dy.watchSafeArea === 'function') {
      ctx.safeSub = dy.watchSafeArea((next) => {
        ctx.snapshot = next;
        layoutAll();
      });
    }
  } catch (e) { /* ignore */ }
  // 初始兜底安全区：顶部留状态栏、底部留宿主区域
  if (!ctx.snapshot) {
    ctx.snapshot = { safeArea: { left: 10, top: Math.max(20, ui.H * 0.06), right: ui.W - 10, bottom: ui.H - Math.max(28, ui.H * 0.08) }, avoidAreas: [] };
    layoutAll();
  }
  try {
    dy.onLifecycleChange((s) => {
      state.visible = s.visible !== false;
      const next = s.scene === 'detail' ? 'detail' : 'feed';
      const changed = next !== state.scene;
      state.scene = next;
      if (!state.visible) {
        audio.setPaused(true);
        if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        if (active && active.onHide) active.onHide();
        return;
      }
      audio.setPaused(false);
      if (changed || activeName !== next) {
        layoutAll();
        showScene(next);
      } else if (active && active.onShow) active.onShow();
      lastTime = performance.now();
      if (rafId === null) rafId = requestAnimationFrame(frame);
    });
  } catch (e) { /* ignore */ }
  window.addEventListener('resize', resize);
  window.addEventListener('pagehide', () => { disposed = true; if (rafId) cancelAnimationFrame(rafId); });
  window.addEventListener('pageshow', () => {
    if (!disposed) return;
    disposed = false; lastTime = performance.now(); rafId = requestAnimationFrame(frame);
  });

  // 加载美术后启动（最多等待 2.5s，超时使用程序化兜底）
  const loadingCtx = ui.ctx;
  loadingCtx.fillStyle = '#2B3D33';
  loadingCtx.fillRect(0, 0, ui.W, ui.H);
  ui.text('年轮之森', ui.W / 2, ui.H * 0.44, { size: 34, weight: 900, color: '#FFE9A8' });
  ui.text('森林正在醒来…', ui.W / 2, ui.H * 0.44 + 40, { size: 13, weight: 700, color: '#E6F0D8' });

  const t0 = performance.now();
  const start = (loaded) => {
    Object.assign(ctx.art, loaded || {});
    layoutAll();
    active = null; activeName = '';
    if (state.scene === 'detail') {
      if (detailScene) showScene('detail');
      else loadDetail();
    } else {
      active = feed; activeName = 'feed';
      feed.mount && feed.mount();
    }
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
    loadCloud();
  };
  loadArt(1800).then((loaded) => {
    if (disposed) return;
    if (document.readyState === 'complete' || performance.now() - t0 > 1500) start(loaded);
    else setTimeout(() => start(loaded), 0);
  }).catch(() => start({}));
}

boot();
