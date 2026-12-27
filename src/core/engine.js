// 游戏引擎：盘面、当前块、7-bag 队列、Hold、重力/锁定延迟、预览模拟
// 纯逻辑（不依赖 DOM），由主循环调用 tick(dt) 驱动。

import {
  W, H, LOCK_DELAY, MAX_LOCK_RESETS, SOFT_DROP_DIV, MIN_SOFT_INTERVAL,
  NEWBIE_PIECES, NEWBIE_SLOW, CHAIN_CAP, KICK_OFFSETS, KICK_OFFSETS_I,
  baseForLevel, speedForLevel, levelForLocked,
} from './config.js';
import { TYPES, SHAPES, rotateOffset, buildSpawn } from './pieces.js';
import { emptyGrid, resolveLock, checkInvariants, gridMax } from './rules.js';
import { mulberry32 } from './rng.js';

const keyOf = (x, y) => y * W + x;

export class Game {
  /**
   * @param {{seed?:number, rng?:()=>number, slowStart?:boolean}} opts
   */
  constructor(opts = {}) {
    this.opts = opts;
    this.rng = opts.rng || (opts.seed != null ? mulberry32(opts.seed) : Math.random);
    this.reset();
  }

  reset() {
    this.grid = emptyGrid();
    this.active = null;
    this.bag = [];
    this.queue = [];
    this.hold = null;
    this.holdUsed = false;

    this.state = 'playing';   // 'playing' | 'over'
    this.paused = false;
    this.overReason = null;

    this.score = 0;
    this.level = 1;
    this.lockedCount = 0;
    this.maxTile = 0;
    this.maxChain = 0;        // 单次锁定内最长连锁（合并次数）
    this.maxEcho = 0;         // 最高回响倍率（min(k,4)）
    this.mergeCount = 0;
    this.bloomCount = 0;
    this.rowsCleared = 0;

    this.winReached = false;
    this.winAcknowledged = false;
    this.winPending = false;

    this.dropTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lockMaxChain = 0;
    this.lastResolve = null;
    this.lastEvents = [];
    this.seedCells = new Set();

    this.ensureQueue();
    this.spawnNext();
  }

  // ---------------- 队列 / 7-bag ----------------

