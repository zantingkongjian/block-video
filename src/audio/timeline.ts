import type { Shot, ShotTiming, Word } from "../types.js";

const PUNCT = /^[，。、！？；：,.!?;…]+$/;

export function estimateSpeechSeconds(say: string): number {
  const n = [...say.replace(/\s/g, "")].length;
  return clamp(n * 0.22 + 0.35, 1.5, 8);
}

export function withPunctuation(say: string, words: Word[]): Word[] {
  if (!words.length) return [];
  const out: Word[] = [];
  let i = 0;
  for (const w of words) {
    const at = say.indexOf(w.w, i);
    if (at < 0) {
      out.push({ ...w });
      continue;
    }
    if (out.length && at > i) {
      const gap = say.slice(i, at).replace(/\s/g, "");
      if (gap && PUNCT.test(gap)) out[out.length - 1].w += gap;
    }
    out.push({ w: w.w, s: w.s, e: w.e });
    i = at + w.w.length;
  }
  const tail = say.slice(i).replace(/\s/g, "");
  if (out.length && tail && PUNCT.test(tail)) out[out.length - 1].w += tail;
  return out;
}

/** Even timings when there is no TTS word boundary. */
export function syntheticWords(say: string, voiceDur: number): Word[] {
  const latin = (say.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (say.match(/[\u3400-\u9fff]/g) ?? []).length;
  if (latin > cjk) {
    const tokens = say.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const slice = voiceDur / tokens.length;
    return tokens.map((token, i) => ({ w: token, s: i * slice, e: (i + 1) * slice }));
  }
  const chars = [...say.replace(/\s/g, "")];
  if (!chars.length) return [];
  const slice = voiceDur / chars.length;
  const words: Word[] = [];
  let buf = "";
  let start = 0;
  const flush = (end: number) => {
    if (!buf) return;
    words.push({ w: buf, s: start, e: end });
    buf = "";
  };
  chars.forEach((ch, i) => {
    if (!buf) start = i * slice;
    buf += ch;
    const brk = /[，。、！？；：,.!?;…]/.test(ch) || buf.length >= 8;
    if (brk || i === chars.length - 1) flush((i + 1) * slice);
  });
  return words;
}

export function buildTimeline(
  shots: Shot[],
  voices: Array<{ words: Word[]; voiceDur: number } | null>,
): { shots: ShotTiming[]; total: number } {
  const lead = 0.36;
  const tail = 0.42;
  const lastTail = 0.95;
  let cursor = 0;
  const timed: ShotTiming[] = shots.map((shot, index) => {
    const voice = voices[index];
    const voiceDur = voice?.voiceDur ?? shot.durationHint ?? estimateSpeechSeconds(shot.say);
    const thisTail = index === shots.length - 1 ? lastTail : tail;
    const dur = lead + voiceDur + thisTail;
    const voiceStart = cursor + lead;
    const rel = voice?.words?.length ? withPunctuation(shot.say, voice.words) : syntheticWords(shot.say, voiceDur);
    const words = rel.map((w) => ({ w: w.w, s: voiceStart + w.s, e: voiceStart + w.e }));
    const row: ShotTiming = { index, say: shot.say, start: cursor, dur, voiceStart, voiceDur, words };
    cursor += dur;
    return row;
  });
  return { shots: timed, total: cursor };
}

/** Fit shot lengths to an existing audio file. Subtitles are estimated inside each voice window. */
export function timelineFromAudio(shots: Shot[], audioDur: number): { shots: ShotTiming[]; total: number } {
  const weights = shots.map((s) => Math.max(1, [...s.say.replace(/\s/g, "")].length));
  const sum = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  const timed = shots.map((shot, index) => {
    const dur = index === shots.length - 1 ? Math.max(0.4, audioDur - cursor) : (audioDur * weights[index]) / sum;
    const voiceDur = Math.max(0.3, dur - 0.2);
    const voiceStart = cursor + 0.08;
    const words = syntheticWords(shot.say, voiceDur).map((w) => ({ w: w.w, s: voiceStart + w.s, e: voiceStart + w.e }));
    const row: ShotTiming = { index, say: shot.say, start: cursor, dur, voiceStart, voiceDur, words };
    cursor += dur;
    return row;
  });
  return { shots: timed, total: audioDur };
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
