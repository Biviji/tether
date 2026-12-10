"""
Wiring between FastAPI and the services. main.create_app() builds one Services
object and stores it on app.state; routers get it through these dependencies,
so tests can build an app with whatever services they like.
"""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, HTTPException, Query, status
from starlette.requests import HTTPConnection

from config import Settings
from modules.auth.service import AuthService
from modules.check.service import CheckService
from modules.connections.service import ConnectionRegistry
from modules.files.service import FileService
from modules.git.service import GitService
from modules.sync.service import SyncService
from modules.terminal.service import TerminalService


@dataclass(frozen=True)
class Services:
    settings: Settings
    auth: AuthService
    files: FileService
    sync: SyncService
    connections: ConnectionRegistry
    git: GitService
    terminal: TerminalService
    check: CheckService


def get_services(conn: HTTPConnection) -> Services:
    """Works for both HTTP requests and WebSockets."""
    return conn.app.state.services


def require_token(t: str = Query(""), services: Services = Depends(get_services)) -> None:
    """HTTP guard: the secret link token must be in ?t=."""
    if not services.auth.is_authorized(t):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="forbidden")
