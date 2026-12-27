import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/engine.js';
import { emptyGrid, checkInvariants } from '../src/core/rules.js';
import {
  W, H, baseForLevel, speedForLevel, levelForLocked, LOCK_DELAY, MAX_LOCK_RESETS,
  MIN_SOFT_INTERVAL, SOFT_DROP_DIV, NEWBIE_PIECES, NEWBIE_SLOW,
} from '../src/core/config.js';
import { TYPES, SHAPES, buildSpawn } from '../src/core/pieces.js';
import { TUTORIAL_STEPS, setupTutorialStep } from '../src/core/tutorial.js';
import { mulberry32 } from '../src/core/rng.js';

const put = (g, x, y, v) => { g[y][x] = v; };
const cellSet = (cells) => cells.map((c) => [c.x, c.y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([x, y]) => `(${x},${y})`).join(' ');

test('棋盘尺寸：6 列 × 11 行（9 可见 + 2 隐藏）', () => {
  assert.equal(W, 6);
  assert.equal(H, 11);
  assert.equal(H - 9, 2);
});

test('7 种四格骨牌：每块 4 格、内部相邻不同数、出生顶部对齐 y=10 且水平居中', () => {
  assert.deepEqual(TYPES, ['I', 'O', 'T', 'S', 'Z', 'J', 'L']);
  for (const type of TYPES) {
    assert.equal(SHAPES[type].cells.length, 4, `${type} 应有 4 格`);
    for (const base of [2, 4, 8, 16]) {
      const p = buildSpawn(type, base, W, H);
      assert.equal(p.cells.length, 4);
      for (const c of p.cells) {
        assert.ok(c.x >= 0 && c.x < W && c.y >= 0 && c.y < H, `${type} 出生越界`);
        assert.ok(c.v === base || c.v === base * 2, `${type} 数值应为 b/2b`);
        assert.equal(c.v, ((c.x + c.y) & 1) === 0 ? base : base * 2);
      }
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const a = p.cells[i], b = p.cells[j];
          if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1) {
            assert.notEqual(a.v, b.v, `${type} 内部相邻同数`);
          }
        }
      }
      const maxY = Math.max(...p.cells.map((c) => c.y));
      assert.equal(maxY, H - 1, `${type} 顶部应对齐 y=10`);
      const minX = Math.min(...p.cells.map((c) => c.x));
      const maxX = Math.max(...p.cells.map((c) => c.x));
      assert.equal(minX, Math.floor((W - (maxX - minX + 1)) / 2), `${type} 水平居中`);
    }
  }
});

