# 《年轮之森》音频系统说明（AUDIO.md）

> 依据：`DESIGN_v3.md` §4.6 声音方向。  
> 实现：`src/audio/index.js`（主模块，零依赖、全程序化 WebAudio 合成）。  
> 入口：`src/audio.js`（re-export）、`src/audio/audio.js`（旧 `AudioEngine` 兼容层）。

所有音效与风声都在运行时由 WebAudio 合成，**不使用任何外部音频文件**，可完全离线运行，单文件打包后体积为 0。

---

## 1. 文件与导出

| 文件 | 说明 |
| --- | --- |
| `src/audio/index.js` | 完整实现：`ForestAudio` 类 + 单例 `audio`（默认导出）+ 音高工具函数 |
| `src/audio.js` | 薄入口，`export * from './audio/index.js'`，两种 import 路径都可用 |
| `src/audio/audio.js` | 兼容层：导出 `AudioEngine`（保留开发早期接口，内部委托给同一个 `ForestAudio` 单例） |
| `tests/audio/` | 离线渲染测试、真实运行时测试、试听页 `demo.html` |

### 推荐接入方式（新代码）

```js
import audio from './audio/index.js';   // 或 './audio.js'

// 启动时初始化（可重复调用，不会创建多个 AudioContext）
audio.init();

// 首次用户手势时解锁（模块也会自动监听 pointerdown/touchend/keydown/click，双保险）
startButton.addEventListener('click', () => {
  audio.unlock();
});

// 游戏事件
audio.playMerge(64, 0);
audio.setWindLevel(3);
```

也支持命名导入：`import { audio, ForestAudio, noteFreq } from './audio/index.js'`。  
在 `<script type="module">` 中，单例同时挂在 `window.YearRingAudio` 便于调试。

### 旧接口兼容（`AudioEngine`）

```js
import { AudioEngine } from './audio/audio.js';
const audio = new AudioEngine();
audio.unlock();
audio.playMerge(64, 2);   // 旧签名：chain 从 1 开始，内部换算为 chainIndex=1
audio.playWin();          // 等价于 playVictory()
audio.setLevel(4);        // 等价于 setWindLevel(4)
audio.setSfx(true);
audio.setMusic(true);
audio.setPaused(true);    // 等价于 pause() / resume()
audio.handleVisibility(hidden);
```

`AudioEngine` 复用同一个单例引擎，不会额外创建 `AudioContext`；旧 `src/audio/audio.js` 中的全部方法名（`playHold`、`playButton`、`playMilestone`、`setMuted`、`applyVolume` 等）均保留。额外兼容点：

- `playMerge(value, chain, delaySec)`：旧签名 `chain` 从 1 开始，内部换算为 `chainIndex = chain - 1`；第三参数 `delaySec` 会把该次合并音延后（`src/main.js` 用 `i * 0.05` 错开同波合并），传了延迟时不再叠加内部 12ms 错峰。
- `playMilestone()` 不传值时按顺序自动映射 `[128, 256, 512, 1024]`，重开一局（`setPaused(false)` 或 `setLevel(1)`）后重置。
- `setPaused(true)` 若紧跟在 `playSleep()` 后 0.3s 内（`src/main.js` 的树眠结算流程），会延后 2.3s 再挂起上下文，让“下行风声 + 低铃”完整播完；期间重开一局调用 `setPaused(false)` 会取消挂起、淡出低铃尾巴并恢复风级。普通暂停菜单仍立即挂起。
- `handleVisibility(hidden)` 与模块内置的 `visibilitychange` 监听行为一致，重复调用安全。

---

## 2. API 一览

### 2.1 生命周期与解锁

| 方法 | 说明 |
| --- | --- |
| `init()` | 创建 `AudioContext` 与音频图（主总线、压缩器、音效/音乐总线、风底噪）。可重复调用；不会自动解锁 |
| `unlock()` | 在首次用户手势中调用：恢复 `AudioContext`、淡入主音量、播放一个极短静音源解锁 iOS/Safari。返回 `Promise<boolean>` |
| `isSupported()` | 当前环境是否支持 WebAudio（不支持时所有播放方法安全 no-op，游戏仍可玩） |
| `isUnlocked()` | 是否已解锁 |
| `getState()` | 返回完整状态快照：`{ supported, unlocked, contextState, muted, master, sfx, music, sfxEnabled, musicEnabled, windLevel, quality, lowPower, activeVoices, activeNodes, maxVoices, maxNodes, paused, hiddenPaused }` |
| `pause()` / `resume()` | 用户暂停（暂停菜单）：淡出主音量→挂起上下文；恢复时从 0 淡入，不播放暂停前的残留音 |
| `destroy()` | 移除监听、停止声部、关闭上下文（测试/热更新用） |

