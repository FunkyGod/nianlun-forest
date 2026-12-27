// 《年轮之森》实机录制自动操作规划器：读取浏览器内真实对局状态，枚举当前块的
// 合法旋转/平移落点，并用核心结算规则评估局面，选出让棋盘保持低矮、尽量合并/开花的落点。
// 仅用于决定按键（旋转数次 + 平移 dx 格 + 硬降），不修改任何游戏状态；录制画面 100% 真实对局。
import { Game, W, H } from '../src/core/engine.js';

function cloneSim(src) {
  const sim = Object.create(Game.prototype);
  Object.assign(sim, {
    opts: src.opts,
    rng: src.rng,
    grid: src.grid.map((r) => r.slice()),
    active: src.active ? { ...src.active, cells: src.active.cells.map((c) => ({ ...c })) } : null,
    bag: src.bag.slice(),
    queue: src.queue.slice(),
    hold: src.hold,
    holdUsed: src.holdUsed,
    state: src.state,
    paused: false,
    overReason: null,
    score: src.score,
    level: src.level,
    lockedCount: src.lockedCount,
    maxTile: src.maxTile,
    maxChain: src.maxChain,
    maxEcho: src.maxEcho,
    mergeCount: src.mergeCount,
    bloomCount: src.bloomCount,
    rowsCleared: src.rowsCleared,
    winReached: src.winReached,
    winAcknowledged: true,
    winPending: false,
    dropTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    lockMaxChain: 0,
    lastResolve: null,
    lastEvents: [],
    seedCells: new Set(),
  });
  return sim;
}

export function evaluateBoard(sim, res) {
  if (sim.state === 'over') return -1e9;
  const grid = sim.grid;
  const heights = [];
  let holes = 0;
  for (let x = 0; x < W; x++) {
    let top = -1;
    for (let y = H - 1; y >= 0; y--) {
      if (grid[y][x] !== 0) { top = y; break; }
    }
    heights.push(top + 1);
    if (top >= 0) {
      for (let y = 0; y < top; y++) if (grid[y][x] === 0) holes++;
    }
  }
  const sumH = heights.reduce((a, b) => a + b, 0);
  const maxH = Math.max(...heights);
  let bump = 0;
  for (let x = 1; x < W; x++) bump += Math.abs(heights[x] - heights[x - 1]);
  let filled = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y][x]) filled++;

  let score = 0;
  score += (res.score || 0) * 1.0;
  score += (res.bloomCount || 0) * 180;
  score += (res.mergeCount || 0) * 10;
  score += (res.chain || 0) * 25;
  score -= sumH * 4.0;
  score -= maxH * 8.0;
  if (maxH >= 8) score -= (maxH - 7) * 120;
  score -= holes * 22;
  score -= bump * 2.5;
  score -= filled * 1.5;
  if (maxH - 1 >= 8) score -= 400;
  return score;
}

/** 从页面读取的真实对局状态构造规划器输入 */
export function fromLiveState(st) {
  return Object.assign(Object.create(Game.prototype), {
    opts: { slowStart: !!st.slowStart },
    rng: () => 0.5,
    grid: st.grid,
    active: st.active ? { ...st.active, cells: st.active.cells.map((c) => ({ ...c })) } : null,
    bag: st.bag ? st.bag.slice() : [],
    queue: st.queue ? st.queue.slice() : [],
    hold: st.hold ?? null,
    holdUsed: !!st.holdUsed,
    state: st.state,
    paused: false,
    score: st.score || 0,
    level: st.level || 1,
    lockedCount: st.lockedCount || 0,
    maxTile: 0,
    maxChain: 0,
    maxEcho: 0,
    mergeCount: 0,
    bloomCount: 0,
    rowsCleared: 0,
    winReached: false,
    winAcknowledged: true,
    winPending: false,
    dropTimer: 0,
    lockTimer: 0,
    lockResets: 0,
    lockMaxChain: 0,
    lastResolve: null,
    lastEvents: [],
    seedCells: new Set(),
  });
}

/**
 * 返回当前块的最佳操作：{ rot: 顺时针旋转次数(0..3), dx: 右正左负的平移格数, value }。
 * 调用方按顺序发送 ArrowUp × rot、ArrowLeft/Right × |dx|、空格硬降即可。
 */
export function planMove(st) {
  const sim = fromLiveState(st);
  if (!sim.active) return null;
  let best = null;
  const seen = new Set();
  let rotBase = sim;
  for (let rot = 0; rot < 4; rot++) {
    if (rot > 0) {
      const next = cloneSim(rotBase);
      if (!next.rotate(1)) break;
      rotBase = next;
    }
    for (let dx = -6; dx <= 6; dx++) {
      const cand0 = cloneSim(rotBase);
      let ok = true;
      if (dx !== 0) {
        const dir = Math.sign(dx);
        for (let i = 0; i < Math.abs(dx); i++) {
          if (!cand0.move(dir)) { ok = false; break; }
        }
      }
      if (!ok) continue;
      const key = `${cand0.active.type}|${cand0.active.cells.map((c) => `${c.x},${c.y - cand0.active.y}:${c.v}`).sort().join('.')}|${cand0.active.x}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cand = cloneSim(cand0);
      cand.hardDrop();
      const val = evaluateBoard(cand, cand.lastResolve || {});
      if (!best || val > best.val) best = { rot, dx, val, lastResolve: cand.lastResolve };
    }
  }
  return best ? { rot: best.rot, dx: best.dx, value: best.val } : null;
}