test('U18 旋转与墙踢（已拍板集合）', () => {
  const g = new Game({ seed: 1 });

  // T 出生枢轴 (2,9) 顺时针 -> (2,10),(2,9),(2,8),(3,9)
  let p = buildSpawn('T', 2, W, H);
  assert.equal(p.x, 2); assert.equal(p.y, 9);
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('T', p.cells, p.x, p.y);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(2,8) (2,9) (2,10) (3,9)');

  // 顶行 J 出生枢轴 (2,10) 顺时针 -> 经 (0,-1) 得 (1,10),(2,10),(2,9),(2,8)
  p = buildSpawn('J', 2, W, H);
  assert.equal(p.x, 2); assert.equal(p.y, 10);
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('J', p.cells, p.x, p.y);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(1,10) (2,8) (2,9) (2,10)');

  // 顶行 S/Z/L 也用 (0,-1) 成功旋转，全部在盘内
  for (const type of ['S', 'Z', 'L']) {
    p = buildSpawn(type, 2, W, H);
    g.debugSetGrid(emptyGrid());
    g.debugSetActive(type, p.cells, p.x, p.y);
    assert.equal(g.rotateCW(), true, `${type} 顶行应可旋转`);
    for (const c of g.active.cells) {
      assert.ok(c.x >= 0 && c.x < W && c.y >= 0 && c.y < H, `${type} 旋转后越界`);
    }
  }

  // 地板水平 I（左端枢轴，枢轴 y=0）-> 竖直 I 落 y=0..3
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('I', [
    { x: 1, y: 0, v: 2 }, { x: 2, y: 0, v: 4 }, { x: 3, y: 0, v: 2 }, { x: 4, y: 0, v: 4 },
  ], 1, 0);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(1,0) (1,1) (1,2) (1,3)');

  // 地板水平 I 枢轴 y=1 -> 先小位移 (0,2)，落 y=0..3
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('I', [
    { x: 1, y: 1, v: 2 }, { x: 2, y: 1, v: 4 }, { x: 3, y: 1, v: 2 }, { x: 4, y: 1, v: 4 },
  ], 1, 1);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(1,0) (1,1) (1,2) (1,3)');

  // 顶行水平 I（右端枢轴状态，枢轴 (3,10)）-> 经 (0,-3) 落 x=3,y=7..10
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('I', [
    { x: 3, y: 10, v: 2 }, { x: 2, y: 10, v: 4 }, { x: 1, y: 10, v: 2 }, { x: 0, y: 10, v: 4 },
  ], 3, 10);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(3,7) (3,8) (3,9) (3,10)');

  // 左墙越界竖直 I（枢轴 (0,3)）-> 经 (3,0) 落 x=0..3,y=3
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('I', [
    { x: 0, y: 3, v: 2 }, { x: 0, y: 2, v: 4 }, { x: 0, y: 1, v: 2 }, { x: 0, y: 0, v: 4 },
  ], 0, 3);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(0,3) (1,3) (2,3) (3,3)');

  // 右墙越界竖直 I（枢轴 (5,0)）-> 经 (-3,0) 落 x=2..5,y=0
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('I', [
    { x: 5, y: 0, v: 2 }, { x: 5, y: 1, v: 4 }, { x: 5, y: 2, v: 2 }, { x: 5, y: 3, v: 4 },
  ], 5, 0);
  assert.equal(g.rotateCW(), true);
  assert.equal(cellSet(g.active.cells), '(2,0) (3,0) (4,0) (5,0)');

  // 全部失败：块不变、锁定计时不重置
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('T', [
    { x: 1, y: 0, v: 4 }, { x: 2, y: 0, v: 2 }, { x: 3, y: 0, v: 4 }, { x: 2, y: 1, v: 4 },
  ], 2, 0);
  // 把上方与两侧全部堵死，旋转无论如何都失败
  for (let y = 0; y < 5; y++) for (let x = 0; x < W; x++) if (!(y === 0 || y === 1)) put(g.grid, x, y, 8);
  put(g.grid, 0, 0, 8); put(g.grid, 0, 1, 8); put(g.grid, 4, 0, 8); put(g.grid, 4, 1, 8);
  const before = g.active.cells.map((c) => ({ ...c }));
  g.tick(0.3);
  const timerBefore = g.lockTimer;
  assert.equal(g.rotateCW(), false);
  assert.deepEqual(g.active.cells, before);
  assert.equal(g.lockTimer, timerBefore, '旋转失败不应重置锁定计时');

  // O 旋转 no-op：返回 false，形状与数值不变
  g.debugSetGrid(emptyGrid());
  p = buildSpawn('O', 2, W, H);
  g.debugSetActive('O', p.cells, p.x, p.y);
  const oBefore = g.active.cells.map((c) => ({ ...c }));
  assert.equal(g.rotateCW(), false);
  assert.deepEqual(g.active.cells, oBefore);
  assert.equal(g.rotateCCW(), false);
  assert.deepEqual(g.active.cells, oBefore);
});

test('A6 出生位被占 -> 生成时树眠，不再接受任何输入；仅可见区堆到 y=8 时水平 I 正常出生', () => {
  const game = new Game({ seed: 5 });
  game.queue[0] = 'O';
  const g = emptyGrid();
  put(g, 2, 10, 2);
  game.debugSetGrid(g);
  assert.equal(game.state, 'playing');
  // 直接生成下一块（当前块先清掉）
  game.active = null;
  assert.equal(game.spawnNext(), false);
  assert.equal(game.state, 'over');
  assert.equal(game.overReason, 'spawn-blocked');
  assert.equal(game.active, null);
  assert.equal(game.grid[10][2], 2);
  assert.equal(game.grid[9][2], 0, '不应写入 O');

  const snap = { score: game.score, locked: game.lockedCount, grid: game.grid.map((r) => r.slice()) };
  assert.equal(game.move(-1), false);
  assert.equal(game.rotate(1), false);
  assert.equal(game.softStep(), false);
  assert.equal(game.hardDrop(), 0);
  assert.equal(game.holdPiece().ok, false);
  game.tick(10);
  assert.equal(game.score, snap.score);
  assert.equal(game.lockedCount, snap.locked);
  assert.deepEqual(game.grid, snap.grid);
  assert.equal(game.state, 'over');

  // 仅可见区堆到 y=8，隐藏行空：水平 I（出生 y=10）正常出生
  const g2 = new Game({ seed: 6 });
  const grid2 = emptyGrid();
  for (let x = 0; x < W; x++) put(grid2, x, 8, (x % 2 === 0) ? 2 : 4);
  g2.debugSetGrid(grid2);
  g2.queue[0] = 'I';
  g2.active = null;
  assert.equal(g2.spawnNext(), true, '隐藏行空时水平 I 应能出生');
  assert.equal(g2.state, 'playing');
  assert.equal(g2.active.type, 'I');
  assert.equal(g2.active.y, 10);
});

