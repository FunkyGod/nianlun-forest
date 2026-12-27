import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PALETTE, TILE_VALUES, contrastRatio, fontSizeFor, fontRatio, digitsOf, stageIndex, ICON_STAGES,
} from '../src/render/palette.js';
import {
  W, H, VISIBLE_ROWS, COMPACT_CHROME, NORMAL_CHROME, COMPACT_BREAKPOINT, DPR_CAP,
  baseForLevel, speedForLevel, levelForLocked,
} from '../src/core/config.js';
import { loadStore, saveStore, defaultStore, DEFAULT_SETTINGS } from '../src/core/storage.js';
import { ParticlePool } from '../src/render/particles.js';

test('A11 色板对比度：每级内板/数字 ≥4.5:1；256 使用 #B5523A 达 4.64:1', () => {
  for (const v of TILE_VALUES) {
    const s = PALETTE[v];
    const ratio = contrastRatio(s.bg, s.fg);
    assert.ok(ratio >= 4.5, `${v} 对比度 ${ratio.toFixed(2)} 应 ≥4.5（bg=${s.bg}, fg=${s.fg}）`);
  }
  assert.equal(PALETTE[256].bg, '#B5523A');
  assert.equal(PALETTE[256].fg, '#FFF7E2');
  assert.ok(Math.abs(contrastRatio('#B5523A', '#FFF7E2') - 4.64) < 0.02);
  // 256 以外各级与设计表一致
  assert.equal(PALETTE[2].bg, '#F5F1DC');
  assert.equal(PALETTE[128].bg, '#E09A52');
  assert.equal(PALETTE[512].bg, '#A65468');
  assert.equal(PALETTE[1024].bg, '#7A4E86');
  assert.equal(PALETTE[2048].bg, '#F2DE9A');
  assert.equal(PALETTE[4096].bg, '#2F4A44');
  // 深底浅字档位带深描边
  for (const v of [256, 512, 1024, 4096]) {
    assert.ok(PALETTE[v].stroke, `${v} 应有深色描边`);
  }
  // 4096+ 复用末档
  assert.equal(PALETTE[8192], undefined);
});

test('A11 字号规范：320px 宽 4 位数字 ≥14px；1–2/3/4/5 位系数正确', () => {
  // 三档典型单格尺寸（紧凑 320×568 / 375×667 / 390×844）
  const cells = [45.78, 48.33, 59.8];
  for (const cell of cells) {
    assert.ok(fontSizeFor(2048, cell) >= 14, `cell=${cell} 时 2048 字号应 ≥14px`);
    assert.ok(fontSizeFor(2048, cell) <= cell * 0.30 + 0.5);
    assert.ok(fontSizeFor(1024, cell) >= 14);
  }
  assert.equal(fontSizeFor(2, 47), Math.round(0.46 * 47 * 10) / 10);
  assert.equal(fontSizeFor(8, 50), Math.round(0.46 * 50 * 10) / 10);
  assert.equal(fontSizeFor(128, 50), Math.round(0.38 * 50 * 10) / 10);
  assert.equal(fontSizeFor(2048, 50), 15);
  assert.equal(fontSizeFor(16384, 50), Math.round(0.24 * 50 * 10) / 10);
  assert.equal(fontRatio(2), 0.46);
  assert.equal(fontRatio(64), 0.46);
  assert.equal(fontRatio(128), 0.38);
  assert.equal(fontRatio(2048), 0.30);
  assert.equal(fontRatio(16384), 0.24);
  assert.equal(digitsOf(2048), 4);
});

test('A11 阶段图标：11 阶映射（芽→千年轮/世界树）', () => {
  assert.equal(ICON_STAGES.length, 11);
  assert.equal(stageIndex(2), 0);
  assert.equal(stageIndex(4), 1);
  assert.equal(stageIndex(8), 2);
  assert.equal(stageIndex(16), 3);
  assert.equal(stageIndex(32), 4);
  assert.equal(stageIndex(64), 5);
  assert.equal(stageIndex(128), 6);
  assert.equal(stageIndex(256), 7);
  assert.equal(stageIndex(512), 8);
  assert.equal(stageIndex(1024), 9);
  assert.equal(stageIndex(2048), 10);
  assert.equal(stageIndex(4096), 10);
  assert.equal(stageIndex(8192), 10);
});

