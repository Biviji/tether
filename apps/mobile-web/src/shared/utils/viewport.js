/**
 * Keep the layout above the iOS on-screen keyboard: size the app to the visual
 * viewport (exposed to CSS as --vh, see app/layout.css).
 */
export function fitToVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const fit = () => {
    document.documentElement.style.setProperty("--vh", `${viewport.height}px`);
    window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", fit);
  fit();
}
