// 全屏背景 Canvas：天空、山谷、眠树（随最高块成长）、苔石灵、风与光尘

import { seasonForLevel } from './palette.js';
import { MILESTONES } from '../core/config.js';

const DUST = 7;

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function growthStage(maxTile) {
  let s = 0;
  for (let i = 0; i < MILESTONES.length; i++) {
    if (maxTile >= MILESTONES[i]) s = i + 1;
  }
  return s; // 0..5
}

export class BackgroundRenderer {
  constructor(canvas, art = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.art = art || {};
    this.w = 320;
    this.h = 568;
    this.dpr = 1;
    this.time = 0;
    this.pool = null;
    this.petalTimer = 0;
    this.over = 0;
    this.win = 0;
  }

  resize(w, h, dpr) {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setPool(pool) { this.pool = pool; }

  /**
   * @param {object} opts {level, maxTile, topRow, paused, reducedMotion, winCelebration, gameOver, dt}
   */
  draw(dt, opts = {}) {
    const ctx = this.ctx;
    const w = this.w, h = this.h;
    const reduced = !!opts.reducedMotion;
    const dtc = opts.paused ? 0 : dt;
    this.time += dtc * (reduced ? 0.25 : 1);
    const t = this.time;
    const level = opts.level || 1;
    const season = seasonForLevel(level);
    const maxTile = opts.maxTile || 0;
    const stage = growthStage(maxTile);
    const topRow = opts.topRow == null ? -1 : opts.topRow;
    const danger = topRow >= 8 ? 1 : (topRow >= 7 ? 0.5 : 0);
    const win = opts.winCelebration ? 1 : 0;
    this.win = lerp(this.win, win, 0.04);
    this.over = lerp(this.over, opts.gameOver ? 1 : 0, 0.05);
    const wind = clamp((level - 1) / 20, 0, 1) + danger * 0.25;

    const art = this.art;
    const hasArt = !!(art['bg/sky.webp'] && art['bg/forest.webp'] && art['bg/grass.webp']);
    if (hasArt) {
      this.drawArtBackdrop(ctx, w, h, season, maxTile, this.win, t, reduced);
    } else {
      // 1. 天空
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      sky.addColorStop(0, season.skyTop);
      sky.addColorStop(0.55, season.skyMid);
      sky.addColorStop(1, season.skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // 2. 暖光 / 季节光
      const sunX = w * 0.2, sunY = h * 0.13;
      const sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.55);
      sg.addColorStop(0, 'rgba(255, 246, 214, 0.55)');
      sg.addColorStop(0.5, 'rgba(255, 240, 200, 0.18)');
      sg.addColorStop(1, 'rgba(255, 240, 200, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h * 0.8);

      // 3. 远景云（最慢）
      const cloudDrift = reduced ? 0 : t * 4;
      this.drawCloud(ctx, ((w * 0.68 + cloudDrift * 0.5) % (w + 160)) - 80, h * 0.12, w * 0.28, season.cloud, 0.55);
      this.drawCloud(ctx, ((w * 0.12 + cloudDrift * 0.32) % (w + 160)) - 80, h * 0.21, w * 0.2, season.cloud, 0.42);
      this.drawCloud(ctx, ((w * 0.9 + cloudDrift * 0.4) % (w + 160)) - 80, h * 0.3, w * 0.16, season.cloud, 0.3);

      // 4. 远山（两层）
      this.drawHills(ctx, w, h, season.hillFar, 0.6, 0.045, 0.01);
      this.drawHills(ctx, w, h, season.hillMid, 0.68, 0.055, 1.7);

      // 5. 山谷雾
      const mist = ctx.createLinearGradient(0, h * 0.55, 0, h * 0.78);
      mist.addColorStop(0, 'rgba(255, 252, 240, 0)');
      mist.addColorStop(0.6, 'rgba(255, 252, 240, 0.26)');
      mist.addColorStop(1, 'rgba(255, 252, 240, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, h * 0.55, w, h * 0.24);

      // 6. 中景森林剪影（左右）
      this.drawForest(ctx, w, h, season, t, wind, reduced);

      // 7. 眠树（随最高块成长）
      this.drawTree(ctx, w, h, season, stage, t, wind, reduced, this.win);

      // 8. 地面与树根
      const groundY = h * 0.78;
      const gg = ctx.createLinearGradient(0, groundY, 0, h);
      gg.addColorStop(0, season.ground);
      gg.addColorStop(1, this.shade(season.ground, -0.25));
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.moveTo(0, groundY + h * 0.02);
      ctx.quadraticCurveTo(w * 0.3, groundY - h * 0.015, w * 0.55, groundY + h * 0.012);
      ctx.quadraticCurveTo(w * 0.8, groundY + h * 0.03, w, groundY - h * 0.005);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // 树根
      ctx.save();
      ctx.strokeStyle = season.treeTrunk;
      ctx.globalAlpha = 0.55;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(5, w * 0.022);
      const rootX = w * 0.8;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(rootX + (i - 1.5) * w * 0.012, groundY + h * 0.005);
        ctx.quadraticCurveTo(rootX + (i - 1.5) * w * 0.05, groundY + h * 0.03, rootX + (i - 1.5) * w * 0.09, groundY + h * 0.055 + (i % 2) * h * 0.012);
        ctx.stroke();
      }
      ctx.restore();

      // 9. 苔石灵（眨眼）
      this.drawMossStones(ctx, w, h, groundY, season, t, reduced);

      // 10. 草叶（近景，随风）
      this.drawGrass(ctx, w, h, groundY, season, t, wind, reduced);

    }

    // 11. 风线与落叶
    this.drawWind(ctx, w, h, season, t, wind, reduced, level);

    // 12. 光尘（固定 7 个环境光点）
    this.drawDust(ctx, w, h, t, reduced, season);

    // 13. 胜利花瓣雨（使用共享粒子池，bg 层）
    if (this.pool && this.win > 0.05) {
      this.petalTimer -= dt;
      if (this.petalTimer <= 0 && !reduced) {
        this.petalTimer = 0.16;
        const n = this.win > 0.6 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          this.pool.spawn({
            layer: 'bg', kind: 'petal', shape: 'petal',
            x: Math.random() * w, y: -8,
            vx: (Math.random() - 0.5) * 30, vy: 38 + Math.random() * 40,
            gravity: 6, life: 0, maxLife: 3.2 + Math.random() * 1.2,
            size: 4 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#F7C6D2' : '#FFE9A8',
            rot: Math.random() * 6, vr: (Math.random() - 0.5) * 3,
          });
        }
      }
    }

    // 14. 危险 / 树眠 氛围
    if (danger > 0) {
      const dg = ctx.createLinearGradient(0, 0, 0, h * 0.5);
      dg.addColorStop(0, `rgba(214, 228, 246, ${0.12 + 0.1 * danger})`);
      dg.addColorStop(1, 'rgba(214, 228, 246, 0)');
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, w, h * 0.5);
    }
    if (this.over > 0.01) {
      ctx.fillStyle = `rgba(22, 30, 40, ${0.38 * this.over})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 顶部柔光与底部暗角，收拢视线
    const topGlow = ctx.createLinearGradient(0, 0, 0, h * 0.18);
    topGlow.addColorStop(0, 'rgba(255, 250, 232, 0.22)');
    topGlow.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, w, h * 0.18);
  }

  shade(hex, amt) {
    const c = hex.replace('#', '');
    const n = parseInt(c, 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r = lerp(r, 255, amt); g = lerp(g, 255, amt); b = lerp(b, 255, amt); }
    else { r = lerp(r, 0, -amt); g = lerp(g, 0, -amt); b = lerp(b, 0, -amt); }
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  }

  drawCover(ctx, img, w, h, ox = 0, oy = 0) {
    const iw = img.naturalWidth || img.width || 864;
    const ih = img.naturalHeight || img.height || 1536;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (w - dw) / 2 + ox, (h - dh) / 2 + oy, dw, dh);
  }

  drawArtBackdrop(ctx, w, h, season, maxTile, win, t, reduced) {
    const art = this.art;
    this.drawCover(ctx, art['bg/sky.webp'], w, h, 0, 0);
    // 季节轻微滤色（仅背景）
    const tint = {
      spring: 'rgba(255, 214, 224, 0.05)',
      summer: 'rgba(140, 220, 185, 0.05)',
      autumn: 'rgba(255, 190, 110, 0.09)',
      winter: 'rgba(165, 198, 255, 0.13)',
    }[season.key];
    if (tint) {
      ctx.save();
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    // 中景森林（低频横向视差）
    const px = reduced ? 0 : Math.sin(t * 0.12) * w * 0.006;
    this.drawCover(ctx, art['bg/forest.webp'], w, h, px, 0);
    // 眠树五态（按最高年轮向下取档）
    let treeKey = '0';
    if (win > 0.3 || maxTile >= 2048) treeKey = '2048';
    else if (maxTile >= 512) treeKey = '512';
    else if (maxTile >= 128) treeKey = '128';
    else if (maxTile >= 32) treeKey = '32';
    const tree = art[`bg/tree-${treeKey}.webp`];
    if (tree) {
      // 眠树主意象：宽约 0.94W、水平居中，树冠落在托盘与盘顶的空隙，树干在棋盘后
      const tw = w * 0.94;
      const th = tw * 8 / 9;
      const tx = (w - tw) / 2 + (reduced ? 0 : Math.sin(t * 0.45) * 1.2);
      const ty = h * 0.015;
      ctx.drawImage(tree, tx, ty, tw, th);
    }
    // 近景草地
    const gx = reduced ? 0 : Math.sin(t * 0.2) * w * 0.003;
    this.drawCover(ctx, art['bg/grass.webp'], w, h, gx, 0);
  }

  drawCloud(ctx, x, y, size, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.5, size * 0.17, 0, 0, Math.PI * 2);
    ctx.ellipse(x - size * 0.22, y + size * 0.03, size * 0.28, size * 0.13, 0, 0, Math.PI * 2);
    ctx.ellipse(x + size * 0.2, y + size * 0.04, size * 0.32, size * 0.14, 0, 0, Math.PI * 2);
    ctx.ellipse(x + size * 0.02, y - size * 0.08, size * 0.26, size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHills(ctx, w, h, color, base, amp, phase) {
    const y0 = h * base;
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, y0 + Math.sin(phase) * h * amp);
    for (let i = 1; i <= 8; i++) {
      const x = (i / 8) * w;
      const y = y0 + Math.sin(phase + i * 0.9) * h * amp - Math.sin(i * 0.5 + phase) * h * 0.012;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawForest(ctx, w, h, season, t, wind, reduced) {
    const baseY = h * 0.76;
    ctx.save();
    ctx.globalAlpha = 0.72;
    // 左侧树丛
    const clusters = [
      { x: w * 0.05, s: w * 0.16, c: season.hillMid },
      { x: w * 0.16, s: w * 0.12, c: this.shade(season.hillMid, -0.12) },
      { x: w * 0.96, s: w * 0.14, c: season.hillMid },
    ];
    for (let k = 0; k < clusters.length; k++) {
      const cl = clusters[k];
      ctx.fillStyle = cl.c;
      ctx.beginPath();
      ctx.ellipse(cl.x, baseY - cl.s * 0.1, cl.s, cl.s * 0.75, 0, 0, Math.PI * 2);
      ctx.ellipse(cl.x - cl.s * 0.4, baseY, cl.s * 0.65, cl.s * 0.45, 0, 0, Math.PI * 2);
      ctx.ellipse(cl.x + cl.s * 0.45, baseY + 2, cl.s * 0.6, cl.s * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 细小树影
    ctx.strokeStyle = this.shade(season.treeTrunk, 0.1);
    ctx.lineWidth = Math.max(2, w * 0.008);
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const x = w * (0.07 + i * 0.055);
      const sway = reduced ? 0 : Math.sin(t * 1.3 + i) * (2 + wind * 6);
      ctx.beginPath();
      ctx.moveTo(x, baseY + 4);
      ctx.quadraticCurveTo(x + sway * 0.4, baseY - h * 0.05, x + sway, baseY - h * 0.1 - i * 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawTree(ctx, w, h, season, stage, t, wind, reduced, win) {
    const baseX = w * 0.8;
    const baseY = h * 0.785;
    const treeH = h * 0.4;
    const sway = reduced ? 0 : Math.sin(t * 0.8) * (2 + wind * 5);
    ctx.save();

    // 树干（上细下粗的贝塞尔轮廓）
    const trunkW = Math.max(10, w * 0.04);
    ctx.fillStyle = season.treeTrunk;
    ctx.beginPath();
    ctx.moveTo(baseX - trunkW * 0.85, baseY);
    ctx.bezierCurveTo(baseX - trunkW * 0.55, baseY - treeH * 0.3, baseX - trunkW * 0.4 + sway * 0.3, baseY - treeH * 0.62, baseX - trunkW * 0.25 + sway, baseY - treeH);
    ctx.lineTo(baseX + trunkW * 0.25 + sway, baseY - treeH);
    ctx.bezierCurveTo(baseX + trunkW * 0.45 + sway * 0.3, baseY - treeH * 0.6, baseX + trunkW * 0.6, baseY - treeH * 0.28, baseX + trunkW * 0.9, baseY);
    ctx.closePath();
    ctx.fill();

    // 树皮纹
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.22)';
    ctx.lineWidth = 1.2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(baseX + i * trunkW * 0.28, baseY - treeH * 0.06);
      ctx.quadraticCurveTo(baseX + i * trunkW * 0.32 + sway * 0.3, baseY - treeH * 0.4, baseX + i * trunkW * 0.16 + sway * 0.8, baseY - treeH * 0.72);
      ctx.stroke();
    }

    const topX = baseX + sway;
    const topY = baseY - treeH;

    // 树枝（随成长阶段增加）
    const branches = [
      { x: topX - w * 0.09, y: topY + treeH * 0.2, len: w * 0.11, a: -0.7 },
      { x: topX + w * 0.09, y: topY + treeH * 0.18, len: w * 0.1, a: -0.5 },
    ];
    if (stage >= 1) branches.push({ x: topX - w * 0.04, y: topY + treeH * 0.05, len: w * 0.1, a: -1.15 });
    if (stage >= 2) branches.push({ x: topX + w * 0.05, y: topY + treeH * 0.04, len: w * 0.11, a: -1.9 });
    if (stage >= 3) branches.push({ x: topX - w * 0.13, y: topY + treeH * 0.3, len: w * 0.09, a: -0.4 });
    ctx.strokeStyle = season.treeTrunk;
    ctx.lineCap = 'round';
    for (const b of branches) {
      const sw = reduced ? 0 : Math.sin(t * 1.1 + b.a) * (1 + wind * 3);
      ctx.lineWidth = Math.max(3, w * 0.014);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + Math.cos(b.a) * b.len * 0.5, b.y + Math.sin(b.a) * b.len * 0.5 - 3, b.x + Math.cos(b.a) * b.len + sw, b.y + Math.sin(b.a) * b.len);
      ctx.stroke();
    }

    // 树冠（阶段 0 是沉睡的稀疏轮廓，逐步丰满）
    const blobs = [
      { dx: -0.1, dy: -0.02, r: 0.085, need: 1 },
      { dx: 0.09, dy: -0.03, r: 0.08, need: 1 },
      { dx: -0.02, dy: -0.1, r: 0.095, need: 2 },
      { dx: -0.16, dy: 0.03, r: 0.065, need: 2 },
      { dx: 0.15, dy: 0.02, r: 0.07, need: 3 },
      { dx: 0.03, dy: 0.04, r: 0.075, need: 3 },
      { dx: -0.08, dy: -0.16, r: 0.07, need: 4 },
      { dx: 0.08, dy: -0.14, r: 0.065, need: 4 },
      { dx: 0.0, dy: -0.02, r: 0.1, need: 5 },
    ];
    const cw = w * 1.0;
    const pulse = 0.9 + 0.1 * Math.sin(t * 1.6);
    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      const visible = stage >= b.need || win > 0.2;
      const grow = stage >= b.need ? 1 : (win > 0.2 ? 0.75 : 0);
      if (grow <= 0) continue;
      const bx = topX + b.dx * cw + (reduced ? 0 : Math.sin(t * 0.9 + i) * (1 + wind * 4));
      const by = topY + b.dy * h + (reduced ? 0 : Math.cos(t * 0.7 + i) * 1.5);
      const br = b.r * w * grow;
      const grad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.35, br * 0.1, bx, by, br);
      const c1 = season.treeLeaf2;
      const c2 = season.treeLeaf;
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.save();
      ctx.globalAlpha = visible ? 0.9 * pulse : 0.2;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.arc(bx - br * 0.55, by + br * 0.28, br * 0.72, 0, Math.PI * 2);
      ctx.arc(bx + br * 0.55, by + br * 0.25, br * 0.7, 0, Math.PI * 2);
      ctx.arc(bx + br * 0.1, by - br * 0.45, br * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 花苞（阶段 4）与满树花（阶段 5 / 胜利）
    if (stage >= 4 || win > 0.1) {
      const flowerN = stage >= 5 || win > 0.5 ? 16 : 6;
      ctx.save();
      for (let i = 0; i < flowerN; i++) {
        const a = i * 2.399;
        const rad = (0.05 + (i % 5) * 0.022) * w;
        const fx = topX + Math.cos(a) * rad * 1.15;
        const fy = topY - h * 0.03 + Math.sin(a) * rad * 0.8;
        const fs = Math.max(2.5, w * 0.008 + (i % 3));
        ctx.globalAlpha = (0.6 + 0.4 * Math.sin(t * 2 + i)) * (stage >= 5 || win > 0.5 ? 0.95 : 0.65);
        ctx.fillStyle = i % 3 === 0 ? '#FFF4D6' : (i % 3 === 1 ? '#F7C6D2' : '#FFE3A6');
        ctx.beginPath();
        ctx.arc(fx, fy, fs, 0, Math.PI * 2);
        ctx.fill();
        if (i % 4 === 0) {
          ctx.fillStyle = 'rgba(255, 250, 220, 0.5)';
          ctx.beginPath(); ctx.arc(fx, fy, fs * 1.9, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    // 沉睡的 Zzz（开局阶段 0 且未在游戏中成长时，极淡）
    ctx.restore();
  }

  drawMossStones(ctx, w, h, groundY, season, t, reduced) {
    const stones = [
      { x: w * 0.08, y: groundY + h * 0.035, r: w * 0.045 },
      { x: w * 0.92, y: groundY + h * 0.05, r: w * 0.038 },
    ];
    const blinkPhase = (t % 4.2) / 4.2;
    const eyeOpen = reduced ? 1 : (blinkPhase > 0.94 ? 0.15 : 1);
    for (const s of stones) {
      ctx.save();
      ctx.fillStyle = this.shade(season.ground, -0.18);
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.r * 1.25, s.r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(150, 190, 130, 0.55)';
      ctx.beginPath();
      ctx.ellipse(s.x - s.r * 0.2, s.y - s.r * 0.35, s.r * 0.8, s.r * 0.42, -0.2, 0, Math.PI * 2);
      ctx.fill();
      // 眼睛
      ctx.fillStyle = '#243026';
      const ex = s.r * 0.26;
      ctx.beginPath();
      ctx.ellipse(s.x - ex, s.y + s.r * 0.02, s.r * 0.08, s.r * 0.12 * eyeOpen, 0, 0, Math.PI * 2);
      ctx.ellipse(s.x + ex, s.y + s.r * 0.02, s.r * 0.08, s.r * 0.12 * eyeOpen, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawGrass(ctx, w, h, groundY, season, t, wind, reduced) {
    ctx.save();
    ctx.strokeStyle = season.grass;
    ctx.lineCap = 'round';
    const n = 26;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * w + Math.sin(i * 3.1) * 4;
      const baseY = groundY + h * 0.02 + Math.sin(i * 1.7) * h * 0.012;
      const len = h * (0.02 + (i % 4) * 0.007);
      const sway = reduced ? 0 : Math.sin(t * 1.8 + i * 0.7) * (3 + wind * 9);
      ctx.lineWidth = Math.max(1.2, w * 0.004);
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x + sway * 0.4, baseY - len * 0.6, x + sway, baseY - len);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWind(ctx, w, h, season, t, wind, reduced, level) {
    if (reduced) return;
    const streaks = Math.min(7, Math.floor(level / 3));
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 252, 240, 0.32)';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (let i = 0; i < streaks; i++) {
      const speed = 34 + i * 9 + wind * 40;
      const x = ((t * speed + i * 97) % (w + 120)) - 60;
      const y = h * (0.16 + ((i * 0.137) % 0.58)) + Math.sin(t * 1.2 + i) * 8;
      const len = 22 + (i % 3) * 12;
      ctx.globalAlpha = 0.2 + 0.25 * Math.sin(t * 1.5 + i) ** 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y - 4, x + len, y);
      ctx.stroke();
    }
    // 飘叶
    const leaves = Math.min(4, Math.floor(level / 5));
    for (let i = 0; i < leaves; i++) {
      const x = ((t * (24 + i * 7) + i * 131) % (w + 40)) - 20;
      const y = h * (0.2 + ((i * 0.23) % 0.5)) + Math.sin(t * 2 + i * 2) * 12;
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.translate(x, y);
      ctx.rotate(t * 2 + i);
      ctx.fillStyle = season.accent;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawDust(ctx, w, h, t, reduced, season) {
    ctx.save();
    for (let i = 0; i < DUST; i++) {
      const speed = 4 + (i % 3) * 3;
      const x = ((i * 0.173 * w + (reduced ? 0 : t * speed)) % w + w) % w;
      const y = h * (0.18 + ((i * 0.127) % 0.6)) + Math.sin(t * 0.9 + i * 1.7) * 10;
      const r = 1.2 + (i % 3) * 0.7;
      const a = 0.28 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.4 + i));
      ctx.globalAlpha = a;
      ctx.fillStyle = i % 2 ? '#FFF4D2' : season.accent;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
