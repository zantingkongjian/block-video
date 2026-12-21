import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadStoryboard, parseStoryboard } from "./schema.js";
import { planWithRules, normalizeScript } from "./planner/rules.js";
import { planWithLlm } from "./planner/llm.js";
import { buildTimeline, timelineFromAudio } from "./audio/timeline.js";
import type { ShotTiming } from "./types.js";
import { cuesForShots, renderAss } from "./audio/subtitles.js";
import { synthesize } from "./audio/tts.js";
import { writeBed, writeSilence } from "./audio/bed.js";
import { resolveFont } from "./font.js";
import { ffmpeg, ffprobe, filterPath, probeDuration } from "./ffmpeg.js";
import { openRenderer, writeFrameSequence } from "./render/capture.js";
import type { Cue, Quality, Storyboard, Style, ThemeName } from "./types.js";
import { ASSETS, ANIMATIONS } from "./library/catalog.js";
import { measureLlmTokens, rulesTokens } from "./library/tokens.js";
import { evaluate, type RenderMeta } from "./eval/run.js";

interface Flags {
  output?: string;
  style?: string;
  theme?: string;
  aspect?: string;
  voice?: string;
  rate?: string;
  planner?: string;
  noTts: boolean;
  audio?: string;
  split: boolean;
  frames?: number;
  width?: number;
  height?: number;
  fps?: number;
  quality?: string;
  crf?: number;
  font?: string;
  ldraw?: string;
  cache?: string;
  keepFrames: boolean;
  seed?: number;
  at?: number;
  noBed: boolean;
  shot?: number;
  video?: string;
  noEval: boolean;
}

function readFlags(argv: string[]): { cmd: string; input?: string; flags: Flags } {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      style: { type: "string" },
      theme: { type: "string" },
      aspect: { type: "string" },
      voice: { type: "string" },
      rate: { type: "string" },
      planner: { type: "string" },
      "no-tts": { type: "boolean" },
      audio: { type: "string" },
      split: { type: "boolean" },
      frames: { type: "string" },
      width: { type: "string" },
      height: { type: "string" },
      fps: { type: "string" },
      quality: { type: "string" },
      crf: { type: "string" },
      font: { type: "string" },
      ldraw: { type: "string" },
      cache: { type: "string" },
      "keep-frames": { type: "boolean" },
      seed: { type: "string" },
      at: { type: "string" },
      "no-bed": { type: "boolean" },
      shot: { type: "string" },
      video: { type: "string" },
      "no-eval": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || positionals.length === 0) {
    console.log(`block-video — script or storyboard JSON to a Lego-brick or voxel MP4

Usage
  node dist/cli.js render <storyboard.json|script.txt> -o out.mp4
  node dist/cli.js plan   <script.txt> -o storyboard.json
  node dist/cli.js still  <storyboard.json|script.txt> --at 2.5 -o frame.jpg
  node dist/cli.js eval   <storyboard.json> --video out.mp4
  node dist/cli.js tokens <script.txt|storyboard.json>
  node dist/cli.js library

Audio (edge-tts is optional)
  --no-tts                    silent / mock timing from durationHint; no Python, no network
  --audio file.wav            your own narration or a commercial TTS export; subtitles still burn in
  Default voice tries optional edge-tts (GPL-3.0). Those online voices have unclear commercial terms.

Common flags
  --style lego|voxel          --theme ink|paper|dusk|studio|morning|overcast
  --aspect portrait|landscape --fps 30 --width --height
  --quality draft|standard|high
  --no-bed                    skip the synthesized bed
  --voice NAME                default zh-CN-YunxiNeural, or en-US-JennyNeural for English scripts
  --rate +0%
  --planner rules|llm         .txt only. rules spends 0 tokens
  --frames N                  first N frames, for smoke tests
  --shot N                    one shot, 0-based
  --split                     also write one mp4 per shot
  --crf 18 --font file.otf --ldraw dir --cache dir
  --keep-frames --seed 1 --no-eval

render runs eval afterwards. A failing gate exits 1. --no-eval skips it.

Optional LLM planner (otherwise rules, 0 tokens)
  BLOCK_VIDEO_LLM_BASE   or OPENAI_BASE_URL
  BLOCK_VIDEO_LLM_KEY    or OPENAI_API_KEY
  BLOCK_VIDEO_LLM_MODEL  or OPENAI_MODEL
  Malformed model JSON is repaired once, then the rules planner is used.
`);
    process.exit(values.help ? 0 : 1);
  }
  const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  return {
    cmd: positionals[0],
    input: positionals[1],
    flags: {
      output: values.output,
      style: values.style,
      theme: values.theme,
      aspect: values.aspect,
      voice: values.voice,
      rate: values.rate,
      planner: values.planner,
      noTts: values["no-tts"] === true,
      audio: values.audio,
      split: values.split === true,
      frames: num(values.frames),
      width: num(values.width),
      height: num(values.height),
      fps: num(values.fps),
      quality: values.quality,
      crf: num(values.crf),
      font: values.font,
      ldraw: values.ldraw,
      cache: values.cache,
      keepFrames: values["keep-frames"] === true,
      seed: num(values.seed),
      at: num(values.at),
      noBed: values["no-bed"] === true,
      shot: num(values.shot),
      video: values.video,
      noEval: values["no-eval"] === true,
    },
  };
}