test('U14 隐藏行开花先于出生判定：种子不挡 O 出生则成功，挡住则树眠', () => {
  // 情形 1：行 9 满行 [2,4,2,4,2,4]，锁定 (0,9)=2 -> 种子 (1,9)=4，不挡 O
  const g1 = new Game({ seed: 21 });
  const grid = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(grid, x, 9, v));
  g1.debugSetGrid(grid);
  g1.queue[0] = 'O';
  g1.debugSetActive('T', [{ x: 0, y: 9, v: 2 }], 0, 9);
  g1.lockActive();
  assert.equal(g1.lastResolve.bloomCount, 1);
  assert.equal(g1.state, 'playing', '种子 (1,9) 不阻挡 O 出生');
  assert.equal(g1.active.type, 'O');
  assert.equal(g1.grid[9][1], 4);

  // 情形 2：行 9 [2,4,8,4,2,4]，种子 (2,9)=8 恰好挡住 O 的 (2,9) -> 树眠
  const g2 = new Game({ seed: 22 });
  const grid2 = emptyGrid();
  [2, 4, 8, 4, 2, 4].forEach((v, x) => put(grid2, x, 9, v));
  g2.debugSetGrid(grid2);
  g2.queue[0] = 'O';
  g2.debugSetActive('T', [{ x: 0, y: 9, v: 2 }], 0, 9);
  g2.lockActive();
  assert.equal(g2.lastResolve.bloomCount, 1);
  assert.equal(g2.grid[9][2], 8);
  assert.equal(g2.state, 'over', '种子 (2,9) 挡住 O 出生 -> 树眠');
  assert.equal(g2.overReason, 'spawn-blocked');
  assert.equal(g2.active, null);
});

test('A7 Hold 边界：每块一次、换出按当前等级赋值、出生位被占则取消不判负', () => {
  const game = new Game({ seed: 123 });
  const firstType = game.active.type;
  const nextType = game.queue[0];

  const r1 = game.holdPiece();
  assert.equal(r1.ok, true);
  assert.equal(game.hold, firstType, '首次 Hold 应存入当前块');
  assert.equal(game.active.type, nextType, '应换出队列下一块');
  assert.equal(game.holdUsed, true);
  assert.ok(game.queue.length >= 3);

  const activeSnap = game.active.cells.map((c) => ({ ...c }));
  const r2 = game.holdPiece();
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'used');
  assert.equal(game.active.type, nextType, '同一块第二次 Hold 无效');
  assert.deepEqual(game.active.cells, activeSnap);

  // 锁定后新块可再次 Hold
  game.hardDrop();
  assert.equal(game.state, 'playing');
  assert.equal(game.holdUsed, false);
  const r3 = game.holdPiece();
  assert.equal(r3.ok, true, '下一块应可再次 Hold');
  assert.equal(game.holdUsed, true);

  // 换出块出生位被占：取消 Hold，不判负（O 出生格 (2,10) 被占）
  const g2 = new Game({ seed: 9 });
  g2.hold = 'O';
  const g = emptyGrid();
  put(g, 2, 10, 2);
  g2.debugSetGrid(g);
  const before = {
    type: g2.active.type,
    cells: g2.active.cells.map((c) => ({ ...c })),
    queue: g2.queue.slice(),
  };
  const res = g2.holdPiece();
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'blocked');
  assert.equal(g2.state, 'playing', 'Hold 被堵不应判负');
  assert.equal(g2.hold, 'O', 'Hold 内容保持不变');
  assert.equal(g2.holdUsed, false);
  assert.equal(g2.active.type, before.type);
  assert.deepEqual(g2.active.cells, before.cells);
  assert.deepEqual(g2.queue, before.queue);

  // 清掉障碍后可正常换出
  g2.debugSetGrid(emptyGrid());
  const res2 = g2.holdPiece();
  assert.equal(res2.ok, true);
  assert.equal(g2.active.type, 'O');
  assert.equal(g2.hold, before.type);

  // 空 Hold 时队列下一块出生位被占：取消，hold 保持为空
  const g3 = new Game({ seed: 11 });
  g3.queue[0] = 'O';
  const gb = emptyGrid();
  put(gb, 2, 10, 4);
  g3.debugSetGrid(gb);
  const before3 = { type: g3.active.type, cells: g3.active.cells.map((c) => ({ ...c })), q: g3.queue.slice() };
  const res3 = g3.holdPiece();
  assert.equal(res3.ok, false);
  assert.equal(res3.reason, 'blocked');
  assert.equal(g3.hold, null);
  assert.equal(g3.state, 'playing');
  assert.equal(g3.active.type, before3.type);
  assert.deepEqual(g3.active.cells, before3.cells);
  assert.deepEqual(g3.queue, before3.q);

  // 数值重算：L1 存入 O，升到 L3（b=4）后换出 -> 4/8 棋盘格
  const g4 = new Game({ seed: 31 });
  g4.hold = 'O';
  g4.lockedCount = 24; // L3
  g4.level = 3;
  g4.debugSetGrid(emptyGrid());
  const r4 = g4.holdPiece();
  assert.equal(r4.ok, true);
  assert.equal(g4.active.type, 'O');
  for (const c of g4.active.cells) {
    assert.ok(c.v === 4 || c.v === 8, '换出块应按当前等级基数 4 赋值');
    assert.equal(c.v, ((c.x + c.y) & 1) === 0 ? 4 : 8);
  }
});

