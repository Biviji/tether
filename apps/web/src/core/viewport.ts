/**
 * Keep the app above the iOS on-screen keyboard: size it to the visual viewport, exposed
 * to CSS as --app-height. Ported from mobile-web/src/shared/utils/viewport.js.
 * Returns a function that stops listening.
 */
export function fitToVisualViewport(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  const fit = () => {
    document.documentElement.style.setProperty("--app-height", `${viewport.height}px`);
    window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", fit);
  fit();
  return () => {
    viewport.removeEventListener("resize", fit);
    document.documentElement.style.removeProperty("--app-height");
  };
}

/**
 * Tell CSS (data-ios-app on <html>) that this is iOS and the page was opened from the home
 * screen. navigator.standalone exists only there, and is true even without a manifest.
 */
export function markHomeScreenApp(): void {
  const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  document.documentElement.toggleAttribute("data-ios-app", ios);
}

/**
 * iOS Safari in a normal tab, where Add to Home Screen would install Tether. navigator.standalone
 * exists only on iOS: false in a tab, true once opened from the home screen.
 */
export function isIosBrowserTab(): boolean {
  if (typeof navigator === "undefined") return false;
  return (navigator as Navigator & { standalone?: boolean }).standalone === false;
}
