import type { PhoneMessage, RunEvent, RunKind } from "@/core/socket/protocol";
import { createStore } from "@/core/store/createStore";
import type { Run, RunApi } from "./api";

/**
 * Runs on the PC as the Run screens show them: the history, each run's output and which run
 * the Run tab shows. No DOM. Runs belong to the agent: every phone sees every run, and a run
 * keeps going when this phone goes away, so all state comes from the agent's run.* messages
 * and its /api/run history ("Running code" in PROTOCOL.md).
 */

export interface RunRequest {
  kind: RunKind;
  path?: string;
  command?: string;
  cwd?: string;
}

export interface RunEntry extends Run {
  /** Why it was denied, from run.exit. */
  message?: string;
}

/** A stretch of a run's output: `text` starts `at` characters into it. */
export interface Output {
  text: string;
  at: number;
}

export interface RunStoreState {
  /** Newest first. */
  runs: RunEntry[];
  history: "idle" | "loading" | "ready" | "error";
  output: Record<string, Output>;
  /** The run the Run tab shows: the newest one, from any phone. */
  current: string | null;
  /** The run this phone asked for, until the agent answers. */
  asking: string | null;
  /** Clear on the Run tab: the output of `id` before `at` is hidden, and how it ended if it had. */
  cleared: { id: string; at: number; done: boolean } | null;
}

/** As much output as the agent keeps per run. */
export const OUTPUT_LIMIT = 100_000;

/** What a refused start says when the agent gives no message. */
const REFUSED: Record<string, string> = {
  busy: "Another run is still going. Stop it first.",
  blocked: "Tether never runs that command.",
  not_found: "That file or program isn't on your PC.",
  unsupported: "Tether can't run that.",
  invalid: "The agent couldn't read that request.",
};

const RANK = { waiting: 0, running: 1, done: 2 } as const;

