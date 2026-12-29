# 《年轮之森》发布记录（PUBLISHING）

> 主版本（根目录 `nianlun-forest.html` / `nianlun-forest-h5.zip` / `src/` / `dist/`）保持不变，仍可独立离线运行与复现验收。
> 各平台适配产物由 `tools/` 脚本生成到 `publish/`（不入 Git）；发布账号：GitHub `FunkyGod`、TapTap Play「古妞妞」、TapTap 开发者平台 `588792`「猫咪不吃愚的taptap工作室」、小红书（redapp `thirdAgent`）、抖音小站 CLI、Cloudflare `funkygod.vip`、B站「猫咪不吃愚」。
> 按用户明确要求，**不包含微信小游戏**。
> 记录时间：2026-12-27（北京时间）。

## 状态总览

| 平台 | 状态 | 链接 / 编号 | 产物 | 备注 |
| --- | --- | --- | --- | --- |
| TapTap Play（社区版） | ✅ 已上线 | https://play.taptap.com/p/ejysfn-nianlun-forest （game id `u-y4ntmdsuwm`，code `ejysfn`，快照 `450f66819a9802056210`） | `publish/taptap-play/`（65 文件，1,310,454 B） | `check_game` passed（0 block；2 warn：`config.no_demo`、`code.local_storage` 静态扫描，运行时由 `tap-host-bridge.js` 的 feedStore shim 兜底）；首屏预下载估算 954,518 B（< 1 MiB 流畅目标）；`publish_game(public:true)` 成功，`status=live`；无头 390×844 / 320×568 全流程通过 |
| TapTap 开发者平台 | ✅ 已上线（`V-20261227`）＋🚧 `V-20261229` 审核中（激励视频） | app_id `1218011`，线上版本 `V-20261227`（version_id / audit_id `1602393`）；新版本 `V-20261229`（version_id / audit_id `1639195`，审核中）；商店页 https://www.taptap.cn/app/1218011 ｜资料页 https://developer.taptap.cn/v3/588792/app/1218011/store/update | 线上 H5 包 `V-20261227`：`publish/taptap-platform/archive/nianlun-forest-h5-V-20261227.zip`（1,124,464 B，sha256 `980b4047…`）；新 H5 包 `publish/taptap-platform/nianlun-forest-h5.zip`（864,957 B，48 条目，sha256 `d114b756…`，根目录 `nianlun-forest/index.html`，H5 版本 `1055605`） | 2026-12-27 已上线（`V-20261227`）。2026-12-29 接入 TapTap H5 激励视频：新草稿 `V-20261229`（基于 `1602393`）、上传并绑定新 H5 包 `1055605`、`miniapp_ad_enabled` 由 `false` 置为 `true` 并回读确认、预检 `passed`、`submit-review --yes` 成功（`audit_id=1639195`，`status=reviewing`「审核中」）。线上 `V-20261227` 仍是旧包（不含广告），新版本上线前广告不生效、无收益 |
| 小红书小工具 | ✅ 已发布 | appId `6b3080e1261c1b00159ebffd`，v1.0.0，status `2`「已发布」，rejectReason 为空；预览 appId `6b307de7261c1b00159ebfc6`，二维码 `publish/xiaohongshu-publish/preview-qr.png` | `publish/nianlun-forest-xhs-1.0.0.zip`（859,911 B，47 文件，根目录 `index.html`）；适配目录 `publish/xiaohongshu/`（1,037,635 B） | `audit_artifact.py` PASS（0 error / 0 warning）；无头 390×844 / 320×568 全流程通过；用户扫码确认预览后已 `submit --confirm` 送审，回执 `status: submitted`，`status` 回查 `status=1` 审核中 |
| 抖音小站 | ✅ 已投稿·审核中 | task_id `7723700398922320666`，app_id `tt0f5f79e29077dbdd21`，版本 `0.0.1`，作品页 https://creator.douyin.com/doubridge/?task_id=7723700398922320666 | 工程 `publish/douyin/`（76 文件，1,124,556 B）；最终 ZIP 5,096,569 B（sha256 `d60d91be164af337…`）；封面 `publish/materials/cover-900x1200.jpg`；首屏 `publish/douyin-verify/actions-final/dpr-1-feed-first-screen.png` | `check` 0 error / 7 warn；完整无头自检（DPR1+DPR2 双 DPR 操作 + Feed↔详情往返 + 独立详情冷启动）全部 passed；首屏样式校验 stage 3 通过；门户确认协议并点击「发布到抖音」，CLI `status` 回读 `publish_status=2`「已投稿」，`published_at=2026-12-27T03:17:13.237Z`；审核结果需在创作者中心「内容管理」查看（不以 published 字段推断审核通过） |
| Cloudflare Pages | ✅ 已部署 | https://nianlun.funkygod.vip （自定义域）＋ https://nianlun-forest.pages.dev （默认域）；项目 `nianlun-forest`，部署 `0904ee22` / `02cf2d76`（文档提交自动重建） | 由 GitHub `FunkyGod/nianlun-forest` main 自动构建（`node tools/build-pages.mjs` → `dist/pages/index.html`） | CNAME `nianlun.funkygod.vip` → `nianlun-forest.pages.dev`（proxied）；部署 build/deploy success；Node fetch 与无头 Chrome 实测 HTTP 200、标题《年轮之森》、55 项素材、开始页正常、无控制台错误 |
| GitHub | ✅ 已开源 | https://github.com/FunkyGod/nianlun-forest （MIT） | 仓库根（`main`，首个提交 `6f49cf8`，发布记录提交 `1d6c65d`） | 已脱敏（无本机用户路径/邮箱/凭据；`.gitignore` 排除 `dist/`、`publish/`、`node_modules/`、日志）；含源码、素材、美术设计文档、测试、截图、发布工具与发布记录 |
| B站 Toy | 🚧 待官方资格审核 | 账号「猫咪不吃愚」此前 OAuth 回调 `TOY_AUTH_DENIED`（不在 Toy CLI 白名单）；本轮 `toy_status` 仍 `logged_in=false`，未重复授权/登录 | 目录 `publish/bilibili-toy/`（49 文件，1,407,453 B，入口 `index.html` 4,334 B ≤1MB）；ZIP `publish/nianlun-forest-toy.zip`（1,222,410 B）；封面 `cover.jpg` 1200×900、图标 `icon.png` 512×512 | `toy_preflight`：`ok:true`、`errors:[]`、`warnings:[]`；无头 390×844 / 320×568 全流程通过；待官方资格通过后执行 `toy_login → toy_preview → toy_submit` |

