import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseStoryboard } from "../src/schema.js";
import { normalizeScript, planWithRules } from "../src/planner/rules.js";
import { stanceFootDrift } from "../src/library/gait.js";
import { countTokens } from "../src/library/tokens.js";
import { evaluateScene } from "../src/eval/scene.js";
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
  assert.ok(board.shots.some((shot) => (shot.scene.props ?? []).some((prop) => prop.asset === "cottage")));
});

test("a short walk script composes one scene from other library assets", () => {
  const text = readFileSync(path.join(packageRoot(), "examples", "dusk.txt"), "utf8");
  const board = planWithRules(text);
  parseStoryboard(board);
  assert.equal(board.shots.length, 1);
  assert.equal(board.theme, "dusk");
  assert.equal(board.shots[0].scene.animation, "play");
  const props = board.shots[0].scene.props ?? [];
  const ids = props.map((prop) => prop.asset);
  for (const id of ["baseplate", "tower-keep", "oak", "lane", "minifig"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(!ids.includes("cottage"));
  const figure = props.find((prop) => prop.asset === "minifig");
  const at = figure?.at ?? [];
  const to = figure?.to ?? [];
  const dist = Math.hypot((to[0] ?? 0) - (at[0] ?? 0), (to[1] ?? 0) - (at[1] ?? 0));
  assert.ok(dist >= 3, `walk ${dist}`);
  const checks = evaluateScene(board).filter((item) => item.status === "fail");
  assert.deepEqual(checks.map((item) => item.id), []);
});

test("stance foot stays planted and cl100k counts a real token", () => {
  assert.ok(stanceFootDrift(4.5) < 1e-6, String(stanceFootDrift(4.5)));
  assert.equal(countTokens("hello"), 1);
});
