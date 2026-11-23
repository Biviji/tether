import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Input } from "@/components/Input";

describe("Input", () => {
  it("is labelled, even when the label is hidden", () => {
    render(<Input label="File name" hideLabel />);
    expect(screen.getByRole("textbox", { name: "File name" })).toBeInTheDocument();
  });

  it("passes typing through", async () => {
    const onChange = vi.fn();
    render(<Input label="File name" onChange={onChange} />);
    await userEvent.type(screen.getByRole("textbox"), "main.py");
    expect(onChange).toHaveBeenCalledTimes(7);
    expect(screen.getByRole("textbox")).toHaveValue("main.py");
  });

  it("marks itself invalid and announces the error", () => {
    render(<Input label="File name" error="That name is taken" />);
    const box = screen.getByRole("textbox");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("That name is taken");
    expect(screen.getByRole("alert")).toHaveTextContent("That name is taken");
  });

  it("turns off autocorrect, which mangles file names and code", () => {
    render(<Input label="Path" />);
    const box = screen.getByRole("textbox");
    expect(box).toHaveAttribute("autocapitalize", "off");
    expect(box).toHaveAttribute("spellcheck", "false");
  });
});
