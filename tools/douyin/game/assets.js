// 抖音小站版素材加载：读取包内压缩后的 WebP 素材，保留原 key 供渲染器使用
export const ART_KEYS = [
  'tiles/2.png', 'tiles/4.png', 'tiles/8.png', 'tiles/16.png', 'tiles/32.png', 'tiles/64.png',
  'tiles/128.png', 'tiles/256.png', 'tiles/512.png', 'tiles/1024.png', 'tiles/2048.png', 'tiles/4096.png',
  'board/base.png', 'board/frame.png',
  'fx/bud.png', 'fx/seed.png', 'fx/petal.png', 'fx/leaf.png', 'fx/dust.png',
  'actors/sprout-idle.png', 'actors/sprout-cheer.png', 'actors/sprout-sleep.png', 'actors/bird.png',
  'bg/sky.webp', 'bg/forest.webp', 'bg/grass.webp',
  'bg/tree-0.webp', 'bg/tree-32.webp', 'bg/tree-128.webp', 'bg/tree-512.webp', 'bg/tree-2048.webp',
  'hud/pause.png', 'hud/cloud.png', 'hud/danger.png', 'hud/hold.png', 'hud/next.png',
  'hud/key-left.png', 'hud/key-right.png', 'hud/key-rotate.png', 'hud/key-soft.png',
  'hud/key-hard.png', 'hud/key-hold.png',
];

export function assetUrl(key) {
  return 'assets/art/' + key.replace(/\.png$/, '.webp');
}

export function loadArt(timeoutMs = 4500) {
  const art = {};
  if (typeof Image === 'undefined') return Promise.resolve(art);
  const loadOne = (key) => new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => { art[key] = img; resolve(); };
      img.onerror = () => { resolve(); };
      img.src = assetUrl(key);
    } catch (e) { resolve(); }
  });
  const all = Promise.all(ART_KEYS.map(loadOne)).then(() => art);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(art), timeoutMs));
  return Promise.race([all, timeout]);
}
