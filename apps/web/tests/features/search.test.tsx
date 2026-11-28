import { createRef } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SearchScreen } from "@/features/search/screens/SearchScreen";

const FILES = ["README.md", "apps/agent/main.py", "apps/agent/ws_router.py", "leetcode/two_sum.py"];

function renderSearch() {
  const props = { files: FILES, inputRef: createRef<HTMLInputElement>(), onOpen: vi.fn(), onCancel: vi.fn() };
  render(<SearchScreen {...props} />);
  return props;
}
const field = () => screen.getByRole("searchbox", { name: "Search files" });

describe("Search screen", () => {
  it("focuses the field and asks for a name until something is typed", () => {
    renderSearch();
    expect(field()).toHaveFocus();
    expect(screen.getByText("Type part of a file or folder name.")).toBeInTheDocument();
  });

  it("lists matching files with the hit highlighted and the folder below", async () => {
    renderSearch();
    await userEvent.type(field(), "sum");
    expect(screen.getByRole("status")).toHaveTextContent("1 result");
    const card = within(screen.getByRole("list", { name: "Results" })).getByRole("button");
    expect(card).toHaveTextContent("two_sum.py");
    expect(card).toHaveTextContent("leetcode");
    expect(card.querySelector("mark")).toHaveTextContent("sum");
  });

  it("highlights the path when only the folder matches", async () => {
    renderSearch();
    await userEvent.type(field(), "agent/m");
    const card = within(screen.getByRole("list", { name: "Results" })).getByRole("button");
    expect(card.querySelector("mark")).toHaveTextContent("agent/m");
  });

  it("opens a result on tap, and the first one on Enter", async () => {
    const props = renderSearch();
    await userEvent.type(field(), "py");
    await userEvent.click(screen.getByRole("button", { name: /two_sum\.py/ }));
    expect(props.onOpen).toHaveBeenLastCalledWith("leetcode/two_sum.py");
    await userEvent.type(field(), "{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith("apps/agent/main.py");
  });

  it("says when nothing matches", async () => {
    renderSearch();
    await userEvent.type(field(), "zzz");
    expect(screen.getByText("No files match “zzz”.")).toBeInTheDocument();
  });

  it("closes on Cancel and Escape; In project waits for content search", async () => {
    const props = renderSearch();
    expect(screen.getByRole("button", { name: "In project" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.keyboard("{Escape}");
    expect(props.onCancel).toHaveBeenCalledTimes(2);
  });
});
