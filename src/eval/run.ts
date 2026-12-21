import { normalizeScript } from "../planner/rules.js";
import { openRenderer } from "../render/capture.js";
import type { Storyboard } from "../types.js";
import { MANUAL, THRESHOLDS } from "./thresholds.js";
import { evaluateScene } from "./scene.js";
import {
  judgeCrf,
  judgeFrames,
  judgeLoudness,
  judgeProbe,
  judgeTime,
  judgeTokens,
  readFrames,
  readLoudness,
  readProbe,
  readSubtitleGaps,
} from "./media.js";
import type { Check, EvalReport } from "./types.js";

export interface RenderMeta {
  duration_s?: number;
  width?: number;
  height?: number;
  fps?: number;
  crf?: number;
  planner?: string;
  tokens?: { prompt?: number; completion?: number };
  no_tts?: boolean;
  no_bed?: boolean;
  frames_limited?: boolean;
  seed?: number;
  cues?: Array<{ text: string; start: number; end: number }>;
  wall_s?: number;
}

function line(check: Check): string {
  return `[${check.status}] ${check.category}.${check.id}  ${check.detail}`;
}

export function summarize(checks: Check[]): { ok: boolean; summary: string } {
  const fail = checks.filter((item) => item.status === "fail").length;
  const warn = checks.filter((item) => item.status === "warn").length;
  const pass = checks.filter((item) => item.status === "pass").length;
  const manual = checks.filter((item) => item.status === "manual").length;
  const head = fail ? `eval: FAIL  ${fail} 项失败，${pass} 项通过，${warn} 项警告` : `eval: PASS  ${pass} 项通过，${warn} 项警告`;
  return {
    ok: fail === 0,
    summary: `${head}，${manual} 项不自动判分\n${checks.map(line).join("\n")}`,
  };
}

/** Fail when the plan has no one-sentence change. Technical gates do not replace this. */
export function judgeChange(board: Storyboard): Check {
  const change = (board.change ?? "").trim();
  const ok = change.length >= 8 && (change.includes("所以") || /\bso\b/i.test(change) || /\btherefore\b/i.test(change));
  return {
    id: "change",
    category: "script",
    status: ok ? "pass" : "fail",
    detail: ok
      ? change
      : "change 为空或不合格。写成一句：谁遇见什么，所以画面怎样。英文可用 so / therefore。空字符串算失败。见 docs/quality.md。",
  };
}

function scriptChecks(board: Storyboard, meta: RenderMeta, duration: number): Check[] {
  const say = normalizeScript(board.shots.map((shot) => shot.say).join(""));
  const cues = meta.cues ?? [];
  const joined = normalizeScript(cues.map((cue) => cue.text).join(""));
  const checks: Check[] = [judgeChange(board)];
  if (!cues.length) {
    checks.push({
      id: "cue-text",
      category: "script",
      status: meta.frames_limited ? "pass" : "fail",
      detail: meta.frames_limited ? "截断成片没有字幕时间，跳过文本核对" : "报告里没有字幕",
    });
    return checks;
  }
  checks.push({
    id: "cue-text",
    category: "script",
    status: joined === say ? "pass" : "fail",
    detail: joined === say ? "烧录字符串和口播一致" : "字幕文本和口播不一致",
  });
  const inside = cues.filter((cue) => cue.end > 0.05 && cue.start < duration + 0.05);
  const ordered = inside.every((cue, i) => cue.end > cue.start && (i === 0 || cue.start >= inside[i - 1].start - 0.02));
  checks.push({
    id: "cue-time",
    category: "script",
    status: ordered && (meta.frames_limited || inside.length === cues.length) ? "pass" : "fail",
    detail: meta.frames_limited && !inside.length
      ? "截断在第一条字幕之前"
      : `${inside.length}/${cues.length} 条落在成片时间里`,
  });
  if (!meta.frames_limited && inside.length) {
    const covered = inside[inside.length - 1].end - inside[0].start;
    checks.push({
      id: "cue-cover",
      category: "script",
      status: covered > duration * 0.35 && inside[0].start < duration * 0.45 ? "pass" : "fail",
      detail: `字幕从 ${inside[0].start.toFixed(2)}s 到 ${inside[inside.length - 1].end.toFixed(2)}s，跨度 ${covered.toFixed(2)}s`,
    });
  }
  return checks;
}

