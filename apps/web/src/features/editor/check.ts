import type { ApiClient } from "@/core/api/client";

/**
 * Syntax check of C and C++ by the PC's compiler (PROTOCOL.md, "Syntax check", protocol 0.6).
 * The phone sends what the editor shows; nothing is built, run or written.
 */

/** One problem the compiler found: 1-based line and column, as the compiler prints them. */
export interface Found {
  line: number;
  column: number;
  severity: "error" | "warning" | "info";
  message: string;
}

export interface CheckResult {
  /** The compiler that checked it, e.g. "g++". */
  checker: string;
  diagnostics: Found[];
}

/** Checks `text` as the file at `path` (it picks the language and where #include looks). */
export type Checker = (path: string, text: string) => Promise<CheckResult>;

/** Files the agent can check. */
export const canCheck = (path: string | null): path is string => !!path && /\.(c|cpp|cc|cxx|c\+\+)$/i.test(path);

export function createChecker(api: ApiClient): Checker {
  return (path, text) => api.postJson<CheckResult>("/api/check", { path, text });
}
