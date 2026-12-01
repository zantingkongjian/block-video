import type { Block, ExpandedScene, Prop, SceneSpec, Style, TextMark, ThemeName } from "../types.js";
import { themeByName } from "./palette.js";
import { ldrawToBlocks } from "./ldraw.js";
import { OAK, SEAT_TOP, TILE, WALKER, assetById, defaultAssetId, figureRecipe, houseRecipe, outfitById, treeRecipe } from "../library/catalog.js";
import { kitRecipe, partSize, type KitPiece } from "../library/inventory.js";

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
  lamp?: "keep" | "fade";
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
  const houses = props
    .filter((prop) => prop.kind === "house")
    .map((prop) => groundXZ(prop.at));

  for (const prop of props) {
    const at = groundXZ(prop.at);
    let x = at.x;
    let z = at.z;
    const y = prop.at?.length === 3 ? (prop.at[1] ?? 0) : 0;
    const wall = prop.color || C.wall;
    const roof = prop.roof || C.roof;
    useAsset(prop);
    switch (prop.kind) {
      case "ground":
        addGround(cells, style, x, z, prop.size ?? 1, C);
        break;
      case "house":
        if (style === "voxel") addHouseVoxel(cells, x, z, wall, roof, C);
        else addHouseLego(cells, x, z, wall, roof, C, prop.asset);
        break;
      case "tower":
        if (style === "voxel") addTowerVoxel(cells, x, z, prop.height ?? 8, prop.color || C.stone, C);
        else addTowerLego(cells, x, z, prop.height ?? 7, prop.color || C.tower, roof, C);
        break;
      case "tree": {
        const placed = clearTree(x, z, houses);
        x = placed.x;
        z = placed.z;
        if (style === "voxel") addTreeVoxel(cells, x, z, C, rng);
        else addTreeLego(cells, x, z, C, treeRecipe(prop.asset));
        break;
      }
      case "character": {
        const placed = clearCharacter(x, z, houses);
        x = placed.x;
        z = placed.z;
        const goal = prop.to ? clearCharacter(groundXZ(prop.to).x, groundXZ(prop.to).z, houses) : undefined;
        if (style === "voxel") addCharacterVoxel(cells, x, z, C);
        else if (prop.asset === "walker") addWalker(direct, x, z, goal, prop);
        else addCharacterLego(direct, x, z, goal, C, prop.asset, prop.color);
        break;
      }
      case "path":
        addPath(cells, style, x, z, C, prop.size);
        break;
      case "water":
        addWater(cells, style, x, z, C);
        break;
      case "hill":
        if (style === "voxel") addHillVoxel(cells, x, z, C);
        else addHillLego(cells, x, z, C);
        break;
      case "flora":
        if (style === "voxel") addFloraVoxel(cells, x, z);
        else addFloraLego(cells, x, z, C);
        break;
      case "seat":
        if (style === "voxel") addBenchVoxel(cells, x, z);
        else addBenchLego(direct, x, z, C);
        break;
      case "vehicle":
        if (style === "voxel") addVehicleVoxel(cells, x, z);
        else addVehicleLego(direct, prop, C);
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

  if (style === "lego" && props.some((prop) => prop.kind === "ground")) dressWorld(cells, direct, C);
  let blocks = style === "voxel" ? cellsToVoxels(cells) : cellsToLego(cells);
  blocks = blocks.concat(direct);
  if (scene?.ldraw) blocks = blocks.concat(ldrawToBlocks(scene.ldraw));
  assignOrder(blocks);
  assignDelays(blocks);
  return { blocks, texts };
}

function groundXZ(at?: number[]): { x: number; z: number } {
  if (!at) return { x: 0, z: 0 };
  return {
    x: at[0] ?? 0,
    z: at.length === 3 ? (at[2] ?? 0) : (at[1] ?? 0),
  };
}

/** Push a tree off a house roof. Leaf radius is 1.5 studs; the roof reaches 5.5. */
function clearTree(x: number, z: number, houses: Array<{ x: number; z: number }>): { x: number; z: number } {
  let px = Math.round(x);
  let pz = Math.round(z);
  for (const house of houses) {
    const hx = Math.round(house.x);
    const hz = Math.round(house.z);
    for (let guard = 0; guard < 8; guard++) {
      const dx = px - hx;
      const dz = pz - hz;
      if (Math.abs(dx) >= 8 || Math.abs(dz) >= 7) break;
      if (Math.abs(dx) >= Math.abs(dz)) px += dx >= 0 ? 1 : -1;
      else pz += dz >= 0 ? 1 : -1;
    }
  }
  return { x: px, z: pz };
}

/** Keep a minifig outside the wall volume so a walk cannot pass through brick. */
function clearCharacter(x: number, z: number, houses: Array<{ x: number; z: number }>): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const house of houses) {
    const hx = Math.round(house.x);
    const hz = Math.round(house.z);
    const dx = px - hx;
    const dz = pz - hz;
    const limitX = 5.6;
    const limitZ = 4.6;
    if (Math.abs(dx) >= limitX || Math.abs(dz) >= limitZ) continue;
    const penX = limitX - Math.abs(dx);
    const penZ = limitZ - Math.abs(dz);
    if (penZ <= penX) pz += (dz >= 0 ? 1 : -1) * (penZ + 0.02);
    else px += (dx >= 0 ? 1 : -1) * (penX + 0.02);
  }
  return { x: px, z: pz };
}

