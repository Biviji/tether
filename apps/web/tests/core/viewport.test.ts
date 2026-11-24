import { afterEach, describe, expect, it } from "vitest";
import { markHomeScreenApp } from "@/core/viewport";

describe("home-screen app", () => {
  const set = (value: boolean | undefined) =>
    Object.defineProperty(navigator, "standalone", { value, configurable: true });
  afterEach(() => {
    set(undefined);
    document.documentElement.removeAttribute("data-ios-app");
  });

  it("is marked when iOS opened the page from the home screen", () => {
    set(true);
    markHomeScreenApp();
    expect(document.documentElement).toHaveAttribute("data-ios-app");
  });

  it("is not marked in a browser tab or on other systems", () => {
    for (const value of [false, undefined]) {
      set(value);
      markHomeScreenApp();
      expect(document.documentElement).not.toHaveAttribute("data-ios-app");
    }
  });
});
