import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PhoneMessage } from "@/core/socket/protocol";
import type { Run, RunApi } from "@/features/run/api";
import type { TerminalProps } from "@/features/run/components/Terminal";
import { RunHistoryScreen } from "@/features/run/screens/RunHistoryScreen";
import { RunLiveScreen } from "@/features/run/screens/RunLiveScreen";
import { RunScreen } from "@/features/run/screens/RunScreen";
import { createRunStore } from "@/features/run/store";

// xterm.js needs a real browser: the tests read what the terminal was given instead.
vi.mock("@/features/run/components/Terminal", () => ({
  Terminal: ({ command, output, footer, label }: TerminalProps) => (
    <div role="log" aria-label={label}>
      {command && <div>$ {command}</div>}
      <pre>{output.text}</pre>
      {footer && <div data-tone={footer.tone}>{footer.text}</div>}
    </div>
  ),
}));

const RUN: Run = {
  id: "r1", kind: "file", command: "python leetcode/two_sum.py", cwd: ".", state: "done",
  started: "2026-11-29T10:00:00Z", duration: 0.42, reason: "exited", code: 0,
};

const RUN_SCREEN = { files: [] as string[], onHistory: () => {}, onOpenAt: () => {} };

function setup(runs: Run[] = []) {
  const sent: PhoneMessage[] = [];
  const api: RunApi = {
    history: vi.fn(async () => ({ runs })),
    get: vi.fn(async (id: string) => ({ ...runs.find((r) => r.id === id)!, output: "two_sum -> [0, 1]\n", at: 0 })),
  };
  const notify = vi.fn();
  let n = 0;
  const run = createRunStore({
    api, notify, newId: () => `id${++n}`,
    send: (message) => {
      sent.push(message);
      return true;
    },
  });
  return { run, api, sent, notify };
}

