import type { Animation, Block } from "../types.js";

export interface Placement {
  x: number;
  y: number;
  z: number;
  visible: boolean;
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function smoothstep(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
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
): Placement {
  const n = Math.max(count - 1, 1);
  const k = block.order / n;
  const base = { x: block.x, y: block.y, z: block.z };
  if (mode === "hold") return { ...base, visible: true };

  if (mode === "build") {
    const window = Math.max(0.4, duration * 0.62);
    const start = k * window;
    const fall = 0.34;
    const u = (t - start) / fall;
    if (u <= 0) return { ...base, y: base.y + 7, visible: false };
    const e = u >= 1 ? 1 : 1 - (1 - u) ** 3;
    const drop = (1 - e) * (4.2 + (block.order % 5) * 0.28);
    return { ...base, y: base.y + drop, visible: true };
  }

  if (mode === "collapse") {
    const start = duration * 0.42 + (1 - k) * duration * 0.28;
    const u = clamp((t - start) / 0.5, 0, 1);
    const fall = u * u;
    return {
      x: base.x + (base.x - center.x) * fall * 0.18,
      y: base.y - fall * 7,
      z: base.z + (base.z - center.z) * fall * 0.18,
      visible: true,
    };
  }

  const start = duration * 0.4 + k * duration * 0.12;
  const u = clamp((t - start) / 0.55, 0, 1);
  const dx = base.x - center.x;
  const dz = base.z - center.z;
  const len = Math.hypot(dx, dz) || 1;
  const push = u * u * 9;
  return {
    x: base.x + (dx / len) * push,
    y: base.y + u * u * 3.2,
    z: base.z + (dz / len) * push,
    visible: true,
  };
}
