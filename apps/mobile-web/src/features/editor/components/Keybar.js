/**
 * Extra coding keys above the on-screen keyboard ([data-key] buttons in index.html).
 * Special keys run editor commands; every other key types its own text.
 */
import { $ } from "../../../shared/utils/dom.js";
import { INDENT, insert, outdent, undo } from "./CodeEditor.js";

const COMMANDS = {
  tab: () => insert(INDENT),
  outdent,
  undo,
};

export function initKeybar() {
  const keybar = $("keybar");
  // touchstart + preventDefault keeps the keyboard open and the focus in the textarea
  keybar.addEventListener("touchstart", onPress, { passive: false });
  keybar.addEventListener("mousedown", onPress);
}

function onPress(e) {
  const button = e.target.closest("[data-key]");
  if (!button) return;
  e.preventDefault();
  const { key } = button.dataset;
  if (Object.hasOwn(COMMANDS, key)) COMMANDS[key]();
  else insert(key);
}
