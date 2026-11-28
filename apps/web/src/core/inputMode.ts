/**
 * Whether the last input was a tap or a hardware key, also on <html data-input>. Focus rings
 * are for keyboard users: iOS draws them on whatever gets the focus, tap or not, so the
 * app shows them only after a key (globals.css). Dialogs pick what to focus from it too.
 * A phone starts with taps, so "pointer" until a key is pressed.
 */
export type InputMode = "pointer" | "key";

let mode: InputMode = "pointer";

function set(next: InputMode) {
  mode = next;
  document.documentElement.dataset.input = next;
}

/** Typing into a field happens on the phone's own keyboard too; only Tab there means a keyboard user. */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  const editable = !!target && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA");
  return editable && event.key !== "Tab";
}

if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => set("pointer"), true);
  document.addEventListener("keydown", (event) => {
    if (!isTyping(event)) set("key");
  }, true);
}

export const lastInput = (): InputMode => mode;
