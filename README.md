# block-video

把一句短文案渲染成竖屏短视频：画面是程序生成的乐高积木或体素方块，配上语音、烧录字幕和一条很轻的底噪。不需要语言模型写图形代码。没有 API key 也能出片。

![他停在门口，一盏窗灯灭了，字幕留在底部安全区](examples/sample/frame-house.jpg)

样本成片：[examples/sample/story.mp4](examples/sample/story.mp4)（1080×1920，30fps，H.264 + AAC，9.7 秒，约 4.0 MB，crf 18）。在这台无 GPU 的 Linux 上，上面这条样本用下面的命令渲染了 130 秒。棚拍静帧在 `examples/sample/frame-product.jpg`。

![屋顶按小组往下掉，树在房子旁边](examples/sample/frame-build.jpg)

体素风格（另一条分镜的静帧，不是上面那条成片）：

![体素小屋与石塔](examples/sample/frame-voxel.jpg)

## 快速开始

需要 Node.js 20+、ffmpeg、以及能跑 WebGL 的 headless Chromium（Playwright 会自己下载）。配音是可选项。

```bash
npm install
npm run build
npx playwright install chromium

# 复现仓库里的样本。需要 Python 包 edge-tts；没有的话加上 --no-tts
pip install edge-tts
node dist/cli.js render examples/story.storyboard.json -o examples/sample/story.mp4 --crf 18
```

等价写法：`npm run render -- examples/story.storyboard.json -o out/story.mp4`

只出一张静帧，用来对构图：

```bash
node dist/cli.js still examples/story.storyboard.json --at 2.6 -o frame.jpg --no-tts
```

从纯文本走规则分镜，不调用模型：

```bash
node dist/cli.js plan examples/focus.txt -o examples/focus.storyboard.json
node dist/cli.js render examples/focus.txt -o out/focus.mp4 --no-tts
```

`examples/focus.storyboard.json` 就是这条文案的规则分镜结果，已提交，方便对照。

## 流水线

1. 输入是分镜 JSON，或一段中文口播。口播只经过**一次**可选的规划：默认是关键词规则；设了环境变量才打一次 OpenAI 兼容接口。
2. 规划结果是一份很短的 storyboard。渲染器只读这份 JSON，按时间的纯函数画每一帧。
3. 配音（可关）给出句级音频和词边界。字幕按词边界切行，ASS 烧进画面。
4. Headless Chromium 里的 three.js 逐帧出 JPEG，ffmpeg 合成 H.264 + AAC。

默认竖屏 1080×1920、30fps。`--aspect landscape` 为 1920×1080。

## 命令

```text
node dist/cli.js render <storyboard.json|script.txt> -o out.mp4
node dist/cli.js plan   <script.txt> -o storyboard.json
node dist/cli.js still  <storyboard.json> --at 2.5 -o frame.jpg
```

| 参数 | 作用 |
| --- | --- |
| `--style lego\|voxel` | 覆盖分镜里的风格 |
| `--theme ink\|paper\|dusk\|studio` | 一套固定配色：夜、纸、黄昏、棚拍 |
| `--quality draft\|standard\|high` | draft 无阴影，给测试；standard 是圆角积木 + 软阴影；high 额外开环境反射，软件渲染下会慢一截 |
| `--no-tts` | 不联网。镜长用 `durationHint`，字幕按字数均分 |
| `--audio file.wav` | 用你自己的音轨，仍生成字幕 |
| `--no-bed` | 不要程序生成的底噪 |
| `--voice` / `--rate` | 默认 `zh-CN-YunxiNeural`、`+0%` |
| `--planner rules\|llm` | 只对 `.txt` 生效 |
| `--frames N` | 只渲前 N 帧，给 CI 冒烟 |
| `--shot N` | 只渲第 N 镜（从 0 开始） |
| `--split` | 再导出每镜一个 mp4 |
| `--crf` | 默认 20 |
| `--font` / `--ldraw` / `--cache` | 字体、LDraw 零件库、缓存目录 |

没有 key 时不要设规划模型。要调用时：

```bash
export BLOCK_VIDEO_LLM_BASE=https://example/v1
export BLOCK_VIDEO_LLM_KEY=...
export BLOCK_VIDEO_LLM_MODEL=...
node dist/cli.js render script.txt -o out.mp4 --planner llm
```

模型只能吐 storyboard JSON。口播原文被改写会直接拒绝。提示词在 `prompts/plan.md`。

