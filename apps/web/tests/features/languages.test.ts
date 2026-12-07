import { describe, expect, it } from "vitest";
import { languageFor } from "@/features/editor/codemirror/setup";

describe("languageFor", () => {
  it("highlights C and C++ files and their headers", () => {
    for (const path of ["main.cpp", "lib.c", "util.h", "a.cc", "b.cxx", "x.hpp", "y.hh", "z.hxx", "SRC/MAIN.CPP"]) {
      expect(languageFor(path)?.language.name, path).toBe("cpp");
    }
  });

  it("keeps the other languages and plain text", () => {
    expect(languageFor("a.py")?.language.name).toBe("python");
    expect(languageFor("notes.txt")).toBeNull();
    expect(languageFor(null)).toBeNull();
  });
});
