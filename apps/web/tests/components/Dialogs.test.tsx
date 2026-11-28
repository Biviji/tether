import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PathDialog } from "@/components/PathDialog";

describe("PathDialog", () => {
  function renderPath(props: Partial<Parameters<typeof PathDialog>[0]> = {}) {
    const all = {
      open: true, title: "Rename file", submitLabel: "Rename", initial: "src/main.py",
      onSubmit: vi.fn(), onCancel: vi.fn(), ...props,
    };
    render(<PathDialog {...all} />);
    return all;
  }

  it("selects the given range, e.g. the name without its extension", () => {
    renderPath({ select: [4, 8] });
    const input = screen.getByRole("textbox", { name: "Path" }) as HTMLInputElement;
    expect(input).toHaveFocus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([4, 8]);
  });

  it("tidies the path before handing it over", async () => {
    const props = renderPath({ initial: "" });
    await userEvent.type(screen.getByRole("textbox"), "  leetcode\\\\two_sum.py ");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(props.onSubmit).toHaveBeenCalledWith("leetcode/two_sum.py");
  });

  it("explains a bad path and keeps the dialog open", async () => {
    const props = renderPath({ initial: "../x.py" });
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("alert")).toHaveTextContent("inside the project");
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("runs the caller's own check too", async () => {
    const props = renderPath({ validate: (p) => (p === "src/main.py" ? "That's already the file's name." : "") });
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("already the file's name");
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("sets the extension from a type chip and keeps typing in the name", async () => {
    const props = renderPath({ title: "New file", submitLabel: "Create", initial: "leetcode/", types: ["py", "json"] });
    const input = screen.getByRole("textbox", { name: "Path" }) as HTMLInputElement;
    await userEvent.click(screen.getByRole("button", { name: ".py" }));
    expect(input).toHaveValue("leetcode/.py");
    expect(input).toHaveFocus();
    expect(screen.getByRole("button", { name: ".py" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("two_sum");
    await userEvent.click(screen.getByRole("button", { name: ".json" }));
    expect(input).toHaveValue("leetcode/two_sum.json");
    expect(screen.getByRole("button", { name: ".py" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(props.onSubmit).toHaveBeenCalledWith("leetcode/two_sum.json");
  });

  it("takes a folder with or without the trailing slash", async () => {
    const props = renderPath({ title: "New folder", submitLabel: "Next", initial: "leetcode/arrays/", folder: true });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(props.onSubmit).toHaveBeenCalledWith("leetcode/arrays");
  });

  it("asks for a folder name when the field is empty", async () => {
    const props = renderPath({ title: "New folder", submitLabel: "Next", initial: "/", folder: true });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a folder name.");
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("shows no type chips unless asked (Rename)", () => {
    renderPath();
    expect(screen.queryByRole("group", { name: "File type" })).not.toBeInTheDocument();
  });
});

describe("ConfirmDialog", () => {
  it("focuses Cancel (from the keyboard) and confirms only on the confirm button", async () => {
    fireEvent.keyDown(document, { key: "Enter" });
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Delete file?" message="a.py will be deleted." confirmLabel="Delete" danger onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveAttribute("data-variant", "danger");
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
