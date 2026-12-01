import type { Animation, Beats, Block } from "../types.js";
import { articulatedJoints, limbPoints, sampleGait, sitPose } from "../library/gait.js";
import { WALKER } from "../library/catalog.js";

export interface Placement {
  x: number;
  y: number;
  z: number;
  visible: boolean;
  rx: number;
  ry: number;
  rz: number;
  joint: number;
}

export interface ResolvedBeats {
  build0: number;
  build1: number;
  walk0: number;
  walk1: number;
  lightsOn0: number;
  lightsOn1: number;
  lightsOut0: number;
  lightsOut1: number;
}

/** How long a brick takes to settle once it starts falling. */
export const DROP_SECONDS = 0.3;

const DEFAULT_BEATS: ResolvedBeats = {
  build0: 0.07,
  build1: 0.37,
  walk0: 0.48,
  walk1: 0.72,
  lightsOn0: 0.34,
  lightsOn1: 0.46,
  lightsOut0: 0.78,
  lightsOut1: 0.9,
};

export function resolveBeats(beats?: Beats | ResolvedBeats): ResolvedBeats {
  if (beats && "build0" in beats) return beats;
  const pair = (value: number[] | undefined, fallback0: number, fallback1: number): [number, number] => {
    const a = Number.isFinite(value?.[0]) ? clamp(value![0], 0, 1) : fallback0;
    const b = Number.isFinite(value?.[1]) ? clamp(value![1], 0, 1) : fallback1;
    return a <= b ? [a, b] : [b, a];
  };
  const build = pair(beats?.build, DEFAULT_BEATS.build0, DEFAULT_BEATS.build1);
  const walk = pair(beats?.walk, DEFAULT_BEATS.walk0, DEFAULT_BEATS.walk1);
  const on = pair(beats?.lightsOn, DEFAULT_BEATS.lightsOn0, DEFAULT_BEATS.lightsOn1);
  const off = pair(beats?.lightsOut, DEFAULT_BEATS.lightsOut0, DEFAULT_BEATS.lightsOut1);
  return {
    build0: build[0], build1: build[1],
    walk0: walk[0], walk1: walk[1],
    lightsOn0: on[0], lightsOn1: on[1],
    lightsOut0: off[0], lightsOut1: off[1],
  };
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function rest(block: Block): Placement {
  return { x: block.x, y: block.y, z: block.z, visible: true, rx: 0, ry: 0, rz: 0, joint: 0 };
}

/**
 * Brick pose at time t. Depends only on the block, the clock, and the shot
 * duration, so any frame can be rendered on its own.
 */
/** Fraction of the shot during which a vehicle with a goal drives from root to goal. */
export const VEHICLE_PASS = { start: 0.2, end: 0.48 };

export function vehicleProgress(t: number, duration: number): number {
  const span = Math.max(0.05, VEHICLE_PASS.end - VEHICLE_PASS.start);
  const u = (t / Math.max(duration, 0.001) - VEHICLE_PASS.start) / span;
  return smoothstep(u);
}

/** Walk window as a fraction of the shot. Play uses beats; other modes use the fixed gait. */
export function walkWindow(mode: Animation, beats?: Beats | ResolvedBeats): [number, number] {
  if (mode === "play") {
    const resolved = resolveBeats(beats);
    return [resolved.walk0, resolved.walk1];
  }
  return [0.12, 0.88];
}

/**
 * Where the sun sits. A single theme keeps the original lamp position.
 * A multi-stop sky eases the sun from a high morning toward a lower evening.
 */
export function sunPose(t: number, duration: number, sweeping: boolean): { x: number; y: number; z: number } {
  if (!sweeping) return { x: 16, y: 24, z: 12 };
  const u = clamp(t / Math.max(duration, 0.001), 0, 1);
  return { x: 12 + u * 10, y: 26 - u * 12, z: 14 - u * 8 };
}

/** Index into a list of sky stops. One stop never moves. */
export function skyBlend(count: number, t: number, duration: number): { index: number; next: number; blend: number } {
  if (count <= 1) return { index: 0, next: 0, blend: 0 };
  const u = clamp(t / Math.max(duration, 0.001), 0, 1);
  const scaled = u * (count - 1);
  const index = Math.min(count - 2, Math.floor(scaled));
  return { index, next: index + 1, blend: smoothstep(scaled - index) };
}

export function placement(
  block: Block,
  count: number,
  t: number,
  duration: number,
  mode: Animation,
  center: { x: number; z: number },
  beats?: Beats | ResolvedBeats,
): Placement {
  if (block.tag === "vehicle") return vehiclePlacement(block, t, duration);
  if (mode === "hold") {
    if (block.tag === "character") return characterPlacement(block, t, duration, mode, beats);
    return rest(block);
  }

  if (mode === "play") {
    if (block.tag === "character") return characterPlacement(block, t, duration, mode, beats);
    if (block.tag === "ground" || block.tag === "text" || block.tag === "scenery") return rest(block);
    const resolved = resolveBeats(beats);
    const span = Math.max(0.4, (resolved.build1 - resolved.build0) * duration);
    const start = resolved.build0 * duration + (block.delay ?? 0) * span;
    return drop(block, t, start);
  }

  if (mode === "build") {
    if (block.tag === "ground" || block.tag === "scenery") return rest(block);
    const span = Math.max(0.45, duration * 0.62);
    const start = (block.delay ?? block.order / Math.max(count - 1, 1)) * span;
    return drop(block, t, start);
  }

  if (mode === "collapse") {
    const n = Math.max(count - 1, 1);
    const k = block.order / n;
    const start = duration * 0.42 + (1 - k) * duration * 0.28;
    const u = clamp((t - start) / 0.5, 0, 1);
    const fall = u * u;
    return {
      x: block.x + (block.x - center.x) * fall * 0.18,
      y: block.y - fall * 7,
      z: block.z + (block.z - center.z) * fall * 0.18,
      visible: true, rx: 0, ry: 0, rz: 0, joint: 0,
    };
  }

  const n = Math.max(count - 1, 1);
  const k = block.order / n;
  const start = duration * 0.4 + k * duration * 0.12;
  const u = clamp((t - start) / 0.55, 0, 1);
  const dx = block.x - center.x;
  const dz = block.z - center.z;
  const len = Math.hypot(dx, dz) || 1;
  const push = u * u * 9;
  return {
    x: block.x + (dx / len) * push,
    y: block.y + u * u * 3.2,
    z: block.z + (dz / len) * push,
    visible: true, rx: 0, ry: 0, rz: 0, joint: 0,
  };
}

function drop(block: Block, t: number, start: number): Placement {
  const u = (t - start) / DROP_SECONDS;
  if (u <= 0) return { x: block.x, y: block.y + 2.6, z: block.z, visible: false, rx: 0, ry: 0, rz: 0, joint: 0 };
  const e = u >= 1 ? 1 : 1 - (1 - u) ** 3;
  return { x: block.x, y: block.y + (1 - e) * 2.6, z: block.z, visible: true, rx: 0, ry: 0, rz: 0, joint: 0 };
}

function vehiclePlacement(block: Block, t: number, duration: number): Placement {
  const x0 = block.rootX ?? block.x;
  const z0 = block.rootZ ?? block.z;
  const x1 = block.goalX ?? x0;
  const z1 = block.goalZ ?? z0;
  const u = vehicleProgress(t, duration);
  const lx = block.localX ?? 0;
  const lz = block.localZ ?? 0;
  const travelled = Math.hypot(x1 - x0, z1 - z0) * u;
  const spin = block.rig === "wheel" ? -travelled / 0.24 : 0;
  return {
    x: x0 + (x1 - x0) * u + lx,
    y: block.y,
    z: z0 + (z1 - z0) * u + lz,
    visible: true,
    rx: 0,
    ry: 0,
    rz: spin,
    joint: 0,
  };
}

const ARTICULATED = new Set<Block["rig"]>([
  "thigh", "shin", "foot", "upper-arm", "forearm", "hat", "bag", "hip-ball", "knee-ball", "elbow-ball",
]);

function yawPoint(facing: number, wx: number, wz: number, lx: number, sz: number): { x: number; z: number } {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  return { x: wx + lx * cos + sz * sin, z: wz - lx * sin + sz * cos };
}

function pivotAt(
  facing: number,
  wx: number,
  wz: number,
  lx: number,
  sy: number,
  sz: number,
  rx: number,
  joint: number,
): Placement {
  const point = yawPoint(facing, wx, wz, lx, sz);
  return { x: point.x, y: sy - joint, z: point.z, visible: true, rx, ry: facing, rz: 0, joint };
}

function articulatedPlacement(block: Block, t: number, duration: number, mode: Animation, beats?: Beats | ResolvedBeats): Placement {
  const spec = WALKER;
  const rootX = block.rootX ?? block.x;
  const rootZ = block.rootZ ?? block.z;
  const goalX = block.goalX ?? rootX;
  const goalZ = block.goalZ ?? rootZ;
  const dx = goalX - rootX;
  const dz = goalZ - rootZ;
  const dist = Math.hypot(dx, dz);
  const facing = dist > 0.08 ? Math.atan2(dx, dz) : 0;
  const [w0f, w1f] = walkWindow(mode, beats);
  const raw = dist > 0.08 ? clamp((t - w0f * duration) / Math.max(0.2, (w1f - w0f) * duration), 0, 1) : 0;
  const sitting = block.pose === "sit";
  const sit = sitting ? sitPose(spec) : undefined;
  const frame = sitting ? undefined : articulatedJoints(dist, raw, spec);
  const phase: 0 | 1 = block.phase === 1 ? 1 : 0;
  const hipY = sit ? sit.hipY : frame!.hipY;
  const hipPitch = sit ? sit.hipPitch : frame!.hipPitch[phase];
  const knee = sit ? sit.knee : frame!.knee[phase];
  const progress = sit || dist < 0.08 ? 0 : frame!.progress;
  const wx = rootX + dx * progress;
  const wz = rootZ + dz * progress;
  const lx = block.localX ?? 0;
  const stand = spec.foot + spec.thigh + spec.shin;
  if (block.rig === "body" || block.rig === "hat" || block.rig === "bag") {
    const point = yawPoint(facing, wx, wz, lx, block.localZ ?? 0);
    return { x: point.x, y: block.y + (hipY - stand), z: point.z, visible: true, rx: 0, ry: facing, rz: 0, joint: 0 };
  }
  const armPitch = sitting ? 0.35 : -frame!.hipPitch[phase] * 0.7;
  const elbow = sitting ? 0.55 : frame!.elbow[phase];
  const limb = limbPoints(spec, hipY, hipPitch, knee);
  const joint = block.joint ?? 0;
  if (block.rig === "hip-ball") return pivotAt(facing, wx, wz, lx, hipY, 0, 0, 0);
  if (block.rig === "thigh") return pivotAt(facing, wx, wz, lx, hipY, 0, -hipPitch, joint);
  if (block.rig === "knee-ball") return pivotAt(facing, wx, wz, lx, limb.kneeY, limb.kneeZ, 0, 0);
  if (block.rig === "shin") return pivotAt(facing, wx, wz, lx, limb.kneeY, limb.kneeZ, -(hipPitch - knee), joint);
  if (block.rig === "foot") return pivotAt(facing, wx, wz, lx, limb.ankleY - spec.foot / 2, limb.ankleZ, 0, 0);
  const shoulderY = hipY + spec.shoulder;
  const elbowZ = spec.upperArm * Math.sin(armPitch);
  const elbowY = shoulderY - spec.upperArm * Math.cos(armPitch);
  const forePitch = armPitch - elbow;
  if (block.rig === "upper-arm") return pivotAt(facing, wx, wz, lx, shoulderY, 0, -armPitch, joint);
  if (block.rig === "elbow-ball") return pivotAt(facing, wx, wz, lx, elbowY, elbowZ, 0, 0);
  return pivotAt(facing, wx, wz, lx, elbowY, elbowZ, -forePitch, joint);
}

function characterPlacement(block: Block, t: number, duration: number, mode: Animation, beats?: Beats | ResolvedBeats): Placement {
  if (block.pose === "sit" || block.pose === "stand" || ARTICULATED.has(block.rig)) {
    return articulatedPlacement(block, t, duration, mode, beats);
  }
  const rootX = block.rootX ?? block.x;
  const rootZ = block.rootZ ?? block.z;
  const goalX = block.goalX ?? rootX;
  const goalZ = block.goalZ ?? rootZ;
  const dx = goalX - rootX;
  const dz = goalZ - rootZ;
  const dist = Math.hypot(dx, dz);
  const facing = dist > 0.08 ? Math.atan2(dx, dz) : 0;
  const [w0f, w1f] = walkWindow(mode, beats);
  const w0 = w0f * duration;
  const w1 = w1f * duration;
  const raw = dist > 0.08 ? clamp((t - w0) / Math.max(0.2, w1 - w0), 0, 1) : 0;
  const gait = sampleGait(dist, raw);
  const wx = rootX + dx * gait.progress;
  const wz = rootZ + dz * gait.progress;
  const lx = block.localX ?? 0;
  const lz = block.localZ ?? 0;
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  const theta = gait.theta[block.phase === 1 ? 1 : 0];
  let rx = 0;
  if (block.rig === "leg") rx = -theta;
  else if (block.rig === "arm") rx = theta * 0.72;
  const bob = gait.bob + (gait.stepping ? 0 : Math.sin(t * 1.4) * 0.01);
  return {
    x: wx + lx * cos + lz * sin,
    y: block.y + bob,
    z: wz - lx * sin + lz * cos,
    visible: true,
    rx,
    ry: facing,
    rz: 0,
    joint: block.joint ?? 0,
  };
}

export interface LightLevels {
  keep: number;
  lamp: number;
  off: number;
  on: number;
  glowKeep: number;
  glowFade: number;
}

/** Shared by the renderer and the eval gate so a lamp check cannot drift from the picture. */
export function lightLevels(
  animation: Animation,
  t: number,
  duration: number,
  beats?: Beats | ResolvedBeats,
): LightLevels {
  if (animation !== "play") {
    const on = animation === "build" ? smoothstep((t - duration * 0.55) / Math.max(0.001, duration * 0.3)) : 1;
    const clamped = clamp(on, 0, 1);
    return { keep: 0.12 + clamped * 0.9, lamp: clamped, off: 0, on: clamped, glowKeep: clamped, glowFade: clamped };
  }
  const resolved = resolveBeats(beats);
  const on = smoothstep((t - resolved.lightsOn0 * duration) / Math.max(0.001, (resolved.lightsOn1 - resolved.lightsOn0) * duration));
  const off = smoothstep((t - resolved.lightsOut0 * duration) / Math.max(0.001, (resolved.lightsOut1 - resolved.lightsOut0) * duration));
  return {
    keep: 0.06 + on * 1.08,
    lamp: (0.15 + on * 0.85) * (1 - off * 0.3),
    off,
    on,
    glowKeep: on,
    glowFade: on * (1 - off),
  };
}
