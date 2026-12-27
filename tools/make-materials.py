# 生成平台素材：图标、封面、宣传图、实机截图
# 运行：python tools/make-materials.py
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageFont
import os, shutil, math

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, 'public', 'assets', 'art')
OUT = os.path.join(ROOT, 'publish', 'materials')
os.makedirs(OUT, exist_ok=True)

FONT_SERIF = r'C:\Windows\Fonts\NotoSerifSC-VF.ttf'
FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_SANS = r'C:\Windows\Fonts\msyh.ttc'
FONT_ROP = r'C:\Windows\Fonts\STHUPO.TTF'

def art(name, size=None):
    im = Image.open(os.path.join(ART, name)).convert('RGBA')
    if size:
        im = im.resize(size, Image.LANCZOS)
    return im

def fit_cover(im, w, h):
    iw, ih = im.size
    s = max(w / iw, h / ih)
    nw, nh = int(iw * s + 0.5), int(ih * s + 0.5)
    im2 = im.resize((nw, nh), Image.LANCZOS)
    l = (nw - w) // 2
    t = (nh - h) // 2
    return im2.crop((l, t, l + w, t + h))

def make_backdrop(w, h):
    """用游戏内背景素材拼出全幅插画背景（无模糊填充，全幅统一构图）"""
    sky = fit_cover(art('bg/sky.webp'), w, h)
    base = sky.convert('RGBA')
    # forest layer: 原图 864x1536 半透明山林，铺满
    forest = art('bg/forest.webp')
    s = w / forest.width
    fh = int(forest.height * s)
    # forest 顶部多为透明天空，按比例放到下半部
    forest_r = forest.resize((w, fh), Image.LANCZOS)
    base.alpha_composite(forest_r, (0, int(h - fh * 0.78)))
    grass = art('bg/grass.webp')
    gs = w / grass.width
    gh = int(grass.height * gs)
    grass_r = grass.resize((w, gh), Image.LANCZOS)
    base.alpha_composite(grass_r, (0, h - gh))
    return base

def put_glow_text(canvas, xy, text, font, fill, stroke, stroke_w=6, shadow=(20, 30, 20, 130), glow=None, anchor='mm'):
    x, y = xy
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # shadow
    for dx, dy in [(0, stroke_w + 6), (0, stroke_w + 3), (4, 8)]:
        d.text((x + dx, y + dy), text, font=font, fill=shadow, stroke_width=stroke_w, stroke_fill=shadow, anchor=anchor)
    if glow:
        gl = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(gl)
        gd.text((x, y), text, font=font, fill=glow, stroke_width=stroke_w + 6, stroke_fill=glow, anchor=anchor)
        gl = gl.filter(ImageFilter.GaussianBlur(stroke_w * 2))
        canvas.alpha_composite(gl)
    d.text((x, y), text, font=font, fill=fill, stroke_width=stroke_w, stroke_fill=stroke, anchor=anchor)
    canvas.alpha_composite(layer)

