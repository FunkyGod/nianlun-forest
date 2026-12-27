// 核心结算：合并波 -> 开花 -> 种子/移动格继续合并 -> 循环到稳定
// 纯函数，不依赖 DOM；供实际落子、落点预览与自动化测试共用。

import { W, H, CHAIN_CAP, rowMultiplier } from './config.js';

const keyOf = (x, y) => y * W + x;
const DIRS = [[0, -1], [-1, 0], [1, 0], [0, 1]]; // 下、左、右、上

export function emptyGrid() {
  const g = new Array(H);
  for (let y = 0; y < H; y++) g[y] = new Array(W).fill(0);
  return g;
}

export function cloneGrid(grid) {
  const g = new Array(H);
  for (let y = 0; y < H; y++) g[y] = grid[y].slice();
  return g;
}

export function gridMax(grid) {
  let m = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = grid[y][x];
      if (v > m) m = v;
    }
  }
  return m;
}

/**
 * 把若干格写入盘面并完整结算（锁定 -> 合并波 <-> 开花）。
 * @param {number[][]} baseGrid 结算前的盘面（不会被修改）
 * @param {{x:number,y:number,v:number}[]} cells 新锁定的格子
 * @param {number} level 当前等级（用于开花得分）
 * @returns {{grid:number[][], score:number, chain:number, mergeCount:number,
 *            bloomCount:number, events:object[], seeds:{x:number,y:number,value:number}[],
 *            maxTile:number, reached2048:boolean}}
 */
