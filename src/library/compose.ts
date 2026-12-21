import type { Animation, Beats, CameraBeat, CameraSpec, Prop, Style, ThemeName } from "../types.js";
import { OPEN_WALK, PLAY_BEATS, ROUTES, assetById } from "./catalog.js";
import {
  BENCH,
  BIG_TREE,
  CAR,
  CITY,
  COFFEE,
  FADE_LAMP,
  FLOWER,
  HILL,
  HOUSE,
  LAMP,
  LOOK,
  NIGHT,
  NUMBER_CUE,
  OTHER_PERSON,
  PARK,
  PATH,
  PERSON,
  PRODUCT,
  STEPS,
  STUDY,
  TALK,
  TOWER,
  TREE,
  VOXEL,
  WATER,
  WALK,
  has,
  looksEnglish,
} from "../planner/lang.js";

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

function addPerson(props: Prop[], say: string, at: number[] = [-1.5, 6]): void {
  if (has(say, PERSON) && !props.some((prop) => prop.kind === "character")) {
    props.push(placed("minifig", at));
  }
}

function addNumber(props: Prop[], say: string): void {
  const num = say.match(/\d+/);
  if (num && has(say, NUMBER_CUE)) {
    props.push({ kind: "text", text: num[0], at: [3, 3, -1], color: "#e0a15c" });
  }
}

/**
 * Props for one sentence. Product copy still uses the podium.
 * Other unmatched lines pick a restrained kit on the same baseplate.
 */
export function propsForSentence(say: string): Prop[] {
  const props: Prop[] = [placed("baseplate")];
  if (has(say, CITY)) {
    props.push(placed("tower-keep", [-5, -2], { height: 9 }));
    props.push(placed("tower-keep", [4, -3], { height: 6 }));
    props.push(placed("cottage", [0, 0]));
  } else if (has(say, PRODUCT)) {
    props.push(placed("podium", [0, 0]));
  } else if (has(say, HILL)) {
    props.push(placed("knoll", [-4, -2]));
    props.push(placed("cottage", [2, 1]));
  } else if (has(say, STUDY)) {
    props.push(placed("crate", [1.6, 1.2]));
    props.push(placed("bench", [-2.4, 2.6]));
    props.push(placed("lamp-post", [-4.4, -1.2]));
  } else if (has(say, HOUSE) || has(say, LAMP)) {
    props.push(placed("cottage", [0, 0]));
    if (has(say, NIGHT) || has(say, LAMP)) props.push(placed("lamp-post", [-4.2, 2.4]));
  } else if (has(say, COFFEE)) {
    props.push(placed("bench", [-2.2, 2.2]));
    props.push(placed("crate", [1.8, 1.4]));
  } else if (has(say, PARK) || (has(say, TREE) && has(say, FLOWER))) {
    props.push(placed("oak", [3.4, -0.6]));
    props.push(placed("blossom", [-3.1, 2.2]));
    if (has(say, PATH) || has(say, WALK)) props.push(placed("lane", [-0.4, 2.4]));
  } else if (has(say, WALK) || has(say, PATH)) {
    props.push(placed("lane", [-0.6, 2.2]));
    props.push(placed("signpost", [3.4, 1.1]));
  } else if (has(say, STEPS)) {
    props.push(placed("tower-keep", [-3.2, -1.4], { height: 4 }));
    props.push(placed("crate", [2.2, 1.6]));
    props.push(placed("crate", [3.4, 2.4]));
  } else if (has(say, WATER)) {
    props.push(placed("pond", [4.6, -1.6]));
    props.push(placed("oak", [-3.6, -0.8]));
  } else if (has(say, TREE)) {
    props.push(placed("oak", [3.2, -0.4]));
  } else {
    props.push(placed("oak", [3.6, -0.8]));
    props.push(placed("blossom", [-3.2, 2.1]));
  }
  if (has(say, TREE) && !props.some((prop) => prop.kind === "tree")) props.push(placed("oak", [8, -1]));
  if (has(say, WATER) && !props.some((prop) => prop.kind === "water")) props.push(placed("pond", [6, -2]));
  if ((has(say, PATH) || has(say, WALK)) && !props.some((prop) => prop.kind === "path")) {
    props.push(placed("lane", [-1, 3]));
  }
  if (has(say, FLOWER) && !props.some((prop) => prop.kind === "flora")) props.push(placed("blossom", [-3.2, 2.5]));
  if (has(say, BENCH) && !props.some((prop) => prop.kind === "seat")) props.push(placed("bench", [-3.4, 3.2]));
  if (has(say, CAR) && !props.some((prop) => prop.kind === "vehicle")) {
    props.push(placed("hatch", [-6.2, 2.4], { to: [6.2, 2.4] }));
  }
  addPerson(props, say);
  addNumber(props, say);
  return props;
}

