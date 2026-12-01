import type { Beats, CameraMove, Prop, SceneSpec, Style, ThemeName } from "../types.js";
import { PLAY_BEATS, ROUTES, assetById } from "./catalog.js";

export interface Arc {
  props: Prop[];
  animation: "play";
  beats: Beats;
  camera: { move: CameraMove; orbitDeg: number };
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
    camera: { move: "reveal", orbitDeg: 10 },
    theme,
    style,
  };
}

export function isShortWalk(text: string, sentences: number): boolean {
  return sentences <= 3 && sentences >= 1 && /走|停下/.test(text);
}
