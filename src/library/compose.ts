import type { Animation, Beats, CameraBeat, CameraSpec, Prop, Style, ThemeName } from "../types.js";
import { OPEN_WALK, PLAY_BEATS, ROUTES, assetById } from "./catalog.js";

export interface Arc {
  props: Prop[];
  animation: "play";
  beats: Beats;
  camera: CameraSpec;
  theme?: ThemeName;
  style?: Style;
}

function placed(id: string, at?: number[], extra?: Partial<Prop>): Prop {
  const asset = assetById(id);
  if (!asset) throw new Error("未知素材 " + id);
  const prop: Prop = { kind: asset.kind, asset: id };
  if (at) prop.at = at;
  else if (asset.at) prop.at = [...asset.at];
  return Object.assign(prop, extra);
}

function has(text: string, re: RegExp): boolean {
  return re.test(text);
}

/** Props for one sentence. Same fallbacks the rule planner has always used. */
export function propsForSentence(say: string): Prop[] {
  const props: Prop[] = [placed("baseplate")];
  if (has(say, /城|大厦|楼群|夜景/)) {
    props.push(placed("tower-keep", [-5, -2], { height: 9 }));
    props.push(placed("tower-keep", [4, -3], { height: 6 }));
    props.push(placed("cottage", [0, 0]));
  } else if (has(say, /产品|相机|发布|新品|方寸/)) {
    props.push(placed("podium", [0, 0]));
  } else if (has(say, /山/)) {
    props.push(placed("knoll", [-4, -2]));
    props.push(placed("cottage", [2, 1]));
  } else if (has(say, /屋|房|家|灯|小屋/)) {
    props.push(placed("cottage", [0, 0]));
  } else {
    props.push(placed("podium", [0, 0]));
  }
  if (has(say, /树|林|森/)) props.push(placed("oak", [8, -1]));
  if (has(say, /水|海|河|湖/)) props.push(placed("pond", [6, -2]));
  if (has(say, /路|街|方向/)) props.push(placed("lane", [-1, 3]));
  if (has(say, /人|他|她|我|你/)) props.push(placed("minifig", [-1.5, 6]));
  const num = say.match(/\d+/);
  if (num && has(say, /件|个|盏|只留|数字/)) {
    props.push({ kind: "text", text: num[0], at: [3, 3, -1], color: "#e0a15c" });
  }
  return props;
}

/**
 * One continuous scene for a short script that contains a walk.
 * Keywords anywhere in the text pick library assets. No podium fallback.
 */
export function composeArc(text: string): Arc {
  const house = has(text, /屋|房|家|小屋/);
  const tower = has(text, /塔|城|大厦|楼群/);
  const props: Prop[] = [placed("baseplate", undefined, { size: house ? 1.35 : 1.25 })];
  if (has(text, /城|大厦|楼群/)) {
    props.push(placed("tower-keep", [-5, -2], { height: 8 }));
    props.push(placed("tower-keep", [4, -3], { height: 6 }));
    props.push(placed("cottage", [0, 0]));
  } else if (has(text, /塔/)) {
    props.push(placed("tower-keep", [-4, -2], { height: 7 }));
  }
  if (house) props.push(placed("cottage", [0, 0]));
  if (has(text, /树|林|森/)) props.push(placed("oak", house ? [8, -1] : [3.2, -0.5]));
  if (has(text, /水|海|河|湖/)) props.push(placed("pond", [6, -3]));
  if (has(text, /路|街/)) props.push(placed("lane", house ? [-4, 4] : [0, 1]));
  if (has(text, /山/)) props.push(placed("knoll", [-6, -3]));
  if (has(text, /人|他|她|我|你/)) {
    const route = house || !has(text, /树|林|森/) ? ROUTES.door : ROUTES.tree;
    props.push(placed("minifig", route.at, { to: route.to }));
  }
  if (!tower && !house && !has(text, /树|林|森/) && !has(text, /产品|相机/)) {
    props.push(placed("podium", [0, 0]));
  }
  let theme: ThemeName | undefined;
  if (has(text, /黄昏|傍晚|日落/)) theme = "dusk";
  else if (has(text, /清晨|白天|纸上|留白/)) theme = "paper";
  else if (has(text, /产品|发布|相机|新品/)) theme = "studio";
  const style: Style | undefined = has(text, /像素|体素|方块世界|沙盒/) ? "voxel" : undefined;
  return {
    props,
    animation: "play",
    beats: PLAY_BEATS,
    camera: cameraForProps(props, "play", text),
    theme,
    style,
  };
}

