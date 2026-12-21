import type { Animation, Prop, SceneSpec, Shot, Storyboard, Style, ThemeName } from "../types.js";
import { cameraForProps, composeArc, composeStroll, isOpenWalk, isShortWalk, propsForSentence } from "../library/compose.js";
import {
  CAR,
  COLLAPSE,
  FADE_LAMP,
  FLOWER,
  LAMP,
  LOOK,
  PRODUCT,
  TALK,
  TOWER,
  TREE,
  VOXEL,
  defaultVoice,
  has,
  looksEnglish,
} from "./lang.js";

const MAX_SHOTS = 16;
const MAX_SAY = 800;

export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const parts: string[] = [];
  let buf = "";
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    buf += ch;
    const next = normalized[i + 1] ?? "";
    const chineseEnd = /[。！？!?]/.test(ch);
    const englishEnd = ch === "." && (next === "" || /\s/.test(next)) && /[A-Za-z0-9"'”)]$/.test(buf.trim().slice(0, -1));
    const lineEnd = ch === "\n";
    if (chineseEnd || englishEnd || lineEnd) {
      const piece = buf.trim();
      if (piece) parts.push(piece);
      buf = "";
    }
  }
  const tail = buf.trim();
  if (tail) parts.push(tail);
  return parts.flatMap(splitLongSay);
}

function splitLongSay(say: string): string[] {
  if ([...say].length <= MAX_SAY) return [say];
  const clauses = say.split(/(?<=[，,;；、])/).map((part) => part.trim()).filter(Boolean);
  if (clauses.length <= 1) {
    const chars = [...say];
    const out: string[] = [];
    for (let i = 0; i < chars.length; i += MAX_SAY) out.push(chars.slice(i, i + MAX_SAY).join(""));
    return out;
  }
  const packed: string[] = [];
  let cur = "";
  for (const clause of clauses) {
    const next = joinSay([cur, clause].filter(Boolean));
    if (cur && [...next].length > MAX_SAY) {
      packed.push(cur);
      cur = clause;
    } else {
      cur = next;
    }
  }
  if (cur) packed.push(cur);
  return packed.flatMap((part) => ([...part].length > MAX_SAY ? splitLongSay(part) : [part]));
}

