"""
Turns a run request into exactly what will run: the command line, the folder and the
environment. Run file and run tests are spelled out here as the commands a person would type,
so the rules and the approval prompt treat them like any other command.
"""
from __future__ import annotations

import json
import os
import sys
from collections.abc import Mapping
from pathlib import Path

from core.errors import NotFoundError, UnsupportedError, ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.process.runner import which
from modules.terminal.exceptions import ProgramMissing
from modules.terminal.models import Plan, RunRequest
from modules.terminal.rules import program_name, split_command

WINDOWS = sys.platform == "win32"

INTERPRETERS = {".py": "python", ".js": "node", ".mjs": "node", ".cjs": "node"}

# What makes a folder a Python project for "run tests" (else a package.json test script wins).
_PYTHON_MARKERS = ("pyproject.toml", "setup.py", "setup.cfg", "pytest.ini", "tox.ini", "conftest.py", "requirements.txt")

# cmd.exe reads these in a .cmd/.bat program's arguments (npm on Windows is npm.cmd), which would
# make an argument a second command. Never pass them.
_CMD_SPECIAL = set('&|<>^%!"()\r\n')

_VENV_NAMES = (".venv", "venv")


class Planner:
    def __init__(self, paths: PathValidator, base_env: Mapping[str, str] | None = None):
        self.paths = paths
        self.root = paths.root
        self.env = project_env(self.root, os.environ if base_env is None else base_env)

    # ------------------------------------------------------------------ requests
    def plan(self, request: RunRequest) -> Plan:
        cwd = self.folder(request.cwd)
        if request.kind == "file":
            tokens = self._file(request.path, cwd)
        elif request.kind == "tests":
            tokens = self._tests(request.path, cwd)
        else:
            if not request.command or not request.command.strip():
                raise ValidationError("Type a command to run")
            tokens = split_command(request.command)
        return self.resolve(tokens, cwd)

    def folder(self, rel: str | None) -> Path:
        if rel is None or rel.strip() in ("", ".", "./"):
            return self.root
        path = self.paths.resolve(rel)            # inside the project, never in .git
        if not path.is_dir():
            raise NotFoundError(f"No such folder: {rel}")
        return path

    def in_project(self, path: Path) -> bool:
        """Whether `path` is a file of the project the phone may run (not outside, not excluded)."""
        try:
            self.paths.resolve(os.path.relpath(path, self.root))
        except (ValidationError, ValueError):     # ValueError: another drive on Windows
            return False
        return True

    def label(self, cwd: Path) -> str:
        return "." if cwd == self.root else self.paths.relative(cwd)

    def _file(self, rel: str | None, cwd: Path) -> list[str]:
        if not rel:
            raise ValidationError("Pick a file to run")
        path = self.paths.resolve(rel)
        if not path.is_file():
            raise NotFoundError(f"No such file: {rel}")
        program = INTERPRETERS.get(path.suffix.lower())
        if program is None:
            raise UnsupportedError(f"Tether can't run {path.suffix or 'that'} files yet: only Python and JavaScript")
        return [program, self._arg(path, cwd)]

    def _tests(self, rel: str | None, cwd: Path) -> list[str]:
        target = self.paths.resolve(rel) if rel else None
        if target is not None and not target.exists():
            raise NotFoundError(f"No such file or folder: {rel}")
        if self._npm_tests(target):
            return ["npm", "test"]
        tokens = ["python", "-m", "pytest", "-q"]
        return [*tokens, self._arg(target, cwd)] if target is not None else tokens

    def _npm_tests(self, target: Path | None) -> bool:
        if target is not None and target.suffix.lower() == ".py":
            return False
        if any((self.root / marker).exists() for marker in _PYTHON_MARKERS):
            return False
        try:
            package = json.loads((self.root / "package.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return False
        scripts = package.get("scripts") if isinstance(package, dict) else None
        return isinstance(scripts, dict) and isinstance(scripts.get("test"), str)

    @staticmethod
    def _arg(path: Path, cwd: Path) -> str:
        """`path` as an argument, relative to the folder it runs in, with "/"."""
        return Path(os.path.relpath(path, cwd)).as_posix()

    # ------------------------------------------------------------------ programs
    def resolve(self, tokens: list[str], cwd: Path) -> Plan:
        program = self.program(tokens[0])
        if program.lower().endswith((".cmd", ".bat")) and any(_CMD_SPECIAL & set(arg) for arg in tokens[1:]):
            raise UnsupportedError(
                f"{program_name(tokens[0])} can't take & | < > ^ % ! \" or ( ) in its arguments on Windows")
        return Plan(tokens=tuple(tokens), argv=(program, *tokens[1:]), cwd=cwd, cwd_label=self.label(cwd))

    def program(self, name: str) -> str:
        """Full path of the program to start for `name`, with the project's venv first on the PATH."""
        found = which(name, self.env)
        if found and WINDOWS and program_name(name) == "python" and not _has_venv(self.env) and _store_stub(found):
            found = None                          # the "install Python from the Store" stub
        if found is None and program_name(name) == "python":
            for other in ("py", "python3", "python") if WINDOWS else ("python3", "python"):
                found = which(other, self.env)
                if found and not (WINDOWS and _store_stub(found)):
                    break
                found = None
        if found is None:
            raise ProgramMissing(program_name(name))
        return found


def _has_venv(env: Mapping[str, str]) -> bool:
    return bool(env.get("VIRTUAL_ENV"))


def _store_stub(path: str) -> bool:
    """Windows' python.exe that only offers to install Python from the Store. A Python really
    installed from the Store sits in the same folder, next to its PythonSoftwareFoundation package."""
    folder = Path(path).parent
    if folder.name.lower() != "windowsapps":
        return False
    try:
        return not any(folder.glob("PythonSoftwareFoundation.Python.*"))
    except OSError:
        return True


def find_venv(root: Path) -> Path | None:
    for name in _VENV_NAMES:
        venv = root / name
        if (venv / "pyvenv.cfg").is_file():
            return venv
    return None


def project_env(root: Path, base: Mapping[str, str]) -> dict[str, str]:
    """The agent's environment as if the project's venv were activated, without the agent's own venv."""
    env = dict(base)
    key = next((k for k in env if k.upper() == "PATH"), "PATH")
    entries = [p for p in env.get(key, "").split(os.pathsep) if p]
    if sys.prefix != sys.base_prefix:             # the agent runs from its own venv: not the project's business
        own = Path(sys.prefix).resolve()
        entries = [p for p in entries if not _under(Path(p), own)]
        if env.get("VIRTUAL_ENV") and _under(Path(env["VIRTUAL_ENV"]), own):
            env.pop("VIRTUAL_ENV")
    venv = find_venv(root)
    if venv is not None:
        entries.insert(0, str(venv / ("Scripts" if WINDOWS else "bin")))
        env["VIRTUAL_ENV"] = str(venv)
        env.pop("PYTHONHOME", None)
    env[key] = os.pathsep.join(entries)
    env.update(PYTHONUNBUFFERED="1", PYTHONUTF8="1", PYTHONIOENCODING="utf-8")    # live, readable output
    return env


def _under(path: Path, folder: Path) -> bool:
    try:
        resolved = path.resolve()
    except OSError:
        return False
    return resolved == folder or folder in resolved.parents