  refillBag() {
    const bag = TYPES.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
    }
    this.bag = bag;
  }

  ensureQueue() {
    while (this.queue.length < 5) {
      if (this.bag.length === 0) this.refillBag();
      this.queue.push(this.bag.pop());
    }
  }

  // ---------------- 生成 ----------------

  buildSpawn(type) {
    return buildSpawn(type, baseForLevel(this.level), W, H);
  }

  validCells(cells) {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.x < 0 || c.x >= W || c.y < 0 || c.y >= H) return false;
      if (this.grid[c.y][c.x] !== 0) return false;
    }
    return true;
  }

  spawnType(type) {
    const piece = this.buildSpawn(type);
    if (!this.validCells(piece.cells)) {
      this.active = null;
      this.state = 'over';
      this.overReason = 'spawn-blocked';
      return false;
    }
    this.active = piece;
    this.dropTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.holdUsed = false;
    return true;
  }

  spawnNext() {
    this.ensureQueue();
    const type = this.queue.shift();
    this.ensureQueue();
    return this.spawnType(type);
  }

  // ---------------- 状态查询 ----------------

  canPlay() {
    return this.state === 'playing' && !this.paused && !this.winPending && !!this.active;
  }

  /** 当前下落间隔（秒/行）；soft=true 时为软降间隔 */
  dropInterval(soft = false) {
    if (soft) {
      return Math.max(MIN_SOFT_INTERVAL, speedForLevel(this.level) / SOFT_DROP_DIV);
    }
    let t = speedForLevel(this.level);
    if (this.opts.slowStart && this.lockedCount < NEWBIE_PIECES) t *= NEWBIE_SLOW;
    return t;
  }

  canMoveDown() {
    if (!this.active) return false;
    const cells = this.active.cells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const ny = c.y - 1;
      if (ny < 0) return false;
      if (this.grid[ny][c.x] !== 0) return false;
    }
    return true;
  }

  ghostDropDistance() {
    if (!this.active) return 0;
    let d = 0;
    const cells = this.active.cells;
    // 逐行尝试：找到最低可行偏移
    while (true) {
      const nd = d + 1;
      let ok = true;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const ny = c.y - nd;
        if (ny < 0 || this.grid[ny][c.x] !== 0) { ok = false; break; }
      }
      if (!ok) break;
      d = nd;
    }
    return d;
  }

  ghostCells() {
    if (!this.active) return [];
    const d = this.ghostDropDistance();
    return this.active.cells.map((c) => ({ x: c.x, y: c.y - d, v: c.v }));
  }

  /** 当前堆叠最高格所在行（含隐藏行）；空盘返回 -1 */
  topRow() {
    for (let y = H - 1; y >= 0; y--) {
      for (let x = 0; x < W; x++) {
        if (this.grid[y][x] !== 0) return y;
      }
    }
    return -1;
  }

  // ---------------- 操作 ----------------

  moveDownRaw() {
    this.active.y -= 1;
    for (let i = 0; i < this.active.cells.length; i++) this.active.cells[i].y -= 1;
  }

  afterTransform() {
    if (this.canMoveDown()) {
      this.lockTimer = 0;
    } else if (this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets += 1;
    }
  }

  move(dx) {
    if (!this.canPlay()) return false;
    const cells = this.active.cells.map((c) => ({ x: c.x + dx, y: c.y, v: c.v }));
    if (!this.validCells(cells)) return false;
    this.active.x += dx;
    this.active.cells = cells;
    this.afterTransform();
    return true;
  }

  rotate(dir = 1) {
    if (!this.canPlay()) return false;
    const type = this.active.type;
    if (!SHAPES[type].spin) return false;
    const rotated = this.active.cells.map((c) => {
      const [dx, dy] = rotateOffset(c.x - this.active.x, c.y - this.active.y, dir);
      return { x: this.active.x + dx, y: this.active.y + dy, v: c.v };
    });
    const kicks = type === 'I' ? KICK_OFFSETS_I : KICK_OFFSETS;
    for (let i = 0; i < kicks.length; i++) {
      const kx = kicks[i][0];
      const ky = kicks[i][1];
      const cand = rotated.map((c) => ({ x: c.x + kx, y: c.y + ky, v: c.v }));
      if (this.validCells(cand)) {
        this.active.x += kx;
        this.active.y += ky;
        this.active.cells = cand;
        this.active.rot = (this.active.rot + (dir > 0 ? 1 : 3)) % 4;
        this.afterTransform();
        return true;
      }
    }
    return false;
  }

  rotateCW() { return this.rotate(1); }
  rotateCCW() { return this.rotate(-1); }

  /** 软降一步（若可下移则 +1 分）；返回是否移动 */
  softStep() {
    if (!this.canPlay()) return false;
    if (!this.canMoveDown()) return false;
    this.moveDownRaw();
    this.score += 1;
    this.lockTimer = 0;
    return true;
  }

  hardDrop() {
    if (!this.canPlay()) return 0;
    const dist = this.ghostDropDistance();
    for (let i = 0; i < dist; i++) this.moveDownRaw();
    if (dist > 0) this.score += 2 * dist;
    this.dropTimer = 0;
    this.lockActive();
    return dist;
  }

  holdPiece() {
    if (this.state !== 'playing' || this.paused || this.winPending || !this.active) return { ok: false, reason: 'idle' };
    if (this.holdUsed) return { ok: false, reason: 'used' };
    const curType = this.active.type;

    if (this.hold === null) {
      this.ensureQueue();
      const nextType = this.queue[0];
      const piece = this.buildSpawn(nextType);
      if (!this.validCells(piece.cells)) {
        return { ok: false, reason: 'blocked' };
      }
      this.queue.shift();
      this.ensureQueue();
      this.hold = curType;
      this.active = piece;
      this.holdUsed = true;
      this.dropTimer = 0; this.lockTimer = 0; this.lockResets = 0;
      return { ok: true, swapped: null, stored: curType };
    }

    const outType = this.hold;
    const piece = this.buildSpawn(outType);
    if (!this.validCells(piece.cells)) {
      // 换出块出生位被占 -> 取消本次 Hold，不判负
      return { ok: false, reason: 'blocked' };
    }
    this.hold = curType;
    this.active = piece;
    this.holdUsed = true;
    this.dropTimer = 0; this.lockTimer = 0; this.lockResets = 0;
    return { ok: true, swapped: outType, stored: curType };
  }

  // ---------------- 锁定与结算 ----------------

  lockActive() {
    if (!this.active) return null;
    const cells = this.active.cells.map((c) => ({ x: c.x, y: c.y, v: c.v }));
    const res = resolveLock(this.grid, cells, this.level);

    this.grid = res.grid;
    this.score += res.score;
    this.lastResolve = res;
    this.lastEvents = res.events;
    this.seedCells = new Set(res.seeds.map((s) => keyOf(s.x, s.y)));

    this.mergeCount += res.mergeCount;
    this.bloomCount += res.bloomCount;
    let rows = 0;
    for (let i = 0; i < res.events.length; i++) {
      if (res.events[i].type === 'bloom') rows += res.events[i].rows.length;
    }
    this.rowsCleared += rows;

    this.lockMaxChain = res.chain;
    if (res.chain > this.maxChain) this.maxChain = res.chain;
    const echo = Math.min(res.chain, CHAIN_CAP);
    if (echo > this.maxEcho) this.maxEcho = echo;
    if (res.maxTile > this.maxTile) this.maxTile = res.maxTile;

    this.lockedCount += 1;
    this.level = levelForLocked(this.lockedCount);

    if (res.reached2048) this.winReached = true;
    const winNow = res.reached2048 && !this.winAcknowledged;
    if (winNow) this.winPending = true;

    this.active = null;
    this.dropTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;

    if (winNow) {
      // 胜利冻结：不生成下一块，等待玩家选择「继续无尽」或「重新开始」
      return res;
    }

    this.spawnNext();
    return res;
  }

  /**
   * 胜利后继续无尽：解除冻结并生成下一块（只生成一次）。
   * @returns {boolean} 继续后是否仍可游玩（false 表示出生位被占 -> 树眠）
   */
  continueEndless() {
    this.winAcknowledged = true;
    this.winPending = false;
    if (this.state === 'playing' && !this.active) {
      this.spawnNext();
    }
    return this.state === 'playing';
  }

  restart() { this.reset(); }

  // ---------------- 预览 ----------------

  preview() {
    if (!this.active || this.state !== 'playing') return null;
    const ghost = this.ghostCells();
    const res = resolveLock(this.grid, ghost, this.level);
    const ghostMap = new Map();
    for (const c of ghost) ghostMap.set(keyOf(c.x, c.y), c.v);

    const resultCells = [];
    const clearedCells = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const finalV = res.grid[y][x];
        const baseV = this.grid[y][x] || ghostMap.get(keyOf(x, y)) || 0;
        if (finalV > 0 && finalV !== baseV) resultCells.push({ x, y, v: finalV });
        // 预览中最终为 0 的旧格/落点格：用于擦除旧牌并覆盖暗色，避免旧格与新结果同时显示
        if (finalV === 0 && baseV > 0) clearedCells.push({ x, y, value: baseV });
      }
    }
    const bloomRows = [];
    for (const e of res.events) {
      if (e.type === 'bloom') {
        for (const r of e.rows) if (!bloomRows.includes(r)) bloomRows.push(r);
      }
    }
    return {
      ghostCells: ghost,
      grid: res.grid,
      scoreGain: res.score,
      mergeCount: res.mergeCount,
      bloomCount: res.bloomCount,
      chain: res.chain,
      maxChain: res.chain,
      events: res.events,
      bloomRows,
      resultCells,
      clearedCells,
      seeds: res.seeds,
      reached2048: res.reached2048 && !this.winAcknowledged,
      finalMax: res.maxTile,
    };
  }

  // ---------------- 时间推进 ----------------

  setPaused(paused) {
    this.paused = !!paused;
  }

  /**
   * 推进时间（秒）。soft=true 时按软降速度下落，每下一格 +1 分。
   * gravity=false 时关闭普通重力（教学用），软降与 0.5s 锁定延迟仍然生效。
   */
  tick(dt, soft = false, gravity = true) {
    if (!this.canPlay()) return;
    if (!(dt > 0)) return;
    const interval = soft ? this.dropInterval(true) : (gravity ? this.dropInterval(false) : Infinity);
    if (interval !== Infinity) this.dropTimer += dt;

    let steps = 0;
    while (interval !== Infinity && this.dropTimer >= interval && steps < 40) {
      this.dropTimer -= interval;
      steps += 1;
      if (this.canMoveDown()) {
        this.moveDownRaw();
        if (soft) this.score += 1;
        this.lockTimer = 0;
      } else {
        this.dropTimer = 0;
        break;
      }
    }
    if (interval !== Infinity && this.dropTimer > interval) this.dropTimer = 0;

    if (!this.canMoveDown()) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY) this.lockActive();
    } else {
      this.lockTimer = 0;
    }
  }

  /** 调试/测试辅助：把盘面设置成给定值（不清空其它状态） */
  debugSetGrid(grid) {
    this.grid = grid.map((row) => row.slice());
    this.seedCells = new Set();
  }

  /** 调试/测试辅助：直接放置当前块到指定格子（不检查碰撞） */
  debugSetActive(type, cells, px = 0, py = 0) {
    this.active = { type, x: px, y: py, rot: 0, cells: cells.map((c) => ({ ...c })) };
    this.dropTimer = 0; this.lockTimer = 0; this.lockResets = 0;
  }

  stats() {
    return {
      score: this.score,
      level: this.level,
      lockedCount: this.lockedCount,
      maxTile: this.maxTile || gridMax(this.grid),
      maxChain: this.maxChain,
      maxEcho: this.maxEcho,
      mergeCount: this.mergeCount,
      bloomCount: this.bloomCount,
      rowsCleared: this.rowsCleared,
      topRow: this.topRow(),
    };
  }
}

export { W, H, checkInvariants };
