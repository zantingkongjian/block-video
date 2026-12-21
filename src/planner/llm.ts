import { readFileSync } from "node:fs";
import path from "node:path";
import { parseStoryboard } from "../schema.js";
import type { Storyboard } from "../types.js";
import { packageRoot } from "../root.js";
import { normalizeScript, planWithRules } from "./rules.js";

export function llmEnv(): { base: string; key: string; model: string } | null {
  const base = process.env.BLOCK_VIDEO_LLM_BASE || process.env.OPENAI_BASE_URL || "";
  const key = process.env.BLOCK_VIDEO_LLM_KEY || process.env.OPENAI_API_KEY || "";
  const model = process.env.BLOCK_VIDEO_LLM_MODEL || process.env.OPENAI_MODEL || "";
  if (!base || !key || !model) return null;
  return { base, key, model };
}

/** Pull a JSON object out of a raw model reply, including fenced markdown. */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("规划模型没有返回可解析的 JSON");
  }
}

function acceptBoard(script: string, data: unknown): Storyboard {
  const board = parseStoryboard(data);
  const joined = normalizeScript(board.shots.map((s) => s.say).join(""));
  if (joined !== normalizeScript(script)) {
    throw new Error("规划模型改写了口播原文，已拒绝这份分镜");
  }
  return board;
}

export interface LlmPlan {
  board: Storyboard;
  promptTokens: number;
  completionTokens: number;
  fallback: boolean;
  reason?: string;
}

export async function planWithLlm(script: string): Promise<LlmPlan> {
  const env = llmEnv();
  if (!env) {
    throw new Error("未设置 BLOCK_VIDEO_LLM_BASE / BLOCK_VIDEO_LLM_KEY / BLOCK_VIDEO_LLM_MODEL（或 OPENAI_BASE_URL / OPENAI_API_KEY / OPENAI_MODEL），无法调用规划模型");
  }
  const prompt = readFileSync(path.join(packageRoot(), "prompts", "plan.md"), "utf8").replace("{{SCRIPT}}", script.trim());
  let promptTokens = 0;
  let completionTokens = 0;
  try {
    const first = await complete(env, prompt);
    promptTokens = first.promptTokens;
    completionTokens = first.completionTokens;
    try {
      return { board: acceptBoard(script, extractJsonObject(first.content)), promptTokens, completionTokens, fallback: false };
    } catch (err) {
      const repair = await complete(env, [
        "The previous storyboard JSON was invalid. Return only a corrected JSON object.",
        "Do not rewrite the narration. shots[].say joined in order must equal the original script, ignoring whitespace.",
        `Error: ${err instanceof Error ? err.message : String(err)}`,
        "Original script:",
        script.trim(),
        "Invalid output:",
        first.content.slice(0, 4000),
      ].join("\n"));
      promptTokens += repair.promptTokens;
      completionTokens += repair.completionTokens;
      return { board: acceptBoard(script, extractJsonObject(repair.content)), promptTokens, completionTokens, fallback: false };
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`[plan] llm failed, falling back to rules: ${reason}`);
    return {
      board: planWithRules(script),
      promptTokens,
      completionTokens,
      fallback: true,
      reason,
    };
  }
}

async function complete(
  env: { base: string; key: string; model: string },
  prompt: string,
): Promise<{ content: string; promptTokens: number; completionTokens: number }> {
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
  return {
    content,
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
  };
}