export function resolveLock(baseGrid, cells, level) {
  const grid = cloneGrid(baseGrid);
  const active = new Array(H);
  for (let y = 0; y < H; y++) active[y] = new Array(W).fill(false);

  for (const c of cells) {
    grid[c.y][c.x] = c.v;
    active[c.y][c.x] = true;
  }

  let chain = 0;
  let score = 0;
  let mergeCount = 0;
  let bloomCount = 0;
  const events = [];
  // 同一锁定内已生成的种子位置（受保护，后续开花不会移除）
  let protectedSeeds = new Set();
  let reached2048 = false;

  // 安全阀：每次合并至少减少 1 格、每次有效开花至少减少 1 格，理论上 <= 66 次
  let guard = 0;

  while (guard++ < 400) {
    // ---------- 1. 合并波（到稳定） ----------
    let merged = true;
    while (merged) {
      merged = false;
      for (let y = 0; y < H && !merged; y++) {
        for (let x = 0; x < W && !merged; x++) {
          if (!active[y][x]) continue;
          const v = grid[y][x];
          if (v === 0) continue;

          for (let d = 0; d < DIRS.length; d++) {
            const nx = x + DIRS[d][0];
            const ny = y + DIRS[d][1];
            if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
            if (grid[ny][nx] !== v) continue;

            // 结果放在更靠下的一格；同一行放更靠左的一格
            let tx, ty, sx, sy;
            if (ny < y || (ny === y && nx < x)) {
              tx = nx; ty = ny; sx = x; sy = y;
            } else {
              tx = x; ty = y; sx = nx; sy = ny;
            }

            grid[ty][tx] = v * 2;
            grid[sy][sx] = 0;
            active[sy][sx] = false;
            active[ty][tx] = true;
            // 参与合并的种子退化为普通格
            protectedSeeds.delete(keyOf(sx, sy));
            protectedSeeds.delete(keyOf(tx, ty));

            // 被清空格所在列：其上所有格子整体下移一格（空洞随之上移）
            // 所有实际移动的非空格都加入 active（即使它之前不是 active 格）
            for (let yy = sy + 1; yy < H; yy++) {
              const val = grid[yy][sx];
              const wasSeed = protectedSeeds.has(keyOf(sx, yy));
              if (wasSeed) protectedSeeds.delete(keyOf(sx, yy));
              grid[yy - 1][sx] = val;
              active[yy - 1][sx] = val !== 0;
              if (wasSeed && val !== 0) protectedSeeds.add(keyOf(sx, yy - 1));
            }
            grid[H - 1][sx] = 0;
            active[H - 1][sx] = false;

            chain += 1;
            mergeCount += 1;
            const newValue = v * 2;
            const points = newValue * Math.min(chain, CHAIN_CAP);
            score += points;
            if (newValue >= 2048) reached2048 = true;
            events.push({
              type: 'merge', x: tx, y: ty, value: newValue,
              sourceX: sx, sourceY: sy, chain, points,
            });

            merged = true;
            break;
          }
        }
      }
    }

    // ---------- 2. 开花（所有满行同时结算） ----------
    const fullRows = [];
    for (let y = 0; y < H; y++) {
      let full = true;
      for (let x = 0; x < W; x++) {
        if (grid[y][x] === 0) { full = false; break; }
      }
      if (full) fullRows.push(y);
    }
    if (fullRows.length === 0) break;

    // 每行选最大值（并列取最左）为种子，其余移除（旧种子受保护）
    const seedsRaw = [];
    const removeSet = new Set();
    for (const y of fullRows) {
      let bestX = 0;
      let bestV = -1;
      for (let x = 0; x < W; x++) {
        if (grid[y][x] > bestV) { bestV = grid[y][x]; bestX = x; }
      }
      seedsRaw.push({ x: bestX, y, value: bestV });
      const candidates = [];
      for (let x = 0; x < W; x++) {
        if (x === bestX) continue;
        if (protectedSeeds.has(keyOf(x, y))) continue;
        candidates.push(x);
      }
      if (candidates.length === 0) {
        // 终止保护（Lead 决议）：该行 6 格均为受保护种子（或 5 个受保护 + 1 个 bestX）时，
        // 只保留最左最大值，其余 5 格强制移除（包括受保护种子），保证每轮至少移除 1 格。
        for (let x = 0; x < W; x++) {
          if (x !== bestX) removeSet.add(keyOf(x, y));
        }
      } else {
        for (const x of candidates) removeSet.add(keyOf(x, y));
      }
    }

    let removedSum = 0;
    const removed = [];
    for (const k of removeSet) {
      const x = k % W;
      const y = (k - x) / W;
      removedSum += grid[y][x];
      removed.push({ x, y, value: grid[y][x] });
    }
    const rowMult = rowMultiplier(fullRows.length);
    const points = 50 * level * rowMult + 2 * removedSum;
    score += points;
    bloomCount += 1;

    // 按列应用下移：某列中移除格上方的存活格，按“下方移除格数”下移
    const newGrid = emptyGrid();
    const oldToNew = new Map();
    const movedCells = [];
    for (let x = 0; x < W; x++) {
      let removedBelow = 0;
      for (let y = 0; y < H; y++) {
        const k = keyOf(x, y);
        if (removeSet.has(k)) { removedBelow += 1; continue; }
        const v = grid[y][x];
        if (v === 0) continue;
        const ny = y - removedBelow;
        newGrid[ny][x] = v;
        oldToNew.set(k, { x, y: ny });
        if (ny !== y) movedCells.push({ x, y: ny, v });
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) grid[y][x] = newGrid[y][x];
    }

    // 更新旧种子位置
    const newProtected = new Set();
    for (const k of protectedSeeds) {
      const m = oldToNew.get(k);
      if (m) newProtected.add(keyOf(m.x, m.y));
    }
    // 新种子落位（若同列下方有移除则随列下移）
    const seeds = seedsRaw.map((s) => {
      const m = oldToNew.get(keyOf(s.x, s.y));
      return { x: m.x, y: m.y, value: s.value };
    });

    // 新 active = 种子 ∪ 旧种子 ∪ 移动过的格子
    for (let y = 0; y < H; y++) active[y].fill(false);
    for (const c of movedCells) active[c.y][c.x] = true;
    for (const s of seeds) active[s.y][s.x] = true;
    for (const k of newProtected) {
      const x = k % W;
      const y = (k - x) / W;
      active[y][x] = true;
    }

    protectedSeeds = newProtected;
    for (const s of seeds) protectedSeeds.add(keyOf(s.x, s.y));

    events.push({
      type: 'bloom',
      rows: fullRows.slice(),
      rowMult,
      removedSum,
      points,
      seeds,
      removed,
    });
  }

  const maxTile = gridMax(grid);
  if (maxTile >= 2048) reached2048 = true;

  const seeds = [];
  for (const k of protectedSeeds) {
    const x = k % W;
    const y = (k - x) / W;
    seeds.push({ x, y, value: grid[y][x] });
  }

  return {
    grid, score, chain, mergeCount, bloomCount, events, seeds,
    maxTile, reached2048, guardHit: guard >= 400,
  };
}

/**
 * 盘面不变式检查：无相邻同数、无残留满行、无悬空（不检查悬空，规则允许空洞）。
 * 返回违规列表，空数组表示满足不变式。
 */
export function checkInvariants(grid) {
  const violations = [];
  for (let y = 0; y < H; y++) {
    let full = true;
    for (let x = 0; x < W; x++) {
      const v = grid[y][x];
      if (v === 0) { full = false; continue; }
      if (x + 1 < W && grid[y][x + 1] === v) violations.push({ type: 'adjacent', x, y, dir: 'right', value: v });
      if (y + 1 < H && grid[y + 1][x] === v) violations.push({ type: 'adjacent', x, y, dir: 'up', value: v });
    }
    if (full) violations.push({ type: 'full-row', y });
  }
  return violations;
}
