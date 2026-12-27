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
    im.resize((600, 800), Image.LANCZOS).save(os.path.join(OUT, 'cover-600x800.webp'), 'WEBP', quality=88, method=6)
    print('cover ok')

def _gradient_text(canvas, xy, text, font, stops, stroke, stroke_w=10, anchor='mm', glow=None, shadow=(20, 30, 20, 150)):
    """带渐变填充、深色描边、阴影与辉光的标题字"""
    x, y = xy
    # 阴影
    sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.text((x, y + stroke_w + 8), text, font=font, fill=shadow, stroke_width=stroke_w, stroke_fill=shadow, anchor=anchor)
    sh = sh.filter(ImageFilter.GaussianBlur(7))
    canvas.alpha_composite(sh)
    if glow:
        gl = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(gl)
        gd.text((x, y), text, font=font, fill=glow, stroke_width=stroke_w + 8, stroke_fill=glow, anchor=anchor)
        gl = gl.filter(ImageFilter.GaussianBlur(stroke_w * 2.2))
        canvas.alpha_composite(gl)
    # 描边层
    lay = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.text((x, y), text, font=font, fill=(0, 0, 0, 0), stroke_width=stroke_w, stroke_fill=stroke, anchor=anchor)
    canvas.alpha_composite(lay)
    # 渐变填充（用文字蒙版）
    mask = Image.new('L', canvas.size, 0)
    md = ImageDraw.Draw(mask)
    md.text((x, y), text, font=font, fill=255, anchor=anchor)
    bbox = mask.getbbox()
    if not bbox:
        return
    grad = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    x0, y0, x1, y1 = bbox
    for yy in range(y0, y1 + 1):
        t = (yy - y0) / max(1, y1 - y0)
        xseg = t * (len(stops) - 1)
        seg = min(len(stops) - 2, int(xseg))
        lt = min(1.0, max(0.0, xseg - seg))
        c = tuple(int(stops[seg][i] + (stops[seg + 1][i] - stops[seg][i]) * lt) for i in range(3)) + (255,)
        gd.line((x0, yy, x1, yy), fill=c)
    canvas.alpha_composite(Image.composite(grad, Image.new('RGBA', canvas.size, (0, 0, 0, 0)), mask))

def _plaque_text(canvas, xy, text, font, plaque_w, plaque_h, title_fill=(59, 46, 30, 255)):
    """奶油木牌标题（柔和投影 + 木质边框 + 松解码装饰），只放游戏标题"""
    cx, cy = xy
    x0, y0 = int(cx - plaque_w / 2), int(cy - plaque_h / 2)
    # 投影
    sh = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((x0 + 4, y0 + 12, x0 + plaque_w + 4, y0 + plaque_h + 12), radius=int(plaque_h * 0.28), fill=(14, 28, 20, 150))
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    canvas.alpha_composite(sh)
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((x0, y0, x0 + plaque_w, y0 + plaque_h), radius=int(plaque_h * 0.28),
                        fill=(246, 236, 211, 255), outline=(92, 69, 43, 255), width=8)
    d.rounded_rectangle((x0 + 12, y0 + 12, x0 + plaque_w - 12, y0 + plaque_h - 12), radius=int(plaque_h * 0.23),
                        outline=(201, 170, 112, 255), width=3)
    # 松针/叶片小装饰
    for sx in (x0 + 44, x0 + plaque_w - 44):
        d.ellipse((sx - 8, y0 + plaque_h - 22, sx + 8, y0 + plaque_h - 6), fill=(73, 112, 71, 255))
        d.arc((sx - 12, y0 + plaque_h - 28, sx + 12, y0 + plaque_h - 4), 200, 340, fill=(47, 74, 56, 255), width=3)
    _gradient_text(canvas, (cx, cy - 4), text, font, [(255, 250, 232), (255, 233, 168), (232, 176, 78)],
                   (47, 74, 56, 255), stroke_w=7, glow=(255, 230, 160, 60))

def _draw_active_piece(canvas, cx, cy, type_cells, tile_size, angle=0):
    """在棋盘上方绘制当前下落骨牌（带光晕与虚线幽灵落点）"""
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    for (gx, gy, val) in type_cells:
        t = art(f'tiles/{val}.png').resize((int(tile_size * 0.94), int(tile_size * 0.94)), Image.LANCZOS)
        td = ImageDraw.Draw(t)
        txt = str(val)
        fsize = int(tile_size * (0.40 if len(txt) <= 2 else 0.32 if len(txt) == 3 else 0.27))
        tf = ImageFont.truetype(FONT_BOLD, fsize)
        ink = (255, 247, 226) if val >= 256 else (38, 48, 31)
        td.text((t.width / 2 + 1.5, t.height / 2 + 2), txt, font=tf, fill=(0, 0, 0, 60), anchor='mm')
        td.text((t.width / 2, t.height / 2), txt, font=tf, fill=ink, anchor='mm')
        layer.alpha_composite(t, (int(cx + gx * tile_size), int(cy + gy * tile_size)))
    if angle:
        layer = layer.rotate(angle, resample=Image.BICUBIC, center=(cx, cy))
    canvas.alpha_composite(layer)

