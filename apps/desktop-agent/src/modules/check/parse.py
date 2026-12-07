"""
Reads what gcc and clang print, e.g.

    <stdin>:5:12: error: expected ';' before 'return'
    <stdin>:1:10: fatal error: helper.h: No such file or directory

Only lines about the checked text (`<stdin>`) count: a problem inside an included header
belongs to that header, and the phone shows the file it has open.
"""
from __future__ import annotations

import re

from modules.check.models import Diagnostic, Severity

MAX_DIAGNOSTICS = 100

_LINE = re.compile(
    r"^<stdin>:(?P<line>\d+):(?:(?P<column>\d+):)?\s*(?P<kind>fatal error|error|warning|note):\s*(?P<message>.+?)\s*$"
)
_SEVERITY: dict[str, Severity] = {"fatal error": "error", "error": "error", "warning": "warning", "note": "info"}


def parse_diagnostics(output: str) -> list[Diagnostic]:
    found: list[Diagnostic] = []
    for raw in output.splitlines():
        match = _LINE.match(raw)
        if match is None:
            continue
        found.append(Diagnostic(
            line=int(match["line"]),
            column=int(match["column"] or 1),
            severity=_SEVERITY[match["kind"]],
            message=match["message"],
        ))
        if len(found) == MAX_DIAGNOSTICS:
            break
    return found
