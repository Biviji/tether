import { describe, expect, it } from "vitest";
import { describeFailure, findFailure, projectFile } from "@/features/run/errors";

const FILES = ["leetcode/broken.py", "leetcode/two_sum.py", "tests/test_two_sum.py", "web/index.js", "broken.py"];

describe("projectFile", () => {
  it("finds the project file a printed path ends with, the longest one", () => {
    expect(projectFile("C:\\Users\\me\\proj\\leetcode\\broken.py", FILES)).toBe("leetcode/broken.py");
    expect(projectFile("/home/me/proj/broken.py", FILES)).toBe("broken.py");
    expect(projectFile("leetcode/two_sum.py", FILES)).toBe("leetcode/two_sum.py");
    expect(projectFile("D:\\PROJ\\LEETCODE\\BROKEN.PY", FILES)).toBe("leetcode/broken.py");
    expect(projectFile("file:///home/me/proj/web/index.js", FILES)).toBe("web/index.js");
  });

  it("doesn't match half a name or a file outside the project", () => {
    expect(projectFile("/home/me/proj/unbroken.py", FILES)).toBeNull();
    expect(projectFile("C:\\Python313\\Lib\\json\\decoder.py", FILES)).toBeNull();
  });
});

describe("findFailure", () => {
  it("reads a Python traceback: the innermost project frame and the error", () => {
    const output = [
      "handling a message",
      "Traceback (most recent call last):",
      '  File "C:\\proj\\leetcode\\broken.py", line 6, in <module>',
      '    handle({"type": "ping"})',
      "    ~~~~~~^^^^^^^^^^^^^^^^^^",
      '  File "C:\\proj\\leetcode\\broken.py", line 2, in handle',
      '    data = msg["text"].strip()',
      "           ~~~^^^^^^^^",
      "KeyError: 'text'",
      "",
    ].join("\r\n");
    const failure = findFailure(output, FILES)!;
    expect(failure).toMatchObject({ error: "KeyError", path: "leetcode/broken.py", line: 2 });
    expect(failure.excerpt.split("\n")[0]).toBe("Traceback (most recent call last):");
    expect(failure.excerpt.split("\n").at(-1)).toBe("KeyError: 'text'");
    expect(describeFailure(failure)).toBe("KeyError in broken.py, line 2.");
  });

  it("points at the project's code, not the library that raised", () => {
    const output = [
      "Traceback (most recent call last):",
      '  File "/p/leetcode/two_sum.py", line 9, in <module>',
      "    json.loads(text)",
      '  File "/usr/lib/python3.13/json/__init__.py", line 346, in loads',
      "    return _default_decoder.decode(s)",
      "json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)",
    ].join("\n");
    expect(findFailure(output, FILES)).toMatchObject({ error: "JSONDecodeError", path: "leetcode/two_sum.py", line: 9 });
  });

  it("uses the last traceback when one led to another", () => {
    const output = [
      "Traceback (most recent call last):",
      '  File "/p/leetcode/two_sum.py", line 3, in <module>',
      "KeyError: 'a'",
      "",
      "During handling of the above exception, another exception occurred:",
      "",
      "Traceback (most recent call last):",
      '  File "/p/leetcode/two_sum.py", line 5, in <module>',
      "ValueError: bad",
    ].join("\n");
    const failure = findFailure(output, FILES)!;
    expect(failure).toMatchObject({ error: "ValueError", line: 5 });
    expect(failure.excerpt).not.toContain("KeyError");
  });

  it("reads a syntax error, which has no traceback", () => {
    const output = ['  File "/p/leetcode/two_sum.py", line 4', "    print(", "         ^", "SyntaxError: '(' was never closed"].join("\n");
    expect(findFailure(output, FILES)).toMatchObject({ error: "SyntaxError", path: "leetcode/two_sum.py", line: 4 });
  });

  it("reads pytest's failure line", () => {
    const output = [
      "F.                                                                       [100%]",
      "=================================== FAILURES ===================================",
      "________________________________ test_two_sum _________________________________",
      "    def test_two_sum():",
      ">       assert two_sum([2, 7], 9) == [1, 0]",
      "E       assert [0, 1] == [1, 0]",
      "",
      "tests/test_two_sum.py:12: AssertionError",
      "1 failed, 1 passed in 0.03s",
    ].join("\n");
    const failure = findFailure(output, FILES)!;
    expect(failure).toMatchObject({ error: "AssertionError", path: "tests/test_two_sum.py", line: 12 });
    expect(failure.excerpt.startsWith("____")).toBe(true);
  });

  it("reads Node's uncaught error", () => {
    const output = [
      "C:\\proj\\web\\index.js:3",
      "  thing.go();",
      "        ^",
      "",
      "TypeError: thing.go is not a function",
      "    at Object.<anonymous> (C:\\proj\\web\\index.js:3:9)",
    ].join("\n");
    expect(findFailure(output, FILES)).toMatchObject({ error: "TypeError", path: "web/index.js", line: 3 });
  });

  it("ignores colour codes, and finds nothing in ordinary output", () => {
    expect(findFailure("\x1b[31mTraceback (most recent call last):\x1b[0m\n  File \"/p/broken.py\", line 1\nNameError: x", FILES))
      .toMatchObject({ error: "NameError", path: "broken.py" });
    expect(findFailure("all good\n", FILES)).toBeNull();
  });
});
