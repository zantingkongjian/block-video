import { readFileSync } from "node:fs";
import path from "node:path";
import { getEncoding } from "js-tiktoken";
import { packageRoot } from "../root.js";
import { planWithRules } from "../planner/rules.js";

export interface TokenCount {
  prompt: number;
  completion: number;
  total: number;
  encoder: "none" | "cl100k_base" | "api";
  note: string;
}

let encoder: ReturnType<typeof getEncoding> | undefined;

function enc() {
  if (!encoder) encoder = getEncoding("cl100k_base");
  return encoder;
}

export function countTokens(text: string): number {
  return enc().encode(text).length;
}

export function rulesTokens(): TokenCount {
  return {
    prompt: 0,
    completion: 0,
    total: 0,
    encoder: "none",
    note: "规则分镜在本地跑，不调用模型。",
  };
}

/** cl100k size of the exact planner prompt and of one valid storyboard JSON for that prompt. */
export function measureLlmTokens(script: string): TokenCount {
  const prompt = readFileSync(path.join(packageRoot(), "prompts", "plan.md"), "utf8").replace("{{SCRIPT}}", script.trim());
  const board = planWithRules(script);
  const completion = JSON.stringify(board);
  const promptTokens = countTokens(prompt);
  const completionTokens = countTokens(completion);
  return {
    prompt: promptTokens,
    completion: completionTokens,
    total: promptTokens + completionTokens,
    encoder: "cl100k_base",
    note: "prompt 是 prompts/plan.md 填入文案后的全文。completion 是规则分镜写出的 JSON.stringify 结果，一份能通过 schema 的完成内容，不是在线接口的账单。空白会再多几个 token。设置了 BLOCK_VIDEO_LLM_* 时，成片报告改用接口返回的 usage。",
  };
}
