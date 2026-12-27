// 兼容层：保留 developer 早期约定的 AudioEngine 接口，内部委托给完整的 ForestAudio 引擎。
// 新代码建议直接：
//   import audio from './audio/index.js';   // 或 './audio.js'
// 旧代码可继续：
//   import { AudioEngine } from './audio/audio.js';  const audio = new AudioEngine();
// AudioEngine 的所有方法都是 ForestAudio 的薄封装，不会创建第二个 AudioContext。

import { audio as sharedEngine, ForestAudio } from './index.js';

export * from './index.js';

export class AudioEngine {
  /** @param {{ engine?: ForestAudio }} [opts] */
  constructor(opts = {}) {
    this._a = opts.engine || sharedEngine;
    this._pauseTimer = null;
    this._milestoneIdx = 0;
  }

  get engine() {
    return this._a;
  }

  get supported() {
    return this._a.isSupported();
  }

  get state() {
    return this._a.ctx ? this._a.ctx.state : 'none';
  }

  get ctx() {
    return this._a.ctx;
  }

  get master() {
    return this._a.masterGain;
  }

  get sfxBus() {
    return this._a.sfxBus;
  }

  get musicBus() {
    return this._a.musicBus;
  }

  get unlocked() {
    return this._a.isUnlocked();
  }

  get voices() {
    return this._a.getState().activeVoices;
  }

  get sfxOn() {
    return this._a.getState().sfxEnabled;
  }

  set sfxOn(v) {
    this._a.setSfxEnabled(!!v);
  }

  get musicOn() {
    return this._a.getState().musicEnabled;
  }

  set musicOn(v) {
    this._a.setMusicEnabled(!!v);
  }

  get muted() {
    return this._a.isMuted();
  }

  set muted(v) {
    this._a.setMuted(!!v);
  }

  get volume() {
    return this._a.getVolume().master;
  }

  set volume(v) {
    this._a.setVolume(v);
  }

  get level() {
    return this._a.windLevel;
  }

  set level(v) {
    this._a.setWindLevel(v);
  }

  /** 首次用户手势调用；同步返回是否支持音频，内部异步恢复 AudioContext。 */
  unlock() {
    if (!this._a.isSupported()) return false;
    this._a.init();
    this._a.unlock();
    return true;
  }

  /** 保留空实现，兼容旧调用（音频图由引擎按需建立）。 */
  buildGraph() {
    this._a.init();
  }

  applyVolume(ramp = 0.08) {
    this._a._fadeMaster(this._a._targetMaster(), Math.max(0.01, ramp));
  }

  applyWind() {
    this._a._applyWind(false);
  }

  setLevel(level, immediate = false) {
    if (Number(level) === 1) this._milestoneIdx = 0;
    this._a.setWindLevel(level, immediate);
    return this;
  }

  setSfx(on) {
    this._a.setSfxEnabled(on);
    return this;
  }

  setMusic(on) {
    this._a.setMusicEnabled(on);
    return this;
  }

  setMuted(muted) {
    this._a.setMuted(muted);
    return this;
  }

  setPaused(paused) {
    if (paused) {
      // 树眠流程会紧接着 playSleep() 调用 setPaused(true)（树眠 = 游戏结束，不是暂停菜单）。
      // 此时延后 2.3s 再挂起，让“下行风声 + 低铃”完整播完；若期间重开一局则取消挂起。
      const sinceSleep = (typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000) - this._a._sleepStartedAt;
      if (sinceSleep >= 0 && sinceSleep < 0.3) {
        clearTimeout(this._pauseTimer);
        this._pauseTimer = setTimeout(() => {
          this._pauseTimer = null;
          this._a.pause();
        }, 2300);
        return this;
      }
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
      this._a.pause();
    } else {
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
      this._milestoneIdx = 0;
      this._a.resume();
      this._a._stopSleepTail();
    }
    return this;
  }

  handleVisibility(hidden) {
    if (hidden) {
      clearTimeout(this._pauseTimer);
      this._pauseTimer = null;
      this._a._hiddenPaused = true;
      this._a._goSilent();
    } else {
      this._a._hiddenPaused = false;
      this._a._maybeWake();
    }
    return this;
  }

  // ---- 音效（旧签名 chain 从 1 开始；ForestAudio 从 0 开始） ----
  playMerge(value, chain = 1, delaySec = 0) {
    return this._a.playMerge(value, Math.max(0, (Number(chain) || 1) - 1), delaySec);
  }

  playBloom(rows = 1) {
    return this._a.playBloom(rows);
  }

  playLock() {
    return this._a.playLock();
  }

  playHardDrop() {
    return this._a.playHardDrop();
  }

  playSoftDrop() {
    return this._a.playSoftDrop();
  }

  playHold() {
    return this._a.playHold();
  }

  playButton() {
    return this._a.playButton();
  }

  playMilestone(value) {
    if (value == null) {
      const table = [128, 256, 512, 1024];
      value = table[Math.min(this._milestoneIdx, table.length - 1)];
      this._milestoneIdx += 1;
    }
    return this._a.playMilestone(value);
  }

  playSleep() {
    return this._a.playSleep();
  }

  playWin() {
    return this._a.playVictory();
  }

  // ---- 新引擎完整接口透传 ----
  init() { this._a.init(); return this; }
  pause() { this._a.pause(); return this; }
  resume() { this._a.resume(); return this; }
  toggleMuted() { this._a.toggleMuted(); return this; }
  isMuted() { return this._a.isMuted(); }
  setVolume(v) { this._a.setVolume(v); return this; }
  setVolumes(v) { this._a.setVolumes(v); return this; }
  getVolume() { return this._a.getVolume(); }
  setSfxEnabled(on) { this._a.setSfxEnabled(on); return this; }
  setMusicEnabled(on) { this._a.setMusicEnabled(on); return this; }
  setSoundEnabled(on) { this._a.setSoundEnabled(on); return this; }
  setWindLevel(level, immediate = false) { this._a.setWindLevel(level, immediate); return this; }
  setQuality(q) { this._a.setQuality(q); return this; }
  playVictory() { return this._a.playVictory(); }
  getState() { return this._a.getState(); }
  destroy() { this._a.destroy(); }
}

export default sharedEngine;