## 通用构建与验收

```bash
node scripts/build.mjs              # 主版本：nianlun-forest.html / dist / nianlun-forest-h5.zip（未改动）
python tools/compress-art.py        # 生成压缩 WebP 运行素材到 publish/common/art（42 项，771.3 KB）
python tools/make-materials.py      # 图标、600×800 封面、900×1200 封面、1920×1080/1440×1440 宣传图、1200×900 B站封面、6 张 780×1688 截图
python tools/render-audio.mjs       # 离线渲染 10 个程序化音效为 MP3（供抖音适配版播放）
node tools/build-adapters.mjs       # 多文件适配包：taptap-play / xiaohongshu / bilibili-toy / taptap-platform zip / pages
node tools/build-douyin.mjs         # 抖音 Canvas 2D 适配工程（publish/douyin）
node tools/record-gameplay.mjs      # TapTap 开发者平台实机录屏（780×1688，H.264，31.5s；固定种子 4 + 自动按键规划，全程连续真实对局）
PLAYWRIGHT_PATH="<playwright>" node tools/verify-adapter.mjs publish/taptap-play taptap-play
PLAYWRIGHT_PATH="<playwright>" node tools/verify-adapter.mjs publish/xiaohongshu xiaohongshu
PLAYWRIGHT_PATH="<playwright>" node tools/verify-adapter.mjs publish/bilibili-toy bilibili-toy
```

- 主版本测试基线：`npm test` **50 / 50** 通过；`nianlun-forest.html` 2,443,356 B（sha256 `8b6e8238ed85f0f1…`）、`nianlun-forest-h5.zip` 1,726,930 B（sha256 `ecae0b04394ecec4…`）未改动。
- 适配包验收：TapTap Play / 小红书 / B站 Toy 三套多文件适配包均通过无头 Chrome 手机竖屏 **390×844 与 320×568** 全流程（开始→跳过教学/进入对局→触控左滑移动→旋转+硬降→合并得分→满行开花留种子→暂停/继续→合成 2048 花树展示→千年轮结算→继续无尽→树眠结算→再来一局），零控制台错误、零外部网络请求；证据截图在 `publish/verify/`。
- 主版本单文件离线版与 `src/`、`dist/` 未做任何修改；新增内容仅为发布工具（`tools/*`）与发布记录（`docs/PUBLISHING.md`）。

## 平台适配明细

### 1. TapTap Play（社区版）

- 入口 `publish/taptap-play/index.html`（4,381 B），注入 `tap-host-bridge.js`（localStorage→feedStore 兼容层、`--tap-t/b/r/l` 安全区映射、ready/state 心跳）与安全区 CSS；脚本外置（`js/assets-data.js`、`js/game.js` 216 KB、`js/boot.js`），样式外置，42 项素材为压缩 WebP（`publish/common/art`）。
- `game.json`：标题「年轮之森」、slug `nianlun-forest`、orientation portrait、inputs `drag/tap/swipe/mouse/keyboard`、category `puzzle`、`ai:false`、`devModel:"undisclosed"`；14 语言 `locales/*.json`；封面 `cover.webp`（600×800）。
- `check_game`：`ok:true`、0 block、2 warn（`config.no_demo`、`code.local_storage` 静态扫描，桥接层已提供沙箱 shim）；initialTransfer 954,518 B；package 1,310,454 B。
- `publish_game({public:true})` 成功：https://play.taptap.com/p/ejysfn-nianlun-forest （HTTP 200）。

