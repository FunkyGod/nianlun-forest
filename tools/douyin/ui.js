// 抖音小站版 Canvas 界面工具：文字、圆角面板、按钮与命中区
import { FONT_STACK } from './game/render/palette.js';

export class UI {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 390;
    this.H = 844;
    this.dpr = 2;
    this.hits = [];
    this.safe = { left: 8, top: 12, right: 382, bottom: 780 };
    this.avoids = [];
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    if (this.canvas.style) {
      this.canvas.style.width = W + 'px';
      this.canvas.style.height = H + 'px';
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  applySnapshot(snapshot) {
    const W = this.W, H = this.H;
    if (snapshot && snapshot.safeArea) {
      const s = snapshot.safeArea;
      this.safe = {
        left: Math.max(0, Number(s.left) || 0),
        top: Math.max(0, Number(s.top) || 0),
        right: Math.min(W, Number(s.right) || W),
        bottom: Math.min(H, Number(s.bottom) || H),
      };
    } else {
      this.safe = { left: 8, top: 12, right: W - 8, bottom: H - 12 };
    }
    if (this.safe.right - this.safe.left < 120) this.safe = { left: 8, top: 12, right: W - 8, bottom: H - 12 };
    this.avoids = snapshot && Array.isArray(snapshot.avoidAreas) ? snapshot.avoidAreas : [];
  }

  begin() { this.hits.length = 0; }

  addHit(id, x, y, w, h) {
    this.hits.push({ id, x, y, w, h });
  }

  hitTest(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  }

  rr(x, y, w, h, r) {
    const ctx = this.ctx;
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  panel(x, y, w, h, opts = {}) {
    const ctx = this.ctx;
    const r = opts.radius == null ? 14 : opts.radius;
    ctx.save();
    if (opts.shadow !== false) {
      ctx.fillStyle = 'rgba(24, 34, 27, 0.28)';
      this.rr(x + 1, y + 3, w, h, r);
      ctx.fill();
    }
    this.rr(x, y, w, h, r);
    ctx.fillStyle = opts.fill || '#F6ECD3';
    ctx.fill();
    if (opts.stroke !== false) {
      ctx.strokeStyle = opts.stroke || '#8A6A45';
      ctx.lineWidth = opts.lineWidth || 2;
      ctx.stroke();
    }
    ctx.restore();
    return { x, y, w, h };
  }

  font(size, weight = 700) { return `${weight} ${size}px ${FONT_STACK}`; }

  text(str, x, y, opts = {}) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this.font(opts.size || 14, opts.weight || 700);
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = opts.baseline || 'middle';
    if (opts.stroke) {
      ctx.lineWidth = opts.strokeW || 3;
      ctx.strokeStyle = opts.stroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(String(str), x, y);
    }
    ctx.fillStyle = opts.color || '#3B2E1E';
    ctx.fillText(String(str), x, y);
    ctx.restore();
  }

  fitText(str, maxW, size, minSize = 10, weight = 800) {
    const ctx = this.ctx;
    let s = size;
    ctx.save();
    while (s > minSize) {
      ctx.font = this.font(s, weight);
      if (ctx.measureText(String(str)).width <= maxW) break;
      s -= 0.5;
    }
    ctx.restore();
    return s;
  }

  wrap(str, maxW, size, weight = 700) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = this.font(size, weight);
    const lines = [];
    let cur = '';
    for (const ch of String(str)) {
      if (ch === '\n') { lines.push(cur); cur = ''; continue; }
      const test = cur + ch;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur); cur = ch;
      } else cur = test;
    }
    if (cur) lines.push(cur);
    ctx.restore();
    return lines;
  }

  button(id, label, x, y, w, h, kind = 'normal', opts = {}) {
    const ctx = this.ctx;
    const r = Math.min(h / 2, opts.radius == null ? 14 : opts.radius);
    const pressed = opts.pressed;
    const off = pressed ? 1.5 : 0;
    ctx.save();
    this.rr(x, y + 2, w, h, r);
    ctx.fillStyle = kind === 'primary' ? '#24402F' : 'rgba(80, 58, 32, 0.45)';
    ctx.fill();
    this.rr(x, y + off, w, h, r);
    if (kind === 'primary') {
      ctx.fillStyle = '#355C46';
      ctx.fill();
      ctx.strokeStyle = '#213A2B';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (kind === 'ghost') {
      ctx.fillStyle = 'rgba(246, 236, 211, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#8A6A45';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#F6ECD3';
      ctx.fill();
      ctx.strokeStyle = '#8A6A45';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      this.rr(x + 3, y + off + 3, w - 6, h - 7, Math.max(2, r - 3));
      ctx.strokeStyle = 'rgba(255, 250, 235, 0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
    const fs = Math.min(opts.size || 18, this.fitText(label, w - 20, opts.size || 18, 11, 800));
    this.text(label, x + w / 2, y + h / 2 + off + 1, {
      size: fs, weight: 900,
      color: kind === 'primary' ? '#FFF3CF' : '#3B2E1E',
    });
    this.addHit(id, x, y, w, h);
    return { x, y, w, h };
  }

  drawCover(img, x, y, w, h) {
    if (!img) return;
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
    this.ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  drawFit(img, cx, cy, w, h) {
    if (!img) return;
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const s = Math.min(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    this.ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  }
}