## 分镜

规范在 [`schema/storyboard.schema.json`](schema/storyboard.schema.json)。一份最小例子：

```json
{
  "v": 1,
  "style": "lego",
  "theme": "ink",
  "shots": [
    {
      "say": "天黑了，小屋还亮着灯。",
      "durationHint": 3,
      "camera": { "move": "orbit", "orbitDeg": 12 },
      "scene": {
        "animation": "build",
        "props": [
          { "kind": "ground" },
          { "kind": "house", "at": [0, 0] },
          { "kind": "tree", "at": [6, 1] },
          { "kind": "character", "at": [-2, 4] }
        ]
      }
    }
  ]
}
```

仓库里有四份中文分镜：

| 文件 | 内容 |
| --- | --- |
| `examples/story.storyboard.json` | 夜里搭起小屋，人走到门口，灭了一盏窗。样本成片用的就是它 |
| `examples/explainer.storyboard.json` | 一句解释，体素城市 / 路 / 数字 |
| `examples/product.storyboard.json` | 棚拍产品镜头，乐高 |
| `examples/ldraw.storyboard.json` | 手写的 LDraw 文本 |

`at` 是地面上的 `[x, z]`，或 `[x, y, z]`。+z 朝向镜头。单位是一颗凸点 / 一个方块。

镜头字段：

- `say`：这镜的口播，不改写
- `durationHint`：没有配音时的秒数
- `camera.move`：`orbit`、`dolly-in`、`dolly-out`、`crane`、`static`、`reveal`。幅度故意很小。`reveal` 是一次慢推，结尾停住
- `scene.animation`：`build`（砖按层、按小组落下）、`hold`、`collapse`、`explode`、`play`
- `play` 在同一场景里先搭房子，再让角色沿 `to` 走到门口，最后灭一盏窗。时间用 `scene.beats`，单位是这一镜的比例
- 树如果会插进屋顶，角色如果会穿进墙，摆放时会被推开一点

`scene.props[].kind`：

| kind | 画面 |
| --- | --- |
| `ground` | 乐高底板，或一块草地岛 |
| `house` | 带门洞、窗和坡屋顶的小屋 |
| `tower` | 塔楼，`height` 是层数 |
| `tree` | 树 |
| `character` | 原创方块人，不是任何游戏角色 |
| `text` | 把 `text`（最多 8 字）光栅成方块 |
| `platform` | 展台，上面一块「相机」 |
| `path` / `water` / `hill` | 路、水面、小山 |

规则分镜（`src/planner/rules.ts`）按句切开口播，再用关键词选道具：城、灯、屋、树、人、路、水、山、产品。第一镜 `build`，其余多半 `hold`。这是确定性的兜底，不是文案导演。阿拉伯数字配合「一件 / 一个」会放一块数字方块。

## LDraw

`scene.ldraw` 可以贴原始 LDraw 文本。不下载零件库时，常见的砖和板（`3001.dat`、`3003.dat`、`3020.dat` 等）会换成自带的凸点网格。约定写在 `src/scene/ldraw.ts`：20 LDU = 1 颗凸点，Y 向下，零件原点当作砖的中心。这和官方零件文件的原点不完全一样，所以手写示例是按这个约定排的。

装了官方库之后，渲染器会先试 three.js 的 `LDrawLoader`，失败再退回上面的网格：

```bash
sh scripts/download-ldraw.sh
node dist/cli.js render examples/ldraw.storyboard.json -o out/ldraw.mp4 --ldraw ./ldraw --no-tts
```

零件库不进仓库。它的许可单独算，见 NOTICE。

## 声音和字幕

默认配音走微软 Edge 在线语音（Python 包 `edge-tts`，本仓库不附带这份 GPL 代码）。`scripts/tts_edge.py` 只是调用它的公开 API，并记下 WordBoundary。

**这些在线语音能不能商用，授权并不清楚。** 需要自己能掌控权利时，用 `--no-tts`，或 `--audio` 传你自己的音轨。

