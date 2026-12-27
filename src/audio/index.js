/*!
 * 《年轮之森》 Forest Audio — zero-dependency procedural WebAudio module
 * ---------------------------------------------------------------------------
 * 所有声音均由 WebAudio 实时合成，不依赖任何外部音频文件，可完全离线运行。
 * 设计依据：DESIGN_v3.md §4.6 声音方向。
 *
 * 用法（ES Module / Vite）：
 *   import audio from './audio/index.js';
 *   audio.init();                       // 启动时初始化（可重复调用）
 *   button.addEventListener('click', () => audio.unlock()); // 首次手势解锁
 *   audio.playMerge(64, 0);
 *
 * 兼容全局：<script type="module"> 中也可用 window.YearRingAudio。
 */

const PENTA_SEMITONES = [0, 2, 4, 7, 9]; // C 大调五声音阶：C D E G A
const MAX_NOTE_INDEX = 14; // A6（2048 为 C6 = index 10）
const STORAGE_KEY = 'nianlun.forest.audio.v1';

const DEFAULTS = Object.freeze({
  master: 0.8,
  sfx: 0.9,
  music: 0.6,
  muted: false,
  sfxEnabled: true,
  musicEnabled: true,
});

const QUALITY = {
  high: { maxVoices: 24, maxNodes: 160 },
  low: { maxVoices: 10, maxNodes: 64 },
};

const WIND_PERSISTENT_NODES = 12;

// 不同采样率下复用同一份无缝粉噪缓冲
const noiseCache = new Map();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 数值 → 五声音阶序号：2→0(C4), 4→1(D4), 8→2(E4), 16→3(G4), 32→4(A4), 64→5(C5)... 2048→10(C6) */
function valueToIndex(value) {
  const v = Number(value);
  if (!isFinite(v) || v < 2) return 0;
  return clamp(Math.round(Math.log2(v)) - 1, 0, MAX_NOTE_INDEX);
}

function indexToMidi(index) {
  const i = clamp(Math.round(index), 0, MAX_NOTE_INDEX);
  return 60 + 12 * Math.floor(i / 5) + PENTA_SEMITONES[i % 5];
}

function noteFreq(value) {
  return midiToFreq(indexToMidi(valueToIndex(value)));
}

function nowSec() {
  return (typeof performance !== 'undefined' && performance.now
    ? performance.now()
    : Date.now()) / 1000;
}

function getNoiseBuffer(ctx) {
  const sr = ctx.sampleRate || 44100;
  const cached = noiseCache.get(sr);
  if (cached) return cached;

  const N = Math.floor(sr * 3.5);
  const FADE = Math.floor(sr * 0.25);
  const total = N + FADE;
  const raw = new Float32Array(total);

  // Paul Kellet 粉红噪声滤波器
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < total; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }

  // 归一化 RMS 到约 0.24，保证不同浏览器响度一致
  let sum = 0;
  for (let i = 0; i < N; i++) sum += raw[i] * raw[i];
  const rms = Math.sqrt(sum / N) || 1;
  const scale = 0.24 / rms;

  const buf = ctx.createBuffer(1, N, sr);
  const data = buf.getChannelData(0);
  // 首尾交叉淡化，使 loop 无缝、无周期爆音
  for (let i = 0; i < N; i++) {
    if (i < FADE) {
      const a = i / FADE;
      data[i] = (raw[i] * a + raw[N + i] * (1 - a)) * scale;
    } else {
      data[i] = raw[i] * scale;
    }
  }
  noiseCache.set(sr, buf);
  return buf;
}

export class ForestAudio {
  /**
   * @param {object} [options]
   * @param {BaseAudioContext} [options.context] 注入现成 AudioContext / OfflineAudioContext（测试用）
   * @param {() => BaseAudioContext} [options.contextFactory] 自定义上下文工厂
   * @param {boolean} [options.autoUnlock=true] 自动监听首次 pointerdown/keydown/touchend 解锁
   * @param {boolean} [options.persist=true] 使用 localStorage 记忆音量/静音设置
   * @param {'auto'|'low'|'high'} [options.quality='auto'] 音质档位（低端机降级）
   * @param {Partial<typeof DEFAULTS>} [options.settings] 初始设置覆盖
   */
  constructor(options = {}) {
    this.options = options;
    this.persist = options.persist !== false;
    this.settings = this._loadSettings(options.settings);
    this.qualityPref = options.quality || 'auto';
    this.lowPower = this._detectLowPower();
    this.limits = { ...(this.lowPower ? QUALITY.low : QUALITY.high), lowPower: this.lowPower };

    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.sfxBus = null;
    this.musicBus = null;

    // wind graph
    this.noiseBuffer = null;
    this.windSource = null;
    this.windLowFilter = null;
    this.windHighFilter = null;
    this.windLowGain = null;
    this.windHighGain = null;
    this.windTrem = null;
    this.windDuck = null;
    this.windLevelGain = null;
    this._windLfos = [];
    this._persistentNodes = 0;

    this.windLevel = 1;
    this.activeVoices = [];
    this._lastPlay = {};
    this._mergeBurstAt = -1;
    this._mergeBurstN = 0;
    this._sleepStartedAt = -1e9;
    this._wave = undefined;
    this._unlocked = false;
    this._unlockPromise = null;
    this._didUnlockTick = false;
    this._isOffline = false;
    this._userPaused = false;
    this._hiddenPaused = false;
    this._silenceToken = 0;

    this._boundVis = null;
    this._boundAutoUnlock = null;
    this._autoEvents = ['pointerdown', 'touchend', 'keydown', 'click'];

    if (typeof window !== 'undefined' && window.addEventListener) {
      if (options.autoUnlock !== false && !options.context && !options.contextFactory) {
        this._attachAutoUnlock();
      }
      if (options.context || options.contextFactory) {
        // 注入上下文（如离线渲染）不监听页面可见性
      } else {
        this._boundVis = () => this._onVisibilityChange();
        if (typeof document !== 'undefined' && document.addEventListener) {
          document.addEventListener('visibilitychange', this._boundVis);
        }
      }
    }

    if (options.context || options.contextFactory) {
      this._ensureContext();
    }
  }

  // ==========================================================================
  // 生命周期 / 解锁 / 后台暂停
  // ==========================================================================

  /** 初始化音频图。可重复调用；不会自动解锁（需用户手势）。 */
  init() {
    const ctx = this._ensureContext();
    if (!ctx) return this;
    this._applyBusGains(0.001, true);
    this._applyWind(true);
    if (!this._isOffline && !this._shouldBeSilent() && ctx.state === 'suspended') {
      // 某些浏览器允许在无手势时启动；失败则静默等待 unlock
      try {
        const p = ctx.resume();
        if (p && p.then) p.then(() => this._maybeWake()).catch(() => {});
      } catch (_) {}
    }
    return this;
  }

