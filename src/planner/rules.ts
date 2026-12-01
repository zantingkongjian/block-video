import type { Animation, CameraMove, Prop, SceneSpec, Shot, Storyboard, Style, ThemeName } from "../types.js";

const SPLIT = /(?<=[。！？!?])/;

export function splitSentences(text: string): string[] {
  const parts = text
    .replace(/\r\n/g, "\n")
    .split(SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length) return parts.slice(0, 8);
  const fallback = text.trim();
  return fallback ? [fallback] : [];
}

export function normalizeScript(text: string): string {
  return text.replace(/\s+/g, "");
}

/** Rule planner: no network, no model. Keywords pick a block scene for each sentence. */
export function planWithRules(text: string, opts?: { style?: Style; theme?: ThemeName }): Storyboard {
  const sentences = splitSentences(text);
  if (!sentences.length) throw new Error("文案是空的");
  const style = opts?.style ?? detectStyle(text);
  const theme = opts?.theme ?? detectTheme(text);
  const moves: CameraMove[] = ["orbit", "dolly-in", "crane", "dolly-out", "static"];
  const shots: Shot[] = sentences.map((say, index) => {
    const scene = sceneFor(say, index, sentences.length);
    return {
      say,
      durationHint: hintFor(say),
      camera: { move: moves[index % moves.length], orbitDeg: 12 },
      scene,
    };
  });
  const title = sentences[0].replace(/[。！？!?，,].*$/, "").slice(0, 16);
  return {
    v: 1,
    title,
    style,
    theme,
    aspect: "portrait",
    voice: "zh-CN-YunxiNeural",
    rate: "+0%",
    seed: 7,
    shots,
  };
}

export function detectStyle(text: string): Style {
  return /像素|体素|方块世界|沙盒/.test(text) ? "voxel" : "lego";
}

export function detectTheme(text: string): ThemeName {
  if (/产品|发布|相机|新品/.test(text)) return "studio";
  if (/黄昏|傍晚|日落/.test(text)) return "dusk";
  if (/清晨|白天|纸上|留白/.test(text)) return "paper";
  return "ink";
}

function sceneFor(say: string, index: number, total: number): SceneSpec {
  const props: Prop[] = [{ kind: "ground" }];
  const has = (re: RegExp) => re.test(say);
  if (has(/城|大厦|楼群|夜景/)) {
    props.push({ kind: "tower", at: [-5, -2], height: 9 });
    props.push({ kind: "tower", at: [4, -3], height: 6 });
    props.push({ kind: "house", at: [0, 0] });
  } else if (has(/产品|相机|发布|新品|方寸/)) {
    props.push({ kind: "platform", at: [0, 0] });
  } else if (has(/山/)) {
    props.push({ kind: "hill", at: [-4, -2] });
    props.push({ kind: "house", at: [2, 1] });
  } else if (has(/屋|房|家|灯|小屋/)) {
    props.push({ kind: "house", at: [0, 0] });
  } else {
    props.push({ kind: "platform", at: [0, 0] });
  }
  if (has(/树|林|森/)) props.push({ kind: "tree", at: [8, -1] });
  if (has(/水|海|河|湖/)) props.push({ kind: "water", at: [6, -2] });
  if (has(/路|街|方向/)) props.push({ kind: "path", at: [-1, 3] });
  if (has(/人|他|她|我|你/)) props.push({ kind: "character", at: [-1.5, 6] });
  const num = say.match(/\d+/);
  if (num && has(/件|个|盏|只留|数字/)) {
    props.push({ kind: "text", text: num[0], at: [3, 3, -1], color: "#e0a15c" });
  }
  let animation: Animation = index === 0 ? "build" : "hold";
  if (index === total - 1 && has(/留|盏|灯/)) animation = "hold";
  if (has(/塌|倒掉|碎|炸开|崩/)) animation = "collapse";
  return { animation, props };
}

function hintFor(say: string): number {
  const n = [...say.replace(/\s/g, "")].length;
  return Math.round(Math.max(2.2, Math.min(7.5, n * 0.24 + 0.8)) * 10) / 10;
}