def _sparkles(canvas, cx, cy, radius, n=14, color=(255, 238, 170)):
    import math, random
    rnd = random.Random(2048)
    layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(n):
        a = (i / n) * math.pi * 2 + rnd.random() * 0.5
        r = radius * (0.45 + rnd.random() * 0.65)
        x = cx + math.cos(a) * r
        y = cy + math.sin(a) * r * 0.9
        s = 4 + rnd.random() * 7
        d.ellipse((x - s, y - s, x + s, y + s), fill=color + (int(120 + rnd.random() * 100),))
    layer = layer.filter(ImageFilter.GaussianBlur(1.5))
    canvas.alpha_composite(layer)
    for i in range(n):
        a = (i / n) * math.pi * 2 + rnd.random()
        r = radius * (0.3 + rnd.random() * 0.5)
        x = cx + math.cos(a) * r
        y = cy + math.sin(a) * r * 0.85
        s = 3 + rnd.random() * 5
        d.ellipse((x - s, y - s, x + s, y + s), fill=(255, 246, 214, 220))

def _petal_burst(canvas, cx, cy, spread, n=14, seed=7):
    import random, math
    rnd = random.Random(seed)
    petals = [art('fx/petal.png'), art('fx/leaf.png')]
    for i in range(n):
        p = petals[i % 2].copy()
        s = rnd.randint(int(spread * 0.10), int(spread * 0.20))
        p = p.resize((s, s), Image.LANCZOS)
        p = p.rotate(rnd.randint(0, 360), expand=True)
        a = rnd.random() * math.pi * 2
        rr = spread * (0.25 + rnd.random() * 0.85)
        px = int(cx + math.cos(a) * rr)
        py = int(cy + math.sin(a) * rr * 0.72)
        canvas.alpha_composite(p, (px, py))

