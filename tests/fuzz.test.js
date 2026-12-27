import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/engine.js';
import { emptyGrid, checkInvariants } from '../src/core/rules.js';
import { W, H } from '../src/core/config.js';
import { mulberry32 } from '../src/core/rng.js';

const put = (g, x, y, v) => { g[y][x] = v; };

function snapshot(g) {
  return {
    grid: g.grid.map((r) => r.slice()),
    active: g.active ? {
      type: g.active.type, x: g.active.x, y: g.active.y, rot: g.active.rot,
      cells: g.active.cells.map((c) => ({ ...c })),
    } : null,
    bag: g.bag.slice(),
    queue: g.queue.slice(),
    hold: g.hold,
    holdUsed: g.holdUsed,
    state: g.state,
    paused: g.paused,
    overReason: g.overReason,
    score: g.score,
    level: g.level,
    lockedCount: g.lockedCount,
    maxTile: g.maxTile,
    maxChain: g.maxChain,
    maxEcho: g.maxEcho,
    mergeCount: g.mergeCount,
    bloomCount: g.bloomCount,
    rowsCleared: g.rowsCleared,
    winReached: g.winReached,
    winAcknowledged: g.winAcknowledged,
    winPending: g.winPending,
    dropTimer: g.dropTimer,
    lockTimer: g.lockTimer,
    lockResets: g.lockResets,
    lockMaxChain: g.lockMaxChain,
    lastResolve: g.lastResolve,
    lastEvents: g.lastEvents,
    seedCells: new Set(g.seedCells),
  };
}

function restore(g, s) {
  g.grid = s.grid.map((r) => r.slice());
  g.active = s.active ? {
    type: s.active.type, x: s.active.x, y: s.active.y, rot: s.active.rot,
    cells: s.active.cells.map((c) => ({ ...c })),
  } : null;
  g.bag = s.bag.slice();
  g.queue = s.queue.slice();
  g.hold = s.hold;
  g.holdUsed = s.holdUsed;
  g.state = s.state;
  g.paused = s.paused;
  g.overReason = s.overReason;
  g.score = s.score;
  g.level = s.level;
  g.lockedCount = s.lockedCount;
  g.maxTile = s.maxTile;
  g.maxChain = s.maxChain;
  g.maxEcho = s.maxEcho;
  g.mergeCount = s.mergeCount;
  g.bloomCount = s.bloomCount;
  g.rowsCleared = s.rowsCleared;
  g.winReached = s.winReached;
  g.winAcknowledged = s.winAcknowledged;
  g.winPending = s.winPending;
  g.dropTimer = s.dropTimer;
  g.lockTimer = s.lockTimer;
  g.lockResets = s.lockResets;
  g.lockMaxChain = s.lockMaxChain;
  g.lastResolve = s.lastResolve;
  g.lastEvents = s.lastEvents;
  g.seedCells = new Set(s.seedCells);
}

