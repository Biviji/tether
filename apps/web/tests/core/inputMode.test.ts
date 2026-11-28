import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { lastInput } from "@/core/inputMode";

describe("input mode", () => {
  it("follows taps and hardware keys, and marks <html> for the focus rings", () => {
    fireEvent.pointerDown(document.body);
    expect(lastInput()).toBe("pointer");
    expect(document.documentElement.dataset.input).toBe("pointer");
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(lastInput()).toBe("key");
    expect(document.documentElement.dataset.input).toBe("key");
  });

  it("doesn't count typing into a field, which the phone's own keyboard does too, except Tab", () => {
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.pointerDown(field);
    fireEvent.keyDown(field, { key: "a" });
    expect(lastInput()).toBe("pointer");
    fireEvent.keyDown(field, { key: "Tab" });
    expect(lastInput()).toBe("key");
    field.remove();
  });
});
