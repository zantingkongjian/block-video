export type Category = "stability" | "picture" | "script" | "efficiency";
export type Status = "pass" | "fail" | "warn" | "manual";

export interface Check {
  id: string;
  category: Category;
  status: Status;
  detail: string;
  value?: number;
  threshold?: string;
}

export interface EvalReport {
  ok: boolean;
  video: string;
  summary: string;
  checks: Check[];
  manual: string[];
}