test('A8 每 12 块升级，第 13/25/73 块使用新等级的速度与基数；首局减速只影响普通重力', () => {
  const game = new Game({ seed: 77, slowStart: false });
  const safeCells = [
    { x: 0, y: 0, v: 2 }, { x: 1, y: 0, v: 4 }, { x: 2, y: 0, v: 2 }, { x: 3, y: 0, v: 4 },
  ];
  const checks = [];
  for (let i = 1; i <= 72; i++) {
    game.debugSetGrid(emptyGrid());
    game.debugSetActive('T', safeCells);
    game.lockActive();
    assert.equal(game.lockedCount, i);
    assert.equal(game.level, levelForLocked(i));
    const base = baseForLevel(game.level);
    for (const c of game.active.cells) {
      assert.ok(c.v === base || c.v === base * 2, `第 ${i + 1} 块数值 ${c.v} 应基于 b=${base}`);
    }
    assert.equal(game.dropInterval(false), speedForLevel(game.level), `第 ${i + 1} 块速度应为 T(L${game.level})`);
    assert.equal(game.dropInterval(true), Math.max(MIN_SOFT_INTERVAL, speedForLevel(game.level) / SOFT_DROP_DIV));
    if ([11, 12, 23, 24, 71, 72].includes(i)) {
      checks.push({ locked: i, level: game.level, nextBase: base, nextSpeed: game.dropInterval(false), nextValues: game.active.cells.map((c) => c.v) });
    }
  }
  const by = Object.fromEntries(checks.map((c) => [c.locked, c]));
  assert.equal(by[11].level, 1);
  assert.equal(by[12].level, 2);
  assert.equal(by[12].nextBase, 2);
  assert.ok(Math.abs(by[12].nextSpeed - 0.94) < 1e-12);
  assert.equal(by[23].level, 2);
  assert.equal(by[24].level, 3);
  assert.equal(by[24].nextBase, 4, '第 25 块开始 b=4（4/8）');
  assert.ok(by[24].nextValues.every((v) => v === 4 || v === 8));
  assert.ok(Math.abs(by[24].nextSpeed - 0.8836) < 1e-4);
  assert.equal(by[71].level, 6);
  assert.equal(by[72].level, 7);
  assert.equal(by[72].nextBase, 16, '第 73 块开始 b=16（16/32）');
  assert.ok(by[72].nextValues.every((v) => v === 16 || v === 32));
  assert.ok(Math.abs(by[72].nextSpeed - 0.6898697) < 1e-4);

  // 第 12 块触发开花：使用旧等级 L1 计分，然后才升级
  const g2 = new Game({ seed: 78, slowStart: false });
  g2.lockedCount = 11;
  g2.level = 1;
  const grid = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(grid, x, 0, v));
  g2.debugSetGrid(grid);
  g2.debugSetActive('T', [{ x: 0, y: 0, v: 2 }]);
  const res = g2.lockActive();
  assert.equal(g2.lockedCount, 12);
  assert.equal(g2.level, 2);
  const bloom = res.events.find((e) => e.type === 'bloom');
  assert.equal(bloom.points, 50 * 1 * 1 + 2 * 14, '开花得分应使用旧等级 L1');
  assert.equal(g2.active.cells.every((c) => c.v === 2 || c.v === 4), true, '第 13 块仍用 L2 基数 b=2');

  // 首局减速：仅普通重力 ×0.85，软降仍 T/12，第 21 块恢复
  const g3 = new Game({ seed: 79, slowStart: true });
  assert.equal(g3.dropInterval(false), 1.0 * NEWBIE_SLOW);
  assert.equal(g3.dropInterval(true), 1.0 / SOFT_DROP_DIV);
  g3.lockedCount = NEWBIE_PIECES - 1;
  assert.equal(g3.dropInterval(false), 1.0 * NEWBIE_SLOW);
  g3.lockedCount = NEWBIE_PIECES;
  assert.equal(g3.dropInterval(false), 1.0);
});

