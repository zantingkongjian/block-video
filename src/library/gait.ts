import { MINIFIG } from "./catalog.js";

const INTRO = 0.08;
const OUTRO = 0.1;

export interface Gait {
  /** 0 at the start of the path, 1 at the goal. */
  progress: number;
  /** Left, right. Positive means the foot is forward of the hip. */
  theta: [number, number];
  bob: number;
  /** True only while a foot is planted for the measured step. Intro and outro are false. */
  stepping: boolean;
  stance: 0 | 1;
  swing: number;
  legH: number;
}

export interface StepPlan {
  steps: number;
  stepLen: number;
  swing: number;
  legH: number;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/** Choose a step length the rigid leg can actually reach, so the stance foot can stay put. */
export function planSteps(distance: number): StepPlan {
  const legH = MINIFIG.legH;
  const reach = 2 * legH * Math.sin(0.42);
  let steps = Math.max(2, Math.round(Math.max(distance, 0.01) / reach));
  let stepLen = distance / steps;
  while (stepLen > 2 * legH * 0.7 && steps < 24) {
    steps += 1;
    stepLen = distance / steps;
  }
  const swing = Math.asin(clamp(stepLen / (2 * legH), 0, 0.999));
  return { steps, stepLen, swing, legH };
}

function stepHip(f: number, swing: number, legH: number): number {
  const theta = swing * Math.cos(Math.PI * f);
  return legH * (Math.sin(swing) - Math.sin(theta));
}

function poseAt(plan: StepPlan, i: number, f: number): { theta: [number, number]; stance: 0 | 1; hip: number } {
  const right = i % 2 === 0;
  const stanceTheta = plan.swing * Math.cos(Math.PI * f);
  const theta: [number, number] = right ? [-stanceTheta, stanceTheta] : [stanceTheta, -stanceTheta];
  return { theta, stance: right ? 1 : 0, hip: i * plan.stepLen + stepHip(f, plan.swing, plan.legH) };
}

/**
 * Walk pose. `raw` is 0 before the walk and 1 after it.
 * During a step, the stance foot's position along the path does not move.
 */
export function sampleGait(distance: number, raw: number): Gait {
  const plan = planSteps(distance);
  const still = (progress: number, theta: [number, number], bob: number, stance: 0 | 1): Gait => ({
    progress, theta, bob, stepping: false, stance, swing: plan.swing, legH: plan.legH,
  });
  if (distance < 0.08) return still(0, [0, 0], 0, 1);
  const u = clamp(raw, 0, 1);
  if (u <= 0) return still(0, [0, 0], 0, 1);
  if (u < INTRO) {
    const k = smoothstep(u / INTRO);
    const open = plan.swing * k;
    return still(0, [-open, open], plan.legH * (Math.cos(open) - 1) * 0.7, 1);
  }
  if (u > 1 - OUTRO) {
    const k = smoothstep((u - (1 - OUTRO)) / OUTRO);
    const end = poseAt(plan, plan.steps - 1, 1);
    const mix = 1 - k;
    const theta: [number, number] = [end.theta[0] * mix, end.theta[1] * mix];
    return still(1, theta, plan.legH * (Math.cos(Math.abs(theta[end.stance])) - 1) * 0.7, end.stance);
  }
  const local = (u - INTRO) / (1 - INTRO - OUTRO);
  const x = local * plan.steps;
  const i = Math.min(plan.steps - 1, Math.floor(Math.min(x, plan.steps - 1e-6)));
  const f = x - i;
  const pose = poseAt(plan, i, f);
  return {
    progress: distance === 0 ? 1 : pose.hip / distance,
    theta: pose.theta,
    bob: plan.legH * (Math.cos(pose.theta[pose.stance]) - 1) * 0.7,
    stepping: true,
    stance: pose.stance,
    swing: plan.swing,
    legH: plan.legH,
  };
}

/** Position of the stance foot along the path. Constant while `stepping` is true inside one step. */
export function stanceFootAlong(gait: Gait, distance: number): number {
  return gait.progress * distance + gait.legH * Math.sin(gait.theta[gait.stance]);
}

/** Largest drift of the stance foot during planted steps, in studs. */
export function stanceFootDrift(distance: number): number {
  if (distance < 0.08) return 0;
  const plan = planSteps(distance);
  let worst = 0;
  const span = 1 - INTRO - OUTRO;
  for (let i = 0; i < plan.steps; i++) {
    const samples: number[] = [];
    for (const f of [0.12, 0.28, 0.5, 0.72, 0.88]) {
      const raw = INTRO + ((i + f) / plan.steps) * span;
      const gait = sampleGait(distance, raw);
      samples.push(stanceFootAlong(gait, distance));
    }
    worst = Math.max(worst, Math.max(...samples) - Math.min(...samples));
  }
  return worst;
}
