// Feed 沉浸流场景：展示画面与自绘主入口（单击进入详情）
export function createFeed(ctx) {
  const { ui, art, audio } = ctx;
  let time = 0;
  let pressed = false;
  let tapFx = 0;
  let mounted = true;
  let btn = { x: 0, y: 0, w: 0, h: 0 };

  function layout() {
    const safe = ui.safe;
    const cx = (safe.left + safe.right) / 2;
    let half = Math.min(cx - safe.left, safe.right - cx);
    const h = Math.max(48, Math.min(58, ui.H * 0.072));
    const y = safe.bottom - 44 - h;
    // 与按钮纵向区间重叠的避让区：对称收窄按钮宽度而不是整体跳位
    const gap = 8;
    for (const a of ui.avoids) {
      if (!a) continue;
      if (a.bottom + gap <= y || a.top - gap >= y + h) continue;
      if (a.left >= cx) half = Math.min(half, a.left - cx - gap);
      else if (a.right <= cx) half = Math.min(half, cx - a.right - gap);
    }
    const w = Math.min(ui.W * 0.72, Math.max(140, half * 2 - 12));
    btn = { x: cx - w / 2, y, w, h };
  }

  function pointerDown(x, y) {
    audio.unlock();
    layout();
    pressed = x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
    if (!pressed) { tapFx = time + 0.45; audio.play('softdrop', 0.35); }
    return null;
  }

  function pointerUp(x, y) {
    if (!pressed) return null;
    pressed = false;
    layout();
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      audio.play('button', 0.6);
      return 'enter-detail';
    }
    return null;
  }

  function pointerCancel() { pressed = false; }

  function update(dt) { time += dt; }

  function render() {
    const ctx = ui.ctx;
    const W = ui.W, H = ui.H;
    layout();
    ui.begin();
    // 全幅背景（用游戏内原创美术铺满，保持统一构图）
    ui.drawCover(art['bg/sky.webp'], 0, 0, W, H);
    // forest 山林半透明叠层
    ctx.save();
    if (art['bg/forest.webp']) {
      const iw = art['bg/forest.webp'].naturalWidth || 1;
      const ih = art['bg/forest.webp'].naturalHeight || 1;
      const s = Math.max(W / iw, H / ih);
      const dw = iw * s, dh = ih * s;
      ctx.globalAlpha = 0.96;
      ctx.drawImage(art['bg/forest.webp'], (W - dw) / 2, H - dh * 0.82, dw, dh);
    }
    ctx.restore();
    ui.drawCover(art['bg/grass.webp'], 0, H * 0.68, W, H * 0.32);
    // 花树（2048）
    const bob = Math.sin(time * 1.2) * 4;
    if (art['bg/tree-2048.webp']) {
      const tw = Math.min(W * 0.86, 420);
      const th = tw * 0.89;
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.drawImage(art['bg/tree-2048.webp'], (W - tw) / 2, ui.safe.top + H * 0.10 + bob, tw, th);
      ctx.restore();
    }

    const safe = ui.safe;
    const cx = (safe.left + safe.right) / 2;
    const half = Math.min(cx - safe.left, safe.right - cx);
    const topBand = Math.max(safe.top + 10, H * 0.055);

    // 标题
    const titleSize = Math.min(54, Math.max(34, half * 0.44));
    ui.text('年轮之森', cx + 2, topBand + titleSize * 0.62 + 3, {
      size: titleSize, weight: 900, color: 'rgba(24,38,30,0.55)',
    });
    ui.text('年轮之森', cx, topBand + titleSize * 0.62, {
      size: titleSize, weight: 900, color: '#FFF3CF', stroke: '#263E30', strokeW: 8,
    });

    // 玩法关键词胶囊
    const pillText = '2048 × 俄罗斯方块';
    const pillFs = Math.min(16, Math.max(12, half * 0.125));
    const pw = Math.min(half * 2 - 24, 230), ph = pillFs + 16;
    const py = topBand + titleSize * 1.12 + 10;
    ui.panel(cx - pw / 2, py, pw, ph, { fill: 'rgba(43,61,51,0.92)', stroke: '#FFE9A8', lineWidth: 2, radius: ph / 2, shadow: false });
    ui.text(pillText, cx, py + ph / 2 + 1, { size: pillFs, weight: 800, color: '#FFE9A8' });

    // 展示核心玩法：彩色数字方块组（使用游戏瓦片素材 + 数字）
    const demoTypes = [
      ['T', [0, 4, 5, 6, 7]], ['I', [0, 5, 6, 7, 8]], ['O', [0, 6, 7]]
    ];
    void demoTypes;
    const tileVals = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
    const tileSize = Math.min(54, Math.max(36, half * 0.42));
    const cols = 4, rows = 3;
    const gap = 10;
    const gridW = cols * tileSize + (cols - 1) * gap;
    const gridH = rows * tileSize + (rows - 1) * gap;
    const gx = cx - gridW / 2;
    const gy = Math.max(py + ph + 22, H * 0.42);
    const shown = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4];
    for (let i = 0; i < shown.length; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      const v = shown[i];
      const px = gx + c * (tileSize + gap);
      const rr2 = gy + r * (tileSize + gap);
      const float = Math.sin(time * 1.6 + i * 0.7) * 2.2;
      const key = `tiles/${v}.png`;
      const img = art[key];
      ctx.save();
      ctx.translate(px + tileSize / 2, rr2 + tileSize / 2 + float);
      const rot = Math.sin(time * 0.8 + i) * 0.035;
      ctx.rotate(rot);
      if (img) {
        ctx.drawImage(img, -tileSize / 2, -tileSize / 2, tileSize, tileSize);
      } else {
        ui.rr(-tileSize / 2, -tileSize / 2, tileSize, tileSize, tileSize * 0.16);
        ctx.fillStyle = '#F6ECD3'; ctx.fill();
      }
      const fs = tileSize * (String(v).length <= 2 ? 0.44 : String(v).length === 3 ? 0.34 : 0.27);
      const ink = v >= 256 ? '#FFF7E2' : '#33270F';
      ui.text(v, 0, 1, { size: fs, weight: 900, color: ink });
      ctx.restore();
    }

    // 芽灵
    if (art['actors/sprout-cheer.png']) {
      const sp = Math.min(96, tileSize * 1.7);
      const sx = Math.max(safe.left + sp * 0.35, gx - sp * 0.55);
      const sy = Math.min(safe.bottom - 120, gy + gridH - sp * 0.35 + Math.sin(time * 2.2) * 3);
      ui.drawFit(art['actors/sprout-cheer.png'], sx, sy, sp, sp);
    }
    if (art['actors/sprout-idle.png']) {
      const sp = Math.min(78, tileSize * 1.4);
      const sx = Math.min(safe.right - sp * 0.35, gx + gridW + sp * 0.2);
      const sy = Math.min(safe.bottom - 110, gy + tileSize * 0.9 + Math.sin(time * 2 + 1) * 3);
      ui.drawFit(art['actors/sprout-idle.png'], sx, sy, sp, sp);
    }

    // 主入口按钮（自绘，整块热区在安全区并避开避让区）
    const pressedOff = pressed ? 1.5 : 0;
    const glow = 0.5 + 0.5 * Math.sin(time * 3.2);
    ctx.save();
    ui.rr(btn.x - 2, btn.y - 2, btn.w + 4, btn.h + 4, btn.h / 2 + 2);
    ctx.strokeStyle = `rgba(255, 233, 168, ${0.35 + glow * 0.35})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    ui.button('enter-detail', '进入森林', btn.x, btn.y, btn.w, btn.h, 'primary', {
      radius: btn.h / 2, pressed, size: 21,
    });
    const tip = '轻点进入完整游戏 · 拖动移动 · 轻点旋转';
    ui.text(tip, cx, btn.y - 16, { size: 12, weight: 700, color: '#FFF8E8', stroke: 'rgba(28,44,35,0.85)', strokeW: 3 });

    // 点按草地的即时反馈
    if (tapFx > time) {
      const a = Math.max(0, (tapFx - time) / 0.45);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#FFE9A8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, H * 0.86, (1 - a) * 40 + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  return { layout, pointerDown, pointerUp, pointerCancel, update, render, mount() { mounted = true; }, unmount() { mounted = false; }, get mounted() { return mounted; } };
}
