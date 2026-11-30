import { readFileSync } from "node:fs";
import path from "node:path";
import { parseStoryboard } from "../schema.js";
import type { Storyboard } from "../types.js";
import { packageRoot } from "../root.js";
import { normalizeScript } from "./rules.js";

export function llmEnv(): { base: string; key: string; model: string } | null {
  const base = process.env.BLOCK_VIDEO_LLM_BASE || process.env.OPENAI_BASE_URL || "";
  const key = process.env.BLOCK_VIDEO_LLM_KEY || process.env.OPENAI_API_KEY || "";
  const model = process.env.BLOCK_VIDEO_LLM_MODEL || process.env.OPENAI_MODEL || "";
  if (!base || !key || !model) return null;
  return { base, key, model };
}

export async function planWithLlm(script: string): Promise<{ board: Storyboard; promptTokens: number; completionTokens: number }> {
  const env = llmEnv();
  if (!env) {
    throw new Error("未设置 BLOCK_VIDEO_LLM_BASE / BLOCK_VIDEO_LLM_KEY / BLOCK_VIDEO_LLM_MODEL，无法调用规划模型");
  }
  const prompt = readFileSync(path.join(packageRoot(), "prompts", "plan.md"), "utf8").replace("{{SCRIPT}}", script.trim());
  const body = {
    model: env.model,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: prompt }],
  };
  const res = await fetch(env.base.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.key}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`规划模型请求失败 ${res.status}: ${detail.slice(0, 400)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("规划模型没有返回内容");
  const board = parseStoryboard(JSON.parse(content));
  const joined = normalizeScript(board.shots.map((s) => s.say).join(""));
  if (joined !== normalizeScript(script)) {
    throw new Error("规划模型改写了口播原文，已拒绝这份分镜");
  }
  return {
    board,
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
  };
}