> 模块默认自动监听 `pointerdown` / `touchend` / `keydown` / `click` 触发 `unlock()`，成功后自动移除监听。因此即使忘了在按钮里调用 `unlock()`，首次点击也会解锁；仍建议在“开始游戏”按钮里显式调用，保证同一次手势内就绪。

### 2.2 音效事件

| 方法 | 参数 | 对应游戏事件 | 声音构成 |
| --- | --- | --- | --- |
| `playMerge(value, chainIndex = 0)` | `value` 合并后的数值；`chainIndex` 连锁波次（**0 起始**：0=首波，1=第二波…） | 普通合并 / 种子合并 / 连锁 | 卡林巴/木琴拨音：基音 + 二次泛音 + 木琴四次泛音 + 击槌气音；`chainIndex>=1` 叠加高八度轻音与同五声音阶上行琶音（最多 3 个经过音） |
| `playBloom(lines = 1)` | `lines` 同时开花的行数（1..6） | 满行开花 | 水滴（下滑音）+ 三音风铃（E6/G6/A6）+ 叶簇沙沙；`lines>1` 叠低音木鱼，≥3 行多一记 |
| `playLock()` | — | 方块锁定 | 短木响（190→118Hz）+ 高频木屑气音 + 轻微风声，约 0.12s |
| `playHardDrop()` | — | 硬降 | 风声掠过（420→1700Hz 带通噪声）+ 低频落地冲击 + 木响 |
| `playSoftDrop()` | — | 软降（每格一次，内部 40ms 节流） | 极轻的高频叶摩擦噪声 |
| `playHold()` | — | Hold 暂存 / 换入 | 轻叶摩擦 + A4→C5 两音木琴 |
| `playButton()` | — | 木牌按钮点击 | 短促轻木响 |
| `playMilestone(value = 128)` | `value` 里程碑数值（32/128/512/2048 等） | 里程碑提示 | 从该数值对应音高起，上行 4 音五声琶音 + 高频闪光 |
| `playSleep()` | — | 树眠（失败） | 风底噪压低 + 下行风声扫频 + A2/E3 低铃（约 2.2s） |
| `playVictory()` / `playWin()` | — | 千年轮（2048 胜利） | 4 段上行弦乐垫（C→F→G→C，约 3.3s，走音乐总线）+ C6/E6/G6/A6/C7 风铃 + 4 组原创鸟鸣（走音效总线） |

- 所有 `play*` 方法返回 `boolean`：`true` 表示已排入合成；未解锁、静音、暂停、后台、或超出节点预算时返回 `false`，不会抛异常。
- 同一帧内的多次 `playMerge` 会自动错开 12ms（最多 48ms），配合压缩器避免叠加削波。
- `playSleep()` 会把风底噪压低到 28%；下一局开始调用 `setWindLevel(...)` 即自动恢复。结算页保持安静时无需额外操作。

### 2.3 音量与开关

| 方法 | 说明 |
| --- | --- |
| `setMuted(bool)` / `toggleMuted()` / `isMuted()` | 静音：70ms 淡出后挂起上下文（省电、真正不发声）；取消静音时恢复并淡入 |
| `setVolume(0..1)` | 设置**总音量**（主增益，默认 0.8，上限 1.0） |
| `setVolumes({ master, sfx, music })` | 分别设置总音量 / 音效 / 音乐，缺省项不变 |
| `getVolume()` | 返回 `{ master, sfx, music }` |
| `setSfxEnabled(bool)` | 音效开关（合并、锁定、开花、硬降、软降、Hold、按钮、里程碑、胜利铃/鸟鸣、树眠铃） |
| `setMusicEnabled(bool)` | 音乐/氛围开关（**风底噪** + 千年轮弦乐垫）；关闭后风也停止，重新打开平滑恢复 |
| `setSoundEnabled(bool)` | 同时开关音效与音乐 |

