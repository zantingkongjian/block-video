import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseStoryboard } from "../src/schema.js";
import { normalizeScript, planWithRules } from "../src/planner/rules.js";
import { packageRoot } from "../src/root.js";

test("rule planner keeps the script and emits a valid storyboard", () => {
  const text = readFileSync(path.join(packageRoot(), "examples", "focus.txt"), "utf8");
  const board = planWithRules(text);
  parseStoryboard(board);
  const joined = normalizeScript(board.shots.map((s) => s.say).join(""));
  assert.equal(joined, normalizeScript(text));
  assert.ok(board.shots.length >= 3);
  assert.equal(board.shots[0].scene.animation, "build");
  const kinds = board.shots.flatMap((s) => (s.scene.props ?? []).map((p) => p.kind));
  for (const kind of ["house", "tree", "character", "tower", "path"]) {
    assert.ok(kinds.includes(kind as never), kind);
  }
});
