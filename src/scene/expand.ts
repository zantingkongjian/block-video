import type { Block, ExpandedScene, SceneSpec, Style, TextMark, ThemeName } from "../types.js";
import { themeByName } from "./palette.js";
import { ldrawToBlocks } from "./ldraw.js";

interface Cell {
  x: number;
  z: number;
  wy: number;
  unit: "brick" | "plate" | "cube";
  color: string;
  voxel?: string;
  emissive?: string;
  transparent?: boolean;
  tag?: string;
}

const BH = 1.2;
const PH = 0.4;

function brickY(layer: number): number {
  return layer * BH + BH / 2;
}

function plateY(bottom: number): number {
  return bottom + PH / 2;
}

export function expandScene(scene: SceneSpec | undefined, style: Style, themeName: ThemeName, seed: number): ExpandedScene {
  const theme = themeByName(themeName);
  const C = theme.colors;
  const props = scene?.props?.length ? scene.props : [{ kind: "ground" as const }, { kind: "platform" as const }];
  const cells: Cell[] = [];
  const direct: Block[] = [];
  const texts: TextMark[] = [];
  const rng = mulberry32((scene?.seed ?? seed) >>> 0);

  for (const prop of props) {
    const at = prop.at ?? [0, 0];
    const x = at[0] ?? 0;
    const z = at.length === 3 ? (at[2] ?? 0) : (at[1] ?? 0);
    const y = at.length === 3 ? (at[1] ?? 0) : 0;
    const wall = prop.color || C.wall;
    const roof = prop.roof || C.roof;
    switch (prop.kind) {
      case "ground":
        addGround(cells, style, x, z, prop.size ?? 1, C);
        break;
      case "house":
        if (style === "voxel") addHouseVoxel(cells, x, z, wall, roof, C);
        else addHouseLego(cells, x, z, wall, roof, C);
        break;
      case "tower":
        if (style === "voxel") addTowerVoxel(cells, x, z, prop.height ?? 8, prop.color || C.stone, C);
        else addTowerLego(cells, x, z, prop.height ?? 7, prop.color || C.tower, roof, C);
        break;
      case "tree":
        if (style === "voxel") addTreeVoxel(cells, x, z, C, rng);
        else addTreeLego(cells, x, z, C, rng);
        break;
      case "character":
        if (style === "voxel") addCharacterVoxel(cells, x, z, C);
        else addCharacterLego(direct, x, z, C);
        break;
      case "path":
        addPath(cells, style, x, z, C);
        break;
      case "water":
        addWater(cells, style, x, z, C);
        break;
      case "hill":
        if (style === "voxel") addHillVoxel(cells, x, z, C);
        else addHillLego(cells, x, z, C);
        break;
      case "platform":
        if (style === "voxel") addPlatformVoxel(cells, x, z, C);
        else addPlatformLego(cells, direct, x, z, C);
        break;
      case "text":
        texts.push({
          text: (prop.text || "字").slice(0, 8),
          x,
          y,
          z,
          color: prop.color || C.accent,
        });
        break;
      default:
        break;
    }
  }

  let blocks = style === "voxel" ? cellsToVoxels(cells) : cellsToLego(cells);
  blocks = blocks.concat(direct);
  if (scene?.ldraw) blocks = blocks.concat(ldrawToBlocks(scene.ldraw));
  assignOrder(blocks);
  return { blocks, texts };
}

function addGround(cells: Cell[], style: Style, ox: number, oz: number, size: number, C: ReturnType<typeof themeByName>["colors"]): void {
  if (style === "voxel") {
    const n = Math.max(5, Math.round(7 * size));
    for (let x = -n; x <= n; x++) {
      for (let z = -n; z <= n; z++) {
        if (x * x + z * z > n * n + 1) continue;
        cells.push({ x: ox + x, z: oz + z, wy: 0.5, unit: "cube", color: "#ffffff", voxel: "grass", tag: "ground" });
      }
    }
    return;
  }
  const nx = Math.round(6 * size);
  const nz = Math.round(5 * size);
  for (let x = -nx; x <= nx; x++) {
    for (let z = -nz; z <= nz; z++) {
      cells.push({ x: ox + x, z: oz + z, wy: plateY(0), unit: "plate", color: C.pad, tag: "ground" });
    }
  }
}