def draw_board(canvas, cx, cy, bw, bh, tiles, angle=0, scale_cells=1.0, seed_end=False):
    """绘制游戏棋盘（使用游戏原素材 frame + tiles），返回图层"""
    frame = art('board/frame.png').resize((bw, bh), Image.LANCZOS)
    base = art('board/base.png').resize((int(bw * 0.90), int(bh * 0.91)), Image.LANCZOS)
    board = Image.new('RGBA', (bw, bh), (0, 0, 0, 0))
    # 底板
    bx = (bw - base.width) // 2
    by = (bh - base.height) // 2
    board.alpha_composite(base, (bx, by))
    # 外框（frame 原素材带透明内孔）
    board.alpha_composite(frame, (0, 0))
    # 6 列 x 9 可见行 网格区域（与游戏内比例近似）
    gx, gy = int(bw * 0.065), int(bh * 0.115)
    gw, gh = int(bw * 0.87), int(bh * 0.775)
    cols, rows = 6, 9
    cw, ch = gw / cols, gh / rows
    tile_cache = {}
    palette = {}
    try:
        import json
        palette = json.load(open(os.path.join(ART, 'palette.json'), encoding='utf-8'))
    except Exception:
        palette = {}
    for (c, r, val) in tiles:
        if c < 0 or c >= cols or r < 0 or r >= rows:
            continue
        ts = int(min(cw, ch) * 0.94)
        key = val
        if key not in tile_cache:
            base_t = art(f'tiles/{val}.png').resize((ts, ts), Image.LANCZOS)
            td = ImageDraw.Draw(base_t)
            txt = str(val)
            fsize = int(ts * (0.40 if len(txt) <= 2 else 0.32 if len(txt) == 3 else 0.27))
            tf = ImageFont.truetype(FONT_BOLD, fsize)
            ink = palette.get(str(val), {}).get('text', '#26301F')
            # 轻微阴影增加可读性
            td.text((ts / 2 + 1.5, ts / 2 + 2), txt, font=tf, fill=(0, 0, 0, 60), anchor='mm')
            td.text((ts / 2, ts / 2), txt, font=tf, fill=ink, anchor='mm')
            tile_cache[key] = base_t
        t = tile_cache[key]
        px = int(gx + c * cw + (cw - ts) / 2)
        py = int(gy + r * ch + (ch - ts) / 2)
        board.alpha_composite(t, (px, py))
    if angle:
        board = board.rotate(angle, resample=Image.BICUBIC, expand=True)
    canvas.alpha_composite(board, (int(cx - board.width / 2), int(cy - board.height / 2)))
    return board

def make_icon():
    size = 512
    im = Image.new('RGBA', (size, size), (43, 61, 51, 255))
    # 柔和径向渐变
    grad = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    for r in range(360, 0, -8):
        a = int(70 * (1 - r / 360))
        gd.ellipse((256 - r, 190 - r, 256 + r, 190 + r), fill=(140, 198, 124, a))
    im.alpha_composite(grad)
    # 奶油圆盘
    d = ImageDraw.Draw(im)
    d.ellipse((46, 46, 466, 466), fill=(246, 236, 211, 255), outline=(92, 69, 43, 255), width=14)
    d.ellipse((70, 70, 442, 442), outline=(201, 170, 112, 255), width=4)
    # 树（淡）
    tree = art('bg/tree-512.webp').resize((250, 222), Image.LANCZOS)
    tree.putalpha(tree.split()[3].point(lambda v: int(v * 0.55)))
    im.alpha_composite(tree, (256 - 125, 92))
    # 芽灵
    sprout = art('actors/sprout-idle.png').resize((300, 300), Image.LANCZOS)
    im.alpha_composite(sprout, (256 - 150, 155))
    # 2048 小木牌
    d.rounded_rectangle((176, 388, 336, 448), radius=16, fill=(47, 74, 56, 255), outline=(255, 233, 168, 255), width=4)
    f = ImageFont.truetype(FONT_BOLD, 38)
    d.text((256, 416), '2048', font=f, fill=(255, 233, 168, 255), anchor='mm')
    im.save(os.path.join(OUT, 'icon-512.png'))
    shutil.copyfile(os.path.join(OUT, 'icon-512.png'), os.path.join(OUT, 'icon.png'))
    print('icon ok')

