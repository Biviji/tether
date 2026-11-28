import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/core/api/client";
import { iconKind } from "@/components/FileIcon";
import { FilesScreen } from "@/features/explorer/screens/FilesScreen";
import { createExplorerStore } from "@/features/explorer/store";
import { ancestors, searchRows, visibleRows } from "@/features/explorer/tree";

const FILES = ["README.md", "apps/web/src/a.ts", "apps/agent/main.py", "apps/agent/requirements.txt", ".gitignore", "z.py"];

describe("tree rows", () => {
  it("lists folders first, then files, only inside open folders", () => {
    const rows = visibleRows(FILES, new Set(["apps", "apps/agent"]));
    expect(rows.map((r) => `${"  ".repeat(r.depth)}${r.kind === "dir" ? r.name + "/" : r.name}`)).toEqual([
      "apps/",
      "  agent/",
      "    main.py",
      "    requirements.txt",
      "  web/",
      ".gitignore",
      "README.md",
      "z.py",
    ]);
  });

  it("searches names before paths, case-insensitively, with the folder shown", () => {
    const rows = searchRows(FILES, "  A.T ");
    expect(rows[0]).toMatchObject({ name: "a.ts", dir: "apps/web/src" });
    expect(searchRows(FILES, "agent").map((r) => r.path)).toEqual(["apps/agent/main.py", "apps/agent/requirements.txt"]);   // through the path
    expect(searchRows(FILES, "   ")).toEqual([]);
    expect(searchRows(FILES, "a", 2)).toHaveLength(2);
  });

  it("finds the folders above a file", () => {
    expect(ancestors("a/b/c.py")).toEqual(["a", "a/b"]);
    expect(ancestors("c.py")).toEqual([]);
  });

  it("picks file icons by name and extension", () => {
    expect(["x.py", "x.TSX", ".gitignore", ".env.local", "package-lock.json", "Makefile", "x.yml"].map(iconKind))
      .toEqual(["py", "ts", "git", "env", "lock", "txt", "cfg"]);
  });
});

describe("explorer store", () => {
  it("loads the listing and opens every folder of a small project", async () => {
    const explorer = createExplorerStore(async () => ({ root: "tether", files: ["b.py", "leetcode/1.py", "a.py"] }));
    await explorer.load();
    expect(explorer.store.get()).toMatchObject({ root: "tether", status: "ready", files: ["a.py", "b.py", "leetcode/1.py"] });
    expect([...explorer.store.get().open]).toEqual(["leetcode"]);
  });

  it("keeps the list right after create, rename and delete", async () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: ["a.py"] }));
    await explorer.load();
    explorer.addFile("c.py");
    explorer.addFile("c.py");
    explorer.replaceFile("a.py", "src/b.py");
    explorer.removeFile("c.py");
    expect(explorer.store.get().files).toEqual(["src/b.py"]);
    expect(explorer.hasFile("src/b.py")).toBe(true);
  });

  it("remembers a refused link", async () => {
    const explorer = createExplorerStore(async () => {
      throw new ApiError(403, "This link has expired");
    });
    await explorer.load();
    expect(explorer.store.get()).toMatchObject({ status: "error", unauthorized: true, error: "This link has expired" });
  });

  it("ignores a slow earlier load that finishes last", async () => {
    let finishFirst: (v: { root: string; files: string[] }) => void = () => {};
    const responses = [
      new Promise<{ root: string; files: string[] }>((resolve) => (finishFirst = resolve)),
      Promise.resolve({ root: "p", files: ["new.py"] }),
    ];
    const explorer = createExplorerStore(() => responses.shift()!);
    const first = explorer.load();
    await explorer.load();
    finishFirst({ root: "p", files: ["old.py"] });
    await first;
    expect(explorer.store.get().files).toEqual(["new.py"]);
  });

  it("toggles, collapses and reveals folders", () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: [] }));
    explorer.reveal("a/b/c.py");
    expect([...explorer.store.get().open]).toEqual(["a", "a/b"]);
    explorer.toggleFolder("a");
    expect(explorer.store.get().open.has("a")).toBe(false);
    explorer.collapseAll();
    expect(explorer.store.get().open.size).toBe(0);
  });

  const openFolders = (explorer: ReturnType<typeof createExplorerStore>) => [...explorer.store.get().open].sort();

  it("collapses all, and a second tap unfolds what was open", async () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: FILES }));
    await explorer.load();
    explorer.collapseAll();
    explorer.reveal("apps/agent/main.py");
    explorer.toggleCollapse();
    expect(openFolders(explorer)).toEqual([]);
    explorer.toggleCollapse();
    expect(openFolders(explorer)).toEqual(["apps", "apps/agent"]);
  });

  it("expands every folder when nothing was open before", async () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: FILES }));
    await explorer.load();
    explorer.collapseAll();
    explorer.toggleCollapse();
    expect(openFolders(explorer)).toEqual(["apps", "apps/agent", "apps/web", "apps/web/src"]);
  });

  it("forgets the undo once a folder is opened by hand", async () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: FILES }));
    await explorer.load();
    explorer.toggleCollapse();                     // everything was open: now nothing is
    explorer.toggleFolder("apps");
    explorer.toggleFolder("apps");                 // closed again, but by hand
    explorer.toggleCollapse();
    expect(openFolders(explorer)).toHaveLength(4);  // expand all, not the old set
    expect(explorer.store.get().undo).toBeNull();
  });

  it("locates a file: clears the search and opens only the folders above it", async () => {
    const explorer = createExplorerStore(async () => ({ root: "p", files: FILES }));
    await explorer.load();
    explorer.collapseAll();
    explorer.toggleFolder("apps");
    explorer.toggleFolder("apps/web");
    explorer.setQuery("readme");
    explorer.locate("apps/agent/main.py");
    expect(openFolders(explorer)).toEqual(["apps", "apps/agent", "apps/web"]);   // nothing folded
    expect(explorer.store.get().query).toBe("");
    explorer.locate("apps/agent/main.py");                                      // same again, no toggle
    expect(openFolders(explorer)).toEqual(["apps", "apps/agent", "apps/web"]);
  });
});

