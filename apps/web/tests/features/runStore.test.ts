import { describe, expect, it, vi } from "vitest";
import { hasMinor, type PhoneMessage } from "@/core/socket/protocol";
import { ApiError } from "@/core/api/client";
import type { Run, RunApi, RunWithOutput } from "@/features/run/api";
import { canRun, elapsed, footer, seconds, when } from "@/features/run/describe";
import {
  OUTPUT_LIMIT, combine, createRunStore, isFailure, newRunId, verdict, visibleOutput,
} from "@/features/run/store";

const RUN: Run = {
  id: "r1", kind: "file", command: "python a.py", cwd: ".", state: "done",
  started: "2026-11-29T10:00:00.000Z", duration: 1.5, reason: "exited", code: 0,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup({ runs = [] as Run[], online = true } = {}) {
  const sent: PhoneMessage[] = [];
  const api = {
    history: vi.fn<RunApi["history"]>(async () => ({ runs })),
    get: vi.fn<RunApi["get"]>(async (id) => {
      const run = runs.find((r) => r.id === id);
      if (!run) throw new ApiError(404, "No such run", "not_found");
      return { ...run, output: "", at: 0 };
    }),
  };
  const notify = vi.fn();
  let n = 0;
  const run = createRunStore({
    api, notify, newId: () => `id${++n}`, now: () => new Date("2026-11-29T12:00:00Z"),
    send: (message) => {
      if (!online) return false;
      sent.push(message);
      return true;
    },
  });
  const state = () => run.store.get();
  return { run, api, sent, notify, state };
}

describe("combine", () => {
  it("joins stretches that touch or overlap, whichever comes first", () => {
    expect(combine({ text: "abc", at: 0 }, { text: "def", at: 3 })).toEqual({ text: "abcdef", at: 0 });
    expect(combine({ text: "abcd", at: 0 }, { text: "cdef", at: 2 })).toEqual({ text: "abcdef", at: 0 });
    expect(combine({ text: "cdef", at: 2 }, { text: "abc", at: 0 })).toEqual({ text: "abcdef", at: 0 });
    expect(combine({ text: "abcdef", at: 0 }, { text: "cd", at: 2 })).toEqual({ text: "abcdef", at: 0 });
    expect(combine(undefined, { text: "x", at: 5 })).toEqual({ text: "x", at: 5 });
  });

  it("keeps the later one across a gap", () => {
    expect(combine({ text: "ab", at: 0 }, { text: "xy", at: 10 })).toEqual({ text: "xy", at: 10 });
    expect(combine({ text: "xy", at: 10 }, { text: "ab", at: 0 })).toEqual({ text: "xy", at: 10 });
  });

  it("keeps only the last OUTPUT_LIMIT characters", () => {
    const out = combine({ text: "a".repeat(OUTPUT_LIMIT), at: 0 }, { text: "bbb", at: OUTPUT_LIMIT });
    expect(out.text.length).toBe(OUTPUT_LIMIT);
    expect(out.at).toBe(3);
    expect(out.text.endsWith("abbb")).toBe(true);
  });
});

describe("verdict", () => {
  it("names how a run went", () => {
    expect(verdict({ state: "running", reason: null, code: null })).toBe("running");
    expect(verdict({ state: "waiting", reason: null, code: null })).toBe("waiting");
    expect(verdict({ state: "done", reason: "exited", code: 0 })).toBe("passed");
    expect(verdict({ state: "done", reason: "exited", code: 2 })).toBe("failed");
    expect(verdict({ state: "done", reason: "failed", code: null })).toBe("failed");
    for (const reason of ["stopped", "timeout", "denied", "blocked"] as const) {
      expect(verdict({ state: "done", reason, code: null })).toBe(reason);
    }
  });

  it("counts everything but passing and stopping as a failure", () => {
    expect(isFailure({ state: "done", reason: "exited", code: 0 })).toBe(false);
    expect(isFailure({ state: "done", reason: "stopped", code: null })).toBe(false);
    expect(isFailure({ state: "running", reason: null, code: null })).toBe(false);
    expect(isFailure({ state: "done", reason: "exited", code: 1 })).toBe(true);
    expect(isFailure({ state: "done", reason: "denied", code: null })).toBe(true);
  });
});

describe("run store", () => {
  it("sends a start with a new id and follows the run to its end", () => {
    const { run, sent, state } = setup();
    expect(run.runFile("a.py")).toBe(true);
    expect(sent).toEqual([{ type: "run.start", id: "id1", kind: "file", path: "a.py" }]);
    expect(state().asking).toBe("id1");

    run.handleEvent({ type: "run.approval", id: "id1", command: "python a.py", cwd: "." });
    expect(state()).toMatchObject({ asking: null, current: "id1" });
    expect(state().runs[0]).toMatchObject({ id: "id1", kind: "file", state: "waiting", started: "2026-11-29T12:00:00.000Z" });

    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    run.handleEvent({ type: "run.output", id: "id1", data: "one\n", at: 0 });
    run.handleEvent({ type: "run.output", id: "id1", data: "two\n", at: 4 });
    run.handleEvent({ type: "run.output", id: "id1", data: "two\n", at: 4 });         // again: no double
    expect(state().output.id1).toEqual({ text: "one\ntwo\n", at: 0 });
    expect(state().runs[0]).toMatchObject({ state: "running", started: RUN.started });

    run.handleEvent({ type: "run.exit", id: "id1", reason: "exited", code: 3, duration: 0.5 });
    expect(state().runs[0]).toMatchObject({ state: "done", reason: "exited", code: 3, duration: 0.5 });
  });

  it("builds the three kinds of start", () => {
    const { run, sent } = setup();
    run.runTests();
    run.disconnected();
    run.runTests("tests/test_a.py");
    run.disconnected();
    run.runCommand("node -v");
    expect(sent).toEqual([
      { type: "run.start", id: "id1", kind: "tests" },
      { type: "run.start", id: "id2", kind: "tests", path: "tests/test_a.py" },
      { type: "run.start", id: "id3", kind: "command", command: "node -v" },
    ]);
  });

  it("one run at a time, and nothing while offline", async () => {
    const { run, sent, notify } = setup();
    run.runFile("a.py");
    expect(run.runFile("b.py")).toBe(false);                     // still asking
    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    expect(run.runFile("b.py")).toBe(false);                     // running
    expect(sent).toHaveLength(1);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("Another run"));

    const offline = setup({ online: false });
    expect(offline.run.runFile("a.py")).toBe(false);
    expect(offline.state().asking).toBeNull();
    expect(offline.notify).toHaveBeenCalledWith("Not connected to your PC");
  });

  it("a refused start is only a message: it never ran, so it isn't a run", () => {
    const { run, notify, state } = setup();
    run.runCommand("rm -rf /");
    run.handleEvent({ type: "run.exit", id: "id1", reason: "blocked", code: null, duration: 0, message: "Never: rm -rf" });
    expect(notify).toHaveBeenCalledWith("Never: rm -rf");
    expect(state()).toMatchObject({ asking: null, runs: [] });

    run.runFile("a.py");
    run.handleEvent({ type: "run.exit", id: "id2", reason: "failed", code: null, duration: 0, error: "busy" });
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("Another run"));
  });

  it("keeps a denial's reason on the run", () => {
    const { run, state } = setup();
    run.runCommand("git status");
    run.handleEvent({ type: "run.approval", id: "id1", command: "git status", cwd: "." });
    run.handleEvent({ type: "run.exit", id: "id1", reason: "denied", code: null, duration: 4, message: "Denied on the PC" });
    expect(state().runs[0]).toMatchObject({ state: "done", reason: "denied", message: "Denied on the PC" });
  });

  it("fetches output a slow link skipped, and keeps what came meanwhile", async () => {
    const live: Run = { ...RUN, state: "running", duration: null, reason: null, code: null };
    const { run, api, state } = setup({ runs: [live] });
    const reply = deferred<RunWithOutput>();
    api.get.mockReturnValueOnce(reply.promise);
    run.handleEvent({ type: "run.start", id: "r1", command: "python a.py", cwd: ".", started: RUN.started });
    run.handleEvent({ type: "run.output", id: "r1", data: "aaa", at: 0 });
    run.handleEvent({ type: "run.output", id: "r1", data: "ddd", at: 9 });          // 3..9 skipped
    expect(api.get).toHaveBeenCalledWith("r1");
    expect(state().output.r1).toEqual({ text: "aaa", at: 0 });
    run.handleEvent({ type: "run.output", id: "r1", data: "eee", at: 12 });         // still waiting
    reply.resolve({ ...live, output: "aaabbbccc", at: 0 });
    await vi.waitFor(() => expect(state().output.r1).toEqual({ text: "aaabbbcccdddeee", at: 0 }));
  });

  it("joins a run another phone started half way", async () => {
    const live: Run = { ...RUN, id: "x", state: "running", duration: null, reason: null, code: null };
    const { run, api, state } = setup({ runs: [live] });
    api.get.mockResolvedValueOnce({ ...live, output: "0123456789", at: 0 });
    run.handleEvent({ type: "run.output", id: "x", data: "89ab", at: 8 });
    await vi.waitFor(() => expect(state().output.x).toEqual({ text: "0123456789ab", at: 0 }));
    expect(state()).toMatchObject({ current: "x", runs: [{ id: "x", state: "running" }] });
  });

  it("loads the history: the newest is shown, and forgotten runs' output goes", async () => {
    const older = { ...RUN, id: "old" };
    const { run, api, state } = setup({ runs: [RUN, older] });
    await run.loadHistory();
    expect(state()).toMatchObject({ history: "ready", current: "r1" });
    expect(state().runs.map((r) => r.id)).toEqual(["r1", "old"]);

    await run.loadOutput("old");
    expect(state().output.old).toBeDefined();
    api.history.mockResolvedValueOnce({ runs: [RUN] });                 // the agent dropped "old"
    await run.loadHistory();
    expect(state().output.old).toBeUndefined();
  });

  it("a history reply that left before news arrived doesn't undo it", async () => {
    const live: Run = { ...RUN, state: "running", duration: null, reason: null, code: null };
    const { run, api, state } = setup();
    const reply = deferred<{ runs: Run[] }>();
    api.history.mockReturnValueOnce(reply.promise);
    const loading = run.loadHistory();
    run.handleEvent({ type: "run.start", id: "r1", command: "python a.py", cwd: ".", started: RUN.started });
    run.handleEvent({ type: "run.exit", id: "r1", reason: "exited", code: 0, duration: 1 });
    run.runFile("b.py");
    run.handleEvent({ type: "run.start", id: "id1", command: "python b.py", cwd: ".", started: RUN.started });
    reply.resolve({ runs: [live] });
    await loading;
    expect(state().runs.map((r) => [r.id, r.state])).toEqual([["id1", "running"], ["r1", "done"]]);
  });

  it("history failing to load says so, once nothing is shown", async () => {
    const { run, api, state } = setup();
    api.history.mockRejectedValueOnce(new ApiError(0, "Can't reach your PC"));
    await run.loadHistory();
    expect(state().history).toBe("error");
  });

  it("loadOutput answers false for a run the agent forgot", async () => {
    const { run } = setup();
    expect(await run.loadOutput("nope")).toBe(false);
  });

  it("Run again repeats what this phone asked for, or the command line of another phone's run", async () => {
    const { run, sent } = setup({ runs: [{ ...RUN, id: "theirs", command: "python -m pytest -q", cwd: "tests" }] });
    run.runFile("a.py");
    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    run.handleEvent({ type: "run.exit", id: "id1", reason: "exited", code: 1, duration: 1 });
    run.rerun("id1");
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id2", kind: "file", path: "a.py" });
    run.disconnected();

    await run.loadHistory();
    run.rerun("theirs");
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id3", kind: "command", command: "python -m pytest -q", cwd: "tests" });
    expect(run.rerun("unknown")).toBe(false);
  });

  it("Restart stops a run that is going and starts it again when it has stopped", () => {
    const { run, sent } = setup();
    run.runFile("a.py");
    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    expect(run.restart("id1")).toBe(true);
    expect(sent.at(-1)).toEqual({ type: "run.stop", id: "id1" });
    run.handleEvent({ type: "run.exit", id: "id1", reason: "stopped", code: null, duration: 2 });
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id2", kind: "file", path: "a.py" });
  });

  it("a dropped connection forgets the start nobody answered and a pending restart", () => {
    const { run, sent, state } = setup();
    run.runFile("a.py");
    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    run.restart("id1");
    run.disconnected();
    run.handleEvent({ type: "run.exit", id: "id1", reason: "stopped", code: null, duration: 2 });
    expect(sent.filter((m) => m.type === "run.start")).toHaveLength(1);
    run.runFile("b.py");
    run.disconnected();
    expect(state().asking).toBeNull();
  });

  it("an error answer to run.start ends the wait with its message", () => {
    const { run, notify, state } = setup();
    run.failed("ignored while not asking");
    expect(notify).not.toHaveBeenCalled();
    run.runFile("a.py");
    run.failed("Bad run.start message");
    expect(state().asking).toBeNull();
    expect(notify).toHaveBeenCalledWith("Bad run.start message");
  });

  it("Clear hides the output so far; what comes after shows", () => {
    const { run, state } = setup();
    run.runFile("a.py");
    run.handleEvent({ type: "run.start", id: "id1", command: "python a.py", cwd: ".", started: RUN.started });
    run.handleEvent({ type: "run.output", id: "id1", data: "old\n", at: 0 });
    run.clear();
    expect(state().cleared).toEqual({ id: "id1", at: 4, done: false });
    expect(visibleOutput(state(), "id1")).toEqual({ text: "", at: 4 });
    run.handleEvent({ type: "run.output", id: "id1", data: "new\n", at: 4 });
    expect(visibleOutput(state(), "id1")).toEqual({ text: "new\n", at: 4 });
    expect(visibleOutput(state(), null)).toEqual({ text: "", at: 0 });
  });

  it("resync reloads the history and the output of the shown run and those still going", async () => {
    const live: Run = { ...RUN, id: "live", state: "running", duration: null, reason: null, code: null };
    const { run, api } = setup({ runs: [live, RUN] });
    await run.resync();
    expect(api.history).toHaveBeenCalled();
    expect(api.get.mock.calls.map(([id]) => id)).toEqual(["live"]);       // the newest is shown, and going
  });

  it("makes ids the agent accepts", () => {
    const id = newRunId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(newRunId()).not.toBe(id);
  });
});

