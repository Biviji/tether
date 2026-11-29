/**
 * Where a failed run went wrong, read from its output (board RunError): the error's name, the
 * project file and line it points at, and the lines worth copying. Knows Python tracebacks
 * (also syntax errors, which come without one), pytest's failure lines and Node's uncaught
 * errors. Pure: the project's files are a parameter.
 */

export interface Failure {
  /** "KeyError", "AssertionError", "TypeError"; null when the output doesn't say. */
  error: string | null;
  /** The file as the output names it, often a full path on the PC. */
  raw: string | null;
  /** That file in the project, when it is one: what "Open at line" opens. */
  path: string | null;
  line: number | null;
  /** The traceback through the error line, for Copy error. */
  excerpt: string;
}

const PY_FRAME = /^\s*File "(.+?)", line (\d+)/;
const PY_TRACEBACK = "Traceback (most recent call last):";
/** "KeyError: 'text'", "json.decoder.JSONDecodeError: …", "KeyboardInterrupt" */
const PY_ERROR = /^([A-Za-z_][\w.]*)(?::|$)/;
/** pytest: "tests/test_two_sum.py:12: AssertionError" */
const PYTEST = /^(\S.*\.py):(\d+): ([A-Za-z_]\w*)$/;
/** Node's first line of an uncaught error: "C:\proj\index.js:3" */
const NODE_AT = /^(\S.*\.(?:js|mjs|cjs|ts)):(\d+)$/;
const NODE_ERROR = /^([A-Z]\w*(?:Error|Exception))\b/;

/** The longest project file `raw` ends with (paths in output are often absolute, with \ on Windows). */
export function projectFile(raw: string, files: readonly string[]): string | null {
  const name = raw.replace(/^file:\/\/\/?/, "").replace(/\\/g, "/");
  const lower = name.toLowerCase();
  let best: string | null = null;
  for (const file of files) {
    const f = file.toLowerCase();
    if ((lower === f || lower.endsWith(`/${f}`)) && (!best || file.length > best.length)) best = file;
  }
  return best;
}

const shortName = (error: string) => error.split(".").pop() ?? error;

function python(lines: string[], files: readonly string[]): Failure | null {
  let last = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (PY_FRAME.test(lines[i])) {
      last = i;
      break;
    }
  }
  if (last < 0) return null;
  let start = last;
  for (let i = last; i >= 0; i--) {
    if (lines[i].trim() === PY_TRACEBACK) {
      start = i;
      break;
    }
  }
  // The error line: the first one after the last frame that isn't indented (code and carets are).
  let end = last;
  let error: string | null = null;
  for (let i = last + 1; i < lines.length; i++) {
    if (!lines[i].trim() || /^\s/.test(lines[i])) continue;
    error = PY_ERROR.exec(lines[i])?.[1] ?? null;
    end = i;
    break;
  }
  // The innermost frame in the project, else the innermost one (a library's).
  let pick: { raw: string; line: number; path: string | null } | null = null;
  for (let i = start; i <= last; i++) {
    const frame = PY_FRAME.exec(lines[i]);
    if (!frame) continue;
    const path = projectFile(frame[1], files);
    if (path || !pick?.path) pick = { raw: frame[1], line: Number(frame[2]), path };
  }
  return {
    error: error && shortName(error),
    raw: pick?.raw ?? null,
    path: pick?.path ?? null,
    line: pick?.line ?? null,
    excerpt: lines.slice(start, end + 1).join("\n"),
  };
}

function pytest(lines: string[], files: readonly string[]): Failure | null {
  const at = lines.findIndex((line) => PYTEST.test(line));
  if (at < 0) return null;
  const [, raw, line, error] = PYTEST.exec(lines[at])!;
  let start = at;
  while (start > 0 && at - start < 40 && !/^_{3,}/.test(lines[start])) start--;
  return { error, raw, path: projectFile(raw, files), line: Number(line), excerpt: lines.slice(start, at + 1).join("\n") };
}

function node(lines: string[], files: readonly string[]): Failure | null {
  const at = lines.findIndex((line) => NODE_AT.test(line));
  if (at < 0) return null;
  const [, raw, line] = NODE_AT.exec(lines[at])!;
  const errorAt = lines.findIndex((l, i) => i > at && NODE_ERROR.test(l));
  const end = errorAt < 0 ? at : errorAt;
  return {
    error: errorAt < 0 ? null : NODE_ERROR.exec(lines[errorAt])![1],
    raw,
    path: projectFile(raw, files),
    line: Number(line),
    excerpt: lines.slice(at, end + 1).join("\n"),
  };
}

/** Where the output says it failed; null when it doesn't look like any error Tether knows. */
export function findFailure(output: string, files: readonly string[]): Failure | null {
  const lines = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r\n?/g, "\n").split("\n");
  return python(lines, files) ?? pytest(lines, files) ?? node(lines, files);
}

/** The banner's sentence: "KeyError in agent.py, line 15." */
export function describeFailure(failure: Failure): string | null {
  const file = failure.path ?? failure.raw;
  if (!file || failure.line === null) return failure.error ? `${failure.error}.` : null;
  const name = file.replace(/\\/g, "/").split("/").pop();
  return `${failure.error ?? "Error"} in ${name}, line ${failure.line}.`;
}
