"""
Which program checks which language, and how. Every one of them only reads the code: nothing
is built, run or written into the project. (That is why Perl is missing: `perl -c` runs the
BEGIN blocks and `use` lines of the file it checks.)

The checkers read the editor's text, not the file on disk, which may be a keystroke behind.
Most take it on stdin. tsc and javac only read files, so the text is written under the file's
name into an empty folder in the build folder, and checked there.

C, C++ and Rust run in the file's folder, so `#include "x.h"` and `mod x;` find its
neighbours, except in practice mode, where the file stands alone, as it does for Run file.
"""
from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from core.errors import UnsupportedError
from modules.check import parse
from modules.terminal.commands import COMPILERS, WINDOWS, Planner


@dataclass(frozen=True)
class CheckPlan:
    #: The program that checks, e.g. "g++" (the phone may show it).
    checker: str
    argv: tuple[str, ...]
    cwd: Path
    #: What the program reads on stdin: the text, or nothing when it reads the copy.
    stdin: bytes
    read: parse.Reader


Builder = Callable[[Planner, Path, str], CheckPlan]

# Prints Python's own SyntaxError, and its SyntaxWarnings (like "\d" in a plain string), the
# way gcc does. compile() only parses: it doesn't run or import anything.
_PYTHON = r"""
import sys, warnings
source = sys.stdin.buffer.read()
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    try:
        compile(source, "<stdin>", "exec", dont_inherit=True)
    except SyntaxError as e:
        print(f"<stdin>:{e.lineno or 1}:{e.offset or 1}: error: {e.msg}")
for w in caught:
    if w.filename == "<stdin>":
        print(f"<stdin>:{w.lineno}:1: warning: {w.message}")
"""

# PowerShell's own parser, which reads the script without running it.
_POWERSHELL = (
    "[Console]::InputEncoding = [Text.Encoding]::UTF8; [Console]::OutputEncoding = [Text.Encoding]::UTF8; "
    "$errors = $null; "
    "[void][Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(), [ref]$null, [ref]$errors); "
    "foreach ($e in $errors) { '<stdin>:{0}:{1}: error: {2}' -f $e.Extent.StartLineNumber, $e.Extent.StartColumnNumber, $e.Message }"
)

_ESM = re.compile(r"^\s*(?:import\s*[\w{*'\"(]|export\s)", re.MULTILINE)
_MAIN = re.compile(r"\bfn\s+main\s*\(")
_PACKAGE = re.compile(r"^\s*package\s+([\w.]+)\s*;", re.MULTILINE)


def _stdin(checker: str, args: tuple[str, ...], read: parse.Reader, *, programs: tuple[str, ...] = ()) -> Builder:
    """A program that reads the text on stdin, run from the file's folder."""
    def build(planner: Planner, path: Path, text: str) -> CheckPlan:
        name = planner.installed(programs or (checker,))
        return CheckPlan(name, (planner.program(name), *args), path.parent, text.encode("utf-8"), read)
    return build


def _neighbours(planner: Planner, path: Path) -> Path:
    return planner.empty_folder("check", path) if planner.practice else path.parent


def _c(language: str) -> Builder:
    def build(planner: Planner, path: Path, text: str) -> CheckPlan:
        compiler = planner.installed(COMPILERS[path.suffix.lower()])
        argv = (planner.program(compiler), "-fsyntax-only", "-Wall", "-fdiagnostics-color=never",
                "-iquote", ".", "-x", language, "-")
        return CheckPlan(compiler, argv, _neighbours(planner, path), text.encode("utf-8"), parse.gcc)
    return build


def _rust(planner: Planner, path: Path, text: str) -> CheckPlan:
    """Type-checks too, like the C compilers: `cargo check` would check the saved files instead."""
    out = planner.empty_folder("check-out", path) / "check.rmeta"
    argv = (planner.program("rustc"), "--edition", "2021", "--error-format=short", "--color=never",
            "--crate-type", "bin" if _MAIN.search(text) else "lib", "--emit=metadata", "-o", str(out), "-")
    return CheckPlan("rustc", argv, _neighbours(planner, path), text.encode("utf-8"), parse.rustc)


def _python(planner: Planner, path: Path, text: str) -> CheckPlan:
    # -I: no site-packages, and not the file's folder, where a file called warnings.py would win.
    argv = (planner.program("python"), "-I", "-X", "utf8", "-c", _PYTHON)
    return CheckPlan("python", argv, path.parent, text.encode("utf-8"), parse.gcc)


