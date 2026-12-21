# block-video

**Deterministic 3D brick short-video engine for AI agents and creators, with a built-in quality gate.**

[中文说明](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![CI](https://github.com/zantingkongjian/block-video/actions/workflows/ci.yml/badge.svg)](https://github.com/zantingkongjian/block-video/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-20%2B-3c873a.svg)](package.json)

Local Three.js rendering of restrained Lego-style or voxel scenes. Script or storyboard in, 9:16 or 16:9 MP4 out. No GPU, no Blender, and 0 LLM tokens in the default rules mode.

![Brick night scene preview](docs/assets/preview.jpg)

![Animated brick preview](docs/assets/preview.gif)

## Quickstart

```bash
git clone https://github.com/zantingkongjian/block-video.git && cd block-video
npm install && npm run build && npx playwright install chromium
node dist/cli.js render examples/en-micro-story.txt -o out/demo.mp4 --no-tts
```

`render` writes the MP4, then runs `eval`. A failing gate exits 1. `--no-tts` needs no Python package and no network.

Need ffmpeg on PATH. Node 20+ is required.

## Why block-video?

| | block-video | AI video generation | Stock-footage mashup |
| --- | --- | --- | --- |
| Picture | Code-driven 3D bricks, same seed → same frames | Model sample, often different each run | Existing clips, loosely matched to the script |
| Script | Narration is kept; planner cannot silently rewrite it | Prompt in, new footage out | Voiceover over borrowed shots |
| Control | Storyboard JSON, 69 catalog pieces, 6 themes, `lego` and `voxel` | Hard to lock a shot list | Limited by the library |
| Quality | Built-in `eval` gate: encode, loudness, subtitles, camera, continuity | Manual review | Manual review |
| Cost to try | Local Node + Chromium, no API key | API credits / GPU | Stock licenses |

This is a niche tool: vertical or landscape narration, essays, podcast clips, and micro-stories in one brick visual language.

## Built for AI agents

Read [AGENTS.md](AGENTS.md), then stay inside this repo. Any model can:

1. `plan` a `.txt` script into storyboard JSON
2. `still` or `render` that JSON
3. Read `*.eval.json` and iterate until the gate passes

```bash
node dist/cli.js plan examples/zh-essay-walk.txt -o out/zh.storyboard.json
node dist/cli.js render out/zh.storyboard.json -o out/zh.mp4 --no-tts
node dist/cli.js eval out/zh.storyboard.json --video out/zh.mp4
```

The default planner is keyword rules. It accepts Chinese and English, keeps every sentence, and maps desk, lamp, walk, coffee, city, park, and step language onto the catalog. Product copy can still use the podium. Other unmatched lines do not fall back to a podium.

Craft rules live in [docs/quality.md](docs/quality.md). The camera holds unless the copy names something new. The default walk stays on one baseplate.

## What you get

- Headless Chromium + Three.js, frames as a pure function of time
- 1080×1920 by default; `--aspect landscape` for 1920×1080
- Burned-in ASS subtitles in the short-video safe band
- Optional voice, or `--no-tts` / `--audio`
- `eval` with on the order of 40 automatic checks, plus a few manual notes

`node dist/cli.js library` prints the catalog. Counting rules are in [docs/library.md](docs/library.md). Recolors, outfits, and animations are not extra components.

## CLI

```text
node dist/cli.js render  <storyboard.json|script.txt> -o out.mp4
node dist/cli.js plan    <script.txt> -o storyboard.json
node dist/cli.js still   <storyboard.json|script.txt> --at 2.5 -o frame.jpg
node dist/cli.js eval    <storyboard.json> --video out.mp4
node dist/cli.js tokens  <script.txt|storyboard.json>
node dist/cli.js library
```

| Flag | Meaning |
| --- | --- |
| `--style lego\|voxel` | Override storyboard style |
| `--theme ink\|paper\|dusk\|studio\|morning\|overcast` | Locked palette |
| `--aspect portrait\|landscape` | 9:16 or 16:9 |
| `--no-tts` | Silent / mock timing. No edge-tts, no network |
| `--audio file.wav` | Your narration or a commercial TTS export |
| `--planner rules\|llm` | `.txt` only. Default `rules` |
| `--quality draft\|standard\|high` | `draft` is for tests |
| `--crf` | Default 18. Eval rejects above 18 |
| `--no-eval` | Skip the gate. Do not use for a deliverable |

Optional OpenAI-compatible planner:

```bash
export BLOCK_VIDEO_LLM_BASE=https://example/v1   # or OPENAI_BASE_URL
export BLOCK_VIDEO_LLM_KEY=...                   # or OPENAI_API_KEY
export BLOCK_VIDEO_LLM_MODEL=...                 # or OPENAI_MODEL
node dist/cli.js plan script.txt -o out/storyboard.json --planner llm
```

The model may only emit storyboard JSON. Schema validation is strict. If the reply is fenced or malformed, the planner tries one repair call, then falls back to rules. Rewritten narration is rejected.

## Examples

| File | What it is |
| --- | --- |
| `examples/zh-essay-walk.txt` | Chinese essay / walk |
| `examples/en-micro-story.txt` | English micro-story |
| `examples/podcast-clip.txt` | English podcast-clip pacing |
| `examples/story.storyboard.json` | Night house sample |
| `examples/dusk.txt` | Short dusk walk |
| `examples/zanting-walk.txt` | Longer outdoor walk on one plate |

Checked-in MP4s under `examples/sample/` are earlier reference renders. New README motion lives in `docs/assets/` as a GIF and a still.

## Voice and license

Default speech uses Microsoft Edge online voices through the optional Python package `edge-tts` (**GPL-3.0**, not vendored). Commercial terms for those online voices are unclear.

For a license you control:

```bash
node dist/cli.js render script.txt -o out/demo.mp4 --no-tts
node dist/cli.js render script.txt -o out/demo.mp4 --audio narration.wav
```

`--audio` keeps subtitle timing estimated across the file. A commercial TTS provider is fine: synthesize elsewhere, then pass the wav. See [NOTICE](NOTICE).

## Develop

```bash
npm test
npm run typecheck
```

CI installs ffmpeg and Playwright Chromium, runs tests, then a 4-frame smoke render with eval.

Not affiliated with the LEGO Group, Mojang, or Microsoft.

## License

MIT. Third-party notices are in [NOTICE](NOTICE).
