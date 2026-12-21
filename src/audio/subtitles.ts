import type { Cue, Word } from "../types.js";

const BREAK_AFTER = /[。！？!?，、；;]$/;

/** Group words into cues of at most `maxChars` CJK/Latin characters. */
export function groupCues(words: Word[], maxChars = 14): Cue[] {
  const cues: Cue[] = [];
  let cur: Word[] = [];
  const length = () => cur.reduce((n, w) => n + [...w.w].length, 0);
  const flush = () => {
    if (!cur.length) return;
    const latin = cur.some((word) => /[A-Za-z]/.test(word.w));
    cues.push({
      start: Math.max(0, cur[0].s - 0.04),
      end: cur[cur.length - 1].e + 0.16,
      text: cur.map((w) => w.w).join(latin ? " " : ""),
    });
    cur = [];
  };
  for (const word of words) {
    const pieces = [...word.w].length > maxChars ? splitWord(word, maxChars) : [word];
    for (const piece of pieces) {
      const n = [...piece.w].length;
      if (cur.length && length() + n > maxChars) flush();
      cur.push(piece);
      if (BREAK_AFTER.test(piece.w) && length() >= 4) flush();
      else if (length() >= maxChars) flush();
    }
  }
  flush();
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i + 1].start - cues[i].end < 0.08) cues[i].end = cues[i + 1].start;
  }
  return cues.filter((c) => c.end > c.start && c.text.trim());
}

function splitWord(word: Word, maxChars: number): Word[] {
  const chars = [...word.w];
  const dur = Math.max(0.05, word.e - word.s);
  const out: Word[] = [];
  for (let i = 0; i < chars.length; i += maxChars) {
    const slice = chars.slice(i, i + maxChars);
    const s = word.s + (dur * i) / chars.length;
    const e = word.s + (dur * (i + slice.length)) / chars.length;
    out.push({ w: slice.join(""), s, e });
  }
  return out;
}

export function cuesForShots(shots: Array<{ words: Word[]; say?: string }>, maxChars = 14): Cue[] {
  return shots.flatMap((shot) => {
    const latin = (shot.say?.match(/[A-Za-z]/g) ?? shot.words.map((word) => word.w).join("").match(/[A-Za-z]/g) ?? []).length;
    const cjk = (shot.say?.match(/[\u3400-\u9fff]/g) ?? []).length;
    return groupCues(shot.words, latin > cjk ? Math.max(maxChars, 32) : maxChars);
  });
}

function assTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s - h * 3600 - m * 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/**
 * Burned-in captions sit above the Douyin / Reels / Shorts bottom chrome.
 * Portrait margin is about 22% of the frame height.
 */
export function subtitleInsets(width: number, height: number): { size: number; marginV: number; marginH: number } {
  const portrait = height >= width;
  if (portrait) {
    return {
      size: Math.round(Math.min(54, Math.max(44, width * 0.048))),
      marginV: Math.round(height * 0.22),
      marginH: Math.round(width * 0.08),
    };
  }
  return { size: 42, marginV: Math.round(height * 0.09), marginH: 120 };
}

export function renderAss(cues: Cue[], width: number, height: number, fontName: string): string {
  const { size, marginV, marginH } = subtitleInsets(width, height);
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${size},&H00FFFFFF,&H000000FF,&H00110F0C,&H78000000,0,0,0,0,100,100,1,0,1,2.6,0.6,2,${marginH},${marginH},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = cues.map((c) => {
    const text = c.text.replace(/\r?\n/g, "").replace(/\{/g, "｛");
    return `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${text}`;
  });
  return header + lines.join("\n") + "\n";
}
