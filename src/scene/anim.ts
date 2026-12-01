import type { Animation, Beats, Block } from "../types.js";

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
export function placement(
  block: Block,
  count: number,
  t: number,
  duration: number,
  mode: Animation,
  center: { x: number; z: number },
  beats?: Beats | ResolvedBeats,
): Placement {
  if (mode === "hold") {
    if (block.tag === "character") return characterPlacement(block, t, duration, mode, beats);
    return rest(block);
  }

  if (mode === "play") {
    if (block.tag === "character") return characterPlacement(block, t, duration, mode, beats);
    if (block.tag === "ground" || block.tag === "text") return rest(block);
    const resolved = resolveBeats(beats);
    const span = Math.max(0.4, (resolved.build1 - resolved.build0) * duration);
    const start = resolved.build0 * duration + (block.delay ?? 0) * span;
    return drop(block, t, start);
  }

  if (mode === "build") {
    if (block.tag === "ground") return rest(block);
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

function characterPlacement(block: Block, t: number, duration: number, mode: Animation, beats?: Beats | ResolvedBeats): Placement {
  const rootX = block.rootX ?? block.x;
  const rootZ = block.rootZ ?? block.z;
  const goalX = block.goalX ?? rootX;
  const goalZ = block.goalZ ?? rootZ;
  const dx = goalX - rootX;
  const dz = goalZ - rootZ;
  const dist = Math.hypot(dx, dz);
  const facing = dist > 0.08 ? Math.atan2(dx, dz) : 0;
  const resolved = resolveBeats(beats);
  const w0 = (mode === "play" ? resolved.walk0 : 0.12) * duration;
  const w1 = (mode === "play" ? resolved.walk1 : 0.88) * duration;
  const raw = dist > 0.08 ? clamp((t - w0) / Math.max(0.2, w1 - w0), 0, 1) : 0;
  const u = smoothstep(raw);
  const amp = Math.sin(raw * Math.PI);
  const wx = rootX + dx * u;
  const wz = rootZ + dz * u;
  const lx = block.localX ?? 0;
  const lz = block.localZ ?? 0;
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  const travel = Math.max(0.2, w1 - w0);
  const speed = dist / travel;
  const omega = clamp((speed / 0.82) * Math.PI, 3.4, 7.2);
  const swing = Math.sin(t * omega + (block.phase ?? 0) * Math.PI) * amp;
  let rx = 0;
  if (block.rig === "leg") rx = swing * 0.58;
  else if (block.rig === "arm") rx = -swing * 0.42;
  const bob = amp * Math.abs(Math.sin(t * omega)) * 0.045 + (1 - amp) * Math.sin(t * 1.4) * 0.012;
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