function addHouseLego(cells: Cell[], ox: number, oz: number, wall: string, roof: string, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let x = ix - 5; x <= ix + 5; x++) {
    for (let z = iz - 4; z <= iz + 4; z++) {
      cells.push({ x, z, wy: plateY(0), unit: "plate", color: C.pad, tag: "house" });
    }
  }
  for (let layer = 0; layer < 5; layer++) {
    const wy = brickY(layer) + PH;
    for (let x = ix - 4; x <= ix + 4; x++) {
      const door = layer < 3 && (x === ix - 1 || x === ix);
      const win = layer === 2 && (x === ix - 3 || x === ix + 3);
      pushWall(cells, x, iz + 3, wy, door, win, wall, C.glass, "house");
    }
    for (let x = ix - 4; x <= ix + 4; x++) {
      const win = layer === 2 && (x === ix - 2 || x === ix + 2);
      pushWall(cells, x, iz - 3, wy, false, win, wall, C.glass, "house");
    }
    for (const x of [ix - 4, ix + 4]) {
      for (let z = iz - 2; z <= iz + 2; z++) {
        const win = layer === 2 && z === iz;
        pushWall(cells, x, z, wy, false, win, wall, C.glass, "house");
      }
    }
  }
  const roofBottom = PH + 5 * BH;
  fillPlate(cells, ix - 5, ix + 5, iz - 4, iz + 4, plateY(roofBottom), roof, "house");
  fillPlate(cells, ix - 5, ix + 5, iz - 3, iz + 3, plateY(roofBottom + PH), roof, "house");
  fillPlate(cells, ix - 5, ix + 5, iz - 2, iz + 2, plateY(roofBottom + PH * 2), roof, "house");
  fillPlate(cells, ix - 4, ix + 4, iz - 1, iz + 1, plateY(roofBottom + PH * 3), roof, "house");
  for (let layer = 0; layer < 3; layer++) {
    cells.push({ x: ix + 3, z: iz - 1, wy: brickY(layer) + roofBottom + PH * 3, unit: "brick", color: C.trunk, tag: "house" });
  }
  cells.push({
    x: ix + 3, z: iz - 1,
    wy: plateY(roofBottom + PH * 3 + 3 * BH),
    unit: "plate", color: "#3a3a3a", tag: "house",
  });
}

function pushWall(cells: Cell[], x: number, z: number, wy: number, door: boolean, win: boolean, wall: string, glass: string, tag: string): void {
  if (door) return;
  if (win) {
    cells.push({ x, z, wy, unit: "brick", color: glass, emissive: glass, transparent: true, tag });
    return;
  }
  cells.push({ x, z, wy, unit: "brick", color: wall, tag });
}

function fillPlate(cells: Cell[], x0: number, x1: number, z0: number, z1: number, wy: number, color: string, tag: string): void {
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) cells.push({ x, z, wy, unit: "plate", color, tag });
  }
}

function addHouseVoxel(cells: Cell[], ox: number, oz: number, _wall: string, _roof: string, _C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let x = ix - 4; x <= ix + 4; x++) {
    for (let z = iz - 3; z <= iz + 3; z++) {
      cells.push({ x, z, wy: 0.5, unit: "cube", color: "#fff", voxel: "plank", tag: "house" });
    }
  }
  for (let y = 1; y <= 4; y++) {
    for (let x = ix - 3; x <= ix + 3; x++) {
      const door = y <= 2 && (x === ix || x === ix - 1) ;
      const win = y === 2 && (x === ix - 2 || x === ix + 2);
      pushVoxWall(cells, x, iz + 3, y + 0.5, door, win);
    }
    for (let x = ix - 3; x <= ix + 3; x++) {
      const win = y === 2 && Math.abs(x - ix) === 1;
      pushVoxWall(cells, x, iz - 3, y + 0.5, false, win);
    }
    for (const x of [ix - 3, ix + 3]) {
      for (let z = iz - 2; z <= iz + 2; z++) {
        pushVoxWall(cells, x, z, y + 0.5, false, y === 2 && z === iz);
      }
    }
  }
  // stepped roof
  for (let step = 0; step < 3; step++) {
    const y = 5.5 + step;
    for (let x = ix - 4; x <= ix + 4; x++) {
      for (let z = iz - (3 - step); z <= iz + (3 - step); z++) {
        cells.push({ x, z, wy: y, unit: "cube", color: "#fff", voxel: "brick", tag: "house" });
      }
    }
  }
  cells.push({ x: ix + 2, z: iz - 1, wy: 8.5, unit: "cube", color: "#fff", voxel: "log", tag: "house" });
  cells.push({ x: ix + 2, z: iz - 1, wy: 9.5, unit: "cube", color: "#fff", voxel: "stone", tag: "house" });
}

