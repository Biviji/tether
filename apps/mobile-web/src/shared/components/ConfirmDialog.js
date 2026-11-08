/**
 * A yes/no dialog for destructive actions (Delete). Replaces window.confirm(),
 * which blocks the page and looks different on every phone.
 * Markup: #confirm-dialog in index.html; styles come from PathDialog.css (.dialog).
 */
import { $ } from "../utils/dom.js";

const dialog = $("confirm-dialog");
const form = $("confirm-dialog-form");

/** Close without confirming (Cancel button). Escape does the same natively. */
export function cancelConfirmDialog() {
  dialog.close();
}

/**
 * Ask the user to confirm. Resolves to true on confirm, false on cancel.
 *
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.message
 * @param {string} options.confirmLabel
 * @returns {Promise<boolean>}
 */
export function askToConfirm({ title, message, confirmLabel }) {
  $("confirm-dialog-title").textContent = title;
  $("confirm-dialog-message").textContent = message;
  $("confirm-dialog-submit").textContent = confirmLabel;

  dialog.showModal();
  $("confirm-dialog-cancel").focus(); // the safe choice has focus

  return new Promise((resolve) => {
    const finish = (value) => {
      form.removeEventListener("submit", onSubmit);
      dialog.removeEventListener("close", onClose);
      if (dialog.open) dialog.close();
      resolve(value);
    };

    const onClose = () => finish(false);

    const onSubmit = (event) => {
      event.preventDefault();
      finish(true);
    };

    form.addEventListener("submit", onSubmit);
    dialog.addEventListener("close", onClose);
  });
}
