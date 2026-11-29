import { createStore } from "@/core/store/createStore";

/**
 * Which main view is showing. Client-side state instead of routes, so the static
 * export is a single index.html the agent can serve for any path.
 */
export const VIEWS = ["files", "edit", "git", "run"] as const;
export type View = (typeof VIEWS)[number];

/** Which way the last switch went along the bottom bar: the new view slides in from that side. */
export type Direction = "forward" | "back";

export const navigation = createStore<{ view: View; direction: Direction }>({ view: "files", direction: "forward" });

export function showView(view: View): void {
  const from = navigation.get().view;
  if (view === from) return;
  navigation.set({ view, direction: VIEWS.indexOf(view) > VIEWS.indexOf(from) ? "forward" : "back" });
}
