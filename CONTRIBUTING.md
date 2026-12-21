# Contributing

Thanks for helping with block-video. This repo is a deterministic brick short-video engine: script or storyboard in, MP4 out, then `eval`.

## Setup

```bash
npm install
npm run build
npx playwright install chromium
npm test
```

Node 20+ and ffmpeg are required. `edge-tts` is optional. Use `--no-tts` for a local demo.

## What to change

- Planner keywords and packing: `src/planner/rules.ts`, `src/library/compose.ts`
- Catalog pieces: `src/library/catalog.ts`, `src/library/inventory.ts`
- Quality gate: `src/eval/` and `docs/quality.md`
- Agent playbook: `AGENTS.md`, `docs/workflow.md`

Keep the default outdoor walk on one baseplate. Do not add a dense neighborhood unless a script asks for a street.

Do not commit large raw `.mp4` files. Preview GIFs and stills belong in `docs/assets/`.

## Pull requests

1. Keep the change focused.
2. Run `npm test` and `npm run typecheck`.
3. If you change planning or rendering, re-run `eval` on the affected sample.
4. Describe the user-facing effect, not only the files.

The rules planner must stay deterministic: the same script and the same command produce the same storyboard, with 0 LLM tokens.
