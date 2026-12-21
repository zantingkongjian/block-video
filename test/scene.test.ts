import assert from "node:assert/strict";
import test from "node:test";
import { ASSETS } from "../src/library/catalog.js";
import { expandScene } from "../src/scene/expand.js";
import { ldrawToBlocks, parseLDrawLines } from "../src/scene/ldraw.js";
import { CAMERA_LIMITS, cameraPose, cameraStep, framingFromBlocks, liveSubjectBounds, pathPose, projectBounds } from "../src/scene/camera.js";
import { planWithRules } from "../src/planner/rules.js";
import { placement } from "../src/scene/anim.js";
import { groupCues, renderAss, subtitleInsets } from "../src/audio/subtitles.js";
import { isGlyphPixel } from "../src/eval/media.js";
import type { Beats, Block } from "../src/types.js";

test("catalog lists primitives and kits, and does not count recolors", () => {
  const ids = new Set(ASSETS.map((asset) => asset.id));
  assert.equal(ids.size, ASSETS.length);
  const primitives = ASSETS.filter((asset) => asset.layer === "primitive").length;
  const kits = ASSETS.filter((asset) => asset.layer === "kit").length;
  assert.ok(primitives >= 30, String(primitives));
  assert.ok(kits >= 20, String(kits));
  assert.equal(primitives + kits, ASSETS.length);
  assert.ok(ASSETS.some((asset) => asset.id === "shed" && asset.layer === "kit"));
  assert.ok(!ASSETS.some((asset) => asset.id === "navy" || asset.id === "rust"));
});

test("catalog kits placed as props render as bricks, not as a podium", () => {
  const scene = expandScene({
    props: [
      { kind: "ground", asset: "baseplate" },
      { kind: "platform", asset: "crate", at: [1.6, 1.2] },
      { kind: "platform", asset: "lamp-post", at: [-4.2, 2.4] },
    ],
  }, "lego", "paper", 2);
  assert.ok(scene.blocks.some((block) => block.tag === "kit"));
  assert.ok(!scene.blocks.some((block) => block.tag === "platform"));
});

test("lego house expands to studded bricks inside a sane bound", () => {
  const a = expandScene({
    animation: "build",
    props: [{ kind: "ground" }, { kind: "house", at: [0, 0] }, { kind: "tree", at: [6, 1] }, { kind: "character", at: [-2, 4] }],
  }, "lego", "ink", 3);
  const b = expandScene({
    animation: "build",
    props: [{ kind: "ground" }, { kind: "house", at: [0, 0] }, { kind: "tree", at: [6, 1] }, { kind: "character", at: [-2, 4] }],
  }, "lego", "ink", 3);
  assert.deepEqual(a.blocks.map(sig), b.blocks.map(sig));
  assert.ok(a.blocks.length > 30 && a.blocks.length < 1600);
  assert.ok(a.blocks.some((block) => block.tag === "ground" && Math.abs(block.x) > 40), "ground reaches past the stage");
  assert.ok(a.blocks.some((block) => block.tag === "scenery"), "a neighborhood ring is instanced");
  assert.ok(a.blocks.every((block) => block.w > 0 && block.h > 0 && block.d > 0));
  assert.ok(a.blocks.some((block) => block.shape === "studded" && block.w >= 2));
});

test("voxel scenes use unit cubes and crisp kinds", () => {
  const scene = expandScene({
    props: [{ kind: "ground", size: 0.6 }, { kind: "house" }, { kind: "tower", height: 5 }],
  }, "voxel", "dusk", 1);
  assert.ok(scene.blocks.some((b) => b.voxel === "grass"));
  assert.ok(scene.blocks.some((b) => b.voxel === "plank" || b.voxel === "stone"));
  assert.ok(scene.blocks.every((b) => b.shape === "box"));
});