- 默认值：`master 0.8`、`sfx 0.9`、`music 0.6`。
- 音频路由：`sfxBus` / `musicBus` → `masterGain` → 动态压缩器（阈值 -14dB、比率 5、启动 4ms）→ 输出。主增益默认 ≤0.8，峰值受控。
- 设置自动写入 `localStorage` 键 `nianlun.forest.audio.v1`；构造时可传 `{ persist: false }` 关闭。若游戏自身也持久化设置，初始化时调用 `setMuted/setSfxEnabled/setMusicEnabled/setVolumes` 覆盖即可。

### 2.4 风底噪

| 方法 | 说明 |
| --- | --- |
| `setWindLevel(level, immediate = false)` | 风级：`1..8+` 平滑增强，`0` 为静风（0.8s 淡出到 0）。`immediate=true` 立即切换（测试/初始化用） |
| `setLevel(level)` | `setWindLevel` 的兼容别名 |

风底噪结构（持续 12 个节点，不循环任何音乐）：

```
无缝粉噪循环缓冲（3.5s，首尾交叉淡化）
 ├─ 低通 190–420Hz ─ 低频风声增益（随风级增强）
 └─ 带通 1650–3150Hz ─ 高频叶响增益（高风级时占比明显上升）
        ↓
   阵风 LFO（0.09Hz 调幅 + 0.047Hz 调高频滤波中心）→ 树眠压低节点 → 风级开关 → 音乐总线
```

风级映射（`k = clamp((level-1)/7, 0, 1.4)`）：

- 低频增益：`0.11 + 0.30·k^1.1`
- 高频增益：`0.02 + 0.14·k^1.9`
- 低通中心：`190 + 230k` Hz；带通中心：`1650 + 1500k` Hz
- 1 级很轻（约 -44dBFS 实际输出），8 级云线警告时明显增强（约 -29dBFS），超过 8 级继续增强。

建议：每升 1 级风级调用一次 `setWindLevel(level)`；树眠/结算保持当前风级或调用 `setWindLevel(0)`；重开一局时 `setWindLevel(1)`。

### 2.5 低端机降级与资源限制

| 档位 | 同时发声数上限 | 节点数上限 | 合成简化 |
| --- | --- | --- | --- |
| `high`（默认/自动判定） | 24 | 160（含风底噪 12） | 完整泛音、双叶响层、完整风铃/弦乐/鸟鸣 |
| `low` | 10 | 64（含风底噪 12） | 去掉木琴四次泛音、风铃第三泛音、第二层叶响/风声、减少铃与鸟鸣数量、胜利弦乐每和弦 2 音 |

- 自动判定：`navigator.hardwareConcurrency <= 4` 或 `navigator.deviceMemory <= 2` 时启用 `low`。
- 手动：`setQuality('low' | 'high' | 'auto')`，或构造时传 `{ quality: 'low' }`。
- 超限时按“最老声部优先”快速淡出（12ms）并停止，节点在声部结束后自动断开；声部超时清理定时器兜底，长时游玩不会累积节点。
- 所有声部都带 2–4ms 起音和指数衰减；暂停/静音/后台恢复时主增益从 0 线性淡入，不会爆音。
- 不依赖 `prefers-reduced-motion`（该偏好用于视觉动效）；音频始终低延迟（`latencyHint: 'interactive'`，事件排程提前 4–5ms）。

---

## 3. 声音设计细节

### 3.1 合并音高映射（`log2(value)` → C 大调五声音阶）

| 数值 | 音名 | 频率 (Hz) | 五声序号 |
| --- | --- | --- | --- |
| 2 | C4 | 261.63 | 0 |
| 4 | D4 | 293.66 | 1 |
| 8 | E4 | 329.63 | 2 |
| 16 | G4 | 392.00 | 3 |
| 32 | A4 | 440.00 | 4 |
| 64 | C5 | 523.25 | 5 |
| 128 | D5 | 587.33 | 6 |
| 256 | E5 | 659.26 | 7 |
| 512 | G5 | 783.99 | 8 |
| 1024 | A5 | 880.00 | 9 |
| 2048 | C6 | 1046.50 | 10 |
| 4096 | D6 | 1174.66 | 11 |
| 8192+ | E6…A6 | ≤1760 | 12..14（封顶 A6） |

