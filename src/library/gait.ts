import { MINIFIG, SEAT_TOP, SIT_PELVIS, WALKER, type KneeSpec } from "./catalog.js";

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
  /** Flexion at each knee. 0 is straight. Index matches `theta`. */
  knee: [number, number];
  /** Bend at each elbow, in addition to the shoulder swing. */
  elbow: [number, number];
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

function rigidBob(theta: number, legH: number, legD: number): number {
  return legH * (Math.cos(theta) - 1) + (legD / 2) * Math.abs(Math.sin(theta));
}

/** Lowest point of a rigid rectangular leg. Zero means the corner is on the pad. */
export function rigidSole(theta: number, legH = MINIFIG.legH, legD = MINIFIG.legD): number {
  const hipY = legH + rigidBob(theta, legH, legD);
  return hipY - legH * Math.cos(theta) - (legD / 2) * Math.abs(Math.sin(theta));
}

/** Choose a step length the rigid leg can actually reach, so the stance foot can stay put. */
export function planSteps(distance: number, legH = MINIFIG.legH): StepPlan {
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
/** Bend early in the step, then straighten before the foot reaches forward. */
function swingFlex(f: number, kneeMax: number): number {
  const start = 0.04;
  const peak = 0.42;
  const end = 0.7;
  if (f <= start || f >= end) return 0;
  if (f < peak) return Math.sin(((f - start) / (peak - start)) * Math.PI / 2) * kneeMax;
  return Math.cos(((f - peak) / (end - peak)) * Math.PI / 2) * kneeMax;
}

function kneePair(spec: KneeSpec | undefined, stance: 0 | 1, f: number): [number, number] {
  const knee: [number, number] = [0, 0];
  if (!spec) return knee;
  const swing: 0 | 1 = stance === 0 ? 1 : 0;
  knee[swing] = swingFlex(f, spec.kneeMax);
  return knee;
}

function elbowPair(spec: KneeSpec | undefined, f: number): [number, number] {
  if (!spec) return [0, 0];
  const wave = Math.sin(Math.PI * f);
  return [0.42 + 0.2 * wave, 0.42 + 0.2 * (1 - wave)];
}

export function sampleGait(distance: number, raw: number, kneeSpec?: KneeSpec): Gait {
  const legH = kneeSpec ? kneeSpec.thigh + kneeSpec.shin : MINIFIG.legH;
  const legD = MINIFIG.legD;
  const plan = planSteps(distance, legH);
  const still = (progress: number, theta: [number, number], stance: 0 | 1, flex = 0): Gait => ({
    progress,
    theta,
    bob: rigidBob(theta[stance], plan.legH, legD),
    stepping: false,
    stance,
    swing: plan.swing,
    legH: plan.legH,
    knee: kneePair(kneeSpec, stance, flex),
    elbow: elbowPair(kneeSpec, flex),
  });
  if (distance < 0.08) return still(0, [0, 0], 1);
  const u = clamp(raw, 0, 1);
  if (u <= 0) return still(0, [0, 0], 1);
  if (u < INTRO) {
    const k = smoothstep(u / INTRO);
    const open = plan.swing * k;
    return still(0, [-open, open], 1, 0);
  }
  if (u > 1 - OUTRO) {
    const k = smoothstep((u - (1 - OUTRO)) / OUTRO);
    const end = poseAt(plan, plan.steps - 1, 1);
    const mix = 1 - k;
    const theta: [number, number] = [end.theta[0] * mix, end.theta[1] * mix];
    return still(1, theta, end.stance, 0);
  }
  const local = (u - INTRO) / (1 - INTRO - OUTRO);
  const x = local * plan.steps;
  const i = Math.min(plan.steps - 1, Math.floor(Math.min(x, plan.steps - 1e-6)));
  const f = x - i;
  const pose = poseAt(plan, i, f);
  return {
    progress: distance === 0 ? 1 : pose.hip / distance,
    theta: pose.theta,
    bob: rigidBob(pose.theta[pose.stance], plan.legH, legD),
    stepping: true,
    stance: pose.stance,
    swing: plan.swing,
    legH: plan.legH,
    knee: kneePair(kneeSpec, pose.stance, f),
    elbow: elbowPair(kneeSpec, f),
  };
}

export interface LimbPoints {
  hipY: number;
  kneeY: number;
  kneeZ: number;
  ankleY: number;
  ankleZ: number;
  soleY: number;
}

/** Sagittal chain. +z is forward, hip z is 0. Knee flexion lifts the foot. */
export function limbPoints(spec: KneeSpec, hipY: number, hipPitch: number, kneeFlex: number): LimbPoints {
  const kneeZ = spec.thigh * Math.sin(hipPitch);
  const kneeY = hipY - spec.thigh * Math.cos(hipPitch);
  const shinPitch = hipPitch - kneeFlex;
  const ankleZ = kneeZ + spec.shin * Math.sin(shinPitch);
  const ankleY = kneeY - spec.shin * Math.cos(shinPitch);
  return { hipY, kneeY, kneeZ, ankleY, ankleZ, soleY: ankleY - spec.foot };
}

export interface JointFrame {
  hipY: number;
  hipPitch: [number, number];
  knee: [number, number];
  elbow: [number, number];
  sole: [number, number];
  progress: number;
  stance: 0 | 1;
}

/** Hip height keeps the stance sole on the pad. The swing knee does the lifting. */
export function articulatedJoints(distance: number, raw: number, spec: KneeSpec = WALKER): JointFrame {
  const gait = sampleGait(distance, raw, spec);
  const hipY = spec.foot + (spec.thigh + spec.shin) * Math.cos(gait.theta[gait.stance]);
  const sole = [0, 1].map((phase) => limbPoints(spec, hipY, gait.theta[phase], gait.knee[phase]).soleY) as [number, number];
  return {
    hipY,
    hipPitch: gait.theta,
    knee: gait.knee,
    elbow: gait.elbow,
    sole,
    progress: gait.progress,
    stance: gait.stance,
  };
}

export function midSwingRaw(distance: number, spec: KneeSpec = WALKER): number {
  const plan = planSteps(distance, spec.thigh + spec.shin);
  const span = 1 - INTRO - OUTRO;
  return INTRO + (0.5 / plan.steps) * span;
}

/** Sole height of the swing foot halfway through the first step. */
export function swingFootClearance(distance: number, spec: KneeSpec = WALKER): number {
  if (distance < 0.08) return 0;
  const frame = articulatedJoints(distance, midSwingRaw(distance, spec), spec);
  const swing: 0 | 1 = frame.stance === 0 ? 1 : 0;
  return frame.sole[swing];
}

/** How much the swing knee opens and closes during the first step. */
export function kneeFlexRange(distance: number, spec: KneeSpec = WALKER): number {
  if (distance < 0.08) return 0;
  const plan = planSteps(distance, spec.thigh + spec.shin);
  const span = 1 - INTRO - OUTRO;
  let low = Infinity;
  let high = -Infinity;
  for (const f of [0.02, 0.5, 0.98]) {
    const raw = INTRO + ((0 + f) / plan.steps) * span;
    const frame = articulatedJoints(distance, raw, spec);
    const swing: 0 | 1 = frame.stance === 0 ? 1 : 0;
    low = Math.min(low, frame.knee[swing]);
    high = Math.max(high, frame.knee[swing]);
  }
  return high - low;
}

/** Lowest swing sole during the first step. Negative means the foot went through the pad. */
export function swingSoleMin(distance: number, spec: KneeSpec = WALKER): number {
  if (distance < 0.08) return 0;
  const plan = planSteps(distance, spec.thigh + spec.shin);
  const span = 1 - INTRO - OUTRO;
  let low = Infinity;
  for (let s = 0; s <= 16; s++) {
    const raw = INTRO + ((0 + s / 16) / plan.steps) * span;
    const frame = articulatedJoints(distance, raw, spec);
    low = Math.min(low, frame.sole[0], frame.sole[1]);
  }
  return low;
}

export interface SitPose {
  hipPitch: number;
  knee: number;
  hipY: number;
  soleY: number;
}

/**
 * Both legs use the same bend. Hip height is the seat plus a pelvis brick,
 * and the knee is solved so the sole lands on the pad.
 */
export function sitPose(spec: KneeSpec = WALKER, seatTop = SEAT_TOP, pelvis = SIT_PELVIS): SitPose {
  const hipPitch = 1.2;
  const hipY = seatTop + pelvis;
  const reach = hipY - spec.foot - spec.thigh * Math.cos(hipPitch);
  const cosShin = clamp(reach / spec.shin, -1, 1);
  const shinPitch = -Math.acos(cosShin);
  const knee = hipPitch - shinPitch;
  const soleY = limbPoints(spec, hipY, hipPitch, knee).soleY;
  return { hipPitch, knee, hipY, soleY };
}

/** Position of the stance foot along the path. Constant while `stepping` is true inside one step. */
export function stanceFootAlong(gait: Gait, distance: number): number {
  return gait.progress * distance + gait.legH * Math.sin(gait.theta[gait.stance]);
}

/** Largest drift of the stance foot during planted steps, in studs. */
export function stanceFootDrift(distance: number, kneeSpec?: KneeSpec): number {
  if (distance < 0.08) return 0;
  const plan = planSteps(distance, kneeSpec ? kneeSpec.thigh + kneeSpec.shin : MINIFIG.legH);
  let worst = 0;
  const span = 1 - INTRO - OUTRO;
  for (let i = 0; i < plan.steps; i++) {
    const samples: number[] = [];
    for (const f of [0.12, 0.28, 0.5, 0.72, 0.88]) {
      const raw = INTRO + ((i + f) / plan.steps) * span;
      const gait = sampleGait(distance, raw, kneeSpec);
      samples.push(stanceFootAlong(gait, distance));
    }
    worst = Math.max(worst, Math.max(...samples) - Math.min(...samples));
  }
  return worst;
}
