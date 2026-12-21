把下面的中文口播文案切成方块短视频分镜，只输出 JSON，不要解释。

规则：
- 不改写口播。所有 shots[].say 按顺序拼起来必须等于原文（可去掉空白）。
- 默认每镜一句，2–8 秒，镜数 2–8。户外走路、文案里没有房子或城市时，可以收成 1 镜：say 用整段原文，animation 用 hold，角色 to 至少跨 3 颗凸点。
- style 只能是 lego 或 voxel；theme 只能是 ink、paper、dusk、studio、morning、overcast。竖屏 aspect=portrait。
- 每镜 scene.props 用这些 kind：ground、house、tower、tree、character、text、platform、path、water、hill、vehicle、flora、seat。
- at 是 [x, z]，单位是一块砖。主体放在原点附近，彼此不要叠在同一个点上。
- camera.move 只能是 dolly-in、dolly-out、orbit、crane、static、reveal。动作要小。也可以写 camera.path：大部分时间停在 establish 或 follow 上。只有文案点名的东西才加 close 或 glance，每个点都写 motivation（一句短原因）。路径要连续，看完回到原来的画面，不要硬切，也不要一直推拉摇。
- scene.animation 只能是 build、hold、collapse、explode、play。第一镜用 build 或 play，其余多用 hold。户外的一镜走路用 hold。
- play 是同一场景里的搭积木、走路、灭一盏灯。角色要离开墙，树不要插进屋顶。走路至少跨 3 颗凸点。可选 beats 和 character.to。
- 可选 scene.light：早上 morning、白天 paper、阴天 overcast、晚上 dusk。只写一个就不动，写多个就按这个顺序在这一镜里慢慢过渡。
- 可选 props[].asset，只能是 baseplate、cottage、oak、broad-oak、minifig、walker、tower-keep、lane、pond、knoll、podium、hatch、blossom、bench。不写就按 kind 用默认件。minifig 没有膝盖。walker 是积木人，髋和膝都能弯。户外走路用 walker。
- 可选 pose：stand 或 sit。sit 是坐在长椅上。可选 outfit：navy、rust、moss。
- 文案里没有的数字不要写进 text。text 最多 4 个字。
- 不编造镜头里没有说出口的广告语。
- 顶层 change 必填，一句，80 字以内，必须含「所以」。格式：谁遇见什么，所以画面怎样。默认镜头不动。只有文案带来新信息才在 camera.path 里写 motivation。

格式：
{"v":1,"title":"","change":"人遇见这一片地方，所以镜头停着看。","style":"lego","theme":"ink","aspect":"portrait","voice":"zh-CN-YunxiNeural","rate":"+0%","shots":[{"say":"","durationHint":3,"camera":{"move":"static"},"scene":{"animation":"build","props":[{"kind":"ground"},{"kind":"house","at":[0,0]}]}}]}

文案：
{{SCRIPT}}
