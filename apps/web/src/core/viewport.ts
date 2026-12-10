/**
 * Keep the app above the iOS on-screen keyboard: size it to the visual viewport, exposed
 * to CSS as --app-height. Ported from mobile-web/src/shared/utils/viewport.js.
 *
 * The page itself never scrolls, but iOS scrolls it anyway when a text field takes the
 * focus and the keyboard comes up (the Rename sheet's field, for one), which leaves the
 * app and its sheets partly off screen. So every scroll is put straight back.
 * Returns a function that stops listening.
 */
export function fitToVisualViewport(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  const fit = () => {
    document.documentElement.style.setProperty("--app-height", `${viewport.height}px`);
    window.scrollTo(0, 0);
  };
  const unscroll = () => {
    if (window.scrollY !== 0 || window.scrollX !== 0 || viewport.offsetTop !== 0) window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", unscroll);
  window.addEventListener("scroll", unscroll);
  fit();
  return () => {
    viewport.removeEventListener("resize", fit);
    viewport.removeEventListener("scroll", unscroll);
    window.removeEventListener("scroll", unscroll);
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
