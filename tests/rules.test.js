import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLock, emptyGrid, checkInvariants } from '../src/core/rules.js';
import {
  W, H, baseForLevel, speedForLevel, levelForLocked, rowMultiplier, KICK_OFFSETS, KICK_OFFSETS_I,
} from '../src/core/config.js';
import { buildSpawn } from '../src/core/pieces.js';
import { mulberry32 } from '../src/core/rng.js';

const put = (g, x, y, v) => { g[y][x] = v; };

test('A1 基础合并：[4,2] 顶部落 2 -> [8]，连锁 k=2，得分 4×1+8×2=20', () => {
  const g = emptyGrid();
  put(g, 2, 0, 4); put(g, 2, 1, 2);
  const r = resolveLock(g, [{ x: 2, y: 2, v: 2 }], 1);
  assert.equal(r.grid[0][2], 8);
  assert.equal(r.grid[1][2], 0);
  assert.equal(r.grid[2][2], 0);
  assert.equal(r.chain, 2);
  assert.equal(r.mergeCount, 2);
  assert.equal(r.score, 4 * 1 + 8 * 2);
  assert.equal(r.score, 20);
  assert.equal(r.bloomCount, 0);
  assert.deepEqual(checkInvariants(r.grid), []);
  assert.equal(r.events[0].type, 'merge');
  assert.equal(r.events[0].value, 4);
  assert.equal(r.events[0].chain, 1);
  assert.equal(r.events[1].value, 8);
  assert.equal(r.events[1].chain, 2);
  assert.equal(r.events[1].x, 2);
  assert.equal(r.events[1].y, 0);
  // 不修改输入盘面
  assert.equal(g[0][2], 4);
  assert.equal(g[1][2], 2);
  assert.equal(r.guardHit, false);
});

test('A2 满行开花 + 种子二次生长：锁定 (2,0)=2，得分 78+8=86', () => {
  const g = emptyGrid();
  put(g, 0, 0, 2); put(g, 1, 0, 4); put(g, 3, 0, 4); put(g, 4, 0, 2); put(g, 5, 0, 4);
  put(g, 0, 1, 4);
  const r = resolveLock(g, [{ x: 2, y: 0, v: 2 }], 1);

  const bloom = r.events.find((e) => e.type === 'bloom');
  assert.ok(bloom);
  assert.deepEqual(bloom.rows, [0]);
  assert.equal(bloom.rowMult, 1);
  assert.equal(bloom.removedSum, 14);
  assert.equal(bloom.points, 78);
  assert.equal(bloom.removed.length, 5);
  assert.deepEqual(bloom.seeds, [{ x: 1, y: 0, value: 4 }]);

  const merge = r.events.find((e) => e.type === 'merge');
  assert.ok(merge);
  assert.equal(merge.value, 8);
  assert.equal(merge.x, 0);
  assert.equal(merge.y, 0);
  assert.equal(merge.chain, 1);
  assert.equal(merge.points, 8);

  assert.equal(r.grid[0][0], 8);
  for (let x = 1; x < W; x++) assert.equal(r.grid[0][x], 0);
  assert.equal(r.grid[1][0], 0);
  assert.equal(r.score, 86);
  assert.equal(r.chain, 1);
  assert.equal(r.mergeCount, 1);
  assert.equal(r.bloomCount, 1);
  assert.equal(r.seeds.length, 0, '种子合并后不再标记为种子');
  assert.deepEqual(checkInvariants(r.grid), []);

  // 不同等级 L：开花部分 50L+28，合并 +8
  const r3 = resolveLock(g, [{ x: 2, y: 0, v: 2 }], 3);
  assert.equal(r3.score, 50 * 3 + 28 + 8);
});

test('A3 合并优先于开花：[2,4,4,2,4,2] 先合成 8，行不再满，不开花', () => {
  const g = emptyGrid();
  put(g, 0, 0, 2); put(g, 1, 0, 4); put(g, 3, 0, 2); put(g, 4, 0, 4); put(g, 5, 0, 2);
  const r = resolveLock(g, [{ x: 2, y: 0, v: 4 }], 1);
  assert.equal(r.bloomCount, 0);
  assert.equal(r.events.some((e) => e.type === 'bloom'), false);
  assert.deepEqual(r.grid[0], [2, 8, 0, 2, 4, 2]);
  assert.equal(r.score, 8);
  assert.equal(r.chain, 1);
  assert.equal(r.mergeCount, 1);
  assert.deepEqual(checkInvariants(r.grid), []);
});

