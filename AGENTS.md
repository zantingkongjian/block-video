# 你是这个库的客户

不要依赖某一次聊天、某个 bot skill，或只对一个模型写的提示。换模型之后，只读这个仓库。

按这个顺序读，然后照着做：

1. [README.md](README.md) or [README.zh-CN.md](README.zh-CN.md)：怎么构建，CLI 有哪些命令。默认规则分镜不需要 API key。本地演示用 `--no-tts`。
2. [docs/workflow.md](docs/workflow.md)：从定稿文案到可交付成片的步骤，以及什么是自动的、什么必须人点头。
3. [docs/quality.md](docs/quality.md)：一句变化、默认不动的镜头、动机、留白、静音测试、看得清的近景。不要用「电影感」当通过条件。
4. `prompts/plan.md`：只有在明确使用 `--planner llm` 时才需要。模型只能交 storyboard JSON。
5. `src/library/catalog.ts`、[docs/library.md](docs/library.md) 和 `node dist/cli.js library`：能用的积木件，以及什么算一件。

同一条文案、同一条 `node dist/cli.js` 命令，规则分镜结果必须稳定。不要为了通过评估去放宽镜头裁切。评估失败就不是成品。
