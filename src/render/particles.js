// 粒子池：全局上限 40，低端机可降到 20；不依赖 DOM，可在 Node 中测试

import { PARTICLE_CAP } from '../core/config.js';

export class ParticlePool {
  constructor(cap = PARTICLE_CAP) {
    this.maxCap = PARTICLE_CAP;
    this.cap = Math.min(cap, this.maxCap);
    this.items = [];
  }

  setCap(cap) {
    this.cap = Math.max(0, Math.min(this.maxCap, cap));
    if (this.items.length > this.cap) this.items.length = this.cap;
  }

  spawn(p) {
    if (this.cap <= 0) return null;
    if (this.items.length >= this.cap) {
      // 丢弃最旧的粒子，保证上限
      this.items.shift();
    }
    const item = {
      layer: 'board', kind: 'petal',
      x: 0, y: 0, vx: 0, vy: 0, gravity: 0,
      life: 0, maxLife: 1, size: 4, color: '#F3B7C4',
      rot: 0, vr: 0, alpha: 1, shape: 'petal',
      ...p,
    };
    this.items.push(item);
    return item;
  }

  update(dt) {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        items.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }

  clear() {
    this.items.length = 0;
  }

  get length() {
    return this.items.length;
  }
}
