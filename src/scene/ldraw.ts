import type { Block } from "../types.js";

/** Stud footprint and height in plates (a brick is 3 plates) for parts we can build without the library. */
export const LDRAW_PARTS: Record<string, { w: number; d: number; plates: number }> = {
  "3005.dat": { w: 1, d: 1, plates: 3 },
  "3004.dat": { w: 1, d: 2, plates: 3 },
  "3622.dat": { w: 1, d: 3, plates: 3 },
  "3010.dat": { w: 1, d: 4, plates: 3 },
  "3009.dat": { w: 1, d: 6, plates: 3 },
  "3008.dat": { w: 1, d: 8, plates: 3 },
  "3003.dat": { w: 2, d: 2, plates: 3 },
  "3002.dat": { w: 2, d: 3, plates: 3 },
  "3001.dat": { w: 2, d: 4, plates: 3 },
  "2456.dat": { w: 2, d: 6, plates: 3 },
  "3007.dat": { w: 2, d: 8, plates: 3 },
  "3024.dat": { w: 1, d: 1, plates: 1 },
  "3023.dat": { w: 1, d: 2, plates: 1 },
  "3623.dat": { w: 1, d: 3, plates: 1 },
  "3710.dat": { w: 1, d: 4, plates: 1 },
  "3666.dat": { w: 1, d: 6, plates: 1 },
  "3460.dat": { w: 1, d: 8, plates: 1 },
  "3022.dat": { w: 2, d: 2, plates: 1 },
  "3021.dat": { w: 2, d: 3, plates: 1 },
  "3020.dat": { w: 2, d: 4, plates: 1 },
  "3795.dat": { w: 2, d: 6, plates: 1 },
  "3034.dat": { w: 2, d: 8, plates: 1 },
  "3031.dat": { w: 4, d: 4, plates: 1 },
  "3035.dat": { w: 4, d: 8, plates: 1 },
};

/** A useful subset of the LDraw colour table. Unknown codes fall back to light gray. */
export const LDRAW_COLORS: Record<number, string> = {
  0: "#1b1b1b",
  1: "#0057b8",
  2: "#237841",
  3: "#008f9b",
  4: "#c91a09",
  5: "#c870a0",
  6: "#583927",
  7: "#9ba19d",
  8: "#6d6e5c",
  9: "#b4d2e3",
  14: "#f2cd37",
  15: "#ffffff",
  19: "#e4cd9e",
  25: "#fe8a18",
  27: "#bbe90b",
  28: "#958a73",
  70: "#582a12",
  71: "#a0a5a9",
  72: "#6c6e68",
  73: "#5a93db",
  78: "#fcc89b",
};

export interface LDrawPart {
  color: number;
  file: string;
  x: number;
  y: number;
  z: number;
  m: number[];
}

const LINE = /^1\s+(\d+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+([-\d.eE]+)\s+(\S+)/;

export function parseLDrawLines(text: string): LDrawPart[] {
  const out: LDrawPart[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("0")) continue;
    const m = line.match(LINE);
    if (!m) continue;
    const nums = m.slice(2, 14).map(Number);
    out.push({
      color: Number(m[1]),
      x: nums[0], y: nums[1], z: nums[2],
      m: nums.slice(3),
      file: m[14].replace(/\\/g, "/").split("/").pop()!.toLowerCase(),
    });
  }
  return out;
}

/**
 * Procedural placement for hand-written LDraw.
 * 20 LDU = 1 stud. LDraw Y is down, so world Y = -lduY / 20.
 * The part origin is treated as the brick centre (documented; the official
 * library path uses LDrawLoader and real part origins instead).
 * Axis-aligned yaw is honoured by swapping width and depth.
 */
export function ldrawToBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const part of parseLDrawLines(text)) {
    const spec = LDRAW_PARTS[part.file];
    if (!spec) continue;
    const [a, , c] = part.m;
    // Local +X axis in LDraw space, then into Y-up.
    const xx = a;
    const xz = c;
    const yaw90 = Math.abs(xx) < 0.2 && Math.abs(xz) > 0.8;
    const w = yaw90 ? spec.d : spec.w;
    const depth = yaw90 ? spec.w : spec.d;
    const plates = spec.plates;
    const h = plates * 0.4;
    blocks.push({
      x: part.x / 20,
      y: -part.y / 20,
      z: part.z / 20,
      w,
      h,
      d: depth,
      color: LDRAW_COLORS[part.color] ?? "#a0a5a9",
      shape: "studded",
      tag: "ldraw",
      order: 0,
    });
  }
  return blocks;
}