describe("Files screen", () => {
  async function renderFiles(overrides: Partial<Parameters<typeof FilesScreen>[0]> = {}) {
    const explorer = createExplorerStore(async () => ({ root: "tether", files: FILES }));
    await explorer.load();
    const props = { explorer, current: "apps/agent/main.py", onOpen: vi.fn(), onCreate: vi.fn(), onAction: vi.fn(), ...overrides };
    render(<FilesScreen {...props} />);
    return props;
  }

  it("opens a file and highlights the open one", async () => {
    const props = await renderFiles();
    const tree = screen.getByRole("tree");
    await userEvent.click(within(tree).getByRole("button", { name: "README.md" }));
    expect(props.onOpen).toHaveBeenCalledWith("README.md");
    expect(within(tree).getByRole("treeitem", { selected: true })).toHaveTextContent("main.py");
  });

  it("filters by name as you type", async () => {
    await renderFiles();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search files" }), "req");
    const items = within(screen.getByRole("tree")).getAllByRole("treeitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("requirements.txt");
    expect(screen.getByText("1 found")).toBeInTheDocument();
  });

  it("opens the file menu and runs an action", async () => {
    const props = await renderFiles();
    await userEvent.click(screen.getByRole("button", { name: "More for z.py" }));
    const menu = screen.getByRole("dialog", { name: "z.py" });
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    expect(props.onAction).toHaveBeenCalledWith("rename", "z.py");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers a retry when the list can't load", async () => {
    const explorer = createExplorerStore(async () => {
      throw new ApiError(0, "Can't reach your PC");
    });
    await explorer.load();
    render(<FilesScreen explorer={explorer} current={null} onOpen={vi.fn()} onCreate={vi.fn()} onAction={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Can't load your files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows the open file: unfolds to it and flashes its row, on every tap", async () => {
    await renderFiles();
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    const target = screen.getByRole("button", { name: "Show open file in tree" });
    await userEvent.click(target);
    const tree = screen.getByRole("tree");
    expect(within(tree).getByRole("treeitem", { selected: true })).toHaveClass(/flash/);
    expect(within(tree).queryByRole("button", { name: "a.ts" })).not.toBeInTheDocument();   // apps/web was folded, stays so
    await userEvent.click(target);
    expect(within(tree).getByRole("treeitem", { selected: true })).toHaveTextContent("main.py");   // still shown
  });

  it("switches between Collapse all and Expand all", async () => {
    await renderFiles();
    await userEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryByRole("button", { name: "main.py" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getByRole("button", { name: "main.py" })).toBeInTheDocument();
  });
});
