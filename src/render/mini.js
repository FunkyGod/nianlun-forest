// 小型 Canvas：叶袋(Hold)、种子袋(Next×3)、芽灵

import { W, H } from '../core/config.js';
import { SHAPES, buildSpawn } from '../core/pieces.js';
import { tileStyle, FONT_STACK } from './palette.js';

function rr(ctx, x, y, w, h, r) {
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

export function setupMiniCanvas(canvas, w, h, dpr) {
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** 迷你骨牌布局指标（供绘制与自动化测试共用） */
export function miniMetrics(type, base, w, h) {
  const piece = buildSpawn(type, base, W, H);
  const cells = piece.cells;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const pad = Math.min(w, h) * 0.055;
  const tile = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
  const inset = Math.max(0.6, tile * 0.03);
  const s = tile - inset * 2;
  const maxDigits = Math.max(...cells.map((c) => String(c.v).length));
  const minFs = maxDigits <= 2 ? 8 : (maxDigits === 3 ? 7 : 6.5);
  const fs = Math.max(minFs, tile * (maxDigits <= 2 ? 0.5 : (maxDigits === 3 ? 0.4 : 0.32)));
  return {
    tile, inset, inner: s, bw, bh, digits: maxDigits, fontSize: fs,
    totalW: tile * bw, totalH: tile * bh,
  };
}

/** 在 (ox,oy,w,h) 区域内按槽位居中绘制一个骨牌的迷你版；木牌按 alpha 淡化，数字保持不透明 */
export function drawMiniPiece(ctx, type, base, ox, oy, w, h, opts = {}) {
  const alpha = opts.alpha == null ? 1 : opts.alpha;
  const numberAlpha = opts.numberAlpha == null ? 1 : opts.numberAlpha;
  if (!type) return;
  const piece = buildSpawn(type, base, W, H);
  const cells = piece.cells;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of cells) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  const m = miniMetrics(type, base, w, h);
  const { tile, inset, inner: s } = m;
  const startX = ox + (w - m.totalW) / 2;
  const startY = oy + (h - m.totalH) / 2;

  for (const c of cells) {
    const style = tileStyle(c.v);
    const px = startX + (c.x - minX) * tile;
    const py = startY + (maxY - c.y) * tile;
    // 木牌底（按 alpha）
    ctx.save();
    ctx.globalAlpha *= alpha;
    rr(ctx, px + inset, py + inset, s, s, s * 0.18);
    ctx.fillStyle = style.bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1, tile * 0.055);
    ctx.strokeStyle = style.stroke ? 'rgba(255,247,226,0.25)' : 'rgba(48,38,24,0.45)';
    ctx.stroke();
    ctx.restore();
    // 数字：保持不透明，不随木牌一起变淡
    const txt = String(c.v);
    let fs = m.fontSize;
    ctx.save();
    ctx.globalAlpha *= numberAlpha;
    ctx.font = `800 ${fs}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mw = ctx.measureText(txt).width;
    if (mw > s * 0.92) {
      const minFs = txt.length <= 2 ? 7.5 : 6.5;
      fs = Math.max(minFs, fs * (s * 0.92 / mw));
      ctx.font = `800 ${fs}px ${FONT_STACK}`;
    }
    if (style.stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.2, tile * 0.05);
      ctx.strokeStyle = style.stroke;
      ctx.strokeText(txt, px + tile / 2, py + tile / 2 + 0.5);
    }
    ctx.fillStyle = style.fg;
    ctx.fillText(txt, px + tile / 2, py + tile / 2 + 0.5);
    ctx.restore();
  }
}

export function drawNext(ctx, w, h, queue, base, opts = {}) {
  ctx.clearRect(0, 0, w, h);
  const n = 3;
  const slot = w / n;
  const alphas = [1, 0.95, 0.9];
  for (let i = 0; i < n; i++) {
    const type = queue[i];
    if (!type) continue;
    drawMiniPiece(ctx, type, base, i * slot, 0, slot, h, { alpha: alphas[i] });
    if (i < n - 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 247, 226, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo((i + 1) * slot, h * 0.18);
      ctx.lineTo((i + 1) * slot, h * 0.82);
      ctx.stroke();
      ctx.restore();
    }
  }
  void opts;
}

export function drawHold(ctx, w, h, type, base, used) {
  ctx.clearRect(0, 0, w, h);
  if (!type) {
    // 空叶袋：画一片小叶子
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.5);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#A8C98E';
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.26, h * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5E7A4A';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.24, 0);
    ctx.lineTo(w * 0.24, 0);
    ctx.stroke();
    ctx.restore();
    return;
  }
  drawMiniPiece(ctx, type, base, 0, 0, w, h, { alpha: used ? 0.45 : 1, numberAlpha: used ? 0.8 : 1 });
}

/** 芽灵：圆滚滚的种子身体 + 两片叶子耳朵 + 叶尾 */
export function drawSprite(canvas, opts = {}) {
  const dpr = opts.dpr || 1;
  const size = opts.size || 44;
  if (canvas.width !== Math.round(size * dpr)) {
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const t = opts.time || 0;
  const mood = opts.mood || 'idle'; // idle | happy | sleepy | worried
  const reduced = !!opts.reducedMotion;
  const bob = reduced ? 0 : Math.sin(t * 2.2) * size * 0.03;

  // 美术芽灵（actors/sprout-*.png）；未加载时回退到程序化绘制
  const art = opts.art || {};
  const actorKey = mood === 'happy' ? 'actors/sprout-cheer.png'
    : mood === 'sleepy' ? 'actors/sprout-sleep.png'
    : 'actors/sprout-idle.png';
  const actor = art[actorKey] || art['actors/sprout-idle.png'];
  if (actor) {
    ctx.save();
    const pad = size * 0.04;
    const s = size - pad * 2;
    ctx.drawImage(actor, pad, pad + bob * 0.6, s, s);
    if (mood === 'sleepy') {
      ctx.fillStyle = 'rgba(255, 247, 226, 0.9)';
      ctx.font = `700 ${size * 0.22}px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      const zy = size * 0.22 - (reduced ? 0 : ((t * 6) % 6));
      ctx.fillText('z', size * 0.72, zy);
      ctx.font = `700 ${size * 0.16}px ${FONT_STACK}`;
      ctx.fillText('z', size * 0.86, zy - size * 0.12);
    } else if (mood === 'happy') {
      ctx.fillStyle = '#FFE08A';
      ctx.font = `700 ${size * 0.24}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('✦', size * 0.86, size * 0.26 + (reduced ? 0 : Math.sin(t * 5) * 2));
    }
    ctx.restore();
    return;
  }
  const cx = size * 0.5;
  const cy = size * 0.56 + bob;
  const r = size * 0.27;

  ctx.save();
  // 叶尾
  ctx.save();
  ctx.translate(cx + r * 0.75, cy + r * 0.55);
  ctx.rotate(0.6 + (reduced ? 0 : Math.sin(t * 2.2 + 1) * 0.15));
  ctx.fillStyle = '#7FBF6E';
  ctx.beginPath();
  ctx.ellipse(r * 0.55, 0, r * 0.72, r * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 叶子耳朵
  const earLift = mood === 'happy' ? -0.35 : 0;
  const drawEar = (side) => {
    ctx.save();
    ctx.translate(cx + side * r * 0.52, cy - r * 0.82);
    ctx.rotate(side * (0.55 + earLift) + (reduced ? 0 : Math.sin(t * 2 + side) * 0.06));
    ctx.fillStyle = side < 0 ? '#8CC67C' : '#9BD187';
    ctx.beginPath();
    ctx.ellipse(side * r * 0.35, -r * 0.35, r * 0.62, r * 0.28, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(50, 84, 46, 0.5)';
    ctx.lineWidth = Math.max(1, size * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(side * r * 0.75, -r * 0.6);
    ctx.stroke();
    ctx.restore();
  };
  drawEar(-1);
  drawEar(1);

  // 身体（种子）
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.15, cx, cy, r * 1.1);
  grad.addColorStop(0, '#FFF7E2');
  grad.addColorStop(1, '#EBD9B4');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 96, 62, 0.45)';
  ctx.lineWidth = Math.max(1, size * 0.022);
  ctx.stroke();
  // 肚皮年轮
  ctx.strokeStyle = 'rgba(170, 140, 92, 0.35)';
  ctx.lineWidth = Math.max(1, size * 0.018);
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.22, r * 0.36, 0.15, Math.PI - 0.15);
  ctx.stroke();

  // 眼睛
  const blink = !reduced && (t % 3.6) > 3.45;
  ctx.fillStyle = '#2E3A26';
  if (mood === 'sleepy' || blink) {
    ctx.lineWidth = Math.max(1.4, size * 0.03);
    ctx.strokeStyle = '#2E3A26';
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + side * r * 0.36, cy - r * 0.08, r * 0.15, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  } else {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + side * r * 0.36, cy - r * 0.1, r * 0.1, r * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(cx + side * r * 0.36 - r * 0.03, cy - r * 0.15, r * 0.035, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2E3A26';
    }
  }
  // 腮红
  ctx.fillStyle = 'rgba(240, 170, 160, 0.5)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * r * 0.62, cy + r * 0.16, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 嘴
  ctx.strokeStyle = '#5A4632';
  ctx.lineWidth = Math.max(1, size * 0.022);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (mood === 'happy') {
    ctx.arc(cx, cy + r * 0.12, r * 0.16, 0.1, Math.PI - 0.1);
  } else if (mood === 'worried') {
    ctx.arc(cx, cy + r * 0.42, r * 0.13, Math.PI + 0.25, Math.PI * 2 - 0.25);
  } else {
    ctx.arc(cx, cy + r * 0.16, r * 0.11, 0.2, Math.PI - 0.2);
  }
  ctx.stroke();

  // 睡眠 Zzz
  if (mood === 'sleepy') {
    ctx.fillStyle = 'rgba(255, 247, 226, 0.85)';
    ctx.font = `700 ${size * 0.2}px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    const zx = cx + r * 1.0;
    const zy = cy - r * 1.1 - (reduced ? 0 : ((t * 6) % 8));
    ctx.fillText('z', zx, zy);
    ctx.font = `700 ${size * 0.15}px ${FONT_STACK}`;
    ctx.fillText('z', zx + size * 0.12, zy - size * 0.12);
  }
  // 开心小星星
  if (mood === 'happy') {
    ctx.fillStyle = '#FFE08A';
    ctx.font = `700 ${size * 0.22}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('✦', cx + r * 1.25, cy - r * 0.9 + Math.sin(t * 5) * 2);
  }
  ctx.restore();
  void SHAPES;
}
