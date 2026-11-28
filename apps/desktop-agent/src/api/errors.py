"""
How a failed /api request answers: an HTTP status and { code, message }, with the same
codes as the WebSocket's `error` (PROTOCOL.md, "HTTP"). A wrong token stays a plain 403.
"""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from core.errors import AppError
from core.logging import get_logger

log = get_logger(__name__)

STATUS = {"invalid": 400, "not_found": 404, "unsupported": 422, "no_git": 422, "timeout": 504, "error": 500}
DEFAULT_STATUS = 409            # conflict and the git codes: the request was fine, the state isn't


def status_for(code: str) -> int:
    return STATUS.get(code, DEFAULT_STATUS)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error(request: Request, exc: AppError) -> JSONResponse:
        log.warning("%s %s failed: %s", request.method, request.url.path, exc.message)
        return JSONResponse({"code": exc.code, "message": exc.message}, status_code=status_for(exc.code))

    @app.exception_handler(RequestValidationError)
    async def bad_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse({"code": "invalid", "message": "Bad request"}, status_code=400)
