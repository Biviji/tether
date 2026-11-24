/**
 * The little "tick" you feel when typing on the phone's own keyboard.
 *
 * - Android (and any browser with the Vibration API): navigator.vibrate().
 * - iPhone: Safari has no Vibration API, but since iOS 18 toggling a native switch
 *   (<input type="checkbox" switch>) plays the system's light haptic. A hidden one is
 *   flipped on every key press. Older iOS versions simply feel nothing.
 *
 * Must be called from a user gesture (a pointer or touch handler). Off when the user
 * turns it off; the choice is kept on the device.
 */

export type HapticStrength = "light" | "firm";

const STORAGE_KEY = "tether.haptics";
const VIBRATE_MS: Record<HapticStrength, number> = { light: 8, firm: 18 };

let iosSwitch: HTMLLabelElement | null = null;
let enabled: boolean | null = null;

export function hapticsEnabled(): boolean {
  if (enabled === null) {
    try {
      enabled = window.localStorage.getItem(STORAGE_KEY) !== "off";
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setHapticsEnabled(on: boolean): void {
  enabled = on;
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // The choice lasts for this page only.
  }
}

function switchLabel(): HTMLLabelElement {
  if (iosSwitch?.isConnected) return iosSwitch;
  const label = document.createElement("label");
  label.setAttribute("aria-hidden", "true");
  label.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.tabIndex = -1;
  input.setAttribute("switch", "");
  label.append(input);
  document.body.append(label);
  iosSwitch = label;
  return label;
}

export function haptic(strength: HapticStrength = "light"): void {
  if (typeof window === "undefined" || !hapticsEnabled()) return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(VIBRATE_MS[strength]);
    return;
  }
  // iOS: flip the hidden switch, then hand the focus back so the caret stays in the code.
  const active = document.activeElement;
  switchLabel().click();
  if (active instanceof HTMLElement && document.activeElement !== active) active.focus({ preventScroll: true });
}

/** For tests. */
export function resetHaptics(): void {
  iosSwitch?.remove();
  iosSwitch = null;
  enabled = null;
}
