# 年轮之森 · 素材接入

依据 DESIGN_v3.md 第 4 轮。阳光从左上进入山谷。远山和空气用淡青与奶白，近景用蓝绿的叶背和金黄草尖。木牌边缘保留暖色切面，主体用纯色。芽灵的识别点是叶耳、卷叶尾和脸颊两粒种斑。

## 路径和尺寸

运行根目录 `public/assets/art/`，相对网址 `assets/art/`。文件小写、短横线连接。以下宽高为像素。预览和说明不进入运行目录。

| 文件 | 尺寸 | 用法 |
| --- | --- | --- |
| bg/sky.webp、forest.webp、grass.webp | 864×1536 | 远景、中景、近景，依次叠加。天空不透明，其余含透明通道 |
| bg/tree-{0,32,128,512,2048}.webp | 864×768 | 眠树五态，用最高值向下取档，画在森林与近景之间，替换整棵树 |
| board/base.png | 768×1152 | 6×9，可见格从 (0,0) 开始，每格 128，不含框 |
| board/frame.png | 832×1216 | 外框，每边比底板多 32，即 1/4 格，内孔透明 |
| board/cell-{a,b}.png | 128×128 | 独立格底，可按列行和奇偶重建底板 |
| tiles/{2,4,8,16,32,64,128,256,512,1024,2048,4096}.png | 160×160 | 含左上角阶段记号，数字由代码居中绘制，4096 以上复用末档 |
| actors/sprout-{idle,cheer,sleep}.png、actors/bird.png | 256×256 | 芽灵待机、举叶、瞌睡，风铃鸟 |
| fx/seed.png、fx/bud.png、fx/leaf.png、fx/petal.png、fx/dust.png | 128×128 | 种子、独立芽点、叶、花瓣、光尘。芽点放右上角，大小 0.25 格 |
| hud/score.png | 768×144 | 奶油木牌，留出上下挂绳、下沿、左右铆钉 |
| hud/hold.png、hud/next.png | 256×192、576×192 | 叶袋与三连种子袋，内容区由代码绘制 |
| hud/wind.png、hud/bell.png、hud/pause.png | 160×160 | 风车、风铃、暂停 |
| hud/key-{left,right,rotate,soft,hard,hold}.png | 160×160 | 左、右、旋转、软降、硬降、暂存，按下可向下偏移 2 px |
| hud/cloud.png、hud/danger.png | 768×56 | 常态云线和增厚警告带，对齐棋盘顶边 |
| icons/{128,256,512,1024,2048}.png | 128×128 | 五枚里程碑独立徽记 |
| icons/{mute,volume,settings}.png | 128×128 | 深墨图标，用于奶油色底 |
| palette.json、manifest.json | JSON | 分档底色、字色、描边与对比度，各图完整路径、尺寸和字节数 |

## 合成

远景覆盖屏幕。森林和草保留上下两端，横向视差时预留约 3% 裁切。眠树可单独缩放移位，保证 HUD 间能看见枝头。所有背景都画在棋盘后面，季节滤色也限于背景。棋盘和数字静止。触控热区至少 44 CSS px，独立于图标大小。

### 布局换算

- 主视觉 `docs/art-style.png` 用 864×1536 画布，眠树矩形为 (0,250,864,768)。正文布局可把树移到顶部。树和森林联动，换树时锚点不变。只保留当前阶段，预取下一阶段，避免全部大图常驻。
- `docs/art-board-320.png` 的 320×568 示例把眠树画在背景坐标 (−16,64,710,630)。棋盘原点 (19,108)，单格 47，外框向四周再延伸 11.75。图上的数字、手势提示及预览队列均为动态内容示例。测试数据特意并排展示多个高阶值。
- `docs/art-board.png` 是 2 倍合成预览，`docs/art-sheet.png` 对照五态、角色、牌色和 UI。合成图只用于核对层次与清晰度，游戏界面以实际运行结果为准。
- Hold 内容居中于源图 (128,98)，Next 三个中心依次是 (105.5,98)、(287.5,98)、(469.5,98)。袋子里放四格预览，牌面、按钮和分数文字均不烘进贴图。
- 云线在顶行上沿，堆至第 7 行起发亮，第 8 行换成带下箭头的 `danger.png`。不遮住顶行数字。晕影在格底后或牌面前完成，避免在绘完数字后统一叠暗。

### 代码接口

下例的 `art` 以 manifest 的相对路径为键，值是已解码的图片。静态导出时保留 `assets/art/` 目录，资源网址相对页面解析，便于部署到子目录。边框应在棋盘容器上画，尺寸与盘面同大的 Canvas 会截掉外侧装饰。

```js
const tree = [2048, 512, 128, 32, 0].find(v => highTile >= v)
ctx.drawImage(art[`bg/tree-${tree}.webp`], treeX, treeY, treeWidth, treeWidth * 8 / 9)
ctx.drawImage(art['board/frame.png'], x-cell/4, y-cell/4, cell*6.5, cell*9.5)
ctx.drawImage(art['board/base.png'], x, y, cell*6, cell*9)
```

```js
function drawTileFace(ctx, x, y, cell, value, isSeed) {
  const tier = Math.min(value, 4096)
  const { text, stroke } = palette[tier]
  const s = String(value)
  const factor = s.length <= 2 ? .46 : s.length === 3 ? .38 : s.length === 4 ? .30 : .24
  const size = Math.max(s.length === 4 ? 14 : 8, cell * factor)
  ctx.save()
  ctx.drawImage(art[`tiles/${tier}.png`], x, y, cell, cell)
  if (isSeed) ctx.drawImage(art['fx/bud.png'], x+.70*cell, y+.015*cell, .25*cell, .25*cell)
  ctx.font = `800 ${size}px "Nunito", "Microsoft YaHei", system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const args = [s, x + cell/2, y + cell*.51, cell*.82]
  if (stroke) {
    ctx.lineWidth = 2
    ctx.lineJoin = 'round'
    ctx.strokeStyle = stroke
    ctx.strokeText(...args)
  }
  ctx.fillStyle = text
  ctx.fillText(...args)
  ctx.restore()
}
```

### 验收与再导出

- 12 档木牌与 `src/render/palette.js` 的底色、字色和描边一致。256 档原底色 `#C86A44` 对奶白字 `#FFF7E2` 仅 3.51∶1，改用 `#B5523A` 后为 4.64∶1。所有档位的比值见 `palette.json`。这组数值基于原色，叠全屏暗角会改变实际对比度。
- 47 px 格宽下按项目字体栈、800 字重、14.1 px 字号测得 2048 宽约 34.8 px。不同平台字体度量可能变化，实际绘制保留 0.82 格宽上限。木牌中心矩形 [17,143) × [48,109) 每个像素均为不透明纯底色。
- 原创水彩山谷由 Art 生成并导出为 `bg/sky.webp`，其他层和界面由 `tools/art/build.cjs` 绘制。源码用固定种子生成枝叶与苔点。保留远景文件，重跑时不会请求绘图服务。使用 Node 22，在可解析 `@napi-rs/canvas@1.2.1` 的环境从仓库根执行 `node tools/art/build.cjs`。绘图依赖只供离线导出，游戏无需安装。说明图使用 Windows 自带中文字体。
- 脚本会重建其余图片、色板、清单和四张预览，逐张重新解码，检验尺寸、透明内孔、图标与角色裁切、牌面像素及字色对比度。游戏只需读取运行目录，说明图不参与打包。