test("ldraw text maps known parts to centred bricks", () => {
  const text = "1 4 0 -12 0 1 0 0 0 1 0 0 0 1 3001.dat\n1 14 0 -36 20 0 0 1 0 1 0 -1 0 0 3003.dat\n";
  assert.equal(parseLDrawLines(text).length, 2);
  const blocks = ldrawToBlocks(text);
  assert.equal(blocks.length, 2);
  const brick = blocks[0];
  assert.equal(brick.w * brick.d, 8);
  assert.equal(brick.color, "#c91a09");
  assert.ok(Math.abs(brick.y - 0.6) < 1e-6);
  const turned = blocks[1];
  assert.ok(turned.w === 2 && turned.d === 2);
});

test("camera and build animation are pure functions of time", () => {
  const scene = expandScene({ props: [{ kind: "house" }] }, "lego", "ink", 1);
  const framing = framingFromBlocks(scene.blocks, 1080 / 1920);
  const a = cameraPose(framing, "orbit", 0, 4, { orbitDeg: 12 });
  const b = cameraPose(framing, "orbit", 0, 4, { orbitDeg: 12 });
  const c = cameraPose(framing, "orbit", 4, 4, { orbitDeg: 12 });
  assert.deepEqual(a, b);
  assert.notEqual(a.px.toFixed(3), c.px.toFixed(3));
  const near = cameraPose(framing, "dolly-in", 0, 4);
  const far = cameraPose(framing, "dolly-in", 4, 4);
  const d0 = Math.hypot(near.px - near.tx, near.pz - near.tz);
  const d1 = Math.hypot(far.px - far.tx, far.pz - far.tz);
  assert.ok(d1 < d0);
  const block = scene.blocks.find((item) => item.tag === "house" && item.order > scene.blocks.length * 0.8) as Block;
  const hidden = placement(block, scene.blocks.length, 0, 4, "build", { x: 0, z: 0 });
  const shown = placement(block, scene.blocks.length, 4, 4, "build", { x: 0, z: 0 });
  assert.equal(hidden.visible, false);
  assert.equal(shown.visible, true);
  const held = placement(block, scene.blocks.length, 0, 4, "hold", { x: 0, z: 0 });
  assert.equal(held.visible, true);
});

