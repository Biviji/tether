/** The strip under the editor: cursor position on the left, sync state on the right. */
import { $ } from "../../../shared/utils/dom.js";

export function renderCursorPos(line, column) {
  $("cursor-pos").textContent = `Ln ${line}, Col ${column}`;
}

/**
 * @param {object} state
 * @param {string | null} state.path  open file, or null
 * @param {boolean} state.unsaved     edits the PC hasn't confirmed yet
 * @param {boolean} state.online
 */
export function renderSyncStatus({ path, unsaved, online }) {
  let text = "✓ on PC";
  if (!path) text = "—";
  else if (unsaved) text = online ? "saving…" : "offline — will sync";
  $("sync-state").textContent = text;
}