function joinSay(parts: string[]): string {
  if (!parts.length) return "";
  return parts.reduce((acc, part) => {
    if (!acc) return part;
    if (/\s$/.test(acc) || /^\s/.test(part)) return acc + part;
    if (/[.!?]["'”)]?$/.test(acc) && /^["'“(A-Za-z0-9]/.test(part)) return `${acc} ${part}`;
    if (/[A-Za-z0-9]$/.test(acc) && /^[A-Za-z0-9]/.test(part)) return `${acc} ${part}`;
    return acc + part;
  }, "");
}

/** Keep every sentence. Pack only when the schema shot cap would otherwise drop copy. */
export function packShots(sentences: string[]): string[] {
  let units = sentences.flatMap(splitLongSay);
  while (units.length > MAX_SHOTS) {
    const next: string[] = [];
    for (let i = 0; i < units.length; i += 2) {
      next.push(i + 1 < units.length ? joinSay([units[i], units[i + 1]]) : units[i]);
    }
    if (next.length >= units.length) break;
    units = next;
  }
  return units;
}

export function normalizeScript(text: string): string {
  return text.replace(/\s+/g, "");
}

/**
 * One sentence another client can read without this chat.
 * Shape: who encounters what, therefore the picture mostly holds.
 */
export function changeFor(text: string, props: Prop[]): string {
  const english = looksEnglish(text);
  const who = props.some((prop) => prop.kind === "character")
    ? (english ? "A figure" : "人")
    : (english ? "The viewer" : "观众");
  const seen: string[] = [];
  if (has(text, CAR)) seen.push(english ? "a passing car" : "开过的车");
  if (has(text, TALK)) seen.push(english ? "someone talking" : "坐着说话的人");
  if (has(text, TOWER)) seen.push(english ? "a lit tower" : "亮着窗的塔");
  if (has(text, FADE_LAMP)) seen.push(english ? "the lamp that goes out" : "灭掉的那一盏");
  else if (has(text, LAMP)) seen.push(english ? "the lamp still on" : "还亮着的灯");
  if (has(text, LOOK) && (has(text, TREE) || has(text, FLOWER))) seen.push(english ? "the trees and flowers" : "树和花");
  const what = seen.slice(0, 2).join(english ? " and " : "、")
    || (english ? "this brick scene" : "这一片积木地方");
  const line = english
    ? `${who} meets ${what}, so the camera holds.`
    : `${who}遇见${what}，所以镜头只在新信息出现时动一下，其余停着看。`;
  return line.length <= 80 ? line : `${line.slice(0, 77)}...`;
}

function boardShell(text: string, sentences: string[], opts?: { style?: Style; theme?: ThemeName }): Pick<Storyboard, "v" | "title" | "style" | "theme" | "aspect" | "voice" | "rate" | "seed"> {
  const titleSrc = sentences[0].replace(/[。！？!?，,.].*$/, "").trim();
  return {
    v: 1,
    title: titleSrc.slice(0, looksEnglish(text) ? 40 : 16),
    style: opts?.style ?? detectStyle(text),
    theme: opts?.theme ?? detectTheme(text),
    aspect: "portrait",
    voice: defaultVoice(text),
    rate: "+0%",
    seed: 7,
  };
}

/** Rule planner: no network, no model. Keywords pick a block scene for each sentence. */
export function planWithRules(text: string, opts?: { style?: Style; theme?: ThemeName }): Storyboard {
  const sentences = splitSentences(text);
  if (!sentences.length) throw new Error("文案是空的 / script is empty");
  const packed = packShots(sentences);
  const style = opts?.style ?? detectStyle(text);
  const theme = opts?.theme ?? detectTheme(text);
  const shell = boardShell(text, sentences, opts);
  const joinedAll = joinSay(sentences);
  if (isShortWalk(normalizeScript(text), sentences.length) && [...joinedAll].length <= MAX_SAY) {
    const arc = composeArc(text);
    const shot: Shot = {
      say: joinedAll,
      durationHint: Math.max(8.2, hintFor(joinedAll)),
      camera: arc.camera,
      scene: { animation: arc.animation, beats: arc.beats, props: arc.props },
    };
    return {
      ...shell,
      style: arc.style ?? style,
      theme: arc.theme ?? theme,
      change: changeFor(joinedAll, arc.props),
      shots: [shot],
    };
  }
  if (isOpenWalk(normalizeScript(text), sentences.length)) {
    const stroll = composeStroll(text);
    if ([...joinedAll].length <= MAX_SAY) {
      const hint = Math.min(20, Math.max(8.2, sentences.reduce((sum, line) => sum + hintFor(line), 0)));
      const shot: Shot = {
        say: joinedAll,
        durationHint: Math.round(hint * 10) / 10,
        camera: stroll.camera,
        scene: { animation: "hold", props: stroll.props, light: stroll.light },
      };
      return {
        ...shell,
        style: stroll.style ?? style,
        theme: opts?.theme ?? stroll.theme,
        change: changeFor(joinedAll, stroll.props),
        shots: [shot],
      };
    }
    const shots: Shot[] = packed.map((say) => ({
      say,
      durationHint: hintFor(say),
      camera: stroll.camera,
      scene: { animation: "hold", props: stroll.props, light: stroll.light },
    }));
    return {
      ...shell,
      style: stroll.style ?? style,
      theme: opts?.theme ?? stroll.theme,
      change: changeFor(text, stroll.props),
      shots,
    };
  }
  const shots: Shot[] = packed.map((say, index) => {
    const scene = sceneFor(say, index, packed.length);
    return {
      say,
      durationHint: hintFor(say),
      camera: cameraForProps(scene.props ?? [], scene.animation, say, true),
      scene,
    };
  });
  return {
    ...shell,
    change: changeFor(text, shots.flatMap((shot) => shot.scene.props ?? [])),
    shots,
  };
}

export function detectStyle(text: string): Style {
  return has(text, VOXEL) ? "voxel" : "lego";
}

export function detectTheme(text: string): ThemeName {
  if (has(text, PRODUCT)) return "studio";
  if (/夜里|深夜|夜晚/.test(text) || /\b(?:night|midnight)\b/i.test(text)) return "ink";
  if (/晚上|黄昏|傍晚|日落/.test(text) || /\b(?:dusk|sunset|evening)\b/i.test(text)) return "dusk";
  if (/阴天|多云|天阴/.test(text) || /\b(?:overcast|cloudy)\b/i.test(text)) return "overcast";
  if (/早上|清晨|晨光/.test(text) || /\bmorning\b/i.test(text)) return "morning";
  if (/阳光|白天|纸上|留白|晴/.test(text) || /\b(?:sun|sunny|daylight|noon)\b/i.test(text)) return "paper";
  return "ink";
}

function sceneFor(say: string, index: number, total: number): SceneSpec {
  const props = propsForSentence(say);
  const builds = props.some((prop) => prop.kind === "house" || prop.kind === "tower");
  let animation: Animation = index === 0 && builds ? "build" : "hold";
  if (index === total - 1 && (has(say, LAMP) || /留|盏/.test(say))) animation = "hold";
  if (has(say, COLLAPSE)) animation = "collapse";
  return { animation, props };
}

function hintFor(say: string): number {
  const n = [...say.replace(/\s/g, "")].length;
  return Math.round(Math.max(2.2, Math.min(6.8, n * 0.22 + 0.8)) * 10) / 10;
}
