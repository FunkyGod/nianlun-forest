// 色彩、数字字体、阶段图标与可读性工具（与 DESIGN_v3.md 4.5 节一致）

import { W, H, VISIBLE_ROWS } from '../core/config.js';

// 256 内板由 #C86A44 调整为 #B5523A（Lead 决议），使浅字对比度从 3.51 提升到 4.64（≥4.5）
export const PALETTE = {
  2: { bg: '#F5F1DC', fg: '#26301F', stroke: null, glow: null, name: '芽' },
  4: { bg: '#E3EFC7', fg: '#26301F', stroke: null, glow: null, name: '嫩叶' },
  8: { bg: '#C8E6A6', fg: '#1F2A18', stroke: null, glow: null, name: '新叶' },
  16: { bg: '#A6D68F', fg: '#1A2614', stroke: null, glow: null, name: '幼木' },
  32: { bg: '#F4D98F', fg: '#33270F', stroke: null, glow: null, name: '夏木' },
  64: { bg: '#EDB866', fg: '#33240D', stroke: null, glow: null, name: '秋叶' },
  128: { bg: '#E09A52', fg: '#2A1C0A', stroke: null, glow: null, name: '果实' },
  256: { bg: '#B5523A', fg: '#FFF7E2', stroke: '#3A1F12', glow: null, name: '枫红' },
  512: { bg: '#A65468', fg: '#FFF7E2', stroke: '#33151F', glow: null, name: '古木' },
  1024: { bg: '#7A4E86', fg: '#FFF7E2', stroke: '#2A1833', glow: 'rgba(255, 232, 170, 0.55)', name: '灵木' },
  2048: { bg: '#F2DE9A', fg: '#3A2A10', stroke: null, glow: 'rgba(255, 228, 130, 0.95)', name: '千年轮' },
  4096: { bg: '#2F4A44', fg: '#FFF7E2', stroke: '#16231F', glow: 'rgba(180, 255, 220, 0.5)', name: '世界树' },
};

export const TILE_VALUES = Object.keys(PALETTE).map(Number).sort((a, b) => a - b);

export function tileStyle(value) {
  if (PALETTE[value]) return PALETTE[value];
  let key = 2;
  for (const v of TILE_VALUES) if (v <= value) key = v;
  return PALETTE[key];
}

export function digitsOf(value) {
  return String(value).length;
}

/** 字号系数：1-2 位 0.46；3 位 0.38；4 位 0.30；5 位 0.24 */
export function fontRatio(value) {
  const n = digitsOf(value);
  if (n <= 2) return 0.46;
  if (n === 3) return 0.38;
  if (n === 4) return 0.30;
  return 0.24;
}

export function fontSizeFor(value, cell) {
  const n = digitsOf(value);
  const min = n >= 4 ? (n === 4 ? 14 : 8) : 8;
  return Math.max(min, Math.round(fontRatio(value) * cell * 10) / 10);
}

export const FONT_STACK = '"Nunito", "Baloo 2", "Arial Rounded MT Bold", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';

export function canvasFont(value, cell, weight = 800) {
  return `${weight} ${fontSizeFor(value, cell)}px ${FONT_STACK}`;
}

/** 阶段图标：2..2048+ 共 11 阶段（芽/叶/果/花/年轮） */
export const ICON_STAGES = ['芽', '嫩叶', '新叶', '幼木', '夏木', '秋叶', '果实', '枫红', '古木', '灵木', '千年轮'];

export function stageIndex(value) {
  const v = Math.max(2, value || 2);
  return Math.max(0, Math.min(10, Math.round(Math.log2(v)) - 1));
}

// ---------------- 季节 / 风 ----------------

export const SEASONS = [
  {
    key: 'spring', name: '春芽',
    skyTop: '#BFE3D2', skyMid: '#E9F2D0', skyBottom: '#F7E6D8',
    hillFar: '#9CC4A8', hillMid: '#7FAE8C', ground: '#5E8A63',
    treeTrunk: '#5B4636', treeLeaf: '#8FBF86', treeLeaf2: '#B4D69A',
    accent: '#F3B7C4', grass: '#6E9E6A', cloud: '#FFFBF2',
  },
  {
    key: 'summer', name: '夏荫',
    skyTop: '#8FC8E8', skyMid: '#C9E8F1', skyBottom: '#EAF4DA',
    hillFar: '#7FB39A', hillMid: '#5C9A78', ground: '#3F7A55',
    treeTrunk: '#4E3B2C', treeLeaf: '#5E9E62', treeLeaf2: '#8CC67C',
    accent: '#F6E7A8', grass: '#4E8A58', cloud: '#FFFFFF',
  },
  {
    key: 'autumn', name: '秋实',
    skyTop: '#F0D3A8', skyMid: '#F7E4BE', skyBottom: '#F6E9D6',
    hillFar: '#C9A87A', hillMid: '#B58A5E', ground: '#8A6A45',
    treeTrunk: '#5A4030', treeLeaf: '#D9924E', treeLeaf2: '#E9B96B',
    accent: '#C85A3E', grass: '#A07C4A', cloud: '#FFF7E8',
  },
  {
    key: 'winter', name: '冬藏',
    skyTop: '#6E7FA8', skyMid: '#A9B6D2', skyBottom: '#DCE3EC',
    hillFar: '#93A3BD', hillMid: '#7488A4', ground: '#5A6C82',
    treeTrunk: '#4A3F44', treeLeaf: '#B7C4D4', treeLeaf2: '#E4EAF2',
    accent: '#F6D08A', grass: '#6C7E92', cloud: '#F4F7FB',
  },
];

export function seasonForLevel(level) {
  return SEASONS[Math.floor((Math.max(1, level) - 1) / 4) % SEASONS.length];
}

// ---------------- 对比度（WCAG 2.x） ----------------

export function hexToRgb(hex) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((ch) => ch + ch).join('') : c;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export { W, H, VISIBLE_ROWS };