describe("describing runs", () => {
  const now = Date.parse("2026-11-29T14:00:00");

  it("durations and elapsed time", () => {
    expect(seconds(0.42)).toBe("0.4 s");
    expect(seconds(3.25)).toBe("3.3 s");
    expect(seconds(12.4)).toBe("12 s");
    expect(seconds(125)).toBe("2 min 5 s");
    expect(seconds(120)).toBe("2 min");
    expect(elapsed(new Date(now - 42_000).toISOString(), now)).toBe("00:42");
    expect(elapsed(new Date(now - 3_723_000).toISOString(), now)).toBe("1:02:03");
  });

  it("when, as on RunHistory", () => {
    const at = (iso: string, rest: Partial<Run> = {}) => when({ ...RUN, started: new Date(iso).toISOString(), ...rest }, now);
    expect(at("2026-11-29T13:59:18", { state: "running", duration: null })).toBe("Now · 00:42");
    expect(at("2026-11-29T11:20:00", { duration: 8.9 })).toBe("Today 11:20 · 8.9 s");
    expect(at("2026-11-28T09:00:00", { duration: 1.1 })).toBe("Yesterday · 1.1 s");
    expect(at("2026-10-12T09:00:00", { duration: 12 })).toBe("12 Oct · 12 s");
  });

  it("the terminal's last line", () => {
    expect(footer({ ...RUN })).toEqual({ text: "Exited with code 0 · 1.5 s", tone: "ok" });
    expect(footer({ ...RUN, code: 1 })).toEqual({ text: "Exited with code 1 · 1.5 s", tone: "danger" });
    expect(footer({ ...RUN, state: "running", duration: null, reason: null })).toBeNull();
    expect(footer({ ...RUN, state: "waiting", reason: null })?.text).toMatch(/Waiting for someone at your PC/);
    expect(footer({ ...RUN, reason: "stopped", code: null })).toEqual({ text: "Stopped · 1.5 s", tone: "muted" });
    expect(footer({ ...RUN, reason: "denied", code: null, message: "Denied on the PC" })?.text).toBe("Denied on the PC");
  });

  it("which files Run file can run", () => {
    expect(canRun("a.py")).toBe(true);
    expect(canRun("web/x.MJS")).toBe(true);
    for (const path of ["main.cpp", "lib.c", "Main.java", "main.go", "src/main.rs", "app.ts", "x.c++", "Program.cs"]) {
      expect(canRun(path), path).toBe(true);
    }
    expect(canRun("README.md")).toBe(false);
    expect(canRun("notes.rst")).toBe(false);
    expect(canRun("main.cpp.orig")).toBe(false);
    expect(canRun(null)).toBe(false);
  });

  it("which agents can run code", () => {
    expect(hasMinor("0.5", 5)).toBe(true);
    expect(hasMinor("0.12", 5)).toBe(true);
    expect(hasMinor("0.4", 5)).toBe(false);
    expect(hasMinor("1.5", 5)).toBe(false);
  });
});
