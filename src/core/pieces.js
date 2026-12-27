// 7 种四格骨牌：坐标为相对旋转枢轴的局部坐标（y 向上）

export const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const SHAPES = {
  // 枢轴在水平 I 最左格（与 IMPLEMENTATION_SPEC 2.1 一致）；旋转靠通用+I 专属墙踢
  I: { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], spin: true },
  O: { cells: [[0, 0], [1, 0], [0, 1], [1, 1]], spin: false },
  // 3x3 骨牌枢轴在中心
  T: { cells: [[-1, 0], [0, 0], [1, 0], [0, 1]], spin: true },
  S: { cells: [[0, -1], [1, -1], [-1, 0], [0, 0]], spin: true },
  Z: { cells: [[-1, -1], [0, -1], [0, 0], [1, 0]], spin: true },
  J: { cells: [[-1, -1], [-1, 0], [0, 0], [1, 0]], spin: true },
  L: { cells: [[1, -1], [-1, 0], [0, 0], [1, 0]], spin: true },
};

/** 旋转一个相对偏移：dir=1 顺时针，dir=-1 逆时针（y 向上坐标系） */
export function rotateOffset(dx, dy, dir) {
  return dir > 0 ? [dy, -dx] : [-dy, dx];
}

/** 形状包围盒（相对枢轴） */
export function shapeBounds(type) {
  const cells = SHAPES[type].cells;
  let minDx = Infinity, maxDx = -Infinity, minDy = Infinity, maxDy = -Infinity;
  for (const [dx, dy] of cells) {
    if (dx < minDx) minDx = dx;
    if (dx > maxDx) maxDx = dx;
    if (dy < minDy) minDy = dy;
    if (dy > maxDy) maxDy = dy;
  }
  return { minDx, maxDx, minDy, maxDy, width: maxDx - minDx + 1, height: maxDy - minDy + 1 };
}

/**
 * 计算某形状的出生布局（不含盘面碰撞检查）。
 * 规则：包围盒水平居中 x0=floor((W-width)/2)，顶部对齐 y=H-1（即 y=10）。
 * 返回 { type, x, y, rot, cells:[{x,y,v}] }，其中 x,y 是枢轴位置。
 */
export function buildSpawn(type, base, W, H) {
  const shape = SHAPES[type];
  const b = shapeBounds(type);
  const x0 = Math.floor((W - b.width) / 2);
  const px = x0 - b.minDx;
  const py = (H - 1) - b.maxDy;
  const cells = shape.cells.map(([dx, dy]) => {
    const x = px + dx;
    const y = py + dy;
    return { x, y, v: ((x + y) & 1) === 0 ? base : base * 2 };
  });
  return { type, x: px, y: py, rot: 0, cells };
}