### 2. TapTap 开发者平台

- 新游戏：`app create` → app_id `1218011`（类别 `puzzle`，包体类型 H5，适龄 8+，开发商 FunkyGod）。
- H5 包：`publish/taptap-platform/nianlun-forest-h5.zip`（65 条目，1,124,464 B；根目录 `nianlun-forest/`，入口 `nianlun-forest/index.html`；`upload-h5-package` 预检 violations=[] warnings=[]；`select-package` 绑定 main 槽位（package/version id `1003762`，revision `1602393`）。
- 资料与素材：
  - 简介：介绍 2048×俄罗斯方块玩法、合并/开花/种子、2048 唤醒眠树、竖屏单手与单局时长。
  - 开发者的话：仅介绍玩法与三步教学，无任何引导评论区评价/反馈的表述。
  - 首页推荐素材 `BANNER_4`，推荐语「同数相拥翻倍，满行开花留种子」。
  - 图标 `publish/materials/icon-512.png`（512×512，asset `1801289`）。
  - 横版宣传图 `publish/materials/banner-1920x1080.jpg`（1920×1080，478,762 B，asset `1802483`）与方图 `publish/materials/square-1440x1440.jpg`（1440×1440，543,339 B，asset `1802485`）：全幅统一森林/花树插画 + 木牌标题（仅标题文字，无额外文案）+ 棋盘上真实数字骨牌堆叠、下落骨牌与 2048 开花高亮，无手机外框、无嵌套截图、无模糊填充拼接、标题不遮挡角色。
  - 实机截图 6 张（780×1688；`shot-01-game`、`shot-02-hud`、`shot-03-tree`、`shot-04-win`、`shot-05-board`、`shot-06-alt`，asset `1801293/1801297/1801298/1801300/1801301/1801463`）。
  - 实机录屏 `publish/taptap-platform/materials/gameplay-demo.mp4`（v3，780×1688，31.5s，30fps，H.264，4,443,777 B，sha256 `7dd75871fe51dcf6…`，videoId `6363607`，录制日志 `publish/taptap-platform/video-record-log.json`）：第一帧即进入真实对局（`?seed=4&skipintro=1` 跳过开始页与教学），0.8–30.9s 连续 26 次真实落子（移动/旋转/硬降、落子与合并、回响倍率、6 次满行开花得分 0→3186、最大年轮 64、棋盘顶行始终 ≤4），全程无开始页、无树眠/结算界面、无浏览器/设备 UI、无字幕配音；0–5s 内已展示落子、合并与开花（00:03.5 首次开花）。录制方式：`tools/record-gameplay.mjs` 驱动无头 Chrome（真实 GPU 硬件加速）真实点击/按键操作，`tools/gameplay-bot.mjs` 仅根据实时棋盘状态选择按键（旋转次数/平移格数/硬降），不修改游戏状态，画面 100% 真实游戏画面。
  - 发布设置：Android `region_flag_android="4"`（正式上线）、iOS `region_flag_ios="0"`（正式上线）、`miniapp_ad_enabled=false`。
