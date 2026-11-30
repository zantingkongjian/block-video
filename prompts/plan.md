把下面的中文口播文案切成方块短视频分镜，只输出 JSON，不要解释。

规则：
- 不改写口播。所有 shots[].say 按顺序拼起来必须等于原文（可去掉空白）。
- 每镜一句，2–8 秒。镜数 2–8。
- style 只能是 lego 或 voxel；theme 只能是 ink、paper、dusk、studio。竖屏 aspect=portrait。
- 每镜 scene.props 用这些 kind：ground、house、tower、tree、character、text、platform、path、water、hill。
- at 是 [x, z]，单位是一块砖。主体放在原点附近，彼此不要叠在同一个点上。
- camera.move 只能是 dolly-in、dolly-out、orbit、crane、static。动作要小。
- scene.animation 只能是 build、hold、collapse、explode。第一镜用 build，其余多用 hold。
- 文案里没有的数字不要写进 text。text 最多 4 个字。
- 不编造镜头里没有说出口的广告语。

格式：
{"v":1,"title":"","style":"lego","theme":"ink","aspect":"portrait","voice":"zh-CN-YunxiNeural","rate":"+0%","shots":[{"say":"","durationHint":3,"camera":{"move":"orbit"},"scene":{"animation":"build","props":[{"kind":"ground"},{"kind":"house","at":[0,0]}]}}]}

文案：
{{SCRIPT}}