test('A9 预览一致性：随机游玩 ≥200 步，枚举 ≥1000 个合法候选落点，预览与实际逐格/逐事件一致', () => {
  const rng = mulberry32(20261227);
  const game = new Game({ seed: 90210 });
  let candidates = 0;
  let locks = 0;
  let games = 0;
  let bloomCases = 0;
  let winCases = 0;

  const playRandom = () => {
    // 随机旋转与横移后硬降
    const rot = Math.floor(rng() * 4);
    for (let i = 0; i < rot; i++) {
      if (!game.rotateCW()) break;
    }
    const dir = rng() < 0.5 ? -1 : 1;
    const steps = Math.floor(rng() * 6);
    for (let i = 0; i < steps; i++) game.move(dir);
    game.hardDrop();
    locks += 1;
    if (game.winPending) game.continueEndless();
    if (game.state === 'over') {
      games += 1;
      game.reset();
    }
  };

  while (locks < 230 || candidates < 1200) {
    if (game.state === 'over' || !game.active) {
      game.reset();
      games += 1;
    }
    const base = snapshot(game);

    // 枚举当前块所有可达的（旋转 × 列）候选落点
    for (let rot = 0; rot < 4; rot++) {
      restore(game, base);
      let rotOk = true;
      for (let r = 0; r < rot; r++) {
        if (!game.rotateCW()) { rotOk = false; break; }
      }
      if (!rotOk) continue;
      const rotated = snapshot(game);
      // 移到最左
      let guard = 0;
      while (game.move(-1) && guard++ < 8) { /* move left */ }
      const leftSnap = snapshot(game);
      while (true) {
        const before = snapshot(game);
        const beforeJson = JSON.stringify({ ...before, seedCells: undefined, lastResolve: undefined, lastEvents: undefined });
        const preview = game.preview();
        const afterPreviewJson = JSON.stringify({
          grid: game.grid, active: game.active, score: game.score, level: game.level,
          queue: game.queue, bag: game.bag, dropTimer: game.dropTimer, lockTimer: game.lockTimer,
        });
        const beforePreviewJson = JSON.stringify({
          grid: before.grid, active: before.active, score: before.score, level: before.level,
          queue: before.queue, bag: before.bag, dropTimer: before.dropTimer, lockTimer: before.lockTimer,
        });
        assert.equal(afterPreviewJson, beforePreviewJson, 'preview 不得修改真实状态');
        assert.ok(preview);
        // 重复预览幂等
        assert.deepEqual(game.preview(), preview, '重复 preview 应一致');

        const dist = game.hardDrop();
        const actual = game.lastResolve;
        assert.ok(actual);
        assert.equal(preview.scoreGain, actual.score, '预览得分增量应与实际一致');
        assert.equal(game.score - before.score, preview.scoreGain + 2 * dist, '总分差 = 结算分 + 硬降分');
        assert.equal(preview.mergeCount, actual.mergeCount);
        assert.equal(preview.bloomCount, actual.bloomCount);
        assert.equal(preview.chain, actual.chain);
        assert.deepEqual(preview.events, actual.events, '事件序列应完全一致');
        assert.equal(preview.reached2048, actual.reached2048 && !before.winAcknowledged);
        assert.equal(preview.finalMax, actual.maxTile);
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            assert.equal(preview.grid[y][x], game.grid[y][x], `格 (${x},${y}) 预览与实际不一致`);
          }
        }
        assert.deepEqual(checkInvariants(game.grid), [], '结算后应满足不变式');
        candidates += 1;
        if (actual.bloomCount > 0) bloomCases += 1;
        if (actual.reached2048) winCases += 1;

        // 恢复后尝试右移一格继续枚举
        restore(game, leftSnap);
        let moved = 0;
        // 需要重放到当前列：用 cells 的 x 偏移直接恢复 before.active 再右移
        restore(game, before);
        if (!game.move(1)) break;
        moved += 1;
        if (moved > 6) break;
      }
      restore(game, rotated);
    }

    restore(game, base);
    playRandom();
  }

  assert.ok(candidates >= 1000, `候选落点应 ≥1000，实际 ${candidates}`);
  assert.ok(locks >= 200, `实际锁定步数应 ≥200，实际 ${locks}`);
  assert.ok(bloomCases >= 10, `应覆盖开花样本，实际 ${bloomCases}`);
  console.log(`[A9] candidates=${candidates} locks=${locks} games=${games} blooms=${bloomCases} winCases=${winCases}`);
});

