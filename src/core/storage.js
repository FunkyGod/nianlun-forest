// localStorage 持久化：最高分/最高年轮/最长连锁/最佳块数/设置

import { STORAGE_KEY } from './config.js';

export const DEFAULT_SETTINGS = {
  mute: false,
  sfx: true,
  music: true,
  vibrate: true,
  preview: true,
  buttons: false,
  leftHand: false,
  reduceMotion: false,
};

export function defaultStore() {
  return {
    bestScore: 0,
    bestTile: 0,
    bestChain: 0,
    bestPieces: 0,
    tutorialDone: false,
    holdHintShown: false,
    gamesPlayed: 0,
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadStore(storage) {
  const base = defaultStore();
  try {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return base;
    const raw = st.getItem(STORAGE_KEY);
    if (!raw) return base;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return base;
    for (const k of ['bestScore', 'bestTile', 'bestChain', 'bestPieces', 'gamesPlayed']) {
      if (Number.isFinite(data[k]) && data[k] >= 0) base[k] = Math.floor(data[k]);
    }
    base.tutorialDone = !!data.tutorialDone;
    base.holdHintShown = !!data.holdHintShown;
    if (data.settings && typeof data.settings === 'object') {
      for (const k of Object.keys(DEFAULT_SETTINGS)) {
        if (typeof data.settings[k] === 'boolean') base.settings[k] = data.settings[k];
      }
    }
  } catch (e) {
    // 损坏或不可用时回退默认值
  }
  return base;
}

export function saveStore(storage, data) {
  try {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return false;
    st.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}
