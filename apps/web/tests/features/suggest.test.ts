import { describe, expect, it } from "vitest";
import { completion, correction, editDistance, nextLetters, suggest, vocabulary, wordAt } from "@/features/editor/suggest";

const CODE = `class Solution:
    def twoSum(self, nums, target):
        seen = {}
        for i, n in enumerate(nums):
            if target - n in seen:
                return [seen[target - n], i]
            seen[n] = i
`;

/** Words known when typing `prefix` at the end of CODE. */
function at(prefix: string, path = "two_sum.py") {
  const text = CODE + prefix;
  const word = wordAt(text, text.length);
  return { prefix: word.prefix, words: vocabulary(text, path, word) };
}

describe("word completion", () => {
  it("finds the word being typed, also in the middle of a name", () => {
    expect(wordAt("x = tar", 7)).toEqual({ start: 4, end: 7, prefix: "tar" });
    expect(wordAt("target", 3)).toEqual({ start: 0, end: 6, prefix: "tar" });
    expect(wordAt("foo(", 4).prefix).toBe("");
    expect(wordAt("x = 12", 6).prefix).toBe("");          // numbers are not names
  });

  it("offers names from the file, most used first, without the word itself", () => {
    const { prefix, words } = at("se");
    expect(suggest(prefix, words)).toEqual(["seen", "self", "set"]);
    expect(suggest("seen", words)).not.toContain("seen");
  });

  it("offers the language's keywords too", () => {
    const { prefix, words } = at("ret");
    expect(suggest(prefix, words)[0]).toBe("return");
    const ts = vocabulary("", "app.ts");
    expect(suggest("cons", ts).slice(0, 2)).toEqual(["const", "console"]);
    expect(suggest("ret", vocabulary("", "notes.txt"))).toEqual([]);
  });

  it("ignores case when nothing matches exactly, then fills up with near misses", () => {
    const { prefix, words } = at("sol");
    expect(suggest(prefix, words)).toEqual(["Solution", "self", "sorted"]);
  });

  it("forgives a slip of the finger", () => {
    expect(suggest(at("retrun").prefix, at("retrun").words)).toContain("return");      // swapped
    expect(suggest(at("enumr").prefix, at("enumr").words)).toContain("enumerate");     // wrong key
    expect(suggest(at("taget").prefix, at("taget").words)).toContain("target");        // missed one
    expect(suggest("xq", at("").words)).toEqual([]);                                  // too short to guess
  });

  it("counts a swap of two letters as one slip", () => {
    expect(editDistance("retrun", "return")).toBe(1);
    expect(editDistance("abc", "abc")).toBe(0);
    expect(editDistance("kitten", "sitting")).toBe(3);
  });

  it("knows which letters are likely next", () => {
    const { prefix, words } = at("ta");
    const odds = nextLetters(prefix, words);
    expect(odds.get("r")).toBeCloseTo(1);                  // only "target" starts with "ta"
    const s = nextLetters("se", at("").words);
    expect(s.get("e")).toBeGreaterThan(s.get("l") ?? 0);   // seen is used more than self
    expect(nextLetters("zz", at("").words).size).toBe(0);
  });

  it("adds a space after keywords that always take one", () => {
    expect(completion("def", "a.py", "")).toBe("def ");
    expect(completion("def", "a.py", " ")).toBe("def");
    expect(completion("seen", "a.py", "")).toBe("seen");
    expect(completion("const", "a.ts", "\n")).toBe("const ");
  });
});

describe("autocorrect", () => {
  const js = vocabulary("const total = count + 1\nconst num = 2\n", "a.js");

  it("fixes a slip in a known name or keyword", () => {
    expect(correction("fnction", js)).toBe("function");        // a missing letter
    expect(correction("retrun", js)).toBe("return");           // two letters swapped
    expect(correction("totel", js)).toBe("total");             // a wrong letter
    expect(correction("cuont", js)).toBe("count");
  });

  it("leaves alone what is known, short, new or only differently cased", () => {
    expect(correction("total", js)).toBeNull();                // already right
    expect(correction("cnt", js)).toBeNull();                  // too short to judge
    expect(correction("nums", js)).toBeNull();                 // a new name made from num
    expect(correction("totals", js)).toBeNull();
    expect(correction("Total", js)).toBeNull();                // case is the coder's choice
    expect(correction("ftotal", js)).toBeNull();               // first letter differs
    expect(correction("banana", js)).toBeNull();               // nothing close
  });
});
