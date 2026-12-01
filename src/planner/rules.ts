import type { Animation, Prop, SceneSpec, Shot, Storyboard, Style, ThemeName } from "../types.js";
import { cameraForProps, composeArc, composeStroll, isOpenWalk, isShortWalk, propsForSentence } from "../library/compose.js";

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

/**
 * One sentence another client can read without this chat.
 * Shape: who encounters what, therefore the picture mostly holds.
 */
export function changeFor(text: string, props: Prop[]): string {
  const who = props.some((prop) => prop.kind === "character") ? "人" : "观众";
  const seen: string[] = [];
  if (/车|汽车|开车/.test(text)) seen.push("开过的车");
  if (/说话|聊天|交谈/.test(text)) seen.push("坐着说话的人");
  if (/塔/.test(text)) seen.push("亮着窗的塔");
  if (/灭了|这一盏/.test(text)) seen.push("灭掉的那一盏");
  else if (/灯|盏/.test(text)) seen.push("还亮着的灯");
  if (/看一眼|看一/.test(text) && /树|花|草/.test(text)) seen.push("树和花");
  const what = seen.slice(0, 2).join("、") || "这一片积木地方";
  return `${who}遇见${what}，所以镜头只在新信息出现时动一下，其余停着看。`;
}

/** Rule planner: no network, no model. Keywords pick a block scene for each sentence. */
export function planWithRules(text: string, opts?: { style?: Style; theme?: ThemeName }): Storyboard {
  const sentences = splitSentences(text);
  if (!sentences.length) throw new Error("文案是空的");
  const style = opts?.style ?? detectStyle(text);
  const theme = opts?.theme ?? detectTheme(text);
  const title = sentences[0].replace(/[。！？!?，,].*$/, "").slice(0, 16);
  if (isShortWalk(normalizeScript(text), sentences.length)) {
    const arc = composeArc(text);
    const say = sentences.join("");
    const shot: Shot = {
      say,
      durationHint: Math.max(8.2, hintFor(say)),
      camera: arc.camera,
      scene: { animation: arc.animation, beats: arc.beats, props: arc.props },
    };
    return {
      v: 1,
      title,
      style: arc.style ?? style,
      theme: arc.theme ?? theme,
      aspect: "portrait",
      voice: "zh-CN-YunxiNeural",
      rate: "+0%",
      seed: 7,
      change: changeFor(say, arc.props),
      shots: [shot],
    };
  }
  if (isOpenWalk(normalizeScript(text), sentences.length)) {
    const stroll = composeStroll(text);
    const say = sentences.join("");
    const hint = Math.min(20, Math.max(8.2, sentences.reduce((sum, line) => sum + hintFor(line), 0)));
    const shot: Shot = {
      say,
      durationHint: Math.round(hint * 10) / 10,
      camera: stroll.camera,
      scene: { animation: "hold", props: stroll.props, light: stroll.light },
    };
    return {
      v: 1,
      title,
      style: stroll.style ?? style,
      theme: opts?.theme ?? stroll.theme,
      aspect: "portrait",
      voice: "zh-CN-YunxiNeural",
      rate: "+0%",
      seed: 7,
      change: changeFor(say, stroll.props),
      shots: [shot],
    };
  }
  const shots: Shot[] = sentences.map((say, index) => {
    const scene = sceneFor(say, index, sentences.length);
    return {
      say,
      durationHint: hintFor(say),
      camera: cameraForProps(scene.props ?? [], scene.animation, say, true),
      scene,
    };
  });
  return {
    v: 1,
    title,
    style,
    theme,
    aspect: "portrait",
    voice: "zh-CN-YunxiNeural",
    rate: "+0%",
    seed: 7,
    change: changeFor(text, shots.flatMap((shot) => shot.scene.props ?? [])),
    shots,
  };
}

export function detectStyle(text: string): Style {
  return /像素|体素|方块世界|沙盒/.test(text) ? "voxel" : "lego";
}

export function detectTheme(text: string): ThemeName {
  if (/产品|发布|相机|新品/.test(text)) return "studio";
  if (/夜里|深夜|夜晚/.test(text)) return "ink";
  if (/晚上|黄昏|傍晚|日落/.test(text)) return "dusk";
  if (/阴天|多云|天阴/.test(text)) return "overcast";
  if (/早上|清晨|晨光/.test(text)) return "morning";
  if (/阳光|白天|纸上|留白|晴/.test(text)) return "paper";
  return "ink";
}

function sceneFor(say: string, index: number, total: number): SceneSpec {
  const props = propsForSentence(say);
  let animation: Animation = index === 0 ? "build" : "hold";
  if (index === total - 1 && /留|盏|灯/.test(say)) animation = "hold";
  if (/塌|倒掉|碎|炸开|崩/.test(say)) animation = "collapse";
  return { animation, props };
}

function hintFor(say: string): number {
  const n = [...say.replace(/\s/g, "")].length;
  return Math.round(Math.max(2.2, Math.min(7.5, n * 0.24 + 0.8)) * 10) / 10;
}
