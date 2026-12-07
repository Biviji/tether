"""
Turns a run request into exactly what will run: the command line, the folder and the
environment. Run file and run tests are spelled out here as the commands a person would type,
so the rules and the approval prompt treat them like any other command.

Compiled files (C, C++, Rust without Cargo) are built into the agent's build folder, outside
the project, so running them never adds files to the project or to git status.

Practice mode runs one file and nothing else: Run file copies the file alone into an empty
folder and runs it there, so it can't import, include or build the project's other files.
Tests and typed commands, which build and run the whole project, are refused.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
import tempfile
from collections.abc import Mapping
from dataclasses import replace
from pathlib import Path

from core.errors import NotFoundError, UnsupportedError, ValidationError
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.process.runner import which
from modules.terminal.exceptions import ProgramMissing
from modules.terminal.models import Plan, RunRequest, Step
from modules.terminal.rules import program_name, split_command

WINDOWS = sys.platform == "win32"

# Run file: the programs that can run a file (the first one installed is used), then the
# arguments that go before the file.
_NODE = (("node",), ())
INTERPRETERS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    ".py": (("python",), ()),
    ".js": _NODE, ".mjs": _NODE, ".cjs": _NODE,
    ".ts": _NODE, ".mts": _NODE, ".cts": _NODE,       # Node 23.6+ strips the types itself
    ".rb": (("ruby",), ()),
    ".php": (("php",), ()),
    ".pl": (("perl",), ()),
    ".lua": (("lua", "lua54"), ()),
    ".r": (("Rscript",), ()),
    ".jl": (("julia",), ()),
    ".exs": (("elixir",), ()),
    ".sh": (("bash",), ()),
    ".ps1": (("pwsh", "powershell"), ("-NoProfile", "-ExecutionPolicy", "Bypass", "-File")),
    ".go": (("go",), ("run",)),
    ".java": (("java",), ()),                       # Java 11+ runs a source file directly
    ".dart": (("dart",), ("run",)),
    ".swift": (("swift",), ()),
    ".cs": (("dotnet",), ("run",)),                 # .NET 10+ runs a single .cs file
}

# Compiled first, then run: the compilers to try, in order.
_CPP = ("g++", "clang++", "c++")
COMPILERS: dict[str, tuple[str, ...]] = {
    ".c": ("gcc", "clang", "cc"),
    ".cpp": _CPP, ".cc": _CPP, ".cxx": _CPP, ".c++": _CPP,
    ".rs": ("rustc",),
}

EXE = ".exe" if WINDOWS else ""

# Syntax check (modules/check): the compiler's name for each language, for `-x`.
CHECK_LANGUAGES = {".c": "c", ".cpp": "c++", ".cc": "c++", ".cxx": "c++", ".c++": "c++"}

# Where else a program looks for code: not in practice mode, where a file stands alone.
_SEARCH_PATHS = ("PYTHONPATH", "NODE_PATH", "CLASSPATH", "GOPATH", "RUBYLIB", "PERL5LIB")

PRACTICE_ONLY_FILES = "Practice mode runs one file at a time: open a file and use Run file"

# What makes a folder a Python project for "run tests" (else a package.json test script wins).
_PYTHON_MARKERS = ("pyproject.toml", "setup.py", "setup.cfg", "pytest.ini", "tox.ini", "conftest.py", "requirements.txt")

# Other projects' tests, by the file at the project root that says what the project is.
_TEST_COMMANDS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("Cargo.toml",), ("cargo", "test")),
    (("go.mod",), ("go", "test", "./...")),
    (("pom.xml",), ("mvn", "test")),
    (("build.gradle", "build.gradle.kts"), ("gradle", "test")),
    (("*.sln", "*.csproj", "*.fsproj"), ("dotnet", "test")),
)

# cmd.exe reads these in a .cmd/.bat program's arguments (npm on Windows is npm.cmd), which would
# make an argument a second command. Never pass them.
_CMD_SPECIAL = set('&|<>^%!"()\r\n')

_VENV_NAMES = (".venv", "venv")


class Planner:
    def __init__(self, paths: PathValidator, base_env: Mapping[str, str] | None = None,
                 build_dir: Path | None = None, *, practice: bool = False):
        """`build_dir`: where compiled files go, one folder per project (default: the temp folder).
        `practice`: run single files on their own, nothing else (see the module docstring)."""
        self.paths = paths
        self.root = paths.root
        self.practice = practice
        self.env = project_env(self.root, os.environ if base_env is None else base_env)
        if practice:
            for key in [k for k in self.env if k.upper() in _SEARCH_PATHS]:
                del self.env[key]
        self.build_dir = build_dir if build_dir is not None else Path(tempfile.gettempdir()) / "tether-build"

    # ------------------------------------------------------------------ requests
    def plan(self, request: RunRequest) -> Plan:
        if self.practice and request.kind != "file":
            raise UnsupportedError(PRACTICE_ONLY_FILES)
        cwd = self.folder(request.cwd)
        if request.kind == "file":
            return self._file(request.path, cwd)
        if request.kind == "tests":
            return self._builtin(self.resolve(self._tests(request.path, cwd), cwd))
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
        if cwd == self.root:
            return "."
        return self.paths.relative(cwd) if cwd.is_relative_to(self.root) else _shown(cwd)   # a practice copy

    def _file(self, rel: str | None, cwd: Path) -> Plan:
        if not rel:
            raise ValidationError("Pick a file to run")
        path = self.paths.resolve(rel)
        if not path.is_file():
            raise NotFoundError(f"No such file: {rel}")
        if self.practice:
            label = self.label(cwd)
            path = self._alone(path)
            return replace(self._plan_file(path, path.parent), cwd_label=label)
        return self._plan_file(path, cwd)

    def _plan_file(self, path: Path, cwd: Path) -> Plan:
        suffix = path.suffix.lower()
        if suffix == ".rs" and not self.practice and (self.root / "Cargo.toml").is_file():
            return self._builtin(self.resolve(["cargo", "run", *self._cargo_target(path)], cwd))
        if suffix in COMPILERS:
            return self._compiled(path, cwd, COMPILERS[suffix])
        if suffix not in INTERPRETERS:
            raise UnsupportedError(f"Tether can't run {path.suffix or 'that'} files yet")
        programs, args = INTERPRETERS[suffix]
        return self._builtin(self.resolve([self._installed(programs), *args, self._arg(path, cwd)], cwd))

    def _compiled(self, path: Path, cwd: Path, compilers: tuple[str, ...]) -> Plan:
        """Compile `path` into the build folder, then run what it made."""
        compiler = self._installed(compilers)
        binary = self._binary(path)
        source = self._arg(path, cwd)
        compile_step = Step((compiler, source, "-o", _shown(binary)), (self.program(compiler), source, "-o", str(binary)))
        return Plan(tokens=(_shown(binary),), argv=(str(binary),), cwd=cwd, cwd_label=self.label(cwd),
                    before=(compile_step,), builtin=True)

    def _binary(self, path: Path) -> Path:
        """Where `path` compiles to: the build folder mirrors the project, so names never clash.
        A practice copy compiles next to itself, in its own folder."""
        if self.practice:
            return path.parent / (path.stem + EXE)
        folder = self._build_root() / path.relative_to(self.root).parent
        folder.mkdir(parents=True, exist_ok=True)
        return folder / (path.stem + EXE)

    def _build_root(self) -> Path:
        key = hashlib.sha1(str(self.root).encode("utf-8")).hexdigest()[:8]
        return self.build_dir / f"{self.root.name}-{key}"

    def _alone(self, path: Path) -> Path:
        """A copy of `path` alone in an empty folder of its own, made fresh for every run."""
        return Path(shutil.copy2(path, self._empty("practice", path) / path.name))

    def _empty(self, purpose: str, path: Path) -> Path:
        """An empty folder for `path`, made fresh each time; one per purpose, so a check never
        empties the folder a run is using."""
        folder = self._build_root() / purpose / path.relative_to(self.root).as_posix().replace("/", "__")
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir(parents=True)
        return folder

    # ------------------------------------------------------------------ syntax check
    def syntax_check(self, rel: str) -> tuple[str, tuple[str, ...], Path]:
        """How to check a C or C++ file without building it: the compiler's name, its argv (it
        reads the text on stdin) and the folder to run it in. `#include "x.h"` finds the file's
        neighbours, except in practice mode, where the file stands alone as it does for Run file."""
        path = self.paths.resolve(rel)
        language = CHECK_LANGUAGES.get(path.suffix.lower())
        if language is None:
            raise UnsupportedError("Tether checks C and C++ files")
        folder = self._empty("check", path) if self.practice else path.parent
        compiler = self._installed(COMPILERS[path.suffix.lower()])
        argv = (self.program(compiler), "-fsyntax-only", "-Wall", "-fdiagnostics-color=never",
                "-iquote", ".", "-x", language, "-")
        return compiler, argv, folder

    def _cargo_target(self, path: Path) -> list[str]:
        """`cargo run` for src/main.rs, `--bin x` for src/bin/x.rs, `--example x` for examples/x.rs."""
        parts = path.relative_to(self.root).parts
        if parts[:2] == ("src", "bin"):
            return ["--bin", path.stem if len(parts) == 3 else parts[2]]
        if parts[:1] == ("examples",):
            return ["--example", path.stem if len(parts) == 2 else parts[1]]
        return []

    def _installed(self, names: tuple[str, ...]) -> str:
        """The first of `names` that is installed."""
        for name in names:
            try:
                self.program(name)
            except ProgramMissing:
                continue
            return name
        raise ProgramMissing(" or ".join(names))

    @staticmethod
    def _builtin(plan: Plan) -> Plan:
        return Plan(tokens=plan.tokens, argv=plan.argv, cwd=plan.cwd, cwd_label=plan.cwd_label, builtin=True)

    def _tests(self, rel: str | None, cwd: Path) -> list[str]:
        target = self.paths.resolve(rel) if rel else None
        if target is not None and not target.exists():
            raise NotFoundError(f"No such file or folder: {rel}")
        python = target is not None and target.suffix.lower() == ".py"
        if not python and not any((self.root / marker).exists() for marker in _PYTHON_MARKERS):
            for markers, command in _TEST_COMMANDS:
                if any(any(self.root.glob(marker)) for marker in markers):
                    return list(command)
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


def _shown(path: Path) -> str:
    """A path for people to read: the home folder as ~."""
    try:
        return "~/" + path.relative_to(Path.home()).as_posix()
    except ValueError:
        return path.as_posix()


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