  /** 在首次用户手势（pointerdown/click/keydown/touchend）中调用以解锁音频。 */
  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return Promise.resolve(false);
    if (this._isOffline) {
      this._unlocked = true;
      return Promise.resolve(true);
    }
    if (this._unlockPromise) return this._unlockPromise;

    this._unlocked = true;
    const resumePromise = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    this._unlockPromise = Promise.resolve(resumePromise)
      .then(() => {
        this._unlockPromise = null;
        this._unlocked = true;
        if (!this._shouldBeSilent()) this._fadeMaster(this._targetMaster(), 0.12);
        if (!this._didUnlockTick) {
          this._didUnlockTick = true;
          this._unlockTick();
        }
        this._detachAutoUnlock();
        return ctx.state === 'running';
      })
      .catch(() => {
        this._unlockPromise = null;
        if (ctx.state !== 'running') this._unlocked = false;
        return false;
      });
    return this._unlockPromise;
  }

  isSupported() {
    if (this.options.context || this.options.contextFactory) return true;
    return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  }

  isUnlocked() {
    return this._unlocked;
  }

  /** 暂停所有声音并挂起上下文（例如打开暂停菜单）。 */
  pause() {
    this._userPaused = true;
    this._goSilent();
    return this;
  }

  /** 从 pause() 恢复；若页面仍在后台则保持静默，回到前台后自动恢复。 */
  resume() {
    this._userPaused = false;
    this._maybeWake();
    return this;
  }

  _onVisibilityChange() {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      this._hiddenPaused = true;
      this._goSilent();
    } else {
      this._hiddenPaused = false;
      this._maybeWake();
    }
  }

  _shouldBeSilent() {
    return this.settings.muted || this._userPaused || this._hiddenPaused;
  }

  _targetMaster() {
    return this.settings.muted ? 0 : this.settings.master;
  }

  _goSilent() {
    if (!this.ctx || this._isOffline) return;
    this._fadeMaster(0, 0.07);
    const token = ++this._silenceToken;
    setTimeout(() => {
      if (token !== this._silenceToken) return;
      if (!this._shouldBeSilent()) return;
      const ctx = this.ctx;
      if (ctx && ctx.state === 'running') {
        this._stealAll();
        try {
          const p = ctx.suspend();
          if (p && p.catch) p.catch(() => {});
        } catch (_) {}
      }
    }, 110);
  }

  _maybeWake() {
    if (!this.ctx || this._isOffline || !this._unlocked) return;
    if (this._shouldBeSilent()) return;
    const ctx = this.ctx;
    if (ctx.state === 'running') {
      this._fadeMaster(this._targetMaster(), 0.12);
      return;
    }
    this._silenceToken++;
    // 上下文挂起期间把主音量归零，恢复后从 0 淡入，避免爆音
    try {
      const p = this.masterGain.gain;
      p.cancelScheduledValues(ctx.currentTime);
      p.setValueAtTime(0, ctx.currentTime);
    } catch (_) {}
    try {
      const res = ctx.resume();
      if (res && res.then) {
        res
          .then(() => {
            if (this._shouldBeSilent()) return;
            this._pruneVoices();
            this._fadeMaster(this._targetMaster(), 0.14);
          })
          .catch(() => {});
      }
    } catch (_) {}
  }

  _unlockTick() {
    // iOS/Safari 需要在手势内真正启动一个源节点，音频管线才会完全解锁
    if (!this.ctx || !this.noiseBuffer) return;
    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      src.connect(g);
      g.connect(ctx.destination);
      const t = ctx.currentTime;
      src.start(t, 0, 0.03);
      src.stop(t + 0.035);
      src.onended = () => {
        try {
          src.disconnect();
          g.disconnect();
        } catch (_) {}
      };
    } catch (_) {}
  }

  _attachAutoUnlock() {
    if (this._boundAutoUnlock) return;
    this._boundAutoUnlock = () => {
      this.unlock();
    };
    for (const ev of this._autoEvents) {
      window.addEventListener(ev, this._boundAutoUnlock, { passive: true, capture: true });
    }
  }

  _detachAutoUnlock() {
    if (!this._boundAutoUnlock) return;
    for (const ev of this._autoEvents) {
      try {
        window.removeEventListener(ev, this._boundAutoUnlock, { capture: true });
      } catch (_) {}
    }
    this._boundAutoUnlock = null;
  }

  /** 释放全部资源（测试/热更新用）。 */
  destroy() {
    this._detachAutoUnlock();
    if (this._boundVis && typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('visibilitychange', this._boundVis);
    }
    this._boundVis = null;
    for (const v of this.activeVoices) this._disposeVoice(v);
    this.activeVoices = [];
    try {
      if (this.ctx && !this._isOffline && this.ctx.state !== 'closed' && this.ctx.close) {
        const p = this.ctx.close();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
    this.ctx = null;
  }

  // ==========================================================================
  // 音频图
  // ==========================================================================

  _ensureContext() {
    if (this.ctx) return this.ctx;
    let ctx = null;
    try {
      if (this.options.context) {
        ctx = this.options.context;
      } else if (this.options.contextFactory) {
        ctx = this.options.contextFactory();
      } else {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AC) return null;
        try {
          ctx = new AC({ latencyHint: 'interactive' });
        } catch (_) {
          ctx = new AC();
        }
      }
    } catch (_) {
      return null;
    }
    if (!ctx) return null;
    this.ctx = ctx;
    this._isOffline = typeof ctx.startRendering === 'function';
    this._buildGraph();
    return ctx;
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.noiseBuffer = getNoiseBuffer(ctx);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this._isOffline ? this._targetMaster() : 0;

    this.compressor = null;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 24;
        comp.ratio.value = 5;
        comp.attack.value = 0.004;
        comp.release.value = 0.22;
        this.masterGain.connect(comp);
        comp.connect(ctx.destination);
        this.compressor = comp;
      } catch (_) {
        this.compressor = null;
      }
    }
    if (!this.compressor) this.masterGain.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.gain.value = this.settings.sfx * (this.settings.sfxEnabled ? 1 : 0);
    this.musicBus.gain.value = this.settings.music * (this.settings.musicEnabled ? 1 : 0);
    this.sfxBus.connect(this.masterGain);
    this.musicBus.connect(this.masterGain);

    this._buildWind();
    if (this._isOffline) this._unlocked = true;
  }

  _buildWind() {
    const ctx = this.ctx;
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = this.noiseBuffer;
    this.windSource.loop = true;

    this.windLowFilter = ctx.createBiquadFilter();
    this.windLowFilter.type = 'lowpass';
    this.windLowFilter.frequency.value = 220;
    this.windLowFilter.Q.value = 0.6;

    this.windHighFilter = ctx.createBiquadFilter();
    this.windHighFilter.type = 'bandpass';
    this.windHighFilter.frequency.value = 2000;
    this.windHighFilter.Q.value = 0.55;

    this.windLowGain = ctx.createGain();
    this.windLowGain.gain.value = 0.05;
    this.windHighGain = ctx.createGain();
    this.windHighGain.gain.value = 0.008;

    this.windTrem = ctx.createGain();
    this.windTrem.gain.value = 0.72;

    this.windDuck = ctx.createGain();
    this.windDuck.gain.value = 1;

    this.windLevelGain = ctx.createGain();
    this.windLevelGain.gain.value = this.windLevel > 0 ? 1 : 0;

    this.windSource.start(ctx.currentTime);
    this.windSource.connect(this.windLowFilter);
    this.windLowFilter.connect(this.windLowGain);
    this.windLowGain.connect(this.windTrem);

    this.windSource.connect(this.windHighFilter);
    this.windHighFilter.connect(this.windHighGain);
    this.windHighGain.connect(this.windTrem);

    this.windTrem.connect(this.windDuck);
    this.windDuck.connect(this.windLevelGain);
    this.windLevelGain.connect(this.musicBus);

    // 缓慢阵风 LFO：调制整体音量与高频叶响的滤波中心
    try {
      const lfo1 = ctx.createOscillator();
      lfo1.type = 'sine';
      lfo1.frequency.value = 0.09;
      const d1 = ctx.createGain();
      d1.gain.value = 0.26;
      lfo1.connect(d1);
      d1.connect(this.windTrem.gain);

      const lfo2 = ctx.createOscillator();
      lfo2.type = 'sine';
      lfo2.frequency.value = 0.047;
      const d2 = ctx.createGain();
      d2.gain.value = 420;
      lfo2.connect(d2);
      d2.connect(this.windHighFilter.frequency);

      const t = ctx.currentTime;
      lfo1.start(t);
      lfo2.start(t);
      this._windLfos = [lfo1, lfo2, d1, d2];
    } catch (_) {
      this._windLfos = [];
    }

    this._persistentNodes = WIND_PERSISTENT_NODES;
    this._applyWind(true);
  }

  _applyWind(immediate) {
    if (!this.ctx || !this.windLevelGain) return;
    const t = this.ctx.currentTime;
    const snap = immediate || this._isOffline;
    const set = (param, value, rampDur) => {
      if (snap) {
        try {
          param.cancelScheduledValues(t);
          param.setValueAtTime(value, t);
        } catch (_) {}
      } else {
        this._rampLinear(param, value, t, rampDur == null ? 0.7 : rampDur);
      }
    };
    const level = this.windLevel;
    if (level <= 0) {
      set(this.windLevelGain.gain, 0, 0.8);
      return;
    }
    // 风级 1..8+：k=0 为 1 级，k=1 为 8 级，超过 8 级继续增强到 1.4
    const k = clamp((level - 1) / 7, 0, 1.4);
    const low = 0.11 + 0.3 * Math.pow(k, 1.1);
    const high = 0.02 + 0.14 * Math.pow(k, 1.9);
    const lowF = 190 + 230 * k;
    const highF = 1650 + 1500 * k;

    set(this.windLowGain.gain, low, 0.7);
    set(this.windHighGain.gain, high, 0.7);
    set(this.windLowFilter.frequency, lowF, 0.7);
    set(this.windHighFilter.frequency, highF, 0.7);
    set(this.windDuck.gain, 1, 0.6);
    set(this.windLevelGain.gain, 1, 0.8);
  }

  _applyBusGains(t, immediate) {
    if (!this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const dur = immediate || this._isOffline ? 0.001 : 0.06;
    const sfx = this.settings.sfx * (this.settings.sfxEnabled ? 1 : 0);
    const music = this.settings.music * (this.settings.musicEnabled ? 1 : 0);
    // Chrome 会跳过“无输入节点”的 AudioParam 自动化：sfx 总线空闲时直接写固有值，
    // 有声音播放中才做短渐变，避免切换音量时爆音。
    const sfxBusy = this.activeVoices.some((v) => !v.stealing && v.out === this.sfxBus);
    if (sfxBusy && !this._isOffline) {
      this._rampLinear(this.sfxBus.gain, sfx, now, dur);
    } else {
      try {
        this.sfxBus.gain.cancelScheduledValues(now);
        this.sfxBus.gain.value = sfx;
      } catch (_) {}
    }
    this._rampLinear(this.musicBus.gain, music, now, dur);
  }

  _fadeMaster(target, dur = 0.1) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (this._isOffline) {
      this.masterGain.gain.value = Math.max(0, target);
      return;
    }
    this._rampLinear(this.masterGain.gain, Math.max(0, target), now, Math.max(0.01, dur));
  }

  _rampLinear(param, value, t, dur) {
    try {
      const cur = param.value;
      param.cancelScheduledValues(t);
      param.setValueAtTime(cur, t);
      param.linearRampToValueAtTime(value, t + dur);
    } catch (_) {}
  }

  _setParam(param, value, t, tc) {
    try {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(value, t, Math.max(0.001, tc));
    } catch (_) {}
  }

  // ==========================================================================
  // 设置 / 音量 / 风级
  // ==========================================================================

  _loadSettings(overrides) {
    const s = { ...DEFAULTS };
    if (this.persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const o = JSON.parse(raw);
            if (typeof o.master === 'number') s.master = clamp(o.master, 0, 1);
            if (typeof o.sfx === 'number') s.sfx = clamp(o.sfx, 0, 1);
            if (typeof o.music === 'number') s.music = clamp(o.music, 0, 1);
            if (typeof o.muted === 'boolean') s.muted = o.muted;
            if (typeof o.sfxEnabled === 'boolean') s.sfxEnabled = o.sfxEnabled;
            if (typeof o.musicEnabled === 'boolean') s.musicEnabled = o.musicEnabled;
          }
        }
      } catch (_) {}
    }
    if (overrides && typeof overrides === 'object') {
      if (typeof overrides.master === 'number') s.master = clamp(overrides.master, 0, 1);
      if (typeof overrides.sfx === 'number') s.sfx = clamp(overrides.sfx, 0, 1);
      if (typeof overrides.music === 'number') s.music = clamp(overrides.music, 0, 1);
      if (typeof overrides.muted === 'boolean') s.muted = overrides.muted;
      if (typeof overrides.sfxEnabled === 'boolean') s.sfxEnabled = overrides.sfxEnabled;
      if (typeof overrides.musicEnabled === 'boolean') s.musicEnabled = overrides.musicEnabled;
    }
    return s;
  }

  _saveSettings() {
    if (!this.persist) return;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      }
    } catch (_) {}
  }

  setMuted(muted) {
    const next = !!muted;
    if (this.settings.muted === next) return this;
    this.settings.muted = next;
    this._saveSettings();
    if (next) {
      this._goSilent();
    } else {
      this._maybeWake();
      if (this.ctx && !this._shouldBeSilent() && (this._isOffline || this.ctx.state === 'running')) {
        this._fadeMaster(this._targetMaster(), 0.1);
      }
    }
    return this;
  }

  toggleMuted() {
    return this.setMuted(!this.settings.muted);
  }

  isMuted() {
    return this.settings.muted;
  }

  /** setVolume(0..1) 设置总音量；也可传 {master, sfx, music}。 */
  setVolume(masterOrObj) {
    if (masterOrObj && typeof masterOrObj === 'object') {
      return this.setVolumes(masterOrObj);
    }
    this.settings.master = clamp(Number(masterOrObj), 0, 1);
    if (!isFinite(this.settings.master)) this.settings.master = DEFAULTS.master;
    this._saveSettings();
    if (this.ctx && !this._shouldBeSilent() && (this._isOffline || this.ctx.state === 'running')) {
      this._fadeMaster(this._targetMaster(), 0.06);
    }
    return this;
  }

  /** setVolumes({ master, sfx, music })，缺省项保持不变。 */
  setVolumes(vols = {}) {
    if (typeof vols.master === 'number') this.settings.master = clamp(vols.master, 0, 1);
    if (typeof vols.sfx === 'number') this.settings.sfx = clamp(vols.sfx, 0, 1);
    if (typeof vols.music === 'number') this.settings.music = clamp(vols.music, 0, 1);
    this._saveSettings();
    if (this.ctx) {
      this._applyBusGains(0.001, false);
      if (!this._shouldBeSilent() && (this._isOffline || this.ctx.state === 'running')) {
        this._fadeMaster(this._targetMaster(), 0.06);
      }
    }
    return this;
  }

  getVolume() {
    return { master: this.settings.master, sfx: this.settings.sfx, music: this.settings.music };
  }

  /** 音效开关（合并/锁定/开花/胜利铃声等）。 */
  setSfxEnabled(enabled) {
    this.settings.sfxEnabled = !!enabled;
    this._saveSettings();
    if (this.ctx) this._applyBusGains(0.001, false);
    return this;
  }

  /** 音乐/氛围开关（风底噪 + 千年轮弦乐垫）。 */
  setMusicEnabled(enabled) {
    this.settings.musicEnabled = !!enabled;
    this._saveSettings();
    if (this.ctx) this._applyBusGains(0.001, false);
    return this;
  }

  setSoundEnabled(enabled) {
    this.setSfxEnabled(enabled);
    this.setMusicEnabled(enabled);
    return this;
  }

  /** 设置风级（1..8+，0 为静风）。风底噪随等级平滑增强。 */
  setWindLevel(level, immediate = false) {
    const v = Number(level);
    this.windLevel = isFinite(v) ? clamp(v, 0, 12) : 0;
    this._applyWind(immediate);
    return this;
  }

  /** 'auto' | 'low' | 'high'；low 档限制同时发声数与节点数。 */
  setQuality(quality = 'auto') {
    this.qualityPref = quality;
    this.lowPower = quality === 'low' ? true : quality === 'high' ? false : this._detectLowPower();
    this.limits = { ...(this.lowPower ? QUALITY.low : QUALITY.high), lowPower: this.lowPower };
    return this;
  }

  _detectLowPower() {
    const q = this.options.quality;
    if (q === 'low') return true;
    if (q === 'high') return false;
    try {
      if (typeof navigator !== 'undefined') {
        if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) {
          return true;
        }
        if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  getState() {
    let live = 0;
    let nodes = 0;
    for (const v of this.activeVoices) {
      if (!v.stealing) {
        live++;
        nodes += v.nodes.length;
      }
    }
    return {
      supported: this.isSupported(),
      unlocked: this._unlocked,
      contextState: this.ctx ? this.ctx.state : 'none',
      muted: this.settings.muted,
      master: this.settings.master,
      sfx: this.settings.sfx,
      music: this.settings.music,
      sfxEnabled: this.settings.sfxEnabled,
      musicEnabled: this.settings.musicEnabled,
      windLevel: this.windLevel,
      quality: this.lowPower ? 'low' : 'high',
      lowPower: this.lowPower,
      activeVoices: live,
      activeNodes: nodes + this._persistentNodes,
      maxVoices: this.limits.maxVoices,
      maxNodes: this.limits.maxNodes,
      paused: this._userPaused,
      hiddenPaused: this._hiddenPaused,
    };
  }

  // ==========================================================================
  // 声音事件
  // ==========================================================================

  _canPlay() {
    if (!this.ctx) this._ensureContext();
    const ctx = this.ctx;
    if (!ctx) return false;
    if (this._isOffline) return !this._shouldBeSilent();
    if (!this._unlocked) return false;
    if (this._shouldBeSilent()) return false;
    return ctx.state === 'running';
  }

  _throttle(key, gapSec) {
    const t = nowSec();
    const last = this._lastPlay[key];
    if (last !== undefined && t - last < gapSec) return false;
    this._lastPlay[key] = t;
    return true;
  }

  /**
   * 合并音：木琴/卡林巴单音，音高按 log2(value) 映射到五声音阶。
   * @param {number} value 合并后的数值（2..2048+）
   * @param {number} [chainIndex=0] 连锁波次，0 为首波；>=1 时叠加高八度轻音与上行琶音
   */
  playMerge(value = 2, chainIndex = 0, delaySec = 0) {
    if (!this._canPlay()) return false;
    const ctx = this.ctx;
    const extra = clamp(Number(delaySec) || 0, 0, 0.6);
    // 同一帧/极短时间内的多次合并错开 12ms，避免相位叠加造成爆音
    const nowP = nowSec();
    let stagger = 0;
    if (extra > 0) {
      this._mergeBurstAt = nowP;
      this._mergeBurstN = 0;
    } else {
      if (nowP - this._mergeBurstAt < 0.035) this._mergeBurstN += 1;
      else this._mergeBurstN = 0;
      this._mergeBurstAt = nowP;
      stagger = Math.min(this._mergeBurstN, 4) * 0.012;
    }
    const t = ctx.currentTime + 0.005 + stagger + extra;
    const idx = valueToIndex(value);
    const chain = clamp(Math.floor(Number(chainIndex) || 0), 0, 6);
    const decay = clamp(0.44 - idx * 0.018, 0.22, 0.44);
    const gain = clamp(0.95 - idx * 0.02, 0.62, 0.95);

    const notes = [{ t, freq: midiToFreq(indexToMidi(idx)), gain, decay }];
    if (chain >= 1) {
      // 第 k 波叠一个高八度轻音
      notes.push({
        t: t + 0.028,
        freq: midiToFreq(indexToMidi(idx + 5)),
        gain: 0.3,
        decay: Math.min(0.3, decay),
      });
      // 同五声音阶上行琶音，波次越高音越多（最多 3 个经过音）
      const steps = Math.min(chain, 3);
      for (let j = 1; j <= steps; j++) {
        notes.push({
          t: t + 0.04 * j + 0.006,
          freq: midiToFreq(indexToMidi(idx + j)),
          gain: 0.46 - j * 0.07,
          decay: 0.22,
        });
      }
    }
    return !!this._pluckNotes(notes, this.sfxBus);
  }

  /**
   * 开花：水滴 + 三音风铃 + 叶簇沙沙；多行开花叠低音木鱼。
   * @param {number} [lines=1] 同时开花的行数
   */
  playBloom(lines = 1) {
    if (!this._canPlay()) return false;
    if (!this._throttle('bloom', 0.012)) return false;
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const lineCount = clamp(Math.floor(Number(lines) || 1), 1, 6);
    const t = ctx.currentTime + 0.005;

    const v = this._reserveVoice(this.sfxBus, low ? 7 : 14, t + 1.15);
    if (!v) return false;

    // 水滴（音高先上扬后回落）
    this._glide(v, {
      t,
      f0: 1250,
      f1: 560,
      type: 'sine',
      gain: 0.55,
      attack: 0.003,
      decay: 0.13,
      sweepTime: 0.09,
    });
    if (!low) {
      this._glide(v, {
        t: t + 0.085,
        f0: 1650,
        f1: 820,
        type: 'sine',
        gain: 0.3,
        attack: 0.002,
        decay: 0.1,
        sweepTime: 0.07,
      });
    }

    // 叶簇沙沙
    this._noise(v, {
      t: t + 0.02,
      dur: low ? 0.3 : 0.34,
      gain: low ? 0.13 : 0.16,
      type: 'bandpass',
      f0: 3600,
      f1: 5200,
      q: 0.7,
      attack: 0.12,
    });
    if (!low) {
      this._noise(v, {
        t: t + 0.14,
        dur: 0.24,
        gain: 0.095,
        type: 'bandpass',
        f0: 6200,
        f1: 7000,
        q: 0.9,
        attack: 0.09,
      });
    }

    // 多行开花：低音木鱼
    if (lineCount > 1) {
      this._glide(v, {
        t: t + 0.012,
        f0: 230,
        f1: 150,
        type: 'sine',
        gain: 0.42,
        attack: 0.002,
        decay: 0.12,
        sweepTime: 0.08,
      });
      if (!low && lineCount >= 3) {
        this._glide(v, {
          t: t + 0.12,
          f0: 210,
          f1: 140,
          type: 'sine',
          gain: 0.3,
          attack: 0.002,
          decay: 0.11,
          sweepTime: 0.07,
        });
      }
    }

    // 三音风铃（E6 / G6 / A6，五声音阶内）
    this._bellNotes(
      [
        { t: t + 0.02, freq: midiToFreq(88), gain: 0.24, decay: 0.85 },
        { t: t + 0.095, freq: midiToFreq(91), gain: 0.2, decay: 0.8 },
        { t: t + 0.17, freq: midiToFreq(93), gain: 0.18, decay: 0.75 },
      ],
      this.sfxBus
    );
    return true;
  }

  /** 锁定：短木响 + 轻微风声（120ms 内不阻塞输入）。 */
  playLock() {
    if (!this._canPlay()) return false;
    if (!this._throttle('lock', 0.02)) return false;
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const t = ctx.currentTime + 0.004;
    const v = this._reserveVoice(this.sfxBus, 7, t + 0.18);
    if (!v) return false;

    this._glide(v, {
      t,
      f0: 190,
      f1: 118,
      type: 'sine',
      gain: 0.55,
      attack: 0.002,
      decay: 0.085,
      sweepTime: 0.055,
    });
    this._glide(v, {
      t,
      f0: 385,
      f1: 260,
      type: 'triangle',
      gain: 0.18,
      attack: 0.002,
      decay: 0.045,
      sweepTime: 0.04,
    });
    this._noise(v, {
      t,
      dur: 0.045,
      gain: 0.16,
      type: 'bandpass',
      f0: 950,
      f1: 700,
      q: 1.2,
      attack: 0.003,
    });
    if (!low) {
      this._noise(v, {
        t: t + 0.02,
        dur: 0.09,
        gain: 0.07,
        type: 'bandpass',
        f0: 1600,
        f1: 900,
        q: 0.8,
        attack: 0.025,
      });
    }
    return true;
  }

  /** 硬降：风声掠过 + 短木响落地。 */
  playHardDrop() {
    if (!this._canPlay()) return false;
    if (!this._throttle('hardDrop', 0.025)) return false;
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const t = ctx.currentTime + 0.024;
    const v = this._reserveVoice(this.sfxBus, low ? 7 : 10, t + 0.34);
    if (!v) return false;

    this._noise(v, {
      t: t - 0.02,
      dur: 0.22,
      gain: 0.48,
      type: 'bandpass',
      f0: 420,
      f1: 1700,
      q: 1.0,
      attack: 0.035,
      sweepTime: 0.1,
    });
    if (!low) {
      this._noise(v, {
        t: t - 0.01,
        dur: 0.18,
        gain: 0.22,
        type: 'lowpass',
        f0: 1100,
        f1: 350,
        q: 0.7,
        attack: 0.02,
      });
    }
    this._glide(v, {
      t,
      f0: 108,
      f1: 56,
      type: 'sine',
      gain: 0.9,
      attack: 0.002,
      decay: 0.13,
      sweepTime: 0.09,
    });
    this._glide(v, {
      t,
      f0: 245,
      f1: 165,
      type: 'triangle',
      gain: 0.35,
      attack: 0.002,
      decay: 0.06,
      sweepTime: 0.045,
    });
    return true;
  }

  /** 软降：极轻的叶摩擦（内部节流 40ms）。 */
  playSoftDrop() {
    if (!this._canPlay()) return false;
    if (!this._throttle('softDrop', 0.04)) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.003;
    const v = this._reserveVoice(this.sfxBus, 3, t + 0.08);
    if (!v) return false;
    this._noise(v, {
      t,
      dur: 0.05,
      gain: 0.6,
      type: 'bandpass',
      f0: 2800,
      f1: 2200,
      q: 0.8,
      attack: 0.004,
    });
    return true;
  }

  /** Hold 暂存：轻叶摩擦 + 两音上行木琴。 */
  playHold() {
    if (!this._canPlay()) return false;
    if (!this._throttle('hold', 0.04)) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.005;
    const notes = [
      { t, freq: midiToFreq(69), gain: 0.42, decay: 0.2 }, // A4
      { t: t + 0.055, freq: midiToFreq(72), gain: 0.36, decay: 0.22 }, // C5
    ];
    const v = this._pluckNotes(notes, this.sfxBus, 3);
    if (!v) return false;
    this._noise(v, {
      t,
      dur: 0.09,
      gain: 0.08,
      type: 'bandpass',
      f0: 2600,
      f1: 2000,
      q: 0.7,
      attack: 0.02,
    });
    return true;
  }

  /** 按钮/木牌轻点：短而轻的木头反馈。 */
  playButton() {
    if (!this._canPlay()) return false;
    if (!this._throttle('button', 0.03)) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.004;
    const v = this._reserveVoice(this.sfxBus, 5, t + 0.12);
    if (!v) return false;
    this._glide(v, {
      t,
      f0: 470,
      f1: 330,
      type: 'triangle',
      gain: 0.3,
      attack: 0.002,
      decay: 0.05,
      sweepTime: 0.035,
    });
    this._noise(v, {
      t,
      dur: 0.03,
      gain: 0.09,
      type: 'bandpass',
      f0: 1300,
      f1: 900,
      q: 1.0,
      attack: 0.003,
    });
    return true;
  }

  /** 兼容别名：千年轮/胜利。 */
  playWin() {
    return this.playVictory();
  }

  /** 兼容别名：风级（同 setWindLevel）。 */
  setLevel(level, immediate = false) {
    return this.setWindLevel(level, immediate);
  }

  /** 兼容别名：暂停开关。 */
  setPaused(paused) {
    return paused ? this.pause() : this.resume();
  }

  /** 树眠：风声渐弱（下行风声）+ 低铃。 */
  playSleep() {
    if (!this._canPlay()) return false;
    if (!this._throttle('sleep', 0.3)) return false;
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const t = ctx.currentTime + 0.005;

    // 风底噪压低，像风慢慢停息
    if (this.windDuck) this._rampLinear(this.windDuck.gain, 0.28, t, 0.9);
    this._sleepStartedAt = nowSec();

    const v = this._reserveVoice(this.sfxBus, low ? 3 : 6, t + 2.4);
    if (v) {
      v.tag = 'sleep';
      this._noise(v, {
        t,
        dur: 1.1,
        gain: 0.14,
        type: 'bandpass',
        f0: 1200,
        f1: 260,
        q: 0.6,
        attack: 0.12,
        sweepTime: 1.0,
      });
      if (!low) {
        this._noise(v, {
          t: t + 0.05,
          dur: 0.9,
          gain: 0.09,
          type: 'lowpass',
          f0: 500,
          f1: 180,
          q: 0.6,
          attack: 0.15,
        });
      }
    }

    const notes = [
      { t: t + 0.22, freq: midiToFreq(45), gain: 0.32, decay: 2.0 }, // A2
      { t: t + 0.3, freq: midiToFreq(52), gain: 0.14, decay: 1.7 }, // E3
    ];
    const vb = this._bellNotes(low ? notes.slice(0, 1) : notes, this.sfxBus);
    if (vb) vb.tag = 'sleep';
    return true;
  }

  /** 千年轮 / 胜利：上行弦乐垫 + 铃 + 鸟鸣（原创合成，约 3.2s）。 */
  playVictory() {
    if (!this._canPlay()) return false;
    if (!this._throttle('victory', 0.8)) return false;
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const t = ctx.currentTime + 0.01;
    const wave = this._stringWave();

    const chords = [
      { t: 0.0, notes: [48, 55, 64], dur: 0.8 }, // C3 G3 E4
      { t: 0.55, notes: [53, 60, 69], dur: 0.8 }, // F3 C4 A4
      { t: 1.08, notes: [55, 62, 67, 69], dur: 0.8 }, // G3 D4 G4 A4
      { t: 1.66, notes: [60, 67, 72, 76, 79], dur: 1.5 }, // C4 G4 C5 E5 G5
    ];
    const useChords = low ? chords.map((c) => ({ ...c, notes: c.notes.slice(0, 2) })) : chords;
    let padNodes = 0;
    for (const c of useChords) padNodes += c.notes.length + 2;

    const vp = this._reserveVoice(this.musicBus, padNodes, t + 3.35);
    if (vp) {
      for (const c of useChords) {
        const ct = t + c.t;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 0.5;
        const finalChord = c.t > 1.2;
        filter.frequency.setValueAtTime(finalChord ? 1700 : 1200, ct);
        filter.frequency.linearRampToValueAtTime(finalChord ? 2700 : 1750, ct + c.dur);

        const cg = ctx.createGain();
        cg.gain.value = 0.0001;
        const peak = (low ? 0.14 : 0.15) / Math.sqrt(c.notes.length);
        cg.gain.setValueAtTime(0.0001, ct);
        cg.gain.linearRampToValueAtTime(peak, ct + 0.22);
        cg.gain.setValueAtTime(peak, ct + Math.max(0.24, c.dur - 0.12));
        cg.gain.exponentialRampToValueAtTime(0.0001, ct + c.dur + 0.55);
        filter.connect(cg);
        cg.connect(this.musicBus);
        vp.nodes.push(filter, cg);
        vp.gains.push(cg);

        c.notes.forEach((m, i) => {
          const o = ctx.createOscillator();
          if (wave) {
            try {
              o.setPeriodicWave(wave);
            } catch (_) {
              o.type = 'triangle';
            }
          } else {
            o.type = 'triangle';
          }
          o.frequency.setValueAtTime(midiToFreq(m), ct);
          try {
            o.detune.setValueAtTime((i - (c.notes.length - 1) / 2) * 4, ct);
          } catch (_) {}
          o.connect(filter);
          o.start(ct);
          o.stop(ct + c.dur + 0.65);
          vp.nodes.push(o);
          vp.sources.push(o);
        });
      }
    }

    // 铃（C6 E6 G6 A6 C7）
    const bellNotes = [
      { t: t + 0.12, freq: midiToFreq(84), gain: 0.11, decay: 0.95 },
      { t: t + 0.64, freq: midiToFreq(88), gain: 0.1, decay: 0.95 },
      { t: t + 1.16, freq: midiToFreq(91), gain: 0.095, decay: 0.9 },
      { t: t + 1.72, freq: midiToFreq(93), gain: 0.095, decay: 1.1 },
      { t: t + 2.05, freq: midiToFreq(96), gain: 0.08, decay: 1.2 },
    ];
    const useBells = low ? [bellNotes[0], bellNotes[2], bellNotes[4]] : bellNotes;
    this._bellNotes(useBells, this.sfxBus);

    // 鸟鸣：每只 2 声短促上挑，五声音阶高音区
    const birdTimes = low ? [0.4, 1.5] : [0.38, 0.92, 1.45, 1.98];
    const vb = this._reserveVoice(this.sfxBus, birdTimes.length * 4, t + 2.9);
    if (vb) {
      for (const bt of birdTimes) {
        for (let k = 0; k < 2; k++) {
          const ct = t + bt + k * 0.085;
          this._glide(vb, {
            t: ct,
            f0: 2300 + k * 140,
            fMid: 3250 + k * 120,
            f1: 2550 + k * 100,
            type: 'sine',
            gain: 0.06,
            attack: 0.012,
            decay: 0.07,
            sweepTime: 0.06,
          });
        }
      }
    }
    return true;
  }

  /** 里程碑（32/128/512/2048 等）：上行五声琶音 + 轻微闪光。 */
  playMilestone(value = 128) {
    if (!this._canPlay()) return false;
    if (!this._throttle('milestone', 0.12)) return false;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.005;
    const idx = valueToIndex(value);
    const base = Math.min(idx, MAX_NOTE_INDEX - 3);
    const notes = [];
    for (let j = 0; j < 4; j++) {
      notes.push({
        t: t + j * 0.065,
        freq: midiToFreq(indexToMidi(base + j)),
        gain: j === 0 ? 0.55 : 0.42,
        decay: 0.42 - j * 0.03,
      });
    }
    const v = this._pluckNotes(notes, this.sfxBus, 3);
    if (v) {
      this._noise(v, {
        t: t + 0.02,
        dur: 0.5,
        gain: 0.08,
        type: 'highpass',
        f0: 4200,
        q: 0.5,
        attack: 0.08,
      });
    }
    return !!v;
  }

  // ==========================================================================
  // 内部：音色合成
  // ==========================================================================

  /** 新一局开始/恢复时，淡出树眠低铃尾巴并把风底噪恢复到当前风级。 */
  _stopSleepTail() {
    if (!this.ctx) return;
    let had = false;
    for (const v of this.activeVoices) {
      if (v.tag === 'sleep' && !v.stealing) {
        this._stealVoice(v);
        had = true;
      }
    }
    if (had || this.windDuck) {
      const t = this.ctx.currentTime;
      if (this.windDuck) this._rampLinear(this.windDuck.gain, 1, t, 0.6);
    }
  }

  _stringWave() {
    if (this._wave !== undefined) return this._wave;
    try {
      const ctx = this.ctx;
      const n = 10;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let i = 1; i < n; i++) {
        imag[i] = (1 / Math.pow(i, 1.35)) * (i % 2 ? 1 : 0.65);
      }
      this._wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    } catch (_) {
      this._wave = null;
    }
    return this._wave;
  }

  /** 卡林巴/木琴拨音组：一次调用共用 1 个 voice。notes: [{t, freq, gain, decay}] */
  _pluckNotes(notes, bus = this.sfxBus, extraNodes = 0) {
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const per = low ? 4 : 6;
    let end = 0;
    for (const n of notes) end = Math.max(end, n.t + (n.decay || 0.3) + 0.12);
    const v = this._reserveVoice(bus, notes.length * per + extraNodes, end);
    if (!v) return null;

    for (const n of notes) {
      const t = n.t;
      const freq = n.freq;
      const gain = n.gain || 0.3;
      const decay = n.decay || 0.32;

      const out = ctx.createGain();
      out.gain.value = 0.0001;
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(gain, t + 0.004);
      out.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + decay);
      out.connect(bus);
      v.nodes.push(out);
      v.gains.push(out);

      // 基音
      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, t);
      o1.connect(out);
      o1.start(t);
      o1.stop(t + decay + 0.06);
      v.nodes.push(o1);
      v.sources.push(o1);

      // 二次泛音：卡林巴琴片的金属亮度
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2.004, t);
      const g2 = ctx.createGain();
      g2.gain.value = low ? 0.07 : 0.16;
      o2.connect(g2);
      g2.connect(out);
      o2.start(t);
      o2.stop(t + decay + 0.06);
      v.nodes.push(o2, g2);
      v.sources.push(o2);
      v.gains.push(g2);

      // 四次泛音：木琴的敲击木质（低端机省略）
      if (!low) {
        const o3 = ctx.createOscillator();
        o3.type = 'sine';
        o3.frequency.setValueAtTime(freq * 3.98, t);
        const g3 = ctx.createGain();
        g3.gain.value = 0.0001;
        g3.gain.setValueAtTime(0.0001, t);
        g3.gain.exponentialRampToValueAtTime(0.06, t + 0.003);
        g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        o3.connect(g3);
        g3.connect(out);
        o3.start(t);
        o3.stop(t + 0.12);
        v.nodes.push(o3, g3);
        v.sources.push(o3);
        v.gains.push(g3);
      }
    }
    return v;
  }

  /** 风铃/低铃组：非谐泛音（2.756x、5.404x）。notes: [{t, freq, gain, decay}] */
  _bellNotes(notes, bus = this.sfxBus, extraNodes = 0) {
    const ctx = this.ctx;
    const low = this.limits.lowPower;
    const per = low ? 4 : 6;
    let end = 0;
    for (const n of notes) end = Math.max(end, n.t + (n.decay || 0.9) + 0.1);
    const v = this._reserveVoice(bus, notes.length * per + extraNodes, end);
    if (!v) return null;

    for (const n of notes) {
      const t = n.t;
      const f = n.freq;
      const gain = n.gain || 0.12;
      const decay = n.decay || 0.9;

      const out = ctx.createGain();
      out.gain.value = 0.0001;
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(gain, t + 0.003);
      out.gain.exponentialRampToValueAtTime(0.0001, t + 0.003 + decay);
      out.connect(bus);
      v.nodes.push(out);
      v.gains.push(out);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(f, t);
      o1.connect(out);
      o1.start(t);
      o1.stop(t + decay + 0.06);
      v.nodes.push(o1);
      v.sources.push(o1);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(f * 2.756, t);
      const g2 = ctx.createGain();
      g2.gain.value = 0.0001;
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(low ? 0.12 : 0.18, t + 0.002);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.002 + decay * 0.45);
      o2.connect(g2);
      g2.connect(out);
      o2.start(t);
      o2.stop(t + decay * 0.45 + 0.08);
      v.nodes.push(o2, g2);
      v.sources.push(o2);
      v.gains.push(g2);

      if (!low) {
        const o3 = ctx.createOscillator();
        o3.type = 'sine';
        o3.frequency.setValueAtTime(f * 5.404, t);
        const g3 = ctx.createGain();
        g3.gain.value = 0.0001;
        g3.gain.setValueAtTime(0.0001, t);
        g3.gain.exponentialRampToValueAtTime(0.07, t + 0.002);
        g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.002 + decay * 0.25);
        o3.connect(g3);
        g3.connect(out);
        o3.start(t);
        o3.stop(t + decay * 0.25 + 0.08);
        v.nodes.push(o3, g3);
        v.sources.push(o3);
        v.gains.push(g3);
      }
    }
    return v;
  }

  /** 单音滑音（水滴、木响、鸟鸣等），2 个节点。可带 fMid 形成上挑再回落。 */
  _glide(v, opts) {
    const ctx = this.ctx;
    const t = Math.max(0, opts.t);
    const attack = Math.max(0.001, opts.attack == null ? 0.003 : opts.attack);
    const decay = Math.max(0.01, opts.decay == null ? 0.1 : opts.decay);
    const gain = Math.max(0.0002, opts.gain == null ? 0.2 : opts.gain);

    const o = ctx.createOscillator();
    o.type = opts.type || 'sine';
    const f0 = Math.max(20, opts.f0 || 440);
    o.frequency.setValueAtTime(f0, t);
    const sw = Math.max(0.005, opts.sweepTime == null ? decay : opts.sweepTime);
    if (opts.fMid) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.fMid), t + sw * 0.45);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1 || opts.fMid), t + sw);
    } else if (opts.f1 && opts.f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + sw);
    }

    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    o.connect(g);
    g.connect(v.out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);

    v.nodes.push(o, g);
    v.sources.push(o);
    v.gains.push(g);
    return { o, g };
  }

  /** 过滤噪声（风声、叶响、木响气音），3 个节点。 */
  _noise(v, opts) {
    const ctx = this.ctx;
    const t = Math.max(0, opts.t);
    const dur = Math.max(0.02, opts.dur == null ? 0.2 : opts.dur);
    const gain = Math.max(0.0002, opts.gain == null ? 0.08 : opts.gain);
    const attack = clamp(opts.attack == null ? 0.008 : opts.attack, 0.002, dur * 0.6);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = false;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.type || 'bandpass';
    const f0 = clamp(opts.f0 || 1000, 30, 16000);
    filter.frequency.setValueAtTime(f0, t);
    if (opts.f1 && opts.f1 !== f0) {
      const sw = Math.max(0.01, opts.sweepTime == null ? dur : opts.sweepTime);
      filter.frequency.exponentialRampToValueAtTime(clamp(opts.f1, 30, 16000), t + sw);
    }
    filter.Q.value = opts.q == null ? 0.8 : opts.q;

    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(v.out);

    const bufDur = this.noiseBuffer ? this.noiseBuffer.duration : 1;
    const maxOff = Math.max(0, bufDur - Math.min(dur, bufDur - 0.1) - 0.05);
    const offset = Math.random() * maxOff;
    src.start(t, offset, Math.min(dur + 0.02, bufDur - offset));
    src.stop(t + dur + 0.05);

    v.nodes.push(src, filter, g);
    v.sources.push(src);
    v.gains.push(g);
    return { src, filter, g };
  }

  // ==========================================================================
  // 内部：发声数与节点数限制
  // ==========================================================================

  _reserveVoice(bus, nodesNeeded, endTime) {
    if (!bus || !this.ctx) return null;
    this._pruneVoices();
    const now = this.ctx.currentTime;
    let live = 0;
    let liveNodes = this._persistentNodes;
    for (const v of this.activeVoices) {
      if (!v.stealing) {
        live++;
        liveNodes += v.nodes.length;
      }
    }
    const maxV = this.limits.maxVoices;
    const maxN = this.limits.maxNodes;
    while (live >= maxV || liveNodes + nodesNeeded > maxN) {
      let victim = null;
      for (const v of this.activeVoices) {
        if (!v.stealing) {
          victim = v;
          break;
        }
      }
      if (!victim) break;
      this._stealVoice(victim);
      live--;
      liveNodes -= victim.nodes.length;
    }
    if (live >= maxV || liveNodes + nodesNeeded > maxN) return null;

    const voice = {
      nodes: [],
      sources: [],
      gains: [],
      end: endTime,
      out: bus,
      stealing: false,
      timer: null,
      engine: this,
    };
    this.activeVoices.push(voice);
    if (!this._isOffline) {
      const ms = Math.max(20, (endTime - now + 0.25) * 1000);
      voice.timer = setTimeout(() => {
        voice.timer = null;
        this._disposeVoice(voice);
        const i = this.activeVoices.indexOf(voice);
        if (i >= 0) this.activeVoices.splice(i, 1);
      }, ms);
    }
    return voice;
  }

  _stealVoice(v) {
    if (!v || v.stealing) return;
    v.stealing = true;
    const now = this.ctx ? this.ctx.currentTime : 0;
    v.end = Math.min(v.end, now + 0.07);
    for (const g of v.gains) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.012);
      } catch (_) {}
    }
    for (const s of v.sources) {
      try {
        s.stop(now + 0.05);
      } catch (_) {}
    }
  }

  _stealAll() {
    for (const v of this.activeVoices) {
      if (!v.stealing) this._stealVoice(v);
    }
  }

  _pruneVoices() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (let i = this.activeVoices.length - 1; i >= 0; i--) {
      const v = this.activeVoices[i];
      if (v.end <= now + 0.005) {
        this._disposeVoice(v);
        this.activeVoices.splice(i, 1);
      }
    }
  }

  _disposeVoice(v) {
    if (!v) return;
    if (v.timer) {
      clearTimeout(v.timer);
      v.timer = null;
    }
    for (const n of v.nodes) {
      try {
        n.disconnect();
      } catch (_) {}
    }
    v.nodes.length = 0;
    v.sources.length = 0;
    v.gains.length = 0;
  }
}

// 单例：默认导出，方便直接 import audio from './audio/index.js'
export const audio = new ForestAudio();
export default audio;

// 同时挂到全局，便于非模块脚本或控制台调试
if (typeof globalThis !== 'undefined') {
  globalThis.YearRingAudio = audio;
  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.YearRingAudio = audio;
  }
}

export {
  PENTA_SEMITONES,
  MAX_NOTE_INDEX,
  valueToIndex,
  indexToMidi,
  midiToFreq,
  noteFreq,
  QUALITY,
};
