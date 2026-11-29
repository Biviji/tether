"""
What may run without asking. A rule is a command's first words: "npm run build" matches
`npm run build` and `npm run build --watch`, never `npm run deploy`. The program's name is
compared without folder or .exe, and `python3` / `py` count as `python`.

A program given as a path (`C:/tools/python.exe`) always asks: a rule names a program
on the PATH, not whatever file happens to have that name.

Built-in rules cover running the project's own files and tests. "Always allow" on the PC adds
the whole command line to this project's rules in the rules file, which can also be edited
by hand. Anything that matches no rule asks on the PC.
"""
from __future__ import annotations

import json
import os
from collections.abc import Callable, Sequence
from enum import Enum
from pathlib import Path, PurePath

from core.errors import ValidationError
from core.logging import get_logger

log = get_logger(__name__)

Rule = tuple[str, ...]


class Verdict(Enum):
    ALLOW = "allow"
    BLOCK = "block"
    ASK = "ask"


_ALIASES = {"python3": "python", "py": "python", "nodejs": "node"}
_SUFFIXES = (".exe", ".cmd", ".bat", ".com")

BUILTIN_ALLOW: tuple[Rule, ...] = (
    ("python", "-m", "pytest"),
    ("python", "-m", "unittest"),
    ("pytest",),
    ("npm", "test"),
    ("npm", "start"),
    ("npm", "run"),
)

# Never, whatever anyone answers on the PC. Anything not allowed asks anyway, so this is a
# last line for the commands that can wreck a PC in one go.
BUILTIN_BLOCK: tuple[Rule, ...] = (
    ("rm", "-rf"), ("rm", "-fr"), ("rm", "-r", "-f"), ("rm", "-f", "-r"),
    ("del", "/s"), ("rd", "/s"), ("rmdir", "/s"), ("remove-item", "-recurse"),
    ("format",), ("diskpart",), ("mkfs",), ("dd",),
    ("shutdown",), ("reboot",), ("halt",), ("poweroff",),
)

_SCRIPTS = {"python": (".py",), "node": (".js", ".mjs", ".cjs")}


def program_name(token: str) -> str:
    """`C:\\Python311\\python.exe` -> `python`."""
    name = PurePath(token.replace("\\", "/")).name.lower()
    for suffix in _SUFFIXES:
        if name.endswith(suffix):
            name = name[: -len(suffix)]
            break
    return _ALIASES.get(name, name)


def normalize(tokens: Sequence[str]) -> Rule:
    return (program_name(tokens[0]), *tokens[1:]) if tokens else ()


def split_command(line: str) -> list[str]:
    """Split a command line on spaces; "..." or '...' keeps spaces inside one argument.

    No escapes and no shell syntax: backslashes stay (Windows paths), and | > & are just text.
    """
    if "\x00" in line:
        raise ValidationError("Invalid command")
    tokens: list[str] = []
    current: list[str] = []
    quote: str | None = None
    quoted = False                      # "" is an (empty) argument too
    for ch in line:
        if quote:
            if ch == quote:
                quote = None
            else:
                current.append(ch)
        elif ch in "\"'":
            quote = ch
            quoted = True
        elif ch.isspace():
            if current or quoted:
                tokens.append("".join(current))
                current, quoted = [], False
        else:
            current.append(ch)
    if quote:
        raise ValidationError("A quote in the command isn't closed")
    if current or quoted:
        tokens.append("".join(current))
    if not tokens:
        raise ValidationError("The command is empty")
    return tokens


def _starts_with(command: Rule, rule: Rule, *, fold: bool) -> bool:
    if len(command) < len(rule):
        return False
    pairs = zip(command, rule)
    return all((a.lower() == b.lower()) if fold else a == b for a, b in pairs)


class SavedRules:
    """The rules file: {"projects": {"<project folder>": {"allow": [[...]], "block": [[...]]}}}.

    Read on every check, so a hand edit counts at once. A missing or broken file is no rules.
    """

    def __init__(self, path: Path, project: Path):
        self.path = path
        self.project = str(project)

    def _read(self) -> dict[str, object]:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            log.warning("ignoring the rules file %s: %s", self.path, exc)
            return {}
        return data if isinstance(data, dict) else {}

    def _project(self, data: dict[str, object]) -> dict[str, object]:
        projects = data.get("projects")
        entry = projects.get(self.project) if isinstance(projects, dict) else None
        return entry if isinstance(entry, dict) else {}

    def rules(self, key: str) -> list[Rule]:
        found = self._project(self._read()).get(key)
        if not isinstance(found, list):
            return []
        return [normalize(r) for r in found if isinstance(r, list) and r and all(isinstance(t, str) for t in r)]

    def allow(self, tokens: Sequence[str]) -> None:
        """Add one command to this project's allowed rules."""
        data = self._read()
        projects = data.get("projects")
        if not isinstance(projects, dict):
            projects = data["projects"] = {}
        entry = projects.get(self.project)
        if not isinstance(entry, dict):
            entry = projects[self.project] = {}
        allowed = entry.get("allow")
        if not isinstance(allowed, list):
            allowed = entry["allow"] = []
        rule = list(normalize(tokens))
        if rule not in allowed:
            allowed.append(rule)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)


class Rules:
    def __init__(self, saved: SavedRules, in_project: Callable[[Path], bool]):
        """`in_project(path)`: whether a script path may be run as the project's own file."""
        self.saved = saved
        self._in_project = in_project

    def check(self, tokens: Sequence[str], cwd: Path) -> Verdict:
        command = normalize(tokens)
        if not command:
            return Verdict.ASK
        blocked = (*BUILTIN_BLOCK, *self.saved.rules("block"))
        if any(_starts_with(command, rule, fold=True) for rule in blocked):
            return Verdict.BLOCK
        if not self.can_remember(tokens):
            return Verdict.ASK
        if self._own_script(command, cwd):
            return Verdict.ALLOW
        allowed = (*BUILTIN_ALLOW, *self.saved.rules("allow"))
        if any(_starts_with(command, rule, fold=False) for rule in allowed):
            return Verdict.ALLOW
        return Verdict.ASK

    @staticmethod
    def can_remember(tokens: Sequence[str]) -> bool:
        """Whether rules can match this command at all: its program is a name, not a path."""
        return bool(tokens) and not any(sep in tokens[0] for sep in ("/", "\\"))

    def _own_script(self, command: Rule, cwd: Path) -> bool:
        """`python agent.py ...` or `node app.js ...`, for a file inside the project."""
        suffixes = _SCRIPTS.get(command[0])
        if not suffixes or len(command) < 2 or command[1].startswith("-"):
            return False
        script = command[1]
        return script.lower().endswith(suffixes) and self._in_project(cwd / script)
