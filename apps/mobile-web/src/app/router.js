/**
 * Switches between the app's screens. Each view is a <section class="view">
 * in index.html; adding a screen (git, terminal, settings) = add its id here.
 */
import { $ } from "../shared/utils/dom.js";

export const VIEWS = Object.freeze({
  files: "view-files",
  editor: "view-editor",
});

export function showView(name) {
  for (const [key, id] of Object.entries(VIEWS)) $(id).hidden = key !== name;
}
