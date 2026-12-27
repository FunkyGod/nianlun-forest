# 年轮之森

> 2048 × 俄罗斯方块 · 竖屏单手 · 单局 3–8 分钟 · 零依赖离线 H5

《年轮之森》把 2048 的「同数合并」与俄罗斯方块的「下落堆叠」放进同一张 6 列 × 9 可见行（+2 隐藏出生行）的年轮台：带数字的四格骨牌落下，同数相拥自动翻倍；满行不是消失，而是**开花**——最大的数字结成**种子**留在盘面，其余化作分数；种子还能继续和同数合并。把一枚年轮长到 **2048** 唤醒眠树，堆到云线则「树眠」。

完整玩法与数值依据见 [`DESIGN_v3.md`](./DESIGN_v3.md)；实现口径与 Lead 决议见 [`docs/IMPLEMENTATION_SPEC.md`](./docs/IMPLEMENTATION_SPEC.md)；素材接入说明见 [`docs/ART_GUIDE.md`](./docs/ART_GUIDE.md)。

## 交付物

| 文件 | 说明 |
| --- | --- |
| `nianlun-forest.html` | **单文件离线成品**：JS/CSS/美术素材全部内联，双击或任意静态托管即可游玩（无需网络、无需构建） |
| `nianlun-forest-h5.zip` | H5 上传包：根目录 `index.html`（即单文件成品）+ `README.md` + `docs/ACCEPTANCE.md` |
| `dist/index.html`、`dist/nianlun-forest.html` | 同一单文件成品的 dist 副本；`dist/assets/art/` 另附原始美术素材，便于拆分部署 |
| `src/` | 源码（原生 HTML/CSS/ES Modules，零运行时依赖） |
| `tests/` | Node 自动化测试（`node --test`）与真实浏览器端到端验收（Playwright） |
| `docs/ACCEPTANCE.md` | 12 条验收用例 + 20 条补充单测的逐条对照与实测记录 |
| `docs/screenshots/` | 320×568、375×667、390×844 实机截图（由 E2E 生成） |

## 画面预览

| 开始页 | 对局中 | 满行花开 / 千年轮 |
| --- | --- | --- |
| ![开始页](docs/screenshots/start-320.png) | ![对局](docs/screenshots/game-390x844.png) | ![千年轮](docs/screenshots/win-375.png) |

| 花树展示（2048） | 树眠 / 结算 | 按钮模式 |
| --- | --- | --- |
| ![花树](docs/screenshots/tree-390x844.png) | ![结算](docs/screenshots/over-375.png) | ![按钮](docs/screenshots/buttons-375.png) |

## 发布与多平台适配

各平台适配产物由 `tools/build-adapters.mjs` 与 `tools/make-materials.py` 生成到 `publish/`，不影响根目录单文件成品与 `dist/`：

- **Cloudflare Pages / 自定义域**：https://nianlun.funkygod.vip （`node tools/build-pages.mjs` → `dist/pages/index.html`）
- **GitHub 开源**：https://github.com/FunkyGod/nianlun-forest （MIT）
- 完整平台状态、适配改动、验收记录与待办见 [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)

## 立即游玩

- 直接双击打开 `nianlun-forest.html`（或 `dist/index.html`）。
- 或本地起服务：`node scripts/serve.mjs`，浏览器访问 `http://127.0.0.1:8787/src/index.html`（开发版）或 `http://127.0.0.1:8787/nianlun-forest.html`（单文件版）。

## 操作

