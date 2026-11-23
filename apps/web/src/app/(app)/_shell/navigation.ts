import { createStore } from "@/core/store/createStore";

/**
 * Which main view is showing. Client-side state instead of routes, so the static
 * export is a single index.html the agent can serve for any path.
 */
export const VIEWS = ["files", "edit", "git", "run"] as const;
export type View = (typeof VIEWS)[number];

export const navigation = createStore<{ view: View }>({ view: "files" });

export function showView(view: View): void {
  navigation.set({ view });
}