test('U13 2048 胜利冻结：首次触发冻结不生成、不响应输入；继续后只多一块；再次 2048 不弹窗', () => {
  const g = new Game({ seed: 42 });
  const grid = emptyGrid();
  put(grid, 0, 0, 1024);
  g.debugSetGrid(grid);
  g.queue[0] = 'T';
  g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }]);
  const qBefore = g.queue.slice();
  const res = g.lockActive();
  assert.equal(res.grid[0][0], 2048);
  assert.equal(res.reached2048, true);
  assert.equal(res.score, 2048 * 1);
  assert.equal(g.winReached, true);
  assert.equal(g.winPending, true);
  assert.equal(g.state, 'playing');
  assert.equal(g.active, null, '胜利冻结期间不生成下一块');
  assert.equal(g.lockedCount, 1);
  assert.deepEqual(g.queue, qBefore, '队列不消耗');

  // 冻结：tick / 输入全部无效
  const snap = { grid: g.grid.map((r) => r.slice()), score: g.score, locked: g.lockedCount, queue: g.queue.slice() };
  g.tick(10);
  assert.equal(g.move(-1), false);
  assert.equal(g.rotate(1), false);
  assert.equal(g.softStep(), false);
  assert.equal(g.hardDrop(), 0);
  assert.equal(g.holdPiece().ok, false);
  assert.equal(g.active, null);
  assert.equal(g.lockedCount, snap.locked);
  assert.equal(g.score, snap.score);
  assert.deepEqual(g.grid, snap.grid);
  assert.deepEqual(g.queue, snap.queue);

  // 继续无尽：只生成一块（队列首），队列补足到 5，不重复生成
  assert.equal(g.continueEndless(), true);
  assert.equal(g.winAcknowledged, true);
  assert.equal(g.winPending, false);
  assert.ok(g.active);
  assert.equal(g.active.type, 'T');
  assert.equal(g.active.cells.length, 4);
  assert.equal(g.queue.length, 5);
  const activeRef = g.active;
  // 再次调用不会重复生成
  g.continueEndless();
  assert.equal(g.active, activeRef, '继续无尽不应重复生成');
  assert.equal(g.state, 'playing');

  // 再次合成 2048：不再弹窗（winPending 不再置位），正常生成下一块
  const grid2 = emptyGrid();
  put(grid2, 0, 0, 1024);
  g.debugSetGrid(grid2);
  g.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }]);
  const r2 = g.lockActive();
  assert.equal(r2.reached2048, true);
  assert.equal(g.winPending, false, '无尽模式再次 2048 不再冻结');
  assert.ok(g.active, '应正常生成下一块');
  assert.equal(g.state, 'playing');

  // 继续无尽时若出生位被占 -> 树眠
  const g2 = new Game({ seed: 43 });
  const gd = emptyGrid();
  put(gd, 0, 0, 1024);
  g2.debugSetGrid(gd);
  g2.debugSetActive('I', [{ x: 0, y: 1, v: 1024 }]);
  g2.lockActive();
  assert.equal(g2.winPending, true);
  // 在隐藏出生行放障碍（不改变盘面其他格），模拟继续时出生被堵
  put(g2.grid, 2, 10, 2);
  put(g2.grid, 3, 10, 4);
  g2.queue[0] = 'O';
  assert.equal(g2.continueEndless(), false);
  assert.equal(g2.state, 'over');
  assert.equal(g2.active, null);
});

test('U15 7-bag：每袋是 7 种排列，同种两次出现位置差 ≤13；Next 队列始终 ≥3', () => {
  const game = new Game({ seed: 2024 });
  const seen = [];
  const total = 1400 * 7;
  for (let i = 0; i < total; i++) {
    seen.push(game.active.type);
    game.debugSetGrid(emptyGrid());
    game.hardDrop();
    assert.ok(game.queue.length >= 3, 'Next 队列应始终至少 3 块');
  }
  assert.equal(seen.length, total);
  for (let start = 0; start < total; start += 7) {
    const group = seen.slice(start, start + 7).sort();
    assert.deepEqual(group, TYPES.slice().sort(), `第 ${start / 7 + 1} 袋应包含全部 7 种`);
  }
  // 同种两次出现的最大位置差 ≤13
  const last = {};
  let maxGap = 0;
  for (let i = 0; i < total; i++) {
    const t = seen[i];
    if (last[t] !== undefined) maxGap = Math.max(maxGap, i - last[t]);
    last[t] = i;
  }
  assert.ok(maxGap <= 13, `同种最大位置差应 ≤13，实际 ${maxGap}`);
  assert.ok(maxGap >= 7, '应确实出现跨袋间隔');
});