describe("Run screen", () => {
  it("runs the open file, shows its output live and how it ended", async () => {
    const { run, sent } = setup();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="tether" file="leetcode/two_sum.py" />);
    expect(screen.getByText("PC terminal · tether")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Run file" }));
    expect(sent).toEqual([{ type: "run.start", id: "id1", kind: "file", path: "leetcode/two_sum.py" }]);
    expect(screen.getByText("Starting…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run file" })).toBeDisabled();

    act(() => {
      run.handleEvent({ type: "run.start", id: "id1", command: "python leetcode/two_sum.py", cwd: ".", started: RUN.started });
      run.handleEvent({ type: "run.output", id: "id1", data: "two_sum -> [0, 1]\n", at: 0 });
    });
    expect(screen.getByText("$ python leetcode/two_sum.py")).toBeInTheDocument();
    expect(screen.getByText("two_sum -> [0, 1]")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(sent.at(-1)).toEqual({ type: "run.stop", id: "id1" });

    act(() => run.handleEvent({ type: "run.exit", id: "id1", reason: "exited", code: 0, duration: 0.42 }));
    expect(screen.getByText("Exited with code 0 · 0.4 s")).toHaveAttribute("data-tone", "ok");
    expect(screen.getByRole("button", { name: "Stop" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Run file" })).toBeEnabled();
  });

  it("asks for a runnable file instead of sending one it can't run", async () => {
    const { run, sent } = setup();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="tether" file="README.md" />);
    await userEvent.click(screen.getByRole("button", { name: "Run file" }));
    expect(sent).toEqual([]);
  });

  it("runs the tests and a typed command", async () => {
    const { run, sent } = setup();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="tether" file={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Tests" }));
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id1", kind: "tests" });
    act(() => run.handleEvent({ type: "run.exit", id: "id1", reason: "failed", code: null, duration: 0, error: "busy" }));

    await userEvent.type(screen.getByRole("textbox", { name: "Command to run on your PC" }), "node --version{Enter}");
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id2", kind: "command", command: "node --version" });
    expect(screen.getByRole("textbox", { name: "Command to run on your PC" })).toHaveValue("");
  });

  it("Clear empties the terminal", async () => {
    const { run } = setup([RUN]);
    await run.resync();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="tether" file={null} />);
    expect(screen.getByText("two_sum -> [0, 1]")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("two_sum -> [0, 1]")).not.toBeInTheDocument();
    expect(screen.queryByText(/Exited with code/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("does nothing while offline and explains an outdated agent", () => {
    const { run } = setup();
    const { rerender } = render(<RunScreen {...RUN_SCREEN} run={run} online={false} outdated={false} project="tether" file="a.py" />);
    expect(screen.getByRole("button", { name: "Run file" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Command to run on your PC" })).toBeDisabled();
    rerender(<RunScreen {...RUN_SCREEN} run={run} online outdated project="tether" file="a.py" />);
    expect(screen.getByText("Update the agent")).toBeInTheDocument();
  });
});

describe("RunLive screen", () => {
  it("shows one run with its state, and Restart runs it again and follows the new run", async () => {
    const { run, sent } = setup([RUN]);
    await run.loadHistory();
    const onSwitch = vi.fn();
    render(<RunLiveScreen run={run} id="r1" online onClose={() => {}} onSwitch={onSwitch} />);
    expect(screen.getByRole("heading", { name: "python leetcode/two_sum.py" })).toBeInTheDocument();
    expect(screen.getByText("Passed")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("two_sum -> [0, 1]")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Stop" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id1", kind: "command", command: "python leetcode/two_sum.py" });
    act(() => run.handleEvent({ type: "run.start", id: "id1", command: RUN.command, cwd: ".", started: RUN.started }));
    expect(onSwitch).toHaveBeenCalledWith("id1");
  });

  it("Restart on a run still going stops it first", async () => {
    const { run, sent } = setup([{ ...RUN, state: "running", duration: null, reason: null, code: null }]);
    await run.loadHistory();
    render(<RunLiveScreen run={run} id="r1" online onClose={() => {}} onSwitch={() => {}} />);
    expect(screen.getByText("Running")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(sent).toEqual([{ type: "run.stop", id: "r1" }]);
    act(() => run.handleEvent({ type: "run.exit", id: "r1", reason: "stopped", code: null, duration: 3 }));
    expect(sent.at(-1)).toMatchObject({ type: "run.start", kind: "command", command: RUN.command });
  });

  it("Back closes it", async () => {
    const { run } = setup([RUN]);
    const onClose = vi.fn();
    render(<RunLiveScreen run={run} id="r1" online onClose={onClose} onSwitch={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Back to Run" }));
    expect(onClose).toHaveBeenCalled();
  });
});

const TRACEBACK = [
  "Traceback (most recent call last):",
  '  File "C:\\proj\\leetcode\\broken.py", line 2, in handle',
  "KeyError: 'text'",
  "",
].join("\n");

describe("RunError", () => {
  async function failed() {
    const failedRun: Run = { ...RUN, command: "python leetcode/broken.py", code: 1 };
    const s = setup([failedRun]);
    vi.mocked(s.api.get).mockResolvedValue({ ...failedRun, output: TRACEBACK, at: 0 });
    await s.run.resync();
    return s;
  }

  it("says what failed where, and opens that line", async () => {
    const { run } = await failed();
    const onOpenAt = vi.fn();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="p" file={null}
      files={["leetcode/broken.py"]} onOpenAt={onOpenAt} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Run failed");
    expect(screen.getByRole("alert")).toHaveTextContent("KeyError in broken.py, line 2. The program exited with code 1.");
    await userEvent.click(screen.getByRole("button", { name: "Open broken.py at line 2" }));
    expect(onOpenAt).toHaveBeenCalledWith("leetcode/broken.py", 2);
    expect(screen.queryByRole("button", { name: "Run file" })).not.toBeInTheDocument();
  });

  it("copies the traceback, runs it again, and Dismiss is back to the terminal", async () => {
    const { run, sent } = await failed();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="p" file={null} />);
    expect(screen.queryByRole("button", { name: /^Open/ })).not.toBeInTheDocument();      // not a project file
    await userEvent.click(screen.getByRole("button", { name: "Copy error" }));
    expect(writeText).toHaveBeenCalledWith(TRACEBACK.trimEnd());
    await userEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(sent.at(-1)).toEqual({ type: "run.start", id: "id1", kind: "command", command: "python leetcode/broken.py" });
    act(() => run.handleEvent({ type: "run.exit", id: "id1", reason: "failed", code: null, duration: 0, error: "busy" }));
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run file" })).toBeInTheDocument();
  });

  it("explains a run that wasn't allowed", async () => {
    const { run } = setup();
    render(<RunScreen {...RUN_SCREEN} run={run} online outdated={false} project="p" file={null} />);
    act(() => {
      run.handleEvent({ type: "run.approval", id: "x", command: "git status", cwd: "." });
      run.handleEvent({ type: "run.exit", id: "x", reason: "denied", code: null, duration: 4, message: "Denied on the PC" });
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Not allowed");
    expect(screen.getByRole("alert")).toHaveTextContent("Denied on the PC");
  });
});

describe("RunHistory screen", () => {
  it("lists the runs newest first with how they went, and opens one", async () => {
    const runs: Run[] = [
      { ...RUN, id: "a", command: "python agent.py", state: "running", duration: null, reason: null, code: null, started: new Date(Date.now() - 42_000).toISOString() },
      { ...RUN, id: "b", command: "pytest -q", duration: 3.2 },
      { ...RUN, id: "c", command: "npm run build", code: 1, duration: 8.9 },
      { ...RUN, id: "d", command: "python slow.py", reason: "stopped", code: null },
    ];
    const { run } = setup(runs);
    const onOpen = vi.fn();
    render(<RunHistoryScreen run={run} onOpen={onOpen} onClose={() => {}} />);
    const rows = await screen.findAllByRole("button", { name: /python|pytest|npm/ });
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^python agent\.pyNow · 00:4\dRunning$/),
      expect.stringMatching(/^pytest -q.* · 3\.2 sPassed$/),
      expect.stringMatching(/^npm run build.* · 8\.9 sFailed$/),
      expect.stringMatching(/^python slow\.py.*Stopped$/),
    ]);
    await userEvent.click(rows[2]);
    expect(onOpen).toHaveBeenCalledWith("c");
  });

  it("says when there are none", async () => {
    const { run } = setup([]);
    render(<RunHistoryScreen run={run} onOpen={() => {}} onClose={() => {}} />);
    expect(await screen.findByText(/No runs yet/)).toBeInTheDocument();
  });
});
