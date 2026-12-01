import type { Animation, Beats, Block, CameraBeat, CameraMove } from "../types.js";
import { clamp, placement, resolveBeats, smoothstep, type ResolvedBeats } from "./anim.js";

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
}

export interface Framing {
  target: { x: number; y: number; z: number };
  distance: number;
  yaw: number;
  fov: number;
}

export interface Pose {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
}

export function boundsOf(blocks: Block[]): Bounds {
  if (!blocks.length) {
    return { minX: -2, maxX: 2, minY: 0, maxY: 3, minZ: -2, maxZ: 2, cx: 0, cy: 1.2, cz: 0, hx: 2, hy: 1.5, hz: 2 };
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const b of blocks) {
    if (b.tag === "ground") continue;
    minX = Math.min(minX, b.x - b.w / 2);
    maxX = Math.max(maxX, b.x + b.w / 2);
    minY = Math.min(minY, b.y - b.h / 2);
    maxY = Math.max(maxY, b.y + b.h / 2);
    minZ = Math.min(minZ, b.z - b.d / 2);
    maxZ = Math.max(maxZ, b.z + b.d / 2);
  }
  if (!Number.isFinite(minX)) return boundsOf([]);
  return {
    minX, maxX, minY, maxY, minZ, maxZ,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    cz: (minZ + maxZ) / 2,
    hx: Math.max(0.6, (maxX - minX) / 2),
    hy: Math.max(0.6, (maxY - minY) / 2),
    hz: Math.max(0.6, (maxZ - minZ) / 2),
  };
}

/** Distance that fits the subject in a portrait or landscape frame, with air around it. */
export function framingFromBlocks(blocks: Block[], aspect: number): Framing {
  const b = boundsOf(blocks);
  const fov = 32;
  const vfov = (fov * Math.PI) / 180;
  const tanV = Math.tan(vfov / 2);
  const tanH = tanV * aspect;
  const pad = 1.08;
  const distH = (b.hx * pad) / tanH;
  const distV = (b.hy * pad) / tanV;
  const distance = Math.max(distH, distV, 9);
  // Sit the mass of the model just above centre so the lower third stays clear for subtitles.
  const targetY = b.minY + (b.maxY - b.minY) * 0.46;
  return {
    target: { x: b.cx, y: targetY, z: b.cz },
    distance,
    yaw: 0.66,
    fov,
  };
}

export function cameraPose(
  base: Framing,
  move: CameraMove,
  t: number,
  duration: number,
  opts?: { orbitDeg?: number; dolly?: number; focus?: { x: number; y: number; z: number } },
): Pose {
  const u = smoothstep(t / Math.max(duration, 0.001));
  const orbit = ((opts?.orbitDeg ?? 11) * Math.PI) / 180;
  let yaw = base.yaw;
  let distK = 1;
  let elev0 = 0.26;
  let elev1 = 0.3;
  if (move === "orbit") {
    yaw += lerp(-orbit * 0.5, orbit * 0.5, u);
    distK = lerp(1.04, 0.98, u);
  } else if (move === "dolly-in") {
    const end = opts?.dolly ?? 0.9;
    distK = lerp(1.08, end, u);
    yaw += lerp(-0.04, 0.05, u);
  } else if (move === "dolly-out") {
    const end = opts?.dolly ?? 1.12;
    distK = lerp(0.94, end, u);
    yaw += lerp(0.04, -0.02, u);
  } else if (move === "crane") {
    elev0 = 0.12;
    elev1 = 0.32;
    yaw += lerp(-0.05, 0.08, u);
    distK = lerp(1.02, 0.97, u);
  } else if (move === "reveal") {
    // One slow push with a shallow yaw change. The end eases out so a quiet beat can sit still.
    elev0 = 0.34;
    elev1 = 0.24;
    yaw += lerp(-0.11, 0.09, u);
    distK = lerp(1.1, 0.94, u);
  } else {
    yaw += lerp(-0.025, 0.025, u);
    distK = lerp(1.02, 0.99, u);
  }
  const dist = base.distance * distK;
  const elev = lerp(elev0, elev1, u);
  let tx = base.target.x;
  let ty = base.target.y;
  let tz = base.target.z;
  if (move === "reveal" && opts?.focus) {
    const f = smoothstep(clamp((u - 0.42) / 0.3, 0, 1)) * 0.26;
    tx = lerp(tx, opts.focus.x, f);
    ty = lerp(ty, opts.focus.y, f * 0.5);
    tz = lerp(tz, opts.focus.z, f);
  }
  return {
    px: tx + Math.sin(yaw) * dist,
    py: ty + dist * elev,
    pz: tz + Math.cos(yaw) * dist,
    tx, ty, tz,
    fov: base.fov,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Per frame at 30fps. A teleport is many times these. */
export const CAMERA_LIMITS = {
  stepStuds: 2.4,
  turnRad: 0.25,
  closeFraction: 0.22,
  glanceFraction: 0.12,
  subtitleBand: 0.2,
  followNdc: 0.72,
} as const;

const KNEE_RIG = new Set(["thigh", "shin", "foot", "knee-ball"]);

function liveBlocks(blocks: Block[], t: number, duration: number, animation: Animation, beats?: Beats | ResolvedBeats): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    const pose = placement(block, 1, t, duration, animation, { x: 0, z: 0 }, resolveBeats(beats));
    if (!pose.visible) continue;
    out.push({ ...block, x: pose.x, y: pose.y, z: pose.z });
  }
  return out;
}

