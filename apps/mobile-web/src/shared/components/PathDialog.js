/**
 * The "enter a file path" dialog, shared by New file and Rename.
 * Replaces window.prompt(): it shows validation errors in place, pre-selects
 * the part of the path you're likely to change, and looks the same on every phone.
 * Markup: #path-dialog in index.html.
 */
import { $ } from "../utils/dom.js";
import { normalizePath, validatePath } from "../utils/paths.js";

const dialog = $("path-dialog");
const form = $("path-dialog-form");
const input = $("path-dialog-input");
const error = $("path-dialog-error");

function setError(message) {
  error.textContent = message;
  error.hidden = !message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

/** Close without a result (Cancel button). Escape does the same natively. */
export function cancelPathDialog() {
  dialog.close();
}

/**
 * Ask for a project-relative path.
 * Resolves to the cleaned-up path, or null if the user cancels.
 *
 * @param {object}  options
 * @param {string}  options.title
 * @param {string}  options.submitLabel
 * @param {string}  options.initial                pre-filled value
 * @param {[number, number]} [options.select]      text range to pre-select
 * @param {(path: string) => string} [options.validate]  extra check: error message, or ""
 * @returns {Promise<string | null>}
 */
export function askForPath({ title, submitLabel, initial, select, validate = () => "" }) {
  $("path-dialog-title").textContent = title;
  $("path-dialog-submit").textContent = submitLabel;
  input.value = initial;
  setError("");

  dialog.showModal();
  input.focus();
  const [start, end] = select ?? [initial.length, initial.length];
  input.setSelectionRange(start, end);

  return new Promise((resolve) => {
    const finish = (value) => {
      form.removeEventListener("submit", onSubmit);
      dialog.removeEventListener("close", onClose);
      if (dialog.open) dialog.close();
      resolve(value);
    };

    const onClose = () => finish(null);

    const onSubmit = (event) => {
      event.preventDefault();
      const path = normalizePath(input.value);
      const problem = validatePath(path) || validate(path);
      if (problem) {
        setError(problem);
        input.focus();
        return;
      }
      finish(path);
    };

    form.addEventListener("submit", onSubmit);
    dialog.addEventListener("close", onClose);
  });
}