- 资质：隐私「不处理个人信息」声明（audit `48559`，`prepare-privacy-scan` 报告 `af0c6b5e…`，version_id `1003762`）已提交审核；AI 接入声明 `provide_aigc_service=false`（audit `542890`）已提交审核；适龄分级 8+（audit `542890`）已提交审核；资质判断事实：不联网、无内购、无 IP 授权、发布意图 launch。
- 审核经过：
  1. 首次提审（audit `1602393`，2026-12-27）被驳回：16:9 与 1:1 宣传图未清晰呈现游戏类型/核心玩法、设计感不足；实机录屏约 18s 中仅约 6s 展示核心玩法（00:00 开始页、00:10–00:18 花树/结算），要求核心玩法展示 ≥10s。
  2. 2026-12-27 修复：重做 v3 横版/方图宣传图（木牌标题 + 密集数字棋盘 + 下落骨牌 + 2048 开花高亮 + 芽灵/花树统一构图）；重录 23.7s 实机视频（连续核心玩法约 16s）；上传新素材并回填 `banner_4`、`square_promo_image`、`gameplay_demo_video`（`stale:[]`，updated_fields 含三项）。
  3. 预检：`precheck-review` → `preaudit_status=passed`、`preaudit_passed=true`、`blockers=[]`（仅保留历史驳回提醒与资质审核中提醒）。
  4. 重新提交：`submit-review --yes`（idempotency-key `nianlun-review-v3-20261227`）→ `audit_id=1602393`、`status=reviewing`、`version_id=1602393`；`get-version` 回读 `V-20261227` 为「审核中」。
  5. 第二轮审核（2026-12-27 11:34:38 驳回，review_rejected `updated_time=1798342478`）：仅指出实机录屏问题——「仅前约 6 至 8 秒（00:00-00:06）展示了核心玩法过程，00:08 起至视频结尾（00:22）均为静止的『树眠』结算界面，核心玩法展示总时长不足 10 秒。请补充更多实际游玩操作画面后再提交。」（宣传图问题已通过）。
  6. 2026-12-27 修复重录并第三次提审：用 `tools/record-gameplay.mjs` + `tools/gameplay-bot.mjs` 重录 v3 实机视频（31.5s，全程连续真实对局，0–5s 内即展示落子/合并/开花，无结算界面，详见上）；`upload-video --scene gameplay_demo_video` 得到新 videoId `6363607`；`save-changes` 仅回填 `gameplay_demo_video`（expected `6363079` → value `6363607`，`stale:[]`，`updated_fields` 仅该字段；未重传包体与宣传图），回读确认 `gameplay_demo_video=6363607`、`banner_4`/`square_promo_image` 未变。`precheck-review` → `preaudit_status=passed`、`preaudit_passed=true`、`blockers=[]`、无新增 PREAUDIT 提示（warnings 仅历史 `AUDIT_REJECTED` 与 `QUALIFICATION_FACTS_UNCONFIRMED`）；`prepare-review-snapshot` → `status=ready`、`revision=1602393`；`submit-review --yes`（idempotency-key `nianlun-review-v4-20261227`，`release_schedule=immediate`）→ `audit_id=1602393`、`status=reviewing`、`version_id=1602393`；`get-version` 回读 `V-20261227` 为「审核中」（最新 `review_submitted` `updated_time=1798344565` = 2026-12-27 12:09:25 北京时间）。

#### TapTap 开发者平台 H5 激励视频接入（2026-12-29）

- 官方依据：`taptap-cli development docs ads`、`development docs /dev/tutorial/open-capabilities/ad/rewarded-video-ad/`、`development integrate ads --check --app-id 1218011 --dev-id 588792`、`development template ad-manager --app-id 1218011 --dev-id 588792 --runtime h5`。
  - 广告配置：`status=active`，`app_id=1218011`，`screen_orientation=1`（竖屏），`selected_space_id=1065042`，`ad_spaces`：`1065044`（横屏 0）/ `1065042`（竖屏 1）；`can_generate_code=true`。
  - 官方要求与模板：H5 无需在代码外单独传 `adUnitId`，由模板按 `spaceId=1065042` / `orientation=portrait` 创建单例；点击后先 `load()` 再 `show()`；仅 `onClose(res.isEnded === true)` 发奖；`onError` / `load` / `show` 失败需静默降级不阻塞游戏；错误码用 `Number(err.errCode ?? err.errno)` 兼容 iOS 字符串。
- 代码与入口（仅 TapTap 开发者平台 H5 包）：`tools/tap-reward-ad.js` 在 `tools/build-adapters.mjs` 中只打进 `publish/taptap-platform-h5/` → `publish/taptap-platform/nianlun-forest-h5.zip`；`publish/taptap-play/`、小红书、B站 Toy、根目录主版本与 `dist/`、`src/` 均不含广告。
  - 入口：游戏开始/暂停/结算等主弹层底部的可选「🎁 每日林礼 · 看视频领年轮印记」按钮；每日 1 次，仅玩家主动点击才创建/加载/展示广告，不自动弹窗、不阻断游玩。
  - 奖励：仅发放纯收集计数「年轮印记」（独立 localStorage key `nianlun_tap_ad_v1`），不影响分数、棋盘、最高分、结算与游戏平衡；提前退出不发奖，失败/无 SDK 时隐藏入口或提示「视频暂时不可用，不影响游戏」。
  - 真实 SDK 调用：`tap.createRewardedVideoAd({ adUnitId: '1065042', orientation: 'portrait' })`，`load() → show()`，`onClose` 判断 `isEnded === true`，`onError` 解析错误码。