interface Loaded {
  board: Storyboard;
  usage: RenderMeta["tokens"] & { planner: string; encoder: string };
}

async function loadBoard(input: string, flags: Flags): Promise<Loaded> {
  if (input.endsWith(".json")) {
    return {
      board: applyOverrides(loadStoryboard(input), flags),
      usage: { planner: "storyboard", prompt: 0, completion: 0, encoder: "none" },
    };
  }
  const text = readFileSync(input, "utf8");
  const planner = flags.planner || "rules";
  let board: Storyboard;
  let usage: Loaded["usage"];
  if (planner === "llm") {
    const planned = await planWithLlm(text);
    board = planned.board;
    usage = {
      planner: "llm",
      prompt: planned.promptTokens,
      completion: planned.completionTokens,
      encoder: planned.fallback ? "none" : "api",
    };
    if (planned.fallback) console.warn(`[plan] llm fallback to rules (${planned.reason ?? "invalid output"})`);
    else console.log(`[plan] llm tokens in ${planned.promptTokens} out ${planned.completionTokens}`);
  } else {
    board = planWithRules(text, {
      style: flags.style === "voxel" || flags.style === "lego" ? flags.style : undefined,
      theme: isTheme(flags.theme) ? flags.theme : undefined,
    });
    usage = { planner: "rules", prompt: 0, completion: 0, encoder: "none" };
  }
  const joined = normalizeScript(board.shots.map((s) => s.say).join(""));
  if (joined !== normalizeScript(text)) {
    throw new Error("分镜口播与原文不一致");
  }
  return { board: applyOverrides(parseStoryboard(board), flags), usage };
}

function applyOverrides(board: Storyboard, flags: Flags): Storyboard {
  const next: Storyboard = { ...board, shots: board.shots.map((s) => ({ ...s, scene: { ...s.scene } })) };
  if (flags.style === "lego" || flags.style === "voxel") next.style = flags.style;
  if (isTheme(flags.theme)) next.theme = flags.theme;
  if (flags.aspect === "portrait" || flags.aspect === "landscape") next.aspect = flags.aspect;
  if (flags.voice) next.voice = flags.voice;
  if (flags.rate) next.rate = flags.rate;
  if (flags.fps) next.fps = flags.fps;
  if (flags.width) next.width = flags.width;
  if (flags.height) next.height = flags.height;
  if (flags.seed !== undefined) next.seed = flags.seed;
  if (flags.shot !== undefined) {
    const shot = next.shots[flags.shot];
    if (!shot) throw new Error("没有第 " + flags.shot + " 镜");
    next.shots = [shot];
  }
  return next;
}

function isTheme(v: string | undefined): v is ThemeName {
  return v === "ink" || v === "paper" || v === "dusk" || v === "studio" || v === "morning" || v === "overcast";
}

function formatOf(board: Storyboard, flags: Flags): { width: number; height: number; fps: number } {
  const aspect = flags.aspect || board.aspect || "portrait";
  const fps = flags.fps || board.fps || 30;
  if (flags.width && flags.height) return { width: flags.width, height: flags.height, fps };
  if (board.width && board.height && !flags.aspect) return { width: board.width, height: board.height, fps };
  if (aspect === "landscape") return { width: 1920, height: 1080, fps };
  return { width: 1080, height: 1920, fps };
}

