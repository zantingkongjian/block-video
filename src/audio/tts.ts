import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Word } from "../types.js";
import { packageRoot } from "../root.js";

export interface Speech {
  audioPath: string;
  words: Word[];
  cached: boolean;
}

export async function synthesize(text: string, voice: string, rate: string, cacheDir: string): Promise<Speech> {
  mkdirSync(cacheDir, { recursive: true });
  const key = createHash("sha1").update(`${voice}|${rate}|${text}`).digest("hex").slice(0, 20);
  const audioPath = path.join(cacheDir, `${key}.mp3`);
  const wordsPath = path.join(cacheDir, `${key}.json`);
  if (existsSync(audioPath) && existsSync(wordsPath)) {
    return { audioPath, words: JSON.parse(readFileSync(wordsPath, "utf8")) as Word[], cached: true };
  }
  const script = path.join(packageRoot(), "scripts", "tts_edge.py");
  const textFile = path.join(cacheDir, `${key}.txt`);
  writeFileSync(textFile, text, "utf8");
  await run(process.env.BLOCK_VIDEO_PYTHON || "python3", [
    script,
    "--text-file", textFile,
    "--voice", voice,
    "--rate", rate,
    "--out", audioPath,
    "--words", wordsPath,
  ]);
  if (!existsSync(audioPath) || !existsSync(wordsPath)) {
    throw new Error("edge-tts did not write audio. Install the optional GPL-3.0 package with `pip install edge-tts`, or render with --no-tts / --audio. See NOTICE.");
  }
  return { audioPath, words: JSON.parse(readFileSync(wordsPath, "utf8")) as Word[], cached: false };
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (b) => { err += b.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`TTS failed (${code}): ${err.slice(-800)}\nUse --no-tts for silent timing, or --audio with your own track. edge-tts is optional and not required for a local demo.`));
    });
  });
}
