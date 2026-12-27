// 三步脚本教学：合年 -> 开花 -> 种子（只关普通重力；软降、锁定延迟、硬降均可用；可跳过）
// 每一步都要求一次真实操作（拖动选列 / 旋转），落子后校验预期结果，不匹配则提示重试并重置该步。

import { W, H } from './config.js';
import { buildSpawn } from './pieces.js';
import { emptyGrid } from './rules.js';

function sameGrid(a, b) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (a[y][x] !== b[y][x]) return false;
    }
  }
  return true;
}

function step1Target() {
  const g = emptyGrid();
  g[0][2] = 8; g[1][2] = 4; g[2][2] = 2; g[3][2] = 4;
  return g;
}

export const TUTORIAL_STEPS = [
  {
    id: 'merge',
    title: '合年',
    guide: '轻点旋转成竖块，拖到第 3 列再放下',
    hint: '轻点旋转，拖到第 3 列，下滑硬降',
    done: '同数相拥，年轮翻倍！',
    formula: '2+2→4，4+4→8',
    retry: '先轻点旋转成竖块，再向右拖到第 3 列放下',
    setup(game) {
      const g = emptyGrid();
      g[0][2] = 4;
      g[1][2] = 2;
      game.debugSetGrid(g);
      // 出生朝向的水平 I：需要轻点旋转成竖块，再向右拖 1 格到第 3 列（x=2）
      const piece = buildSpawn('I', 2, W, H);
      game.debugSetActive('I', piece.cells, piece.x, piece.y);
    },
    check(res, grid) {
      return res.chain === 2 && res.mergeCount === 2 && sameGrid(grid, step1Target());
    },
  },
  {
    id: 'bloom',
    title: '开花',
    guide: '把竖块拖到最右列补满底行',
    hint: '把竖块拖到最右列，下滑硬降',
    done: '满行开花，最大年轮结成种子',
    formula: '4 留在盘面，其余 5 格化作养分',
    retry: '把竖块向右拖到最右列，补满底行',
    setup(game) {
      const g = emptyGrid();
      [2, 4, 2, 4, 2, 0].forEach((v, x) => { g[0][x] = v; });
      game.debugSetGrid(g);
      // 竖直 I 悬在第 5 列（x=4，底部 y=3），需要向右拖 1 格到最右列（x=5）；底部 4 落到 (5,0) 补满底行
      game.debugSetActive('I', [
        { x: 4, y: 3, v: 4 }, { x: 4, y: 4, v: 2 }, { x: 4, y: 5, v: 4 }, { x: 4, y: 6, v: 2 },
      ], 4, 5);
    },
    check(res, grid) {
      return res.bloomCount === 1 && grid[0][1] === 4;
    },
  },
  {
    id: 'seed',
    title: '种子',
    guide: '把 4 拖到种子旁边，让种子再翻一倍',
    hint: '把 4 向左拖到种子旁边，下滑硬降',
    done: '种子会继续生长！',
    formula: '4+4→8',
    retry: '把竖块向左拖一格，让 4 落到种子 4 旁边',
    setup(game) {
      const g = emptyGrid();
      g[0][2] = 4;
      game.debugSetGrid(g);
      game.seedCells = new Set([2]); // key = y*W+x = 0*6+2
      // 竖直 I 悬在第 5 列（x=4，底部 y=3），需要向左拖 1 格到第 4 列（x=3）；底部 4 落到 (3,0) 与种子相邻
      game.debugSetActive('I', [
        { x: 4, y: 3, v: 4 }, { x: 4, y: 4, v: 2 }, { x: 4, y: 5, v: 4 }, { x: 4, y: 6, v: 2 },
      ], 4, 5);
    },
    check(res, grid) {
      return res.mergeCount === 1 && grid[0][2] === 8;
    },
  },
];

export function setupTutorialStep(game, index) {
  const step = TUTORIAL_STEPS[index];
  game.reset();
  game.paused = false;
  game.state = 'playing';
  step.setup(game);
  game.dropTimer = 0;
  game.lockTimer = 0;
  game.lockResets = 0;
  return step;
}
