import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caretPosition, outdent, smartEnter, straightenQuotes } from "@/features/editor/commands";
import { EditorScreen } from "@/features/editor/screens/EditorScreen";
import { createSyncStore } from "@/features/editor/store";

// jsdom has no execCommand, so the commands take their setRangeText path here.
function area(value: string, caret = value.length) {
  const el = document.createElement("textarea");
  document.body.append(el);
  el.value = value;
  el.setSelectionRange(caret, caret);
  return el;
}

describe("editing commands", () => {
  afterEach(() => document.querySelectorAll("body > textarea").forEach((el) => el.remove()));

  it("keeps the indent on Enter and adds one after a colon or brace", () => {
    const el = area("    x = 1");
    smartEnter(el);
    expect(el.value).toBe("    x = 1\n    ");
    const block = area("def f():");
    smartEnter(block);
    expect(block.value).toBe("def f():\n    ");
    const brace = area("if (a) {");
    smartEnter(brace);
    expect(brace.value).toBe("if (a) {\n    ");
  });

  it("outdents by up to one level and keeps the caret on its text", () => {
    const el = area("        pass");
    outdent(el);
    expect(el.value).toBe("    pass");
    expect(el.selectionStart).toBe(8);
    const short = area("  x");
    outdent(short);
    expect(short.value).toBe("x");
  });

  it("straightens iOS smart quotes in code but not in prose", () => {
    const code = area("print(“hi” + ‘x’)");
    straightenQuotes(code, "a.py");
    expect(code.value).toBe(`print("hi" + 'x')`);
    const prose = area("“quote”");
    straightenQuotes(prose, "notes.md");
    expect(prose.value).toBe("“quote”");
  });

  it("reports line and column", () => {
    expect(caretPosition("ab\ncde", 5)).toEqual({ line: 2, column: 3 });
    expect(caretPosition("", 0)).toEqual({ line: 1, column: 1 });
  });
});

describe("Editor screen", () => {
  function setup() {
    const sync = createSyncStore({ send: () => true, isReady: () => true });
    const props = { sync, online: true, project: "tether", onRename: vi.fn(), onDelete: vi.fn(), onBrowse: vi.fn() };
    return { sync, props };
  }

  it("asks to open a file when none is open", async () => {
    const { props } = setup();
    render(<EditorScreen {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Browse files" }));
    expect(props.onBrowse).toHaveBeenCalled();
  });

  it("shows the file from the PC and reports edits to the store", () => {
    const { sync, props } = setup();
    sync.startSession("leetcode/two_sum.py");
    render(<EditorScreen {...props} />);
    expect(screen.getByRole("textbox", { name: "File contents" })).toBeDisabled();       // until opened arrives
    expect(screen.getByText("opening…")).toBeInTheDocument();

    act(() => sync.replaceText("class Solution:\n"));
    const box = screen.getByRole("textbox", { name: "File contents" }) as HTMLTextAreaElement;
    expect(box).toBeEnabled();
    expect(box.value).toBe("class Solution:\n");
    expect(screen.getByRole("status")).toHaveTextContent("✓ on PC");

    fireEvent.input(box, { target: { value: "class Solution:\n    pass\n" } });
    expect(sync.store.get()).toMatchObject({ text: "class Solution:\n    pass\n", unsaved: true });
    expect(screen.getByRole("status")).toHaveTextContent("saving…");
  });

  it("says edits wait while offline", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen {...props} online={false} />);
    fireEvent.input(screen.getByRole("textbox"), { target: { value: "x" } });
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

  it("hides the phone keyboard and types with Tether's own, keeping the focus", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen {...props} />);
    const box = screen.getByRole("textbox", { name: "File contents" }) as HTMLTextAreaElement;
    expect(box).toHaveAttribute("inputmode", "none");
    box.focus();
    for (const name of ["(", "Indent"]) {
      fireEvent.pointerDown(screen.getByRole("button", { name }), { clientX: 0 });
      fireEvent.pointerUp(screen.getByRole("button", { name }));
    }
    expect(box.value).toBe("(    )");
    expect(box).toHaveFocus();
    expect(sync.store.get().text).toBe("(    )");
  });

  it("shows the smart backspace hint when it removes an indent level", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("if x:\n        "));
    render(<EditorScreen {...props} />);
    const box = screen.getByRole("textbox", { name: "File contents" }) as HTMLTextAreaElement;
    box.setSelectionRange(box.value.length, box.value.length);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Smart backspace" }), { clientX: 0 });
    fireEvent.pointerUp(screen.getByRole("button", { name: "Smart backspace" }));
    expect(box.value).toBe("if x:\n    ");
    expect(screen.getAllByRole("status").some((s) => s.textContent?.includes("Blank indent: back one level"))).toBe(true);
  });

  it("suggests names from the file as you type and completes the word on a tap", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("target = 5\n"));
    render(<EditorScreen {...props} />);
    const box = screen.getByRole("textbox", { name: "File contents" }) as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    fireEvent.click(screen.getByRole("button", { name: "Letters" }));
    for (const name of ["r", "e", "t"]) {
      fireEvent.pointerDown(screen.getByRole("button", { name }), { clientX: 0 });
      fireEvent.pointerUp(screen.getByRole("button", { name }));
    }
    const bar = screen.getByRole("toolbar", { name: "Suggestions" });
    expect(bar).toHaveTextContent("return");

    fireEvent.pointerDown(screen.getByRole("button", { name: "Complete as return" }));
    expect(box.value).toBe("target = 5\nreturn ");
    expect(box).toHaveFocus();
    expect(sync.store.get().text).toBe("target = 5\nreturn ");

    for (const name of ["t", "a"]) {
      fireEvent.pointerDown(screen.getByRole("button", { name }), { clientX: 0 });
      fireEvent.pointerUp(screen.getByRole("button", { name }));
    }
    expect(screen.getByRole("button", { name: "Complete as target" })).toBeInTheDocument();
  });

  it("keeps the name after the caret when completing in front of it", () => {
    const { sync, props } = setup();
    sync.startSession("a.py");
    act(() => sync.replaceText("seen = 1\nretclass"));
    render(<EditorScreen {...props} />);
    const box = screen.getByRole("textbox", { name: "File contents" }) as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(12, 12);                      // ret|class
    fireEvent.select(box);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Complete as return" }));
    expect(box.value).toBe("seen = 1\nreturn class");
  });

  it("saves now from the toolbar", () => {
    const send = vi.fn(() => true);
    const sync = createSyncStore({ send, isReady: () => true });
    sync.startSession("a.py");
    act(() => sync.replaceText(""));
    render(<EditorScreen sync={sync} online project={null} onRename={vi.fn()} onDelete={vi.fn()} onBrowse={vi.fn()} />);
    fireEvent.input(screen.getByRole("textbox", { name: "File contents" }), { target: { value: "x" } });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Save" }));
    expect(send).toHaveBeenCalledWith({ type: "write", path: "a.py", content: "x", seq: 1 });
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });
});
