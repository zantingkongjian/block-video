# block-video

把一句短文案渲染成竖屏短视频：画面是程序生成的乐高积木或体素方块，配上语音、烧录字幕和一条很轻的底噪。不需要语言模型写图形代码。没有 API key 也能出片。

人和任何一个模型都是这个库的客户。克隆仓库、构建、跑下面的 CLI，就和这次对话里用的是同一套能力和同一条质量线。工艺在 [docs/quality.md](docs/quality.md)，步骤在 [docs/workflow.md](docs/workflow.md)。不要依赖外部 skill 或某一次聊天。

![他停在门口，一盏窗灯灭了，字幕留在底部安全区](examples/sample/frame-house.jpg)

样本成片：[examples/sample/story.mp4](examples/sample/story.mp4)（1080×1920，30fps，H.264 + AAC，9.7 秒，约 5.0 MB，crf 18）。在这台无 GPU 的 Linux 上，上面这条样本用下面的命令渲染了 165 秒，评估通过。另一条从纯文本来的黄昏样本是 [examples/sample/dusk.mp4](examples/sample/dusk.mp4)。棚拍静帧在 `examples/sample/frame-product.jpg`。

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
node dist/cli.js render  <storyboard.json|script.txt> -o out.mp4
node dist/cli.js plan    <script.txt> -o storyboard.json
node dist/cli.js still   <storyboard.json|script.txt> --at 2.5 -o frame.jpg
node dist/cli.js eval    <storyboard.json> --video out.mp4
node dist/cli.js tokens  <script.txt|storyboard.json>
node dist/cli.js library
```

`--planner` 默认 `rules`，不联网，token 为 0。`render` 结束后默认跑 `eval`，失败则退出码为 1。

| 参数 | 作用 |
| --- | --- |
| `--style lego\|voxel` | 覆盖分镜里的风格 |
| `--theme ink\|paper\|dusk\|studio\|morning\|overcast` | 一套固定配色：夜、纸、黄昏、棚拍、早上、阴天 |
| `--quality draft\|standard\|high` | draft 无阴影，给测试；standard 是圆角积木 + 软阴影；high 额外开环境反射，软件渲染下会慢一截 |
| `--no-tts` | 不联网。镜长用 `durationHint`，字幕按字数均分 |
| `--audio file.wav` | 用你自己的音轨，仍生成字幕 |
| `--no-bed` | 不要程序生成的底噪 |
| `--voice` / `--rate` | 默认 `zh-CN-YunxiNeural`、`+0%` |
| `--planner rules\|llm` | 只对 `.txt` 生效 |
| `--frames N` | 只渲前 N 帧，给 CI 冒烟 |
| `--shot N` | 只渲第 N 镜（从 0 开始） |
| `--split` | 再导出每镜一个 mp4 |
| `--crf` | 默认 18。评估要求不高于 18 |
| `--no-eval` | 渲完不跑评估。默认会跑，失败则退出码为 1 |
| `--font` / `--ldraw` / `--cache` | 字体、LDraw 零件库、缓存目录 |

没有 key 时不要设规划模型。要调用时：

```bash
export BLOCK_VIDEO_LLM_BASE=https://example/v1
export BLOCK_VIDEO_LLM_KEY=...
export BLOCK_VIDEO_LLM_MODEL=...
node dist/cli.js render script.txt -o out.mp4 --planner llm
```

模型只能吐 storyboard JSON。口播原文被改写会直接拒绝。提示词在 `prompts/plan.md`。

## 输入、输出、token

两条输入，同一种输出。

**纯文本。** 规则分镜从素材库里挑件，写成 storyboard。三句以内、并且写了「走 / 停下」时，合成一条连续的 `play`。四到八句的户外走路、文案里没有房子或城市时，收成一镜 `hold`：人沿更长的小路走，车、花草、长椅、另一个人按关键词出现，天空按早上、白天、阴天、晚上慢慢过渡。提到房子、城市或灯的长文案仍按句切。

```bash
node dist/cli.js plan examples/dusk.txt -o examples/dusk.storyboard.json
node dist/cli.js render examples/dusk.txt -o examples/sample/dusk.mp4 --crf 18
```

`examples/dusk.txt` 用的是塔、路、树和方块人，不是夜里那间小屋。成片在 [examples/sample/dusk.mp4](examples/sample/dusk.mp4)（7.4 秒）。这台机器上渲了 85 秒，评估通过，规则分镜 token 为 0。

同一条命令也可以吃一段更长的口播。`examples/zanting-walk.txt` 是五句户外走路。改规划器之前，规则分镜把它切成五镜夜景展台（[examples/sample/zanting-walk.baseline.mp4](examples/sample/zanting-walk.baseline.mp4)，21.1 秒，约 7.0 MB，墙钟 259 秒，评估 21 项通过）。现在收成一镜。镜头默认跟着人停住；文案说到车时看一眼车，说到有人说话时靠近那个坐着的人，看完就回到跟拍。不去贴膝盖。地面铺到镜头看得到的地方，近处是带凸点的板，远处还有树和几间简单的房子。积木人走 5.55 凸点，摆动的脚离地 0.21 凸点。成片是 [examples/sample/zanting-walk.mp4](examples/sample/zanting-walk.mp4)（19.5 秒，约 14.2 MB，1080×1920，30fps，H.264 `yuv420p` bt709）。这台机器上渲了 250 秒。上一版空一些的地面是 229 秒，再往前大约也是 250 秒。多出来的房子、树和路人让这一版回到 250 秒，评估 40 项通过，规则分镜 token 为 0。口播一个字没改。开场静帧在 [examples/sample/zanting-walk-open.jpg](examples/sample/zanting-walk-open.jpg)，说话的人在 [examples/sample/zanting-walk-sit.jpg](examples/sample/zanting-walk-sit.jpg)。上一版固定全景留在 `examples/sample/zanting-walk.wide.mp4`。

```bash
node dist/cli.js render examples/zanting-walk.txt -o examples/sample/zanting-walk.mp4 --crf 18
node dist/cli.js tokens examples/zanting-walk.txt
```

**分镜 JSON。** 渲染器只读 JSON，这是精确路径。夜里的样本：

```bash
node dist/cli.js render examples/story.storyboard.json -o examples/sample/story.mp4 --crf 18
```

**输出。** 默认 1080×1920、30fps、H.264 `yuv420p`、bt709、AAC 48kHz 立体声。crf 默认 18。竖屏字幕底边留出画面高度的 22%（1920 上约 422px，评估的下限是 20%）。旁边会写下 `*.report.json`（时长、crf、token、墙钟）和 `*.eval.json`。评估不通过就不是成品。

**token。** 默认规则分镜是 0。分镜 JSON 也不再规划，也是 0。下面的数字是在这台机器上跑 `node dist/cli.js tokens examples/dusk.txt` 得到的，编码器是 cl100k_base：

| 路径 | prompt | completion | 合计 |
| --- | --- | --- | --- |
| `examples/dusk.txt` 规则分镜（实际成片） | 0 | 0 | 0 |
| `examples/story.storyboard.json` | 0 | 0 | 0 |
| 同一段 dusk 文案如果走可选 LLM | 956 | 462 | 1418 |
| `examples/zanting-walk.txt` 规则分镜（实际成片） | 0 | 0 | 0 |
| 同一段走路文案如果走可选 LLM | 1031 | 699 | 1730 |

LLM 的 completion 是规则分镜写出的那份 JSON 的 token 数，一份能通过 schema 的完成内容，不是在线账单。空白会再多几个。只有设置了 `BLOCK_VIDEO_LLM_*` 并用 `--planner llm` 时，报告里的数字才来自接口的 `usage`。不设 key 就能出片。

## 素材库

件和动作都在 `src/library/catalog.ts`。规划器和搭建器读这份表，不把某一条片子写死在渲染器里。

| id | 画面 |
| --- | --- |
| `baseplate` | 底板，开场就在 |
| `cottage` | 小屋，右前窗可灭 |
| `oak` / `broad-oak` | 树，和大树。树冠分别伸出一颗、两颗凸点 |
| `minifig` | 经典方块人。只在髋部转腿，没有膝盖 |
| `walker` | 积木人。髋、膝、肘各有一颗关节。`outfit` 用 `navy` / `rust` / `moss`，`pose: sit` 坐到长椅上 |
| `tower-keep` | 塔，一扇常亮窗 |
| `lane` | 沿 +z 的小路。`size` 把默认 6 凸点按比例拉长 |
| `hatch` | 小车。`at` 到 `to` 在这一镜里开过去，轮子跟着转 |
| `blossom` / `bench` | 一小片花草，一张矮长椅 |
| `pond` / `knoll` / `podium` | 水、小山、展台 |

动作：`idle` 待机，`walk` 走路（支撑脚在一步内落点不动），`stop` 收脚停下，`sit` 髋和膝弯着坐下，`course-build` 墙按两颗一组、屋顶按层从左往右落，`window-on` / `window-fade` 窗灯亮灭，`camera-reveal` 慢推。`walker` 的摆动腿会屈膝，脚离开地面。`scene.light` 有多项时，天空在这一镜里按顺序混合，太阳从高处慢慢落低。主题多了 `morning` 和 `overcast`。

加一件：在 `ASSETS` 加一行，如果形状和现有小屋 / 树 / 人不同，再在同文件加一份 recipe，并在 `houseRecipe` / `treeRecipe` / `figureRecipe` 里登记。加一个动作：在 `ANIMATIONS` 加一行，把参数接到 `src/library/gait.ts` 或 `src/scene/anim.ts` 里已有的纯函数上。`node dist/cli.js library` 会把当前目录打出来。

## 评估

`render` 结束会自己评估。也可以对已有成片重跑：

```bash
node dist/cli.js eval examples/story.storyboard.json --video examples/sample/story.mp4
```

评估不通过就不是成品。检查分四类，阈值在 `src/eval/thresholds.ts`。

| 类别 | 不过的条件 |
| --- | --- |
| 稳定 | 文件打不开、时长和报告差过 0.15s、树插进屋顶、角色穿墙或中途消失、单帧位移超过 0.25 凸点、走路短于 3 凸点、支撑脚一步内漂移超过 0.08 凸点、同一时刻两帧 checksum 不一致 |
| 画面 | 不是 H.264 4:2:0（`yuv420p` 或 JPEG 全幅的 `yuvj420p`）、不是要求的分辨率和 30fps、不是 bt709、crf 高于 18、有口播时响度不在 -23 到 -12 LUFS 或真峰值高于 -0.5 dBFS、整帧平均亮度低于 4、除了结尾 0.8s 以外相同帧超过 15 帧、字幕离底边小于画面高度的 20% |
| 文案 | 烧录字符串和口播不一致，或字幕时间盖不住这条片子 |
| 效率 | token 在非模型路径不是 0。1080p 成片墙钟超过 300s 只警告，超过 520s 失败。冒烟和截断成片的目标是 120s，硬上限 240s |

下面三件不自动判分，报告里标成 manual：烧录字形没有做 OCR；直腿没有膝关节，摆动的那只脚会贴地掠过；窗灯曲线和渲染器共用，画面好不好认要看静帧。

确定性探针用 draft、长边不超过 640 的两帧 checksum。`npm test` 里还有一次同样的对照。不做两次全分辨率成片的 PSNR，那在这台 CPU 上太贵，也不能当门槛。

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
- `camera.path`：默认是停住的跟拍或全景，好让人看清场景。只有文案点了名才靠近一点（车、正在说话的人、塔、要灭的那盏窗），每个点写一句 `motivation`。看完回到原来的画面，中间留着不动的段落。不巡游特写，文案没让看腿就不会去贴膝盖。近景要能看清上半身，并留在字幕区上面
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
| `vehicle` / `flora` / `seat` | 车、花草、长椅 |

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

GitHub Actions（`.github/workflows/ci.yml`）会装 ffmpeg、Playwright Chromium，跑测试，再对 `examples/smoke.storyboard.json` 渲 4 帧并跑评估。评估失败则这步失败。

## 已知限制

- 1080×1920 在 CPU 上大约 2–4 帧/秒。`standard` 关了全屏抗锯齿，阴影仍开；`high` 才开抗锯齿。`--quality draft` 或减小分辨率会快很多。
- `high` 才开环境贴图，headless 下明显更慢。全屏 SSAO 仍然不开。
- 走路时支撑脚在一步之内落点不动。`minifig` 没有膝盖，摆动的脚可以贴地。`walker` 的膝会弯，摆动脚离地，这个高度由评估自动检查。
- 户外走路的天空按 `scene.light` 混合，积木颜色不跟着改。小车是几块砖，轮子转，不会转弯。坐下的人没有张嘴。肩膀是几块叠起来的砖，不是曲面斜坡。
- 文案里有房子、城市或灯时，超过三句仍按句切。没有「走 / 停下」、也没有这些建筑时，短句仍可能落到展台。
- `play` 的 `beats` 是这一镜时长的比例。样本是按默认语音 `zh-CN-YunxiNeural` 对过口播的；换声音以后，画面节拍还会按比例走，不一定再卡在同一个字上。
- 中文词边界有时是词、有时是字，字幕行会按 14 字再切。
- 程序化 LDraw 只覆盖常见砖和板，而且原点约定不同于官方零件。完整库是可选路径。
- 在线 TTS 需要网络；失败时改用 `--no-tts`。
- 远处地面铺到大约 52 凸点，是几块大板，凸点在贴图上，近处底板仍是真凸点。远处的棚屋、小树、树篱、路灯来自素材库里的 kit，不是把目录里每一件都放进画面。零件总数见 `node dist/cli.js library`，不到 200，是为了软件渲染还跑得动。
- 和乐高集团、Mojang、微软都没有关系。

## English

`block-video` turns a short script into a vertical MP4. Scenes are procedural Lego-style bricks or original voxel blocks, rendered with three.js in headless Chromium. Frames are a pure function of time. Voice (optional Edge neural TTS), burned-in Chinese subtitles, and a tiny synthesized bed are mixed with ffmpeg.

Any person or model is a client of this repo. Read [docs/quality.md](docs/quality.md) and [docs/workflow.md](docs/workflow.md), then use `node dist/cli.js`. No API key is required. Props and motions come from `src/library/catalog.ts`. The default planner maps Chinese keywords onto that catalog and spends 0 tokens. The same script and the same command produce the same storyboard. A short script that contains a walk (`examples/dusk.txt`) becomes one `play` shot. A longer outdoor walk with no building in the copy (`examples/zanting-walk.txt`) becomes one `hold` shot. An OpenAI-compatible endpoint is optional. For the dusk script, cl100k_base measures the planner prompt at 956 tokens and a valid storyboard completion at 462 tokens. The walk script measures 1031 and 699. A live call records API `usage` instead, and is not required.

```bash
npm install && npm run build && npx playwright install chromium
node dist/cli.js render examples/story.storyboard.json -o out/story.mp4 --no-tts
```

The checked-in sample is `examples/sample/story.mp4`, one continuous night scene: the house assembles in small brick groups, the figure walks to the door, and a single window goes dark. Reproduced with:

```bash
node dist/cli.js render examples/story.storyboard.json -o examples/sample/story.mp4 --crf 18
```

On the CPU-only machine used to build this repo that command took 165 seconds for a 9.7 second, 1080×1920, 30 fps H.264/AAC file of about 5.0 MB. Evaluation passed. `examples/sample/dusk.mp4` is a second sample planned from `examples/dusk.txt`. Portrait subtitles sit about 22% of the frame height above the bottom edge. Edge TTS commercial terms are unclear; use `--no-tts` or `--audio` when you need a license you control. See `NOTICE` for third-party licenses. This project is not affiliated with the LEGO Group or Mojang.

## 许可

MIT。第三方组件、字体和「只借鉴了思路」的项目列在 [NOTICE](NOTICE)。
