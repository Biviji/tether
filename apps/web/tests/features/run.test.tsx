import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PhoneMessage } from "@/core/socket/protocol";
import type { Run, RunApi } from "@/features/run/api";
import type { TerminalProps } from "@/features/run/components/Terminal";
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
    render(<RunScreen run={run} online outdated={false} project="tether" file="leetcode/two_sum.py" />);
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
    render(<RunScreen run={run} online outdated={false} project="tether" file="README.md" />);
    await userEvent.click(screen.getByRole("button", { name: "Run file" }));
    expect(sent).toEqual([]);
  });

  it("runs the tests and a typed command", async () => {
    const { run, sent } = setup();
    render(<RunScreen run={run} online outdated={false} project="tether" file={null} />);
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
    render(<RunScreen run={run} online outdated={false} project="tether" file={null} />);
    expect(screen.getByText("two_sum -> [0, 1]")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("two_sum -> [0, 1]")).not.toBeInTheDocument();
    expect(screen.queryByText(/Exited with code/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("does nothing while offline and explains an outdated agent", () => {
    const { run } = setup();
    const { rerender } = render(<RunScreen run={run} online={false} outdated={false} project="tether" file="a.py" />);
    expect(screen.getByRole("button", { name: "Run file" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Command to run on your PC" })).toBeDisabled();
    rerender(<RunScreen run={run} online outdated project="tether" file="a.py" />);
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
