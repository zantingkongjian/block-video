# block-video

**给 AI Agent 和创作者用的 3D 积木风口播短片引擎，带自动质检门禁。**

[English README](README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![CI](https://github.com/zantingkongjian/block-video/actions/workflows/ci.yml/badge.svg)](https://github.com/zantingkongjian/block-video/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-20%2B-3c873a.svg)](package.json)

本地 Three.js 渲染克制的乐高风或体素画面。输入文案或分镜，输出 9:16 或 16:9 的 MP4。不需要 GPU，不需要 Blender。默认规则分镜消耗 0 个 LLM token。

![积木夜景预览](docs/assets/preview.jpg)

![积木预览动图](docs/assets/preview.gif)

## 快速开始

```bash
git clone https://github.com/zantingkongjian/block-video.git && cd block-video
npm install && npm run build && npx playwright install chromium
node dist/cli.js render examples/zh-essay-walk.txt -o out/demo.mp4 --no-tts
```

`render` 结束后会跑 `eval`。评估失败则退出码为 1。`--no-tts` 不需要 Python 包，也不联网。

需要本机已安装 ffmpeg。Node 版本 20+。

## 为什么用 block-video？

| | block-video | AI 视频生成 | 素材混剪工具 |
| --- | --- | --- | --- |
| 画面 | 代码驱动的 3D 积木，同一 seed 得到同一帧 | 模型抽样，每次可能不同 | 现成镜头，和文案只是大致匹配 |
| 文案 | 口播保留，规划器不能悄悄改写 | 提示词进，新画面出 | 旁白铺在借来的镜头上 |
| 控制 | 分镜 JSON、69 个目录零件、6 套主题、`lego` 与 `voxel` | 很难锁住分镜 | 受素材库限制 |
| 质量 | 内置 `eval`：编码、响度、字幕、镜头、连续性 | 靠人工看 | 靠人工看 |
| 试用成本 | 本地 Node + Chromium，不需要 API key | API 费用或 GPU | 素材授权 |

它只做一件事：竖屏或横屏的口播、随笔、播客切片和微型故事，并且保持同一种积木画面语言。

## 给 AI Agent

先读 [AGENTS.md](AGENTS.md)，然后只使用本仓库。任何模型都可以：

1. 把 `.txt` 文案 `plan` 成分镜 JSON
2. `still` 或 `render` 这份 JSON
3. 读 `*.eval.json`，改到门禁通过

```bash
node dist/cli.js plan examples/zh-essay-walk.txt -o out/zh.storyboard.json
node dist/cli.js render out/zh.storyboard.json -o out/zh.mp4 --no-tts
node dist/cli.js eval out/zh.storyboard.json --video out/zh.mp4
```

默认规划器是关键词规则，支持中文和英文，不丢句子。书桌、灯、走路、咖啡、城市、公园、步骤会映射到素材库。产品文案仍可用展台。其他对不上的句子不再掉进展台。

工艺标准在 [docs/quality.md](docs/quality.md)。镜头默认停住，只有文案点名新信息才动。默认走路留在一块底板上。

## 你得到什么

- Headless Chromium + Three.js，每一帧是时间的纯函数
- 默认 1080×1920；`--aspect landscape` 为 1920×1080
- 烧录在短视频安全区里的 ASS 字幕
- 可选配音，或 `--no-tts` / `--audio`
- `eval` 大约 40 项自动检查，另有几条人工备注

`node dist/cli.js library` 打印目录。计数规则在 [docs/library.md](docs/library.md)。换色、服装和动画不算新零件。

## 命令

```text
node dist/cli.js render  <storyboard.json|script.txt> -o out.mp4
node dist/cli.js plan    <script.txt> -o storyboard.json
node dist/cli.js still   <storyboard.json|script.txt> --at 2.5 -o frame.jpg
node dist/cli.js eval    <storyboard.json> --video out.mp4
node dist/cli.js tokens  <script.txt|storyboard.json>
node dist/cli.js library
```

| 参数 | 作用 |
| --- | --- |
| `--style lego\|voxel` | 覆盖分镜风格 |
| `--theme ink\|paper\|dusk\|studio\|morning\|overcast` | 锁定一套配色 |
| `--aspect portrait\|landscape` | 9:16 或 16:9 |
| `--no-tts` | 静音 / 按时长提示计时。不装 edge-tts，不联网 |
| `--audio file.wav` | 你自己的旁白，或商用 TTS 导出的音轨 |
| `--planner rules\|llm` | 只对 `.txt` 生效。默认 `rules` |
| `--quality draft\|standard\|high` | `draft` 给测试 |
| `--crf` | 默认 18。高于 18 评估失败 |
| `--no-eval` | 跳过门禁。交付时不要用 |

可选的 OpenAI 兼容规划：

```bash
export BLOCK_VIDEO_LLM_BASE=https://example/v1   # 或 OPENAI_BASE_URL
export BLOCK_VIDEO_LLM_KEY=...                   # 或 OPENAI_API_KEY
export BLOCK_VIDEO_LLM_MODEL=...                 # 或 OPENAI_MODEL
node dist/cli.js plan script.txt -o out/storyboard.json --planner llm
```

模型只能交 storyboard JSON。schema 校验是严格的。如果回复带了代码篱笆或 JSON 损坏，会再修一次，然后退回规则分镜。改写口播会被拒绝。

## 示例

| 文件 | 内容 |
| --- | --- |
| `examples/zh-essay-walk.txt` | 中文随笔 / 走路 |
| `examples/en-micro-story.txt` | 英文微型故事 |
| `examples/podcast-clip.txt` | 英文播客切片节奏 |
| `examples/story.storyboard.json` | 夜里小屋样本 |
| `examples/dusk.txt` | 短黄昏走路 |
| `examples/zanting-walk.txt` | 更长的户外走路，一块底板 |

`examples/sample/` 里的 MP4 是较早的参考成片。README 顶部的动图和静帧在 `docs/assets/`。

## 配音和许可

默认语音通过可选的 Python 包 `edge-tts` 调用微软 Edge 在线声音（**GPL-3.0**，本仓库不附带这份代码）。这些在线声音能不能商用，授权并不清楚。

需要自己能掌控权利时：

```bash
node dist/cli.js render script.txt -o out/demo.mp4 --no-tts
node dist/cli.js render script.txt -o out/demo.mp4 --audio narration.wav
```

`--audio` 仍会按文案估计字幕时间。商用 TTS 可以先在别处合成，再把 wav 传进来。见 [NOTICE](NOTICE)。

## 开发

```bash
npm test
npm run typecheck
```

CI 会安装 ffmpeg 和 Playwright Chromium，跑测试，再做 4 帧冒烟渲染并评估。

和乐高集团、Mojang、微软都没有关系。

## 许可

MIT。第三方说明在 [NOTICE](NOTICE)。
