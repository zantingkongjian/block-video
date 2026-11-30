import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseStoryboard } from "../src/schema.js";
import { packageRoot } from "../src/root.js";

test("example storyboards match the schema", () => {
  const dir = path.join(packageRoot(), "examples");
  const files = readdirSync(dir).filter((f) => f.endsWith(".storyboard.json"));
  assert.ok(files.length >= 4);
  for (const file of files) {
    const json = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    const board = parseStoryboard(json);
    assert.equal(board.v, 1);
    assert.ok(board.shots.length >= 1);
    for (const shot of board.shots) assert.ok(shot.say.length > 0);
  }
});

test("schema rejects a shot with no narration", () => {
  assert.throws(() => parseStoryboard({ v: 1, shots: [{ scene: { props: [] } }] }));
});
