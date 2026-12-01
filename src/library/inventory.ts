import type { Block, PropKind } from "../types.js";

interface Row {
  id: string;
  layer: "primitive" | "kit";
  kind: PropKind;
  label: string;
  summary: string;
  keywords: string[];
}

/**
 * Counting (see docs/library.md):
 * one primitive id is one component, one kit id is one component.
 * Recolors, outfits, and animations are not components.
 * Primitives are one code path: footprint × height × top (studs, smooth, round, cone).
 */

export interface PartSize {
  w: number;
  d: number;
  h: number;
  shape: Block["shape"];
}

export interface KitPiece {
  part: string;
  dx: number;
  dy: number;
  dz: number;
  /** Swap width and depth so a long brick can run across the view. */
  turn?: boolean;
  ink: "wall" | "roof" | "leaf" | "trunk" | "path" | "stone" | "pad" | "glass" | "door" | "shirt" | "pants" | "skin" | "hair" | "accent";
}

const FOOTPRINTS: Array<[number, number, string]> = [
  [1, 1, "1x1"],
  [1, 2, "1x2"],
  [1, 3, "1x3"],
  [1, 4, "1x4"],
  [1, 6, "1x6"],
  [1, 8, "1x8"],
  [2, 2, "2x2"],
  [2, 3, "2x3"],
  [2, 4, "2x4"],
  [2, 6, "2x6"],
  [2, 8, "2x8"],
  [4, 4, "4x4"],
];

const PARTS = new Map<string, PartSize>();

function addPart(id: string, size: PartSize, label: string, summary: string, out: Row[]): void {
  PARTS.set(id, size);
  out.push({
    id,
    layer: "primitive",
    kind: "platform",
    label,
    summary,
    keywords: [],
  });
}

function primitives(): Row[] {
  const out: Row[] = [];
  for (const [w, d, name] of FOOTPRINTS) {
    addPart(`brick-${name}`, { w, d, h: 1.2, shape: "studded" }, `砖 ${name}`, "一块带凸点的砖，按底面生成。", out);
    addPart(`plate-${name}`, { w, d, h: 0.4, shape: "studded" }, `板 ${name}`, "一块薄板，顶上有凸点。", out);
    addPart(`tile-${name}`, { w, d, h: 0.4, shape: "box" }, `光面 ${name}`, "一块没有凸点的薄板。", out);
  }
  addPart("round-1x1", { w: 1, d: 1, h: 1.2, shape: "round" }, "圆砖 1x1", "一颗圆柱砖。", out);
  addPart("round-2x2", { w: 2, d: 2, h: 1.2, shape: "round" }, "圆砖 2x2", "一颗粗圆柱。", out);
  addPart("cone-1x1", { w: 1, d: 1, h: 1.2, shape: "cone" }, "锥 1x1", "一颗小圆锥。", out);
  addPart("cone-2x2", { w: 2, d: 2, h: 1.6, shape: "cone" }, "锥 2x2", "一颗大圆锥。", out);
  return out;
}