async function determinism(board: Storyboard, width: number, height: number, seed: number): Promise<Check> {
  const long = Math.max(width, height);
  const scale = Math.min(1, 640 / long);
  const w = Math.max(160, Math.round(width * scale));
  const h = Math.max(160, Math.round(height * scale));
  const session = await openRenderer({
    style: board.style ?? "lego",
    theme: board.theme ?? "ink",
    shots: board.shots.map((shot) => ({ scene: shot.scene, camera: shot.camera ?? {} })),
    width: w,
    height: h,
    seed,
    quality: "draft",
  });
  try {
    const dur = board.shots[0]?.durationHint ?? 2;
    const t = Math.min(0.4, dur * 0.5);
    const a = await session.frame(0, t, dur);
    const b = await session.frame(0, t, dur);
    const ok = a.checksum === b.checksum && a.jpeg.length > 500;
    return {
      id: "determinism",
      category: "stability",
      status: ok ? "pass" : "fail",
      detail: ok
        ? `同一时刻两帧 checksum ${a.checksum} 一致（draft ${w}×${h}）`
        : `checksum ${a.checksum} 和 ${b.checksum} 不一致`,
      value: a.checksum,
    };
  } finally {
    await session.close();
  }
}

export async function evaluate(opts: {
  board: Storyboard;
  video: string;
  meta?: RenderMeta;
  seed?: number;
  skipDeterminism?: boolean;
}): Promise<EvalReport> {
  const meta = opts.meta ?? {};
  const checks: Check[] = [...evaluateScene(opts.board)];
  let probe: Awaited<ReturnType<typeof readProbe>> | null = null;
  try {
    probe = await readProbe(opts.video);
  } catch (err) {
    checks.push({
      id: "probe",
      category: "stability",
      status: "fail",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
  const width = meta.width ?? opts.board.width ?? (opts.board.aspect === "landscape" ? 1920 : 1080);
  const height = meta.height ?? opts.board.height ?? (opts.board.aspect === "landscape" ? 1080 : 1920);
  const fps = meta.fps ?? opts.board.fps ?? 30;
  const duration = Number(probe?.format?.duration ?? meta.duration_s ?? 0);
  if (probe) checks.push(...judgeProbe(probe, { width, height, fps, duration: meta.duration_s ?? duration }));
  checks.push(judgeCrf(meta.crf));
  checks.push(judgeTokens(meta.planner ?? "storyboard", meta.tokens?.prompt ?? 0, meta.tokens?.completion ?? 0));
  const fullHd = width >= 1000 && height >= 1000 && !meta.frames_limited;
  checks.push(judgeTime(meta.wall_s, fullHd));
  if (probe && duration > 0.05) {
    const narration = meta.no_tts !== true && !meta.frames_limited;
    if (narration) {
      const loud = await readLoudness(opts.video);
      checks.push(judgeLoudness(loud.integrated, loud.peak, true));
    } else {
      checks.push(judgeLoudness(null, null, false));
    }
    const sampleW = Math.max(160, Math.round(width / 6));
    const sampleH = Math.max(160, Math.round(height / 6));
    const frames = await readFrames(opts.video, sampleW, sampleH, height);
    if (height >= 1000) {
      const fineW = Math.max(160, Math.round(width / 3));
      const fineH = Math.max(160, Math.round(height / 3));
      const gaps = await readSubtitleGaps(opts.video, fineW, fineH, height);
      if (gaps.length === frames.length && gaps.some((gap) => gap !== null)) {
        frames.forEach((frame, index) => { frame.textBottomGap = gaps[index]; });
      }
    }
    const expectCues = !meta.frames_limited && duration >= 1.2;
    checks.push(...judgeFrames(frames, fps, duration, height, expectCues));
  }
  checks.push(...scriptChecks(opts.board, meta, duration));
  if (!opts.skipDeterminism) {
    try {
      checks.push(await determinism(opts.board, width, height, opts.seed ?? meta.seed ?? opts.board.seed ?? 1));
    } catch (err) {
      checks.push({
        id: "determinism",
        category: "stability",
        status: "fail",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
  checks.push(...MANUAL.map((detail, index) => ({
    id: `note-${index + 1}`,
    category: "script" as const,
    status: "manual" as const,
    detail,
  })));
  const { ok, summary } = summarize(checks);
  return { ok, video: opts.video, summary, checks, manual: [...MANUAL] };
}

export { THRESHOLDS };