def make_vertical_cover():
    W, H = 900, 1200
    im = make_backdrop(W, H)
    # 眠树 + 花树在背景上方
    tree = art('bg/tree-2048.webp')
    tw = 760
    th = int(tree.height * tw / tree.width)
    tree_r = tree.resize((tw, th), Image.LANCZOS)
    im.alpha_composite(tree_r, ((W - tw) // 2, 120))
    # 标题
    f_title = ImageFont.truetype(FONT_SERIF, 132)
    f_sub = ImageFont.truetype(FONT_BOLD, 40)
    # 顶部柔光
    shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for y in range(0, 420):
        a = int(120 * (1 - y / 420))
        sd.line((0, y, W, y), fill=(24, 42, 34, a))
    im.alpha_composite(shade)
    put_glow_text(im, (W // 2, 140), '年轮之森', f_title, (255, 243, 207, 255), (38, 62, 48, 255), 9, glow=(255, 225, 150, 110))
    # 副标题胶囊
    d = ImageDraw.Draw(im)
    sub = '2048 × 俄罗斯方块'
    tw2 = d.textlength(sub, font=f_sub)
    pad = 34
    d.rounded_rectangle((W / 2 - tw2 / 2 - pad, 240, W / 2 + tw2 / 2 + pad, 306), radius=33,
                        fill=(43, 61, 51, 235), outline=(255, 233, 168, 255), width=4)
    d.text((W / 2, 272), sub, font=f_sub, fill=(255, 233, 168, 255), anchor='mm')
    # 棋盘（居中下方）
    tiles = [
        (0, 7, 2), (1, 7, 4), (2, 7, 8), (3, 7, 16), (4, 7, 32), (5, 7, 64),
        (0, 6, 128), (1, 6, 256), (2, 6, 512), (3, 6, 1024), (4, 6, 2048),
        (2, 5, 64), (3, 5, 128), (4, 5, 256),
        (1, 4, 8), (2, 4, 16),
    ]
    draw_board(im, W // 2, 745, 560, 780, tiles)
    # 芽灵在左下，不遮标题
    sprout = art('actors/sprout-cheer.png').resize((230, 230), Image.LANCZOS)
    im.alpha_composite(sprout, (24, 930))
    # 底部标签
    f_tag = ImageFont.truetype(FONT_BOLD, 34)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((60, 1108, 330, 1166), radius=29, fill=(246, 236, 211, 240), outline=(92, 69, 43, 255), width=3)
    d.text((195, 1137), '单局 3–8 分钟', font=f_tag, fill=(59, 46, 30, 255), anchor='mm')
    d.rounded_rectangle((570, 1108, 840, 1166), radius=29, fill=(246, 236, 211, 240), outline=(92, 69, 43, 255), width=3)
    d.text((705, 1137), '竖屏单手 · 离线', font=f_tag, fill=(59, 46, 30, 255), anchor='mm')
    im = im.convert('RGB')
    im.save(os.path.join(OUT, 'cover-900x1200.jpg'), quality=92)
    im.resize((600, 800), Image.LANCZOS).save(os.path.join(OUT, 'cover-600x800.jpg'), quality=92)
    print('cover ok')

def make_banner():
    W, H = 1920, 1080
    im = make_backdrop(W, H)
    # 右侧花树
    tree = art('bg/tree-2048.webp')
    tw = 900
    th = int(tree.height * tw / tree.width)
    tree_r = tree.resize((tw, th), Image.LANCZOS)
    im.alpha_composite(tree_r, (W - tw + 120, 120))
    # 左侧暖色光晕衬标题
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-260, -140, 1080, 820), fill=(255, 238, 190, 42))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    im.alpha_composite(glow)
    # 标题区
    f_title = ImageFont.truetype(FONT_SERIF, 220)
    f_sub = ImageFont.truetype(FONT_BOLD, 62)
    f_small = ImageFont.truetype(FONT_BOLD, 40)
    put_glow_text(im, (125, 300), '年轮之森', f_title, (255, 243, 207, 255), (38, 62, 48, 255), 12, glow=(255, 225, 150, 110), anchor='lm')
    d = ImageDraw.Draw(im)
    sub = '2048 × 俄罗斯方块'
    tw2 = d.textlength(sub, font=f_sub)
    d.rounded_rectangle((125, 430, 125 + tw2 + 72, 526), radius=48, fill=(43, 61, 51, 240), outline=(255, 233, 168, 255), width=5)
    d.text((125 + 36 + tw2 / 2, 478), sub, font=f_sub, fill=(255, 233, 168, 255), anchor='mm')
    # 卖点三行
    lines = ['同数相拥翻倍 · 满行开花留种子', '把一枚年轮长到 2048，唤醒眠树', '竖屏单手 · 单局 3–8 分钟 · 离线可玩']
    for i, line in enumerate(lines):
        y = 604 + i * 74
        d.ellipse((132, y - 10, 152, y + 10), fill=(255, 233, 168, 255), outline=(38, 62, 48, 255), width=3)
        d.text((172, y), line, font=f_small if i < 2 else f_small, fill=(255, 250, 235, 255), stroke_width=3, stroke_fill=(30, 48, 39, 255), anchor='lm')
    # 右侧棋盘（不遮标题）
    tiles = [
        (0, 7, 2), (1, 7, 4), (2, 7, 8), (3, 7, 16), (4, 7, 32), (5, 7, 64),
        (0, 6, 128), (1, 6, 256), (2, 6, 512), (3, 6, 1024), (4, 6, 2048),
        (2, 5, 64), (3, 5, 128), (4, 5, 256),
        (1, 4, 8), (2, 4, 16),
    ]
    draw_board(im, 1440, 570, 540, 760, tiles)
    # 芽灵放左下角
    sprout = art('actors/sprout-cheer.png').resize((240, 240), Image.LANCZOS)
    im.alpha_composite(sprout, (160, 786))
    im = im.convert('RGB')
    im.save(os.path.join(OUT, 'banner-1920x1080.jpg'), quality=92)
    # 方图
    S = 1440
    sq = make_backdrop(S, S)
    tree2 = art('bg/tree-2048.webp')
    tw = 900
    th = int(tree2.height * tw / tree2.width)
    sq.alpha_composite(tree2.resize((tw, th), Image.LANCZOS), ((S - tw) // 2 + 160, 120))
    f_t2 = ImageFont.truetype(FONT_SERIF, 176)
    put_glow_text(sq, (S // 2 - 110, 190), '年轮之森', f_t2, (255, 243, 207, 255), (38, 62, 48, 255), 10, glow=(255, 225, 150, 110))
    d2 = ImageDraw.Draw(sq)
    f_s2 = ImageFont.truetype(FONT_BOLD, 52)
    sub2 = '2048 × 俄罗斯方块'
    tw3 = d2.textlength(sub2, font=f_s2)
    d2.rounded_rectangle((S / 2 - 110 - tw3 / 2 - 30, 310, S / 2 - 110 + tw3 / 2 + 30, 388), radius=39,
                         fill=(43, 61, 51, 240), outline=(255, 233, 168, 255), width=5)
    d2.text((S / 2 - 110, 349), sub2, font=f_s2, fill=(255, 233, 168, 255), anchor='mm')
    tiles2 = [
        (0, 7, 2), (1, 7, 4), (2, 7, 8), (3, 7, 16), (4, 7, 32), (5, 7, 64),
        (0, 6, 128), (1, 6, 256), (2, 6, 512), (3, 6, 1024), (4, 6, 2048),
        (2, 5, 64), (3, 5, 128), (4, 5, 256),
    ]
    draw_board(sq, S // 2, 900, 620, 870, tiles2)
    spr2 = art('actors/sprout-cheer.png').resize((250, 250), Image.LANCZOS)
    sq.alpha_composite(spr2, (90, 980))
    sq = sq.convert('RGB')
    sq.save(os.path.join(OUT, 'square-1440x1440.jpg'), quality=92)
    # B站 Toy 封面 1200x900（用横版构图缩裁）
    toy = im.resize((1200, 675), Image.LANCZOS)
    toy_cover = Image.new('RGB', (1200, 900), (43, 61, 51))
    toy_cover.paste(toy, (0, 112))
    toy_cover.save(os.path.join(OUT, 'toy-cover-1200x900.jpg'), quality=92)
    print('banner/square/cover ok')

def copy_screenshots():
    shots = [
        ('game-390x844.png', 'shot-01-game.png'),
        ('hud-123456-390x844.png', 'shot-02-hud.png'),
        ('tree-390x844.png', 'shot-03-tree.png'),
        ('singlefile-win-390x844.png', 'shot-04-win.png'),
        ('singlefile-390x844.png', 'shot-05-board.png'),
        ('hold-hint-320.png', 'shot-06-hold.png'),
    ]
    out = os.path.join(OUT, 'screenshots')
    os.makedirs(out, exist_ok=True)
    for src, dst in shots:
        shutil.copyfile(os.path.join(ROOT, 'docs', 'screenshots', src), os.path.join(out, dst))
    print('screenshots ok')

def main():
    make_icon()
    make_vertical_cover()
    make_banner()
    copy_screenshots()

if __name__ == '__main__':
    main()
