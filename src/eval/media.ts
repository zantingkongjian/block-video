import { spawn } from "node:child_process";
import { ffprobe } from "../ffmpeg.js";
import { THRESHOLDS } from "./thresholds.js";
import type { Check } from "./types.js";

export interface ProbeStream {
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  pix_fmt?: string;
  color_space?: string;
  sample_rate?: string;
  channels?: number;
}

export interface Probe {
  streams?: ProbeStream[];
  format?: { duration?: string; size?: string; bit_rate?: string };
}

function num(rate: string | undefined): number {
  if (!rate || rate === "0/0") return 0;
  const [a, b] = rate.split("/").map(Number);
  if (!b) return a || 0;
  return a / b;
}

function check(id: string, category: Check["category"], ok: boolean, detail: string, extra?: Partial<Check>): Check {
  return { id, category, status: ok ? "pass" : "fail", detail, ...extra };
}

export function judgeProbe(probe: Probe, expect: { width: number; height: number; fps: number; duration: number }): Check[] {
  const video = probe.streams?.find((stream) => stream.width);
  const audio = probe.streams?.find((stream) => stream.codec_name === "aac" || stream.sample_rate);
  const duration = Number(probe.format?.duration ?? 0);
  const size = Number(probe.format?.size ?? 0);
  const fps = num(video?.avg_frame_rate) || num(video?.r_frame_rate);
  const out: Check[] = [];
  out.push(check("file", "stability", size > 10_000 && duration > 0.05, `大小 ${size} 字节，时长 ${duration.toFixed(3)}s`));
  out.push(check("duration", "stability", Math.abs(duration - expect.duration) <= THRESHOLDS.durationSlackS,
    `文件 ${duration.toFixed(3)}s，报告 ${expect.duration.toFixed(3)}s，容差 ${THRESHOLDS.durationSlackS}s`,
    { value: duration }));
  const pix = video?.pix_fmt ?? "";
  const pixOk = pix === "yuv420p" || pix === "yuvj420p";
  out.push(check("codec", "picture", video?.codec_name === "h264" && pixOk,
    `${video?.codec_name ?? "无"} ${pix || "无像素格式"}。yuv420p 与 yuvj420p 都是 4:2:0；后者是 JPEG 全幅标记`));
  out.push(check("audio", "picture", Boolean(audio), audio ? `${audio.codec_name} ${audio.sample_rate ?? ""}` : "没有音轨"));
  out.push(check("size", "picture", video?.width === expect.width && video?.height === expect.height,
    `${video?.width ?? 0}×${video?.height ?? 0}，期望 ${expect.width}×${expect.height}`));
  out.push(check("fps", "picture", Math.abs(fps - expect.fps) < 0.05, `${fps.toFixed(3)} fps，期望 ${expect.fps}`));
  if (video?.color_space) {
    out.push(check("colorspace", "picture", video.color_space === "bt709", video.color_space));
  }
  return out;
}

export function judgeCrf(crf: number | undefined): Check {
  if (crf === undefined || !Number.isFinite(crf)) {
    return check("crf", "picture", false, "报告里没有 crf");
  }
  return check("crf", "picture", crf <= THRESHOLDS.crfMax, `crf ${crf}，上限 ${THRESHOLDS.crfMax}`, { value: crf });
}

export function judgeTokens(planner: string, prompt: number, completion: number): Check {
  const total = prompt + completion;
  if (planner === "llm") {
    return {
      id: "tokens",
      category: "efficiency",
      status: "pass",
      detail: `接口用量 prompt ${prompt} completion ${completion}`,
      value: total,
    };
  }
  const ok = prompt === 0 && completion === 0;
  return check("tokens", "efficiency", ok, ok ? "规则或分镜路径 token 为 0" : `非模型路径却记录了 ${total} token`, { value: total });
}

export function judgeTime(wallS: number | undefined, fullHd: boolean): Check {
  if (wallS === undefined || !Number.isFinite(wallS)) {
    return { id: "time", category: "efficiency", status: "warn", detail: "报告里没有 wall_s" };
  }
  const budget = fullHd ? THRESHOLDS.fullBudgetS : THRESHOLDS.shortBudgetS;
  const hard = fullHd ? THRESHOLDS.fullHardS : THRESHOLDS.shortHardS;
  const status = wallS > hard ? "fail" : wallS > budget ? "warn" : "pass";
  return {
    id: "time",
    category: "efficiency",
    status,
    detail: `${wallS.toFixed(1)}s，目标 ${budget}s，硬上限 ${hard}s`,
    value: wallS,
    threshold: `${budget}/${hard}`,
  };
}

