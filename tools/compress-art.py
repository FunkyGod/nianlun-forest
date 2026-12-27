# 将运行素材统一压缩为 WebP（保留透明），输出 publish/common/art 与 art-map.json
# 运行：python tools/compress-art.py
from PIL import Image
import os, json, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, 'public', 'assets', 'art')
OUT = os.path.join(ROOT, 'publish', 'common', 'art')

KEYS = [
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
]

def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT, exist_ok=True)
    mapping = {}
    total = 0
    for key in KEYS:
        src = os.path.join(ART, key)
        im = Image.open(src)
        is_bg = key.startswith('bg/')
        if is_bg:
            if im.width > 720:
                im = im.resize((720, int(im.height * 720 / im.width)), Image.LANCZOS)
            quality = 70
        elif key.startswith('tiles/') or key.startswith('hud/'):
            quality = 86
        else:
            quality = 82
        rel = key.rsplit('.', 1)[0] + '.webp'
        dst = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
        else:
            im = im.convert('RGB')
        im.save(dst, 'WEBP', quality=quality, method=6)
        mapping[key] = rel
        total += os.path.getsize(dst)
    with open(os.path.join(ROOT, 'publish', 'common', 'art-map.json'), 'w', encoding='utf-8') as f:
        json.dump(mapping, f, ensure_ascii=False, indent=1)
    print(f'compressed {len(KEYS)} assets -> {total / 1024:.1f} KB')

if __name__ == '__main__':
    main()
