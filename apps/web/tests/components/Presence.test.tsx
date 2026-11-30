import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Presence } from "@/components/Presence";

/** jsdom runs no CSS animations; these stand in for the ones a browser would start. */
function fakeAnimation(iterations = 1) {
  let end!: () => void;
  const finished = new Promise<void>((resolve) => (end = resolve));
  return { animation: { finished, effect: { getTiming: () => ({ iterations }) } } as unknown as Animation, end };
}

function show(value: string | null) {
  return (
    <Presence value={value}>
      {(path) => <section aria-label="Diff">{path}</section>}
    </Presence>
  );
}

describe("Presence", () => {
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).getAnimations;
  });

  it("shows the value, and goes at once when nothing animates (reduced motion, tests)", () => {
    const { rerender } = render(show(null));
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
    rerender(show("a.py"));
    expect(screen.getByRole("region", { name: "Diff" })).toHaveTextContent("a.py");
    rerender(show(null));
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
  });

  it("stays, with the last value and no taps, until its leaving animation ends", async () => {
    const leave = fakeAnimation();
    Element.prototype.getAnimations = vi.fn(() => [leave.animation]);
    const { rerender, container } = render(show("a.py"));
    rerender(show(null));
    const diff = screen.getByRole("region", { name: "Diff", hidden: true });
    expect(diff).toHaveTextContent("a.py");
    expect(container.firstElementChild).toHaveAttribute("data-leaving");
    expect(container.firstElementChild).toHaveAttribute("inert");
    await act(async () => leave.end());
    expect(screen.queryByRole("region", { name: "Diff", hidden: true })).toBeNull();
  });

  it("comes back if shown again while leaving", async () => {
    const leave = fakeAnimation();
    Element.prototype.getAnimations = vi.fn(() => [leave.animation]);
    const { rerender, container } = render(show("a.py"));
    rerender(show(null));
    rerender(show("b.py"));
    await act(async () => leave.end());
    expect(screen.getByRole("region", { name: "Diff" })).toHaveTextContent("b.py");
    expect(container.firstElementChild).not.toHaveAttribute("data-leaving");
  });

  it("doesn't wait for a spinner that never ends", () => {
    Element.prototype.getAnimations = vi.fn(() => [fakeAnimation(Infinity).animation]);
    const { rerender } = render(show("a.py"));
    rerender(show(null));
    expect(screen.queryByRole("region", { name: "Diff", hidden: true })).toBeNull();
  });

  it("gives up waiting after a while", () => {
    vi.useFakeTimers();
    try {
      Element.prototype.getAnimations = vi.fn(() => [fakeAnimation().animation]);
      const { rerender } = render(show("a.py"));
      rerender(show(null));
      expect(screen.getByRole("region", { name: "Diff", hidden: true })).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.queryByRole("region", { name: "Diff", hidden: true })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
