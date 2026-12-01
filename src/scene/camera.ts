import type { Block, CameraMove } from "../types.js";
import { clamp, smoothstep } from "./anim.js";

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