| 手势 / 按键 | 行为 |
| --- | --- |
| 左右拖动（棋盘任意处，阈值 `max(14px, 0.5 格)`，可连续） | 水平移动（每半格 1 列） |
| 轻点棋盘（总位移 <0.42 格且按住 <360ms） | 等待约 0.33 秒确认不是双击后，顺时针旋转（带墙踢） |
| 双击棋盘（两次轻点间隔 ≤320ms 且位置接近） | **硬降，不会先旋转**（立即落底锁定，每格 +2 分）；若第二击转为拖动/软降/上滑，则先补执行第一击的旋转 |
| `↑` / `X` / `Z` | 立即顺时针 / 顺时针 / 逆时针旋转 |
| 按住下拖（下滑 >0.55 格）/ `↓` | 软降（`T/12` 秒/行，最低 0.02s，每格 +1 分） |
| 快速下滑（松手时位移 ≥1.5 格且速度 ≥0.6px/ms，与双击独立）/ 空格 | 硬降（立即落底锁定，每格 +2 分） |
| 向上滑动（上滑 >0.9 格）/ `C` | 暂存 / 换出（每块一次；换出块出生位被占则取消且不判负） |
| 右上角暂停 / `P` / `Esc` | 暂停（可继续、重开、设置、操作说明） |
| 设置 → 按钮模式 | 底部 6 个木牌按钮（每个 ≥48px，320×568 不溢出）：左 / 右 / 旋转 / 软降 / 硬降 / 暂存，可切换左手布局；教学「跳过教学」按钮 ≥44px |

- 幽灵落点常显；**合并/开花预览**默认开启：落点显示落地数值，合并目标显示结果值，满行显示花瓣弧线，云线栏显示「合并 ×n · 开花 ×m · +得分」；预览中最终会被清空的旧格会覆盖暗色擦除标记，不会与结果牌同时残留。
- 首次进入自动进入三步脚本教学（合年 → 开花 → 种子）：步骤 1 需「轻点旋转 + 拖到第 3 列」、步骤 2 需「拖到最右列」、步骤 3 需「左拖到种子旁」；只关普通重力，**软降与 0.5s 锁定延迟仍生效**；落子后校验预期盘面/开花/合并结果，不符会提示重试并重置该步；可随时跳过。
- **首局定义**：完成/跳过教学后 `gamesPlayed === 0` 时开始的第一局普通游戏。只有这一局前 20 块普通重力 ×0.85（软降仍 `T/12`）；开新局即计入已开始局数，因此树眠后重开、暂停重开、胜利后重开都不会再 ×0.85。
- **首局 HUD 目标**：分数牌下方小字「目标：合出 128」，随里程碑更新为 256 → 512 → 1024 → 2048 →「目标达成！」。
- **Hold 是胜负关键**：任意一局首次落子时，只要尚未提示过 Hold 就弹出一次 Hold 提示并高亮叶袋（首局未落子即重开也不会丢失）。把暂时不合适的形状先存进叶袋（上滑 / `C`），换出时按当前等级重新赋值，往往就是活下去、把大年轮合上去的关键；操作说明与结算建议中也会提示。
- 结算统计中「最高回响」仅在 `maxEcho ≥ 2` 时显示 `×k`，否则显示「—」。
- 合成 2048 后先全屏展示花树约 2.4s（点击/按键可跳过），再进入千年轮结算卡；可继续无尽。

## 规则速览（v3 最终版）

