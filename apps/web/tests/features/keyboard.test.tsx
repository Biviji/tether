import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAG_STEP_PX, Keyboard, LONG_PRESS_MS, REPEAT_DELAY_MS, REPEAT_EVERY_MS } from "@/features/editor/keyboard/Keyboard";
import { CODE_LAYOUT, LETTERS_LAYOUT } from "@/features/editor/keyboard/layouts";
import { haptic } from "@/core/haptics";

vi.mock("@/core/haptics", () => ({ haptic: vi.fn() }));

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
    const el = key(name);                 // the same element: Abc swaps the layout on touch-down
    fireEvent.pointerDown(el, { clientX: 0 });
    fireEvent.pointerUp(el);
  };

  it("starts on the code keys and types on tap", () => {
    const props = setup();
    expect(screen.getByRole("group", { name: "Code keys" })).toBeInTheDocument();
    tap("(");
    tap("Enter");
    expect(props.onType).toHaveBeenCalledWith("(");
    expect(props.onAction).toHaveBeenCalledWith("enter");
  });

  it("ticks once when a key goes down, firmer for a long press, not on every repeat", () => {
    vi.mocked(haptic).mockClear();
    setup();
    fireEvent.pointerDown(key("="), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("="));
    fireEvent.pointerDown(key("Smart backspace"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_EVERY_MS * 5));
    fireEvent.pointerUp(key("Smart backspace"));
    expect(vi.mocked(haptic).mock.calls).toEqual([[], ["firm"], []]);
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

  describe("on iOS Safari, which often ends a touch with pointercancel", () => {
    it("switches layout as soon as Abc is touched, without waiting for the finger to lift", () => {
      setup();
      fireEvent.pointerDown(key("Letters"), { clientX: 0 });
      expect(screen.getByRole("group", { name: "Letter keys" })).toBeInTheDocument();
    });

    it("ignores the echo click that lands on Code after Abc swapped the layout", () => {
      setup();
      const abc = key("Letters");
      fireEvent.pointerDown(abc, { clientX: 0 });
      fireEvent.pointerUp(abc);
      fireEvent.click(key("Code keys"));               // same spot, new key
      expect(screen.getByRole("group", { name: "Letter keys" })).toBeInTheDocument();
    });

    it("still types a long-press key whose touch was cancelled", () => {
      const props = setup();
      fireEvent.pointerDown(key("="), { clientX: 0 });
      fireEvent.pointerCancel(key("="));
      expect(props.onType.mock.calls).toEqual([["="]]);
    });

    it("types only the corner character when a long press ends in a cancel", () => {
      const props = setup();
      fireEvent.pointerDown(key("="), { clientX: 0 });
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
      fireEvent.pointerCancel(key("="));
      expect(props.onType.mock.calls).toEqual([["+"]]);
    });

    it("finishes on the click when neither pointerup nor pointercancel came", () => {
      const props = setup();
      fireEvent.pointerDown(key("="), { clientX: 0 });
      fireEvent.click(key("="));
      expect(props.onType.mock.calls).toEqual([["="]]);
    });

    it("never presses twice for one tap", () => {
      const props = setup();
      fireEvent.pointerDown(key("("), { clientX: 0 });
      fireEvent.pointerUp(key("("));
      fireEvent.click(key("("));
      expect(props.onType.mock.calls).toEqual([["("]]);
    });

    it("stops a held backspace when its touch is cancelled", () => {
      const props = setup();
      fireEvent.pointerDown(key("Smart backspace"), { clientX: 0 });
      fireEvent.pointerCancel(key("Smart backspace"));
      act(() => vi.advanceTimersByTime(2000));
      expect(props.onAction).toHaveBeenCalledTimes(1);
    });

    it("keeps the native touch from reaching the browser", () => {
      setup();
      const touch = new Event("touchstart", { bubbles: true, cancelable: true });
      key("(").dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
    });
  });

  it("works from a screen reader or hardware keyboard (click only)", () => {
    const props = setup();
    fireEvent.click(key("Letters"));
    fireEvent.click(key("q"));
    expect(props.onType).toHaveBeenCalledWith("q");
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