function pushVoxWall(cells: Cell[], x: number, z: number, wy: number, door: boolean, win: boolean): void {
  if (door) return;
  if (win) {
    cells.push({ x, z, wy, unit: "cube", color: "#fff", voxel: "glass", emissive: "#f0d08a", transparent: true, tag: "house" });
    return;
  }
  cells.push({ x, z, wy, unit: "cube", color: "#fff", voxel: "plank", tag: "house" });
}

function addTowerLego(cells: Cell[], ox: number, oz: number, height: number, color: string, roof: string, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const h = Math.max(4, Math.min(14, Math.round(height)));
  for (let layer = 0; layer < h; layer++) {
    const wy = brickY(layer);
    for (let dx = 0; dx <= 1; dx++) {
      for (let dz = 0; dz <= 1; dz++) {
        const win = layer === Math.floor(h * 0.55) && dx === 0 && dz === 1;
        cells.push({
          x: ix + dx, z: iz + dz, wy,
          unit: "brick",
          color: win ? C.glass : color,
          emissive: win ? C.glass : undefined,
          transparent: win,
          tag: "tower",
        });
      }
    }
  }
  const top = h * BH;
  for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    cells.push({ x: ix + dx, z: iz + dz, wy: plateY(top), unit: "plate", color: roof, tag: "tower" });
  }
  cells.push({ x: ix, z: iz, wy: brickY(0) + top + PH, unit: "brick", color: roof, tag: "tower" });
  cells.push({ x: ix + 1, z: iz + 1, wy: brickY(0) + top + PH, unit: "brick", color: roof, tag: "tower" });
}

function addTowerVoxel(cells: Cell[], ox: number, oz: number, height: number, _color: string, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const h = Math.max(4, Math.min(16, Math.round(height)));
  for (let y = 0; y < h; y++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const edge = Math.abs(dx) === 1 || Math.abs(dz) === 1;
        const corner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
        const win = edge && !corner && y % 2 === 1 && y < h - 1;
        cells.push({
          x: ix + dx, z: iz + dz, wy: y + 0.5,
          unit: "cube",
          color: "#fff",
          voxel: win ? "glass" : "stone",
          emissive: win ? C.glass : undefined,
          transparent: win,
          tag: "tower",
        });
      }
    }
  }
}

function addTreeLego(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"], rng: () => number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let layer = 0; layer < 4; layer++) {
    cells.push({ x: ix, z: iz, wy: brickY(layer), unit: "brick", color: C.trunk, tag: "tree" });
  }
  const spots: Array<[number, number, number]> = [
    [0, 0, 4], [0, 0, 5], [0, 0, 6],
    [-1, 0, 4], [1, 0, 4], [0, -1, 4], [0, 1, 4],
    [-1, 0, 5], [1, 0, 5], [0, -1, 5], [0, 1, 5],
    [-1, 1, 4], [1, 1, 4], [-1, -1, 4], [1, -1, 4],
    [-1, 1, 5], [1, -1, 5],
  ];
  for (const [dx, dz, layer] of spots) {
    const corner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
    if (corner && rng() < 0.35) continue;
    cells.push({ x: ix + dx, z: iz + dz, wy: brickY(layer), unit: "brick", color: C.leaf, tag: "tree" });
  }
}

function addTreeVoxel(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"], rng: () => number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let y = 0; y < 4; y++) {
    cells.push({ x: ix, z: iz, wy: y + 0.5, unit: "cube", color: "#fff", voxel: "log", tag: "tree" });
  }
  for (let y = 3; y <= 6; y++) {
    const r = y === 6 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && rng() < 0.45) continue;
        if (y < 4 && dx === 0 && dz === 0) continue;
        cells.push({ x: ix + dx, z: iz + dz, wy: y + 0.5, unit: "cube", color: "#fff", voxel: "leaves", tag: "tree" });
      }
    }
  }
  void C;
}