- **棋盘**：6 列 × 11 行（`y=0..8` 可见，`y=9..10` 隐藏出生行）。
- **骨牌**：I/O/T/S/Z/J/L，7-bag 随机；Next×3、Hold×1；出生顶部对齐 `y=10`、水平居中；数值按世界坐标 `(x+y)%2` 交替填 `b / 2b`，随旋转携带；每块内部永不自合并。
- **等级**：每锁定 12 块升 1 级；`b`：L1–2=2，L3–4=4，L5–6=8，L7+=16；下落间隔 `T(L)=max(0.15, 1.0×0.94^(L−1))` 秒/行；软降 `max(0.02, T/12)`；锁定延迟 0.5s，移动/旋转最多重置 10 次。
- **合并波**：`active` 初始为本块 4 格；按 `y` 自下而上、`x` 自左向右扫描；对 `active` 格按「下 → 左 → 右 → 上」找同数邻居；结果落在更靠下、其次更靠左的一格；被清空格所在列上方整体下移一格（空洞上移，移动格加入 active）；每次合并 `k+1`，得分 `新值×min(k,4)`；每次合并后从头重扫。
- **开花**：所有满行同时结算；每行保留最大值（并列取最左）为种子，其余移除；得分 `50×等级×行数倍率 + 2×removedSum`，倍率 `1/2/4/8`（1/2/3/4+ 行）；各列按「下方移除数」下移；种子与移动格继续参与合并；同一锁定内旧种子受保护；极端全受保护满行只保留最左最大值、其余强制移除（保证终止）。
- **结束与胜利**：任意合并产生 ≥2048 触发「千年轮」并冻结：先全屏展示花树约 2.4s（可点击/按键跳过），再弹出结算卡，可继续无尽；生成下一块时出生位被占即「树眠」。结算页统计「最高回响」在 `maxEcho < 2` 时显示「—」。结算后盘面不变式：无相邻同数、无残留满行。
- **墙踢**：通用 11 个偏移 `(0,0),(-1,0),(1,0),(-2,0),(2,0),(0,1),(-1,1),(1,1),(0,-1),(-1,-1),(1,-1)`；I 块追加 `(0,2),(0,3),(0,-2),(0,-3),(3,0),(-3,0)`；O 块旋转为 no-op（返回 false）。
- **记录**：`localStorage` 键 `nianlun-forest-v3` 保存最高分、最高年轮、最长连锁、最佳块数、教学完成、对局数与设置。

## 工程结构

```text
src/
  index.html          开发入口（单文件构建时内联 CSS/JS/素材）
  styles.css          竖屏布局、HUD、弹层、安全区、按钮/设置样式
  main.js             状态机、渲染循环、输入动作、教学、弹层、存档、美术界面装饰
  core/
    config.js         常量、数值公式、墙踢集合、布局/粒子常量
    rng.js            mulberry32 可复现随机数
    pieces.js         7 种骨牌（枢轴局部坐标）、旋转、出生布局与 b/2b 赋值
    rules.js          resolveLock（合并波 ↔ 开花）、checkInvariants（纯函数）
    engine.js         Game：7-bag/Next/Hold、重力/软降/硬降、锁定延迟、墙踢、预览、胜利冻结
    tutorial.js       三步脚本教学（合年/开花/种子，含预期结果校验与错误重试）
    storage.js        localStorage 读写与容错
  render/
    palette.js        数值色板、字号规范、阶段图标映射、季节、WCAG 对比度
    assets.js         美术素材清单与加载（开发相对路径 / 单文件 data URI）
    particles.js      粒子池（上限 40，可降 20）
    board.js          棋盘 Canvas：底板/外框/木牌/幽灵与预览/合并·开花演出/飘字
    background.js     全屏背景：美术三层（天空/森林/眠树五态/草地）或程序化兜底、风、光尘、花瓣
    mini.js           叶袋(Hold)、种子袋(Next×3)、芽灵（美术三态 + 程序化兜底）
  audio/
    index.js          ForestAudio：程序化木琴/风铃/水滴/木响/风声/树眠/千年轮 + 限幅与声部窃取
    audio.js          兼容薄封装 AudioEngine（主程序使用）
public/assets/art/    美术素材（55 个运行图片 + manifest.json + palette.json）
tests/                Node 单元/属性/性能测试 + Playwright E2E
scripts/              build.mjs（迷你打包+内联+zip）、serve.mjs（本地静态服务）
```

## 构建

```bash
node scripts/build.mjs
```

- 迷你打包器按依赖收集 `src/` 下 ES Modules，重写 `import/export` 为内部 `__require` 注册表；无任何第三方打包依赖。
- 内联 `src/styles.css`、全部 JS 与 `public/assets/art/**` 图片（base64 data URI → `window.__ASSETS__`），生成 `nianlun-forest.html`。
- 输出 `dist/index.html`、`dist/nianlun-forest.html`、`dist/assets/art/` 与 `nianlun-forest-h5.zip`（内置 deflate ZIP 写入器，无外部 zip 工具依赖）。

## 测试

### 1) Node 自动化测试（零依赖）

