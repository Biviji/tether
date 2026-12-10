import type { ApiClient } from "@/core/api/client";

/**
 * Syntax check by the PC's compilers and interpreters (PROTOCOL.md, "Syntax check"): C and C++
 * since protocol 0.6, the other languages below since 0.7. The phone sends what the editor
 * shows; nothing is built, run or written.
 */

/** One problem the checker found: 1-based line and column, as the checker prints them. */
export interface Found {
  line: number;
  column: number;
  severity: "error" | "warning" | "info";
  message: string;
}

export interface CheckResult {
  /** The program that checked it, e.g. "g++" or "python". */
  checker: string;
  diagnostics: Found[];
}

/** Checks `text` as the file at `path` (it picks the language and where #include looks). */
export type Checker = (path: string, text: string) => Promise<CheckResult>;

const C_FAMILY = /\.(c|cpp|cc|cxx|c\+\+)$/i;
const CHECKED = /\.(c|cpp|cc|cxx|c\+\+|py|pyw|js|mjs|cjs|ts|tsx|mts|cts|java|go|rs|rb|php|lua|sh|bash|ps1|psm1)$/i;

/** Files the agent can check (an agent older than 0.7: see onlyCAndCpp). */
export const canCheck = (path: string | null): path is string => !!path && CHECKED.test(path);

export function createChecker(api: ApiClient): Checker {
  return (path, text) => api.postJson<CheckResult>("/api/check", { path, text });
}

/** For a 0.6 agent, which checks only C and C++: the other files find nothing, without asking. */
export function onlyCAndCpp(check: Checker): Checker {
  return (path, text) => (C_FAMILY.test(path) ? check(path, text) : Promise.resolve({ checker: "", diagnostics: [] }));
}