def _javascript(planner: Planner, path: Path, text: str) -> CheckPlan:
    suffix = path.suffix.lower()
    kind = "module" if suffix == ".mjs" or (suffix == ".js" and _ESM.search(text)) else "commonjs"
    argv = (planner.program("node"), "--check", f"--input-type={kind}", "-")
    return CheckPlan("node", argv, path.parent, text.encode("utf-8"), parse.node)


def _copy(planner: Planner, path: Path, text: str) -> Path:
    """The text written under the file's name into an empty folder of its own."""
    copy = planner.empty_folder("check", path) / path.name
    copy.write_text(text, encoding="utf-8", newline="")
    return copy


def _typescript(planner: Planner, path: Path, text: str) -> CheckPlan:
    """tsc from the project if it has one, else the PC's. The file is checked on its own
    (--noResolve), so it is quick, and the project's tsconfig doesn't matter."""
    local = planner.root / "node_modules" / ".bin" / ("tsc.cmd" if WINDOWS else "tsc")
    tsc = str(local) if local.is_file() else planner.program("tsc")
    copy = _copy(planner, path, text)
    argv = (tsc, "--noEmit", "--pretty", "false", "--noResolve", "--skipLibCheck", "--target", "esnext",
            "--module", "esnext", "--jsx", "preserve", copy.name)
    return CheckPlan("tsc", argv, copy.parent, b"", parse.tsc(copy.name))


def _java(planner: Planner, path: Path, text: str) -> CheckPlan:
    """javac finds the classes next to the file (its package's folder) on the source path, so
    using them isn't an error; what it compiles goes to the check folder. -proc:none: no
    annotation processors, which are programs."""
    copy = _copy(planner, path, text)
    argv = [planner.program("javac"), "-d", str(copy.parent / "classes"), "-proc:none", "-implicit:none",
            "-encoding", "UTF-8", "-Xlint:all", "-Xmaxerrs", str(parse.MAX_DIAGNOSTICS)]
    if not planner.practice:
        argv += ["-sourcepath", str(_source_root(path, text))]
    return CheckPlan("javac", (*argv, copy.name), copy.parent, b"", parse.javac(copy.name))


def _source_root(path: Path, text: str) -> Path:
    """The folder its package starts in: src/ for src/com/acme/App.java in package com.acme."""
    package = _PACKAGE.search(text)
    folder = path.parent
    parts = package[1].split(".") if package else []
    if parts and list(folder.parts[-len(parts):]) == parts:
        return folder.parents[len(parts) - 1]
    return folder


_CPP = _c("c++")
_SHELL = _stdin("bash", ("-n",), parse.bash)
_PS = _stdin("powershell", ("-NoProfile", "-NonInteractive", "-Command", _POWERSHELL), parse.gcc,
             programs=("pwsh", "powershell"))

LANGUAGES: dict[str, Builder] = {
    ".c": _c("c"), ".cpp": _CPP, ".cc": _CPP, ".cxx": _CPP, ".c++": _CPP,
    ".py": _python, ".pyw": _python,
    ".js": _javascript, ".mjs": _javascript, ".cjs": _javascript,
    ".ts": _typescript, ".tsx": _typescript, ".mts": _typescript, ".cts": _typescript,
    ".java": _java,
    ".go": _stdin("gofmt", ("-l", "-e"), parse.gofmt),
    ".rs": _rust,
    ".rb": _stdin("ruby", ("-wc",), parse.ruby),
    ".php": _stdin("php", ("-l", "-d", "display_errors=1", "-d", "error_reporting=-1"), parse.php),
    ".lua": _stdin("luac", ("-p", "-"), parse.luac, programs=("luac", "luac54", "luac5.4")),
    ".sh": _SHELL, ".bash": _SHELL,
    ".ps1": _PS, ".psm1": _PS,
}


def plan(planner: Planner, rel: str, text: str) -> CheckPlan:
    path = planner.paths.resolve(rel)             # inside the project, never in .git
    build = LANGUAGES.get(path.suffix.lower())
    if build is None:
        raise UnsupportedError(f"Tether can't check {path.suffix or 'these'} files")
    return build(planner, path, text)
