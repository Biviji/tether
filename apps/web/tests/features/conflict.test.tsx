import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { differing, findConflicts, resolveConflicts } from "@/features/editor/conflicts";
import { ConflictScreen } from "@/features/editor/screens/ConflictScreen";
import { createSyncStore } from "@/features/editor/store";

const TEXT = [
  "async def ws(ws):",
  "    msg = await ws.receive_json()",
  "<<<<<<< phone",
  '    data = msg["text"].strip()',
  "    path.write_text(data)",
  '    log.info("saved")',
  "=======",
  '    data = msg["text"]',
  "    path.write_text(data)",
  '    await ws.send_json({"ok": 1})',
  ">>>>>>> PC",
  "    return",
  "",
].join("\n");

describe("conflict markers", () => {
  it("finds each conflict with the lines around it", () => {
    expect(findConflicts(TEXT)).toEqual([{
      before: ["async def ws(ws):", "    msg = await ws.receive_json()"],
      phone: ['    data = msg["text"].strip()', "    path.write_text(data)", '    log.info("saved")'],
      pc: ['    data = msg["text"]', "    path.write_text(data)", '    await ws.send_json({"ok": 1})'],
      after: ["    return", ""],
    }]);
    expect(findConflicts("no markers\n")).toEqual([]);
  });

  it("keeps one side everywhere", () => {
    const twice = `${TEXT}<<<<<<< phone\nA\n=======\nB\n>>>>>>> PC\n`;
    expect(findConflicts(twice)).toHaveLength(2);
    expect(resolveConflicts(twice, "phone")).toBe(
      'async def ws(ws):\n    msg = await ws.receive_json()\n    data = msg["text"].strip()\n    path.write_text(data)\n    log.info("saved")\n    return\nA\n',
    );
    expect(resolveConflicts(twice, "pc")).toContain('    await ws.send_json({"ok": 1})\n    return\nB\n');
    expect(resolveConflicts(twice, "pc")).not.toMatch(/<<<<<<<|=======|>>>>>>>/);
  });

  it("leaves a lone marker alone", () => {
    const broken = "a\n<<<<<<< phone\nb\n";
    expect(findConflicts(broken)).toEqual([]);
    expect(resolveConflicts(broken, "pc")).toBe(broken);
  });

  it("marks the lines one side has and the other doesn't", () => {
    expect(differing(["a", "same", "b"], ["same", "c"])).toEqual([true, false, true]);
    expect(differing(["x", "x"], ["x"])).toEqual([false, true]);
  });
});

describe("sync store rewrite", () => {
  it("saves like typing and makes the editor redraw", () => {
    vi.useFakeTimers();
    const send = vi.fn(() => true);
    const sync = createSyncStore({ send, isReady: () => true });
    sync.startSession("a.py");
    sync.replaceText("old", "B1");
    const { version } = sync.store.get();
    sync.rewrite("new");
    expect(sync.store.get()).toMatchObject({ text: "new", unsaved: true });
    expect(sync.store.get().version).toBe(version + 1);
    vi.runAllTimers();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "write", content: "new", base: "B1" }));
    vi.useRealTimers();
  });
});

describe("Conflict screen", () => {
  function renderConflict(online = true) {
    const props = { onKeep: vi.fn(), onCompare: vi.fn() };
    render(<ConflictScreen path="apps/agent.py" text={TEXT} online={online} {...props} />);
    return props;
  }

  it("shows both versions with the differing lines marked", () => {
    renderConflict();
    expect(screen.getByRole("heading", { name: "agent.py changed on your PC" })).toBeInTheDocument();
    const phone = screen.getByText("Your phone").closest("div")!.parentElement!;
    const marked = [...phone.querySelectorAll("[data-differs]")].map((n) => n.textContent);
    expect(marked).toEqual(['    data = msg["text"].strip()', '    log.info("saved")']);
    const pc = screen.getByText("Your PC").closest("div")!.parentElement!;
    expect(within(pc).getByText('await ws.send_json({"ok": 1})', { exact: false })).toHaveAttribute("data-differs");
  });

  it("keeps a side or goes back to compare", async () => {
    const { onKeep, onCompare } = renderConflict();
    await userEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(onKeep).toHaveBeenCalledWith("phone");
    await userEvent.click(screen.getByRole("button", { name: "Keep PC's" }));
    expect(onKeep).toHaveBeenCalledWith("pc");
    await userEvent.click(screen.getByRole("button", { name: "Compare line by line" }));
    expect(onCompare).toHaveBeenCalled();
  });

  it("can't keep a side while offline", () => {
    renderConflict(false);
    expect(screen.getByRole("button", { name: "Keep mine" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Compare line by line" })).toBeEnabled();
  });
});
