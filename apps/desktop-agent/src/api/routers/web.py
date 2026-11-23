"""
Serves the phone frontend.

Two frontends exist while apps/web catches up with apps/mobile-web (ADR 0002):

- app (`--web-ui app`): the static export of apps/web (`npm run build` -> apps/web/out).
  Nothing in it is secret, so all of it is served without the token, the page included:
  the app itself explains a missing or refused link (its NoComputer screen) and, once
  installed, must start without one. Every API call and the socket still need the token.
  A path that isn't a file but looks like a page falls back to index.html, so client-side
  views survive a reload.
- legacy (the default until apps/web reaches parity): apps/mobile-web as source files,
  index.html plus /src. Its page needs the token, as before.
"""
from __future__ import annotations

import mimetypes
from pathlib import Path, PurePosixPath

from fastapi import APIRouter, Depends, FastAPI
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException     # what StaticFiles raises (FastAPI's is a subclass)
from starlette.requests import Request
from starlette.types import Scope

from api.dependencies import Services, get_services
from config import Settings

# Windows can map .js to text/plain via the registry, and browsers refuse to run
# ES modules served that way.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("application/manifest+json", ".webmanifest")

PAGE = "index.html"
LEGACY_ASSETS = "/src"
HASHED_ASSETS = "/_next/static/"           # file names change with their content
EXPIRED_PAGE = "<h3>Link expired. Scan the QR code shown on your PC again.</h3>"

NO_STORE = "no-store"
REVALIDATE = "no-cache"
IMMUTABLE = "public, max-age=31536000, immutable"

router = APIRouter(tags=["web"])


def phone_page(services: Services, token: str) -> HTMLResponse:
    """index.html. The legacy page is only served with the secret link token."""
    if services.settings.legacy_web and not services.auth.is_authorized(token):
        return HTMLResponse(EXPIRED_PAGE, status_code=403)
    page = (services.settings.web_root / PAGE).read_text(encoding="utf-8")
    return HTMLResponse(page, headers={"Cache-Control": NO_STORE})


@router.get("/", response_class=HTMLResponse)
def root(t: str = "", services: Services = Depends(get_services)) -> HTMLResponse:
    return phone_page(services, t)


class ExportFiles(StaticFiles):
    """The static export, with the page gated by the token and a fallback to it."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        if PurePosixPath(path).name == PAGE:
            return self._page(scope)
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or "." in PurePosixPath(path).name:
                raise                               # a missing script stays a 404, not HTML
            return self._page(scope)

    @staticmethod
    def _page(scope: Scope) -> Response:
        request = Request(scope)
        return phone_page(request.app.state.services, request.query_params.get("t", ""))


def mount_web(app: FastAPI, settings: Settings) -> None:
    """Call after every other router, so /api, /ws and /health win over the files."""
    root = settings.web_root
    if settings.legacy_web:
        app.mount(LEGACY_ASSETS, StaticFiles(directory=root / "src"), name="assets")
    else:
        app.mount("/", ExportFiles(directory=root), name="web")

    @app.middleware("http")
    async def cache_headers(request, call_next):
        """Hashed files can be cached forever; anything else is re-checked on every load,
        so a new build or an edited legacy file shows up without a stale cache."""
        response = await call_next(request)
        path = request.url.path
        if "cache-control" in response.headers or path.startswith(("/api/", "/ws", "/health")):
            return response
        response.headers["Cache-Control"] = IMMUTABLE if path.startswith(HASHED_ASSETS) else REVALIDATE
        return response


def frontend_missing(settings: Settings) -> str | None:
    """A message for the user when there is nothing to serve, else None."""
    page = settings.web_root / PAGE
    if page.exists():
        return None
    if settings.legacy_web or settings.web_dir is not None:
        return f"Phone frontend missing: {page}"
    return (f"Phone app not built yet: {page} is missing.\n"
            f"  Build it once with:  cd {Path('apps', 'web')} && npm ci && npm run build\n"
            f"  (or start without --web-ui app to use the old phone page)")