function shadeHex(hex: string, delta: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.max(0, Math.min(255, ((n >> shift) & 255) + delta));
  return `#${[channel(16), channel(8), channel(0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Studded plates past the stage, then a cheap ring of reused kits. Far pieces are a few bricks, not a second city. */
function dressWorld(cells: Cell[], direct: Block[], C: ReturnType<typeof themeByName>["colors"]): void {
  const pad = C.pad;
  const alt = shadeHex(pad, -28);
  const sand = C.sand;
  let edgeX = 8;
  let edgeZ = 8;
  for (const cell of cells) {
    if (cell.tag !== "ground") continue;
    edgeX = Math.max(edgeX, Math.abs(cell.x) + 0.5);
    edgeZ = Math.max(edgeZ, Math.abs(cell.z) + 0.5);
  }
  const reach = 52;
  const step = 26;
  const strips: Array<[number, number, number, number]> = [
    [-reach, reach, edgeZ, reach],
    [-reach, reach, -reach, -edgeZ],
    [-reach, -edgeX, -edgeZ, edgeZ],
    [edgeX, reach, -edgeZ, edgeZ],
  ];
  let tile = 0;
  for (const [x0, x1, z0, z1] of strips) {
    for (let x = x0; x < x1 - 0.5; x += step) {
      for (let z = z0; z < z1 - 0.5; z += step) {
        const w = Math.min(step, x1 - x) - 0.2;
        const d = Math.min(step, z1 - z) - 0.2;
        if (w < 4 || d < 4) continue;
        const band = tile++;
        const color = band % 5 === 0 ? sand : band % 2 === 0 ? pad : alt;
        direct.push({
          x: x + w / 2, y: plateY(0), z: z + d / 2, w, d, h: PH,
          color, shape: "box", tag: "ground", order: 0,
        });
      }
    }
  }
  if (edgeX >= 10) packNeighborhood(direct, C);
  else {
    placeKit(direct, "shed", 24, -18, C);
    placeKit(direct, "shed", -26, -14, C);
    placeKit(direct, "sapling", 10, -20, C);
    placeKit(direct, "sapling", -14, -22, C);
    placeKit(direct, "hedge", 18, 16, C);
    placeKit(direct, "lamp-post", -8, -16, C);
    placeKit(direct, "low-wall", 6, 18, C);
    placeKit(direct, "bollard", 16, -8, C);
  }
}

/** Denser ring for the large outdoor plate. Kept off the walker, the car, and the bench. */
function packNeighborhood(direct: Block[], C: ReturnType<typeof themeByName>["colors"]): void {
  for (const [x, z] of [[-18, -16], [16, -13], [0, -26], [-22, -6], [22, -4]] as Array<[number, number]>) {
    placeKit(direct, "cabin", x, z, C);
  }
  for (const [x, z] of [[-10, -24], [12, -22], [8, -11], [-16, -8], [20, 6]] as Array<[number, number]>) {
    placeKit(direct, "pine", x, z, C);
  }
  for (const [x, z] of [[6, -10], [-8, -12], [14, 8], [-12, 12], [4, 16]] as Array<[number, number]>) {
    placeKit(direct, "bush", x, z, C);
  }
  for (const [x, z] of [[-16, -6], [10, -6], [-8, 14], [12, 16]] as Array<[number, number]>) {
    placeKit(direct, "hedge", x, z, C);
  }
  for (const [x, z] of [[-14, 13], [8, 15]] as Array<[number, number]>) {
    placeKit(direct, "fence", x, z, C);
  }
  for (const [x, z] of [[-12, -5], [14, -3], [-2, -18], [18, 8]] as Array<[number, number]>) {
    placeKit(direct, "lamp-post", x, z, C);
  }
  placeKit(direct, "passerby", 9, -15, C);
  placeKit(direct, "passerby-bag", -14, -11, C);
  for (const [x, z] of [[-20, -1], [18, -1], [0, -30]] as Array<[number, number]>) {
    placeKit(direct, "curb", x, z, C);
  }
  placeKit(direct, "signpost", -20, 4, C);
  placeKit(direct, "crate", 18, 2, C);
}

function placeKit(
  direct: Block[],
  id: string,
  x: number,
  z: number,
  C: ReturnType<typeof themeByName>["colors"],
): void {
  const recipe = kitRecipe(id);
  if (!recipe) return;
  for (const piece of recipe) {
    const size = partSize(piece.part);
    if (!size) continue;
    direct.push({
      x: x + piece.dx,
      y: piece.dy,
      z: z + piece.dz,
      w: piece.turn ? size.d : size.w,
      d: piece.turn ? size.w : size.d,
      h: size.h,
      color: inkOf(piece, C),
      shape: size.shape,
      tag: "scenery",
      order: 0,
    });
  }
}

function inkOf(piece: KitPiece, C: ReturnType<typeof themeByName>["colors"]): string {
  return C[piece.ink];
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

function useAsset(prop: Prop): void {
  const id = prop.asset ?? defaultAssetId(prop.kind);
  if (!id) return;
  const asset = assetById(id);
  if (!asset) throw new Error("未知素材 " + id);
  if (asset.kind !== prop.kind) throw new Error(`素材 ${id} 不是 ${prop.kind}`);
}

function addHouseLego(cells: Cell[], ox: number, oz: number, wall: string, roofColor: string, C: ReturnType<typeof themeByName>["colors"], assetId?: string): void {
  const spec = houseRecipe(assetId);
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const xOut = spec.wallHalfX + spec.overhang;
  const zOut = spec.wallHalfZ + spec.overhang;
  for (let x = ix - xOut; x <= ix + xOut; x++) {
    for (let z = iz - zOut; z <= iz + zOut; z++) {
      cells.push({ x, z, wy: plateY(0), unit: "plate", color: C.pad, tag: "ground" });
    }
  }
  for (let layer = 0; layer < spec.courses; layer++) {
    const wy = brickY(layer) + PH;
    for (let x = ix - spec.wallHalfX; x <= ix + spec.wallHalfX; x++) {
      const door = layer < spec.doorCourses && spec.doorXs.includes(x - ix);
      const win = spec.frontWindows.find((item) => layer === spec.windowCourse && x - ix === item.dx);
      pushWall(cells, x, iz + spec.wallHalfZ, wy, door, Boolean(win), wall, C.glass, "house", win?.lamp);
    }
    for (let x = ix - spec.wallHalfX; x <= ix + spec.wallHalfX; x++) {
      const win = spec.backWindows.find((item) => layer === spec.windowCourse && x - ix === item.dx);
      pushWall(cells, x, iz - spec.wallHalfZ, wy, false, Boolean(win), wall, C.glass, "house", win?.lamp);
    }
    for (const side of [-spec.wallHalfX, spec.wallHalfX]) {
      for (let z = iz - (spec.wallHalfZ - 1); z <= iz + (spec.wallHalfZ - 1); z++) {
        const win = spec.sideWindow && layer === spec.windowCourse && z === iz;
        pushWall(cells, ix + side, z, wy, false, win, wall, C.glass, "house", win ? "keep" : undefined);
      }
    }
  }
  const roofBottom = PH + spec.courses * BH;
  for (let layer = 0; layer < 4; layer++) {
    const halfX = layer === 3 ? spec.wallHalfX : xOut;
    const halfZ = zOut - layer;
    fillPlate(cells, ix - halfX, ix + halfX, iz - halfZ, iz + halfZ, plateY(roofBottom + PH * layer), roofColor, "roof");
  }
  for (let layer = 0; layer < spec.chimney.courses; layer++) {
    cells.push({
      x: ix + spec.chimney.dx,
      z: iz + spec.chimney.dz,
      wy: brickY(layer) + roofBottom + PH * 3,
      unit: "brick",
      color: C.trunk,
      tag: "house",
    });
  }
  cells.push({
    x: ix + spec.chimney.dx,
    z: iz + spec.chimney.dz,
    wy: plateY(roofBottom + PH * 3 + spec.chimney.courses * BH),
    unit: "plate",
    color: "#3a3a3a",
    tag: "roof",
  });
}

function pushWall(
  cells: Cell[],
  x: number,
  z: number,
  wy: number,
  door: boolean,
  win: boolean,
  wall: string,
  glass: string,
  tag: string,
  lamp?: "keep" | "fade",
): void {
  if (door) return;
  if (win) {
    cells.push({ x, z, wy, unit: "brick", color: glass, emissive: glass, transparent: true, tag, lamp: lamp ?? "keep" });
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

function addTreeLego(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"], spec = OAK): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (let layer = 0; layer < spec.trunkCourses; layer++) {
    cells.push({ x: ix, z: iz, wy: brickY(layer), unit: "brick", color: C.trunk, tag: "tree" });
  }
  for (const [dx, dz, layer] of spec.canopy) {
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

function addWalker(
  direct: Block[],
  ox: number,
  oz: number,
  goal: { x: number; z: number } | undefined,
  prop: Prop,
): void {
  const spec = WALKER;
  const look = outfitById(prop.outfit);
  const pose: Block["pose"] = prop.pose === "sit" ? "sit" : "stand";
  const stand = spec.foot + spec.thigh + spec.shin;
  const push = (
    lx: number,
    y: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rig: Block["rig"],
    phase: number,
    joint: number,
    shape: Block["shape"] = "studded",
  ) => {
    direct.push({
      x: ox + lx, y, z: oz + lz, w, h, d, color, shape,
      tag: "character", order: 0, rig, phase, joint, pose,
      rootX: ox, rootZ: oz, localX: lx, localZ: lz,
      goalX: goal?.x, goalZ: goal?.z,
    });
  };
  const side = (phase: 0 | 1) => (phase === 0 ? -1 : 1) * spec.stance;
  for (const phase of [0, 1] as const) {
    const lx = side(phase);
    push(lx, stand, 0, 0.2, 0.2, 0.2, look.joint, "hip-ball", phase, 0, "box");
    const thighH = spec.thigh * 0.78;
    push(lx, stand - thighH / 2, 0, 0.28, thighH, 0.3, look.pants, "thigh", phase, thighH / 2);
    push(lx, stand - spec.thigh, 0, 0.18, 0.18, 0.18, look.joint, "knee-ball", phase, 0, "box");
    const shinH = spec.shin * 0.78;
    push(lx, stand - spec.thigh - shinH / 2, 0, 0.24, shinH, 0.26, look.pants, "shin", phase, shinH / 2);
    push(lx, spec.foot / 2, 0.06, 0.32, spec.foot, 0.48, look.shoe, "foot", phase, 0);
    const armX = (phase === 0 ? -1 : 1) * 0.56;
    const shoulderY = stand + spec.shoulder;
    const upperH = spec.upperArm * 0.78;
    push(armX, shoulderY - upperH / 2, 0, 0.22, upperH, 0.22, look.shirt, "upper-arm", phase, upperH / 2);
    push(armX, shoulderY - spec.upperArm, 0, 0.14, 0.14, 0.14, look.joint, "elbow-ball", phase, 0, "box");
    const foreH = spec.foreArm * 0.78;
    push(armX, shoulderY - spec.upperArm - foreH / 2, 0, 0.2, foreH, 0.2, look.skin, "forearm", phase, foreH / 2);
  }
  push(0, stand + 0.12, 0, 0.72, 0.28, 0.42, look.pants, "body", 0, 0);
  push(0, stand + 0.4, 0, 0.84, 0.34, 0.46, look.shirt, "body", 0, 0);
  push(0, stand + 0.66, 0, 0.76, 0.26, 0.4, look.shirt, "body", 0, 0);
  push(0, stand + spec.shoulder, 0, 1.16, 0.16, 0.4, look.shirt, "body", 0, 0);
  push(-0.52, stand + spec.shoulder + 0.02, 0, 0.22, 0.14, 0.28, look.shirt, "body", 0, 0);
  push(0.52, stand + spec.shoulder + 0.02, 0, 0.22, 0.14, 0.28, look.shirt, "body", 0, 0);
  const headY = stand + spec.shoulder + 0.1 + spec.head / 2;
  push(0, headY, 0, 0.62, spec.head, 0.58, look.skin, "body", 0, 0);
  push(-0.14, headY + 0.02, 0.28, 0.08, 0.08, 0.05, "#1c1c1c", "body", 0, 0, "box");
  push(0.14, headY + 0.02, 0.28, 0.08, 0.08, 0.05, "#1c1c1c", "body", 0, 0, "box");
  push(0, headY + spec.head / 2 + 0.06, 0, 0.66, 0.14, 0.62, look.hair, "hat", 0, 0);
  push(0, headY + spec.head / 2 + 0.16, 0, look.brim ? 0.78 : 0.7, 0.1, look.brim ? 0.78 : 0.66, look.hat, "hat", 0, 0);
  if (look.brim) push(0, headY + spec.head / 2 + 0.08, 0.28, 0.7, 0.06, 0.28, look.hat, "hat", 0, 0);
  if (look.bagOn) push(spec.stance + 0.42, stand + 0.18, 0.02, 0.26, 0.34, 0.18, look.bag, "bag", 0, 0);
}

function addCharacterLego(
  direct: Block[],
  ox: number,
  oz: number,
  goal: { x: number; z: number } | undefined,
  C: ReturnType<typeof themeByName>["colors"],
  assetId?: string,
  shirt?: string,
): void {
  const spec = figureRecipe(assetId);
  const legH = spec.legH;
  const torsoH = spec.torsoH;
  const head = spec.head;
  const armH = spec.armH;
  const handH = spec.hand;
  const push = (
    lx: number,
    y: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rig: Block["rig"],
    phase: number,
    joint: number,
    shape: Block["shape"] = "studded",
  ) => {
    direct.push({
      x: ox + lx,
      y,
      z: oz + lz,
      w, h, d,
      color,
      shape,
      tag: "character",
      order: 0,
      rig,
      phase,
      joint,
      rootX: ox,
      rootZ: oz,
      localX: lx,
      localZ: lz,
      goalX: goal?.x,
      goalZ: goal?.z,
    });
  };
  push(-spec.stance, legH / 2, 0, 0.46, legH, spec.legD, C.pants, "leg", 0, legH / 2);
  push(spec.stance, legH / 2, 0, 0.46, legH, spec.legD, C.pants, "leg", 1, legH / 2);
  const torsoY = legH + torsoH / 2;
  push(0, torsoY, 0, spec.torsoW, torsoH, spec.torsoD, shirt || C.shirt, "body", 0, 0);
  const sleeve = shirt || C.shirt;
  const armY = legH + torsoH - 0.08 - armH / 2;
  const shoulderY = armY + armH / 2;
  push(-0.84, armY, 0, 0.34, armH, 0.34, sleeve, "arm", 0, armH / 2, "box");
  push(0.84, armY, 0, 0.34, armH, 0.34, sleeve, "arm", 1, armH / 2, "box");
  const handY = armY - armH / 2 - handH / 2 + 0.04;
  const handJoint = shoulderY - handY;
  push(-0.84, handY, 0, 0.3, handH, 0.3, C.skin, "arm", 0, handJoint, "box");
  push(0.84, handY, 0, 0.3, handH, 0.3, C.skin, "arm", 1, handJoint, "box");
  const headY = legH + torsoH + head / 2 + 0.02;
  push(0, headY, 0, 0.9, head, 0.9, C.skin, "body", 0, 0);
  push(0, headY + head / 2 + 0.08, 0, 1.0, 0.22, 1.0, C.hair, "body", 0, 0);
  push(-0.18, headY + 0.04, 0.46, 0.12, 0.12, 0.06, "#1c1c1c", "body", 0, 0, "box");
  push(0.18, headY + 0.04, 0.46, 0.12, 0.12, 0.06, "#1c1c1c", "body", 0, 0, "box");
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

function addPath(cells: Cell[], style: Style, ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"], size?: number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const span = Math.max(6, Math.round(6 * (size ?? 1)));
  for (let i = 0; i < span; i++) {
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

function addFloraLego(cells: Cell[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  const leaves: Array<[number, number]> = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]];
  for (const [dx, dz] of leaves) {
    cells.push({ x: ix + dx, z: iz + dz, wy: plateY(PH), unit: "plate", color: C.leaf, tag: "flora" });
  }
  const blooms: Array<[number, number, string]> = [[0, 0, C.bloom], [1, 0, C.petal], [-1, 0, C.bloom], [0, 1, C.petal]];
  for (const [dx, dz, color] of blooms) {
    cells.push({ x: ix + dx, z: iz + dz, wy: plateY(PH * 2), unit: "plate", color, tag: "flora" });
  }
}

function addFloraVoxel(cells: Cell[], ox: number, oz: number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  cells.push({ x: ix, z: iz, wy: 0.5, unit: "cube", color: "#fff", voxel: "grass", tag: "flora" });
  cells.push({ x: ix + 1, z: iz, wy: 0.5, unit: "cube", color: "#fff", voxel: "cloth", tag: "flora" });
  cells.push({ x: ix, z: iz + 1, wy: 0.5, unit: "cube", color: "#fff", voxel: "sand", tag: "flora" });
}

function addBenchLego(direct: Block[], ox: number, oz: number, C: ReturnType<typeof themeByName>["colors"]): void {
  const h = 0.28;
  const seatY = SEAT_TOP - h / 2;
  const leg = SEAT_TOP - h;
  direct.push({ x: ox, y: seatY, z: oz, w: 2.2, h, d: 0.9, color: C.plank, shape: "studded", tag: "seat", order: 0 });
  direct.push({ x: ox - 0.8, y: leg / 2, z: oz, w: 0.28, h: leg, d: 0.7, color: C.stone, shape: "box", tag: "seat", order: 0 });
  direct.push({ x: ox + 0.8, y: leg / 2, z: oz, w: 0.28, h: leg, d: 0.7, color: C.stone, shape: "box", tag: "seat", order: 0 });
}

function addBenchVoxel(cells: Cell[], ox: number, oz: number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (const dx of [-1, 0, 1]) {
    cells.push({ x: ix + dx, z: iz, wy: 0.5, unit: "cube", color: "#fff", voxel: "plank", tag: "seat" });
  }
}

function addVehicleLego(direct: Block[], prop: Prop, C: ReturnType<typeof themeByName>["colors"]): void {
  const start = groundXZ(prop.at);
  const end = prop.to ? groundXZ(prop.to) : start;
  const push = (
    lx: number,
    y: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    color: string,
    wheel: boolean,
    transparent = false,
  ) => {
    direct.push({
      x: (start.x + end.x) / 2 + lx,
      y,
      z: (start.z + end.z) / 2 + lz,
      w, h, d,
      color,
      shape: wheel || transparent ? "box" : "studded",
      tag: "vehicle",
      order: 0,
      rig: wheel ? "wheel" : "body",
      rootX: start.x,
      rootZ: start.z,
      goalX: end.x,
      goalZ: end.z,
      localX: lx,
      localZ: lz,
      transparent,
    });
  };
  push(0.15, 0.78, 0, 3.4, 0.78, 1.45, C.car, false);
  push(-0.35, 1.42, 0, 1.55, 0.62, 1.22, C.screen, false, true);
  for (const lx of [-1.15, 1.15]) {
    for (const lz of [-0.58, 0.58]) push(lx, 0.3, lz, 0.52, 0.52, 0.32, "#241f1c", true);
  }
}

function addVehicleVoxel(cells: Cell[], ox: number, oz: number): void {
  const ix = Math.round(ox);
  const iz = Math.round(oz);
  for (const dx of [-1, 0, 1]) {
    cells.push({ x: ix + dx, z: iz, wy: 0.5, unit: "cube", color: "#fff", voxel: "stone", tag: "vehicle" });
  }
  cells.push({ x: ix, z: iz, wy: 1.5, unit: "cube", color: "#fff", voxel: "glass", tag: "vehicle" });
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
      c.wy.toFixed(3), c.unit, c.color, c.emissive ?? "", c.tag ?? "", c.transparent ? "t" : "", c.lamp ?? "",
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
        const ground = sample.tag === "ground";
        const wMax = ground ? 48 : TILE.w;
        const dMax = ground ? 48 : TILE.d;
        let w = 1;
        while (w < wMax && set.has(`${x + w},${z}`) && !used.has(`${x + w},${z}`)) w++;
        let d = 1;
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
          lamp: sample.lamp,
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

/**
 * Walls fall as pairs, bottom to top, in the first part of the build.
 * Each roof layer then sweeps left to right. The sweep is longer than the
 * fall, so the near edge has landed while the far edge is still in the air.
 */
function assignDelays(blocks: Block[]): void {
  const buildable = blocks.filter((b) => b.tag !== "ground" && b.tag !== "character" && b.tag !== "text");
  const walls = buildable.filter((b) => b.tag !== "roof");
  const roofs = buildable.filter((b) => b.tag === "roof");
  const courses = new Map<number, Block[]>();
  for (const block of walls) {
    const key = Math.round(block.y * 8);
    const list = courses.get(key);
    if (list) list.push(block);
    else courses.set(key, [block]);
  }
  const keys = [...courses.keys()].sort((a, b) => a - b);
  const events: Array<{ block: Block; slot: number }> = [];
  let slot = 0;
  for (const key of keys) {
    const list = courses.get(key)!;
    list.sort((a, b) => a.x - b.x || a.z - b.z);
    for (let i = 0; i < list.length; i += 2) {
      events.push({ block: list[i], slot });
      if (list[i + 1]) events.push({ block: list[i + 1], slot });
      slot += 1;
    }
    slot += 0.45;
  }
  const wallSlots = Math.max(slot, 1);
  for (const event of events) event.block.delay = (event.slot / wallSlots) * 0.32;
  const roofCourses = new Map<number, Block[]>();
  for (const block of roofs) {
    const key = Math.round(block.y * 8);
    const list = roofCourses.get(key);
    if (list) list.push(block);
    else roofCourses.set(key, [block]);
  }
  const roofKeys = [...roofCourses.keys()].sort((a, b) => a - b);
  roofKeys.forEach((key, index) => {
    const list = roofCourses.get(key)!;
    const minX = Math.min(...list.map((block) => block.x));
    const maxX = Math.max(...list.map((block) => block.x));
    const minZ = Math.min(...list.map((block) => block.z));
    const maxZ = Math.max(...list.map((block) => block.z));
    const spanX = Math.max(0.001, maxX - minX);
    const spanZ = Math.max(0.001, maxZ - minZ);
    const band = 0.64 / Math.max(roofKeys.length, 1);
    for (const block of list) {
      const along = ((block.x - minX) / spanX) * 0.82 + ((block.z - minZ) / spanZ) * 0.18;
      block.delay = 0.32 + index * band + along * band * 0.92;
    }
  });
  for (const block of blocks) {
    if (block.tag === "character") block.delay = 0.12;
    else if (block.delay === undefined) block.delay = 0;
  }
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
