"""
Reads what each checker prints and keeps the problems that are about the checked text, as
(line, column, severity, message). Each reader knows one program's way of writing them:

    gcc, clang, our Python and PowerShell scripts   <stdin>:5:12: error: expected ';' before 'return'
    node --check                                    [stdin]:2   then the line, a ^ under the column, then SyntaxError: ...
    tsc                                             main.ts(2,17): error TS1109: Expression expected.
    javac                                           Main.java:3: error: ';' expected   then the line and a ^
    rustc --error-format=short                      <anon>:2:5: error[E0425]: cannot find value `x` in this scope
    gofmt -e                                        <standard input>:3:5: expected ';', found x
    ruby -wc, php -l, luac -p, bash -n              -:3: ..., ... on line 3, stdin:3: ..., bash: line 3: ...

A problem inside another file (an included header, an imported module) belongs to that file,
and the phone shows the file it has open, so it is left out.
"""
from __future__ import annotations

import re
from collections.abc import Callable, Iterable

from modules.check.models import Diagnostic, Severity

MAX_DIAGNOSTICS = 100

#: Reads a checker's whole output.
Reader = Callable[[str], list[Diagnostic]]

_SEVERITY: dict[str, Severity] = {
    "fatal error": "error", "error": "error", "warning": "warning", "note": "info", "message": "info",
    "parse error": "error", "fatal": "error", "deprecated": "warning",
}


def _kept(found: Iterable[Diagnostic]) -> list[Diagnostic]:
    """Each problem once, in the order printed, at most MAX_DIAGNOSTICS."""
    kept: list[Diagnostic] = []
    for item in found:
        if item not in kept:
            kept.append(item)
            if len(kept) == MAX_DIAGNOSTICS:
                break
    return kept


def _caret(lines: list[str], start: int) -> int:
    """The column a `^` marks in the few lines after `start`; 1 when there is none."""
    for below in lines[start:start + 3]:
        if below.strip() and set(below.strip()) <= {"^", "~"}:
            return below.index("^") + 1
    return 1


def _matching(pattern: str, *, kind: str = "kind", default: Severity = "error") -> Reader:
    """A reader for programs that print one problem per line: `pattern` has the groups line,
    message and, when the program prints them, column and kind."""
    regex = re.compile(pattern)

    def read(output: str) -> list[Diagnostic]:
        found = []
        for raw in output.splitlines():
            match = regex.search(raw)
            if match is None:
                continue
            groups = match.groupdict()
            severity = _SEVERITY.get((groups.get(kind) or "").lower(), default)
            found.append(Diagnostic(int(groups["line"]), int(groups.get("column") or 1), severity,
                                    groups["message"].strip()))
        return _kept(found)
    return read


#: gcc and clang, and the scripts that check Python and PowerShell (they print the same way).
gcc = _matching(r"^<stdin>:(?P<line>\d+):(?:(?P<column>\d+):)?\s*(?P<kind>fatal error|error|warning|note):\s*(?P<message>.+?)\s*$")

rustc = _matching(r"^(?:<anon>|-):(?P<line>\d+):(?P<column>\d+): (?P<kind>error|warning|note)(?:\[\w+\])?: (?P<message>.+?)\s*$")

gofmt = _matching(r"^<standard input>:(?P<line>\d+):(?P<column>\d+): (?P<message>.+?)\s*$")

ruby = _matching(r"(?:^|\s)-:(?P<line>\d+):\s*(?:(?P<kind>warning):\s*)?(?P<message>.+?)\s*$")

php = _matching(r"(?:PHP )?(?P<kind>Parse error|Fatal error|Warning|Deprecated):\s+(?P<message>.+?) in (?:Standard input code|-) on line (?P<line>\d+)")

luac = _matching(r"stdin:(?P<line>\d+):\s*(?P<message>.+?)\s*$")

# The second line bash prints is the bad line itself, in `quotes': not a problem of its own.
bash = _matching(r"^[^:\r\n]*: (?:-: )?line (?P<line>\d+): (?P<message>[^`].*?)\s*$")


def node(output: str) -> list[Diagnostic]:
    """node --check stops at the first problem: where, the line, a ^ under it, then the error."""
    lines = output.splitlines()
    for at, raw in enumerate(lines):
        where = re.match(r"^\[stdin\]:(\d+)\s*$", raw)
        if where is None:
            continue
        message = next((m[1] for m in (re.match(r"^\w*Error: (.+)", x) for x in lines[at + 1:]) if m),
                       "Syntax error")
        return [Diagnostic(int(where[1]), _caret(lines, at + 2), "error", message.strip())]
    return []


def tsc(name: str) -> Reader:
    """tsc --pretty false, for the copy called `name`."""
    regex = re.compile(rf"^{re.escape(name)}\((?P<line>\d+),(?P<column>\d+)\): (?P<kind>error|warning|message) "
                       r"TS(?P<code>\d+): (?P<message>.+?)\s*$")

    def read(output: str) -> list[Diagnostic]:
        found = []
        for raw in output.splitlines():
            match = regex.match(raw)
            if match is None or int(match["code"]) in _TSC_ELSEWHERE:
                continue
            found.append(Diagnostic(int(match["line"]), int(match["column"]), _SEVERITY[match["kind"]],
                                    f"{match['message']} (TS{match['code']})"))
        return _kept(found)
    return read


# The file is checked on its own, so modules and type packages it uses can't be found; those
# aren't mistakes in the file.
_TSC_ELSEWHERE = {2307, 2792, 2580, 2582, 2591, 2593, 2688, 2875}


def javac(name: str) -> Reader:
    """javac, for the copy called `name`: the problem, then the line and a ^ under the column."""
    regex = re.compile(rf"^{re.escape(name)}:(?P<line>\d+): (?P<kind>error|warning): (?P<message>.+?)\s*$")

    def read(output: str) -> list[Diagnostic]:
        lines = output.splitlines()
        found = []
        for at, raw in enumerate(lines):
            match = regex.match(raw)
            if match:
                found.append(Diagnostic(int(match["line"]), _caret(lines, at + 1), _SEVERITY[match["kind"]],
                                        match["message"]))
        return _kept(found)
    return read
