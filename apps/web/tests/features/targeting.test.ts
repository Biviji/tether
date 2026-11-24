import { describe, expect, it } from "vitest";
import { MAX_BOOST, pickKey } from "@/features/editor/keyboard/targeting";

// Two rows of 40x44 keys with 6px gaps: q w e / a s d.
const box = (col: number, row: number) => ({ left: col * 46, top: row * 50, width: 40, height: 44 });
const keys = (boosts: Record<string, number> = {}) =>
  ["qwe", "asd"].flatMap((row, r) => [...row].map((key, c) => ({ key, box: box(c, r), boost: boosts[key] })));

describe("which key a touch meant", () => {
  it("is the key under the finger", () => {
    expect(pickKey(20, 22, keys())).toBe("q");
    expect(pickKey(46 + 38, 50 + 2, keys())).toBe("s");
  });

  it("is the nearest key when the touch lands in a gap or past the edge", () => {
    expect(pickKey(42, 22, keys())).toBe("q");          // in the gap, nearer q
    expect(pickKey(45, 22, keys())).toBe("w");          // in the gap, nearer w
    expect(pickKey(66, 46, keys())).toBe("w");          // between the rows, nearer the top
    expect(pickKey(500, 70, keys())).toBe("d");         // far right of the panel
  });

  it("lets a likely next letter take touches on the edge of its neighbour", () => {
    const edgeOfW = 46 + 1;                                 // just inside w, next to q
    expect(pickKey(edgeOfW, 22, keys())).toBe("w");
    expect(pickKey(edgeOfW, 22, keys({ q: MAX_BOOST }))).toBe("q");
  });

  it("never lets a boost take the middle of another key", () => {
    expect(pickKey(46 + 20, 22, keys({ q: MAX_BOOST, e: MAX_BOOST }))).toBe("w");
    expect(pickKey(46 + 20, 22, keys({ q: 5 }))).toBe("w");      // capped
  });

  it("ignores keys that aren't laid out", () => {
    expect(pickKey(0, 0, [{ key: "x", box: { left: 0, top: 0, width: 0, height: 0 } }])).toBeNull();
  });
});