/**
 * One continuous scene for a short script that contains a walk.
 * Keywords anywhere in the text pick library assets. No podium fallback.
 */
export function composeArc(text: string): Arc {
  const house = has(text, HOUSE);
  const tower = has(text, TOWER) || has(text, CITY);
  const props: Prop[] = [placed("baseplate", undefined, { size: house ? 1.35 : 1.25 })];
  if (has(text, CITY)) {
    props.push(placed("tower-keep", [-5, -2], { height: 8 }));
    props.push(placed("tower-keep", [4, -3], { height: 6 }));
    props.push(placed("cottage", [0, 0]));
  } else if (has(text, TOWER)) {
    props.push(placed("tower-keep", [-4, -2], { height: 7 }));
  }
  if (house && !props.some((prop) => prop.asset === "cottage")) props.push(placed("cottage", [0, 0]));
  if (has(text, TREE)) props.push(placed("oak", house ? [8, -1] : [3.2, -0.5]));
  if (has(text, WATER)) props.push(placed("pond", [6, -3]));
  if (has(text, PATH) || has(text, WALK)) props.push(placed("lane", house ? [-4, 4] : [0, 1]));
  if (has(text, HILL)) props.push(placed("knoll", [-6, -3]));
  if (has(text, PERSON)) {
    const route = house || !has(text, TREE) ? ROUTES.door : ROUTES.tree;
    props.push(placed("minifig", route.at, { to: route.to }));
  }
  if (!tower && !house && !has(text, TREE) && !has(text, PRODUCT)) {
    props.push(placed("oak", [3.2, -0.5]));
    if (!props.some((prop) => prop.kind === "path")) props.push(placed("lane", [0, 1]));
  }
  let theme: ThemeName | undefined;
  if (has(text, /黄昏|傍晚|日落|\b(?:dusk|sunset|evening)\b/i)) theme = "dusk";
  else if (has(text, /清晨|白天|纸上|留白|\b(?:morning|daylight|noon)\b/i)) theme = "paper";
  else if (has(text, PRODUCT)) theme = "studio";
  const style: Style | undefined = has(text, VOXEL) ? "voxel" : undefined;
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
  return sentences <= 3 && sentences >= 1 && (has(text, WALK) || has(text, /停下/));
}

/**
 * A longer walk that does not ask for a building. Those stay on the
 * sentence-by-sentence planner so a city or a house is not replaced by a lane.
 */
export function isOpenWalk(text: string, sentences: number): boolean {
  if (sentences < 4) return false;
  if (!has(text, WALK)) return false;
  if (has(text, /屋|房|家|城|塔|灯|产品|发布|新品|塌|炸|崩/) || has(text, /\b(?:house|home|cottage|city|tower|lamp|lantern|product|launch|collapse|explode)\b/i)) {
    return false;
  }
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
  if (/早上|清晨|晨光|\bmorning\b/i.test(text)) stops.push("morning");
  if (/阳光|太阳|晴天|出太阳|\b(?:sun|sunny|sunshine|daylight)\b/i.test(text)) stops.push("paper");
  if (/阴天|多云|天阴|\b(?:overcast|cloudy|cloud)\b/i.test(text)) stops.push("overcast");
  if (/晚上|黄昏|傍晚|日落|\b(?:dusk|sunset|evening)\b/i.test(text)) stops.push("dusk");
  if ((/夜里|深夜|夜晚/.test(text) || /\b(?:night|midnight)\b/i.test(text)) && !/晚上|\bevening\b/i.test(text)) {
    stops.push("ink");
  }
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
  if (has(text, BIG_TREE)) props.push(placed("broad-oak", OPEN_WALK.tree));
  else if (has(text, TREE)) props.push(placed("oak", OPEN_WALK.tree));
  if (has(text, FLOWER)) {
    for (const at of OPEN_WALK.flowers) props.push(placed("blossom", at));
  }
  if (has(text, BENCH)) props.push(placed("bench", OPEN_WALK.bench));
  props.push(placed("walker", OPEN_WALK.walker.at, { to: OPEN_WALK.walker.to, outfit: "navy", pose: "stand" }));
  if (has(text, OTHER_PERSON) || has(text, TALK)) {
    const seated = has(text, BENCH);
    const outfit = /绿衣|青衣|\bgreen\b/i.test(text) ? "moss" : OPEN_WALK.listener.outfit;
    props.push(placed("walker", seated ? OPEN_WALK.bench : OPEN_WALK.listener.at, {
      pose: seated ? "sit" : "stand",
      outfit,
    }));
  }
  if (has(text, CAR)) props.push(placed("hatch", OPEN_WALK.car.at, { to: OPEN_WALK.car.to }));
  if (has(text, WATER)) props.push(placed("pond", [5.2, -2.2]));
  if (has(text, HILL)) props.push(placed("knoll", [-6, -2]));
  const style: Style | undefined = has(text, VOXEL) ? "voxel" : undefined;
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
  walker: boolean;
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
    podium: props.some((prop) => prop.kind === "platform" && (!prop.asset || prop.asset === "podium")),
    build: animation === "build" || animation === "play",
  };
}