公式：`idx = clamp(round(log2(value)) - 1, 0, 14)`；`midi = 60 + 12·floor(idx/5) + [0,2,4,7,9][idx % 5]`。

- 数值越高，衰减略短、音量略低（高音不刺耳）。
- 连锁：`chainIndex=0` 为单音；`chainIndex>=1` 在 28ms 后叠高八度轻音，并在 40ms 间隔叠 `min(chainIndex,3)` 个上行经过音。例：`playMerge(64, 1)` = C5 + C6 轻音 + D5；`playMerge(64, 3)` = C5 + C6 + D5/E5/G5 琶音。
- 若引擎的连锁波次从 1 开始计数，请传 `chainIndex = wave - 1`，或使用兼容层 `AudioEngine.playMerge(value, wave)`。

### 3.2 其它事件

- **开花**：水滴为 1250→560Hz 下滑正弦（第二滴 1650→820Hz）；风铃 E6/G6/A6 以 75ms 间隔错开，使用 2.756× 与 5.404× 非谐泛音；叶簇为 3.6–7kHz 带通噪声慢起音；多行开花叠 230→150Hz 木鱼。
- **树眠**：风底噪 0.9s 内压到 28%；1200→260Hz 带通噪声下行扫频 1.1s；A2 低铃（2s 衰减）+ E3 轻铃。
- **千年轮**：四段和弦 C3-G3-E4 → F3-C4-A4 → G3-D4-G4-A4 → C4-G4-C5-E5-G5，每段 0.22s 慢起音、滤波 1.2→2.7kHz 渐开；高音区 5 枚风铃与 4 组“上挑—回落”鸟鸣；全部原创合成，不引用任何现成旋律。
- **里程碑**：从 `value` 对应音高起上行 4 音（如 128 → D5 E5 G5 A5；2048 → C6 D6 E6 G6），叠高频闪光噪声。

---

## 4. 浏览器自动播放限制与后台行为

1. **自动播放策略**：Chrome / Safari / Firefox / 微信内置浏览器都要求 `AudioContext` 在用户手势（点击、触摸、按键）后才能 `resume`。模块在 `init()` 时创建上下文但保持主增益 0；首次手势触发 `unlock()` 后才淡入。
2. **自动解锁兜底**：默认监听 `pointerdown`、`touchend`、`keydown`、`click`（capture + passive），解锁成功后自动移除；iOS 额外在解锁瞬间播放 0.03s 静音噪声源以打通音频管线。
3. **解锁前调用**：`play*` 返回 `false`，不报错、不排队，避免解锁瞬间补播一串旧音效。
4. **页面隐藏 / 切后台**：监听 `visibilitychange`，`hidden` 时 70ms 淡出主音量 → 停止当前声部 → 110ms 后 `AudioContext.suspend()`；回到前台且未静音/未暂停时 `resume()`，主增益从 0 在 140ms 内淡入。不会恢复暂停前的残留声部，因此没有“后台回来突然一声”的爆音。
5. **用户暂停**：`pause()` 与页面隐藏使用同一套挂起流程，但标记独立；在暂停菜单中切后台再回来仍保持暂停，直到调用 `resume()`。
6. **静音**：`setMuted(true)` 同样淡出并挂起上下文；`setMuted(false)` 恢复。静音期间 `play*` 返回 `false`。
7. **不支持 WebAudio**：`isSupported()` 为 `false`，所有方法安全 no-op，游戏逻辑与 UI 不受影响。

---

## 5. 接入示例（游戏事件 → 音频调用）

