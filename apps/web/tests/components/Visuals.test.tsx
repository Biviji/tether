import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GlassCard } from "@/components/GlassCard";
import { Logo, Wordmark } from "@/components/Logo";
import { Tile } from "@/components/Tile";

describe("Logo", () => {
  it("is an image named Tether", () => {
    render(<Logo />);
    expect(screen.getByRole("img", { name: "Tether" })).toHaveAttribute("data-state", "idle");
  });

  it("says it is busy while loading", () => {
    render(<Logo state="loading" label="Connecting" />);
    expect(screen.getByRole("img", { name: "Connecting" })).toHaveAttribute("aria-busy", "true");
  });

  it("can be decorative next to text that says the same", () => {
    const { container } = render(<Logo label="" state="error" />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("gives every logo its own gradient, so two on one screen don't clash", () => {
    const { container } = render(<><Logo /><Logo /></>);
    const ids = Array.from(container.querySelectorAll("linearGradient")).map((g) => g.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("has a wordmark for the header", () => {
    render(<Wordmark />);
    expect(screen.getByRole("img", { name: "Tether" })).toHaveAttribute("src", "/brand/wordmark.png");
  });
});

describe("Tile", () => {
  it("is decorative unless labelled", () => {
    const { container, rerender } = render(<Tile tone="green"><svg /></Tile>);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    rerender(<Tile tone="red" label="Error"><svg /></Tile>);
    expect(screen.getByRole("img", { name: "Error" })).toHaveAttribute("data-tone", "red");
  });
});

describe("GlassCard", () => {
  it("renders its title and content", () => {
    render(<GlassCard title="Finding your PC">This usually takes a few seconds.</GlassCard>);
    expect(screen.getByText("Finding your PC")).toBeInTheDocument();
    expect(screen.getByText("This usually takes a few seconds.")).toBeInTheDocument();
  });
});
