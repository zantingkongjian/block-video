# 从文案到成片

任何模型、任何人都是这个仓库的客户。换模型只需要读本仓库的文档、代码、评估和素材库。不要依赖外部 bot skill、聊天记录，或只对某一个模型写的提示。

默认路径不需要 API key。同一条文案、同一条命令，规则分镜的结果是确定的。

## 命令

在仓库根目录：

```bash
npm install
npm run build
npx playwright install chromium
```

然后只用这一个 CLI：

```bash
node dist/cli.js plan    <script.txt> -o storyboard.json
node dist/cli.js still   <storyboard.json|script.txt> --at 2.5 -o frame.jpg
node dist/cli.js render  <storyboard.json|script.txt> -o out.mp4 --crf 18
node dist/cli.js eval    <storyboard.json> --video out.mp4
node dist/cli.js tokens  <script.txt|storyboard.json>
node dist/cli.js library
```

`render` 默认接着跑 `eval`。评估失败则退出码为 1。`--planner` 默认是 `rules`。中英文口播都可以。只有显式 `--planner llm` 且设置了 `BLOCK_VIDEO_LLM_BASE`、`BLOCK_VIDEO_LLM_KEY`、`BLOCK_VIDEO_LLM_MODEL`（或对应的 `OPENAI_*`）时才打网络。提示词只有 `prompts/plan.md`，模型只能交 storyboard JSON。损坏的 JSON 会先修一次，再退回规则分镜。没有 `edge-tts` 时用 `--no-tts` 或 `--audio`。

## 步骤

1. 文案定稿。不改口播。
2. `plan` 出 storyboard。看 `change` 是不是一句「谁遇见什么，所以……」。看 `camera.path`：默认是停住的 follow 或 establish；每个靠近都有 `motivation`。
3. `still` 抽开场和每一个靠近的时间点。人要能看清，近景底边在字幕区上面，地面是积木而不是空底。
4. `render --crf 18`。不要加 `--no-eval`，除非这版明确还不能交。
5. 读 `*.eval.json`。有失败就改库或分镜，再渲，再评估。渲染日志里的 fps 不能代替评估。
6. 静音看一遍（见 [quality.md](quality.md)）。技术评估通过之后才做这一步。
7. 主人点头、版权没问题，才算交付。评估不会替这两件事签字。

## 素材

新东西进 `src/library/catalog.ts`，用现有的 kind，让规则分镜按关键词选用。远景用重复的板和少量砖块，不要为一条片子做一套唯一的城。地面、树、花、路、远处的房子都是可复用的件，摆放是场景的纯函数。

`node dist/cli.js library` 列出现在能用的件。计数规则在 [library.md](library.md)。

## 自动化和人

自动的：规则分镜、镜头约束、`eval` 的技术门、同一命令的确定性渲染、0 token 的默认路径。

人决定的：这句 `change` 静音看是否成立、版权（不要官方角色、套装或游戏资产）、主人是否接受这一版。

工艺标准的全文在 [quality.md](quality.md)。