test('A4 种子保护：第二次开花含旧种子 4 与更大值 8，旧种子保留，得分 78+74=152', () => {
  const g = emptyGrid();
  put(g, 1, 0, 2); put(g, 2, 0, 4); put(g, 3, 0, 2); put(g, 4, 0, 4); put(g, 5, 0, 2);
  put(g, 1, 1, 8); put(g, 2, 1, 2); put(g, 3, 1, 4); put(g, 4, 1, 2); put(g, 5, 1, 4);
  const r = resolveLock(g, [{ x: 0, y: 0, v: 4 }], 1);

  const blooms = r.events.filter((e) => e.type === 'bloom');
  assert.equal(blooms.length, 2);
  assert.deepEqual(blooms[0].seeds, [{ x: 0, y: 0, value: 4 }]);
  assert.equal(blooms[0].removedSum, 14);
  assert.equal(blooms[0].points, 78);
  assert.equal(blooms[0].removed.length, 5);

  assert.deepEqual(blooms[1].seeds, [{ x: 1, y: 0, value: 8 }]);
  assert.equal(blooms[1].removedSum, 12);
  assert.equal(blooms[1].points, 74);
  assert.equal(blooms[1].removed.length, 4, '旧种子受保护不被移除');

  assert.equal(r.grid[0][0], 4, '旧种子保留在 x=0');
  assert.equal(r.grid[0][1], 8, '新种子 8 留在 x=1');
  for (let x = 2; x < W; x++) assert.equal(r.grid[0][x], 0);
  for (let x = 0; x < W; x++) assert.equal(r.grid[1][x], 0);
  assert.equal(r.bloomCount, 2);
  assert.equal(r.mergeCount, 0);
  assert.equal(r.chain, 0);
  assert.equal(r.score, 152);
  assert.deepEqual(checkInvariants(r.grid), []);
});

test('A5 两行同时开花：两枚种子、倍率 ×2、列下移量等于下方移除数，得分 164', () => {
  const g = emptyGrid();
  put(g, 1, 0, 4); put(g, 2, 0, 2); put(g, 3, 0, 4); put(g, 4, 0, 2); put(g, 5, 0, 4);
  [4, 2, 4, 2, 4, 2].forEach((v, x) => put(g, x, 1, v));
  const r = resolveLock(g, [{ x: 0, y: 0, v: 2 }], 1);

  const blooms = r.events.filter((e) => e.type === 'bloom');
  assert.equal(blooms.length, 1, '两行同开算一次开花事件');
  const b = blooms[0];
  assert.deepEqual(b.rows, [0, 1]);
  assert.equal(b.rowMult, 2);
  assert.equal(b.removedSum, 28);
  assert.equal(b.points, 50 * 1 * 2 + 2 * 28);
  assert.equal(b.points, 156);
  assert.equal(b.seeds.length, 2);

  assert.equal(r.grid[0][0], 8, '列 0 种子下移 1 格后与列 1 种子相邻合并成 8');
  for (let x = 1; x < W; x++) assert.equal(r.grid[0][x], 0);
  for (let x = 0; x < W; x++) assert.equal(r.grid[1][x], 0);
  assert.equal(r.score, 164);
  assert.equal(r.bloomCount, 1);
  assert.equal(r.mergeCount, 1);
  assert.equal(r.chain, 1);
  assert.deepEqual(checkInvariants(r.grid), []);

  // 变体：两枚种子不同值不合并，验证各列下移量
  const g2 = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g2, x, 0, v));
  [8, 2, 8, 2, 8, 2].forEach((v, x) => put(g2, x, 1, v));
  put(g2, 0, 2, 16);
  const r2 = resolveLock(g2, [], 1);
  const b2 = r2.events.find((e) => e.type === 'bloom');
  assert.equal(b2.rowMult, 2);
  assert.deepEqual(b2.seeds.slice().sort((a, b) => a.x - b.x), [
    { x: 0, y: 0, value: 8 }, { x: 1, y: 0, value: 4 },
  ]);
  assert.equal(r2.grid[0][0], 8);
  assert.equal(r2.grid[0][1], 4);
  assert.equal(r2.grid[1][0], 16, '列 0 上方 16 下移 1 格');
  assert.equal(r2.grid[2][0], 0);
  assert.deepEqual(checkInvariants(r2.grid), []);
});