test('U16 锁定延迟 0.5s、最多 10 次重置、第 11 次不重置、硬降立即锁定、离地计时清零', () => {
  const game = new Game({ seed: 8 });
  game.debugSetGrid(emptyGrid());
  game.debugSetActive('T', [
    { x: 1, y: 0, v: 4 }, { x: 2, y: 0, v: 2 }, { x: 3, y: 0, v: 4 }, { x: 2, y: 1, v: 4 },
  ], 2, 0);
  game.tick(0.4);
  assert.equal(game.lockedCount, 0, '0.4s 时不应锁定');
  game.tick(0.15);
  assert.equal(game.lockedCount, 1, '累计 0.55s 应锁定');
  assert.ok(LOCK_DELAY === 0.5);

  // 重置上限：10 次成功移动/旋转重置，第 11 次不再重置
  const g2 = new Game({ seed: 9 });
  g2.debugSetGrid(emptyGrid());
  g2.debugSetActive('T', [
    { x: 2, y: 0, v: 2 }, { x: 3, y: 0, v: 4 }, { x: 4, y: 0, v: 2 }, { x: 3, y: 1, v: 2 },
  ], 3, 0);
  for (let i = 0; i < 10; i++) {
    g2.tick(0.3);
    assert.equal(g2.lockedCount, 0);
    const ok = i % 2 === 0 ? g2.move(-1) : g2.move(1);
    assert.equal(ok, true, `第 ${i + 1} 次移动应成功`);
  }
  assert.equal(g2.lockResets, MAX_LOCK_RESETS);
  g2.tick(0.3);
  assert.equal(g2.lockedCount, 0);
  g2.move(-1); // 第 11 次成功移动：不重置
  g2.tick(0.25);
  assert.equal(g2.lockedCount, 1, '重置用尽后累计 0.5s 应锁定');

  // 旋转也计入重置
  const g3 = new Game({ seed: 10 });
  g3.debugSetGrid(emptyGrid());
  g3.debugSetActive('T', [
    { x: 2, y: 0, v: 2 }, { x: 3, y: 0, v: 4 }, { x: 4, y: 0, v: 2 }, { x: 3, y: 1, v: 2 },
  ], 3, 0);
  g3.tick(0.3);
  assert.equal(g3.rotateCW(), true);
  assert.equal(g3.lockResets, 1);
  assert.equal(g3.lockTimer, 0);

  // 离地后计时清零：O 被 (2,0) 托住，右移一格后悬空
  const g4 = new Game({ seed: 12 });
  const grid = emptyGrid();
  put(grid, 2, 0, 8); // 支撑点
  g4.debugSetGrid(grid);
  g4.debugSetActive('O', [
    { x: 2, y: 1, v: 4 }, { x: 3, y: 1, v: 2 }, { x: 2, y: 2, v: 2 }, { x: 3, y: 2, v: 4 },
  ], 2, 0);
  g4.tick(0.35);
  assert.ok(g4.lockTimer > 0, '被托住时应累积锁定计时');
  assert.equal(g4.move(1), true);
  assert.equal(g4.canMoveDown(), true, '右移一格后应悬空');
  assert.equal(g4.lockTimer, 0, '离地后锁定计时清零');
  g4.tick(0.05);
  assert.equal(g4.lockTimer, 0);

  // 硬降立即锁定
  const g5 = new Game({ seed: 13 });
  g5.debugSetGrid(emptyGrid());
  g5.debugSetActive('O', [
    { x: 2, y: 9, v: 4 }, { x: 3, y: 9, v: 2 }, { x: 2, y: 10, v: 2 }, { x: 3, y: 10, v: 4 },
  ], 2, 9);
  const d = g5.hardDrop();
  assert.equal(d, 9);
  assert.equal(g5.lockedCount, 1);
  assert.equal(g5.grid[0][2], 4);
  assert.equal(g5.grid[1][2], 2);
});

test('U17 软降/硬降计分：空盘 O 软降 2 格再硬降 7 格 = +16；直接硬降 9 格 = +18', () => {
  const g = new Game({ seed: 13 });
  g.debugSetGrid(emptyGrid());
  const oCells = (dy) => [
    { x: 2, y: 9 + dy, v: 4 }, { x: 3, y: 9 + dy, v: 2 },
    { x: 2, y: 10 + dy, v: 2 }, { x: 3, y: 10 + dy, v: 4 },
  ];
  g.debugSetActive('O', oCells(0), 2, 9);
  assert.equal(g.softStep(), true);
  assert.equal(g.softStep(), true);
  assert.equal(g.score, 2);
  const dist = g.hardDrop();
  assert.equal(dist, 7);
  assert.equal(g.score, 2 + 14);
  assert.equal(g.grid[0][2], 4);
  assert.equal(g.grid[1][2], 2);

  const g2 = new Game({ seed: 14 });
  g2.debugSetGrid(emptyGrid());
  g2.debugSetActive('O', oCells(0), 2, 9);
  assert.equal(g2.hardDrop(), 9);
  assert.equal(g2.score, 18);

  // 自动重力不计分
  const g3 = new Game({ seed: 15 });
  g3.debugSetGrid(emptyGrid());
  g3.debugSetActive('O', oCells(0), 2, 9);
  g3.tick(1.0);
  assert.equal(g3.score, 0);
  assert.ok(g3.active.cells.every((c) => c.y <= 9));
});

