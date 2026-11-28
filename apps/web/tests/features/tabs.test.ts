import { describe, expect, it } from "vitest";
import { MAX_TABS, createTabsStore } from "@/features/editor/tabs";

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [["tether.tabs", initial]]);
  return { data, storage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } };
}

describe("tabs store", () => {
  it("opens new tabs after the current one, once each", () => {
    const tabs = createTabsStore(null);
    tabs.open("a", null);
    tabs.open("b", "a");
    tabs.open("c", "a");
    tabs.open("b", "c");
    expect(tabs.store.get().paths).toEqual(["a", "c", "b"]);
  });

  it("closing returns the neighbour to show", () => {
    const tabs = createTabsStore(null);
    ["a", "b", "c"].forEach((p) => tabs.open(p, null));
    expect(tabs.close("b")).toBe("c");
    expect(tabs.close("c")).toBe("a");
    expect(tabs.close("missing")).toBeNull();
    expect(tabs.close("a")).toBeNull();
  });

  it("drops the oldest tab beyond the limit, never the current or new one", () => {
    const tabs = createTabsStore(null);
    for (let i = 0; i < MAX_TABS; i++) tabs.open(`f${i}`, null);
    tabs.open("new", "f0");
    expect(tabs.store.get().paths).toHaveLength(MAX_TABS);
    expect(tabs.store.get().paths.slice(0, 3)).toEqual(["f0", "new", "f2"]);
  });

  it("moves the preview with a rename and merges duplicate names", () => {
    const tabs = createTabsStore(null);
    tabs.open("a", null);
    tabs.open("b", "a");
    tabs.remember("a", "text");
    tabs.remember("not-a-tab", "x");
    tabs.rename("a", "b");
    expect(tabs.store.get()).toEqual({ paths: ["b"], previews: { b: "text" } });
  });

  it("keeps the list on the device and ignores anything broken there", () => {
    const { data, storage } = memory();
    createTabsStore(storage).open("a.py", null);
    expect(createTabsStore(storage).store.get().paths).toEqual(["a.py"]);

    for (const broken of ["not json", "{}", JSON.stringify([1, "x.py", null])]) {
      data.set("tether.tabs", broken);
      expect(createTabsStore(storage).store.get().paths).toEqual(broken.includes("x.py") ? ["x.py"] : []);
    }
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    const tabs = createTabsStore(throwing);
    tabs.open("a", null);
    expect(tabs.store.get().paths).toEqual(["a"]);
  });

  it("forgets tabs of files that are gone, with their previews", () => {
    const tabs = createTabsStore(memory().storage);
    tabs.open("a.py", null);
    tabs.open("b.py", "a.py");
    tabs.remember("b.py", "x = 1");
    tabs.keepOnly(["a.py"]);
    expect(tabs.store.get().paths).toEqual(["a.py"]);
    expect(tabs.store.get().previews).toEqual({});
  });

  it("ignores previews and renames for files that aren't tabs", () => {
    const tabs = createTabsStore(memory().storage);
    tabs.open("a.py", null);
    tabs.remember("z.py", "text");
    tabs.rename("z.py", "y.py");
    expect(tabs.store.get()).toEqual({ paths: ["a.py"], previews: {} });
  });
});