字幕是 ASS，ffmpeg `ass` 滤镜烧进去。优先下载 [Noto Sans SC](https://github.com/notofonts/noto-cjk)（SIL OFL 1.1）到 `cache/fonts/`；下不到就用系统里的中文字体。一行最多大约 14 个汉字。竖屏底边留出画面高度的 22%（1080×1920 上大约 420 像素），避开抖音、Reels、Shorts 的底部控件，也不压住主体。

底噪是几条很低的正弦波加切点上的一点气声，随口播闪避。不引入任何曲库。

## 接到别的短视频工具

每一镜可以单独成片，当作别的剪辑里的素材：

```bash
node dist/cli.js render examples/story.storyboard.json -o out/story.mp4 --split
# out/story-shot-01.mp4 …
node dist/cli.js render examples/product.storyboard.json -o out/cam.mp4 --shot 1
```

`--shot` 从 0 计。分镜 JSON 也可以由上游系统写好再丢进来，渲染器不关心它是谁生成的。

## 画面

- 半球光 + 方向光 + 一点轮廓光，1024 阴影贴图，PCF 软阴影，ACES 色调
- 积木是带倒角的圆角盒子，顶上有凸点。砖和砖之间是固定的细缝，大底板不再被百分比缝隙劈开
- 墙是 2 宽的砖，屋顶是小片板，按层从下往上、从左往右落下。角色的腿和手臂在走路时交替摆动
- 体素贴图是代码画的 16×16，最近邻采样。没有 Mojang 的贴图、标志或角色
- 相机只做慢推、小幅环绕或轻微升降。`standard` 和 `high` 开多重采样，`draft` 不开
- 同一条片子锁在一个 theme 的调色板上

软件 WebGL 上全屏 SSAO 太慢，也容易发黑，所以默认没开。软阴影来自阴影贴图。

## 开发

```bash
npm test          # 构建 + schema、分镜、确定性、以及几帧真实渲染
npm run typecheck
```

GitHub Actions（`.github/workflows/ci.yml`）会装 ffmpeg、Playwright Chromium，跑测试，再对 `examples/smoke.storyboard.json` 做 4 帧冒烟。

## 已知限制

- 1080×1920 在 CPU 上大约 2–4 帧/秒。9.7 秒成片大约两分钟。`--quality draft` 或减小分辨率会快很多。
- `high` 才开环境贴图，headless 下明显更慢。全屏 SSAO 仍然不开。
- 走路是左右摆腿，身体沿一条平滑曲线移动，脚会有一点滑动。
- `play` 的 `beats` 是这一镜时长的比例。样本是按默认语音 `zh-CN-YunxiNeural` 对过口播的；换声音以后，画面节拍还会按比例走，不一定再卡在同一个字上。
- 规则分镜只认关键词，句子里没有「屋 / 树 / 人」时会放一个展台垫底。
- 中文词边界有时是词、有时是字，字幕行会按 14 字再切。
- 程序化 LDraw 只覆盖常见砖和板，而且原点约定不同于官方零件。完整库是可选路径。
- 在线 TTS 需要网络；失败时改用 `--no-tts`。
- 和乐高集团、Mojang、微软都没有关系。

## English

`block-video` turns a short script into a vertical MP4. Scenes are procedural Lego-style bricks or original voxel blocks, rendered with three.js in headless Chromium. Frames are a pure function of time. Voice (optional Edge neural TTS), burned-in Chinese subtitles, and a tiny synthesized bed are mixed with ffmpeg.

No API key is required. The default planner is a keyword map from Chinese sentences to scene props (`ground`, `house`, `tower`, `tree`, `character`, `text`, `platform`, `path`, `water`, `hill`). An OpenAI-compatible endpoint is optional and may only emit the storyboard JSON.

```bash
npm install && npm run build && npx playwright install chromium
node dist/cli.js render examples/story.storyboard.json -o out/story.mp4 --no-tts
```

The checked-in sample is `examples/sample/story.mp4`, one continuous night scene: the house assembles in small brick groups, the figure walks to the door, and a single window goes dark. Reproduced with:

```bash
node dist/cli.js render examples/story.storyboard.json -o examples/sample/story.mp4 --crf 18
```

On the CPU-only machine used to build this repo that command took 130 seconds for a 9.7 second, 1080×1920, 30 fps H.264/AAC file of about 4.0 MB. Portrait subtitles sit about 22% of the frame height above the bottom edge. Edge TTS commercial terms are unclear; use `--no-tts` or `--audio` when you need a license you control. See `NOTICE` for third-party licenses. This project is not affiliated with the LEGO Group or Mojang.

## 许可

MIT。第三方组件、字体和「只借鉴了思路」的项目列在 [NOTICE](NOTICE)。
