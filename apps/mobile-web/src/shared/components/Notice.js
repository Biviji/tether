/** Replace the whole page with a message, e.g. when opened without a token. */
import { el } from "../utils/dom.js";

export function showNotice(message) {
  document.body.replaceChildren(el("h3", "notice", message));
}
