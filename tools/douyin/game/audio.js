// 抖音小站版音效：播放预渲染 MP3，避免运行时合成
const NAMES = ['button', 'lock', 'harddrop', 'merge', 'bloom', 'hold', 'softdrop', 'milestone', 'win', 'sleep'];

export class DouyinAudio {
  constructor() {
    this.muted = false;
    this.paused = false;
    this.base = {};
    this.unlocked = false;
    for (const n of NAMES) {
      try {
        const a = new Audio('assets/audio/' + n + '.mp3');
        this.base[n] = a;
      } catch (e) { /* ignore */ }
    }
  }
  unlock() { this.unlocked = true; }
  inDetail() { /* 可扩展：切回 Feed 时降音量 */ }
  play(name, volume) {
    if (this.muted || this.paused) return;
    const base = this.base[name];
    if (!base) return;
    try {
      const a = base.cloneNode ? base.cloneNode(true) : new Audio(base.src);
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* ignore */ }
  }
  setMuted(m) { this.muted = !!m; }
  setPaused(p) { this.paused = !!p; }
}
