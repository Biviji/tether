"""
Serves the phone frontend (apps/mobile-web): the page itself needs the token,
its scripts and styles under /src don't (they contain no secrets).
"""
from __future__ import annotations

import mimetypes
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from api.dependencies import Services, get_services

# Windows can map .js to text/plain via the registry, and browsers refuse to run
# ES modules served that way.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

ASSETS_PREFIX = "/src"
EXPIRED_PAGE = "<h3>Link expired. Scan the QR code shown on your PC again.</h3>"

router = APIRouter(tags=["web"])


@router.get("/", response_class=HTMLResponse)
def phone_page(t: str = "", services: Services = Depends(get_services)) -> HTMLResponse:
    if not services.auth.is_authorized(t):
        return HTMLResponse(EXPIRED_PAGE, status_code=403)
    page = (services.settings.web_dir / "index.html").read_text(encoding="utf-8")
    return HTMLResponse(page, headers={"Cache-Control": "no-store"})


def mount_assets(app: FastAPI, web_dir: Path) -> None:
    app.mount(ASSETS_PREFIX, StaticFiles(directory=web_dir / "src"), name="assets")

    @app.middleware("http")
    async def revalidate_assets(request, call_next):
        """Make the phone re-check JS/CSS on every load, so edits show up without a stale cache."""
        response = await call_next(request)
        if request.url.path.startswith(ASSETS_PREFIX + "/"):
            response.headers["Cache-Control"] = "no-cache"
        return response
