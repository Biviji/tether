import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DrawerScreen } from "@/features/explorer/screens/DrawerScreen";
import { createExplorerStore } from "@/features/explorer/store";

const FILES = ["README.md", "apps/agent/main.py", "apps/web/a.ts"];

async function renderDrawer(overrides: Partial<Parameters<typeof DrawerScreen>[0]> = {}) {
  const explorer = createExplorerStore(async () => ({ root: "tether", files: FILES }));
  await explorer.load();
  const props = {
    explorer, open: true, current: "apps/agent/main.py",
    onClose: vi.fn(), onOpen: vi.fn(), onCreate: vi.fn(), onCreateFolder: vi.fn(), onAction: vi.fn(),
    ...overrides,
  };
  const view = render(<DrawerScreen {...props} />);
  return { props, explorer, view };
}

describe("file drawer", () => {
  it("renders nothing while closed", async () => {
    await renderDrawer({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("unfolds the tree to the open file and highlights it", async () => {
    const explorer = createExplorerStore(async () => ({ root: "tether", files: FILES }));
    await explorer.load();
    explorer.collapseAll();
    await renderDrawer({ explorer });
    const tree = within(screen.getByRole("dialog", { name: "Project files" })).getByRole("tree");
    expect(within(tree).getByRole("treeitem", { selected: true })).toHaveTextContent("main.py");
    expect(within(tree).queryByRole("button", { name: "a.ts" })).not.toBeInTheDocument();   // apps/web stays folded
  });

  it("opens a picked file and closes", async () => {
    const { props } = await renderDrawer();
    await userEvent.click(screen.getByRole("button", { name: "README.md" }));
    expect(props.onClose).toHaveBeenCalled();
    expect(props.onOpen).toHaveBeenCalledWith("README.md");
  });

  it("filters by name", async () => {
    await renderDrawer();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search files" }), "a.t");
    const tree = screen.getByRole("tree");
    expect(within(tree).getAllByRole("treeitem")).toHaveLength(1);
    expect(within(tree).getByRole("treeitem")).toHaveTextContent("a.ts");
  });

  it("closes on a tap outside and on Escape", async () => {
    const { props } = await renderDrawer();
    await userEvent.click(screen.getByTestId("drawer-scrim"));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("closes before New file and New folder ask for a name", async () => {
    const { props } = await renderDrawer();
    await userEvent.click(screen.getByRole("button", { name: "New file" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onCreate).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "New folder" }));
    expect(props.onCreateFolder).toHaveBeenCalledOnce();
  });
});
