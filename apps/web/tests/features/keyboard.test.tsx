import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAG_STEP_PX, Keyboard, LONG_PRESS_MS, REPEAT_DELAY_MS, REPEAT_EVERY_MS } from "@/features/editor/keyboard/Keyboard";
import { LAYOUTS } from "@/features/editor/keyboard/layouts";
import { haptic } from "@/core/haptics";

vi.mock("@/core/haptics", () => ({ haptic: vi.fn() }));

describe("layouts", () => {
  it("can type every printable ASCII character without the phone keyboard", () => {
    const typable = new Set<string>(" ");
    for (const key of Object.values(LAYOUTS).flat(2)) {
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

  it("has the iPhone's rows: 10, 9, shift + 7, and digits on 123", () => {
    const texts = (row: { text?: string }[]) => row.flatMap((k) => (k.text ? [k.text] : [])).join("");
    expect(LAYOUTS.letters.slice(0, 3).map(texts)).toEqual(["qwertyuiop", "asdfghjkl", "zxcvbnm"]);
    expect(LAYOUTS.numbers.slice(0, 3).map(texts)).toEqual(["1234567890", "-/:;()$&@\"", ".,?!'"]);
    expect(texts(LAYOUTS.symbols[0])).toBe("[]{}#%^*+=");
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

  it("starts on the letters and types on tap", () => {
    const props = setup();
    expect(screen.getByRole("group", { name: "Letter keys" })).toBeInTheDocument();
    tap("q");
    tap("Enter");
    expect(props.onType).toHaveBeenCalledWith("q");
    expect(props.onAction).toHaveBeenCalledWith("enter");
  });

  it("ticks once when a key goes down, firmer for a long press, not on every repeat", () => {
    vi.mocked(haptic).mockClear();
    setup();
    fireEvent.pointerDown(key("q"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("q"));
    fireEvent.pointerDown(key("Smart backspace"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(REPEAT_DELAY_MS + REPEAT_EVERY_MS * 5));
    fireEvent.pointerUp(key("Smart backspace"));
    expect(vi.mocked(haptic).mock.calls).toEqual([[], ["firm"], []]);
  });

  it("keeps the focus where it is", () => {
    setup();
    const down = fireEvent.pointerDown(key("w"));
    expect(down).toBe(false);                          // default prevented
  });

  it("types the corner character on a long press", () => {
    const props = setup();
    fireEvent.pointerDown(key("q"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("q"));
    expect(props.onType).toHaveBeenCalledTimes(1);
    expect(props.onType).toHaveBeenCalledWith("1");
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

  it("shifts once or locks, and switches to 123, #+= and back to ABC", () => {
    const props = setup();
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

    tap("Numbers and punctuation");
    expect(screen.getByRole("group", { name: "Number keys" })).toBeInTheDocument();
    tap("(");
    tap("More symbols");
    expect(screen.getByRole("group", { name: "Symbol keys" })).toBeInTheDocument();
    tap("=");
    tap("Left");
    tap("Duplicate line");
    tap("Letters");
    expect(screen.getByRole("group", { name: "Letter keys" })).toBeInTheDocument();
    expect(props.onType.mock.calls.slice(4)).toEqual([["("], ["="]]);
    expect(props.onAction.mock.calls).toEqual([["left"], ["dup"]]);
  });

  it("indents on a tap of Tab and outdents on a long press", () => {
    const props = setup();
    tap("Indent");
    fireEvent.pointerDown(key("Indent"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("Indent"));
    expect(props.onAction.mock.calls).toEqual([["tab"], ["outdent"]]);
  });

  describe("on iOS Safari, which often ends a touch with pointercancel", () => {
    it("switches board as soon as 123 is touched, without waiting for the finger to lift", () => {
      setup();
      fireEvent.pointerDown(key("Numbers and punctuation"), { clientX: 0 });
      expect(screen.getByRole("group", { name: "Number keys" })).toBeInTheDocument();
    });

    it("ignores the echo click that lands on ABC after 123 swapped the board", () => {
      setup();
      const numbers = key("Numbers and punctuation");
      fireEvent.pointerDown(numbers, { clientX: 0 });
      fireEvent.pointerUp(numbers);
      fireEvent.click(key("Letters"));                 // same spot, new key
      expect(screen.getByRole("group", { name: "Number keys" })).toBeInTheDocument();
    });

    it("still types a long-press key whose touch was cancelled", () => {
      const props = setup();
      fireEvent.pointerDown(key("q"), { clientX: 0 });
      fireEvent.pointerCancel(key("q"));
      expect(props.onType.mock.calls).toEqual([["q"]]);
    });

    it("types only the corner character when a long press ends in a cancel", () => {
      const props = setup();
      fireEvent.pointerDown(key("q"), { clientX: 0 });
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
      fireEvent.pointerCancel(key("q"));
      expect(props.onType.mock.calls).toEqual([["1"]]);
    });

    it("finishes on the click when neither pointerup nor pointercancel came", () => {
      const props = setup();
      fireEvent.pointerDown(key("q"), { clientX: 0 });
      fireEvent.click(key("q"));
      expect(props.onType.mock.calls).toEqual([["q"]]);
    });

    it("never presses twice for one tap", () => {
      const props = setup();
      fireEvent.pointerDown(key("w"), { clientX: 0 });
      fireEvent.pointerUp(key("w"));
      fireEvent.click(key("w"));
      expect(props.onType.mock.calls).toEqual([["w"]]);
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
      key("w").dispatchEvent(touch);
      expect(touch.defaultPrevented).toBe(true);
    });
  });

  it("works from a screen reader or hardware keyboard (click only)", () => {
    const props = setup();
    fireEvent.click(key("Numbers and punctuation"));
    fireEvent.click(key("1"));
    expect(props.onType).toHaveBeenCalledWith("1");
  });

  describe("forgiving taps", () => {
    // Lay the keys out on a grid: 40x44 keys, 6px apart, rows 50px apart.
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (!this.dataset.key) return new DOMRect(0, 0, 0, 0);
        const row = this.parentElement!;
        const col = [...row.children].indexOf(this);
        const r = [...row.parentElement!.children].indexOf(row);
        return new DOMRect(col * 46, r * 50, 40, 44);
      });
    });
    afterEach(() => vi.restoreAllMocks());

    const touch = (x: number, y: number, pointerId = 1) => {
      const panel = screen.getByRole("group");
      fireEvent.pointerDown(panel, { clientX: x, clientY: y, pointerId });
      return () => fireEvent.pointerUp(panel, { pointerId });
    };

    it("sends a touch in the gap between keys to the nearest key", () => {
      const props = setup();
      touch(42, 22)();                                  // between q and w, nearer q
      touch(46 + 45, 22)();                             // between w and e, nearer e
      expect(props.onType.mock.calls).toEqual([["q"], ["e"]]);
    });

    it("makes a likely next letter easier to hit", () => {
      const props = { onType: vi.fn(), onAction: vi.fn(), onMoveCaret: vi.fn(), likelyNext: () => new Map([["q", 1]]) };
      render(<Keyboard {...props} />);
      touch(46 + 1, 22)();                              // the very edge of w, next to q
      touch(46 + 20, 22)();                             // the middle of w stays w
      expect(props.onType.mock.calls).toEqual([["q"], ["w"]]);
    });

    it("lets two thumbs overlap: lifting the first doesn't end the second", () => {
      const props = setup();
      const s = { x: 1 * 46 + 20, y: 50 + 22 };        // second letter row: a s d f
      const d = { x: 2 * 46 + 20, y: 50 + 22 };
      const liftFirst = touch(s.x, s.y, 1);
      const liftSecond = touch(d.x, d.y, 2);       // second thumb, first still down
      liftFirst();                                     // first thumb lifts late
      act(() => vi.advanceTimersByTime(LONG_PRESS_MS)); // the second becomes a long press
      liftSecond();
      expect(props.onType.mock.calls).toEqual([["s"], ["$"]]);
    });
  });

  it("has digits on a long press of the top letter row", () => {
    const props = setup();
    fireEvent.pointerDown(key("q"), { clientX: 0 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(key("q"));
    expect(props.onType).toHaveBeenCalledWith("1");
  });
});
