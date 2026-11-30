import assert from "node:assert/strict";
import test from "node:test";
import { loadStoryboard } from "../src/schema.js";
import { openRenderer } from "../src/render/capture.js";
import { packageRoot } from "../src/root.js";
import path from "node:path";

test("two frames at the same time match, and a later time differs", { timeout: 180000 }, async () => {
  const board = loadStoryboard(path.join(packageRoot(), "examples", "smoke.storyboard.json"));
  const session = await openRenderer({
    style: board.style ?? "lego",
    theme: board.theme ?? "ink",
    shots: board.shots.map((shot) => ({ scene: shot.scene, camera: shot.camera ?? {} })),
    width: 360,
    height: 640,
    seed: 1,
    quality: "draft",
  });
  try {
    const dur = board.shots[0].durationHint ?? 2;
    await session.frame(0, 0.8, dur);
    const a = await session.frame(0, 0.8, dur);
    const b = await session.frame(0, 0.8, dur);
    const c = await session.frame(0, 0.15, dur);
    assert.equal(a.checksum, b.checksum);
    assert.ok(a.variance > 8, `flat frame variance ${a.variance}`);
    assert.notEqual(a.checksum, c.checksum);
    assert.ok(a.jpeg.length > 4000);
  } finally {
    await session.close();
  }
});
