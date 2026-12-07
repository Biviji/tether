"""
Tether desktop agent - application entry point.

Runs on your PC. Serves the phone editor over your local Wi-Fi and writes every
edit straight into your project folder, so it shows up live in PyCharm (or any IDE
that reloads files from disk). Edits made on the PC are pushed back to the phone.

Usage (from apps/desktop-agent):
    python src/main.py /path/to/your/project
    python src/main.py .                      # current folder
    python src/main.py . --new-token          # invalidate old phone links
"""
from __future__ import annotations

import argparse
import io
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TextIO

import uvicorn
from fastapi import FastAPI

from api.dependencies import Services
from api.errors import install_error_handlers
from api.routers import check, files, git, health, sync, terminal, web
from config import AGENT_VERSION, Settings
from core.logging import setup_logging
from infrastructure.console.prompt import ConsolePrompt
from infrastructure.filesystem.local_fs import LocalFileSystem
from infrastructure.filesystem.path_validator import PathValidator
from infrastructure.git.git_cli import GitCli
from infrastructure.transport.lan import LanTransport
from modules.auth.service import AuthService, load_or_create_token
from modules.check.service import CheckService
from modules.connections.service import ConnectionRegistry, build_pairing
from modules.files.service import FileService
from modules.git.service import GitService
from modules.sync.service import SyncService
from modules.terminal.approval import ConsoleApprover
from modules.terminal.commands import Planner
from modules.terminal.rules import Rules, SavedRules
from modules.terminal.service import TerminalService


def build_services(settings: Settings, token: str) -> Services:
    """The composition root: the only place that knows which implementation backs what."""
    paths = PathValidator(settings.project_root, settings.ignored_dirs)
    files_service = FileService(
        paths,
        LocalFileSystem(),
        max_file_bytes=settings.max_file_bytes,
        max_listed_files=settings.max_listed_files,
    )
    planner = Planner(paths, build_dir=settings.build_dir, practice=settings.practice)
    return Services(
        settings=settings,
        auth=AuthService(token),
        files=files_service,
        sync=SyncService(files_service, agent_version=AGENT_VERSION),
        connections=ConnectionRegistry(),
        git=GitService(GitCli(settings.project_root), paths),
        terminal=TerminalService(
            planner,
            Rules(SavedRules(settings.rules_file, settings.project_root), planner.in_project),
            ConsoleApprover(ConsolePrompt(sys.stdin, sys.stdout)),   # asks in the agent's own terminal
            timeout=settings.timeout,
        ),
        check=CheckService(planner),
    )


def create_app(settings: Settings, token: str) -> FastAPI:
    services = build_services(settings, token)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        services.terminal.stop_all()       # nothing started from the phone outlives the agent

    app = FastAPI(title="Tether desktop agent", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.state.services = services
    install_error_handlers(app)
    for router in (health.router, files.router, git.router, terminal.router, check.router, sync.router, web.router):
        app.include_router(router)
    web.mount_web(app, settings)           # last: the frontend's catch-all must not shadow the API
    return app


# --------------------------------------------------------------------------- CLI
def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Edit your project from your phone.")
    parser.add_argument("project", help="Project folder to expose (e.g. your PyCharm project)")
    parser.add_argument("--port", type=int, help="Port to listen on (default 8765, env TETHER_PORT)")
    parser.add_argument("--host", help="Interface to listen on (default all, env TETHER_HOST)")
    parser.add_argument("--new-token", action="store_true", help="Generate a new secret link")
    parser.add_argument("--practice", action="store_true",
                        help="Practice mode: run single files on their own, no tests or typed commands")
    return parser.parse_args(argv)


def print_qr(url: str, out: TextIO | None = None) -> None:
    out = out or sys.stdout
    try:
        import qrcode
    except ImportError:
        print("  (pip install qrcode to get a scannable QR code here)", file=out)
        return
    qr = qrcode.QRCode(border=1)
    qr.add_data(url)
    art = io.StringIO()
    qr.print_ascii(out=art, invert=True)
    try:
        out.write(art.getvalue())
    except UnicodeEncodeError:
        # A console or log file that can't encode block characters (e.g. cp1252):
        # the link above still works, so never let the QR code stop the agent.
        print("  (this console can't draw the QR code; open the link above instead)", file=out)


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    setup_logging()

    project = Path(args.project).expanduser()
    if not project.is_dir():
        sys.exit(f"Not a folder: {project}")
    settings = Settings.from_env(project).with_overrides(
        host=args.host, port=args.port, practice=True if args.practice else None)
    missing = web.frontend_missing(settings)
    if missing:
        sys.exit(missing)

    token = load_or_create_token(settings.token_file, rotate=args.new_token)
    pairing = build_pairing(LanTransport(), settings.port, token)

    print(f"\n  Project : {settings.project_root}")
    if settings.practice:
        print(f"  Mode    : practice (one file at a time, {settings.timeout:g} s limit, no tests or commands)")
    print(f"  Open on your phone (same Wi-Fi):\n  {pairing.url}\n")
    print_qr(pairing.url)
    print("\n  Ctrl+C to stop.\n")

    uvicorn.run(create_app(settings, token), host=settings.host, port=settings.port, log_level="warning")


if __name__ == "__main__":
    main()
