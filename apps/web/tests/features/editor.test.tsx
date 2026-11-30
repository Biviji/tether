import { EditorView } from "@codemirror/view";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { LINGER_MS } from "@/features/editor/keyboard/SuggestionBar";
import { EditorScreen } from "@/features/editor/screens/EditorScreen";
import { createSyncStore } from "@/features/editor/store";
import { createTabsStore } from "@/features/editor/tabs";

describe("Editor screen", () => {
  function setup() {
    const sync = createSyncStore({ send: () => true, isReady: () => true });
    const tabs = createTabsStore(null);
    const props = {
      sync, tabs, online: true, project: "tether",
      onRename: vi.fn(), onDelete: vi.fn(), onBrowse: vi.fn(), onSwitch: vi.fn(), onCloseTab: vi.fn(), onShowInTree: vi.fn(),
    };
    return { sync, tabs, props };
  }
  const code = () => screen.getByRole("textbox", { name: "File contents" });
  const editor = () => EditorView.findFromDOM(code())!;
  const text = () => editor().state.doc.toString();
  const caretTo = (pos: number) => act(() => editor().dispatch({ selection: { anchor: pos } }));
  /** Typing on a hardware keyboard: an edit that comes from the editor itself. */
  const typeOnHardware = (insert: string) =>
    act(() => editor().dispatch({ changes: { from: editor().state.selection.main.head, insert }, userEvent: "input.type" }));
  const tapKey = (name: string) => {
    fireEvent.pointerDown(screen.getByRole("button", { name }), { clientX: 0 });
    fireEvent.pointerUp(screen.getByRole("button", { name }));
  };

  it("asks to open a file when none is open", async () => {
    const { props } = setup();
    render(<EditorScreen {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Browse files" }));
    expect(props.onBrowse).toHaveBeenCalled();
  });

  it("opens the file drawer from the path row", async () => {
    const { sync, props } = setup();
    sync.startSession("leetcode/two_sum.py");
    render(<EditorScreen {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Show file in tree" }));
    expect(props.onShowInTree).toHaveBeenCalledOnce();
  });

  it("goes back to the files from the path row", async () => {
    const { sync, props } = setup();
    sync.startSession("b.py");
    render(<EditorScreen {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Back to files" }));
    expect(props.onBrowse).toHaveBeenCalledOnce();
  });

  it("closes a tab with its cross", async () => {
    const { sync, tabs, props } = setup();
    tabs.open("a.py", "b.py");
    sync.startSession("b.py");
    render(<EditorScreen {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Close tab a.py" }));
    expect(props.onCloseTab).toHaveBeenCalledWith("a.py");
    expect(props.onSwitch).not.toHaveBeenCalled();                // the cross isn't a tap on the tab
  });

  it("shows the open files as tabs, and all of them as cards", async () => {
    const { sync, tabs, props } = setup();
    tabs.open("a.py", null);
    tabs.open("leetcode/two_sum.py", "a.py");
    tabs.remember("a.py", "x = 1\ny = 2\n");
    sync.startSession("leetcode/two_sum.py");
    act(() => sync.replaceText("class Solution:\n"));
    render(<EditorScreen {...props} />);

    const strip = screen.getByRole("tablist", { name: "Open files" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["a.py", "two_sum.py"]);
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("two_sum.py");
    await userEvent.click(screen.getByRole("tab", { name: "a.py" }));
    expect(props.onSwitch).toHaveBeenCalledWith("a.py");

    typeOnHardware("#");
    expect(strip.querySelector("[aria-label='not saved yet']")).not.toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "All open files (2)" }));
    const overview = screen.getByRole("region", { name: "Open files" });
    expect(overview).toHaveTextContent("2 open");
    expect(overview).toHaveTextContent("x = 1");                  // remembered preview
    expect(overview).toHaveTextContent("#class Solution:");       // the live text of the open file
    await userEvent.click(screen.getByRole("button", { name: "Close a.py" }));
    expect(props.onCloseTab).toHaveBeenCalledWith("a.py");
    await userEvent.click(screen.getByRole("button", { name: "a.py" }));
    expect(props.onSwitch).toHaveBeenLastCalledWith("a.py");
    expect(screen.queryByRole("region", { name: "Open files" })).toBeNull();
    expect(code()).toBeInTheDocument();                           // the editor stayed
  });

  it("shows the open files when none is showing, and New tab browses", async () => {
    const { tabs, props } = setup();
    tabs.open("a.py", null);
    render(<EditorScreen {...props} />);
    expect(screen.queryByRole("button", { name: "Back to the editor" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "New tab" }));
    expect(props.onBrowse).toHaveBeenCalled();
  });

  it("shows the file from the PC and reports edits to the store", () => {
    const { sync, props } = setup();
    sync.startSession("leetcode/two_sum.py");
    render(<EditorScreen {...props} />);
    expect(code()).toHaveAttribute("contenteditable", "false");            // until opened arrives
    expect(screen.getByText("opening…")).toBeInTheDocument();

    act(() => sync.replaceText("class Solution:\n"));
    expect(code()).toHaveAttribute("contenteditable", "true");
    expect(text()).toBe("class Solution:\n");
    expect(screen.getByRole("status")).toHaveTextContent("✓ on PC");         // the PC's text isn't sent back

    caretTo(text().length);
    typeOnHardware("    pass\n");
    expect(sync.store.get()).toMatchObject({ text: "class Solution:\n    pass\n", unsaved: true });
    expect(screen.getByRole("status")).toHaveTextContent("saving…");
  });

  it("shows an edit from the PC without moving the caret", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("a = 1\nb = 2\n"));
    render(<EditorScreen {...props} />);
    caretTo(9);                                                            // b =| 2
    act(() => sync.replaceText("# top\na = 1\nb = 2\n"));
    expect(text()).toBe("# top\na = 1\nb = 2\n");
    expect(editor().state.selection.main.head).toBe(15);                   // still after "b ="
    expect(screen.getByRole("status")).toHaveTextContent("✓ on PC");
  });

  it("highlights code by its language and numbers the lines", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("def f():\n    return 1\n"));
    const { container } = render(<EditorScreen {...props} />);
    expect(container.querySelector(".cm-lineNumbers")).toHaveTextContent("123");
    expect(container.querySelectorAll(".cm-content span[class]").length).toBeGreaterThan(0);   // highlighted tokens
  });

  it("marks both sides of a conflict", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("a\n<<<<<<< phone\nx = 1\n=======\nx = 2\n>>>>>>> PC\nb"));
    const { container } = render(<EditorScreen {...props} />);
    const marked = (name: string) => [...container.querySelectorAll(`.cm-conflict-${name}`)].map((l) => l.textContent);
    expect(marked("mark")).toEqual(["<<<<<<< phone", "=======", ">>>>>>> PC"]);
    expect(marked("phone")).toEqual(["x = 1"]);
    expect(marked("pc")).toEqual(["x = 2"]);
  });

  it("says edits wait while offline", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen {...props} online={false} />);
    typeOnHardware("x");
    expect(screen.getByRole("status")).toHaveTextContent("offline, will sync");
  });

  it("shows where the file lives and offers rename and delete", async () => {
    const { sync, props } = setup();
    sync.startSession("leetcode/two_sum.py");
    render(<EditorScreen {...props} />);
    expect(screen.getByTitle("leetcode/two_sum.py")).toHaveTextContent("tether › leetcode › two_sum.py");
    await userEvent.click(screen.getByRole("button", { name: "Rename this file" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete this file" }));
    expect(props.onRename).toHaveBeenCalledWith("leetcode/two_sum.py");
    expect(props.onDelete).toHaveBeenCalledWith("leetcode/two_sum.py");
  });

  it("hides the phone keyboard and types with Tether's own", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen {...props} />);
    expect(code()).toHaveAttribute("inputmode", "none");
    tapKey("(");
    tapKey("Indent");
    expect(text()).toBe("(    )");
    expect(sync.store.get().text).toBe("(    )");
  });

  it("undoes and redoes typing from the toolbar", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("x"));
    render(<EditorScreen {...props} />);
    caretTo(1);
    tapKey("=");
    expect(text()).toBe("x=");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Undo" }));
    expect(text()).toBe("x");                                              // the PC's text stays
    fireEvent.pointerDown(screen.getByRole("button", { name: "Undo" }));
    expect(text()).toBe("x");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Redo" }));
    expect(text()).toBe("x=");
  });

  it("shows the smart backspace hint when it removes an indent level", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("if x:\n        "));
    render(<EditorScreen {...props} />);
    caretTo(text().length);
    tapKey("Smart backspace");
    expect(text()).toBe("if x:\n    ");
    expect(screen.getAllByRole("status").some((s) => s.textContent?.includes("Blank indent: back one level"))).toBe(true);
  });

  it("suggests names from the file as you type and completes the word on a tap", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("target = 5\n"));
    render(<EditorScreen {...props} />);
    caretTo(text().length);
    fireEvent.click(screen.getByRole("button", { name: "Letters" }));
    for (const name of ["r", "e", "t"]) tapKey(name);
    expect(screen.getByRole("toolbar", { name: "Suggestions" })).toHaveTextContent("return");

    fireEvent.pointerDown(screen.getByRole("button", { name: "Complete as return" }));
    expect(text()).toBe("target = 5\nreturn ");
    expect(sync.store.get().text).toBe("target = 5\nreturn ");

    for (const name of ["t", "a"]) tapKey(name);
    expect(screen.getByRole("button", { name: "Complete as target" })).toBeInTheDocument();
  });

  it("keeps the suggestion strip folded until there is something to suggest", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });      // CodeMirror measures on frames
    try {
      const { sync, props } = setup();
      sync.startSession("a.py");
      act(() => sync.replaceText("target = 5\n"));
      render(<EditorScreen {...props} />);
      const bar = () => document.querySelector("[aria-label='Suggestions']");
      caretTo(text().length);
      expect(bar()).toHaveAttribute("data-open", "false");
      expect(bar()).toHaveAttribute("inert");
      fireEvent.click(screen.getByRole("button", { name: "Letters" }));
      tapKey("t");
      expect(bar()).toHaveAttribute("data-open", "true");
      tapKey("Space, drag to move the cursor");
      act(() => vi.advanceTimersByTime(LINGER_MS / 2));
      expect(bar()).toHaveAttribute("data-open", "true");          // still open between words
      act(() => vi.advanceTimersByTime(LINGER_MS));
      expect(bar()).toHaveAttribute("data-open", "false");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the name after the caret when completing in front of it", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("seen = 1\nretclass"));
    render(<EditorScreen {...props} />);
    caretTo(12);                                                           // ret|class
    fireEvent.pointerDown(screen.getByRole("button", { name: "Complete as return" }));
    expect(text()).toBe("seen = 1\nreturn class");
  });

  it("starts fresh when another file opens", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("a"));
    render(<EditorScreen {...props} />);
    caretTo(1);
    tapKey("=");
    act(() => {
      sync.endSession();
      sync.startSession("b.py");
      sync.replaceText("b");
    });
    expect(text()).toBe("b");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Undo" }));
    expect(text()).toBe("b");                                              // a.py's typing isn't undone here
  });

  it("saves now from the toolbar", () => {
    const send = vi.fn(() => true);
    const sync = createSyncStore({ send, isReady: () => true });
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen {...setup().props} sync={sync} project={null} />);
    typeOnHardware("x");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Save" }));
    expect(send).toHaveBeenCalledWith({ type: "write", path: "a.py", content: "x", seq: 1 });
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();             // nothing to run it with
  });

  it("runs the open file from the toolbar", () => {
    const onRun = vi.fn();
    const { sync, props } = setup();
    sync.startSession("a.py");
    const { rerender } = render(<EditorScreen {...props} onRun={onRun} />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Run" }));
    expect(onRun).toHaveBeenCalledOnce();
    rerender(<EditorScreen {...props} onRun={onRun} online={false} />);
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });
});
