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
