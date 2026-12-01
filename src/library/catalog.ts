import type { Beats, PropKind } from "../types.js";

/** One row in the asset catalog. Geometry lives in the matching recipe below. */
export interface AssetInfo {
  id: string;
  kind: PropKind;
  label: string;
  summary: string;
  /** Substrings that select this asset from a Chinese sentence. */
  keywords: string[];
  at?: [number, number];
}

export interface AnimInfo {
  id: string;
  label: string;
  summary: string;
  target: "character" | "build" | "lamp" | "camera";
}

export interface LampSpec {
  dx: number;
  lamp: "keep" | "fade";
}

export interface HouseRecipe {
  id: string;
  wallHalfX: number;
  wallHalfZ: number;
  overhang: number;
  courses: number;
  doorXs: number[];
  doorCourses: number;
  windowCourse: number;
  frontWindows: LampSpec[];
  backWindows: LampSpec[];
  sideWindow: boolean;
  chimney: { dx: number; dz: number; courses: number };
}

export interface TreeRecipe {
  id: string;
  trunkCourses: number;
  /** [dx, dz, course] of each leaf brick. */
  canopy: Array<[number, number, number]>;
}

export interface FigureRecipe {
  id: string;
  legH: number;
  torsoH: number;
  torsoW: number;
  torsoD: number;
  head: number;
  armH: number;
  armW: number;
  hand: number;
  stance: number;
}

export const ASSETS: AssetInfo[] = [
  { id: "baseplate", kind: "ground", label: "底板", summary: "一整块底板，开场就在，不参与下落。", keywords: [] },
  { id: "cottage", kind: "house", label: "小屋", summary: "门洞、窗和坡屋顶。朝向镜头的右窗可以单独灭。", keywords: ["屋", "房", "家", "小屋"], at: [0, 0] },
  { id: "oak", kind: "tree", label: "树", summary: "树干加对称树冠，树冠只伸出一颗凸点，避免插进屋顶。", keywords: ["树", "林", "森"], at: [8, -1] },
  { id: "minifig", kind: "character", label: "方块人", summary: "直腿方块人。待机、走路、停下。走路时支撑脚按步长落点。", keywords: ["人", "他", "她", "我", "你"], at: [-1.5, 6] },
  { id: "tower-keep", kind: "tower", label: "塔", summary: "方塔，中段一扇常亮的窗。", keywords: ["塔", "城", "大厦", "楼", "楼群"], at: [-4, -2] },
  { id: "lane", kind: "path", label: "小路", summary: "沿 +z 铺的一列路板。", keywords: ["路", "街"], at: [0, 1] },
  { id: "pond", kind: "water", label: "水面", summary: "一小片水面。", keywords: ["水", "海", "河", "湖"], at: [6, -2] },
  { id: "knoll", kind: "hill", label: "小山", summary: "几层板叠成的小山。", keywords: ["山"], at: [-4, -2] },
  { id: "podium", kind: "platform", label: "展台", summary: "棚拍展台，上面一块相机。", keywords: ["产品", "相机", "发布", "新品", "方寸"], at: [0, 0] },
];

export const ANIMATIONS: AnimInfo[] = [
  { id: "idle", label: "待机", summary: "脚并拢，只有很轻的呼吸。", target: "character" },
  { id: "walk", label: "走", summary: "步长由腿长决定。一步之内，支撑脚在前进方向上的落点保持不动。", target: "character" },
  { id: "stop", label: "停下", summary: "最后一小段把脚收回来，人停在终点。", target: "character" },
  { id: "course-build", label: "逐层搭建", summary: "墙以两颗一组从下往上、从左往右落下。屋顶是 2×1 的板，逐块落下。", target: "build" },
  { id: "window-on", label: "窗灯亮", summary: "玻璃从夜色里的暗块亮成暖光。", target: "lamp" },
  { id: "window-fade", label: "窗灯灭", summary: "只灭标记为 fade 的那一扇，其余窗保持亮。", target: "lamp" },
  { id: "camera-reveal", label: "慢推", summary: "小幅改变朝向并缓慢推近，结尾停住。", target: "camera" },
];

export const COTTAGE: HouseRecipe = {
  id: "cottage",
  wallHalfX: 4,
  wallHalfZ: 3,
  overhang: 1,
  courses: 5,
  doorXs: [-1, 0],
  doorCourses: 3,
  windowCourse: 2,
  frontWindows: [
    { dx: -3, lamp: "keep" },
    { dx: 3, lamp: "fade" },
  ],
  backWindows: [
    { dx: -2, lamp: "keep" },
    { dx: 2, lamp: "keep" },
  ],
  sideWindow: true,
  chimney: { dx: 3, dz: -1, courses: 3 },
};

export const OAK: TreeRecipe = {
  id: "oak",
  trunkCourses: 4,
  canopy: [
    [0, 0, 4],
    [-1, 0, 4], [1, 0, 4], [0, -1, 4], [0, 1, 4],
    [-1, -1, 4], [1, -1, 4], [-1, 1, 4], [1, 1, 4],
    [0, 0, 5],
    [-1, 0, 5], [1, 0, 5], [0, -1, 5], [0, 1, 5],
    [0, 0, 6],
  ],
};

export const MINIFIG: FigureRecipe = {
  id: "minifig",
  legH: 1.02,
  torsoH: 1.18,
  torsoW: 1.26,
  torsoD: 0.66,
  head: 0.84,
  armH: 0.9,
  armW: 0.34,
  hand: 0.26,
  stance: 0.26,
};

/** Non-ground bricks and plates never merge larger than this. Roofs use the same cap, one tile at a time. */
export const TILE = { w: 2, d: 1 };

export const PLAY_BEATS: Beats = {
  build: [0.05, 0.34],
  walk: [0.4, 0.72],
  lightsOn: [0.3, 0.4],
  lightsOut: [0.78, 0.9],
};

/** Where a minifig starts and stops when the planner composes a short arc. */
export const ROUTES = {
  door: { at: [-5, 5.05] as [number, number], to: [-0.5, 4.95] as [number, number] },
  tree: { at: [0.5, 5.3] as [number, number], to: [1.5, 1.8] as [number, number] },
};

const BY_ID = new Map(ASSETS.map((asset) => [asset.id, asset]));
const DEFAULT_ID: Partial<Record<PropKind, string>> = {
  ground: "baseplate",
  house: "cottage",
  tree: "oak",
  character: "minifig",
  tower: "tower-keep",
  path: "lane",
  water: "pond",
  hill: "knoll",
  platform: "podium",
};

export function assetById(id: string): AssetInfo | undefined {
  return BY_ID.get(id);
}

export function defaultAssetId(kind: PropKind): string | undefined {
  return DEFAULT_ID[kind];
}

export function houseRecipe(id?: string): HouseRecipe {
  if (!id || id === COTTAGE.id) return COTTAGE;
  throw new Error("未知房屋素材 " + id);
}

export function treeRecipe(id?: string): TreeRecipe {
  if (!id || id === OAK.id) return OAK;
  throw new Error("未知树素材 " + id);
}

export function figureRecipe(id?: string): FigureRecipe {
  if (!id || id === MINIFIG.id) return MINIFIG;
  throw new Error("未知角色素材 " + id);
}
