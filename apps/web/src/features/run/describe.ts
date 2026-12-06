import type { Run } from "./api";
import { verdict, type Verdict } from "./store";
import type { LineTone } from "./components/Terminal";

/** Words for runs, shared by the Run screens. Pure: `now` is a parameter for tests. */

export const LABELS: Record<Verdict, string> = {
  waiting: "Waiting",
  running: "Running",
  passed: "Passed",
  failed: "Failed",
  stopped: "Stopped",
  timeout: "Timed out",
  denied: "Denied",
  blocked: "Blocked",
};

/** "0.4 s", "12 s", "2 min 5 s" (board RunHistory). */
export function seconds(duration: number): string {
  if (duration < 10) return `${(Math.round(duration * 10) / 10).toFixed(1)} s`;
  if (duration < 60) return `${Math.round(duration)} s`;
  const minutes = Math.floor(duration / 60);
  const rest = Math.round(duration - minutes * 60);
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** "00:42", "12:03", "1:02:03": how long a run has been going. */
export function elapsed(started: string, now: number): string {
  const total = Math.max(0, Math.floor((now - Date.parse(started)) / 1000)) || 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

const startOfDay = (time: number) => {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** "Now · 00:42", "Today 14:05 · 3.2 s", "Yesterday · 1.1 s", "12 Oct · 8.9 s" (board RunHistory). */
export function when(run: Pick<Run, "state" | "started" | "duration">, now: number): string {
  if (run.state !== "done") return `Now · ${elapsed(run.started, now)}`;
  const time = Date.parse(run.started);
  const took = run.duration !== null ? ` · ${seconds(run.duration)}` : "";
  if (Number.isNaN(time)) return took.slice(3);
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  const date = new Date(time);
  if (days === 0) return `Today ${date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}${took}`;
  if (days === 1) return `Yesterday${took}`;
  return `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${took}`;
}

/** The terminal's last line: how the run ended, or what it waits for. */
export function footer(run: Run & { message?: string }): { text: string; tone: LineTone } | null {
  const took = run.duration !== null ? ` · ${seconds(run.duration)}` : "";
  switch (verdict(run)) {
    case "waiting":
      return { text: "Waiting for someone at your PC to allow this…", tone: "muted" };
    case "running":
      return null;
    case "passed":
      return { text: `Exited with code 0${took}`, tone: "ok" };
    case "failed":
      return run.reason === "exited"
        ? { text: `Exited with code ${run.code}${took}`, tone: "danger" }
        : { text: run.message || "It couldn't start", tone: "danger" };
    case "stopped":
      return { text: `Stopped${took}`, tone: "muted" };
    case "timeout":
      return { text: `Stopped at the time limit${took}`, tone: "danger" };
    case "denied":
      return { text: run.message || "Not allowed on your PC", tone: "danger" };
    case "blocked":
      return { text: run.message || "Tether never runs that command", tone: "danger" };
  }
}

/** Files Run file can run: what the agent has an interpreter or compiler for (PROTOCOL.md, "Running code"). */
const RUNNABLE = /\.(py|[cm]?js|[cm]?ts|rb|php|pl|lua|r|jl|exs|sh|ps1|go|java|dart|swift|cs|c|cpp|cc|cxx|c\+\+|rs)$/i;
export const canRun = (path: string | null): path is string => !!path && RUNNABLE.test(path);