test('U01 非 active 的同数相邻不合并；active 才触发', () => {
  const g = emptyGrid();
  put(g, 0, 0, 2); put(g, 1, 0, 2);
  const r = resolveLock(g, [], 1);
  assert.equal(r.grid[0][0], 2);
  assert.equal(r.grid[0][1], 2);
  assert.equal(r.score, 0);
  assert.equal(r.mergeCount, 0);

  const r2 = resolveLock(g, [{ x: 0, y: 0, v: 2 }], 1);
  assert.equal(r2.grid[0][0], 4);
  assert.equal(r2.grid[0][1], 0);
  assert.equal(r2.score, 4);
});

test('U02 方向优先级：左优先于右', () => {
  const g = emptyGrid();
  put(g, 0, 0, 2); put(g, 1, 0, 2); put(g, 2, 0, 2);
  const r = resolveLock(g, [{ x: 1, y: 0, v: 2 }], 1);
  assert.deepEqual(r.grid[0].slice(0, 3), [4, 0, 2]);
  assert.equal(r.score, 4);
});

test('U03 方向优先级：下优先于左', () => {
  const g = emptyGrid();
  put(g, 1, 0, 4); put(g, 0, 1, 4); put(g, 1, 1, 4);
  const r = resolveLock(g, [{ x: 1, y: 1, v: 4 }], 1);
  assert.equal(r.grid[0][1], 8);
  assert.equal(r.grid[1][0], 4);
  assert.equal(r.grid[1][1], 0);
  assert.equal(r.score, 8);
});

test('U04 结果落点：上邻合并落到下格', () => {
  const g = emptyGrid();
  put(g, 0, 0, 4); put(g, 0, 1, 4);
  const r = resolveLock(g, [{ x: 0, y: 1, v: 4 }], 1);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[1][0], 0);
  assert.equal(r.score, 8);
});

test('U05 局部下移（有空洞）+ active 更新', () => {
  const g = emptyGrid();
  put(g, 0, 0, 4); put(g, 1, 0, 4);
  put(g, 1, 2, 2); put(g, 1, 3, 8);
  const r = resolveLock(g, [{ x: 1, y: 0, v: 4 }], 1);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[0][1], 0);
  assert.equal(r.grid[1][1], 2);
  assert.equal(r.grid[2][1], 8);
  assert.equal(r.grid[3][1], 0);
  assert.equal(r.score, 8);
});

test('U06 局部下移（有空洞）：[A,空,B,C] 移除 y=0 的 A -> [空,B,C,空]', () => {
  const g = emptyGrid();
  put(g, 0, 0, 4); put(g, 0, 1, 4); // 让 (0,0) 被合并移除
  put(g, 1, 0, 2); put(g, 1, 2, 4); put(g, 1, 3, 8);
  // active (1,0)=2 与 (0,0)? 不同值；改构造：列 1 的 (1,0)=2 与 (1,?) 无合并，用 (0,0)/(0,1) 合并触发 (0,0) 移除
  // 直接验证：列 1 的 y=0 是 source，需要在列 1 内合并
  const g2 = emptyGrid();
  put(g2, 1, 0, 4); put(g2, 1, 1, 4); // 合并后 source=(1,1) 不是 y0
  // 用横向合并让 (1,0) 成为 source：(0,0)=4, (1,0)=4, active=(0,0)
  const g3 = emptyGrid();
  put(g3, 0, 0, 4); put(g3, 1, 0, 4); put(g3, 1, 2, 2); put(g3, 1, 3, 8);
  const r = resolveLock(g3, [{ x: 0, y: 0, v: 4 }], 1);
  // (0,0) 为 active，向右找到 (1,0)=4 -> target=(0,0)=8, source=(1,0) 清空
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[0][1], 0);
  assert.equal(r.grid[1][1], 2, '原 (1,2)=2 下移到 y=1');
  assert.equal(r.grid[2][1], 8, '原 (1,3)=8 下移到 y=2');
  assert.equal(r.grid[3][1], 0);
  void g; void g2;
});