- 本地构建与验收：
  - 新包 `publish/taptap-platform/nianlun-forest-h5.zip`：864,957 B，48 文件，sha256 `d114b75658f7d2dd291660bf84ea69160c6ac32365fd1170622134c7b9bd27fe`；入口 `nianlun-forest/index.html`；包内含 `nianlun-forest/js/tap-reward-ad.js`（8,786 B，真实 SDK 代码）；upload 预检 `violations=[]`、`warnings=[]`。
  - 旧线上包已归档 `publish/taptap-platform/archive/nianlun-forest-h5-V-20261227.zip`（1,124,464 B，sha256 `980b40475fa57ed959268c87ec0737960a718d8083084f6a9f9d43bfe2502c9e`），未改动。
  - `publish/taptap-play/` 重建后内容哈希与改造前一致（目录 sha256 `ab0c8cbdb0d3c0dfa5f7dfb7d08ca9d20600f40bd447e841643794595ac98fd0`），全文检索无 `createRewardedVideoAd` / `tap-reward-ad` / `1065042`，社区版保持无广告。
  - 无头 390×844 / 320×568 全流程 `tools/verify-adapter.mjs publish/taptap-platform-h5 taptap-platform-h5`：全部 PASS，零外部网络请求、零控制台错误（日志 `publish/taptap-platform/verify-adapter-tap-platform-h5.log`）。
  - `tools/verify-tap-ad.mjs`（Playwright 无头模拟）全部 PASS（日志 `publish/taptap-platform/verify-tap-ad.log`）：无 SDK 时广告入口不显示、开始→跳过教学→对局正常、无报错；模拟 SDK 时启动不自动创建/加载/展示广告，点击后按 `load→show` 使用广告位 `1065042`，提前关闭不发奖，完整观看 +1 年轮印记并标记今日已领取，刷新后持久化且不自动弹广告，错误码 `1004` 时友好提示、不发奖、原流程可正常进入对局。
  - 主版本基线未变：`npm test` 50/50；`nianlun-forest.html` 2,443,356 B（sha256 `8b6e8238ed85f0f1…`）、`nianlun-forest-h5.zip` 1,726,930 B（sha256 `ecae0b04394ecec4…`）未改动。
- 平台提审流程与回执（2026-12-29）：
  1. `app create-draft`：`based_on_version_id=1602393`，新草稿 `version_id=1639195`（`V-20261229`），`status=draft`。
  2. `upload-h5-package publish/taptap-platform/nianlun-forest-h5.zip --screen-orientation 1`：`h5VersionId/package_id=1055605`、`h5PackageId=418624`、`artifactId=473992`，`archive_preflight` 48 条目、`violations=[]`、`warnings=[]`。
  3. `app select-package`（本稿专用接口，`expected.h5_version_id=1003762` → package `1055605`）：`status=updated`，`package_id=1055605`，`revision/version_id=1639195`；`list-packages` 回读 `current_bindings=[{slot:main,package_id:1055605}]`。
  4. `get-module package` 读取 `miniapp_ad_enabled` 当前值 `false`（hint：已开通广告变现，可开启小游戏广告）；`save-changes` 提交 `expected=false → value=true`：dry-run 确认请求体 → `--yes` 返回 `updated_fields=[miniapp_ad_enabled]`、`stale=[]`、`revision=1639195`；`get-module package` 回读 `current_value=true`，提审后再次回读仍为 `true`。回执 JSON 在 `publish/taptap-platform/ad-*.json`。
  5. `precheck-review`（`release_schedule.immediate`）：`blockers=[]`、`preaudit_passed=true`、`preaudit_status=passed`，仅保留 `QUALIFICATION_FACTS_UNCONFIRMED`（`has_ai_content`）提示；`prepare-review-snapshot` → `status=ready`、`revision=1639195`。
  6. `submit-review --yes`（idempotency-key `nianlun-ad-review-20261229`，`release_schedule.immediate`）：`audit_id=1639195`、`status=reviewing`、`version_id=1639195`；`get-version V-20261229` 回读「审核中」（`status=reviewing`），`list-versions` 显示 `V-20261227` 仍 `online`、`V-20261229` `reviewing`。
- 线上状态：`V-20261229` 尚未审核通过/上线；当前线上仍为 `V-20261227` 旧包，**广告尚未在线上生效，不产生收益**，需等待审核通过并自动发布后再复核。

### 3. 小红书小工具