interface Motive {
  move: "glance" | "close";
  subject: string;
  motivation: string;
  at: number;
}

/** At most two looks, and only when the copy names them. A knee is not one of them. */
function motivesFor(text: string, flags: SceneCameraFlags): Motive[] {
  const found: Motive[] = [];
  const english = looksEnglish(text);
  const at = (re: RegExp) => {
    const hit = re.exec(text);
    return hit ? hit.index : text.length;
  };
  if (has(text, TALK) && flags.sitter) {
    found.push({
      move: "close",
      subject: "sitter",
      motivation: english ? "someone is talking" : "有人在说话",
      at: at(TALK),
    });
  }
  if (has(text, FADE_LAMP) && flags.lamp) {
    found.push({
      move: "glance",
      subject: "lamp",
      motivation: english ? "one lamp remains" : "只留这一盏",
      at: at(FADE_LAMP),
    });
  } else if (has(text, LAMP) && flags.lamp) {
    found.push({
      move: "glance",
      subject: "house",
      motivation: english ? "the lamp is still on" : "灯还亮着",
      at: at(LAMP),
    });
  }
  if (has(text, CAR) && flags.car) {
    found.push({
      move: "glance",
      subject: "car",
      motivation: english ? "the copy names a car" : "文案说到车",
      at: at(CAR),
    });
  }
  if (has(text, TOWER) && flags.tower) {
    found.push({
      move: "glance",
      subject: "tower",
      motivation: english ? "the copy names a tower" : "文案说到塔",
      at: at(TOWER),
    });
  }
  if (has(text, LOOK) && (flags.tree || flags.flora)) {
    const subject = flags.tree && flags.flora ? "grove" : flags.tree ? "tree" : "flora";
    found.push({
      move: "glance",
      subject,
      motivation: english ? "the copy asks to look" : "文案让看一眼",
      at: at(LOOK),
    });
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
  const english = looksEnglish(text);
  const spineMove: CameraBeat["move"] = flags.walker ? "follow" : "establish";
  const spineSubject = flags.walker ? "walker" : "scene";
  const spineWhy = flags.walker
    ? (english ? "follow the walker" : "跟着走路的人")
    : (english ? "hold on the scene" : "先把这一片看清");
  const backWhy = english ? "return to the hold" : "看完回到原来的画面";
  const look = motivesFor(text, flags).slice(0, brief ? 1 : 2);
  const spine = (at: number, why = spineWhy): CameraBeat => ({
    at,
    move: spineMove,
    subject: spineSubject,
    motivation: why,
  });
  const path: CameraBeat[] = [spine(0)];
  if (!look.length) {
    const end = spine(1);
    if (!flags.walker) {
      path[0].tightness = 1.03;
      end.tightness = 1;
    }
    path.push(end);
  } else if (look.length === 1) {
    const beat = look[0];
    const late = beat.at > text.length * 0.55;
    const seen: CameraBeat = { at: late ? 0.46 : 0.3, move: beat.move, subject: beat.subject, motivation: beat.motivation };
    const held: CameraBeat = { ...seen, at: late ? 0.78 : 0.5 };
    path.push(spine(late ? 0.2 : 0.12));
    path.push(seen);
    path.push(held);
    path.push(spine(late ? 0.92 : 0.66, backWhy));
    path.push(spine(1));
  } else {
    const [first, second] = look;
    path.push(spine(0.1));
    path.push({ at: 0.2, move: first.move, subject: first.subject, motivation: first.motivation });
    path.push({ at: 0.34, move: first.move, subject: first.subject, motivation: first.motivation });
    path.push(spine(0.46, backWhy));
    path.push({ at: 0.58, move: second.move, subject: second.subject, motivation: second.motivation });
    path.push({ at: 0.74, move: second.move, subject: second.subject, motivation: second.motivation });
    path.push(spine(0.88, backWhy));
    path.push(spine(1));
  }
  return { move: "static", orbitDeg: 0, path };
}
