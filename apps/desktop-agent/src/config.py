"""
Settings for the desktop agent.

Every value has a default. Environment variables override the defaults, and
command-line flags (see main.py) override the environment:

    TETHER_HOST         interface to listen on          (default 0.0.0.0)
    TETHER_PORT         port                            (default 8765)
    TETHER_TOKEN_FILE   where the secret link token is kept
    TETHER_WEB_UI       which phone frontend: "legacy" (apps/mobile-web, the default until
                        apps/web reaches parity) or "app" (apps/web/out, the static export)
    TETHER_WEB_DIR      folder of the phone frontend    (default: the one for TETHER_WEB_UI)
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field, replace
from pathlib import Path

AGENT_VERSION = "0.1.0"                                   # keep in step with pyproject.toml

AGENT_DIR = Path(__file__).resolve().parent.parent        # apps/desktop-agent
DEFAULT_WEB_DIR = AGENT_DIR.parent / "web" / "out"         # apps/web static export (npm run build)
LEGACY_WEB_DIR = AGENT_DIR.parent / "mobile-web"           # apps/mobile-web, served as source files
WEB_UIS = ("legacy", "app")
DEFAULT_TOKEN_FILE = Path.home() / ".remote-ide" / "token"

DEFAULT_IGNORED_DIRS = frozenset({
    ".git", ".idea", ".vscode", ".venv", "venv", "env", "__pycache__", "node_modules",
    ".mypy_cache", ".pytest_cache", ".gradle", "build", "dist", "target", "out",
})


@dataclass(frozen=True)
class Settings:
    project_root: Path
    host: str = "0.0.0.0"
    port: int = 8765
    web_dir: Path | None = None         # None: the default for the chosen frontend
    web_ui: str = "legacy"              # "app" becomes the default once apps/web reaches parity
    token_file: Path = DEFAULT_TOKEN_FILE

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
        if "TETHER_WEB_DIR" in env:
            overrides["web_dir"] = Path(env["TETHER_WEB_DIR"]).expanduser()
        if "TETHER_WEB_UI" in env:
            overrides["web_ui"] = env["TETHER_WEB_UI"]
        return replace(settings, **overrides)

    def __post_init__(self) -> None:
        if self.web_ui not in WEB_UIS:
            raise ValueError(f"web_ui must be one of {', '.join(WEB_UIS)}, not {self.web_ui!r}")

    @property
    def legacy_web(self) -> bool:
        return self.web_ui == "legacy"

    @property
    def web_root(self) -> Path:
        """Folder the phone frontend is served from."""
        if self.web_dir is not None:
            return self.web_dir
        return LEGACY_WEB_DIR if self.legacy_web else DEFAULT_WEB_DIR

    def with_overrides(self, **values: object) -> Settings:
        """Apply CLI flags; None means "not given"."""
        return replace(self, **{k: v for k, v in values.items() if v is not None})
