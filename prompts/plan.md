Turn the narration below into a brick short-video storyboard. Output JSON only.

Rules:
- Do not rewrite the narration. shots[].say joined in order must equal the original script (whitespace may differ).
- Chinese or English input is allowed. Keep the original language in say, title, and change.
- Default is one sentence per shot, 2–8 seconds. A short walk may be one play shot. An outdoor walk with no house or city may be one hold shot: say is the full script, and the walking figure travels at least 3 studs.
- Keep every sentence. If there are more than 16 sentences, pack neighboring sentences. Do not drop copy.
- style is lego or voxel. theme is ink, paper, dusk, studio, morning, or overcast. Default aspect=portrait.
- scene.props kinds: ground, house, tower, tree, character, text, platform, path, water, hill, vehicle, flora, seat.
- at is [x, z] in studs. Keep subjects near the origin and off the same point.
- camera.move is dolly-in, dolly-out, orbit, crane, static, or reveal. Prefer camera.path: hold on establish or follow. Add close or glance only when the copy names something, and write motivation on every beat. No hard cuts, no constant push-pull.
- scene.animation is build, hold, collapse, explode, or play. First shot may build or play. Later shots usually hold. A one-shot outdoor walk uses hold.
- play builds, walks, and turns off one lamp in the same scene. Keep the figure out of the walls and the tree off the roof. Walk at least 3 studs. Optional beats and character.to.
- Optional scene.light: morning, paper, overcast, dusk. One value holds. Several values blend in that order.
- Optional props[].asset: baseplate, cottage, oak, broad-oak, minifig, walker, tower-keep, lane, pond, knoll, podium, hatch, blossom, bench, crate, lamp-post, signpost, and the other catalog kits. Outdoor walks use walker.
- Optional pose: stand or sit. Optional outfit: navy, rust, moss.
- Do not invent numbers that are not in the copy. text is at most 8 characters.
- Do not invent ad slogans.
- Use the podium only for product / camera / launch copy. Essays, walks, desk scenes, coffee, parks, cities, and abstract steps should use the matching catalog pieces on one baseplate. Do not pack a dense neighborhood.
- Top-level change is required, one sentence, at most 80 characters. Chinese must include 所以. English must include so or therefore. Shape: who meets what, so what the picture does. The camera holds by default.

Format:
{"v":1,"title":"","change":"The viewer meets this brick scene, so the camera holds.","style":"lego","theme":"ink","aspect":"portrait","voice":"zh-CN-YunxiNeural","rate":"+0%","shots":[{"say":"","durationHint":3,"camera":{"move":"static"},"scene":{"animation":"build","props":[{"kind":"ground"},{"kind":"house","at":[0,0]}]}}]}

Script:
{{SCRIPT}}