- 适配目录 `publish/xiaohongshu/`（47 文件，1,037,635 B）：`index.html` + 外置 `css/styles.css` + 经典脚本 `js/assets-data.js` / `js/game.js` / `js/boot.js` + 42 项 WebP 素材到 `assets/art/`；无内联脚本、无 `type=module`、无 `fetch`/XHR/外链、无 `eval`/`new Function`；CSS 增加 Chrome 61 回退（`inset` 展开、`100dvh` 前补 `100vh`）；静态首屏 `#bootSplash` 在 JS 执行前可见标题与操作提示，启动完成后淡出；WebAudio 保持可选能力检测（不支持时静默降级，不影响游玩）。
- 审计：`python …/audit_artifact.py publish/xiaohongshu` → `PASS: 47 file(s), 0 warning(s)`；zip 同样 PASS。
- 无头验收：390×844 与 320×568 全流程通过，零控制台错误、零外部请求。
- 上传：zip `publish/nianlun-forest-xhs-1.0.0.zip`（859,911 B；md5 `117c6a8c555dfb8e243b62bbfc3dd45f`，fileId `red_app/TJcRoOOB1VgIA6mPUVx2cpx1cQq_s7YtLeQbt8PGw7SXunI.zip`）；图标 `icon-512.png`（fileId `red_skill_tool_image/IO1F_D4BgSMbN3ElR1EXL5K0ahjdgd9sHZr2jLEEntPE4Es.png`）；封面 `cover-900x1200.jpg`（fileId `red_skill_tool_image/fLAgLzlcV1SYumRlIyysIZpG2qGvzo2XQdnrmswZgmIzvWI.jpg`）。
- 预览：appId `6b307de7261c1b00159ebfc6`，二维码 `publish/xiaohongshu-publish/preview-qr.png`，预览链接 `xhsdiscover://miniTool/6b307de7261c1b00159ebfc6_develop?xhsMpScreenMode=full`；用户确认预览通过后已执行 `submit --confirm`。
- 送审：回执 appId `6b3080e1261c1b00159ebffd`、version `1.0.0`、status `1`「审核中」；`submit.json` 类目 `casual_game`，名称「年轮之森」（4 字），slogan「2048与俄罗斯方块合体」（12 字），无额外权限；实时 `status` 回查 `status=1`「审核中」、`rejectReason=""`。

### 4. 抖音小站

- 为满足平台容器规范（H5 容器只显示第一块画布、页面元素无布局、禁止运行时合成音频与 `ctx.clip`），在 `tools/douyin/` 维护独立的 Canvas 2D 适配工程，由 `tools/build-douyin.mjs` 输出到 `publish/douyin/`（不修改根目录主版本）：
  - 单入口 `index.html`（仅 `<canvas id="game">` + SDK + `main.js` ES module），`openplay.json` 声明 `detailEntry:"scenes/detail.js"`、`customDetailEntryButton:true`、竖屏。
  - `scenes/feed.js`：Feed 沉浸流（全幅森林/花树/数字方块/芽灵 + 自绘主入口「进入森林」），仅支持单击进入详情，按 `safeArea`/`avoidAreas` 对称收窄主按钮避让右侧互动列，单击草地有即时涟漪反馈；`dy.deferFeedReady()` 在首帧可交互后调用一次。
  - `scenes/detail.js`：完整玩法（开始/三步教学/跳过、拖动移动、单击旋转、双击/快速下滑硬降、按住软降、上滑暂存、暂停、帮助、音效开关、合并/开花得分、2048 花树展示、千年轮结算/继续无尽/重开、树眠结算/再来一局、首局目标、Hold 提示、动作条与 HUD/叶袋/种子袋/云线），全部 UI/弹层/命中区使用 Canvas 2D 绘制；复用原 `core/*` 引擎与 `render/*` 棋盘/背景/迷你绘制模块（副本去除 `canvas.style` 依赖，替换 `ctx.clip` 为矩形填充范围）。
  - 云存档：通过 `dy.loadArchive()` / `dy.saveArchive()` 读写最高分/最高年轮/最长连锁/最佳块数/教学完成/设置（3 秒合并节流）。
  - 生命周期：`dy.watchSafeArea`、`dy.onLifecycleChange` 处理 Feed/详情切换、前后台暂停恢复；切回 Feed 时暂停并保留进度。
  - 音频：用 `tools/render-audio.mjs` 将原程序化音效离线渲染为 10 个 44.1kHz 单声道 MP3（button/lock/harddrop/merge/bloom/hold/softdrop/milestone/win/sleep），运行时仅播放包内音频，清除 `common.runtime-audio`。
  - 素材：42 项压缩 WebP（771 KB）。
- 校验：`check --json` → `ok:true`、`errors:0`；保留 7 条 warnings（`h5.keyboard` 键盘仅作调试补充输入、`canvas2d.review-gradient-fill-opacity`、`perf.audio-unpooled-new`、`perf.canvas2d-per-frame-gradient`、`api.ignored: dy.vibrateShort 预置实现不完整`）。
- 打包：`pack` 产出最终 ZIP 5,096,569 B（sha256 `d60d91be164af3373c5a498bb964c2e7291cc434280d3411a8708befa30ac739`）。
- 无头自检（CLI 内置真实触摸链路）：
  - `preview <zip> --actions publish/douyin-verify/actions.json --dpr both --evidence publish/douyin-verify/actions-final`：DPR1 与 DPR2 的 `startup/round_trip/actions` 全部 passed；8 步用例：Feed 点击自绘入口进入详情 → 点击三步教学 → 跳过教学进入对局 → 拖动移动 → 快速下滑硬降 → 暂停 → 继续游戏 → 返回 Feed 后再次点击入口进入详情（`reenter-detail` 二次出帧门禁通过）；所有阶段 `non_black_ratio=1`。
  - `preview <zip> --scene detail --evidence publish/douyin-verify/detail-final`：独立详情冷启动 `startup=passed`，`non_black_ratio=1`、`luma_mean=132.9`、`luma_std=75.4`。
  - 本地补充验证（`publish/douyin-local.mjs`）：完整走过开始→教学→跳过→2048 花树展示→千年轮结算→继续无尽→树眠结算，弹层/按钮命中与渲染正常、无控制台错误（该脚本仅辅助排查 UI，不替代 CLI 自检）。
  - 未覆盖/限制：模拟器通过不等于真机通过；真机安全区、手势、音频外放/中断、性能与 Android/iOS 兼容仍需真机验证。`--actions` 覆盖核心流程与暂停/继续/重开入口，未在自动用例中自然堆到树眠/2048（这两条由引擎单测与本地 UI 补充验证覆盖）。
