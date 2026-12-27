// 《年轮之森》v3 核心数值配置（与 DESIGN_v3.md 第 5.8 节一致）

export const W = 6;            // 列数
export const H = 11;           // 总行数（y=0 为底行，y=9..10 为 2 行隐藏出生行）
export const VISIBLE_ROWS = 9; // 可见行数（y=0..8）
export const HIDDEN_ROWS = 2;

export const LOCK_DELAY = 0.5;        // 锁定延迟（秒）
export const MAX_LOCK_RESETS = 10;    // 移动/旋转最多重置锁定延迟次数
export const SOFT_DROP_DIV = 12;      // 软降间隔 = T / 12
export const MIN_SOFT_INTERVAL = 0.02;
export const MIN_SPEED = 0.15;
export const SPEED_DECAY = 0.94;
export const LEVEL_STEP = 12;         // 每锁定 12 块升 1 级
export const NEWBIE_PIECES = 20;      // 首局前 20 块减速
export const NEWBIE_SLOW = 0.85;
export const WIN_TILE = 2048;
export const CHAIN_CAP = 4;
export const ROW_MULT = [1, 2, 4, 8];
export const PARTICLE_CAP = 40;
export const MILESTONES = [128, 256, 512, 1024, 2048];

// 墙踢偏移（Lead 决议 2026-12-27，坐标系 y 向上：(0,1) 上移/地板踢，(0,-1) 下移/天花板踢）
// 通用 11 个，按固定顺序；I 块在其后追加 6 个专属偏移。
export const KICK_OFFSETS = [
  [0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, 1], [-1, 1], [1, 1],
  [0, -1], [-1, -1], [1, -1],
];
export const KICK_OFFSETS_I = KICK_OFFSETS.concat([
  [0, 2], [0, 3], [0, -2], [0, -3], [3, 0], [-3, 0],
]);
export const DPR_CAP = 2;
export const COMPACT_CHROME = 156;
export const NORMAL_CHROME = 232;
export const COMPACT_BREAKPOINT = 640;

export const STORAGE_KEY = 'nianlun-forest-v3';

/** 等级 L 对应的基数 b：L1-2=2, L3-4=4, L5-6=8, L7+=16 */
export function baseForLevel(level) {
  if (level <= 2) return 2;
  if (level <= 4) return 4;
  if (level <= 6) return 8;
  return 16;
}

/** 下落间隔 T(L) = max(0.15, 1.0 * 0.94^(L-1)) 秒/行 */
export function speedForLevel(level) {
  const L = Math.max(1, level);
  return Math.max(MIN_SPEED, 1.0 * Math.pow(SPEED_DECAY, L - 1));
}

/** 锁定块数 -> 等级（每 12 块 +1） */
export function levelForLocked(count) {
  return Math.floor(Math.max(0, count) / LEVEL_STEP) + 1;
}

/** 同时开花行数 -> 行数倍率 1/2/4/8 */
export function rowMultiplier(rows) {
  const n = Math.max(1, Math.min(4, rows));
  return ROW_MULT[n - 1];
}

/** 风级名称 */
export function windName(level) {
  if (level <= 2) return '微风';
  if (level <= 6) return '和风';
  if (level <= 13) return '山风';
  if (level <= 24) return '信风';
  return '风暴';
}

/** 季节名称（每 4 级换一季，循环） */
export function seasonName(level) {
  const names = ['春芽', '夏荫', '秋实', '冬藏'];
  return names[Math.floor((Math.max(1, level) - 1) / 4) % 4];
}

export function seasonIndex(level) {
  return Math.floor((Math.max(1, level) - 1) / 4) % 4;
}
