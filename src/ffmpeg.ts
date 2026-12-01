import { spawn } from "node:child_process";

export function ffmpeg(args: string[]): Promise<void> {
  return run("ffmpeg", ["-hide_banner", "-y", ...args]);
}

export function ffprobe(file: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration,size,bit_rate:stream=codec_name,width,height,pix_fmt,color_space,r_frame_rate,avg_frame_rate,sample_rate,channels",
      "-of", "json",
      file,
    ], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (b) => { out += b.toString(); });
    child.stderr.on("data", (b) => { err += b.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(err || `ffprobe ${code}`));
      else resolve(JSON.parse(out));
    });
  });
}

export async function probeDuration(file: string): Promise<number> {
  const data = await ffprobe(file) as { format?: { duration?: string } };
  const n = Number(data.format?.duration ?? 0);
  if (!Number.isFinite(n) || n <= 0) throw new Error("无法读取音频时长：" + file);
  return n;
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    child.stderr.on("data", (b) => { err += b.toString(); });
    child.on("error", (e) => reject(new Error(`${cmd} 无法启动：${(e as Error).message}`)));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} 退出 ${code}\n${err.slice(-1500)}`));
    });
  });
}

export function filterPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
}
