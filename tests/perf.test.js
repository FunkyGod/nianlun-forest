import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/engine.js';
import { resolveLock, emptyGrid } from '../src/core/rules.js';
import { W, H, PARTICLE_CAP } from '../src/core/config.js';
import { mulberry32 } from '../src/core/rng.js';
import { ParticlePool } from '../src/render/particles.js';

function randomStableGrid(rng) {
  const vals = [2, 4, 8, 16, 32, 64, 128, 256];
  const g = emptyGrid();
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < W; x++) {
      if (rng() < 0.35) g[y][x] = vals[Math.floor(rng() * vals.length)];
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
  for (let x = 0; x < W; x++) { g[9][x] = 0; g[10][x] = 0; }
  return g;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

test('A10 性能微基准：resolveLock 平均 <0.1ms / P99 <1ms；preview 平均 <1ms', () => {
  const rng = mulberry32(20261227);
  const N = 10000;
  const times = [];
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    const g = randomStableGrid(rng);
    // 随机放置一个合法块（随机列，直接落到该列底部附近）
    const type = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'][i % 7];
    const base = 2;
    // 使用引擎的 buildSpawn 简化：在随机列构造一个单格锁定（规则不依赖形状）
    const x = Math.floor(rng() * W);
    let y = 0;
    while (y + 1 < H && g[y + 1][x] === 0) y++;
    const v = (i % 3 === 0) ? base * 2 : base;
    const s = performance.now();
    const r = resolveLock(g, [{ x, y, v }], 1 + (i % 20));
    const e = performance.now();
    times.push(e - s);
    assert.equal(r.guardHit, false);
  }
  const total = performance.now() - t0;
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = percentile(times, 95);
  const p99 = percentile(times, 99);
  const max = times[times.length - 1];
  console.log(`[A10] resolveLock x${N}: avg=${avg.toFixed(4)}ms p95=${p95.toFixed(4)}ms p99=${p99.toFixed(4)}ms max=${max.toFixed(4)}ms total=${total.toFixed(1)}ms`);
  assert.ok(avg < 0.1, `resolveLock 平均耗时应 <0.1ms，实际 ${avg}`);
  assert.ok(p99 < 1, `resolveLock P99 应 <1ms，实际 ${p99}`);

  // preview（含复制 + 落点 + 结算）
  const game = new Game({ seed: 555 });
  const M = 2000;
  const ptimes = [];
  for (let i = 0; i < M; i++) {
    game.debugSetGrid(randomStableGrid(rng));
    const s = performance.now();
    const p = game.preview();
    const e = performance.now();
    ptimes.push(e - s);
    assert.ok(p);
  }
  ptimes.sort((a, b) => a - b);
  const pavg = ptimes.reduce((a, b) => a + b, 0) / ptimes.length;
  const pp95 = percentile(ptimes, 95);
  const pp99 = percentile(ptimes, 99);
  console.log(`[A10] preview x${M}: avg=${pavg.toFixed(4)}ms p95=${pp95.toFixed(4)}ms p99=${pp99.toFixed(4)}ms`);
  assert.ok(pavg < 1, `preview 平均耗时应 <1ms，实际 ${pavg}`);
  assert.ok(pp99 < 1, `preview P99 应 <1ms，实际 ${pp99}`);
});

test('A10 粒子池上限：默认 40、低端机 20；超出丢弃最旧', () => {
  const pool = new ParticlePool(PARTICLE_CAP);
  assert.equal(pool.cap, 40);
  for (let i = 0; i < 100; i++) pool.spawn({ x: i, life: 0, maxLife: 1 });
  assert.equal(pool.length, 40);
  assert.equal(pool.items[0].x, 60, '超出上限应丢弃最旧的粒子');
  pool.setCap(20);
  assert.equal(pool.length, 20);
  pool.update(2);
  assert.equal(pool.length, 0, '生命周期结束后应清空');
  for (let i = 0; i < 50; i++) pool.spawn({ life: 0, maxLife: 1 });
  assert.ok(pool.length <= 20);
});
