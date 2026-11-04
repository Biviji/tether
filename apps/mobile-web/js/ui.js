/**
 * Small UI helpers shared by every module: DOM lookup, toast, view switching,
 * connection pill and viewport fitting. No app state lives here.
 */

export const $ = (id) => document.getElementById(id);

/* ---------- Paths ---------- */
export const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
export const dirName = (path) => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};

/** Tidy a typed path: trim, "\" -> "/", no doubled or leading slashes. */
export const normalizePath = (raw) =>
  raw.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+/, "");

/** Returns an error message, or "" if the path can be used. */
export function validatePath(path) {
  if (!path) return "Enter a file path.";
  if (path.endsWith("/")) return "Add a file name after the folder.";
  if (path.split("/").some((part) => part === "." || part === "..")) {
    return "Use a path inside the project, without . or .. parts.";
  }
  return "";
}

/* ---------- Toast ---------- */
const TOAST_MS = 1800;
const TOAST_ERROR_MS = 4000;
let toastTimer = null;

export function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.className = "toast toast--visible" + (isError ? " toast--error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, isError ? TOAST_ERROR_MS : TOAST_MS);
}

/* ---------- Views ---------- */
const VIEWS = ["view-files", "view-editor"];

export function showView(id) {
  for (const view of VIEWS) $(view).hidden = view !== id;
}

/* ---------- Connection pill (shown in both headers) ---------- */
export function setConnection(text, status /* "ok" | "warn" | "bad" */) {
  for (const pill of document.querySelectorAll("[data-conn]")) {
    pill.textContent = text;
    pill.className = `pill pill--${status}`;
  }
}

/* ---------- Keep the layout above the iOS keyboard ---------- */
export function fitToVisualViewport() {
  if (!window.visualViewport) return;
  const fit = () => {
    document.documentElement.style.setProperty("--vh", `${visualViewport.height}px`);
    window.scrollTo(0, 0);
  };
  visualViewport.addEventListener("resize", fit);
  fit();
}

/* ---------- Full-page message ---------- */
export function showNotice(message) {
  const h = document.createElement("h3");
  h.className = "notice";
  h.textContent = message;
  document.body.replaceChildren(h);
}