export function isShortWalk(text: string, sentences: number): boolean {
  return sentences <= 3 && sentences >= 1 && /走|停下/.test(text);
}

/**
 * A longer walk that does not ask for a building. Those stay on the
 * sentence-by-sentence planner so a city or a house is not replaced by a lane.
 */
export function isOpenWalk(text: string, sentences: number): boolean {
  if (sentences < 4 || sentences > 8) return false;
  if (!/走/.test(text)) return false;
  if (/屋|房|家|城|塔|灯|产品|发布|新品|塌|炸|崩/.test(text)) return false;
  return true;
}

export interface Stroll {
  props: Prop[];
  theme: ThemeName;
  light: ThemeName[];
  camera: CameraSpec;
  style?: Style;
}

/** Time-of-day stops in day order. Mentioning only one of them holds that sky. */
export function strollLight(text: string): { theme: ThemeName; light: ThemeName[] } {
  const stops: ThemeName[] = [];
  if (/早上|清晨|晨光/.test(text)) stops.push("morning");
  if (/阳光|太阳|晴天|出太阳/.test(text)) stops.push("paper");
  if (/阴天|多云|天阴/.test(text)) stops.push("overcast");
  if (/晚上|黄昏|傍晚|日落/.test(text)) stops.push("dusk");
  if (/夜里|深夜|夜晚/.test(text) && !/晚上/.test(text)) stops.push("ink");
  const light = stops.filter((stop, index) => stops.indexOf(stop) === index);
  if (!light.length) light.push("paper");
  let theme: ThemeName = "paper";
  if (!light.includes("paper") && !light.includes("morning")) theme = light[0];
  return { theme, light };
}

/**
 * One continuous outdoor walk. Keywords anywhere in the text pick library
 * pieces. The walker is always there. Nothing is built to order for one script.
 */
export function composeStroll(text: string): Stroll {
  const { theme, light } = strollLight(text);
  const props: Prop[] = [placed("baseplate", undefined, { size: OPEN_WALK.plate })];
  props.push(placed("lane", OPEN_WALK.lane.at, { size: OPEN_WALK.lane.size }));
  if (has(text, /大树|古树/)) props.push(placed("broad-oak", OPEN_WALK.tree));
  else if (has(text, /树|林|森/)) props.push(placed("oak", OPEN_WALK.tree));
  if (has(text, /花|草/)) {
    for (const at of OPEN_WALK.flowers) props.push(placed("blossom", at));
  }
  if (has(text, /凳|椅|长椅|坐下|休息|饭后/)) props.push(placed("bench", OPEN_WALK.bench));
  props.push(placed("walker", OPEN_WALK.walker.at, { to: OPEN_WALK.walker.to, outfit: "navy", pose: "stand" }));
  if (has(text, /说话|聊天|交谈|有人|别人|朋友/)) {
    const seated = has(text, /凳|椅|长椅|坐下|休息|饭后/);
    const outfit = has(text, /绿衣|青衣/) ? "moss" : OPEN_WALK.listener.outfit;
    props.push(placed("walker", seated ? OPEN_WALK.bench : OPEN_WALK.listener.at, {
      pose: seated ? "sit" : "stand",
      outfit,
    }));
  }
  if (has(text, /车|汽车|开车/)) props.push(placed("hatch", OPEN_WALK.car.at, { to: OPEN_WALK.car.to }));
  if (has(text, /水|海|河|湖/)) props.push(placed("pond", [5.2, -2.2]));
  if (has(text, /山/)) props.push(placed("knoll", [-6, -2]));
  const style: Style | undefined = has(text, /像素|体素|方块世界|沙盒/) ? "voxel" : undefined;
  return {
    props,
    theme,
    light,
    camera: cameraForProps(props, "hold", text),
    style,
  };
}

export interface SceneCameraFlags {
  house: boolean;
  tower: boolean;
  tree: boolean;
  flora: boolean;
  car: boolean;
  sitter: boolean;
  /** A character who walks. */
  walker: boolean;
  /** That walker has a bending knee. */
  knee: boolean;
  lamp: boolean;
  podium: boolean;
  build: boolean;
}

