/** Tiny DOM helpers shared by every component. */

export const $ = (id) => document.getElementById(id);

/** Create an element with a class and optional text. */
export function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
