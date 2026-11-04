import { test } from "node:test";
import assert from "node:assert/strict";

import {
  baseName, dirName, normalizePath, validatePath, nameStemRange,
} from "../src/shared/utils/paths.js";

test("baseName and dirName", () => {
  assert.equal(baseName("src/app/main.js"), "main.js");
  assert.equal(baseName("main.js"), "main.js");
  assert.equal(dirName("src/app/main.js"), "src/app");
  assert.equal(dirName("main.js"), "");
});

test("normalizePath tidies what people type", () => {
  assert.equal(normalizePath("  src\\app//main.js "), "src/app/main.js");
  assert.equal(normalizePath("///a.py"), "a.py");
});

test("validatePath", () => {
  assert.equal(validatePath("src/a.py"), "");
  assert.match(validatePath(""), /Enter/);
  assert.match(validatePath("src/"), /file name/);
  assert.match(validatePath("../a.py"), /inside the project/);
  assert.match(validatePath("src/./a.py"), /inside the project/);
  assert.equal(validatePath("src/.env"), "");          // dotfiles are fine, only . and .. segments aren't
});

test("nameStemRange selects the name without its extension", () => {
  assert.deepEqual(nameStemRange("src/main.py"), [4, 8]);
  assert.deepEqual(nameStemRange("Makefile"), [0, 8]);
  assert.deepEqual(nameStemRange("src/.env"), [4, 8]);  // a leading dot is part of the name
  assert.deepEqual(nameStemRange("a.tar.gz"), [0, 5]);
});