- 上传与投稿：`upload publish/douyin --title 年轮之森 --cover publish/materials/cover-900x1200.jpg --first-screen publish/douyin-verify/actions-final/dpr-1-feed-first-screen.png` → task_id `7723700398922320666`、app_id `tt0f5f79e29077dbdd21`、版本 `0.0.1`、平台处理「处理成功」、首屏样式校验 stage 3 通过；在门户勾选同意协议并点击「发布到抖音」（通过 Cindy 桌面控制完成），CLI `status` 回读 `publish_status=2`「已投稿」、`published_at=2026-12-27T03:17:13.237Z`。审核结果请在创作者中心「内容管理」查看，不以 `published` 字段推断审核通过。

### 5. Cloudflare Pages

- 项目 `nianlun-forest`（账户 `10be1d93655424fcd323ee3b7b65da2c`），连接 GitHub `FunkyGod/nianlun-forest` 的 `main` 分支自动构建：构建命令 `node tools/build-pages.mjs`，输出目录 `dist/pages`，`NODE_VERSION=22`；首次部署 `0904ee22-d977-4563-b882-5ad212a221eb` 各阶段（clone/build/deploy）success。
- 自定义域：`nianlun.funkygod.vip` CNAME → `nianlun-forest.pages.dev`（proxied），证书/域名已生效；`https://nianlun.funkygod.vip/` 与 `https://nianlun-forest.pages.dev/` 均返回 HTTP 200，返回 2,428,478 B 单文件游戏；无头 Chrome 390×844 实测标题《年轮之森》、55 项素材加载、开始页显示、零控制台错误。
- 页面内容：`dist/pages/index.html` 即主版本 `nianlun-forest.html` 的副本（单文件离线可用）。

### 6. GitHub 开源

- 仓库：https://github.com/FunkyGod/nianlun-forest （public，MIT，作者 FunkyGod）；`main` 分支首个提交 `6f49cf8`（feat: 年轮之森 v3.0.0）。
- 内容：`src/`、`public/assets/art/`、`tests/`、`scripts/`、`docs/`（含 ACCEPTANCE、设计文档、截图）、`tools/`（适配构建/素材/验证/录屏/音频渲染/抖音适配工程模板）、`README.md`、`LICENSE`、单文件成品与 H5 zip。
- 脱敏：已扫描确认无本机用户目录路径、邮箱或凭据；`.gitignore` 排除 `node_modules/`、`dist/`、`publish/`、日志等；不包含 `dist/` 与 `publish/` 中的本机发布产物。

### 7. B站 Toy

- 预检包 `publish/bilibili-toy/`：目录 49 文件、1,407,453 B；入口 `index.html` 4,334 B（≤ 1MB 上限），外置经典脚本与 42 项压缩 WebP 素材；`cover.jpg` 1200×900、`icon.png` 512×512；同时打包 `publish/nianlun-forest-toy.zip`（1,222,410 B）。原单文件 2.44MB 超过入口 1MB 上限的问题通过拆分为多文件资源解决。
- `toy_preflight`：`ok:true`、`errors:[]`、`warnings:[]`；无头适配验收 390×844 与 320×568 全流程通过（零外部请求/无控制台错误）。
- **阻塞**：账号「猫咪不吃愚」此前已确认不在 Toy CLI 白名单（OAuth 回调 `TOY_AUTH_DENIED`），本轮 `toy_status` 回查仍 `logged_in=false`，未重复授权/登录/上传；待官方资格审核通过后执行 `toy_login → toy_preview → toy_submit`。

## 阻塞与用户需操作