test('U07 5 连合并倍率封顶：32,16,8,4,2 + 2 -> 64，chain=5，score=452', () => {
  const g = emptyGrid();
  [32, 16, 8, 4, 2].forEach((v, y) => put(g, 0, y, v));
  const r = resolveLock(g, [{ x: 0, y: 5, v: 2 }], 1);
  assert.equal(r.grid[0][0], 64);
  assert.equal(r.chain, 5);
  assert.equal(r.mergeCount, 5);
  assert.equal(r.score, 4 * 1 + 8 * 2 + 16 * 3 + 32 * 4 + 64 * 4);
  assert.equal(r.score, 452);
  assert.deepEqual(checkInvariants(r.grid), []);
});

test('U08 连锁跨开花累加：先合并再开花再种子合并，chain=2，score=98', () => {
  const g = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g, x, 0, v));
  put(g, 0, 1, 4); put(g, 4, 1, 2); put(g, 4, 2, 2);
  const r = resolveLock(g, [{ x: 4, y: 2, v: 2 }], 1);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[0][4], 4);
  assert.equal(r.score, 4 + 78 + 16);
  assert.equal(r.score, 98);
  assert.equal(r.chain, 2);
  assert.equal(r.bloomCount, 1);
  assert.deepEqual(r.events.map((e) => e.type), ['merge', 'bloom', 'merge']);
  assert.deepEqual(checkInvariants(r.grid), []);
});

test('U09 3 行同开倍率 ×4：removedSum=42，points=200L+84，总分 292', () => {
  const g = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g, x, 0, v));
  [4, 2, 4, 2, 4, 2].forEach((v, x) => put(g, x, 1, v));
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g, x, 2, v));
  const r = resolveLock(g, [{ x: 0, y: 0, v: 2 }], 1);
  const b = r.events.find((e) => e.type === 'bloom');
  assert.equal(b.rows.length, 3);
  assert.equal(b.rowMult, 4);
  assert.equal(b.removedSum, 42);
  assert.equal(b.points, 200 * 1 + 84);
  assert.equal(r.score, 284 + 8);
  assert.equal(r.score, 292);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[0][1], 4);
  assert.equal(r.grid[1][1], 0);
  assert.deepEqual(checkInvariants(r.grid), []);
});

test('U10 rowMult 公式：1→1, 2→2, 3→4, 4→8, 5→8, 6→8', () => {
  for (const [n, m] of [[1, 1], [2, 2], [3, 4], [4, 8], [5, 8], [6, 8]]) {
    assert.equal(rowMultiplier(n), m);
  }
});

test('U11 全受保护种子满行（终止保护）：只保留最左最大值，其余 5 格强制移除，循环终止', () => {
  const g = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g, x, 0, v));
  [8, 0, 2, 4, 2, 4].forEach((v, x) => { if (v) put(g, x, 1, v); });
  [0, 0, 16, 2, 4, 2].forEach((v, x) => { if (v) put(g, x, 2, v); });
  [0, 0, 0, 32, 2, 4].forEach((v, x) => { if (v) put(g, x, 3, v); });
  [0, 0, 0, 0, 64, 2].forEach((v, x) => { if (v) put(g, x, 4, v); });
  [0, 0, 0, 0, 0, 128].forEach((v, x) => { if (v) put(g, x, 5, v); });
  const r = resolveLock(g, [], 1);
  assert.equal(r.bloomCount, 6);
  assert.equal(r.mergeCount, 0);
  assert.equal(r.guardHit, false);
  assert.deepEqual(r.grid[0], [0, 0, 0, 0, 0, 128]);
  for (let y = 1; y < H; y++) assert.deepEqual(r.grid[y], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(checkInvariants(r.grid), []);
  assert.equal(r.seeds.length, 1);
  assert.deepEqual(r.seeds[0], { x: 5, y: 0, value: 128 });
  // 最后一次开花强制移除了 5 个受保护种子：8+4+16+32+64 = 124
  const last = r.events[r.events.length - 1];
  assert.equal(last.type, 'bloom');
  assert.equal(last.removedSum, 124);
  assert.equal(last.removed.length, 5);
  assert.equal(last.points, 50 + 2 * 124);
});

test('U12 种子合并后退化：结果不在 protectedSeeds，后续开花不因它受保护而多保留', () => {
  // 用 A2 场景：种子 4 与下移的 4 合并成 8 后，8 不再是受保护种子
  const g = emptyGrid();
  put(g, 0, 0, 2); put(g, 1, 0, 4); put(g, 3, 0, 4); put(g, 4, 0, 2); put(g, 5, 0, 4);
  put(g, 0, 1, 4);
  const r = resolveLock(g, [{ x: 2, y: 0, v: 2 }], 1);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.seeds.length, 0);
});

