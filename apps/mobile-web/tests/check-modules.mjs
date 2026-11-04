/**
 * Static checks for the plain-JS frontend (there's no bundler to catch these):
 *   1. every .js file under src/ parses (node --check)
 *   2. every relative import points at an existing file that exports the imported names
 *   3. every CSS file under src/ is listed in styles/index.css
 * Exits non-zero on the first kind of failure found.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const problems = [];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(SRC);
const jsFiles = files.filter((f) => f.endsWith(".js"));
const cssFiles = files.filter((f) => f.endsWith(".css"));

// 1. syntax
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    problems.push(`syntax: ${relative(ROOT, file)}\n${err.stderr}`);
  }
}

// 2. imports
const exportsOf = (source) => {
  const names = new Set();
  for (const m of source.matchAll(/export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of source.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) names.add(part.trim().split(/\s+as\s+/).pop());
  }
  return names;
};

for (const file of jsFiles) {
  const source = readFileSync(file, "utf8");
  for (const m of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*"(\.[^"]+)"/g)) {
    const target = resolve(dirname(file), m[2]);
    if (!existsSync(target)) {
      problems.push(`import: ${relative(ROOT, file)} -> missing file ${m[2]}`);
      continue;
    }
    const available = exportsOf(readFileSync(target, "utf8"));
    for (const raw of m[1].split(",")) {
      const name = raw.trim().split(/\s+as\s+/)[0];
      if (name && !available.has(name)) problems.push(`import: ${relative(ROOT, file)} wants "${name}" from ${m[2]}`);
    }
  }
}

// 3. styles
const index = readFileSync(join(SRC, "styles", "index.css"), "utf8");
for (const file of cssFiles) {
  if (file.endsWith("index.css")) continue;
  const rel = relative(join(SRC, "styles"), file).replaceAll("\\", "/");
  const asImport = rel.startsWith(".") ? rel : `./${rel}`;
  if (!index.includes(`"${asImport}"`)) problems.push(`styles: ${relative(ROOT, file)} is not imported in styles/index.css`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`ok: ${jsFiles.length} modules, ${cssFiles.length} stylesheets`);