/** A new run id: unique enough across phones, and within PROTOCOL.md's 1 to 64 of [A-Za-z0-9_-]. */
export function newRunId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${random}`;
}

/**
 * The two stretches as one, when they touch or overlap; else the later one (output in
 * between is missing). Overlapping text is the same on both: it is the same run's output.
 */
export function combine(a: Output | undefined, b: Output): Output {
  if (!a) return trim(b);
  const [first, second] = a.at <= b.at ? [a, b] : [b, a];
  const firstEnd = first.at + first.text.length;
  if (second.at > firstEnd) return trim(end(a) >= end(b) ? a : b);
  const tail = second.text.slice(Math.max(0, firstEnd - second.at));
  return trim({ text: first.text + tail, at: first.at });
}

const end = (o: Output) => o.at + o.text.length;

function trim(o: Output): Output {
  const over = o.text.length - OUTPUT_LIMIT;
  return over > 0 ? { text: o.text.slice(over), at: o.at + over } : o;
}

/** Passed, Failed, Stopped, ...: what a run's row and pill say. */
export type Verdict = "waiting" | "running" | "passed" | "failed" | "stopped" | "timeout" | "denied" | "blocked";

export function verdict(run: Pick<Run, "state" | "reason" | "code">): Verdict {
  if (run.state !== "done") return run.state;
  switch (run.reason) {
    case "exited":
      return run.code === 0 ? "passed" : "failed";
    case "stopped":
    case "timeout":
    case "denied":
    case "blocked":
      return run.reason;
    default:
      return "failed";
  }
}

/** Didn't do what was asked: a non-zero exit, the time limit, or never allowed to start. */
export const isFailure = (run: Pick<Run, "state" | "reason" | "code">) =>
  ["failed", "timeout", "denied", "blocked"].includes(verdict(run));

export interface RunStoreDeps {
  api: RunApi;
  /** Sends on the socket; false while offline. */
  send: (message: PhoneMessage) => boolean;
  /** Tells the person something went wrong (a toast). */
  notify: (message: string) => void;
  newId?: () => string;
  now?: () => Date;
}

export function createRunStore({ api, send, notify, newId = newRunId, now = () => new Date() }: RunStoreDeps) {
  const store = createStore<RunStoreState>({
    runs: [], history: "idle", output: {}, current: null, asking: null, cleared: null,
  });
  /** What this phone asked for, for Run again. */
  const requests = new Map<string, RunRequest>();
  /** Output that came after a gap, until the gap is fetched. */
  const later = new Map<string, Output>();
  const fetching = new Set<string>();
  /** Restart on a run that is still going: it starts again once it has stopped. */
  let restarting: string | null = null;
  /** Runs that changed while the history was loading: their news is newer than the reply. */
  let touched: Set<string> | null = null;

  const find = (id: string) => store.get().runs.find((r) => r.id === id);

  /** Add or update a run; never back to an earlier state (a late history reply can't undo an exit). */
  function upsert(id: string, patch: Partial<RunEntry>) {
    touched?.add(id);
    store.set((s) => {
      const old = s.runs.find((r) => r.id === id);
      if (!old) {
        const run: RunEntry = {
          id, kind: requests.get(id)?.kind ?? "command", command: "", cwd: ".", state: "waiting",
          started: now().toISOString(), duration: null, reason: null, code: null, ...patch,
        };
        return { runs: [run, ...s.runs] };
      }
      if (patch.state && RANK[patch.state] < RANK[old.state]) return {};
      return { runs: s.runs.map((r) => (r === old ? { ...old, ...patch } : r)) };
    });
  }

  /** The agent answered a start this phone asked for: show that run. */
  function shown(id: string) {
    store.set((s) => ({ current: id, asking: s.asking === id ? null : s.asking }));
  }

  function addOutput(id: string, chunk: Output) {
    const have = store.get().output[id];
    if (chunk.at > (have ? end(have) : 0)) {
      // Chunks were skipped (a slow link): keep this one aside and fetch what's missing.
      later.set(id, combine(later.get(id), chunk));
      void loadOutput(id);
      return;
    }
    store.set((s) => ({ output: { ...s.output, [id]: combine(have, chunk) } }));
  }

  function handleEvent(event: RunEvent) {
    switch (event.type) {
      case "run.approval":
        upsert(event.id, { command: event.command, cwd: event.cwd, state: "waiting" });
        shown(event.id);
        break;
      case "run.start":
        upsert(event.id, { command: event.command, cwd: event.cwd, started: event.started, state: "running" });
        shown(event.id);
        break;
      case "run.output":
        if (!find(event.id)) void loadHistory();         // joined half way: the history knows it
        addOutput(event.id, { text: event.data, at: event.at });
        break;
      case "run.exit": {
        const { id, reason, code, duration, message } = event;
        if (find(id)) {
          upsert(id, { state: "done", reason, code, duration, ...(message ? { message } : {}) });
          if (restarting === id) {
            restarting = null;
            rerun(id);
          }
        } else if (store.get().asking === id) {
          // Refused before it started: only this phone hears about it, and it isn't in the history.
          store.set({ asking: null });
          notify(message || REFUSED[event.error ?? reason] || "The PC didn't run it.");
        } else {
          void loadHistory();
        }
        break;
      }
    }
  }

  function start(request: RunRequest): boolean {
    const active = store.get().runs.find((r) => r.state !== "done");
    if (store.get().asking || active) {
      notify(REFUSED.busy);
      return false;
    }
    const id = newId();
    if (!send({ type: "run.start", id, ...request })) {
      notify("Not connected to your PC");
      return false;
    }
    requests.set(id, request);
    store.set({ asking: id });
    return true;
  }

  /** The same run again: what was asked for when this phone started it, else its command line. */
  function rerun(id: string): boolean {
    const asked = requests.get(id);
    if (asked) return start(asked);
    const run = find(id);
    if (!run) return false;
    return start({ kind: "command", command: run.command, ...(run.cwd !== "." ? { cwd: run.cwd } : {}) });
  }

  async function loadHistory(): Promise<void> {
    if (touched) return;                                 // one at a time; the running one has the news
    touched = new Set();
    store.set((s) => ({ history: s.history === "ready" ? "ready" : "loading" }));
    try {
      const { runs } = await api.history();
      const changed = touched;
      store.set((s) => {
        const local = new Map(s.runs.map((r) => [r.id, r]));
        const merged: RunEntry[] = runs.map((run) => {
          const mine = local.get(run.id);
          if (!mine || !changed.has(run.id)) return { ...mine, ...run };
          return RANK[mine.state] >= RANK[run.state] ? mine : { ...mine, ...run };
        });
        const known = new Set(runs.map((r) => r.id));
        const newer = s.runs.filter((r) => changed.has(r.id) && !known.has(r.id));
        const all = [...newer, ...merged];
        const ids = new Set(all.map((r) => r.id));
        const output = Object.fromEntries(Object.entries(s.output).filter(([id]) => ids.has(id)));
        const current = s.current && ids.has(s.current) ? s.current : (all[0]?.id ?? null);
        return { runs: all, history: "ready", output, current };
      });
    } catch {
      store.set((s) => ({ history: s.history === "ready" ? "ready" : "error" }));
    } finally {
      touched = null;
    }
  }

  /**
   * The output so far from the agent, joined with what came on the socket meanwhile. Resolves
   * false when it couldn't: the agent forgot the run (it restarted, or keeps only the last 50)
   * or the PC is out of reach, and the terminal shows what it has.
   */
  async function loadOutput(id: string): Promise<boolean> {
    if (fetching.has(id)) return true;
    fetching.add(id);
    try {
      const reply = await api.get(id);
      const { output: text, at, ...run } = reply;
      upsert(id, run);
      store.set((s) => {
        let output = combine(s.output[id], { text, at });
        const after = later.get(id);
        if (after) output = combine(output, after);
        return { output: { ...s.output, [id]: output } };
      });
      later.delete(id);
      return true;
    } catch {
      return false;
    } finally {
      fetching.delete(id);
    }
  }

  return {
    store,
    handleEvent,
    start,
    loadHistory,
    loadOutput,

    runFile: (path: string) => start({ kind: "file", path }),
    /** The project's tests, or only those in `path`. */
    runTests: (path?: string) => start(path ? { kind: "tests", path } : { kind: "tests" }),
    runCommand: (command: string) => start({ kind: "command", command }),

    rerun,

    /** Run it again; one still going is stopped first. */
    restart(id: string): boolean {
      const run = find(id);
      if (!run) return false;
      if (run.state === "done") return rerun(id);
      if (!send({ type: "run.stop", id })) {
        notify("Not connected to your PC");
        return false;
      }
      restarting = id;
      return true;
    },

    stop(id: string): boolean {
      return send({ type: "run.stop", id });
    },

    /** Clear on the Run tab: an empty terminal, until more output comes. */
    clear() {
      const { current, output } = store.get();
      if (!current) return;
      const shown = output[current];
      const done = find(current)?.state === "done";
      store.set({ cleared: { id: current, at: shown ? end(shown) : 0, done } });
    },

    /** The socket is back: catch up on what happened meanwhile. */
    async resync(): Promise<void> {
      await loadHistory();
      const open = store.get().runs.filter((r) => r.state !== "done" || r.id === store.get().current);
      await Promise.all(open.map((r) => loadOutput(r.id)));
    },

    /** The socket dropped: a start nobody answered won't be answered. */
    disconnected() {
      restarting = null;
      store.set({ asking: null });
    },

    /** The agent answered a run.* message with an error (an invalid message). */
    failed(message: string) {
      if (!store.get().asking) return;
      store.set({ asking: null });
      notify(message);
    },
  };
}

export type RunStore = ReturnType<typeof createRunStore>;

/** For screens: the text the terminal shows for a run, after a Clear. */
export function visibleOutput(state: RunStoreState, id: string | null): Output {
  const output = (id && state.output[id]) || { text: "", at: 0 };
  const cleared = state.cleared;
  if (!id || !cleared || cleared.id !== id) return output;
  const skip = Math.max(0, cleared.at - output.at);
  return { text: output.text.slice(skip), at: output.at + Math.min(skip, output.text.length) };
}