test('U14 隐藏行开花先于出生判定：行 9 满行开花后种子留在 (1,9)，不阻挡 O 出生', () => {
  const g = emptyGrid();
  [2, 4, 2, 4, 2, 4].forEach((v, x) => put(g, x, 9, v));
  const r = resolveLock(g, [{ x: 0, y: 9, v: 2 }], 1);
  assert.equal(r.bloomCount, 1);
  assert.equal(r.grid[9][1], 4);
  assert.equal(r.grid[9][0], 0);
  assert.equal(r.grid[9][2], 0);
  // 与 O 出生格 (2,9),(3,9),(2,10),(3,10) 不重叠
  assert.equal(r.grid[9][2], 0);
  assert.equal(r.grid[9][3], 0);
  assert.equal(r.grid[10][2], 0);
  assert.equal(r.grid[10][3], 0);
});

test('合并结果落点：同列靠下、同行靠左；同列上方整体下移一格', () => {
  const g = emptyGrid();
  put(g, 0, 0, 4); put(g, 1, 0, 2); put(g, 2, 0, 2);
  const r = resolveLock(g, [{ x: 2, y: 0, v: 2 }], 1);
  assert.equal(r.grid[0][0], 8);
  assert.equal(r.grid[0][1], 0);
  assert.equal(r.grid[0][2], 0);
  assert.equal(r.chain, 2);
  assert.equal(r.score, 4 + 8 * 2);

  const g2 = emptyGrid();
  put(g2, 3, 0, 8); put(g2, 3, 1, 2); put(g2, 3, 2, 2); put(g2, 3, 3, 16);
  const r2 = resolveLock(g2, [{ x: 3, y: 2, v: 2 }], 1);
  assert.equal(r2.grid[0][3], 8);
  assert.equal(r2.grid[1][3], 4);
  assert.equal(r2.grid[2][3], 16);
  assert.equal(r2.grid[3][3], 0);
  assert.equal(r2.chain, 1);
  assert.equal(r2.score, 4);
  assert.deepEqual(checkInvariants(r2.grid), []);
});

test('数值配置：等级/基数/速度/行数倍率/墙踢集合', () => {
  assert.equal(baseForLevel(1), 2);
  assert.equal(baseForLevel(2), 2);
  assert.equal(baseForLevel(3), 4);
  assert.equal(baseForLevel(4), 4);
  assert.equal(baseForLevel(5), 8);
  assert.equal(baseForLevel(6), 8);
  assert.equal(baseForLevel(7), 16);
  assert.equal(baseForLevel(30), 16);

  assert.equal(levelForLocked(0), 1);
  assert.equal(levelForLocked(11), 1);
  assert.equal(levelForLocked(12), 2);
  assert.equal(levelForLocked(23), 2);
  assert.equal(levelForLocked(24), 3);
  assert.equal(levelForLocked(71), 6);
  assert.equal(levelForLocked(72), 7);

  assert.ok(Math.abs(speedForLevel(1) - 1.0) < 1e-12);
  assert.ok(Math.abs(speedForLevel(2) - 0.94) < 1e-12);
  assert.ok(Math.abs(speedForLevel(3) - 0.94 * 0.94) < 1e-12);
  assert.ok(Math.abs(speedForLevel(7) - Math.pow(0.94, 6)) < 1e-12);
  assert.equal(speedForLevel(32), 0.15);
  assert.equal(speedForLevel(33), 0.15);
  for (let L = 1; L <= 35; L++) {
    assert.ok(speedForLevel(L) >= 0.15);
    assert.ok(speedForLevel(L) <= 1.0);
    if (L > 1) assert.ok(speedForLevel(L) <= speedForLevel(L - 1));
  }

  // 墙踢顺序（Lead 决议）：通用 11 个 + I 专属 6 个
  assert.deepEqual(KICK_OFFSETS, [
    [0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, 1], [-1, 1], [1, 1],
    [0, -1], [-1, -1], [1, -1],
  ]);
  assert.deepEqual(KICK_OFFSETS_I.slice(11), [
    [0, 2], [0, 3], [0, -2], [0, -3], [3, 0], [-3, 0],
  ]);
});