function addCharacterLego(direct: Block[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const legH = 1.05;
  const torsoH = 1.15;
  const head = 0.92;
  const push = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, shape: Block["shape"] = "studded") => {
    direct.push({ x, y, z, w, h, d, color, shape, tag: "character", order: 0 });
  };
  push(ox - 0.32, legH / 2, oz, 0.7, legH, 0.85, C.pants);
  push(ox + 0.32, legH / 2, oz, 0.7, legH, 0.85, C.pants);
  const torsoY = legH + torsoH / 2;
  push(ox, torsoY, oz, 1.45, torsoH, 0.9, C.shirt);
  const armY = legH + torsoH * 0.55;
  push(ox - 1.0, armY, oz, 0.42, 0.85, 0.42, C.shirt);
  push(ox + 1.0, armY, oz, 0.42, 0.85, 0.42, C.skin);
  const headY = legH + torsoH + head / 2;
  push(ox, headY, oz, 1.0, head, 1.0, C.skin);
  push(ox, headY + head / 2 + 0.12, oz, 1.12, 0.26, 1.12, C.hair);
  push(ox - 0.22, headY + 0.06, oz + 0.5, 0.14, 0.14, 0.08, "#1c1c1c", "box");
  push(ox + 0.22, headY + 0.06, oz + 0.5, 0.14, 0.14, 0.08, "#1c1c1c", "box");
}

function addCharacterVoxel(cells: Cell[], ox: number, oz: number, _C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const put = (x: number, y: number, z: number, voxel: string) => {
    cells.push({ x, z, wy: y + 0.5, unit: "cube", color: "#fff", voxel, tag: "character" });
  };
  put(ix, 0, iz, "pants");
  put(ix, 1, iz, "pants");
  put(ix, 2, iz, "cloth");
  put(ix, 3, iz, "cloth");
  put(ix - 1, 3, iz, "cloth");
  put(ix + 1, 3, iz, "skin");
  put(ix, 4, iz, "head");
}

function addPath(cells: Cell[], style: Style, ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let i = 0; i < 6; i++) {
    for (let dx = 0; dx <= 1; dx++) {
      if (style === "voxel") {
        cells.push({ x: ix + dx, z: iz + i, wy: 0.52, unit: "cube", color: "#fff", voxel: "sand", tag: "path" });
      } else {
        cells.push({ x: ix + dx, z: iz + i, wy: plateY(PH), unit: "plate", color: C.path, tag: "path" });
      }
    }
  }
}

function addWater(cells: Cell[], style: Style, ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let x = 0; x < 4; x++) {
    for (let z = 0; z < 3; z++) {
      if (style === "voxel") {
        cells.push({
          x: ix + x, z: iz + z, wy: 0.35, unit: "cube", color: C.water, voxel: "water",
          transparent: true, tag: "water",
        });
      } else {
        cells.push({
          x: ix + x, z: iz + z, wy: plateY(0.02), unit: "plate", color: C.water,
          transparent: true, tag: "water",
        });
      }
    }
  }
}

function addHillVoxel(cells: Cell[], ox: number, oz: number, _C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const radii = [4, 3, 2];
  for (let layer = 0; layer < radii.length; layer++) {
    const r = radii[layer];
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        if (x * x + z * z > r * r + 1) continue;
        cells.push({ x: ix + x, z: iz + z, wy: layer + 0.5, unit: "cube", color: "#fff", voxel: "grass", tag: "hill" });
      }
    }
  }
}

function addHillLego(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const radii = [3, 2, 1];
  for (let layer = 0; layer < radii.length; layer++) {
    const r = radii[layer];
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        if (Math.abs(x) === r && Math.abs(z) === r) continue;
        cells.push({ x: ix + x, z: iz + z, wy: plateY(layer * PH), unit: "plate", color: C.leaf, tag: "hill" });
      }
    }
  }
}