test('U20 不变式模糊测试：≥10,000 次锁定（随机对局 + 随机高阶盘面），无违规、无死循环', () => {
  const rng = mulberry32(31337);
  const game = new Game({ seed: 4242 });
  let locks = 0;
  let blooms = 0;
  let merges = 0;
  let maxTileSeen = 0;
  let levelsSeen = new Set();
  let winHits = 0;

  const check = () => {
    const res = game.lastResolve;
    assert.ok(res, '应有结算结果');
    assert.equal(res.guardHit, false, '安全阀不应触发');
    assert.deepEqual(checkInvariants(game.grid), [], `第 ${locks} 次锁定后不变式违规`);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = game.grid[y][x];
        if (v === 0) continue;
        assert.ok(v >= 2 && (v & (v - 1)) === 0, `非 2 的幂数值 ${v}`);
      }
    }
    locks += 1;
    blooms += res.bloomCount;
    merges += res.mergeCount;
    if (res.maxTile > maxTileSeen) maxTileSeen = res.maxTile;
    levelsSeen.add(game.level);
    if (res.reached2048) winHits += 1;
    if (game.winPending) {
      const ok = game.continueEndless();
      if (!ok) game.reset();
    }
    if (game.state === 'over') game.reset();
  };

  // 1) 真实随机对局 6000 次锁定
  while (locks < 6000) {
    if (game.state !== 'playing' || !game.active) game.reset();
    const rot = Math.floor(rng() * 4);
    for (let i = 0; i < rot; i++) if (!game.rotateCW()) break;
    const steps = Math.floor(rng() * 6);
    const dir = rng() < 0.5 ? -1 : 1;
    for (let i = 0; i < steps; i++) game.move(dir);
    game.hardDrop();
    check();
  }

  // 2) 随机高阶稳定盘面 4500 次锁定（覆盖不同等级、开花、2048、隐藏行）
  const vals = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
  const patA = [2, 4, 2, 4, 2, 4];
  const patB = [4, 2, 4, 2, 4, 2];
  const patC = [2, 8, 2, 8, 2, 8];
  const patD = [8, 2, 8, 2, 8, 2];
  while (locks < 10500) {
    if (game.state !== 'playing' || !game.active) game.reset();
    game.lockedCount = Math.floor(rng() * 120);
    game.level = Math.floor(game.lockedCount / 12) + 1;
    game.winAcknowledged = rng() < 0.5;
    const g = emptyGrid();
    for (let y = 0; y < 9; y++) {
      for (let x = 0; x < W; x++) {
        if (rng() < 0.36) g[y][x] = vals[Math.floor(rng() * vals.length)];
      }
    }
    // 修复相邻同数
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = g[y][x];
        if (!v) continue;
        if (x + 1 < W && g[y][x + 1] === v) g[y][x + 1] = 0;
        if (y + 1 < H && g[y + 1][x] === v) g[y + 1][x] = 0;
      }
    }
    // 强制满行（内部无相邻同数，行间错开）
    if (rng() < 0.35) {
      const p0 = [patA, patC][Math.floor(rng() * 2)];
      const p1 = [patB, patD][Math.floor(rng() * 2)];
      for (let x = 0; x < W; x++) g[0][x] = p0[x];
      if (rng() < 0.5) for (let x = 0; x < W; x++) g[1][x] = p1[x];
      if (rng() < 0.25) for (let x = 0; x < W; x++) g[2][x] = p0[x];
    }
    // 偶尔在可见顶行或隐藏行制造接近满行
    if (rng() < 0.2) {
      const p = rng() < 0.5 ? patA : patB;
      const yy = 8;
      for (let x = 0; x < W; x++) g[yy][x] = p[x];
      g[yy][Math.floor(rng() * W)] = 0;
    }
    // 强制行之后再次修复所有相邻同数（清除更靠上/靠右的冲突格）
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = g[y][x];
        if (!v) continue;
        if (x + 1 < W && g[y][x + 1] === v) g[y][x + 1] = 0;
        if (y + 1 < H && g[y + 1][x] === v) g[y + 1][x] = 0;
      }
    }
    for (let x = 0; x < W; x++) { g[9][x] = 0; g[10][x] = 0; }
    game.debugSetGrid(g);
    // 随机横移后硬降
    const dir = rng() < 0.5 ? -1 : 1;
    const steps = Math.floor(rng() * 4);
    for (let i = 0; i < steps; i++) game.move(dir);
    game.hardDrop();
    check();
  }

  assert.ok(locks >= 10000, `应至少 10,000 次锁定，实际 ${locks}`);
  assert.ok(blooms > 500, `应覆盖大量开花，实际 ${blooms}`);
  assert.ok(merges > 5000, `应覆盖大量合并，实际 ${merges}`);
  assert.ok(levelsSeen.size >= 5, '应覆盖多个等级');
  assert.ok(maxTileSeen >= 2048, `应覆盖到 2048，实际最高 ${maxTileSeen}`);
  console.log(`[U20] locks=${locks} merges=${merges} blooms=${blooms} levels=${levelsSeen.size} maxTile=${maxTileSeen} winHits=${winHits}`);
});