def make_banner():
    # ---------- 16:9 横版宣传图：全幅统一插画 + 木牌标题 + 清晰核心玩法（下落骨牌/合并/2048 开花） ----------
    W, H = 1920, 1080
    im = make_backdrop(W, H)
    tree = art('bg/tree-2048.webp')
    tw = 1020
    th = int(tree.height * tw / tree.width)
    im.alpha_composite(tree.resize((tw, th), Image.LANCZOS), (W - tw + 80, 70))
    # 左侧柔光
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-300, -160, 1040, 840), fill=(255, 238, 190, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(100))
    im.alpha_composite(glow)
    # 标题木牌（只含完整标题）
    f_title = ImageFont.truetype(FONT_SERIF, 168)
    _plaque_text(im, (560, 250), '年轮之森', f_title, 840, 270)
    # 左侧玩法示意：2+2 合成 4 的骨牌下落 + 芽灵
    ts = 96
    _draw_active_piece(im, 188, 470, [(0, 0, 2), (1, 0, 2), (2, 0, 4), (3, 0, 4)], ts * 0.86, angle=-6)
    # 向下引导的柔光箭头
    d = ImageDraw.Draw(im)
    for k in range(3):
        yy = 590 + k * 26
        d.line((265, yy, 265, yy + 14), fill=(255, 233, 168, 190), width=7)
        d.line((249, yy + 8, 265, yy + 24, 281, yy + 8) if False else (249, yy + 20, 265, yy + 36), fill=(255, 233, 168, 190), width=7)
        d.line((281, yy + 20, 265, yy + 36), fill=(255, 233, 168, 190), width=7)
        break
    # 右侧棋盘：密集堆叠 + 顶部下落块 + 2048 高亮与花瓣爆裂
    tiles = [
        (0, 8, 4), (1, 8, 8), (2, 8, 16), (3, 8, 32), (4, 8, 64), (5, 8, 128),
        (0, 7, 32), (1, 7, 64), (2, 7, 128), (3, 7, 256), (4, 7, 512), (5, 7, 1024),
        (0, 6, 128), (1, 6, 256), (2, 6, 512), (3, 6, 1024), (4, 6, 2048),
        (1, 5, 64), (2, 5, 128), (3, 5, 256), (4, 5, 512),
        (2, 4, 16), (3, 4, 32),
    ]
    board = draw_board(im, 1410, 620, 650, 900, tiles)
    # 下落块（棋盘顶部）
    _draw_active_piece(im, 1300, 216, [(0, 0, 4), (0, 1, 8), (1, 1, 4), (2, 1, 8)], 73, angle=0)
    # 2048 高亮 + 花瓣与星芒
    gx, gy = 1410 - 650 // 2, 620 - 900 // 2
    bx, by = int(gx + 650 * 0.065), int(gy + 900 * 0.115)
    gw, gh = int(650 * 0.87), int(900 * 0.775)
    cw, ch = gw / 6, gh / 9
    tcx = bx + 4.5 * cw
    tcy = by + 6.5 * ch
    glow2 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow2).ellipse((tcx - 110, tcy - 110, tcx + 110, tcy + 110), fill=(255, 230, 150, 150))
    glow2 = glow2.filter(ImageFilter.GaussianBlur(26))
    im.alpha_composite(glow2)
    _sparkles(im, tcx, tcy, 125, 16)
    _petal_burst(im, tcx, tcy, 190, 16, 5)
    # 芽灵在左下，不被标题/棋盘遮挡
    sprout = art('actors/sprout-cheer.png').resize((270, 270), Image.LANCZOS)
    im.alpha_composite(sprout, (150, 742))
    im = im.convert('RGB')
    im.save(os.path.join(OUT, 'banner-1920x1080.jpg'), quality=92)
    # B站 Toy 封面沿用横版缩裁
    toy = im.resize((1200, 675), Image.LANCZOS)
    toy_cover = Image.new('RGB', (1200, 900), (43, 61, 51))
    toy_cover.paste(toy, (0, 112))
    toy_cover.save(os.path.join(OUT, 'toy-1200x900.jpg'), quality=92)

    # ---------- 1:1 方图 ----------
    S = 1440
    sq = make_backdrop(S, S)
    tree2 = art('bg/tree-2048.webp')
    tw = 980
    th = int(tree2.height * tw / tree2.width)
    sq.alpha_composite(tree2.resize((tw, th), Image.LANCZOS), (S // 2 - tw // 2 + 260, 80))
    f_t2 = ImageFont.truetype(FONT_SERIF, 132)
    _plaque_text(sq, (S // 2, 176), '年轮之森', f_t2, 860, 208)
    tiles2 = [
        (0, 8, 4), (1, 8, 8), (2, 8, 16), (3, 8, 32), (4, 8, 64), (5, 8, 128),
        (0, 7, 32), (1, 7, 64), (2, 7, 128), (3, 7, 256), (4, 7, 512), (5, 7, 1024),
        (0, 6, 128), (1, 6, 256), (2, 6, 512), (3, 6, 1024), (4, 6, 2048),
        (1, 5, 64), (2, 5, 128), (3, 5, 256), (4, 5, 512),
        (2, 4, 16), (3, 4, 32),
    ]
    draw_board(sq, S // 2, 840, 620, 860, tiles2)
    _draw_active_piece(sq, S // 2 - 260, 300, [(0, 0, 4), (0, 1, 8), (1, 1, 4), (2, 1, 8)], 76, angle=-5)
    # 2048 高亮
    gx2, gy2 = S // 2 - 620 // 2, 840 - 860 // 2
    bx2, by2 = gx2 + int(620 * 0.065), gy2 + int(860 * 0.115)
    gw2, gh2 = int(620 * 0.87), int(860 * 0.775)
    tcx2 = bx2 + 4.5 * gw2 / 6
    tcy2 = by2 + 6.5 * gh2 / 9
    glow3 = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow3).ellipse((tcx2 - 110, tcy2 - 110, tcx2 + 110, tcy2 + 110), fill=(255, 230, 150, 150))
    glow3 = glow3.filter(ImageFilter.GaussianBlur(26))
    sq.alpha_composite(glow3)
    _sparkles(sq, tcx2, tcy2, 120, 16)
    _petal_burst(sq, tcx2, tcy2, 180, 16, 9)
    spr2 = art('actors/sprout-cheer.png').resize((240, 240), Image.LANCZOS)
    sq.alpha_composite(spr2, (62, 840))
    sq = sq.convert('RGB')
    sq.save(os.path.join(OUT, 'square-1440x1440.jpg'), quality=92)
    print('banner/square/cover ok')

def copy_screenshots():
    shots = [
        ('game-390x844.png', 'shot-01-game.png'),
        ('hud-123456-390x844.png', 'shot-02-hud.png'),
        ('tree-390x844.png', 'shot-03-tree.png'),
        ('singlefile-win-390x844.png', 'shot-04-win.png'),
        ('singlefile-390x844.png', 'shot-05-board.png'),
        ('hud-12345-390x844.png', 'shot-06-hold.png'),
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
