import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseStoryboard } from "../src/schema.js";
import { normalizeScript, planWithRules } from "../src/planner/rules.js";
import { kneeFlexRange, rigidSole, sitPose, stanceFootDrift, swingFootClearance, swingSoleMin } from "../src/library/gait.js";
import { WALKER } from "../src/library/catalog.js";
import { skyBlend, vehicleProgress } from "../src/scene/anim.js";
import { strollLight } from "../src/library/compose.js";
import { countTokens } from "../src/library/tokens.js";
import { evaluateScene } from "../src/eval/scene.js";
import { judgeChange } from "../src/eval/run.js";
import { packageRoot } from "../src/root.js";

test("rule planner keeps the script and emits a valid storyboard", () => {
  const text = readFileSync(path.join(packageRoot(), "examples", "focus.txt"), "utf8");
  const board = planWithRules(text);
  parseStoryboard(board);
  const joined = normalizeScript(board.shots.map((s) => s.say).join(""));
  assert.equal(joined, normalizeScript(text));
  assert.ok((board.change ?? "").includes("所以"), board.change);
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

test("an open walk longer than three sentences stays one continuous lane", () => {
  const text = readFileSync(path.join(packageRoot(), "examples", "zanting-walk.txt"), "utf8");
  const board = planWithRules(text);
  parseStoryboard(board);
  assert.equal(normalizeScript(board.shots.map((shot) => shot.say).join("")), normalizeScript(text));
  assert.equal(board.shots.length, 1);
  assert.equal(board.theme, "paper");
  assert.equal(board.shots[0].scene.animation, "hold");
  assert.deepEqual(board.shots[0].scene.light, ["morning", "paper", "overcast", "dusk"]);
  const props = board.shots[0].scene.props ?? [];
  const ids = props.map((prop) => prop.asset);
  for (const id of ["baseplate", "lane", "broad-oak", "blossom", "bench", "walker", "hatch"]) {
    assert.ok(ids.includes(id), id);
  }
  assert.equal(ids.filter((id) => id === "walker").length, 2);
  assert.ok(!ids.includes("minifig"));
  assert.ok(!ids.includes("podium"));
  assert.ok(!ids.includes("cottage"));
  const walker = props.find((prop) => prop.asset === "walker" && prop.to);
  const at = walker?.at ?? [];
  const to = walker?.to ?? [];
  const dist = Math.hypot((to[0] ?? 0) - (at[0] ?? 0), (to[1] ?? 0) - (at[1] ?? 0));
  assert.ok(dist >= 3, `walk ${dist}`);
  assert.equal(walker?.outfit, "navy");
  const listener = props.find((prop) => prop.asset === "walker" && !prop.to);
  assert.equal(listener?.pose, "sit");
  assert.equal(listener?.outfit, "rust");
  const fails = evaluateScene(board).filter((item) => item.status === "fail");
  assert.deepEqual(fails.map((item) => `${item.id} ${item.detail}`), []);
});

test("open-walk keywords are generic and a built scene stays sentence by sentence", () => {
  const outdoor = "出了门就走。路边有车开过。看见大树和花。阴天也要再走一段。";
  const board = planWithRules(outdoor);
  parseStoryboard(board);
  assert.equal(board.shots.length, 1);
  assert.equal(board.theme, "overcast");
  assert.deepEqual(strollLight(outdoor).light, ["overcast"]);
  const ids = (board.shots[0].scene.props ?? []).map((prop) => prop.asset);
  assert.ok(ids.includes("hatch"));
  assert.ok(ids.includes("broad-oak"));
  assert.ok(ids.includes("blossom"));
  assert.ok(!ids.includes("bench"));
  assert.equal(ids.filter((id) => id === "walker").length, 1);
  assert.equal(board.shots[0].scene.props?.find((prop) => prop.asset === "walker")?.pose, "stand");
  const city = readFileSync(path.join(packageRoot(), "examples", "focus.txt"), "utf8");
  const built = planWithRules(city);
  assert.ok(built.shots.length >= 3);
  assert.equal(built.shots[0].scene.animation, "build");
  for (const shot of built.shots) {
    const path = shot.camera?.path ?? [];
    assert.ok(path.length >= 2);
    assert.ok(path.every((beat) => (beat.motivation ?? "").length >= 2));
  }
  assert.ok(built.shots.some((shot) => shot.camera?.path?.some((beat) => beat.move === "glance" || beat.move === "close")));
});

test("a plan without a change sentence fails the craft check", () => {
  const board = planWithRules("黄昏了。路边的塔亮着一扇窗。他沿着路走到树下，停下。");
  assert.equal(judgeChange(board).status, "pass");
  assert.equal(judgeChange({ ...board, change: "" }).status, "fail");
  assert.equal(judgeChange({ ...board, change: "好看" }).status, "fail");
});

test("sky blend and a passing car are pure functions of time", () => {
  assert.deepEqual(skyBlend(1, 0.5, 10), { index: 0, next: 0, blend: 0 });
  assert.equal(skyBlend(4, 0, 10).blend, 0);
  const end = skyBlend(4, 10, 10);
  assert.equal(end.index, 2);
  assert.equal(end.next, 3);
  assert.equal(end.blend, 1);
  assert.equal(vehicleProgress(0, 10), 0);
  assert.equal(vehicleProgress(10, 10), 1);
  assert.ok(vehicleProgress(3, 10) > 0 && vehicleProgress(3, 10) < 1);
});

test("stance foot stays planted and cl100k counts a real token", () => {
  assert.ok(stanceFootDrift(4.5) < 1e-6, String(stanceFootDrift(4.5)));
  assert.ok(stanceFootDrift(5.55, WALKER) < 1e-6, String(stanceFootDrift(5.55, WALKER)));
  assert.equal(countTokens("hello"), 1);
});

test("an articulated knee lifts the swing foot and a sit pose puts the hip on the seat", () => {
  const clearance = swingFootClearance(5.55);
  assert.ok(clearance >= 0.15 && clearance <= 0.45, `clearance ${clearance}`);
  assert.ok(swingSoleMin(5.55) >= -0.02, `sole ${swingSoleMin(5.55)}`);
  assert.ok(kneeFlexRange(5.55) >= 0.4, `knee ${kneeFlexRange(5.55)}`);
  for (const theta of [0, 0.2, 0.45, 0.7]) {
    assert.ok(Math.abs(rigidSole(theta)) < 1e-6, `rigid ${theta} ${rigidSole(theta)}`);
  }
  const sit = sitPose();
  const standing = WALKER.foot + WALKER.thigh + WALKER.shin;
  assert.ok(sit.hipY < standing - 0.2, `hip ${sit.hipY}`);
  assert.ok(sit.hipY > 0.5);
  assert.ok(sit.knee > 1);
  assert.ok(Math.abs(sit.soleY) < 1e-6, `sit sole ${sit.soleY}`);
});
