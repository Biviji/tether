import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { haptic, hapticsEnabled, resetHaptics, setHapticsEnabled } from "@/core/haptics";

describe("haptics", () => {
  const original = navigator.vibrate;
  beforeEach(() => {
    resetHaptics();
    window.localStorage.clear();
  });
  afterEach(() => {
    Object.defineProperty(navigator, "vibrate", { value: original, configurable: true, writable: true });
    resetHaptics();
  });

  const withVibrate = (fn: ((ms: number) => boolean) | undefined) =>
    Object.defineProperty(navigator, "vibrate", { value: fn, configurable: true, writable: true });

  it("vibrates briefly where the Vibration API exists (Android)", () => {
    const vibrate = vi.fn(() => true);
    withVibrate(vibrate);
    haptic();
    haptic("firm");
    expect(vibrate.mock.calls).toEqual([[8], [18]]);
  });

  it("flips a hidden native switch where it doesn't (iPhone), keeping the focus", () => {
    withVibrate(undefined);
    const code = document.createElement("textarea");
    document.body.append(code);
    code.focus();
    haptic();
    const input = document.querySelector<HTMLInputElement>("label > input[switch]");
    expect(input).not.toBeNull();
    expect(input!.type).toBe("checkbox");
    expect(input!.checked).toBe(true);
    haptic();
    expect(input!.checked).toBe(false);
    expect(document.querySelectorAll("input[switch]")).toHaveLength(1);   // reused, not piled up
    expect(code).toHaveFocus();
    code.remove();
  });

  it("can be turned off, and remembers that on the device", () => {
    const vibrate = vi.fn(() => true);
    withVibrate(vibrate);
    setHapticsEnabled(false);
    haptic();
    expect(vibrate).not.toHaveBeenCalled();
    resetHaptics();                                  // as after a reload
    expect(hapticsEnabled()).toBe(false);
    setHapticsEnabled(true);
    haptic();
    expect(vibrate).toHaveBeenCalledOnce();
  });
});
