"""
Settings for the desktop agent.

Every value has a default. Environment variables override the defaults, and
command-line flags (see main.py) override the environment:

    TETHER_HOST         interface to listen on          (default 0.0.0.0)
    TETHER_PORT         port                            (default 8765)
    TETHER_TOKEN_FILE   where the secret link token is kept
    TETHER_RULES_FILE   commands "always" allowed on the PC, per project
    TETHER_RUN_TIMEOUT  seconds a run may take before it is stopped (default 1800)
    TETHER_PRACTICE     1: practice mode, single files only (default off; flag --practice)
    TETHER_WEB_DIR      folder of the phone app         (default apps/web/out, its static export)
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field, replace
from pathlib import Path

AGENT_VERSION = "0.1.0"                                   # keep in step with pyproject.toml

AGENT_DIR = Path(__file__).resolve().parent.parent        # apps/desktop-agent
DEFAULT_WEB_DIR = AGENT_DIR.parent / "web" / "out"         # apps/web static export (npm run build)
DEFAULT_TOKEN_FILE = Path.home() / ".remote-ide" / "token"
DEFAULT_RULES_FILE = Path.home() / ".remote-ide" / "rules.json"
DEFAULT_BUILD_DIR = Path.home() / ".remote-ide" / "build"      # compiled C, C++ and Rust files

DEFAULT_IGNORED_DIRS = frozenset({
    ".git", ".idea", ".vscode", ".venv", "venv", "env", "__pycache__", "node_modules",
    ".mypy_cache", ".pytest_cache", ".gradle", "build", "dist", "target", "out",
})


@dataclass(frozen=True)
class Settings:
    project_root: Path
    host: str = "0.0.0.0"
    port: int = 8765
    web_dir: Path | None = None         # None: DEFAULT_WEB_DIR
    token_file: Path = DEFAULT_TOKEN_FILE
    rules_file: Path = DEFAULT_RULES_FILE
    build_dir: Path = DEFAULT_BUILD_DIR
    run_timeout: float = 1800.0         # a forgotten dev server doesn't run forever
    practice: bool = False              # Run file only, each file on its own (commands.Planner)
    practice_timeout: float = 10.0      # an endless loop in an exercise stops quickly

    ignored_dirs: frozenset[str] = field(default=DEFAULT_IGNORED_DIRS)
    max_file_bytes: int = 1_000_000     # don't stream huge or binary-ish files to a phone
    max_listed_files: int = 5000
    poll_seconds: float = 0.5           # how often the open file is checked for PC-side edits

    @classmethod
    def from_env(cls, project_root: Path, env: dict[str, str] | None = None) -> Settings:
        env = os.environ if env is None else env
        settings = cls(project_root=project_root.expanduser().resolve())
        overrides: dict[str, object] = {}
        if "TETHER_HOST" in env:
            overrides["host"] = env["TETHER_HOST"]
        if "TETHER_PORT" in env:
            overrides["port"] = int(env["TETHER_PORT"])
        if "TETHER_TOKEN_FILE" in env:
            overrides["token_file"] = Path(env["TETHER_TOKEN_FILE"]).expanduser()
        if "TETHER_RULES_FILE" in env:
            overrides["rules_file"] = Path(env["TETHER_RULES_FILE"]).expanduser()
        if "TETHER_RUN_TIMEOUT" in env:
            overrides["run_timeout"] = float(env["TETHER_RUN_TIMEOUT"])
        if "TETHER_PRACTICE" in env:
            overrides["practice"] = env["TETHER_PRACTICE"].strip().lower() in ("1", "true", "yes", "on")
        if "TETHER_WEB_DIR" in env:
            overrides["web_dir"] = Path(env["TETHER_WEB_DIR"]).expanduser()
        return replace(settings, **overrides)

    @property
    def timeout(self) -> float:
        """Seconds a run may take: short in practice mode."""
        return min(self.run_timeout, self.practice_timeout) if self.practice else self.run_timeout

    @property
    def web_root(self) -> Path:
        """Folder the phone app is served from."""
        return self.web_dir if self.web_dir is not None else DEFAULT_WEB_DIR

    def with_overrides(self, **values: object) -> Settings:
        """Apply CLI flags; None means "not given"."""
        return replace(self, **{k: v for k, v in values.items() if v is not None})