export function judgeLoudness(integrated: number | null, peak: number | null, narration: boolean): Check {
  if (!narration) {
    return { id: "loudness", category: "picture", status: "pass", detail: "没有口播，不量响度" };
  }
  if (integrated === null) return check("loudness", "picture", false, "没能读到 integrated loudness");
  const loudOk = integrated >= THRESHOLDS.loudnessMinLufs && integrated <= THRESHOLDS.loudnessMaxLufs;
  const peakOk = peak === null || peak <= THRESHOLDS.truePeakMaxDbfs;
  return check(
    "loudness",
    "picture",
    loudOk && peakOk,
    `I ${integrated.toFixed(1)} LUFS（${THRESHOLDS.loudnessMinLufs} 到 ${THRESHOLDS.loudnessMaxLufs}），peak ${peak === null ? "无" : peak.toFixed(1)} dBFS`,
    { value: integrated },
  );
}

export function judgeFrames(
  samples: Array<{ luma: number; hash: string; textBottomGap: number | null }>,
  fps: number,
  duration: number,
  height: number,
  expectCues: boolean,
): Check[] {
  const out: Check[] = [];
  if (!samples.length) {
    out.push(check("frames", "stability", false, "没有抽到帧"));
    return out;
  }
  const black = samples.filter((sample) => sample.luma < THRESHOLDS.blackLuma).length;
  const darkest = Math.min(...samples.map((sample) => sample.luma));
  out.push(check("black", "picture", black === 0, black ? `${black} 帧平均亮度低于 ${THRESHOLDS.blackLuma}` : `最暗 ${darkest.toFixed(1)}`));
  let run = 1;
  let worst = 1;
  let worstEnd = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].hash === samples[i - 1].hash) run += 1;
    else run = 1;
    if (run > worst) {
      worst = run;
      worstEnd = i;
    }
  }
  const startTime = (worstEnd - worst + 1) / Math.max(fps, 1);
  const inTail = startTime >= duration - THRESHOLDS.frozenTailS;
  const frozenFail = worst > THRESHOLDS.frozenFrames && !inTail && duration >= 1;
  out.push(check(
    "frozen",
    "picture",
    !frozenFail,
    `最长相同帧 ${worst}，上限 ${THRESHOLDS.frozenFrames}。从 ${startTime.toFixed(2)}s 起的静止如果落在结尾 ${THRESHOLDS.frozenTailS}s 里则放过`,
    { value: worst },
  ));
  const gaps = samples.map((sample) => sample.textBottomGap).filter((gap): gap is number => gap !== null);
  if (!gaps.length) {
    out.push({
      id: "subtitles",
      category: "picture",
      status: expectCues ? "fail" : "pass",
      detail: expectCues ? "成片里没有找到底部亮字" : "这段还没有字幕，跳过字形位置",
    });
  } else {
    const minGap = Math.min(...gaps);
    const need = Math.round(height * THRESHOLDS.subtitleMinGapRatio);
    out.push(check(
      "subtitles",
      "picture",
      minGap >= need,
      `字幕离底边最近 ${minGap}px，至少 ${need}px（画面高度的 ${THRESHOLDS.subtitleMinGapRatio}，目标 ${THRESHOLDS.subtitleTargetRatio}）`,
      { value: minGap, threshold: String(need) },
    ));
  }
  return out;
}

/**
 * A burned-in glyph stays near white. A lit baseplate is bright too, but warm,
 * so a plain luminance test treats the ground as a caption.
 */
export function isGlyphPixel(r: number, g: number, b: number): boolean {
  return r >= 186 && g >= 186 && b >= 186 && Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** gap is pixels above the bottom; height is the frame height. Returns null when the row is not text. */
export function gapFromRow(rowFromTop: number | null, height: number): number | null {
  if (rowFromTop === null) return null;
  return height - 1 - rowFromTop;
}

export function subtitleGapOk(gap: number, height: number): boolean {
  return gap >= Math.round(height * THRESHOLDS.subtitleMinGapRatio);
}

export function runFfmpeg(args: string[]): Promise<{ code: number; stderr: string; stdout: Buffer }> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (buf) => { out.push(buf as Buffer); });
    child.stderr.on("data", (buf) => { err += buf.toString(); });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stderr: err, stdout: Buffer.concat(out) }));
  });
}