```bash
npm test
# 等价：node --test tests/*.test.js
```

覆盖：DESIGN 5.12 的 12 条验收用例（A1–A12 中逻辑/性能/可读性部分）+ IMPLEMENTATION_SPEC 9.2 的 U01–U20 补充单测（含 10,000 次锁定不变式模糊测试、3,432 个候选落点预览一致性、微基准）+ 教学错误操作/软降/锁定延迟/预览擦除等补充用例。

当前结果：**50 项全部通过**（详见 `docs/ACCEPTANCE.md`）。

### 2) 真实浏览器端到端验收（Playwright + 系统 Chrome）

```bash
# 需要本机可解析 playwright；可显式指定模块目录
PLAYWRIGHT_PATH="C:/Users/<you>/AppData/Local/npm-cache/_npx/<hash>/node_modules/playwright" \
  node tests/e2e.mjs
```

E2E 会自动启动 `scripts/serve.mjs`，在 320×568、375×667、390×844 三个移动视口与 `file://` 单文件离线版上验证：启动/三步教学（错误操作重试、过渡隐藏 ghost、软降+锁定延迟、旋转/拖列）、布局不滚动、HUD 不重叠与大分数压力（123,456/风级 12）、首局目标提示、Hold 提示、云线锚定、暗角顺序四角采样、眠树可见性与居中、Next 可读性、预览擦除、字号/对比度、键盘/按钮/触控手势（单点延迟旋转、双击不先旋转）、Hold 边界、预览开关、2048 花树展示与冻结/继续、树眠重开与首局减速边界、最高回响显示、localStorage 持久化、音频解锁/静音/隐藏挂起、帧率、预览耗时、粒子上限、零外部请求；截图输出到 `docs/screenshots/`，结果写入 `docs/e2e-last-run.json`。

> Playwright 仅用于本地验收，不是游戏运行时依赖；游戏本身零外部依赖、离线可玩。

## 性能与可读性

- 逻辑：`resolveLock` 10,000 次平均约 **0.005 ms**（P99 < 0.02 ms）；`preview()` 2,000 次平均约 **0.01 ms**（含复制 + 落点 + 结算），远低于「单次落子 + 预览 < 1ms」目标。
- 渲染：单 Canvas 棋盘（DPR ≤ 2）+ 全屏背景 Canvas + DOM HUD；`requestAnimationFrame` 驱动，`dt` 上限 0.1s；无头 Chrome 1200ms 实测约 60fps。暗角只作用于底板（在所有木牌之下），云线绝对定位锚定框顶，HUD 分数按可用宽自适应缩字，Next 162×42 三槽居中，眠树 0.94W 水平居中。
- 粒子池硬上限 40（低端机可 `setCap(20)`）；高速度下动画自动压缩到 0.55×，`prefers-reduced-motion` / 设置「减少动效」缩到 0.2×。
- 页面隐藏自动暂停、`dt` 截断、音频挂起；恢复可见保持暂停等待玩家继续。
- 色板逐级 WCAG 对比度 ≥ 4.5:1（256 档采用 `#B5523A/#FFF7E2` = 4.64:1）；数字粗体圆润无衬线、4 位最小 14px、按 `measureText` 自动限宽；阶段图标 + 数字双编码，色盲友好。

## 已知边界与说明

- 6 列窄盘下 I 块在部分墙角的旋转方向可能失败（墙踢集合按 Lead 决议固定，全部偏移失败则旋转失败，不重置锁定延迟）；这是设计允许行为。
- 极端「整行全部为受保护种子」时按 Lead 决议强制移除除最左最大值外的 5 格，以保证每次开花至少移除 1 格、循环终止。
- 美术素材由 `art-modeler` 提供（`public/assets/art/`，见 `docs/ART_GUIDE.md`）；音频由 `src/audio/index.js` 程序化合成，无采样文件。
- 若需要重新生成美术素材，参见 `docs/ART_GUIDE.md` 与 `tools/art/build.cjs`（离线导出工具，不是游戏运行依赖）。