test("story play builds in courses, walks clear of the walls, and keeps the tree off the roof", () => {
  const beats: Beats = {
    build: [0.07, 0.37],
    walk: [0.46, 0.66],
    lightsOn: [0.34, 0.435],
    lightsOut: [0.74, 0.88],
  };
  const scene = expandScene({
    animation: "play",
    beats,
    props: [
      { kind: "ground" },
      { kind: "house", at: [0, 0] },
      { kind: "tree", at: [8, -1] },
      { kind: "character", at: [-5, 5.05], to: [-0.5, 4.95] },
    ],
  }, "lego", "ink", 3);
  const house = scene.blocks.filter((block) => block.tag === "house");
  const roof = scene.blocks.filter((block) => block.tag === "roof");
  const tree = scene.blocks.filter((block) => block.tag === "tree");
  const figure = scene.blocks.filter((block) => block.tag === "character");
  assert.ok(house.length > 20 && house.length < 400);
  assert.ok(roof.length > 30);
  assert.ok(roof.every((block) => block.w <= 2 && block.d <= 1));
  assert.ok(house.every((block) => block.w <= 2 && block.d <= 1));
  assert.ok(house.some((block) => !block.transparent && block.w >= 2 && block.h > 0.8));
  assert.equal(house.filter((block) => block.lamp === "fade").length, 1);
  assert.ok(new Set(house.map((block) => block.delay?.toFixed(3))).size > 4);
  for (const a of house) for (const b of tree) assert.equal(overlaps(a, b), false);
  const dur = 9.7;
  const roofTile = roof.find((block) => block.y > 6) as Block;
  assert.equal(placement(roofTile, roof.length, 0.2, dur, "play", { x: 0, z: 0 }, beats).visible, false);
  assert.equal(placement(roofTile, roof.length, dur, dur, "play", { x: 0, z: 0 }, beats).visible, true);
  const midBuild = roof.map((block) => placement(block, roof.length, dur * 0.22, dur, "play", { x: 0, z: 0 }, beats).visible);
  assert.ok(midBuild.some(Boolean) && midBuild.some((visible) => !visible));
  const torso = figure.find((block) => block.rig === "body" && block.h > 0.8) as Block;
  const leg = figure.find((block) => block.rig === "leg") as Block;
  const standing = placement(torso, 1, 0.3, dur, "play", { x: 0, z: 0 }, beats);
  const arrived = placement(torso, 1, dur * 0.8, dur, "play", { x: 0, z: 0 }, beats);
  assert.equal(standing.visible, true);
  assert.ok(Math.hypot(arrived.x - standing.x, arrived.z - standing.z) > 3);
  assert.ok(Math.abs(arrived.x - (torso.goalX ?? 0)) < 0.08);
  assert.ok(Math.abs(arrived.z - (torso.goalZ ?? 0)) < 0.08);
  let peak = 0;
  const walls = house.filter((block) => block.y > 0.8);
  for (let i = 0; i <= 16; i++) {
    const t = (dur * 0.46) + ((dur * 0.2) * i) / 16;
    peak = Math.max(peak, Math.abs(placement(leg, 1, t, dur, "play", { x: 0, z: 0 }, beats).rx));
    for (const part of figure) {
      const pose = placement(part, 1, t, dur, "play", { x: 0, z: 0 }, beats);
      const moved = { ...part, x: pose.x, y: pose.y, z: pose.z };
      for (const wall of walls) assert.equal(overlaps(moved, wall), false);
    }
  }
  assert.ok(peak > 0.2, `walk swing ${peak}`);
  const crowded = expandScene({
    props: [{ kind: "house", at: [0, 0] }, { kind: "tree", at: [6, 1] }, { kind: "character", at: [-2, 4] }],
  }, "lego", "ink", 1);
  const walls2 = crowded.blocks.filter((block) => block.tag === "house");
  const leaves = crowded.blocks.filter((block) => block.tag === "tree");
  for (const a of walls2) for (const b of leaves) assert.equal(overlaps(a, b), false);
  const body = crowded.blocks.find((block) => block.tag === "character" && block.rig === "body" && block.h > 0.8) as Block;
  assert.ok((body.rootZ ?? 0) >= 4.5);
});

test("reveal camera moves smoothly inward", () => {
  const scene = expandScene({ props: [{ kind: "house" }, { kind: "tree", at: [8, -1] }] }, "lego", "ink", 1);
  const framing = framingFromBlocks(scene.blocks, 1080 / 1920);
  let prev = cameraPose(framing, "reveal", 0, 10);
  const startD = Math.hypot(prev.px - prev.tx, prev.py - prev.ty, prev.pz - prev.tz);
  for (let i = 1; i <= 10; i++) {
    const pose = cameraPose(framing, "reveal", i, 10);
    const step = Math.hypot(pose.px - prev.px, pose.py - prev.py, pose.pz - prev.pz);
    assert.ok(step < 4, `camera step ${step}`);
    prev = pose;
  }
  const endD = Math.hypot(prev.px - prev.tx, prev.py - prev.ty, prev.pz - prev.tz);
  assert.ok(endD < startD);
});

