// 棋盘 Canvas 渲染：年轮台、木牌数字、幽灵/预览、合并/开花演出、粒子

import { W, H, VISIBLE_ROWS, PARTICLE_CAP } from '../core/config.js';
import {
  tileStyle, canvasFont, fontSizeFor, stageIndex, FONT_STACK,
} from './palette.js';

const COL_BG = '#2B3D33';
const COL_CELL_A = '#33473A';
const COL_CELL_B = '#2F4236';
const COL_GRID = '#3C5243';

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/** 阶段小图标（色盲友好：形状 + 位置固定，不依赖颜色） */
export function drawStageIcon(ctx, cx, cy, r, stage, color, alpha = 0.85) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, r * 0.28);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (stage <= 0) {
    // 芽：小圆点 + 短茎
    ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, r * 0.5); ctx.lineTo(0, r * 1.1); ctx.stroke();
  } else if (stage <= 3) {
    // 单叶
    ctx.save(); ctx.rotate(-0.65);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-r * 0.75, r * 0.9); ctx.lineTo(r * 0.4, r * 0.2); ctx.stroke();
  } else if (stage <= 5) {
    // 双叶
    ctx.save(); ctx.rotate(-0.75);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.rotate(0.75);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (stage <= 7) {
    // 果实：圆 + 小叶
    ctx.beginPath(); ctx.arc(0, r * 0.15, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.rotate(-0.6);
    ctx.beginPath(); ctx.ellipse(r * 0.55, -r * 0.75, r * 0.55, r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else {
    // 年轮：同心圆环
    ctx.lineWidth = Math.max(1, r * 0.26);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export class BoardRenderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.frameCanvas = opts.frameCanvas || null;
    this.frameCtx = this.frameCanvas ? this.frameCanvas.getContext('2d') : null;
    this.art = opts.art || {};
    this.cell = 48;
    this.dpr = 1;
    this.w = W * this.cell;
    this.h = VISIBLE_ROWS * this.cell;
    this.fx = { merges: [], blooms: [], floaters: [], drops: [], locks: [] };
    this.animTime = 0;
    this.shake = 0;
  }

  resize(cell, dpr) {
    this.cell = cell;
    this.dpr = dpr;
    this.w = W * cell;
    this.h = VISIBLE_ROWS * cell;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.frameCanvas && this.frameCtx) {
      const fw = cell * 6.5;
      const fh = cell * 9.5;
      this.frameCanvas.width = Math.round(fw * dpr);
      this.frameCanvas.height = Math.round(fh * dpr);
      this.frameCanvas.style.width = `${fw}px`;
      this.frameCanvas.style.height = `${fh}px`;
      this.frameCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawFrame(fw, fh);
    }
  }

  drawFrame(fw, fh) {
    const ctx = this.frameCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, fw, fh);
    const img = this.art['board/frame.png'];
    if (img) ctx.drawImage(img, 0, 0, fw, fh);
  }

  refreshArt(art) {
    this.art = art || {};
    if (this.frameCanvas && this.frameCtx) this.drawFrame(this.frameCanvas.width / this.dpr, this.frameCanvas.height / this.dpr);
  }

  clearFx() {
    this.fx.merges.length = 0;
    this.fx.blooms.length = 0;
    this.fx.floaters.length = 0;
    this.fx.drops.length = 0;
    this.fx.locks.length = 0;
    this.shake = 0;
  }

  /** 根据一次锁定的结算事件推入表现层动画（逻辑已立即完成） */
  pushResolve(res, opts = {}) {
    const { level = 1, reducedMotion = false, fast = false, pool = null } = opts;
    const k = reducedMotion ? 0.2 : (fast ? 0.55 : 1);
    const cell = this.cell;
    for (const ev of res.events) {
      if (ev.type === 'merge') {
        this.fx.merges.push({ x: ev.x, y: ev.y, value: ev.value, chain: ev.chain, t: 0, dur: 0.16 * k });
        if (this.fx.merges.length > 12) this.fx.merges.shift();
        if (ev.chain >= 2) {
          this.fx.floaters.push({
            text: `回响 ×${Math.min(ev.chain, 4)}`,
            cx: ev.x + 0.5, cy: (VISIBLE_ROWS - 1 - ev.y) + 0.15,
            t: 0, dur: 0.42 * Math.max(0.35, k), color: '#FFE9A8', size: 0.3,
          });
          if (this.fx.floaters.length > 5) this.fx.floaters.shift();
        }
        if (pool && (ev.value >= 32 || ev.chain >= 2)) {
          const n = ev.chain >= 2 ? 3 : 2;
          for (let i = 0; i < n; i++) {
            const a = (Math.PI * 2 * i) / n + ev.chain;
            pool.spawn({
              layer: 'board', kind: 'spark', shape: 'spark',
              x: ev.x + 0.5, y: (VISIBLE_ROWS - 1 - ev.y) + 0.5,
              vx: Math.cos(a) * (1.6 + ev.chain * 0.2), vy: Math.sin(a) * 1.6 - 0.8,
              gravity: 3, life: 0, maxLife: 0.36 + 0.04 * i,
              size: Math.max(2, cell * 0.06), color: '#FFE9A8',
            });
          }
        }
      } else if (ev.type === 'bloom') {
        this.fx.blooms.push({
          rows: ev.rows.slice(), seeds: ev.seeds, points: ev.points,
          t: 0, dur: 0.55 * k,
        });
        if (this.fx.blooms.length > 2) this.fx.blooms.shift();
        const seed = ev.seeds[0];
        this.fx.floaters.push({
          text: `+${ev.points}`, cx: seed.x + 0.5, cy: (VISIBLE_ROWS - 1 - seed.y) - 0.15,
          t: 0, dur: 0.6 * Math.max(0.35, k), color: '#FFD9E2', size: 0.32,
        });
        if (this.fx.floaters.length > 5) this.fx.floaters.shift();
        if (pool) {
          const removed = ev.removed.slice(0, 8);
          for (let i = 0; i < removed.length; i++) {
            const c = removed[i];
            const ang = -Math.PI / 2 + (i - removed.length / 2) * 0.28;
            pool.spawn({
              layer: 'board', kind: 'petal', shape: 'petal',
              x: c.x + 0.5, y: (VISIBLE_ROWS - 1 - c.y) + 0.5,
              vx: Math.cos(ang) * (1.4 + (i % 3) * 0.5), vy: Math.sin(ang) * (1.8 + (i % 2) * 0.6),
              gravity: 3.6, life: 0, maxLife: 0.7 + (i % 3) * 0.12,
              size: Math.max(3, cell * 0.09), color: i % 2 ? '#F7C6D2' : '#FFE9A8',
              rot: i * 0.7, vr: (i % 2 ? 1 : -1) * 2.4,
            });
          }
          for (let i = 0; i < 2; i++) {
            pool.spawn({
              layer: 'board', kind: 'leaf', shape: 'leaf',
              x: seed.x + 0.5 + (i ? 0.3 : -0.3), y: (VISIBLE_ROWS - 1 - seed.y) + 0.5,
              vx: (i ? 0.9 : -0.9), vy: -1.5, gravity: 3,
              life: 0, maxLife: 0.65, size: Math.max(3, cell * 0.08),
              color: '#B7DB9B', rot: i * 1.2, vr: i ? 2.2 : -2.2,
            });
          }
        }
        if (ev.rows.length >= 2 || ev.rowMult >= 2) {
          this.fx.floaters.push({
            text: `双生 ×${ev.rowMult}`, cx: W / 2, cy: 1.0,
            t: 0, dur: 0.65 * Math.max(0.35, k), color: '#FFF2C4', size: 0.34,
          });
        }
      }
    }
    if (res.chain >= 2 && res.bloomCount === 0) {
      // 已有回响飘字时不再重复
    }
    void level;
  }

  hardDropFx(column, fromRow, toRow, reducedMotion) {
    this.fx.drops.push({
      col: column, from: fromRow, to: toRow,
      t: 0, dur: reducedMotion ? 0.04 : 0.12,
    });
  }

  lockFx(cells, reducedMotion) {
    this.fx.locks.push({ cells: cells.map((c) => ({ x: c.x, y: c.y })), t: 0, dur: reducedMotion ? 0.03 : 0.14 });
  }

  update(dt) {
    this.animTime += dt;
    const fx = this.fx;
    const step = (arr) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        arr[i].t += dt;
        if (arr[i].t >= arr[i].dur) arr.splice(i, 1);
      }
    };
    step(fx.merges); step(fx.blooms); step(fx.floaters); step(fx.drops); step(fx.locks);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.4);
  }

  // ---------------- 绘制入口 ----------------

  draw(game, preview, opts = {}) {
    const ctx = this.ctx;
    const cell = this.cell;
    const time = this.animTime;
    const showPreview = opts.showPreview !== false;
    const reduced = !!opts.reducedMotion;
    const hideActive = !!opts.hideActive;
    const activePreview = game.active && preview && showPreview && !hideActive ? preview : null;

    ctx.save();
    if (this.shake > 0 && !reduced) {
      ctx.translate((Math.random() - 0.5) * this.shake * 3, (Math.random() - 0.5) * this.shake * 2);
    }
    ctx.clearRect(-4, -4, this.w + 8, this.h + 8);
    this.drawPlatform(ctx, cell, game, time);
    // 暗角只作用于年轮台底板（在任何木牌/数字之前），避免压低四角木牌数字对比度
    this.drawVignette(ctx, game, time);

    // 锁定木牌：开启预览时，若该格在结算后会被清除或变成其他值，则不先画旧牌，
    // 由 clearedCells（暗色擦除）或 resultCells（新结果牌）覆盖，避免旧格与新结果同时显示。
    const seedCells = game.seedCells || new Set();
    for (let y = 0; y < VISIBLE_ROWS; y++) {
      for (let x = 0; x < W; x++) {
        const v = game.grid[y][x];
        if (!v) continue;
        if (activePreview && activePreview.grid[y][x] !== v) continue;
        const px = x * cell;
        const py = (VISIBLE_ROWS - 1 - y) * cell;
        this.drawTile(ctx, px, py, cell, v, {
          seed: seedCells.has(y * W + x),
          time,
          glow: v >= 1024,
        });
      }
    }

    // 幽灵落点 + 合并/开花预览
    if (activePreview) {
      this.drawGhostAndPreview(ctx, cell, activePreview, time);
    } else if (game.active && showPreview === false && !hideActive) {
      // 关闭预览：仅画极淡的落点轮廓
      const cells = game.ghostCells();
      for (const c of cells) {
        if (c.y >= VISIBLE_ROWS) continue;
        const px = c.x * cell, py = (VISIBLE_ROWS - 1 - c.y) * cell;
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.strokeStyle = '#FFF7E2';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        rr(ctx, px + 2, py + 2, cell - 4, cell - 4, cell * 0.16);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 当前下落块（教学过渡期间隐藏 lockActive 预生成的下一块及其 ghost）
    if (game.active && !hideActive) {
      this.drawActive(ctx, cell, game, time, reduced);
    }

    // 演出特效
    this.drawEffects(ctx, cell, time, reduced);

    // 粒子（board 层）
    if (opts.pool) this.drawParticles(ctx, cell, opts.pool);

    ctx.restore();
  }

  drawPlatform(ctx, cell, game, time) {
    const w = this.w, h = this.h;
    const inset = Math.max(3, cell * 0.075);
    const baseImg = this.art['board/base.png'];
    if (baseImg) {
      // 美术底板：6×9 格、每格 128px 的年轮台底图
      ctx.drawImage(baseImg, 0, 0, w, h);
      // 内侧柔光边
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.10)';
      ctx.lineWidth = 1.5;
      rr(ctx, 1, 1, w - 2, h - 2, cell * 0.06);
      ctx.stroke();
      ctx.restore();
    } else {
      // 外框
      rr(ctx, 0, 0, w, h, cell * 0.16);
      ctx.fillStyle = '#1F2E27';
      ctx.fill();
      rr(ctx, inset * 0.5, inset * 0.5, w - inset, h - inset, cell * 0.12);
      ctx.fillStyle = COL_BG;
      ctx.fill();
      // 棋盘格
      const pad = inset;
      const cw = (w - pad * 2) / W;
      const ch = (h - pad * 2) / VISIBLE_ROWS;
      for (let sy = 0; sy < VISIBLE_ROWS; sy++) {
        for (let x = 0; x < W; x++) {
          const bx = pad + x * cw;
          const by = pad + sy * ch;
          ctx.fillStyle = (x + (VISIBLE_ROWS - 1 - sy)) % 2 === 0 ? COL_CELL_A : COL_CELL_B;
          rr(ctx, bx + 0.6, by + 0.6, cw - 1.2, ch - 1.2, Math.max(2, cell * 0.07));
          ctx.fill();
          ctx.strokeStyle = COL_GRID;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      // 外框高光
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.10)';
      ctx.lineWidth = 1.5;
      rr(ctx, inset * 0.5 + 1, inset * 0.5 + 1, w - inset - 2, h - inset - 2, cell * 0.12);
      ctx.stroke();
    }
    // 顶部云线警告光
    const top = game.topRow ? game.topRow() : -1;
    if (top >= 7) {
      const strength = top >= 8 ? 0.26 : 0.13;
      const pulse = 0.75 + 0.25 * Math.sin(time * 3.2);
      const g = ctx.createLinearGradient(0, 0, 0, cell * 2.2);
      g.addColorStop(0, `rgba(240, 246, 255, ${strength * pulse})`);
      g.addColorStop(1, 'rgba(240, 246, 255, 0)');
      ctx.save();
      rr(ctx, inset * 0.5, inset * 0.5, w - inset, h - inset, cell * 0.12);
      ctx.clip();
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, cell * 2.2);
      // 云团
      ctx.fillStyle = `rgba(250, 252, 255, ${(top >= 8 ? 0.30 : 0.16) * pulse})`;
      for (let i = 0; i < 5; i++) {
        const cx = ((i * 1.37 + time * 0.06) % 1.2) * w;
        const cy = cell * 0.22 + Math.sin(i * 1.7) * cell * 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.42, 0, Math.PI * 2);
        ctx.arc(cx + cell * 0.35, cy + cell * 0.05, cell * 0.3, 0, Math.PI * 2);
        ctx.arc(cx - cell * 0.35, cy + cell * 0.08, cell * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawTile(ctx, px, py, size, value, opts = {}) {
    const style = tileStyle(value);
    const tier = Math.min(value, 4096);
    const tileImg = this.art[`tiles/${tier}.png`];
    if (tileImg) {
      this.drawArtTile(ctx, px, py, size, value, opts, tileImg, style);
      return;
    }
    const seed = !!opts.seed;
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    const scale = opts.scale == null ? 1 : opts.scale;
    const cx = px + size / 2;
    const cy = py + size / 2;

    ctx.save();
    ctx.globalAlpha *= alpha;
    if (scale !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }
    const inset = Math.max(1.2, size * 0.035);
    const x = px + inset;
    const y = py + inset;
    const s = size - inset * 2;
    const rad = s * 0.16;

    if (opts.lift) {
      ctx.save();
      ctx.shadowColor = 'rgba(10, 20, 14, 0.45)';
      ctx.shadowBlur = size * 0.18;
      ctx.shadowOffsetY = size * 0.07;
      rr(ctx, x, y, s, s, rad);
      ctx.fillStyle = style.bg;
      ctx.fill();
      ctx.restore();
    }

    // 发光（1024/2048/4096）
    if (style.glow && opts.glow) {
      const pulse = 0.65 + 0.35 * Math.sin((opts.time || 0) * 2.6 + px * 0.01);
      ctx.save();
      ctx.shadowColor = style.glow;
      ctx.shadowBlur = size * 0.34 * pulse;
      rr(ctx, x, y, s, s, rad);
      ctx.fillStyle = style.bg;
      ctx.fill();
      ctx.restore();
    }

    // 平色内板
    rr(ctx, x, y, s, s, rad);
    ctx.fillStyle = style.bg;
    ctx.fill();

    // 木边框（只描边，不覆盖内板数字区域）
    ctx.lineWidth = Math.max(1.5, size * 0.045);
    ctx.strokeStyle = style.stroke
      ? 'rgba(255, 247, 226, 0.22)'
      : 'rgba(48, 38, 24, 0.42)';
    rr(ctx, x + ctx.lineWidth * 0.5, y + ctx.lineWidth * 0.5, s - ctx.lineWidth, s - ctx.lineWidth, rad * 0.9);
    ctx.stroke();

    // 顶部柔和高光
    ctx.strokeStyle = style.stroke ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1, size * 0.028);
    ctx.beginPath();
    ctx.moveTo(x + rad * 0.8, y + size * 0.055);
    ctx.lineTo(x + s - rad * 0.8, y + size * 0.055);
    ctx.stroke();

    // 2048 金边
    if (value >= 2048) {
      ctx.strokeStyle = '#FFF1B8';
      ctx.lineWidth = Math.max(1.5, size * 0.04);
      rr(ctx, x + ctx.lineWidth, y + ctx.lineWidth, s - ctx.lineWidth * 2, s - ctx.lineWidth * 2, rad * 0.85);
      ctx.stroke();
    }

    // 阶段小图标（左上角）
    const iconR = Math.max(2.4, size * 0.085);
    drawStageIcon(ctx, x + size * 0.16, y + size * 0.17, iconR, stageIndex(value), style.fg, 0.82);

    // 种子芽点（右下角）
    if (seed) {
      const sx = x + s - size * 0.16;
      const sy = y + s - size * 0.15;
      const sr = Math.max(2.6, size * 0.1);
      ctx.save();
      ctx.shadowColor = 'rgba(255, 226, 130, 0.95)';
      ctx.shadowBlur = size * 0.2;
      ctx.fillStyle = '#FFE08A';
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#7FBF6E';
      ctx.beginPath();
      ctx.ellipse(sx - sr * 0.55, sy - sr * 0.85, sr * 0.75, sr * 0.4, -0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(sx + sr * 0.55, sy - sr * 0.85, sr * 0.75, sr * 0.4, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // 数字（不透明内板上，粗体圆润无衬线，超宽自动缩放）
    const maxW = s * 0.84;
    let fs = fontSizeFor(value, size);
    ctx.font = canvasFont(value, size);
    let mw = ctx.measureText(String(value)).width;
    if (mw > maxW) {
      fs = Math.max(8, fs * (maxW / mw));
      ctx.font = `800 ${fs}px ${FONT_STACK}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = cx;
    const ty = cy + fs * 0.035;
    if (style.stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeStyle = style.stroke;
      ctx.strokeText(String(value), tx, ty);
    }
    ctx.fillStyle = style.fg;
    ctx.fillText(String(value), tx, ty);
    ctx.restore();
  }

  drawArtTile(ctx, px, py, size, value, opts, img, style) {
    const seed = !!opts.seed;
    const alpha = opts.alpha == null ? 1 : opts.alpha;
    const scale = opts.scale == null ? 1 : opts.scale;
    const cx = px + size / 2;
    const cy = py + size / 2;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (scale !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }
    if (opts.lift) {
      ctx.save();
      ctx.shadowColor = 'rgba(10, 20, 14, 0.45)';
      ctx.shadowBlur = size * 0.18;
      ctx.shadowOffsetY = size * 0.07;
      ctx.drawImage(img, px, py, size, size);
      ctx.restore();
    }
    if (style.glow && opts.glow) {
      const pulse = 0.65 + 0.35 * Math.sin((opts.time || 0) * 2.6 + px * 0.01);
      ctx.save();
      ctx.shadowColor = style.glow;
      ctx.shadowBlur = size * 0.34 * pulse;
      ctx.drawImage(img, px, py, size, size);
      ctx.restore();
    }
    ctx.drawImage(img, px, py, size, size);

    // 种子芽点（右上角，0.25 格）
    if (seed) {
      const bud = this.art['fx/bud.png'];
      if (bud) {
        ctx.drawImage(bud, px + size * 0.70, py + size * 0.015, size * 0.25, size * 0.25);
      } else {
        const sx = px + size * 0.84;
        const sy = py + size * 0.15;
        const sr = Math.max(2.6, size * 0.1);
        ctx.save();
        ctx.shadowColor = 'rgba(255, 226, 130, 0.95)';
        ctx.shadowBlur = size * 0.2;
        ctx.fillStyle = '#FFE08A';
        ctx.beginPath(); ctx.arc(sx, sy, sr * 0.72, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }

    // 数字：居中、不换行、不重叠；4 位最小 14px
    const txt = String(value);
    let fs = fontSizeFor(value, size);
    ctx.font = `800 ${fs}px ${FONT_STACK}`;
    const maxW = size * 0.82;
    const mw = ctx.measureText(txt).width;
    if (mw > maxW) {
      const minFs = txt.length === 4 ? 14 : 8;
      fs = Math.max(minFs, fs * (maxW / mw));
      ctx.font = `800 ${fs}px ${FONT_STACK}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = px + size / 2;
    const ty = py + size * 0.51;
    if (style.stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeStyle = style.stroke;
      ctx.strokeText(txt, tx, ty);
    }
    ctx.fillStyle = style.fg;
    ctx.fillText(txt, tx, ty);
    ctx.restore();
  }

  drawGhostAndPreview(ctx, cell, preview, time) {
    // 0. 最终为 0 的旧格/落点格：暗色擦除，避免旧牌残留
    for (const c of preview.clearedCells || []) {
      if (c.y >= VISIBLE_ROWS) continue;
      const px = c.x * cell;
      const py = (VISIBLE_ROWS - 1 - c.y) * cell;
      ctx.save();
      rr(ctx, px + cell * 0.04, py + cell * 0.04, cell * 0.92, cell * 0.92, cell * 0.15);
      ctx.fillStyle = 'rgba(15, 25, 20, 0.68)';
      ctx.fill();
      ctx.setLineDash([Math.max(2, cell * 0.1), Math.max(3, cell * 0.1)]);
      ctx.lineWidth = Math.max(1.2, cell * 0.03);
      ctx.strokeStyle = 'rgba(246, 236, 211, 0.3)';
      ctx.stroke();
      ctx.setLineDash([]);
      const k = cell * 0.15;
      ctx.strokeStyle = 'rgba(246, 236, 211, 0.38)';
      ctx.lineWidth = Math.max(1.5, cell * 0.04);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px + cell / 2 - k, py + cell / 2 - k);
      ctx.lineTo(px + cell / 2 + k, py + cell / 2 + k);
      ctx.moveTo(px + cell / 2 + k, py + cell / 2 - k);
      ctx.lineTo(px + cell / 2 - k, py + cell / 2 + k);
      ctx.stroke();
      ctx.restore();
    }

    // 1. 幽灵落点：仅当该格结算后仍保持落点数值时显示；被合并/清除/改变的格由 0 或结果牌表现
    for (const c of preview.ghostCells) {
      if (c.y >= VISIBLE_ROWS) continue;
      if (preview.grid[c.y][c.x] !== c.v) continue;
      const px = c.x * cell;
      const py = (VISIBLE_ROWS - 1 - c.y) * cell;
      const style = tileStyle(c.v);
      const gImg = this.art[`tiles/${Math.min(c.v, 4096)}.png`];
      ctx.save();
      if (gImg) {
        // 幽灵落点：美术木牌半透明 + 虚线轮廓 + 落地数值
        ctx.globalAlpha = 0.46;
        ctx.drawImage(gImg, px, py, cell, cell);
        ctx.globalAlpha = 0.95;
        ctx.setLineDash([Math.max(3, cell * 0.12), Math.max(3, cell * 0.1)]);
        ctx.lineWidth = Math.max(1.6, cell * 0.045);
        ctx.strokeStyle = 'rgba(255, 247, 226, 0.78)';
        rr(ctx, px + cell * 0.04, py + cell * 0.04, cell * 0.92, cell * 0.92, cell * 0.15);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = canvasFont(c.v, cell * 0.92);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255, 247, 226, 0.92)';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2, cell * 0.06);
        ctx.strokeStyle = 'rgba(20, 28, 22, 0.72)';
        ctx.strokeText(String(c.v), px + cell / 2, py + cell * 0.52);
        ctx.fillText(String(c.v), px + cell / 2, py + cell * 0.52);
      } else {
        ctx.globalAlpha = 0.9;
        rr(ctx, px + cell * 0.05, py + cell * 0.05, cell * 0.9, cell * 0.9, cell * 0.15);
        ctx.fillStyle = 'rgba(255, 247, 226, 0.07)';
        ctx.fill();
        ctx.setLineDash([Math.max(3, cell * 0.12), Math.max(3, cell * 0.1)]);
        ctx.lineWidth = Math.max(1.4, cell * 0.035);
        ctx.strokeStyle = 'rgba(255, 247, 226, 0.62)';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = canvasFont(c.v, cell * 0.92);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = style.stroke ? 'rgba(255,247,226,0.72)' : 'rgba(255,247,226,0.66)';
        if (style.stroke) {
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(20,28,22,0.55)';
          ctx.strokeText(String(c.v), px + cell / 2, py + cell / 2 + 1);
        }
        ctx.fillText(String(c.v), px + cell / 2, py + cell / 2 + 1);
      }
      ctx.restore();
    }

    // 2. 开花行花瓣弧线
    if (preview.bloomRows && preview.bloomRows.length) {
      const pulse = 0.7 + 0.3 * Math.sin(time * 4.2);
      for (const rowY of preview.bloomRows) {
        if (rowY >= VISIBLE_ROWS) continue;
        const y0 = (VISIBLE_ROWS - 1 - rowY) * cell;
        const cy = y0 + cell / 2;
        ctx.save();
        ctx.globalAlpha = 0.9 * pulse;
        const g = ctx.createLinearGradient(0, y0, 0, y0 + cell);
        g.addColorStop(0, 'rgba(255, 200, 214, 0.05)');
        g.addColorStop(0.5, 'rgba(255, 200, 214, 0.24)');
        g.addColorStop(1, 'rgba(255, 200, 214, 0.05)');
        ctx.fillStyle = g;
        ctx.fillRect(0, y0, this.w, cell);
        // 花瓣弧线
        ctx.strokeStyle = 'rgba(255, 214, 224, 0.95)';
        ctx.lineWidth = Math.max(2, cell * 0.06);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const t = i / 24;
          const ax = cell * 0.35 + t * (this.w - cell * 0.7);
          const ay = y0 + cell * 0.24 + Math.sin(t * Math.PI) * cell * 0.12;
          if (i === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
        }
        ctx.stroke();
        // 小花瓣
        ctx.fillStyle = 'rgba(255, 226, 234, 0.95)';
        for (let i = 0; i < 5; i++) {
          const fx = cell * 0.6 + (i * (this.w - cell * 1.2)) / 4;
          ctx.beginPath();
          ctx.ellipse(fx, cy + cell * 0.05, cell * 0.09, cell * 0.05, i * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 3. 合并/结果高亮
    for (const c of preview.resultCells || []) {
      if (c.y >= VISIBLE_ROWS) continue;
      const px = c.x * cell;
      const py = (VISIBLE_ROWS - 1 - c.y) * cell;
      const style = tileStyle(c.v);
      const big = c.v >= 128;
      const rImg = this.art[`tiles/${Math.min(c.v, 4096)}.png`];
      if (rImg) {
        // 合并/开花预览结果：完整木牌 + 金色高亮边 + 结果数字
        ctx.save();
        ctx.drawImage(rImg, px, py, cell, cell);
        ctx.lineWidth = Math.max(2, cell * 0.055);
        ctx.strokeStyle = big ? '#FFE08A' : '#D8F0A8';
        rr(ctx, px + cell * 0.045, py + cell * 0.045, cell * 0.91, cell * 0.91, cell * 0.15);
        ctx.stroke();
        ctx.fillStyle = big ? '#FFE08A' : '#EAF7C8';
        ctx.font = `700 ${Math.max(8, cell * 0.2)}px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText('✦', px + cell * 0.87, py + cell * 0.08);
        const txt = String(c.v);
        let fs = fontSizeFor(c.v, cell);
        ctx.font = `800 ${fs}px ${FONT_STACK}`;
        const mw = ctx.measureText(txt).width;
        if (mw > cell * 0.82) {
          const minFs = txt.length === 4 ? 14 : 8;
          fs = Math.max(minFs, fs * (cell * 0.82 / mw));
          ctx.font = `800 ${fs}px ${FONT_STACK}`;
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (style.stroke) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(2, cell * 0.05);
          ctx.strokeStyle = style.stroke;
          ctx.strokeText(txt, px + cell / 2, py + cell * 0.51);
        }
        ctx.fillStyle = style.fg;
        ctx.fillText(txt, px + cell / 2, py + cell * 0.51);
        ctx.restore();
        continue;
      }
      ctx.save();
      rr(ctx, px + cell * 0.08, py + cell * 0.08, cell * 0.84, cell * 0.84, cell * 0.14);
      ctx.fillStyle = big ? 'rgba(255, 236, 170, 0.96)' : 'rgba(246, 250, 224, 0.94)';
      ctx.fill();
      ctx.lineWidth = Math.max(1.6, cell * 0.04);
      ctx.strokeStyle = big ? '#B8791E' : '#5C7A3A';
      ctx.stroke();
      // 小闪光
      ctx.fillStyle = big ? '#8A5A14' : '#4B6B2E';
      ctx.font = `700 ${Math.max(8, cell * 0.2)}px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('✦', px + cell * 0.86, py + cell * 0.1);
      // 结果数字
      let fs = Math.max(11, fontSizeFor(c.v, cell * 0.96));
      ctx.font = `800 ${fs}px ${FONT_STACK}`;
      const txt = String(c.v);
      const mw = ctx.measureText(txt).width;
      if (mw > cell * 0.76) {
        fs = Math.max(8, fs * (cell * 0.76 / mw));
        ctx.font = `800 ${fs}px ${FONT_STACK}`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (style.stroke) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = style.stroke;
        ctx.strokeText(txt, px + cell / 2, py + cell / 2 + 1);
      }
      ctx.fillStyle = style.fg;
      ctx.fillText(txt, px + cell / 2, py + cell / 2 + 1);
      ctx.restore();
    }
  }

  drawActive(ctx, cell, game, time, reduced) {
    const active = game.active;
    const cells = active.cells;
    // 列引导光带
    const cols = new Set(cells.map((c) => c.x));
    ctx.save();
    ctx.fillStyle = 'rgba(255, 247, 226, 0.035)';
    for (const x of cols) ctx.fillRect(x * cell, 0, cell, this.h);
    ctx.restore();

    let anyVisible = false;
    for (const c of cells) {
      if (c.y >= VISIBLE_ROWS) continue;
      anyVisible = true;
      const px = c.x * cell;
      const py = (VISIBLE_ROWS - 1 - c.y) * cell - (reduced ? 0 : 1.5);
      this.drawTile(ctx, px, py, cell, c.v, { lift: true, time, glow: c.v >= 1024 });
    }
    if (!anyVisible) {
      // 当前块完全在隐藏出生行：在顶部给出落点提示
      const xs = cells.map((c) => c.x);
      const mid = ((Math.min(...xs) + Math.max(...xs)) / 2 + 0.5) * cell;
      const pulse = 0.55 + 0.45 * Math.sin(time * 5);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#FFE9A8';
      ctx.beginPath();
      ctx.moveTo(mid - cell * 0.16, cell * 0.1);
      ctx.lineTo(mid + cell * 0.16, cell * 0.1);
      ctx.lineTo(mid, cell * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawEffects(ctx, cell, time, reduced) {
    const fx = this.fx;
    // 硬降风线
    for (const d of fx.drops) {
      const u = d.t / d.dur;
      const x = (d.col + 0.5) * cell;
      const y0 = Math.max(0, (VISIBLE_ROWS - 1 - d.from) * cell);
      const y1 = (VISIBLE_ROWS - d.to) * cell;
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.55;
      ctx.strokeStyle = '#FFF7E2';
      ctx.lineWidth = Math.max(1.5, cell * 0.04);
      ctx.beginPath();
      ctx.moveTo(x - cell * 0.12, y0);
      ctx.lineTo(x - cell * 0.12, y1);
      ctx.moveTo(x + cell * 0.12, y0);
      ctx.lineTo(x + cell * 0.12, y1);
      ctx.stroke();
      ctx.restore();
    }
    // 锁定苔尘
    for (const l of fx.locks) {
      const u = l.t / l.dur;
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.5;
      ctx.fillStyle = '#D9E6C8';
      for (const c of l.cells) {
        if (c.y >= VISIBLE_ROWS) continue;
        const cx = (c.x + 0.5) * cell;
        const cy = (VISIBLE_ROWS - 1 - c.y) * cell + cell * 0.9;
        const r = cell * (0.1 + u * 0.22);
        ctx.beginPath(); ctx.arc(cx - r, cy, r * 0.55, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + r, cy, r * 0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    // 合并涟漪
    for (const m of fx.merges) {
      const u = clamp(m.t / m.dur, 0, 1);
      const cx = (m.x + 0.5) * cell;
      const cy = (VISIBLE_ROWS - 1 - m.y + 0.5) * cell;
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.strokeStyle = m.value >= 256 ? '#FFE9A8' : '#FFF7E2';
      ctx.lineWidth = Math.max(1.5, cell * 0.07 * (1 - u));
      ctx.beginPath();
      ctx.arc(cx, cy, cell * (0.28 + u * 0.52), 0, Math.PI * 2);
      ctx.stroke();
      if (m.value >= 128) {
        ctx.globalAlpha = (1 - u) * 0.55;
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (0.18 + u * 0.34), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 开花演出
    for (const b of fx.blooms) {
      const u = clamp(b.t / b.dur, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.85;
      for (const rowY of b.rows) {
        if (rowY >= VISIBLE_ROWS) continue;
        const y0 = (VISIBLE_ROWS - 1 - rowY) * cell;
        const cx = this.w / 2;
        const cy = y0 + cell / 2;
        // 扩散花瓣环
        ctx.strokeStyle = '#FFD3DE';
        ctx.lineWidth = Math.max(2, cell * 0.05);
        ctx.beginPath();
        ctx.ellipse(cx, cy, this.w * (0.2 + u * 0.32), cell * (0.2 + u * 0.3), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 214, 224, 0.35)';
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + u * 1.2;
          const fx0 = cx + Math.cos(a) * this.w * (0.18 + u * 0.3);
          const fy0 = cy + Math.sin(a) * cell * (0.22 + u * 0.3);
          ctx.beginPath();
          ctx.ellipse(fx0, fy0, cell * 0.1, cell * 0.055, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // 种子闪光
      for (const s of b.seeds) {
        if (s.y >= VISIBLE_ROWS) continue;
        const cx = (s.x + 0.5) * cell;
        const cy = (VISIBLE_ROWS - 1 - s.y + 0.5) * cell;
        ctx.globalAlpha = (1 - u) * 0.95;
        ctx.strokeStyle = '#FFE08A';
        ctx.lineWidth = Math.max(2, cell * 0.05);
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (0.25 + u * 0.35), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 飘字
    for (const f of fx.floaters) {
      const u = clamp(f.t / f.dur, 0, 1);
      const alpha = 1 - u * u;
      const px = f.cx * cell;
      const py = f.cy * cell - u * cell * 0.9;
      const fs = Math.max(11, cell * f.size);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fs}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, cell * 0.08);
      ctx.strokeStyle = 'rgba(30, 40, 28, 0.82)';
      ctx.strokeText(f.text, px, py);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, px, py);
      ctx.restore();
    }
    void time; void reduced;
  }

  drawParticles(ctx, cell, pool) {
    const items = pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.layer !== 'board') continue;
      const u = p.life / p.maxLife;
      const alpha = Math.min(1, (1 - u) * 1.6);
      const px = p.x * cell;
      const py = p.y * cell;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(px, py);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'petal') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.25, p.size * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'leaf') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(40, 60, 30, 0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-p.size * 1.2, 0); ctx.lineTo(p.size * 1.2, 0); ctx.stroke();
      } else {
        // spark
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1 - u * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawVignette(ctx, game, time) {
    const w = this.w, h = this.h;
    ctx.save();
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, h * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(8, 16, 12, 0.26)');
    ctx.fillStyle = g;
    rr(ctx, 0, 0, w, h, this.cell * 0.16);
    ctx.fill();
    ctx.restore();
    void game; void time;
  }
}

export { PARTICLE_CAP };
