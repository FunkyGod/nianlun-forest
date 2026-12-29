/*
 * TapTap 开发者平台 H5 激励视频入口：《年轮之森》每日林礼
 * 仅打进 TapTap 开发者平台 H5 包；TapTap Play 社区版与其它平台包不包含。
 * 规则：玩家主动点击 -> 展示激励视频 -> 仅 onClose(res.isEnded === true) 发放
 * 「年轮印记」（纯收藏计数，不影响分数、棋盘、最高分与游戏平衡）。
 * 无 SDK / 加载失败 / 提前退出 / 频控均平滑降级，不阻断主流程。
 */
(function () {
  'use strict';

  // 来自 `taptap-cli development integrate ads --check` 与 ad-manager 模板
  var AD_CONFIG = Object.freeze({
    appId: '1218011',
    spaceId: '1065042',
    orientation: 'portrait'
  });
  var STORE_KEY = 'nianlun_tap_ad_v1';
  var adInstance = null;
  var adInitFailed = false;
  var pending = null;
  var busy = false;
  var renderQueued = false;
  var claimTimer = null;

  function getSdk() {
    try {
      if (typeof tap !== 'undefined' && tap && typeof tap.createRewardedVideoAd === 'function') return tap;
      if (window.tap && typeof window.tap.createRewardedVideoAd === 'function') return window.tap;
    } catch (e) { /* ignore */ }
    return null;
  }

  function sdkAvailable() {
    return !adInitFailed && !!getSdk();
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var data = raw ? JSON.parse(raw) : null;
      if (data && typeof data === 'object') {
        var stamps = Number(data.stamps);
        return {
          lastClaimDate: typeof data.lastClaimDate === 'string' ? data.lastClaimDate : '',
          stamps: Number.isFinite(stamps) && stamps > 0 ? Math.floor(stamps) : 0
        };
      }
    } catch (e) { /* ignore */ }
    return { lastClaimDate: '', stamps: 0 };
  }

  function saveState(state) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function claimedToday() {
    return loadState().lastClaimDate === todayKey();
  }

  function toast(text, ms) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { el.hidden = true; }, ms || 1800);
  }

  function ensureAd() {
    if (adInstance) return adInstance;
    var sdk = getSdk();
    if (!sdk) return null;
    try {
      adInstance = sdk.createRewardedVideoAd({
        adUnitId: AD_CONFIG.spaceId,
        orientation: AD_CONFIG.orientation
      });
      if (!adInstance) throw new Error('empty rewarded ad instance');
      if (typeof adInstance.onClose === 'function') {
        adInstance.onClose(function (res) {
          var p = pending;
          pending = null;
          if (claimTimer) { clearTimeout(claimTimer); claimTimer = null; }
          if (p) p.resolve(Boolean(res && res.isEnded));
        });
      }
      if (typeof adInstance.onError === 'function') {
        adInstance.onError(function (err) {
          var p = pending;
          pending = null;
          if (claimTimer) { clearTimeout(claimTimer); claimTimer = null; }
          if (p) {
            var rawCode = err ? (err.errCode !== undefined ? err.errCode : err.errno) : undefined;
            var code = Number(rawCode);
            p.reject({ code: Number.isFinite(code) ? code : NaN, raw: err });
          }
        });
      }
      return adInstance;
    } catch (e) {
      adInitFailed = true;
      adInstance = null;
      return null;
    }
  }

  // showRewarded(): Promise<boolean>，true 表示完整观看；失败 reject
  function showRewarded() {
    if (busy) return Promise.resolve(false);
    var ad = ensureAd();
    if (!ad) return Promise.resolve(false);
    busy = true;
    return new Promise(function (resolve, reject) {
      var settled = false;
      function finish(ok) {
        if (settled) return;
        settled = true;
        busy = false;
        if (claimTimer) { clearTimeout(claimTimer); claimTimer = null; }
        resolve(ok);
      }
      function fail(err) {
        if (settled) return;
        settled = true;
        busy = false;
        pending = null;
        if (claimTimer) { clearTimeout(claimTimer); claimTimer = null; }
        reject(err || { code: NaN });
      }
      try {
        pending = { resolve: finish, reject: fail };
        // 官方要求：先 load 再 show；只有 onClose 的 isEnded === true 才发奖
        Promise.resolve()
          .then(function () { return ad.load(); })
          .then(function () { return ad.show(); })
          .catch(function (err) { fail(err); });
        // 兜底：极端情况下广告永不回调，释放状态但不弹任何提示
        claimTimer = setTimeout(function () { fail({ code: 'timeout' }); }, 180000);
      } catch (err) {
        fail(err);
      }
    });
  }

  function mainSheet() {
    var sheet = document.getElementById('sheet');
    if (!sheet) return null;
    if (!sheet.querySelector('[data-action="start"], [data-action="resume"], [data-action="restart"], [data-action="endless"]')) return null;
    if (sheet.querySelector('.settings-list, .help-list')) return null;
    return sheet;
  }

  function applySlot() {
    var sheet = mainSheet();
    if (!sheet) return;
    var old = sheet.querySelector('.tap-ad-slot');
    if (!sdkAvailable()) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    var state = loadState();
    var claimed = state.lastClaimDate === todayKey();
    var sig = claimed ? ('claimed:' + state.stamps) : ('offer:' + (busy ? 'busy' : 'idle'));
    if (old && old.dataset && old.dataset.sig === sig) return;
    var slot = old || document.createElement('div');
    slot.className = 'tap-ad-slot';
    slot.dataset.sig = sig;
    slot.style.cssText = 'margin-top:10px;text-align:center;';
    if (claimed) {
      slot.innerHTML = '<div class="tiny" style="margin:0;opacity:.85;">🎁 今日林礼已领取 · 年轮印记 ×' + state.stamps + '</div>';
      if (!old) sheet.appendChild(slot);
    } else {
      slot.innerHTML =
        '<button type="button" class="btn ghost" data-tap-ad-claim="1"' + (busy ? ' disabled' : '') +
        ' style="margin-top:0;width:100%;">' +
        (busy ? '林礼准备中…' : '🎁 每日林礼 · 看视频领年轮印记') +
        '</button>' +
        '<div class="tiny" style="margin:6px 0 0;opacity:.78;">每日 1 次 · 自愿观看 · 仅收集印记，不影响对局与分数</div>';
      if (!old) sheet.appendChild(slot);
    }
  }

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(function () {
      renderQueued = false;
      try { applySlot(); } catch (e) { /* ignore */ }
    });
  }

  function onSheetClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-tap-ad-claim]') : null;
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (claimedToday()) { scheduleRender(); return; }
    if (!ensureAd()) {
      toast('当前环境暂不支持激励视频，不影响游戏', 1800);
      scheduleRender();
      return;
    }
    var rewardPromise = showRewarded();
    scheduleRender();
    rewardPromise.then(function (ended) {
      busy = false;
      if (ended) {
        var state = loadState();
        state.stamps += 1;
        state.lastClaimDate = todayKey();
        saveState(state);
        toast('林礼到手：年轮印记 ×' + state.stamps, 2200);
      } else {
        toast('视频未看完，本次不发奖励', 1800);
      }
      scheduleRender();
    }).catch(function (err) {
      busy = false;
      var code = err && Number.isFinite(err.code) ? '（' + err.code + '）' : '';
      toast('视频暂时不可用' + code + '，不影响游戏', 2000);
      scheduleRender();
    });
  }

  function init() {
    var overlay = document.getElementById('overlay');
    var sheet = document.getElementById('sheet');
    if (sheet) sheet.addEventListener('click', onSheetClick);
    if (overlay && typeof MutationObserver === 'function') {
      var mo = new MutationObserver(scheduleRender);
      mo.observe(overlay, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
    scheduleRender();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__nianlunTapAd = {
    config: AD_CONFIG,
    sdkAvailable: sdkAvailable,
    state: loadState,
    claimedToday: claimedToday,
    refresh: scheduleRender
  };
})();