test("a walk camera holds, glances for a reason, and does not jump", () => {
  const board = planWithRules("旁边有什么声音，听一听就行。也许是车开过去，也许是有人在说话。眼前要是有阳光，有大树，有花草，看一眼。阴天也能走，不一定非要天气很好才出门。早上走也行，晚上走也行，饭后走走也行。");
  const shot = board.shots[0];
  const path = shot.camera?.path ?? [];
  assert.ok(path.every((beat) => (beat.motivation ?? "").length >= 2));
  assert.ok(path.some((beat) => beat.move === "glance" && beat.subject === "car"));
  assert.ok(path.some((beat) => beat.move === "close" && beat.subject === "sitter"));
  assert.ok(!path.some((beat) => beat.subject === "knee"));
  const blocks = expandScene(shot.scene, "lego", board.theme ?? "paper", board.seed ?? 1).blocks;
  assert.ok(!blocks.some((block) => block.tag === "scenery"), "default walk stays on one plate");
  assert.ok(blocks.filter((block) => block.tag === "ground").every((block) => Math.abs(block.x) + block.w / 2 < 16));
  const dur = shot.durationHint ?? 8;
  const aspect = 1080 / 1920;
  const sitter = path.find((beat) => beat.subject === "sitter");
  assert.ok(sitter);
  const pose = pathPose(blocks, path, sitter.at * dur, dur, aspect, "hold", shot.scene.beats);
  const box = liveSubjectBounds(blocks, "sitter", sitter.at * dur, dur, "hold", shot.scene.beats);
  const view = projectBounds(pose, box, aspect);
  const bottom = (view.minY + 1) / 2;
  assert.ok(view.height >= CAMERA_LIMITS.closeFraction && view.height <= CAMERA_LIMITS.closeMaxFraction, `sitter height ${view.height}`);
  assert.ok(bottom >= CAMERA_LIMITS.subtitleBand, `sitter bottom ${bottom}`);
  assert.ok(view.maxY <= 1.02 && view.minX >= -1.02 && view.maxX <= 1.02);
  let prev = pathPose(blocks, path, 0, dur, aspect, "hold", shot.scene.beats);
  let moving = 0;
  const frames = Math.round(dur * 30);
  for (let i = 1; i <= frames; i++) {
    const next = pathPose(blocks, path, (dur * i) / frames, dur, aspect, "hold", shot.scene.beats);
    const step = cameraStep(prev, next);
    if (step.move > CAMERA_LIMITS.movingStep) moving += 1;
    assert.ok(step.move <= CAMERA_LIMITS.stepStuds, `step ${step.move}`);
    assert.ok(step.turn <= CAMERA_LIMITS.turnRad, `turn ${step.turn}`);
    prev = next;
  }
  assert.ok(moving / frames <= CAMERA_LIMITS.movingFrameShare, `moving ${moving / frames}`);
});

test("a lit baseplate is not counted as a subtitle glyph", () => {
  assert.equal(isGlyphPixel(240, 240, 238), true);
  assert.equal(isGlyphPixel(195, 190, 178), false);
  assert.equal(isGlyphPixel(160, 160, 160), false);
});

test("portrait subtitles sit above the short-video bottom chrome", () => {
  const insets = subtitleInsets(1080, 1920);
  assert.ok(insets.marginV >= 400, `marginV ${insets.marginV}`);
  const ass = renderAss([{ start: 0, end: 1, text: "他走到门口停下。" }], 1080, 1920, "Noto Sans SC");
  assert.ok(ass.includes(`,${insets.marginV},1`));
});

test("subtitles stay within 14 characters", () => {
  const cues = groupCues([
    { w: "天黑了，", s: 0.1, e: 0.8 },
    { w: "小屋还亮着灯。", s: 0.8, e: 2.2 },
    { w: "他在树下停住了。", s: 3, e: 4.4 },
  ]);
  assert.ok(cues.length >= 2);
  for (const cue of cues) assert.ok([...cue.text].length <= 14, cue.text);
  assert.ok(cues[0].end <= cues[1].start + 0.001);
});

function overlaps(a: Block, b: Block): boolean {
  const gap = 0.08;
  return Math.abs(a.x - b.x) * 2 < a.w + b.w - gap
    && Math.abs(a.y - b.y) * 2 < a.h + b.h - gap
    && Math.abs(a.z - b.z) * 2 < a.d + b.d - gap;
}

function sig(block: Block): string {
  return [block.x, block.y, block.z, block.w, block.h, block.d, block.color, block.order].join(",");
}
