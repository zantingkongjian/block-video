import { expandScene } from "../scene/expand.js";
import { lightLevels, placement, resolveBeats, walkWindow } from "../scene/anim.js";
import { CAMERA_LIMITS, cameraStep, liveSubjectBounds, pathPose, projectBounds } from "../scene/camera.js";
import { WALKER } from "../library/catalog.js";
import { kneeFlexRange, midSwingRaw, stanceFootDrift, swingFootClearance, swingSoleMin } from "../library/gait.js";
import type { Block, Storyboard } from "../types.js";
import { THRESHOLDS } from "./thresholds.js";
import type { Check } from "./types.js";

function overlap(a: Block, b: Block, gap = 0.08): boolean {
  const aw = Math.max(a.w, a.d);
  const bw = Math.max(b.w, b.d);
  return Math.abs(a.x - b.x) * 2 < aw + bw - gap
    && Math.abs(a.y - b.y) * 2 < a.h + b.h - gap
    && Math.abs(a.z - b.z) * 2 < a.d + b.d - gap;
}

function check(id: string, ok: boolean, detail: string, extra?: Partial<Check>): Check {
  return { id, category: "stability", status: ok ? "pass" : "fail", detail, ...extra };
}

/** Geometry and timeline checks. They use the same placement and lamp functions as the renderer. */
export function evaluateScene(board: Storyboard): Check[] {
  const checks: Check[] = [];
  const style = board.style ?? "lego";
  const theme = board.theme ?? "ink";
  board.shots.forEach((shot, index) => {
    const dur = shot.durationHint ?? 4;
    let scene;
    try {
      scene = expandScene(shot.scene, style, theme, (board.seed ?? 1) + index * 17);
    } catch (err) {
      checks.push(check(`shot${index}.expand`, false, err instanceof Error ? err.message : String(err)));
      return;
    }
    const roof = scene.blocks.filter((block) => block.tag === "roof");
    const badRoof = roof.filter((block) => block.w > THRESHOLDS.roofMaxW || block.d > THRESHOLDS.roofMaxD);
    if (style === "lego" && roof.length) {
      checks.push(check(
        `shot${index}.roof-tiles`,
        badRoof.length === 0,
        badRoof.length ? `屋顶有 ${badRoof.length} 块大于 ${THRESHOLDS.roofMaxW}×${THRESHOLDS.roofMaxD}` : `屋顶 ${roof.length} 块，都不大于 ${THRESHOLDS.roofMaxW}×${THRESHOLDS.roofMaxD}`,
      ));
    }
    const tree = scene.blocks.filter((block) => block.tag === "tree");
    const solid = scene.blocks.filter((block) => block.tag === "house" || block.tag === "roof" || block.tag === "tower");
    let treeHits = 0;
    for (const a of tree) for (const b of solid) if (overlap(a, b)) treeHits += 1;
    if (tree.length && solid.length) {
      checks.push(check(`shot${index}.tree`, treeHits === 0, treeHits ? `树和建筑重叠 ${treeHits} 处` : "树没有插进屋子、屋顶或塔"));
    }
    const figure = scene.blocks.filter((block) => block.tag === "character");
    const walls = scene.blocks.filter((block) => (block.tag === "house" || block.tag === "roof" || block.tag === "tower") && block.y > 0.8);
    const mode = shot.scene.animation ?? "hold";
    const beats = resolveBeats(shot.scene.beats);
    if (figure.length && walls.length && (mode === "play" || mode === "hold")) {
      let hits = 0;
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const t = (dur * i) / steps;
        for (const part of figure) {
          const pose = placement(part, 1, t, dur, mode, { x: 0, z: 0 }, beats);
          const moved = { ...part, x: pose.x, y: pose.y, z: pose.z };
          for (const wall of walls) if (overlap(moved, wall)) hits += 1;
        }
      }
      checks.push(check(`shot${index}.clip`, hits === 0, hits ? `角色和墙重叠 ${hits} 次采样` : "角色没有穿墙"));
    }
    if (figure.length && (mode === "play" || mode === "hold")) {
      const body = figure.find((block) => block.rig === "body" && block.goalX !== undefined)
        ?? figure.find((block) => block.rig === "body" && block.h > 0.8)
        ?? figure[0];
      let hidden = 0;
      let maxJump = 0;
      let prev: { x: number; z: number } | null = null;
      const frames = Math.max(8, Math.round(dur * 30));
      for (let i = 0; i <= frames; i++) {
        const t = (dur * i) / frames;
        const pose = placement(body, 1, t, dur, mode, { x: 0, z: 0 }, beats);
        if (!pose.visible) hidden += 1;
        if (prev) maxJump = Math.max(maxJump, Math.hypot(pose.x - prev.x, pose.z - prev.z));
        prev = { x: pose.x, z: pose.z };
      }
      checks.push(check(`shot${index}.visible`, hidden === 0, hidden ? `角色有 ${hidden} 帧不可见` : "角色全程在"));
      checks.push(check(
        `shot${index}.jump`,
        maxJump <= THRESHOLDS.jumpStudsPerFrame,
        `单帧最大位移 ${maxJump.toFixed(3)} 凸点，上限 ${THRESHOLDS.jumpStudsPerFrame}`,
        { value: Number(maxJump.toFixed(4)) },
      ));
      const dx = (body.goalX ?? body.rootX ?? body.x) - (body.rootX ?? body.x);
      const dz = (body.goalZ ?? body.rootZ ?? body.z) - (body.rootZ ?? body.z);
      const dist = Math.hypot(dx, dz);
      if (body.goalX !== undefined) {
        checks.push(check(
          `shot${index}.walk-length`,
          dist >= THRESHOLDS.minWalkStuds,
          `走路 ${dist.toFixed(2)} 凸点，至少 ${THRESHOLDS.minWalkStuds}`,
          { value: Number(dist.toFixed(3)) },
        ));
        const articulated = figure.some((block) => block.rig === "foot");
        const drift = stanceFootDrift(dist, articulated ? WALKER : undefined);
        checks.push(check(
          `shot${index}.foot`,
          drift <= THRESHOLDS.footDriftStuds,
          `支撑脚在一步内的漂移 ${drift.toFixed(4)} 凸点，上限 ${THRESHOLDS.footDriftStuds}`,
          { value: Number(drift.toFixed(4)) },
        ));
        const [w0, w1] = walkWindow(mode, beats);
        const early = placement(body, 1, w0 * dur, dur, mode, { x: 0, z: 0 }, beats);
        const late = placement(body, 1, w1 * dur, dur, mode, { x: 0, z: 0 }, beats);
        const moved = Math.hypot(late.x - early.x, late.z - early.z);
        checks.push(check(
          `shot${index}.walk-happens`,
          moved > dist * 0.85,
          `走步窗口内移动 ${moved.toFixed(2)} / ${dist.toFixed(2)} 凸点`,
          { value: Number(moved.toFixed(3)) },
        ));
      }
      const feet = figure.filter((block) => block.rig === "foot" && block.goalX !== undefined);
      if (feet.length && body.goalX !== undefined) {
        const clearance = swingFootClearance(dist);
        const flexed = kneeFlexRange(dist);
        const lowest = swingSoleMin(dist);
        checks.push(check(
          `shot${index}.clearance`,
          clearance >= THRESHOLDS.footClearance && lowest >= -0.02,
          `摆动脚中段离地 ${clearance.toFixed(3)} 凸点，至少 ${THRESHOLDS.footClearance}；全程最低 ${lowest.toFixed(3)}`,
          { value: Number(clearance.toFixed(3)) },
        ));
        checks.push(check(
          `shot${index}.knee`,
          flexed >= THRESHOLDS.kneeFlexMin,
          `膝关节在一步内变化 ${flexed.toFixed(2)} 弧度，至少 ${THRESHOLDS.kneeFlexMin}`,
          { value: Number(flexed.toFixed(3)) },
        ));
        const [w0, w1] = walkWindow(mode, beats);
        const tMid = (w0 + midSwingRaw(dist) * (w1 - w0)) * dur;
        const rendered = feet.map((foot) => {
          const pose = placement(foot, 1, tMid, dur, mode, { x: 0, z: 0 }, beats);
          return pose.y - foot.h / 2;
        });
        const renderedClear = Math.max(...rendered);
        checks.push(check(
          `shot${index}.clearance-mesh`,
          Math.abs(renderedClear - clearance) < 0.05,
          `画面里摆动脚离地 ${renderedClear.toFixed(3)}，步态函数 ${clearance.toFixed(3)}`,
          { value: Number(renderedClear.toFixed(3)) },
        ));
      }
      const seated = figure.filter((block) => block.rig === "foot" && block.pose === "sit");
      if (seated.length) {
        const bottoms = seated.map((foot) => {
          const pose = placement(foot, 1, dur * 0.5, dur, mode, { x: 0, z: 0 }, beats);
          return pose.y - foot.h / 2;
        });
        const gap = Math.max(...bottoms.map((bottom) => Math.abs(bottom)));
        checks.push(check(
          `shot${index}.sit`,
          gap <= 0.05,
          `坐下时脚离地 ${bottoms.map((bottom) => bottom.toFixed(3)).join(" / ")} 凸点`,
          { value: Number(gap.toFixed(3)) },
        ));
      }
    }
    if (mode === "play" || mode === "build") {
      const built = scene.blocks.filter((block) => block.tag !== "ground" && block.tag !== "character" && block.tag !== "text");
      const hiddenEarly = built.filter((block) => !placement(block, built.length, dur * 0.02, dur, mode, { x: 0, z: 0 }, beats).visible).length;
      const hiddenLate = built.filter((block) => !placement(block, built.length, dur * 0.98, dur, mode, { x: 0, z: 0 }, beats).visible).length;
      checks.push(check(
        `shot${index}.build`,
        hiddenEarly > 0 && hiddenLate === 0,
        `开场未落地 ${hiddenEarly} 块，结束时仍藏着 ${hiddenLate} 块`,
      ));
    }
    const cameraPath = shot.camera?.path;
    if (cameraPath && cameraPath.length >= 2 && style === "lego") {
      const aspect = 1080 / 1920;
      const frames = Math.max(8, Math.round(dur * 30));
      let maxMove = 0;
      let maxTurn = 0;
      let prev = pathPose(scene.blocks, cameraPath, 0, dur, aspect, mode, shot.scene.beats);
      for (let i = 1; i <= frames; i++) {
        const pose = pathPose(scene.blocks, cameraPath, (dur * i) / frames, dur, aspect, mode, shot.scene.beats);
        const step = cameraStep(prev, pose);
        maxMove = Math.max(maxMove, step.move);
        maxTurn = Math.max(maxTurn, step.turn);
        prev = pose;
      }
      checks.push(check(
        `shot${index}.camera-move`,
        maxMove <= CAMERA_LIMITS.stepStuds && maxTurn <= CAMERA_LIMITS.turnRad,
        `镜头单帧平移 ${maxMove.toFixed(3)} 凸点（上限 ${CAMERA_LIMITS.stepStuds}），转角 ${maxTurn.toFixed(3)} 弧度（上限 ${CAMERA_LIMITS.turnRad}）`,
        { value: Number(maxMove.toFixed(4)) },
      ));
      const why = cameraPath.filter((beat) => !beat.motivation || beat.motivation.trim().length < 2);
      checks.push(check(
        `shot${index}.camera-why`,
        why.length === 0,
        why.length ? `有 ${why.length} 个镜头点没有写原因` : "每个镜头点都写了原因",
      ));
      let moving = 0;
      prev = pathPose(scene.blocks, cameraPath, 0, dur, aspect, mode, shot.scene.beats);
      for (let i = 1; i <= frames; i++) {
        const pose = pathPose(scene.blocks, cameraPath, (dur * i) / frames, dur, aspect, mode, shot.scene.beats);
        if (cameraStep(prev, pose).move > CAMERA_LIMITS.movingStep) moving += 1;
        prev = pose;
      }
      const share = moving / frames;
      checks.push(check(
        `shot${index}.camera-hold`,
        share <= CAMERA_LIMITS.movingFrameShare,
        `镜头有 ${(share * 100).toFixed(0)}% 的帧在明显移动（上限 ${(CAMERA_LIMITS.movingFrameShare * 100).toFixed(0)}%）`,
        { value: Number(share.toFixed(3)) },
      ));
      for (const beat of cameraPath) {
        if (beat.move !== "close" && beat.move !== "glance" && beat.move !== "follow") continue;
        if (!beat.subject || beat.subject === "scene") continue;
        const t = beat.at * dur;
        const pose = pathPose(scene.blocks, cameraPath, t, dur, aspect, mode, shot.scene.beats);
        const box = liveSubjectBounds(scene.blocks, beat.subject, t, dur, mode, shot.scene.beats);
        const view = projectBounds(pose, box, aspect);
        const bottom = (view.minY + 1) / 2;
        if (beat.move === "follow") {
          const cx = (view.minX + view.maxX) / 2;
          const cy = (view.minY + view.maxY) / 2;
          checks.push(check(
            `shot${index}.follow-${beat.subject}`,
            view.inFront && Math.abs(cx) <= CAMERA_LIMITS.followNdc && Math.abs(cy) <= CAMERA_LIMITS.followNdc,
            `${beat.subject} 在 ${beat.at.toFixed(2)} 处画面中心偏移 x ${cx.toFixed(2)} y ${cy.toFixed(2)}`,
          ));
          continue;
        }
        const need = beat.move === "close" ? CAMERA_LIMITS.closeFraction : CAMERA_LIMITS.glanceFraction;
        const cap = beat.move === "close" ? CAMERA_LIMITS.closeMaxFraction : CAMERA_LIMITS.glanceMaxFraction;
        const framed = view.inFront
          && view.height >= need
          && view.height <= cap
          && bottom >= CAMERA_LIMITS.subtitleBand
          && view.maxY <= 1.02
          && view.minX >= -1.02
          && view.maxX <= 1.02;
        checks.push(check(
          `shot${index}.${beat.move}-${beat.subject}`,
          framed,
          `${beat.subject} 占画面高度 ${(view.height * 100).toFixed(0)}%（${(need * 100).toFixed(0)}% 到 ${(cap * 100).toFixed(0)}%），底边在 ${(bottom * 100).toFixed(0)}%`,
          { value: Number(view.height.toFixed(3)) },
        ));
      }
    }
    const fade = scene.blocks.some((block) => block.lamp === "fade");
    const keep = scene.blocks.some((block) => block.lamp === "keep" || (block.emissive && block.lamp !== "fade"));
    if (mode === "play" && (fade || keep)) {
      const on = lightLevels("play", beats.lightsOn1 * dur, dur, beats);
      const off = lightLevels("play", beats.lightsOut1 * dur, dur, beats);
      checks.push(check(
        `shot${index}.lights-on`,
        on.glowKeep > 0.8,
        `窗灯亮起时 glow ${on.glowKeep.toFixed(2)}`,
        { value: Number(on.glowKeep.toFixed(3)) },
      ));
      if (fade) {
        checks.push(check(
          `shot${index}.lights-off`,
          off.glowFade < 0.12 && off.glowKeep > 0.8,
          `灭灯后 fade ${off.glowFade.toFixed(2)}，其余窗 ${off.glowKeep.toFixed(2)}`,
          { value: Number(off.glowFade.toFixed(3)) },
        ));
      }
    }
  });
  return checks;
}