const STATIC_SUBJECT = new Set(["scene", "house", "tower", "tree", "flora", "grove", "lamp", "podium"]);

function selectSubject(subject: string | undefined, rest: Block[], posed: Block[]): Block[] {
  const want = subject || "scene";
  const source = STATIC_SUBJECT.has(want) ? rest : posed;
  const match = (block: Block): boolean => {
    if (block.tag === "ground") return false;
    if (want === "scene") return block.tag !== "vehicle";
    if (want === "walker") return block.tag === "character" && block.goalX !== undefined;
    if (want === "sitter") return block.tag === "character" && block.pose === "sit";
    if (want === "car") return block.tag === "vehicle";
    if (want === "tree") return block.tag === "tree";
    if (want === "flora") return block.tag === "flora";
    if (want === "grove") return block.tag === "tree" || block.tag === "flora";
    if (want === "house") return block.tag === "house" || block.tag === "roof";
    if (want === "tower") return block.tag === "tower";
    if (want === "podium") return block.tag === "platform";
    if (want === "lamp") return block.lamp === "fade" || block.lamp === "keep";
    if (want === "knee") return block.tag === "character" && block.goalX !== undefined && KNEE_RIG.has(block.rig ?? "");
    return false;
  };
  let picked = source.filter(match);
  if (want === "lamp") {
    const fade = picked.filter((block) => block.lamp === "fade");
    if (fade.length) picked = fade;
  }
  if (!picked.length && source !== rest) picked = rest.filter(match);
  return picked.length ? picked : rest.filter((block) => block.tag !== "ground" && block.tag !== "vehicle");
}

interface Aim {
  fov: number;
  pad: number;
  elev: number;
  yaw: number;
  minDist: number;
  maxDist: number;
  /** Shift the look target down so the subject sits above the subtitle band. */
  lift: number;
}

function aimFor(move: CameraBeat["move"], subject: string | undefined): Aim {
  if (subject === "knee") {
    return { fov: 32, pad: 1.45, elev: 0.38, yaw: -1.2, minDist: 2.6, maxDist: 3.6, lift: 0.55 };
  }
  if (subject === "tree" || subject === "grove") {
    return { fov: 28, pad: 1.45, elev: 0.3, yaw: 0.74, minDist: 4, maxDist: 80, lift: 0.4 };
  }
  if (move === "close") {
    return { fov: 26, pad: 1.7, elev: 0.22, yaw: 0.74, minDist: 2.8, maxDist: 80, lift: 0.34 };
  }
  if (move === "glance") {
    return { fov: 28, pad: 1.85, elev: 0.26, yaw: 0.72, minDist: 3.6, maxDist: 80, lift: 0.22 };
  }
  if (move === "follow") {
    return { fov: 30, pad: 2.05, elev: 0.26, yaw: 0.7, minDist: 5.2, maxDist: 80, lift: 0.14 };
  }
  return { fov: 32, pad: 1.12, elev: 0.32, yaw: 0.7, minDist: 9, maxDist: 90, lift: 0 };
}

function fitDistance(bounds: Bounds, fov: number, aspect: number, pad: number): number {
  const tanV = Math.tan((fov * Math.PI) / 180 / 2);
  const tanH = tanV * Math.max(aspect, 0.2);
  return Math.max((bounds.hx * pad) / tanH, (bounds.hy * pad) / tanV);
}

function poseAt(target: { x: number; y: number; z: number }, dist: number, yaw: number, elev: number, fov: number): Pose {
  return {
    px: target.x + Math.sin(yaw) * dist,
    py: target.y + dist * elev,
    pz: target.z + Math.cos(yaw) * dist,
    tx: target.x,
    ty: target.y,
    tz: target.z,
    fov,
  };
}

function beatPose(beat: CameraBeat, rest: Block[], posed: Block[], aspect: number): Pose {
  const subject = beat.subject || "scene";
  const aim = aimFor(beat.move, subject);
  const blocks = selectSubject(subject, rest, posed);
  const bounds = boundsOf(blocks);
  let dist = fitDistance(bounds, aim.fov, aspect, aim.pad);
  dist = clamp(dist, aim.minDist, aim.maxDist) * (beat.tightness ?? 1);
  const target = {
    x: bounds.cx,
    y: bounds.cy - bounds.hy * aim.lift,
    z: bounds.cz,
  };
  if (beat.move === "establish") {
    target.y = bounds.minY + (bounds.maxY - bounds.minY) * 0.46;
  }
  const yaw = aim.yaw;
  return poseAt(target, dist, yaw, aim.elev, aim.fov);
}

