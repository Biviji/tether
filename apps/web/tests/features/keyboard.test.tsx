import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAG_STEP_PX, Keyboard, LONG_PRESS_MS, REPEAT_DELAY_MS, REPEAT_EVERY_MS } from "@/features/editor/keyboard/Keyboard";
import { CODE_LAYOUT, LETTERS_LAYOUT } from "@/features/editor/keyboard/layouts";

describe("layouts", () => {
  it("can type every printable ASCII character without the phone keyboard", () => {
    const typable = new Set<string>(" ");
    for (const key of [...CODE_LAYOUT, ...LETTERS_LAYOUT].flat()) {
      if (key.text) {
        typable.add(key.text);
        typable.add(key.text.toUpperCase());     // Shift
      }
      if (key.alt) typable.add(key.alt);
    }
    const missing = [];
    for (let c = 33; c < 127; c++) if (!typable.has(String.fromCharCode(c))) missing.push(String.fromCharCode(c));
    expect(missing).toEqual([]);
  });
});

describe("Keyboard", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const props = { onType: vi.fn(), onAction: vi.fn(), onMoveCaret: vi.fn() };
    render(<Keyboard {...props} />);
    return props;
  }
  const key = (name: string) => screen.getByRole("button", { name });
  const tap = (name: string) => {
    fireEvent.pointerDown(key(name), { clientX: 0 });
    fireEvent.pointerUp(key(name));
  };

  it("starts on the code keys and types on tap", () => {
    const props = setup();
    expect(screen.getByRole("group", { name: "Code keys" })).toBeInTheDocument();
    tap("(");
    tap("Enter");
    expect(props.onType).toHaveBeenCalledWith("(");
    expect(props.onAction).toHaveBeenCalledWith("enter");
  });

  it("keeps the focus where it is", () => {
    setup();
    const down = fireEvent.pointerDown(key("("));
    expect(down).toBe(false);                          // default prevented
  });

  it("types the corner character on a long press", () => {
    const props = setup();
    fireEvent.pointerDown(key("="), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("="));
    expect(props.onType).toHaveBeenCalledTimes(1);
    expect(props.onType).toHaveBeenCalledWith("+");
  });

  it("repeats backspace while held", () => {
    const props = setup();
    fireEvent.pointerDown(key("Smart backspace"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_EVERY_MS * 3));
    fireEvent.pointerUp(key("Smart backspace"));
    expect(props.onAction).toHaveBeenCalledTimes(4);
    act(() => vi.advanceTimersByTime(1000));
    expect(props.onAction).toHaveBeenCalledTimes(4);
  });

  it("types a space on tap and moves the caret on drag", () => {
    const props = setup();
    const space = key("Space, drag to move the cursor");
    fireEvent.pointerDown(space, { clientX: 100 });
    fireEvent.pointerUp(space);
    expect(props.onType).toHaveBeenCalledWith(" ");

    fireEvent.pointerDown(space, { clientX: 100 });
    fireEvent.pointerMove(space, { clientX: 100 + DRAG_STEP_PX * 3 });
    fireEvent.pointerMove(space, { clientX: 100 + DRAG_STEP_PX * 1 });
    fireEvent.pointerUp(space);
    expect(props.onMoveCaret.mock.calls).toEqual([[3], [-2]]);
    expect(props.onType).toHaveBeenCalledTimes(1);     // the drag typed nothing
  });

  it("switches to letters, shifts once or locks, and back to code", () => {
    const props = setup();
    tap("Letters");
    expect(screen.getByRole("group", { name: "Letter keys" })).toBeInTheDocument();
    tap("Shift");
    expect(key("Shift")).toHaveAttribute("aria-pressed", "true");
    tap("A");
    tap("b");
    expect(props.onType.mock.calls).toEqual([["A"], ["b"]]);

    tap("Shift");
    tap("Shift");                                      // double tap: caps lock
    tap("X");
    tap("Y");
    expect(props.onType.mock.calls.slice(2)).toEqual([["X"], ["Y"]]);

    tap("Code keys");
    expect(screen.getByRole("group", { name: "Code keys" })).toBeInTheDocument();
  });

  it("has digits on a long press of the top letter row", () => {
    const props = setup();
    tap("Letters");
    fireEvent.pointerDown(key("q"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("q"));
    expect(props.onType).toHaveBeenCalledWith("1");
  });
});