```js
import audio from './audio.js';

// 启动
audio.init();
audio.setVolumes({ master: 0.8, sfx: 0.9, music: 0.6 }); // 可省略，使用默认值
audio.setWindLevel(1);

// 首次点击“开始游戏”
startBtn.addEventListener('click', async () => {
  await audio.unlock();
  audio.playButton();
});

// 操作
onSoftDropStep(() => audio.playSoftDrop());
onHardDrop(() => audio.playHardDrop());
onHoldSwap(() => audio.playHold());
onRotate(() => audio.playButton());           // 轻量反馈，可省
onLock(() => audio.playLock());

// 结算事件（引擎一次锁定产生的事件列表）
onResolve((ev) => {
  if (ev.type === 'merge') {
    audio.playMerge(ev.value, ev.chainIndex ?? 0); // chainIndex 0 起始
  } else if (ev.type === 'seedMerge') {
    audio.playMerge(ev.value, ev.chainIndex ?? 0); // 种子合并复用合并音（可按需叠 playMilestone）
  } else if (ev.type === 'bloom') {
    audio.playBloom(ev.rows ?? 1);
  } else if (ev.type === 'milestone') {
    // 建议在最高块首次达到 32 / 128 / 512 时触发（2048 走 playVictory）
    audio.playMilestone(ev.value);
  }
});

// 等级 / 风级
onLevelChange((level) => audio.setWindLevel(level)); // 1..8+
onDangerChange((danger) => audio.setWindLevel(danger ? 8 : level));

// 胜负
onSleep(() => {
  audio.setWindLevel(0); // 可选：让风声彻底停下；playSleep 本身已压低风声
  audio.playSleep();
});
onVictory(() => {
  audio.playVictory();   // 与 2048 里程碑二选一，避免同时叠两段音乐
});

// 暂停 / 设置
onPause(() => audio.pause());
onResume(() => audio.resume());
onMuteToggle((m) => audio.setMuted(m));
onSfxToggle((on) => audio.setSfxEnabled(on));
onMusicToggle((on) => audio.setMusicEnabled(on));
onVolumeChange((v) => audio.setVolume(v));

// 重开
function restart() {
  audio.resume();
  audio.setWindLevel(1);
  // 若之前树眠压低了风，setWindLevel 会自动恢复
}
```

### 事件与调用速查

| 游戏时刻 | 调用 |
| --- | --- |
| 启动 / 加载完成 | `audio.init()` |
| 首次点击 / 触摸 / 按键 | `audio.unlock()`（模块也会自动监听） |
| 方块锁定 | `audio.playLock()` |
| 合并（第 k 波） | `audio.playMerge(newValue, k - 1)` |
| 种子合并 | `audio.playMerge(newValue, k - 1)` |
| 满行开花 | `audio.playBloom(lines)` |
| 硬降 | `audio.playHardDrop()` |
| 软降每格 | `audio.playSoftDrop()` |
| Hold 暂存/换入 | `audio.playHold()` |
| 按钮点击 | `audio.playButton()` |
| 里程碑 32/128/512 | `audio.playMilestone(value)` |
| 2048 千年轮 | `audio.playVictory()` |
| 树眠（失败） | `audio.playSleep()`，可随后 `setWindLevel(0)` |
| 风级变化 | `audio.setWindLevel(level)` |
| 打开暂停菜单 | `audio.pause()` |
| 关闭暂停菜单 | `audio.resume()` |
| 静音开关 | `audio.setMuted(bool)` |
| 音效 / 音乐开关 | `audio.setSfxEnabled(bool)` / `audio.setMusicEnabled(bool)` |
| 总音量 / 分项音量 | `audio.setVolume(v)` / `audio.setVolumes({sfx, music})` |
| 重开一局 | `audio.resume(); audio.setWindLevel(1);` |
| 页面切后台 / 回前台 | 自动处理（`visibilitychange`），无需手动调用 |

---

## 6. 测试与验收方法

测试不依赖任何 npm 包，使用本机 Chrome/Edge 无头模式 + 本地静态服务器。

### 6.1 离线渲染测试（电平、峰值、音高、节点上限）

```bash
node tests/audio/run-offline.mjs --json-out
```

- 页面：`tests/audio/offline-test.html`，用 `OfflineAudioContext` 分别渲染每个音效与 0/1/4/8/10 级风底噪，输出 `tests/audio/offline-report.json`。
- 已验证内容（当前结果）：
  - 11 档合并音主频与目标音高一致（Goertzel 检测：主频能量为相邻半音的 8.4–18.8 倍）。
  - 单声峰值（master/sfx/music=1 时）：`merge_2` 0.35、`merge_chain3` 0.45、`bloom_3` 0.46、`lock` 0.18、`hardDrop` 0.33、`softDrop` 0.05、`sleep` 0.47、`victory` 0.48、`milestone` 0.59；默认 0.8×0.9 输出下全部 < 0.43，且经压缩器无削波。
  - 风底噪：0 级完全静音；1 级 RMS≈0.020、8 级 RMS≈0.081（约 4 倍增强，高频占比同步上升）；峰值 < 0.43。
  - 低端机档位：`low_bloom` / `low_victory` / `low_merge` 均正常发声；`low` 档 40 次同帧合并后活跃声部 4/10、节点 64/64；`high` 档 60 次后 6/24、144/160。
  - 静音/暂停时 `play*` 返回 `false`，恢复后返回 `true`。

