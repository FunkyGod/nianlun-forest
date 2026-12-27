// 输入：触控手势（拖动/轻点/下滑/快速下滑/双击/上滑）+ 键盘
// 手势语义见 DESIGN_v3.md 5.4：
//   左右拖动=移动；轻点=顺时针旋转；按住下拖=软降；快速下滑/双击=硬降；上滑=暂存

export function attachInput({ stage, handlers, getCell }) {
  let pointer = null;
  let pendingTap = null; // 单点旋转延迟：等待约 0.33s 确认不是双击（双击窗口 320ms）
  let softKeyDown = false;
  let downKeyDown = false;
  const TAP_DELAY = 330;
  const DOUBLE_TAP_WINDOW = 320;
  const DOUBLE_TAP_DIST_FACTOR = 0.7;
  const TAP_MAX_DIST_FACTOR = 0.42;
  const TAP_MAX_MS = 360;

  function cancelPendingTap(rotateNow) {
    if (!pendingTap) return;
    const p = pendingTap;
    pendingTap = null;
    clearTimeout(p.timer);
    if (rotateNow) handlers.rotate(1);
  }

  // 取走待旋转的轻点（不立即旋转）：用于双击候选；若第二击最终判定为拖动/下滑/上滑/快速下滑，再补执行旋转
  function takePendingTap() {
    if (!pendingTap) return null;
    const p = pendingTap;
    pendingTap = null;
    clearTimeout(p.timer);
    return p;
  }

  function flushPendingRotate(p) {
    if (p && p.pendingRotateOnDrag && !p.rotateDone) {
      p.rotateDone = true;
      handlers.rotate(1);
    }
  }

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const blocked = () => (handlers.isBlocked ? handlers.isBlocked() : false);

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (blocked()) return;
    if (pointer) return;
    e.preventDefault();
    const t = now();
    // 若存在尚未触发的单点旋转：近距离且 320ms 内视为双击候选（取消旋转，不先转）；
    // 否则把第一击立即结算为旋转，再开始新手势。
    let doubleCandidate = false;
    if (pendingTap) {
      const dt = t - pendingTap.t;
      const dist = Math.hypot(e.clientX - pendingTap.x, e.clientY - pendingTap.y);
      if (dt <= DOUBLE_TAP_WINDOW && dist < getCell() * DOUBLE_TAP_DIST_FACTOR) {
        doubleCandidate = true;
        takePendingTap();
      } else {
        cancelPendingTap(true);
      }
    }
    pointer = {
      id: e.pointerId,
      doubleCandidate,
      pendingRotateOnDrag: doubleCandidate,
      rotateDone: false,
      startX: e.clientX,
      startY: e.clientY,
      anchorX: e.clientX,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: t,
      startT: t,
      moved: false,
      softEngaged: false,
      holdDone: false,
      hardDone: false,
      samples: [{ t, y: e.clientY, x: e.clientX }],
      pointerType: e.pointerType,
    };
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  function onMove(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    e.preventDefault();
    const t = now();
    const cell = getCell();
    const half = Math.max(14, cell * 0.5);
    const totalDx = e.clientX - pointer.startX;
    const totalDy = e.clientY - pointer.startY;

    // 第二击若从双击候选转为拖动/软降/上滑：先补执行第一击的旋转，再执行拖动
    const willMove = Math.abs(e.clientX - pointer.anchorX) >= half;
    const willSoft = !pointer.softEngaged && totalDy > cell * 0.55 && totalDy > Math.abs(totalDx) * 0.8;
    const willHold = !pointer.holdDone && totalDy < -cell * 0.9 && Math.abs(totalDy) > Math.abs(totalDx) * 1.2;
    if (willMove || willSoft || willHold) flushPendingRotate(pointer);

    // 水平连续移动：每越过半格触发一次
    let guard = 0;
    let didMove = false;
    while (guard++ < 4) {
      const dx = e.clientX - pointer.anchorX;
      if (dx >= half) {
        if (handlers.move(1)) { pointer.moved = true; }
        pointer.anchorX += half;
        didMove = true;
      } else if (dx <= -half) {
        if (handlers.move(-1)) { pointer.moved = true; }
        pointer.anchorX -= half;
        didMove = true;
      } else {
        break;
      }
    }
    if (didMove) cancelPendingTap(false);

    // 向下按住：软降
    if (!pointer.softEngaged && totalDy > cell * 0.55 && totalDy > Math.abs(totalDx) * 0.8) {
      pointer.softEngaged = true;
      cancelPendingTap(false);
      handlers.softStart();
    }
    // 向上滑：暂存
    if (!pointer.holdDone && totalDy < -cell * 0.9 && Math.abs(totalDy) > Math.abs(totalDx) * 1.2) {
      pointer.holdDone = true;
      cancelPendingTap(false);
      handlers.hold();
    }

    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    pointer.lastT = t;
    pointer.samples.push({ t, y: e.clientY, x: e.clientX });
    if (pointer.samples.length > 8) pointer.samples.shift();
  }

  function finish(e, cancelled) {
    if (!pointer || (e && e.pointerId !== pointer.id)) return;
    const p = pointer;
    pointer = null;
    try { stage.releasePointerCapture(p.id); } catch (err) { /* ignore */ }
    if (cancelled) {
      if (p.softEngaged) handlers.softEnd();
      flushPendingRotate(p);
      return;
    }
    const t = now();
    const cell = getCell();
    const totalDx = e.clientX - p.startX;
    const totalDy = e.clientY - p.startY;
    const dt = Math.max(1, t - p.startT);

    // 速度：取最近 ~140ms 的采样
    let vy = 0;
    if (p.samples.length >= 2) {
      const last = { t, y: e.clientY };
      let first = p.samples[0];
      for (let i = p.samples.length - 1; i >= 0; i--) {
        if (last.t - p.samples[i].t <= 140) first = p.samples[i];
      }
      const sdt = Math.max(1, last.t - first.t);
      vy = (last.y - first.y) / sdt; // px/ms，向下为正
    }

    if (p.softEngaged) handlers.softEnd();

    const verticalDown = totalDy > 0 && totalDy > Math.abs(totalDx) * 0.9;
    // 快速下滑硬降：速度 >= 0.6px/ms 且位移 >= 1.5 格
    if (!p.holdDone && !p.hardDone && verticalDown && totalDy >= cell * 1.5 && vy >= 0.6) {
      p.hardDone = true;
      cancelPendingTap(false);
      flushPendingRotate(p); // 第二击为快速下滑（非双击轻点）：先补旋转再硬降
      handlers.hardDrop();
      return;
    }
    // 上滑暂存（若移动中未触发）
    if (!p.holdDone && totalDy < -cell * 0.9 && Math.abs(totalDy) > Math.abs(totalDx) * 1.2) {
      p.holdDone = true;
      cancelPendingTap(false);
      flushPendingRotate(p);
      handlers.hold();
      return;
    }
    // 轻点 / 双击：单点旋转延迟约 0.33s 以区分双击；双击直接硬降且不先旋转
    const dist = Math.hypot(totalDx, totalDy);
    if (!p.moved && !p.softEngaged && !p.holdDone && dist < cell * TAP_MAX_DIST_FACTOR && dt < TAP_MAX_MS) {
      if (p.doubleCandidate) {
        cancelPendingTap(false);
        handlers.hardDrop();
      } else {
        cancelPendingTap(false);
        const tap = { t, x: e.clientX, y: e.clientY, timer: null };
        tap.timer = setTimeout(() => {
          if (pendingTap === tap) {
            pendingTap = null;
            handlers.rotate(1);
          }
        }, TAP_DELAY);
        pendingTap = tap;
      }
    }
  }

  function onUp(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    e.preventDefault();
    finish(e, false);
  }

  function onCancel(e) {
    if (!pointer || e.pointerId !== pointer.id) return;
    finish(e, true);
  }

  stage.addEventListener('pointerdown', onDown, { passive: false });
  stage.addEventListener('pointermove', onMove, { passive: false });
  stage.addEventListener('pointerup', onUp, { passive: false });
  stage.addEventListener('pointercancel', onCancel, { passive: false });
  // 阻止 iOS 下拉刷新/双击缩放
  const prevent = (e) => { if (e.cancelable) e.preventDefault(); };
  stage.addEventListener('touchmove', prevent, { passive: false });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------- 键盘 ----------------

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key;
    let handled = true;
    switch (k) {
      case 'ArrowLeft': case 'a': case 'A':
        handlers.move(-1);
        break;
      case 'ArrowRight': case 'd': case 'D':
        handlers.move(1);
        break;
      case 'ArrowUp': case 'x': case 'X':
        handlers.rotate(1);
        break;
      case 'z': case 'Z':
        handlers.rotate(-1);
        break;
      case 'ArrowDown': case 's': case 'S':
        if (!downKeyDown) {
          downKeyDown = true;
          softKeyDown = true;
          handlers.softStart();
        }
        break;
      case ' ':
        if (!e.repeat) handlers.hardDrop();
        break;
      case 'c': case 'C': case 'Shift':
        if (!e.repeat) handlers.hold();
        break;
      case 'p': case 'P': case 'Escape':
        if (!e.repeat) handlers.pause();
        break;
      case 'Enter':
        if (!e.repeat) handlers.confirm();
        break;
      default:
        handled = false;
    }
    if (handled && e.cancelable) e.preventDefault();
  }

  function onKeyUp(e) {
    const k = e.key;
    if (k === 'ArrowDown' || k === 's' || k === 'S') {
      downKeyDown = false;
      if (softKeyDown) {
        softKeyDown = false;
        handlers.softEnd();
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    if (softKeyDown) { softKeyDown = false; handlers.softEnd(); }
    downKeyDown = false;
    if (pointer && pointer.softEngaged) handlers.softEnd();
    pointer = null;
  });

  return function detach() {
    stage.removeEventListener('pointerdown', onDown);
    stage.removeEventListener('pointermove', onMove);
    stage.removeEventListener('pointerup', onUp);
    stage.removeEventListener('pointercancel', onCancel);
    stage.removeEventListener('touchmove', prevent);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