async function main(): Promise<void> {
  const { cmd, input, flags } = readFlags(process.argv.slice(2));
  if (cmd === "library") {
    const primitives = ASSETS.filter((asset) => asset.layer === "primitive").length;
    const kits = ASSETS.filter((asset) => asset.layer === "kit").length;
    console.log(JSON.stringify({
      count: ASSETS.length,
      primitives,
      kits,
      note: "颜色和服装变体不算新零件。动画列在 animations，不计入 count。不足 200 是有意的：多放零件会拖慢软件渲染。见 docs/library.md。",
      items: ASSETS.map((asset) => ({ id: asset.id, layer: asset.layer, label: asset.label, summary: asset.summary })),
      animations: ANIMATIONS,
    }, null, 2));
    return;
  }
  if (!input) throw new Error("缺少输入文件");
  if (cmd === "tokens") {
    const report = tokenReport(input);
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (cmd === "eval") {
    const video = flags.video || flags.output;
    if (!video) throw new Error("eval 需要 --video out.mp4");
    const board = loadStoryboard(input);
    const meta = readMeta(video);
    const result = await evaluate({ board, video, meta, seed: board.seed ?? 1 });
    const evalPath = video.replace(/\.mp4$/i, "") + ".eval.json";
    writeFileSync(evalPath, JSON.stringify(result, null, 2) + "\n");
    console.log(result.summary);
    console.log(evalPath);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (cmd === "plan") {
    const { board, usage } = await loadBoard(input, flags);
    const out = flags.output || "storyboard.json";
    mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    writeFileSync(out, JSON.stringify(board, null, 2) + "\n");
    console.log(JSON.stringify({ output: out, planner: usage.planner, tokens: usage }));
    return;
  }
  if (cmd !== "render" && cmd !== "still") throw new Error("未知命令 " + cmd);
  const t0 = Date.now();
  const { board, usage } = await loadBoard(input, flags);
  const fmt = formatOf(board, flags);
  const quality = (flags.quality as Quality) || "standard";
  if (!["draft", "standard", "high"].includes(quality)) throw new Error("quality 只能是 draft、standard、high");
  const style: Style = board.style || "lego";
  const theme: ThemeName = board.theme || "ink";
  const voice = board.voice || "zh-CN-YunxiNeural";
  const rate = board.rate || "+0%";
  const cache = path.resolve(flags.cache || "cache");
  const timings = await timeShots(board, flags, voice, rate, cache);

  if (cmd === "still") {
    const at = flags.at ?? 1.2;
    const out = flags.output || "still.jpg";
    const shot = shotAt(timings.shots, at);
    const font = await resolveFont(flags.font);
    const session = await openRenderer({
      style, theme,
      shots: board.shots.map((s) => ({ scene: s.scene, camera: s.camera ?? {} })),
      width: fmt.width, height: fmt.height,
      seed: board.seed ?? 1,
      quality,
      fontFile: font?.file,
      ldrawDir: flags.ldraw,
    });
    try {
      const frame = await session.frame(shot.index, at - shot.start, shot.dur);
      mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      writeFileSync(out, frame.jpeg);
      console.log(JSON.stringify({ output: path.resolve(out), at, checksum: frame.checksum, variance: Math.round(frame.variance) }));
    } finally {
      await session.close();
    }
    return;
  }

  const output = flags.output || "out.mp4";
  const work = path.join(cache, "work", path.basename(output).replace(/\W+/g, "_"));
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  const font = await resolveFont(flags.font);
  if (!font) console.warn("[font] 没有找到中文字体，字幕可能缺字");
  else console.log(`[font] ${font.family} ${font.file}`);

  const cues = cuesForShots(timings.shots, 14);
  if (font) writeFileSync(path.join(work, "subs.ass"), renderAss(cues, fmt.width, fmt.height, font.family));
  const audio = await buildAudio(timings, flags, work);
  const frameCount = flags.frames && flags.frames > 0
    ? Math.min(flags.frames, Math.max(1, Math.round(timings.total * fmt.fps)))
    : Math.max(1, Math.round(timings.total * fmt.fps));
  const session = await openRenderer({
    style, theme,
    shots: board.shots.map((s) => ({ scene: s.scene, camera: s.camera ?? {} })),
    width: fmt.width, height: fmt.height,
    seed: board.seed ?? 1,
    quality,
    fontFile: font?.file,
    ldrawDir: flags.ldraw,
  });
  const framesDir = path.join(work, "frames");
  try {
    await writeFrameSequence({
      session,
      frameCount,
      dir: framesDir,
      shotOf: (i) => {
        const t = i / fmt.fps;
        const shot = shotAt(timings.shots, Math.min(t, timings.total - 0.001));
        return { shotIndex: shot.index, local: t - shot.start, duration: shot.dur };
      },
      onProgress: (done, total, ms) => {
        if (done === 1 || done === total || done % 15 === 0) {
          const fps = done / (ms / 1000);
          const eta = Math.round((total - done) / Math.max(0.01, fps));
          console.log(`[frame] ${done}/${total}  ${fps.toFixed(2)} fps  eta ${eta}s`);
        }
      },
    });
  } finally {
    await session.close();
  }

  const duration = frameCount / fmt.fps;
  mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  const vf: string[] = [];
  if (font && cues.length) {
    vf.push(`ass=${filterPath(path.join(work, "subs.ass"))}:fontsdir=${filterPath(path.dirname(font.file))}`);
  }
  vf.push("scale=in_range=pc:out_range=tv,format=yuv420p");
  await ffmpeg([
    "-framerate", String(fmt.fps),
    "-start_number", "0",
    "-i", path.join(framesDir, "%05d.jpg"),
    "-i", audio,
    "-t", duration.toFixed(3),
    "-vf", vf.join(","),
    "-r", String(fmt.fps),
    "-c:v", "libx264",
    "-profile:v", "high",
    "-preset", "slow",
    "-pix_fmt", "yuv420p",
    "-color_range", "tv",
    "-crf", String(flags.crf ?? 18),
    "-colorspace", "bt709",
    "-color_primaries", "bt709",
    "-color_trc", "bt709",
    "-c:a", "aac",
    "-b:a", "160k",
    "-ar", "48000",
    "-ac", "2",
    "-movflags", "+faststart",
    path.resolve(output),
  ]);
  if (flags.split) await splitShots(path.resolve(output), timings.shots, flags.crf ?? 18);
  const probe = await ffprobe(path.resolve(output));
  const crf = flags.crf ?? 18;
  const report = {
    output: displayPath(output),
    command: reportCommand(input, output, flags, crf),
    style, theme, quality,
    width: fmt.width, height: fmt.height, fps: fmt.fps,
    duration_s: Number(duration.toFixed(3)),
    shots: timings.shots.map((shot) => ({ say: shot.say, start: round3(shot.start), dur: round3(shot.dur) })),
    captions: cues.length,
    cues: cues.map((cue) => ({ text: cue.text, start: round3(cue.start), end: round3(cue.end) })),
    frames: frameCount,
    frames_limited: Boolean(flags.frames && flags.frames > 0),
    crf,
    planner: usage.planner,
    tokens: {
      prompt: usage.prompt ?? 0,
      completion: usage.completion ?? 0,
      total: (usage.prompt ?? 0) + (usage.completion ?? 0),
      encoder: usage.encoder,
    },
    no_tts: flags.noTts,
    no_bed: flags.noBed,
    seed: board.seed ?? 1,
    font: font?.family ?? null,
    wall_s: Number(((Date.now() - t0) / 1000).toFixed(2)),
    ffprobe: probe,
  };
  const reportPath = output.replace(/\.mp4$/i, "") + ".report.json";
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  if (!flags.keepFrames) rmSync(work, { recursive: true, force: true });
  console.log(JSON.stringify({ output: report.output, wall_s: report.wall_s, frames: frameCount, report: path.resolve(reportPath), tokens: report.tokens }));
  if (!flags.noEval) {
    const result = await evaluate({
      board,
      video: path.resolve(output),
      meta: report,
      seed: board.seed ?? 1,
    });
    const evalPath = output.replace(/\.mp4$/i, "") + ".eval.json";
    writeFileSync(evalPath, JSON.stringify(result, null, 2) + "\n");
    console.log(result.summary);
    if (!result.ok) throw new Error("评估未通过，见 " + evalPath);
  }
}

async function timeShots(board: Storyboard, flags: Flags, voice: string, rate: string, cache: string) {
  if (flags.audio) {
    const dur = await probeDuration(flags.audio);
    return timelineFromAudio(board.shots, dur);
  }
  if (flags.noTts) return buildTimeline(board.shots, board.shots.map(() => null));
  const voices = [];
  let hits = 0;
  for (const shot of board.shots) {
    const speech = await synthesize(shot.say, voice, rate, path.join(cache, "tts"));
    if (speech.cached) hits++;
    const voiceDur = speech.words.length ? speech.words[speech.words.length - 1].e + 0.08 : 1.5;
    voices.push({ words: speech.words, voiceDur, audioPath: speech.audioPath });
  }
  console.log(`[tts] ${voices.length} 句，缓存命中 ${hits}`);
  const timeline = buildTimeline(board.shots, voices);
  return { ...timeline, files: voices.map((v) => v.audioPath) };
}

async function buildAudio(
  timings: { shots: ShotTiming[]; total: number; files?: string[] },
  flags: Flags,
  work: string,
): Promise<string> {
  const voice = path.join(work, "voice.wav");
  const bed = path.join(work, "bed.wav");
  const mix = path.join(work, "mix.wav");
  if (flags.audio) {
    await ffmpeg(["-i", flags.audio, "-ar", "48000", "-ac", "2", voice]);
  } else if (timings.files?.length) {
    await concatVoices(timings.files, timings.shots, timings.total, voice);
  } else {
    writeSilence(voice, timings.total + 0.2);
  }
  const cuts = timings.shots.slice(1).map((s) => s.start);
  if (flags.noBed) writeSilence(bed, timings.total + 0.2);
  else writeBed(bed, timings.total + 0.2, cuts);
  const filter = [
    "[1:a]volume=0.5[b]",
    "[0:a]volume=2.6,asplit=2[v][sc]",
    "[b][sc]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=380[ducked]",
    "[v][ducked]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89,loudnorm=I=-16:TP=-1.5:LRA=11[o]",
  ].join(";");
  const plain = [
    "[1:a]volume=0.5[b]",
    "[0:a]volume=2.6,asplit=2[v][sc]",
    "[b][sc]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=380[ducked]",
    "[v][ducked]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89[o]",
  ].join(";");
  try {
    await ffmpeg(["-i", voice, "-i", bed, "-filter_complex", filter, "-map", "[o]", "-ar", "48000", "-ac", "2", mix]);
  } catch (err) {
    console.warn("[audio] loudnorm 跳过", (err as Error).message.split("\n")[0]);
    await ffmpeg(["-i", voice, "-i", bed, "-filter_complex", plain, "-map", "[o]", "-ar", "48000", "-ac", "2", mix]);
  }
  return mix;
}

async function concatVoices(files: string[], shots: ShotTiming[], total: number, out: string): Promise<void> {
  const args: string[] = [];
  files.forEach((f) => args.push("-i", f));
  const parts = shots.map((s, i) => {
    const ms = Math.max(0, Math.round(s.voiceStart * 1000));
    return `[${i}:a]adelay=${ms}:all=1,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[v${i}]`;
  });
  const mixIn = shots.map((_, i) => `[v${i}]`).join("");
  const filter = `${parts.join(";")};${mixIn}amix=inputs=${shots.length}:normalize=0:duration=longest,apad=pad_dur=${Math.max(0, total).toFixed(3)}[o]`;
  await ffmpeg([...args, "-filter_complex", filter, "-map", "[o]", "-t", (total + 0.05).toFixed(3), "-ar", "48000", "-ac", "2", out]);
}

function displayPath(p: string): string {
  const abs = path.resolve(p);
  const rel = path.relative(process.cwd(), abs);
  return rel.startsWith("..") || path.isAbsolute(rel) ? abs : rel;
}

function reportCommand(input: string, output: string, flags: Flags, crf: number): string {
  const parts = ["node dist/cli.js render", input, "-o", output, "--crf", String(crf)];
  if (flags.quality && flags.quality !== "standard") parts.push("--quality", flags.quality);
  if (flags.noTts) parts.push("--no-tts");
  if (flags.noBed) parts.push("--no-bed");
  if (flags.frames) parts.push("--frames", String(flags.frames));
  if (flags.width) parts.push("--width", String(flags.width));
  if (flags.height) parts.push("--height", String(flags.height));
  return parts.join(" ");
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function tokenReport(input: string): unknown {
  if (input.endsWith(".json")) {
    return { input, rules: rulesTokens(), note: "分镜 JSON 不再经过规划，中间步骤 token 为 0。" };
  }
  const script = readFileSync(input, "utf8");
  return { input, rules: rulesTokens(), llm_if_enabled: measureLlmTokens(script) };
}

function readMeta(video: string): RenderMeta | undefined {
  const reportPath = video.replace(/\.mp4$/i, "") + ".report.json";
  try {
    return JSON.parse(readFileSync(reportPath, "utf8")) as RenderMeta;
  } catch {
    return undefined;
  }
}

function shotAt(shots: ShotTiming[], t: number): ShotTiming {
  return shots.find((s) => t >= s.start && t < s.start + s.dur) ?? shots[shots.length - 1];
}

async function splitShots(file: string, shots: ShotTiming[], crf: number): Promise<void> {
  const stem = file.replace(/\.mp4$/i, "");
  for (const shot of shots) {
    const out = `${stem}-shot-${String(shot.index + 1).padStart(2, "0")}.mp4`;
    await ffmpeg([
      "-ss", shot.start.toFixed(3),
      "-t", shot.dur.toFixed(3),
      "-i", file,
      "-c:v", "libx264",
      "-crf", String(crf),
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "160k",
      "-movflags", "+faststart",
      out,
    ]);
    console.log("[split]", out);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
