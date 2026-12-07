"""
Syntax check of C and C++ as it is typed. Plain HTTP: one question, one answer.

Sync on purpose: FastAPI runs it in its thread pool, so a compiler taking a second never
holds up the event loop, where editing and run output live.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from api.dependencies import Services, get_services, require_token
from api.schemas.check import CheckIn, CheckOut

router = APIRouter(prefix="/api", tags=["check"], dependencies=[Depends(require_token)])


@router.post("/check", response_model=CheckOut)
def check(body: CheckIn, services: Services = Depends(get_services)) -> CheckOut:
    return CheckOut.of(services.check.check(body.path, body.text))