export function flagsForProps(props: Prop[], animation?: Animation): SceneCameraFlags {
  return {
    house: props.some((prop) => prop.kind === "house"),
    tower: props.some((prop) => prop.kind === "tower"),
    tree: props.some((prop) => prop.kind === "tree"),
    flora: props.some((prop) => prop.kind === "flora"),
    car: props.some((prop) => prop.kind === "vehicle"),
    sitter: props.some((prop) => prop.pose === "sit"),
    walker: props.some((prop) => prop.kind === "character" && prop.to),
    knee: props.some((prop) => prop.asset === "walker" && prop.to),
    lamp: props.some((prop) => prop.kind === "house"),
    podium: props.some((prop) => prop.kind === "platform"),
    build: animation === "build" || animation === "play",
  };
}

interface Motive {
  move: "glance" | "close";
  subject: string;
  motivation: string;
  /** Where the reason shows up in the copy. Earlier lines happen first. */
  at: number;
}

/** At most two looks, and only when the copy names them. A knee is not one of them. */
function motivesFor(text: string, flags: SceneCameraFlags): Motive[] {
  const found: Motive[] = [];
  const at = (re: RegExp) => {
    const hit = re.exec(text);
    return hit ? hit.index : text.length;
  };
  if (/说话|聊天|交谈/.test(text) && flags.sitter) {
    found.push({ move: "close", subject: "sitter", motivation: "有人在说话", at: at(/说话|聊天|交谈/) });
  }
  if (/灭了|这一盏/.test(text) && flags.lamp) {
    found.push({ move: "glance", subject: "lamp", motivation: "只留这一盏", at: at(/灭了|这一盏/) });
  } else if (/灯|盏/.test(text) && flags.lamp) {
    found.push({ move: "glance", subject: "house", motivation: "灯还亮着", at: at(/灯|盏/) });
  }
  if (/车|汽车|开车/.test(text) && flags.car) {
    found.push({ move: "glance", subject: "car", motivation: "文案说到车", at: at(/车|汽车|开车/) });
  }
  if (/塔/.test(text) && flags.tower) {
    found.push({ move: "glance", subject: "tower", motivation: "文案说到塔", at: at(/塔/) });
  }
  if (/看一眼|看一/.test(text) && (flags.tree || flags.flora)) {
    const subject = flags.tree && flags.flora ? "grove" : flags.tree ? "tree" : "flora";
    found.push({ move: "glance", subject, motivation: "文案让看一眼", at: at(/看一眼|看一/) });
  }
  found.sort((a, b) => a.at - b.at);
  return found.slice(0, 2);
}

/**
 * Default camera for every planner. The shot holds on the scene or the
 * walker. A closer beat is added only when the copy gives a reason, then
 * the camera returns and stays.
 */
export function cameraForProps(props: Prop[], animation?: Animation, text = "", brief = false): CameraSpec {
  const flags = flagsForProps(props, animation);
  const spineMove: CameraBeat["move"] = flags.walker ? "follow" : "establish";
  const spineSubject = flags.walker ? "walker" : "scene";
  const spineWhy = flags.walker ? "跟着走路的人" : "先把这一片看清";
  const look = motivesFor(text, flags).slice(0, brief ? 1 : 2);
  const spine = (at: number, why = spineWhy): CameraBeat => ({
    at,
    move: spineMove,
    subject: spineSubject,
    motivation: why,
  });
  const path: CameraBeat[] = [spine(0)];
  if (!look.length) {
    path.push(spine(1));
  } else if (look.length === 1) {
    const beat = look[0];
    const late = beat.at > text.length * 0.55;
    const seen: CameraBeat = { at: late ? 0.46 : 0.3, move: beat.move, subject: beat.subject, motivation: beat.motivation };
    const held: CameraBeat = { ...seen, at: late ? 0.78 : 0.5 };
    path.push(spine(late ? 0.2 : 0.12));
    path.push(seen);
    path.push(held);
    path.push(spine(late ? 0.92 : 0.66, "看完回到原来的画面"));
    path.push(spine(1));
  } else {
    const [first, second] = look;
    path.push(spine(0.1));
    path.push({ at: 0.2, move: first.move, subject: first.subject, motivation: first.motivation });
    path.push({ at: 0.34, move: first.move, subject: first.subject, motivation: first.motivation });
    path.push(spine(0.46, "看完回到原来的画面"));
    path.push({ at: 0.58, move: second.move, subject: second.subject, motivation: second.motivation });
    path.push({ at: 0.74, move: second.move, subject: second.subject, motivation: second.motivation });
    path.push(spine(0.88, "看完回到原来的画面"));
    path.push(spine(1));
  }
  return { move: "static", orbitDeg: 0, path };
}