test('树眠后重新开始：状态完全重置', () => {
  const game = new Game({ seed: 6 });
  game.score = 999;
  game.lockedCount = 50;
  game.level = 5;
  game.hold = 'I';
  game.holdUsed = true;
  game.state = 'over';
  game.reset();
  assert.equal(game.state, 'playing');
  assert.equal(game.score, 0);
  assert.equal(game.level, 1);
  assert.equal(game.lockedCount, 0);
  assert.equal(game.hold, null);
  assert.equal(game.holdUsed, false);
  assert.equal(game.maxTile, 0);
  assert.equal(game.winReached, false);
  assert.equal(game.winPending, false);
  assert.ok(game.active);
  assert.equal(game.active.cells.length, 4);
  assert.deepEqual(checkInvariants(game.grid), []);
});

test('种子与普通格合并后退化为普通格（seedCells 清空）', () => {
  const g = new Game({ seed: 17 });
  const grid = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(grid, x, 0, v));
  put(grid, 0, 1, 4);
  g.debugSetGrid(grid);
  g.debugSetActive('I', [{ x: 5, y: 3, v: 2 }, { x: 5, y: 4, v: 4 }, { x: 5, y: 5, v: 2 }, { x: 5, y: 6, v: 4 }]);
  const res = g.lockActive();
  assert.equal(res.bloomCount, 1);
  assert.equal(g.grid[0][0], 8);
  assert.equal(g.seedCells.size, 0, '种子合并后不再标记为种子');
});

test('三步教学：每步需真实操作（拖动/旋转），错误操作校验失败，正确操作通过', () => {
  assert.equal(TUTORIAL_STEPS.length, 3);

  // 步骤 1 合年：出生为水平 I，直接硬降 / 只旋转不拖列 -> 均不匹配；旋转成竖块并右移到第 3 列 -> 2+2=4, 4+4=8
  let game = new Game({ seed: 1 });
  setupTutorialStep(game, 0);
  game.hardDrop();
  let res = game.lastResolve;
  assert.equal(TUTORIAL_STEPS[0].check(res, game.grid), false, '未旋转直接硬降应判定失败');

  game = new Game({ seed: 1 });
  setupTutorialStep(game, 0);
  assert.equal(game.rotateCW(), true, '步骤 1 应可轻点旋转成竖块');
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(TUTORIAL_STEPS[0].check(res, game.grid), false, '只旋转不拖到第 3 列应判定失败');

  game = new Game({ seed: 1 });
  setupTutorialStep(game, 0);
  assert.equal(game.rotateCW(), true, '步骤 1 应可轻点旋转成竖块');
  assert.equal(game.move(1), true, '步骤 1 应能向右拖到第 3 列');
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(res.chain, 2);
  assert.equal(res.score, 20);
  assert.equal(TUTORIAL_STEPS[0].check(res, game.grid), true);
  assert.equal(game.grid[0][2], 8);
  assert.equal(game.grid[1][2], 4);
  assert.equal(game.grid[2][2], 2);
  assert.equal(game.grid[3][2], 4);

  // 步骤 2 开花：初始在第 5 列（x=4），不拖动直接硬降 -> 不开花；右移 1 格到最右列 -> 开花 1 次
  game = new Game({ seed: 2 });
  setupTutorialStep(game, 1);
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(res.bloomCount, 0, '不拖到最右列不应开花');
  assert.equal(TUTORIAL_STEPS[1].check(res, game.grid), false);

  game = new Game({ seed: 2 });
  setupTutorialStep(game, 1);
  assert.equal(game.move(1), true, '步骤 2 应能向右拖到最右列');
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(res.bloomCount, 1);
  assert.equal(TUTORIAL_STEPS[1].check(res, game.grid), true);
  assert.equal(game.grid[0][1], 4, '种子 4 留在 (1,0)');
  assert.equal(game.grid[0][5], 2, '列 5 上方格下移一格');

  // 步骤 3 种子：初始在第 5 列，不移动直接硬降 -> 不合并；左移 1 格到种子旁 -> 4+4=8
  game = new Game({ seed: 3 });
  setupTutorialStep(game, 2);
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(res.mergeCount, 0, '不拖动直接硬降不应合并');
  assert.equal(TUTORIAL_STEPS[2].check(res, game.grid), false);

  game = new Game({ seed: 3 });
  setupTutorialStep(game, 2);
  assert.equal(game.move(-1), true, '步骤 3 应能向左拖到种子旁');
  game.hardDrop();
  res = game.lastResolve;
  assert.equal(res.mergeCount, 1);
  assert.equal(TUTORIAL_STEPS[2].check(res, game.grid), true);
  assert.equal(game.grid[0][2], 8);
});

