import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import type { Quality, SceneSpec, Style, ThemeName } from "../types.js";
import type { RenderPayload } from "../renderer/main.js";
import { startServer, type PreviewServer } from "./server.js";

export interface ShotView {
  scene: SceneSpec;
  camera: RenderPayload["camera"];
}

export interface SessionOptions {
  style: Style;
  theme: ThemeName;
  shots: ShotView[];
  width: number;
  height: number;
  seed: number;
  quality: Quality;
  fontFile?: string;
  ldrawDir?: string;
}

export interface FrameResult {
  jpeg: Buffer;
  checksum: number;
  variance: number;
}

export interface RendererSession {
  frame(shotIndex: number, time: number, duration: number): Promise<FrameResult>;
  close(): Promise<void>;
}

export async function openRenderer(opts: SessionOptions): Promise<RendererSession> {
  const server = await startServer({
    fontFile: opts.fontFile,
    ldrawDir: opts.ldrawDir,
  });
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--disable-dev-shm-usage",
      "--no-sandbox",
      "--hide-scrollbars",
      "--mute-audio",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: Math.min(opts.width, 1280), height: Math.min(opts.height, 1280) },
    deviceScaleFactor: 1,
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (err) => console.error("[renderer]", err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("[renderer]", msg.text());
  });
  await page.goto(server.url, { waitUntil: "load" });
  await page.waitForFunction(() => typeof window.__bv?.init === "function");
  let current = -1;
  const ldrawBase = opts.ldrawDir ? new URL("/ldraw/", server.url).toString() : undefined;
  return {
    async frame(shotIndex, time, duration) {
      if (shotIndex !== current) {
        const shot = opts.shots[shotIndex];
        if (!shot) throw new Error("镜头下标越界 " + shotIndex);
        const payload: RenderPayload = {
          style: opts.style,
          theme: opts.theme,
          scene: shot.scene,
          width: opts.width,
          height: opts.height,
          seed: opts.seed + shotIndex * 17,
          quality: opts.quality,
          camera: shot.camera,
          fontUrl: opts.fontFile ? "/font" : undefined,
          ldrawBase,
        };
        await page.evaluate(async (p) => { await window.__bv.init(p); }, payload);
        current = shotIndex;
      }
      const result = await page.evaluate(
        ({ time: t, duration: d }) => window.__bv.frame(t, d),
        { time, duration },
      );
      const b64 = result.jpeg.split(",")[1] || "";
      return { jpeg: Buffer.from(b64, "base64"), checksum: result.checksum, variance: result.variance };
    },
    close: () => closeAll(browser, page, server),
  };
}

async function closeAll(browser: Browser, page: Page, server: PreviewServer): Promise<void> {
  await page.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  await server.close();
}

export async function writeFrameSequence(opts: {
  session: RendererSession;
  shotOf: (frameIndex: number) => { shotIndex: number; local: number; duration: number };
  frameCount: number;
  dir: string;
  onProgress?: (done: number, total: number, ms: number) => void;
}): Promise<void> {
  mkdirSync(opts.dir, { recursive: true });
  const t0 = Date.now();
  for (let i = 0; i < opts.frameCount; i++) {
    const shot = opts.shotOf(i);
    const frame = await opts.session.frame(shot.shotIndex, shot.local, shot.duration);
    writeFileSync(path.join(opts.dir, `${String(i).padStart(5, "0")}.jpg`), frame.jpeg);
    opts.onProgress?.(i + 1, opts.frameCount, Date.now() - t0);
  }
}