1. **TapTap 开发者平台**：已上线（`V-20261227`，2026-12-27 12:19 审核通过，商店页 https://www.taptap.cn/app/1218011 HTTP 200）。无需操作。
2. **小红书小工具**：已发布（appId `6b3080e1261c1b00159ebffd`，v1.0.0，status `2`「已发布」，`rejectReason` 为空）。
3. **抖音小站**：已投稿，审核结果在创作者中心「内容管理」查看；模拟器意见仅供参考，真机效果以抖音 App 为准；如需真机预览/调试可后续执行 `real-device-preview`。
4. **B站 Toy**：等待官方 Toy CLI 白名单资格审核（申请帖此前已由甲流发布跟进任务提交：https://www.bilibili.com/opus/1286004068519510024 ），通过后再登录提审；本轮无需用户重复授权。
5. TapTap Play、TapTap 开发者平台、Cloudflare Pages、GitHub 均已上线可访问；小红书预览已由用户确认并送审。

### 2026-12-27 15:00（北京时间）回查：TapTap 开发者平台已上线

- TapTap 开发者平台：`get-version` 回读 app `1218011` 版本 `V-20261227`（version_id `1602393`）`status=online`「已上线」，日志 `review_approved` + `published` 时间 1798345143（北京时间 2026-12-27 12:19:03）；商店页 https://www.taptap.cn/app/1218011 HTTP 200。
- 小红书小工具：appId `6b3080e1261c1b00159ebffd` 仍 v1.0.0 status=1「审核中」，rejectReason 为空。
- 抖音小站：task `7723700398922320666` 仍处理成功/已投稿（v0.0.1），无新增驳回或异常。
- TapTap Play https://play.taptap.com/p/ejysfn-nianlun-forest 、Cloudflare Pages https://nianlun.funkygod.vip 、GitHub https://github.com/FunkyGod/nianlun-forest 均正常（HTTP 200 / 仓库 HEAD `fc64f42`）。
- B站 Toy：`toy_status` 仍 `logged_in=false`，待官方白名单资格。

### 2026-12-27 18:00（北京时间）回查：小红书小工具已发布

- 小红书小工具：redapp 实时查询 appId `6b3080e1261c1b00159ebffd` v1.0.0，`status=2`「已发布」，`rejectReason` 为空。
- TapTap 开发者平台：app `1218011` `V-20261227` 仍 `status=online`「已上线」；商店页 HTTP 200。
- 抖音小站：task `7723700398922320666` 仍处理成功/已投稿（v0.0.1）。
- TapTap Play、Cloudflare Pages 均 HTTP 200；B站 Toy：`toy_status` 仍 `logged_in=false`。
- 至此《年轮之森》主要平台均已上线/发布；仅抖音小站审核结果需在创作者中心查看、B站 Toy 等官方白名单资格。

### 2026-12-27 21:00（北京时间）回查

- 各平台无变化：TapTap 开发者平台 `V-20261227` 仍在线，小红书已发布，抖音已投稿，TapTap Play/Cloudflare/GitHub 均 HTTP 200；B站 Toy 不发布。

### 2026-12-28 00:00（北京时间）回查

- 各平台无变化：TapTap 开发者平台 `V-20261227` 仍在线，小红书已发布，抖音已投稿，TapTap Play/Cloudflare/GitHub 均 HTTP 200；B站 Toy 不发布。

### 2026-12-28 18:00（北京时间）回查

- 《年轮之森》各平台无变化：小红书已发布，抖音已投稿，TapTap/Cloudflare/GitHub 均 HTTP 200；B站 Toy 不发布。

### 2026-12-29 22:05（北京时间）：TapTap 开发者平台接入激励视频并提交 V-20261229 审核

- 广告变现配置 `active`：`selected_space_id=1065042`（竖屏），广告位 `1065044/1065042`。
- 新 H5 包 `publish/taptap-platform/nianlun-forest-h5.zip` 864,957 B / sha256 `d114b75658f7d2dd291660bf84ea69160c6ac32365fd1170622134c7b9bd27fe`，含真实 `tap.createRewardedVideoAd` 代码与主动点击「每日林礼」入口；TapTap Play/小红书/B站 Toy/主版本均保持无广告。
- 新草稿 `V-20261229`（version_id `1639195`）已绑定 H5 包 `1055605`；`miniapp_ad_enabled` 写入 `true` 并回读确认；预检 `passed`（`blockers=[]`）；已提审：`audit_id=1639195`，`status=reviewing`「审核中」。
- 线上生效状态：未生效（线上仍为 `V-20261227` 旧包，等待本次审核通过后自动发布）；当前不宣称广告收益。
- 本地验收：`npm test` 50/50；TapTap H5 包 390×844 / 320×568 无头全流程 PASS；无 SDK 降级与模拟 SDK（取消不发奖/看完发奖/每日一次/错误 1004 降级）全部 PASS。


### 2026-12-30 07:35（北京时间）回查

- 《年轮之森》TapTap 开发者平台 V-20261229（audit 1639195，含激励视频广告）已审核通过并上线（线上新版本）；小红书已发布；抖音仍已投稿；站点 HTTP 200。