test('A11 布局常量与公式（Lead 决议）：紧凑 chrome=156、常规 chrome=232、cell∈[44,64]', () => {
  assert.equal(COMPACT_CHROME, 156);
  assert.equal(NORMAL_CHROME, 232);
  assert.equal(COMPACT_BREAKPOINT, 640);
  assert.equal(DPR_CAP, 2);
  const layoutCell = (vw, vh) => {
    const availH = vh;
    const chrome = availH < COMPACT_BREAKPOINT ? COMPACT_CHROME : NORMAL_CHROME;
    const raw = Math.min(0.92 * vw / W, (availH - chrome) / VISIBLE_ROWS);
    return Math.max(44, Math.min(64, raw));
  };
  const c320 = layoutCell(320, 568);
  const c375 = layoutCell(375, 667);
  const c390 = layoutCell(390, 844);
  assert.ok(Math.abs(c320 - 45.78) < 0.05, `320×568 cell≈45.78，实际 ${c320}`);
  assert.ok(Math.abs(c375 - 48.33) < 0.05, `375×667 cell≈48.33，实际 ${c375}`);
  assert.ok(Math.abs(c390 - 59.8) < 0.05, `390×844 cell≈59.8，实际 ${c390}`);
  for (const c of [c320, c375, c390]) {
    assert.ok(c >= 44 && c <= 64, `cell ${c} 应在 [44,64]`);
    assert.ok(fontSizeFor(2048, c) >= 14);
  }
});

test('localStorage 存档：默认值、损坏回退、保存/读取往返', () => {
  const mem = new Map();
  const mock = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const s0 = loadStore(mock);
  assert.deepEqual(s0, defaultStore());
  assert.equal(s0.bestScore, 0);
  assert.equal(s0.settings.sfx, true);
  assert.deepEqual(Object.keys(s0.settings).sort(), Object.keys(DEFAULT_SETTINGS).sort());

  s0.bestScore = 12345;
  s0.bestTile = 512;
  s0.bestChain = 4;
  s0.bestPieces = 88;
  s0.gamesPlayed = 3;
  s0.tutorialDone = true;
  s0.settings.preview = false;
  s0.settings.buttons = true;
  assert.equal(saveStore(mock, s0), true);
  const s1 = loadStore(mock);
  assert.equal(s1.bestScore, 12345);
  assert.equal(s1.bestTile, 512);
  assert.equal(s1.bestChain, 4);
  assert.equal(s1.bestPieces, 88);
  assert.equal(s1.gamesPlayed, 3);
  assert.equal(s1.tutorialDone, true);
  assert.equal(s1.settings.preview, false);
  assert.equal(s1.settings.buttons, true);

  // 损坏数据回退默认
  mem.set('nianlun-forest-v3', '{not json');
  const s2 = loadStore(mock);
  assert.equal(s2.bestScore, 0);
  assert.equal(s2.settings.preview, true);

  // 部分字段/非法值容错
  mem.set('nianlun-forest-v3', JSON.stringify({ bestScore: -5, bestTile: 'x', settings: { sfx: 'yes', preview: false } }));
  const s3 = loadStore(mock);
  assert.equal(s3.bestScore, 0);
  assert.equal(s3.bestTile, 0);
  assert.equal(s3.settings.sfx, true);
  assert.equal(s3.settings.preview, false);

  // 无 storage 时安全回退
  assert.equal(loadStore({ getItem() { throw new Error('denied'); } }).bestScore, 0);
  assert.equal(saveStore({ setItem() { throw new Error('quota'); } }, s0), false);
});

test('数值配置与设计表一致（抽样）', () => {
  assert.equal(baseForLevel(1), 2);
  assert.equal(baseForLevel(3), 4);
  assert.equal(baseForLevel(5), 8);
  assert.equal(baseForLevel(7), 16);
  assert.equal(levelForLocked(12), 2);
  assert.equal(levelForLocked(72), 7);
  assert.ok(Math.abs(speedForLevel(32) - 0.15) < 1e-12);
  assert.ok(Math.abs(speedForLevel(16) - 0.3953) < 0.0005);
  assert.ok(Math.abs(speedForLevel(24) - 0.2409) < 0.0005);
});

test('粒子池不依赖 DOM，可独立实例化并保持上限', () => {
  const pool = new ParticlePool(40);
  for (let i = 0; i < 60; i++) pool.spawn({ x: i, life: 0, maxLife: 0.5 });
  assert.equal(pool.length, 40);
  assert.equal(pool.items[0].x, 20);
  pool.clear();
  assert.equal(pool.length, 0);
});