### 6.2 真实运行时测试（解锁、后台暂停、静音、兼容层）

```bash
node tests/audio/run-offline.mjs --page=runtime-test.html --timeout=70000
```

- 页面：`tests/audio/runtime-test.html`，使用真实 `AudioContext`，通过 CDP 驱动无头 Chrome（`--autoplay-policy=no-user-gesture-required`）。
- 已验证内容：
  - 解锁前 `unlocked=false`、主增益 0；派发 `pointerdown` 后 `unlocked=true`、`ctx.state=running`、主增益 0.8。
  - 全部事件（merge/chain/bloom/lock/hardDrop/softDrop/milestone/sleep/victory）均可触发；声部结束后活跃声部归 0、节点回到 12（仅风底噪）。
  - 100 次连点合并后活跃声部/节点均在限制内，无异常。
  - 风级 1→8→0 增益与滤波正确收敛（风级 0 时风增益精确为 0）。
  - `pause()` → 350ms 内 `suspended`、主增益 0、播放被阻止；`resume()` → `running`、主增益 0.8、播放恢复。
  - 模拟 `visibilitychange hidden/visible`：同样挂起/恢复，无残留声部。
  - `setMuted(true/false)`：挂起/恢复，静音期间播放被阻止。
  - 音效/音乐总线开关：`setSfxEnabled(false)` → sfx 总线 0；`setMusicEnabled(false)` → music 总线 0；重新打开恢复。
  - 兼容层 `AudioEngine`：旧接口全部调用返回 `true`，属性映射正确，清理后活跃声部归 0；模拟 `main.js` 的「树眠后立即 setPaused(true)」流程时上下文保持运行、低铃完整播放，重开一局后声部归 0 且风级恢复；普通暂停仍立即挂起。
  - 设置持久化：`localStorage` 写入后新实例读取一致。

### 6.3 与游戏页面集成冒烟测试

```bash
node tests/audio/game-integration.mjs
```

- 加载 `/src/index.html?skipintro=1`，模拟 `pointerdown` 解锁，执行移动/旋转/硬降 12 轮，并检查暂停/恢复。
- 最近一次结果：`ready=true`；手势后 `unlocked=true`、`state=running`、主增益 0.8、风级 1；执行 12 轮操作无 console/page error；树眠触发后上下文保持运行以播完低铃；暂停 → suspended、恢复 → running。

### 6.4 手动试听

```bash
# 在项目根目录启动任意静态服务器，例如：
python -m http.server 8080
# 或 npx serve .
# 然后浏览器打开：
# http://localhost:8080/tests/audio/demo.html
```

`demo.html` 提供每个音效按钮、合并音高与连锁波次选择、开花行数、风级滑块、总/音效/音乐音量、静音、暂停/恢复、低端机档位切换与实时状态显示，可用于人工验收音色与时机。

### 6.5 接入游戏后的验收点（对应 5.12 #12）

- 初始 `AudioContext` 未解锁（或 suspended）且无声；首次 `pointerdown` 后 `running`。
- 连续合并/连锁无爆音（同帧错开 + 压缩器）。
- 静音立即生效（主增益 0 且上下文挂起）。
- 页面隐藏后 `suspended`，回到前台自动恢复且无突然大音量。
- 风底噪随风级增强、树眠后减弱/停止、重开恢复。

---

## 7. 已知约束

- 全程序化合成，无采样文件；音色为“木琴/卡林巴 + 风铃 + 滤波噪声 + 合成弦乐”的原创合成，不追求真实乐器采样质感。
- “音乐开关”控制的是风底噪与胜利弦乐垫；关闭音乐后仍保留音效，反之关闭音效后仍保留风声。
- 无 WebAudio 的环境（极旧浏览器、部分 WebView）不会发声，但所有 API 安全 no-op。
- 风底噪为持续循环的粉噪缓冲（首尾交叉淡化，无接缝爆音），不是循环音乐；长时间播放不会产生旋律疲劳。
- 浏览器标签页被系统冻结或音频设备切换时，`AudioContext` 可能进入 `interrupted`；下一次用户点击会重新 `unlock()` 恢复。
