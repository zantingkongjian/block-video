import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv, { type ErrorObject } from "ajv/dist/2020.js";
import type { Storyboard } from "./types.js";
import { packageRoot } from "./root.js";

const ajv = new Ajv({ allErrors: true, strict: false });
const schema = JSON.parse(
  readFileSync(path.join(packageRoot(), "schema", "storyboard.schema.json"), "utf8"),
);
const validate = ajv.compile(schema);

export function formatErrors(errors: ErrorObject[] | null | undefined): string {
  if (!errors?.length) return "invalid storyboard";
  return errors
    .map((e) => `${e.instancePath || "/"} ${e.message ?? ""}`.trim())
    .join("; ");
}

export function parseStoryboard(data: unknown): Storyboard {
  if (!validate(data)) {
    throw new Error("分镜 JSON 未通过 schema：" + formatErrors(validate.errors));
  }
  return data as Storyboard;
}

export function loadStoryboard(file: string): Storyboard {
  const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
  return parseStoryboard(raw);
}
