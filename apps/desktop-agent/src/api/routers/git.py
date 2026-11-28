"""
/api/git: the phone's Git screens. Plain (not async) functions on purpose: FastAPI runs
them on its thread pool, so a push that takes seconds never holds up live editing on
the WebSocket. Failures are AppErrors, turned into { code, message } by api/errors.py.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from api.dependencies import Services, get_services, require_token
from api.schemas.git import (
    BranchesOut, CheckoutRequest, CommitOut, CommitRequest, DiffOut, LogOut, PullOut, PushOut, StageRequest,
    StatusOut,
)
from modules.git.service import MAX_LOG

router = APIRouter(prefix="/api/git", tags=["git"], dependencies=[Depends(require_token)])


@router.get("/status", response_model=StatusOut)
def status(services: Services = Depends(get_services)) -> StatusOut:
    return StatusOut.of(services.git.status())


@router.get("/diff", response_model=DiffOut)
def diff(path: str, staged: bool = False, services: Services = Depends(get_services)) -> DiffOut:
    return DiffOut.of(services.git.diff(path, staged=staged))


@router.post("/stage", response_model=StatusOut)
def stage(body: StageRequest, services: Services = Depends(get_services)) -> StatusOut:
    return StatusOut.of(services.git.stage(body.paths, staged=body.staged))


@router.post("/commit", response_model=CommitOut)
def commit(body: CommitRequest, services: Services = Depends(get_services)) -> CommitOut:
    return CommitOut.of(services.git.commit(body.message))


@router.post("/push", response_model=PushOut)
def push(services: Services = Depends(get_services)) -> PushOut:
    result = services.git.push()
    return PushOut(remote=result.remote, target=result.target, commits=result.commits,
                   head=CommitOut.of(result.head), url=result.url)


@router.post("/pull", response_model=PullOut)
def pull(services: Services = Depends(get_services)) -> PullOut:
    result = services.git.pull()
    return PullOut(target=result.target, commits=result.commits)


@router.get("/branches", response_model=BranchesOut)
def branches(services: Services = Depends(get_services)) -> BranchesOut:
    return BranchesOut.of(services.git.branches())


@router.post("/checkout", response_model=StatusOut)
def checkout(body: CheckoutRequest, services: Services = Depends(get_services)) -> StatusOut:
    return StatusOut.of(services.git.checkout(body.branch, create=body.create))


@router.get("/log", response_model=LogOut)
def log(limit: int = Query(50, ge=1, le=MAX_LOG), services: Services = Depends(get_services)) -> LogOut:
    return LogOut(commits=[CommitOut.of(c) for c in services.git.log(limit)])
