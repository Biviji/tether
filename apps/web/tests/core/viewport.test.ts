import { afterEach, describe, expect, it, vi } from "vitest";
import { fitToVisualViewport, markHomeScreenApp } from "@/core/viewport";

describe("fitting the visual viewport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("sizes the app to it and puts back a scroll that iOS makes for a focused field", () => {
    const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);                    // jsdom has none
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const stop = fitToVisualViewport();
    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("500px");
    scrollTo.mockClear();

    viewport.offsetTop = 0;
    viewport.dispatchEvent(new Event("scroll"));
    expect(scrollTo).not.toHaveBeenCalled();            // nothing moved: leave it alone

    viewport.offsetTop = 240;                           // the Rename field took the focus
    viewport.dispatchEvent(new Event("scroll"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    stop();
    scrollTo.mockClear();
    viewport.dispatchEvent(new Event("scroll"));
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("");
  });
});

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