test('教学 tick：gravity=false 时普通重力关闭，软降与 0.5s 锁定延迟仍生效', () => {
  // 普通重力关闭：1 秒不自动下落
  const g = new Game({ seed: 5 });
  g.debugSetGrid(emptyGrid());
  g.debugSetActive('T', [
    { x: 1, y: 6, v: 2 }, { x: 2, y: 6, v: 4 }, { x: 3, y: 6, v: 2 }, { x: 2, y: 7, v: 2 },
  ], 2, 6);
  const y0 = Math.min(...g.active.cells.map((c) => c.y));
  g.tick(2.0, false, false);
  assert.equal(Math.min(...g.active.cells.map((c) => c.y)), y0, 'gravity=false 时不应自动下落');
  assert.equal(g.score, 0);
  // 软降仍按 T/12 下落并 +1 分
  g.tick(1 / 12 + 1e-4, true, false);
  assert.equal(Math.min(...g.active.cells.map((c) => c.y)), y0 - 1, '软降应下移一格');
  assert.equal(g.score, 1, '软降每格 +1 分');
  // 继续软降到触底后，锁定延迟 0.5s 生效
  let guard = 0;
  while (g.canMoveDown() && guard++ < 20) g.tick(1 / 12 + 1e-4, true, false);
  assert.equal(g.canMoveDown(), false);
  const lockedBefore = g.lockedCount;
  g.tick(0.3, false, false);
  assert.equal(g.lockedCount, lockedBefore, '0.3s 时不应锁定');
  g.tick(0.25, false, false);
  assert.equal(g.lockedCount, lockedBefore + 1, '累计 0.5s 应锁定');

  // 教学步骤 3：竖 I 悬空（gravity=false 不会自动落），左移 1 格后用软降落到地面，再靠 0.5s 锁定延迟自动锁定
  const g2 = new Game({ seed: 6 });
  setupTutorialStep(g2, 2);
  assert.equal(g2.move(-1), true);
  g2.tick(0.3, false, false);
  assert.equal(g2.lockTimer, 0, '悬空时不应累积锁定计时');
  let softGuard = 0;
  while (g2.canMoveDown() && softGuard++ < 10) g2.tick(1 / 12 + 1e-4, true, false);
  assert.equal(g2.canMoveDown(), false, '软降后应落到地面');
  assert.equal(g2.lockedCount, 0, '软降落地后进入锁定延迟');
  g2.tick(0.3, false, false);
  assert.equal(g2.lockedCount, 0);
  g2.tick(0.25, false, false);
  assert.equal(g2.lockedCount, 1);
  assert.equal(g2.lastResolve.mergeCount, 1);
  assert.equal(TUTORIAL_STEPS[2].check(g2.lastResolve, g2.grid), true);
  assert.equal(g2.grid[0][2], 8);
});

test('预览 clearedCells：最终为 0 的旧格进入擦除列表，结果格进入 resultCells', () => {
  const g = new Game({ seed: 8 });
  const grid = emptyGrid();
  put(grid, 1, 0, 4);
  put(grid, 2, 0, 4);
  g.debugSetGrid(grid);
  // 当前块仅一格 (0,0)=4（落在 (0,0)），与 (1,0)=4 合并 -> (0,0)=8，(1,0) 被清空
  g.debugSetActive('I', [{ x: 0, y: 0, v: 4 }], 0, 0);
  const p = g.preview();
  assert.equal(p.grid[0][0], 8);
  assert.equal(p.grid[0][1], 0);
  assert.equal(p.grid[0][2], 4);
  assert.deepEqual(p.clearedCells, [{ x: 1, y: 0, value: 4 }]);
  assert.deepEqual(p.resultCells, [{ x: 0, y: 0, v: 8 }]);
  // 实际落子后与预览一致
  g.hardDrop();
  assert.equal(g.grid[0][0], 8);
  assert.equal(g.grid[0][1], 0);
  assert.equal(g.grid[0][2], 4);
});

test('预览纯度与幂等性：preview() 不修改真实状态，重复调用结果一致', () => {
  const rng = mulberry32(777);
  const g = new Game({ seed: 777 });
  const grid = emptyGrid();
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < W; x++) {
      if (rng() < 0.5) put(grid, x, y, [2, 4, 8, 16, 32][Math.floor(rng() * 5)]);
    }
  }
  // 修复相邻同数
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = grid[y][x];
    if (!v) continue;
    if (x + 1 < W && grid[y][x + 1] === v) grid[y][x + 1] = 0;
    if (y + 1 < H && grid[y + 1][x] === v) grid[y + 1][x] = 0;
  }
  g.debugSetGrid(grid);
  const before = JSON.stringify({
    grid: g.grid, score: g.score, level: g.level, queue: g.queue, bag: g.bag,
    active: g.active, dropTimer: g.dropTimer, lockTimer: g.lockTimer,
  });
  const p1 = g.preview();
  const p2 = g.preview();
  const after = JSON.stringify({
    grid: g.grid, score: g.score, level: g.level, queue: g.queue, bag: g.bag,
    active: g.active, dropTimer: g.dropTimer, lockTimer: g.lockTimer,
  });
  assert.equal(before, after, 'preview 不应修改任何真实状态');
  assert.deepEqual(p1, p2, '重复 preview 结果应完全一致');
});
