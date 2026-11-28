import { describe, expect, it } from "vitest";
import { baseName, dirName, extension, nameStemRange, normalizePath, validatePath, withExtension } from "@/core/paths";

// Ported from apps/mobile-web/tests/paths.test.js.
describe("path helpers", () => {
  it("baseName and dirName", () => {
    expect(baseName("src/app/main.js")).toBe("main.js");
    expect(baseName("main.js")).toBe("main.js");
    expect(dirName("src/app/main.js")).toBe("src/app");
    expect(dirName("main.js")).toBe("");
  });

  it("normalizePath tidies what people type", () => {
    expect(normalizePath("  src\\app//main.js ")).toBe("src/app/main.js");
    expect(normalizePath("///a.py")).toBe("a.py");
  });

  it("validatePath", () => {
    expect(validatePath("src/a.py")).toBe("");
    expect(validatePath("")).toMatch(/Enter/);
    expect(validatePath("src/")).toMatch(/file name/);
    expect(validatePath("../a.py")).toMatch(/inside the project/);
    expect(validatePath("src/./a.py")).toMatch(/inside the project/);
    expect(validatePath("src/.env")).toBe("");     // dotfiles are fine, only . and .. segments aren't
  });

  it("nameStemRange selects the name without its extension", () => {
    expect(nameStemRange("src/main.py")).toEqual([4, 8]);
    expect(nameStemRange("Makefile")).toEqual([0, 8]);
    expect(nameStemRange("src/.env")).toEqual([4, 8]);   // a leading dot is part of the name
    expect(nameStemRange("a.tar.gz")).toEqual([0, 5]);
  });

  it("extension is lower case without the dot", () => {
    expect(extension("src/Main.PY")).toBe("py");
    expect(extension("Makefile")).toBe("");
    expect(extension("a.tar.gz")).toBe("gz");
    expect(extension("dir.v2/README")).toBe("");
  });

  it("swaps the extension and puts the caret at the end of the name", () => {
    expect(withExtension("leetcode/", "py")).toEqual(["leetcode/.py", 9]);
    expect(withExtension("leetcode/two_sum", "py")).toEqual(["leetcode/two_sum.py", 16]);
    expect(withExtension("src/main.js", "ts")).toEqual(["src/main.ts", 8]);
    expect(withExtension("a.tar.gz", "zip")).toEqual(["a.tar.zip", 5]);
    expect(withExtension("leetcode/.py", "json")).toEqual(["leetcode/.json", 9]);
    expect(withExtension("", "md")).toEqual([".md", 0]);
  });
});
