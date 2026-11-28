import { describe, expect, it } from "vitest";
import { matchFiles } from "@/core/search/files";

const FILES = ["README.md", "apps/agent/main.py", "apps/agent/ws_router.py", "leetcode/two_sum.py", "src/ws.ts"];

describe("file name search", () => {
  it("puts names starting with the query first, then other name hits, then path hits", () => {
    expect(matchFiles(FILES, "ws").map((m) => m.path)).toEqual(["apps/agent/ws_router.py", "src/ws.ts"]);
    expect(matchFiles(FILES, "a").map((m) => m.path)).toEqual(["README.md", "apps/agent/main.py", "apps/agent/ws_router.py"]);
    expect(matchFiles(["b/main.py", "a/math.ts"], "ma").map((m) => m.path)).toEqual(["b/main.py", "a/math.ts"]);
  });

  it("says where it matched, for highlighting", () => {
    expect(matchFiles(FILES, " SUM ")[0]).toMatchObject({ name: "two_sum.py", dir: "leetcode", in: "name", start: 4, end: 7 });
    expect(matchFiles(FILES, "agent/m")[0]).toMatchObject({ path: "apps/agent/main.py", in: "path", start: 5, end: 12 });
  });

  it("returns nothing for a blank query and stops at the limit", () => {
    expect(matchFiles(FILES, "  ")).toEqual([]);
    expect(matchFiles(FILES, "s", 2)).toHaveLength(2);
  });
});
