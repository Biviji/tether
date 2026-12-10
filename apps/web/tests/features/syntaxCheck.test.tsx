import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "@/core/api/client";
import { canCheck, createChecker, onlyCAndCpp, type Checker, type Found } from "@/features/editor/check";
import { toDiagnostics } from "@/features/editor/codemirror/diagnostics";
import { EditorScreen } from "@/features/editor/screens/EditorScreen";
import { createSyncStore } from "@/features/editor/store";
import { createTabsStore } from "@/features/editor/tabs";

const found = (line: number, column: number, severity: Found["severity"] = "error", message = "boom"): Found =>
  ({ line, column, severity, message });

describe("syntax check: placing what the compiler found", () => {
  const doc = Text.of(["int main() {", "    return value", "", "}"]);

  it("underlines the word at the column", () => {
    const [d] = toDiagnostics(doc, [found(2, 12, "error", "'value' was not declared")]);
    expect(doc.sliceString(d.from, d.to)).toBe("value");
    expect(d).toMatchObject({ severity: "error", message: "'value' was not declared" });
  });

  it("takes one character where there is no word, and stays on its line", () => {
    const [brace] = toDiagnostics(doc, [found(1, 12)]);
    expect(doc.sliceString(brace.from, brace.to)).toBe("{");
    const [empty] = toDiagnostics(doc, [found(3, 1)]);
    expect([empty.from, empty.to]).toEqual([doc.line(3).from, doc.line(3).from]);
    const [past] = toDiagnostics(doc, [found(1, 99)]);
    expect(past.from).toBe(doc.line(1).to);
  });

  it("keeps lines the text no longer has inside it", () => {
    const [last] = toDiagnostics(doc, [found(40, 1, "warning")]);
    expect(last.from).toBe(doc.line(4).from);
    const [first] = toDiagnostics(doc, [found(0, 0)]);
    expect(first.from).toBe(0);
  });
});

describe("syntax check: asking the PC", () => {
  it("knows which files it can check", () => {
    for (const path of ["main.cpp", "a.c", "x.cc", "y.cxx", "z.c++", "SRC/MAIN.CPP", "a.py", "app.js", "m.mjs",
      "x.ts", "v.tsx", "Main.java", "main.go", "lib.rs", "a.rb", "i.php", "x.lua", "run.sh", "build.ps1"]) {
      expect(canCheck(path), path).toBe(true);
    }
    for (const path of ["util.h", "x.hpp", "notes.c.txt", "README.md", "a.pl", "Makefile", null]) {
      expect(canCheck(path), String(path)).toBe(false);
    }
  });

  it("asks an agent older than 0.7 only about C and C++", async () => {
    const check = vi.fn<Checker>().mockResolvedValue({ checker: "g++", diagnostics: [found(1, 1)] });
    const older = onlyCAndCpp(check);
    expect(await older("a.py", "x")).toEqual({ checker: "", diagnostics: [] });
    expect(check).not.toHaveBeenCalled();
    expect((await older("a.cpp", "x")).diagnostics).toHaveLength(1);
  });

  it("sends the editor's text with the file's path", async () => {
    const postJson = vi.fn().mockResolvedValue({ checker: "g++", diagnostics: [] });
    const api: ApiClient = { getJson: vi.fn(), postJson };
    await createChecker(api)("src/main.cpp", "int main() {}");
    expect(postJson).toHaveBeenCalledWith("/api/check", { path: "src/main.cpp", text: "int main() {}" });
  });
});

describe("syntax check in the editor", () => {
  function setup(path: string, onCheck: Checker | null) {
    const sync = createSyncStore({ send: () => true, isReady: () => true });
    const tabs = createTabsStore(null);
    sync.startSession(path);
    render(
      <EditorScreen sync={sync} tabs={tabs} online project="p" onRename={vi.fn()} onDelete={vi.fn()} onBrowse={vi.fn()}
        onSwitch={vi.fn()} onCloseTab={vi.fn()} onShowInTree={vi.fn()} onCheck={onCheck} />,
    );
    act(() => sync.replaceText("int main() {\n    return value\n}\n"));
  }
  const editor = () => EditorView.findFromDOM(screen.getByRole("textbox", { name: "File contents" }))!;
  const caretToLine = (n: number) => act(() => editor().dispatch({ selection: { anchor: editor().state.doc.line(n).from } }));

  it("underlines the problems and tells the caret's line in the status bar", async () => {
    const check = vi.fn<Checker>().mockResolvedValue({
      checker: "g++",
      diagnostics: [found(2, 12, "warning", "unused"), found(2, 12, "error", "'value' was not declared")],
    });
    setup("main.cpp", check);
    await waitFor(() => expect(check).toHaveBeenCalledWith("main.cpp", "int main() {\n    return value\n}\n"), { timeout: 3000 });
    await waitFor(() => expect(document.querySelector(".cm-lintRange-error")).not.toBeNull());

    caretToLine(1);
    expect(screen.getByText(/Ln 1, Col 1/)).not.toHaveTextContent("·");
    caretToLine(2);
    expect(screen.getByText(/Ln 2, Col 1/)).toHaveTextContent("Ln 2, Col 1 · 'value' was not declared");   // the error, not the warning
  });

  it("shows nothing when the check fails", async () => {
    const check = vi.fn<Checker>().mockRejectedValue(new Error("offline"));
    setup("main.cpp", check);
    await waitFor(() => expect(check).toHaveBeenCalled(), { timeout: 3000 });
    caretToLine(2);
    expect(screen.getByText(/Ln 2, Col 1/)).not.toHaveTextContent("·");
  });

  it("doesn't ask about files it can't check", async () => {
    const check = vi.fn<Checker>();
    setup("notes.txt", check);
    await new Promise((done) => setTimeout(done, 1200));
    expect(check).not.toHaveBeenCalled();
  });
});