const KIT_RECIPES: Record<string, KitPiece[]> = {
  sapling: [
    { part: "brick-1x1", dx: 0, dy: 0.6, dz: 0, ink: "trunk" },
    { part: "brick-2x2", dx: 0, dy: 1.8, dz: 0, ink: "leaf" },
  ],
  hedge: [
    { part: "brick-1x6", dx: 0, dy: 0.6, dz: 0, ink: "leaf" },
    { part: "plate-1x6", dx: 0, dy: 1.4, dz: 0, ink: "leaf" },
  ],
  shed: [
    { part: "brick-2x4", dx: 0, dy: 0.6, dz: 0, ink: "wall" },
    { part: "brick-2x4", dx: 0, dy: 1.8, dz: 0, ink: "wall" },
    { part: "tile-2x4", dx: 0, dy: 2.6, dz: 0, ink: "roof" },
  ],
  bollard: [
    { part: "round-1x1", dx: 0, dy: 0.6, dz: 0, ink: "stone" },
    { part: "cone-1x1", dx: 0, dy: 1.7, dz: 0, ink: "stone" },
  ],
  "low-wall": [
    { part: "brick-1x8", dx: 0, dy: 0.6, dz: 0, ink: "stone" },
    { part: "plate-1x8", dx: 0, dy: 1.4, dz: 0, ink: "stone" },
  ],
  crate: [
    { part: "brick-2x2", dx: 0, dy: 0.6, dz: 0, ink: "path" },
  ],
  "lamp-post": [
    { part: "brick-1x1", dx: 0, dy: 0.6, dz: 0, ink: "stone" },
    { part: "brick-1x1", dx: 0, dy: 1.8, dz: 0, ink: "stone" },
    { part: "cone-1x1", dx: 0, dy: 3, dz: 0, ink: "glass" },
  ],
  signpost: [
    { part: "brick-1x1", dx: 0, dy: 0.6, dz: 0, ink: "trunk" },
    { part: "tile-1x2", dx: 0, dy: 1.5, dz: 0, ink: "wall" },
  ],
  cabin: [
    { part: "brick-4x4", dx: 0, dy: 0.6, dz: 0, ink: "wall" },
    { part: "brick-2x4", dx: 0, dy: 1.8, dz: 0, ink: "wall" },
    { part: "brick-2x4", dx: 0, dy: 3, dz: 0, ink: "wall" },
    { part: "tile-4x4", dx: 0, dy: 3.9, dz: 0, ink: "roof" },
    { part: "tile-1x2", dx: 0, dy: 1.5, dz: 2.1, ink: "door" },
    { part: "tile-1x2", dx: 1.2, dy: 2.7, dz: 2.1, ink: "glass" },
  ],
  pine: [
    { part: "brick-1x1", dx: 0, dy: 0.6, dz: 0, ink: "trunk" },
    { part: "brick-1x1", dx: 0, dy: 1.8, dz: 0, ink: "trunk" },
    { part: "brick-2x2", dx: 0, dy: 2.8, dz: 0, ink: "leaf" },
    { part: "cone-2x2", dx: 0, dy: 4.2, dz: 0, ink: "leaf" },
  ],
  bush: [
    { part: "round-2x2", dx: 0, dy: 0.6, dz: 0, ink: "leaf" },
    { part: "plate-2x2", dx: 0, dy: 1.3, dz: 0, ink: "leaf" },
  ],
  fence: [
    { part: "round-1x1", dx: -3.2, dy: 0.6, dz: 0, ink: "stone" },
    { part: "round-1x1", dx: 3.2, dy: 0.6, dz: 0, ink: "stone" },
    { part: "brick-1x8", dx: 0, dy: 0.9, dz: 0, turn: true, ink: "stone" },
  ],
  curb: [
    { part: "plate-2x8", dx: 0, dy: 0.45, dz: 0, turn: true, ink: "path" },
  ],
  passerby: [
    { part: "brick-1x2", dx: 0, dy: 0.5, dz: 0, ink: "pants" },
    { part: "brick-1x1", dx: 0, dy: 1.5, dz: 0, ink: "shirt" },
    { part: "round-1x1", dx: 0, dy: 2.4, dz: 0, ink: "skin" },
    { part: "plate-1x1", dx: 0, dy: 3.05, dz: 0, ink: "hair" },
    { part: "cone-1x1", dx: 0, dy: 3.6, dz: 0, ink: "accent" },
  ],
  "passerby-bag": [
    { part: "brick-1x2", dx: 0, dy: 0.5, dz: 0, ink: "pants" },
    { part: "brick-1x1", dx: 0, dy: 1.5, dz: 0, ink: "shirt" },
    { part: "round-1x1", dx: 0, dy: 2.4, dz: 0, ink: "skin" },
    { part: "brick-1x1", dx: 0.7, dy: 1.3, dz: 0, ink: "path" },
  ],
};

function kits(): Row[] {
  const rows: Array<[string, string, string]> = [
    ["sapling", "小树", "两块零件：树干和一团树冠。远处用这个，不放整棵橡树。"],
    ["hedge", "树篱", "一条矮绿篱，由一条砖和一块板叠成。"],
    ["shed", "棚屋", "两层砖加一块光面屋顶。远处的房子用这个，不是完整小屋。"],
    ["bollard", "石柱", "一根圆砖加一个小锥。"],
    ["low-wall", "矮墙", "一条长砖加一块板。"],
    ["crate", "木箱", "一块 2x2 砖。"],
    ["lamp-post", "路灯", "两块砖加一个锥。锥是灯，不单独做一套模型。"],
    ["signpost", "路牌", "一根砖加一块光面板。"],
    ["cabin", "小屋块", "四块墙砖、一块屋顶、一扇门和一扇窗。比两块砖加一块瓦更像房子。"],
    ["pine", "松树", "两节树干、一层树冠和一个锥。比小树更高。"],
    ["bush", "灌木", "一颗圆砖加一块板。"],
    ["fence", "栏杆", "两根柱加一条横砖。"],
    ["curb", "路沿", "一条路板，用来把小路接到远处。"],
    ["passerby", "路人", "五块零件的站立人：腿、衣服、头、头发、帽子。不走路，也不是换色。"],
    ["passerby-bag", "拎包的人", "和路人不同的是肩上一块包，没有帽子。"],
  ];
  return rows.map(([id, label, summary]) => ({
    id,
    layer: "kit" as const,
    kind: "platform" as const,
    label,
    summary,
    keywords: [],
  }));
}

let cached: Row[] | null = null;

export function generatedAssets(): Row[] {
  if (cached) return cached;
  cached = [...primitives(), ...kits()];
  return cached;
}

export function partSize(id: string): PartSize | undefined {
  if (!PARTS.size) generatedAssets();
  return PARTS.get(id);
}

export function kitRecipe(id: string): KitPiece[] | undefined {
  return KIT_RECIPES[id];
}

export function inventoryCounts(): { total: number; primitives: number; kits: number } {
  const items = generatedAssets();
  return {
    primitives: items.filter((item) => item.layer === "primitive").length,
    kits: items.filter((item) => item.layer === "kit").length,
    total: items.length,
  };
}