function addPlatformLego(cells: Cell[], direct: Block[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let x = ix - 3; x <= ix + 3; x++) {
    for (let z = iz - 2; z <= iz + 2; z++) {
      cells.push({ x, z, wy: plateY(0), unit: "plate", color: C.pad, tag: "platform" });
      cells.push({ x, z, wy: plateY(PH), unit: "plate", color: "#d5d0c8", tag: "platform" });
    }
  }
  // A small camera body, centred on the podium.
  const by = PH * 2;
  direct.push({ x: ox, y: by + 0.55, z: oz, w: 3.2, h: 1.1, d: 1.6, color: C.device, shape: "studded", tag: "platform", order: 0 });
  direct.push({ x: ox, y: by + 1.15, z: oz - 0.15, w: 2.4, h: 0.28, d: 1.3, color: C.device, shape: "studded", tag: "platform", order: 0 });
  direct.push({
    x: ox, y: by + 0.58, z: oz + 0.82, w: 1.7, h: 0.72, d: 0.12,
    color: C.screen, shape: "box", emissive: C.screen, transparent: true, tag: "platform", order: 0,
  });
  direct.push({ x: ox, y: by + 0.58, z: oz + 0.95, w: 0.55, h: 0.55, d: 0.2, color: "#1a1c20", shape: "studded", tag: "platform", order: 0 });
}

function addPlatformVoxel(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let x = ix - 2; x <= ix + 2; x++) {
    for (let z = iz - 2; z <= iz + 2; z++) {
      cells.push({ x, z, wy: 0.5, unit: "cube", color: "#fff", voxel: "stone", tag: "platform" });
    }
  }
  for (let x = ix - 1; x <= ix + 1; x++) {
    cells.push({ x, z: iz, wy: 1.5, unit: "cube", color: "#fff", voxel: "cloth", tag: "platform" });
  }
  cells.push({
    x: ix, z: iz + 1, wy: 1.5, unit: "cube", color: C.screen, voxel: "glass",
    emissive: C.screen, transparent: true, tag: "platform",
  });
}

function cellsToVoxels(cells: Cell[]): Block[] {
  const byPos = new Map<string, Block>();
  for (const c of cells) {
    const key = `${c.x}|${c.wy.toFixed(2)}|${c.z}`;
    const h = c.tag === "water" ? 0.72 : 1;
    byPos.set(key, {
      x: c.x, y: c.wy, z: c.z, w: 1, h, d: 1,
      color: c.color, shape: "box", voxel: c.voxel, emissive: c.emissive,
      transparent: c.transparent, tag: c.tag, order: 0,
    });
  }
  return [...byPos.values()];
}

function cellsToLego(cells: Cell[]): Block[] {
  const unique = new Map<string, Cell>();
  for (const c of cells) unique.set(`${c.x}|${c.z}|${c.wy.toFixed(3)}`, c);
  const groups = new Map<string, Cell[]>();
  for (const c of unique.values()) {
    const key = [
      c.wy.toFixed(3), c.unit, c.color, c.emissive ?? "", c.tag ?? "", c.transparent ? "t" : "",
    ].join("|");
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  }
  const blocks: Block[] = [];
  for (const group of groups.values()) {
    const sample = group[0];
    const xs = group.map((c) => c.x);
    const zs = group.map((c) => c.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const set = new Set(group.map((c) => `${c.x},${c.z}`));
    const used = new Set<string>();
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const id = `${x},${z}`;
        if (!set.has(id) || used.has(id)) continue;
        let w = 1;
        while (w < 8 && set.has(`${x + w},${z}`) && !used.has(`${x + w},${z}`)) w++;
        let d = 1;
        const dMax = w === 1 ? 8 : 2;
        while (d < dMax) {
          let ok = true;
          for (let i = 0; i < w; i++) {
            const k = `${x + i},${z + d}`;
            if (!set.has(k) || used.has(k)) ok = false;
          }
          if (!ok) break;
          d++;
        }
        for (let iz = 0; iz < d; iz++) for (let ix = 0; ix < w; ix++) used.add(`${x + ix},${z + iz}`);
        blocks.push({
          x: x + (w - 1) / 2,
          y: sample.wy,
          z: z + (d - 1) / 2,
          w, d,
          h: sample.unit === "plate" ? PH : BH,
          color: sample.color,
          shape: "studded",
          emissive: sample.emissive,
          transparent: sample.transparent,
          tag: sample.tag,
          order: 0,
        });
      }
    }
  }
  return blocks;
}

export function orderBlocks(blocks: Block[]): void {
  assignOrder(blocks);
}

function assignOrder(blocks: Block[]): void {
  const indexed = blocks.map((b, i) => ({ b, i }));
  indexed.sort((p, q) => p.b.y - q.b.y || p.b.z - q.b.z || p.b.x - q.b.x || p.i - q.i);
  indexed.forEach((p, order) => { p.b.order = order; });
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
