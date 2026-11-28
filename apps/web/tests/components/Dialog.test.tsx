import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/Button";
import { Dialog } from "@/components/Dialog";

/** How the sheet was opened: the Dialog picks what takes the focus from the last input. */
const openedByKey = () => fireEvent.keyDown(document, { key: "Enter" });
const openedByTap = () => fireEvent.pointerDown(document);

function renderDialog(open = true, onClose = vi.fn()) {
  render(
    <>
      <button>outside</button>
      <Dialog
        open={open}
        onClose={onClose}
        title="Delete agent.py?"
        description="This can not be undone."
        actions={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="danger">Delete</Button>
          </>
        }
      />
    </>,
  );
  return onClose;
}

describe("Dialog", () => {
  it("starts Tab at either end after a tap", async () => {
    openedByTap();
    renderDialog();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
  });

  it("renders nothing while closed", () => {
    renderDialog(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is a labelled, described modal", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Delete agent.py?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("This can not be undone.");
  });

  it("moves focus to the first button when opened from the keyboard", () => {
    openedByKey();
    renderDialog();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("focuses the sheet itself when opened by a tap, so no item shows a focus ring", () => {
    openedByTap();
    renderDialog();
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("closes on Escape and on a tap outside", async () => {
    const onClose = renderDialog();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByTestId("dialog-scrim"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("keeps Tab inside the sheet", async () => {
    openedByKey();
    renderDialog();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Delete" })).toHaveFocus();
  });
});
