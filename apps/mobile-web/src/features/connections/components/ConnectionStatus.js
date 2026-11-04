/** The "PC connected / offline" pill, shown in both headers ([data-conn] in index.html). */

/** @param {"ok" | "warn" | "bad"} status */
export function renderConnectionStatus(text, status) {
  for (const pill of document.querySelectorAll("[data-conn]")) {
    pill.textContent = text;
    pill.className = `pill pill--${status}`;
  }
}