test('U19 出生数值表：L1 各骨牌 2/4 交替，L3 全部翻倍', () => {
  const expectedL1 = {
    I: { 1: 4, 2: 2, 3: 4, 4: 2 },
    O: { '2,9': 4, '3,9': 2, '2,10': 2, '3,10': 4 },
    T: { '1,9': 2, '2,9': 4, '3,9': 2, '2,10': 2 },
    S: { '2,9': 4, '3,9': 2, '1,10': 4, '2,10': 2 },
    Z: { '1,9': 2, '2,9': 4, '2,10': 2, '3,10': 4 },
    J: { '1,9': 2, '1,10': 4, '2,10': 2, '3,10': 4 },
    L: { '3,9': 2, '1,10': 4, '2,10': 2, '3,10': 4 },
  };
  for (const type of Object.keys(expectedL1)) {
    const p = buildSpawn(type, 2, W, H);
    for (const c of p.cells) {
      const key = type === 'I' ? c.x : `${c.x},${c.y}`;
      assert.equal(c.v, expectedL1[type][key], `${type} 出生格 ${key} 数值`);
    }
    const p3 = buildSpawn(type, 4, W, H);
    for (let i = 0; i < 4; i++) {
      assert.equal(p3.cells[i].v, p.cells[i].v * 2, `${type} L3 数值翻倍`);
    }
  }
  assert.equal(buildSpawn('I', 2, W, H).x, 1);
  assert.equal(buildSpawn('I', 2, W, H).y, 10);
  assert.equal(buildSpawn('O', 2, W, H).x, 2);
  assert.equal(buildSpawn('O', 2, W, H).y, 9);
});

test('随机稳定盘面 + 随机落子：不变式与预览一致（300 例）', async () => {
  const { Game } = await import('../src/core/engine.js');
  const rng = mulberry32(20260200);
  const vals = [2, 4, 8, 16, 32, 64, 128, 256];
  const patA = [2, 4, 2, 4, 2, 4];
  const patB = [4, 2, 4, 2, 4, 2];
  const patC = [2, 8, 2, 8, 2, 8];
  const patD = [8, 2, 8, 2, 8, 2];

  function randomStableGrid() {
    const g = emptyGrid();
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < W; x++) {
        if (rng() < 0.38) g[y][x] = vals[Math.floor(rng() * vals.length)];
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = g[y][x];
        if (!v) continue;
        if (x + 1 < W && g[y][x + 1] === v) g[y][x + 1] = 0;
        if (y + 1 < H && g[y + 1][x] === v) g[y + 1][x] = 0;
      }
    }
    if (rng() < 0.4) {
      const p0 = [patA, patC][Math.floor(rng() * 2)];
      const p1 = [patB, patD][Math.floor(rng() * 2)];
      for (let x = 0; x < W; x++) g[0][x] = p0[x];
      if (rng() < 0.55) for (let x = 0; x < W; x++) g[1][x] = p1[x];
      if (rng() < 0.3) for (let x = 0; x < W; x++) g[2][x] = p0[x];
    }
    for (let x = 0; x < W; x++) { g[9][x] = 0; g[10][x] = 0; }
    return g;
  }

  let bloomSeen = 0;
  for (let i = 0; i < 300; i++) {
    const game = new Game({ seed: 1000 + i });
    game.debugSetGrid(randomStableGrid());
    const preview = game.preview();
    assert.ok(preview, 'preview 应存在');
    const scoreBefore = game.score;
    const dist = game.hardDrop();
    const res = game.lastResolve;
    assert.equal(preview.scoreGain, res.score, '预览得分增量应与实际一致');
    assert.equal(preview.mergeCount, res.mergeCount);
    assert.equal(preview.bloomCount, res.bloomCount);
    assert.equal(preview.chain, res.chain);
    assert.equal(preview.reached2048, res.reached2048 && !game.winAcknowledged);
    assert.equal(game.score - scoreBefore, res.score + 2 * dist);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        assert.equal(preview.grid[y][x], game.grid[y][x], `格 (${x},${y}) 预览与实际不一致`);
      }
    }
    assert.deepEqual(checkInvariants(game.grid), [], '结算后应满足不变式');
    if (res.bloomCount > 0) bloomSeen += 1;
  }
  assert.ok(bloomSeen > 20, `应覆盖到足够多的开花样本，实际 ${bloomSeen}`);
});