export async function readProbe(file: string): Promise<Probe> {
  return ffprobe(file) as Promise<Probe>;
}

export async function readLoudness(file: string): Promise<{ integrated: number | null; peak: number | null }> {
  const { stderr } = await runFfmpeg(["-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const loud = [...stderr.matchAll(/I:\s+(-?[\d.]+)\s+LUFS/g)];
  const peaks = [...stderr.matchAll(/Peak:\s+(-?[\d.]+)\s+dBFS/g)];
  const integrated = loud.length ? Number(loud[loud.length - 1][1]) : null;
  const peak = peaks.length ? Number(peaks[peaks.length - 1][1]) : null;
  return { integrated, peak };
}

/**
 * Subtitle rows at a finer scale than the luma pass. Area-scaling a 1080p frame
 * down to a sixth mixes white glyphs into a bright plate, so the coarse pass
 * cannot tell them apart.
 */
export async function readSubtitleGaps(
  file: string,
  sampleW: number,
  sampleH: number,
  fullH: number,
): Promise<Array<number | null>> {
  const { stdout } = await runFfmpeg([
    "-i", file,
    "-vf", `scale=${sampleW}:${sampleH}:flags=area,format=rgb24`,
    "-f", "rawvideo",
    "pipe:1",
  ]);
  const stride = sampleW * sampleH * 3;
  if (stdout.length < stride) return [];
  const frames = Math.floor(stdout.length / stride);
  const textTop = Math.floor(sampleH * 0.68);
  const x0 = Math.floor(sampleW * 0.18);
  const x1 = Math.floor(sampleW * 0.82);
  const scale = fullH / sampleH;
  const gaps: Array<number | null> = [];
  for (let f = 0; f < frames; f++) {
    const base = f * stride;
    let lowest: number | null = null;
    for (let y = sampleH - 1; y >= textTop; y--) {
      let hits = 0;
      for (let x = x0; x < x1; x++) {
        const i = base + (y * sampleW + x) * 3;
        if (isGlyphPixel(stdout[i], stdout[i + 1], stdout[i + 2])) hits += 1;
      }
      if (hits >= 8) {
        lowest = y;
        break;
      }
    }
    gaps.push(lowest === null ? null : Math.round((sampleH - 1 - lowest) * scale));
  }
  return gaps;
}

export async function readFrames(
  file: string,
  sampleW: number,
  sampleH: number,
  fullH: number,
): Promise<Array<{ luma: number; hash: string; textBottomGap: number | null }>> {
  const { stdout } = await runFfmpeg([
    "-i", file,
    "-vf", `scale=${sampleW}:${sampleH}:flags=area,format=rgb24`,
    "-f", "rawvideo",
    "pipe:1",
  ]);
  const stride = sampleW * sampleH * 3;
  if (stdout.length < stride) return [];
  const frames = Math.floor(stdout.length / stride);
  const samples = [];
  const textTop = Math.floor(sampleH * 0.68);
  const scale = fullH / sampleH;
  for (let f = 0; f < frames; f++) {
    const base = f * stride;
    let sum = 0;
    let hash = 2166136261;
    let lowest: number | null = null;
    const rowHits = new Uint16Array(sampleH);
    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const i = base + (y * sampleW + x) * 3;
        const r = stdout[i];
        const g = stdout[i + 1];
        const b = stdout[i + 2];
        const luma = (r + g + b) / 3;
        sum += luma;
        const q = (Math.round(luma / 32) + y * 3 + x) & 255;
        hash = Math.imul(hash ^ q, 16777619);
        if (y >= textTop && r > 145 && g > 145 && b > 145 && x > sampleW * 0.15 && x < sampleW * 0.85) rowHits[y] += 1;
      }
    }
    for (let y = sampleH - 1; y >= textTop; y--) {
      if (rowHits[y] >= 3) {
        lowest = y;
        break;
      }
    }
    samples.push({
      luma: sum / (sampleW * sampleH),
      hash: (hash >>> 0).toString(16),
      textBottomGap: lowest === null ? null : Math.round((sampleH - 1 - lowest) * scale),
    });
  }
  return samples;
}
