import assert from "node:assert/strict";
import test from "node:test";
import { expandScene } from "../src/scene/expand.js";
import { ldrawToBlocks, parseLDrawLines } from "../src/scene/ldraw.js";
import { cameraPose, framingFromBlocks } from "../src/scene/camera.js";
import { placement } from "../src/scene/anim.js";
import { groupCues } from "../src/audio/subtitles.js";
import type { Block } from "../src/types.js";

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
  assert.ok(a.blocks.length > 30 && a.blocks.length < 800);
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

function sig(block: Block): string {
  return [block.x, block.y, block.z, block.w, block.h, block.d, block.color, block.order].join(",");
}