function blendPair(a: Pose, b: Pose, k: number): Pose {
  return {
    px: lerp(a.px, b.px, k),
    py: lerp(a.py, b.py, k),
    pz: lerp(a.pz, b.pz, k),
    tx: lerp(a.tx, b.tx, k),
    ty: lerp(a.ty, b.ty, k),
    tz: lerp(a.tz, b.tz, k),
    fov: lerp(a.fov, b.fov, k),
  };
}

/**
 * Camera along an eased path. Each beat is aimed at the subject's pose at this
 * exact time, then the two surrounding aims are blended. No cut.
 */
export function pathPose(
  blocks: Block[],
  path: CameraBeat[],
  t: number,
  duration: number,
  aspect: number,
  animation: Animation = "hold",
  beats?: Beats | ResolvedBeats,
): Pose {
  const ordered = [...path].sort((a, b) => a.at - b.at);
  const posed = liveBlocks(blocks, t, duration, animation, beats);
  const aims = ordered.map((beat) => beatPose(beat, blocks, posed, aspect));
  const u = clamp(t / Math.max(duration, 0.001), 0, 1);
  if (ordered.length === 1) return aims[0];
  if (u <= ordered[0].at) return aims[0];
  const last = ordered.length - 1;
  if (u >= ordered[last].at) return aims[last];
  let i = 0;
  while (i < last - 1 && ordered[i + 1].at < u) i += 1;
  const span = Math.max(0.0001, ordered[i + 1].at - ordered[i].at);
  const k = smoothstep((u - ordered[i].at) / span);
  return blendPair(aims[i], aims[i + 1], k);
}

export function liveSubjectBounds(
  blocks: Block[],
  subject: string,
  t: number,
  duration: number,
  animation: Animation = "hold",
  beats?: Beats | ResolvedBeats,
): Bounds {
  const posed = liveBlocks(blocks, t, duration, animation, beats);
  return boundsOf(selectSubject(subject, blocks, posed));
}

export function lookDirection(pose: Pose): { x: number; y: number; z: number } {
  const x = pose.tx - pose.px;
  const y = pose.ty - pose.py;
  const z = pose.tz - pose.pz;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

export function cameraStep(a: Pose, b: Pose): { move: number; turn: number } {
  const move = Math.hypot(b.px - a.px, b.py - a.py, b.pz - a.pz);
  const da = lookDirection(a);
  const db = lookDirection(b);
  const dot = clamp(da.x * db.x + da.y * db.y + da.z * db.z, -1, 1);
  return { move, turn: Math.acos(dot) };
}

export interface Projection {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  height: number;
  inFront: boolean;
}

/** Project an axis-aligned box. X/Y are NDC, -1..1. height is the fraction of the frame. */
export function projectBounds(pose: Pose, bounds: Bounds, aspect: number): Projection {
  const dir = lookDirection(pose);
  const up = { x: 0, y: 1, z: 0 };
  let rx = dir.y * up.z - dir.z * up.y;
  let ry = dir.z * up.x - dir.x * up.z;
  let rz = dir.x * up.y - dir.y * up.x;
  const rlen = Math.hypot(rx, ry, rz) || 1;
  rx /= rlen; ry /= rlen; rz /= rlen;
  const ux = ry * dir.z - rz * dir.y;
  const uy = rz * dir.x - rx * dir.z;
  const uz = rx * dir.y - ry * dir.x;
  const tanV = Math.tan((pose.fov * Math.PI) / 180 / 2);
  const tanH = tanV * Math.max(aspect, 0.2);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let inFront = true;
  const xs = [bounds.minX, bounds.maxX];
  const ys = [bounds.minY, bounds.maxY];
  const zs = [bounds.minZ, bounds.maxZ];
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const dx = x - pose.px;
    const dy = y - pose.py;
    const dz = z - pose.pz;
    const vx = dx * rx + dy * ry + dz * rz;
    const vy = dx * ux + dy * uy + dz * uz;
    const vz = dx * dir.x + dy * dir.y + dz * dir.z;
    if (vz < 0.05) inFront = false;
    const ndcX = vx / (Math.max(vz, 0.05) * tanH);
    const ndcY = vy / (Math.max(vz, 0.05) * tanV);
    minX = Math.min(minX, ndcX);
    maxX = Math.max(maxX, ndcX);
    minY = Math.min(minY, ndcY);
    maxY = Math.max(maxY, ndcY);
  }
  return { minX, maxX, minY, maxY, height: (maxY - minY) / 2, inFront };
}
