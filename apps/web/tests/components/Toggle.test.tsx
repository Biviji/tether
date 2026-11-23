import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Toggle } from "@/components/Toggle";

function Controlled({ initial = false }: { initial?: boolean }) {
  const [on, setOn] = useState(initial);
  return <Toggle label="Wrap lines" checked={on} onChange={setOn} />;
}

describe("Toggle", () => {
  it("is a switch that reports its state", () => {
    render(<Toggle label="Wrap lines" checked onChange={() => {}} />);
    expect(screen.getByRole("switch", { name: "Wrap lines" })).toHaveAttribute("aria-checked", "true");
  });

  it("flips on click and with the keyboard", async () => {
    render(<Controlled />);
    const toggle = screen.getByRole("switch");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    toggle.focus();
    await userEvent.keyboard(" ");
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("asks for the opposite value instead of toggling itself", async () => {
    const onChange = vi.fn();
    render(<Toggle label="x" checked={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("ignores input while disabled", async () => {
    const onChange = vi.fn();
    render(<Toggle label="x" checked={false} onChange={onChange} disabled />);
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
