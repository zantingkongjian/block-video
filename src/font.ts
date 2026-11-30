import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { packageRoot } from "./root.js";

const FONT_URL = "https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf";

export interface FontFace {
  file: string;
  family: string;
}

/** Prefer an OFL Noto file. Fall back to whatever CJK face the system already has. */
export async function resolveFont(explicit?: string): Promise<FontFace | null> {
  if (explicit && existsSync(explicit)) return { file: explicit, family: familyOf(explicit) };
  const cached = path.join(packageRoot(), "cache", "fonts", "NotoSansSC-Regular.otf");
  if (existsSync(cached) && statSync(cached).size > 1000) return { file: cached, family: familyOf(cached) };
  const bundled = path.join(packageRoot(), "assets", "fonts", "NotoSansSC-Regular.otf");
  if (existsSync(bundled)) return { file: bundled, family: familyOf(bundled) };
  try {
    mkdirSync(path.dirname(cached), { recursive: true });
    const res = await fetch(FONT_URL);
    if (res.ok && res.body) {
      await pipeline(Readable.fromWeb(res.body as import("stream/web").ReadableStream), createWriteStream(cached));
      if (statSync(cached).size > 1000) return { file: cached, family: familyOf(cached) };
    }
  } catch {
    /* offline */
  }
  return systemCjk();
}

function familyOf(file: string): string {
  const q = spawnSync("fc-query", ["--format", "%{family}", file], { encoding: "utf8" });
  const name = (q.stdout || "").split(",")[0]?.trim();
  return name || "Noto Sans SC";
}

function systemCjk(): FontFace | null {
  const q = spawnSync("fc-list", [":lang=zh", "file", "family"], { encoding: "utf8" });
  const lines = (q.stdout || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const preferred = lines.find((l) => /noto sans cjk sc|noto sans sc|source han sans sc/i.test(l))
    ?? lines.find((l) => /noto sans cjk|source han/i.test(l))
    ?? lines[0];
  if (!preferred) return null;
  const file = preferred.split(":")[0]?.trim();
  const family = preferred.split(":").slice(1).join(":").split(",")[0]?.trim();
  if (!file || !existsSync(file)) return null;
  return { file, family: family || "Noto Sans CJK SC" };
}
