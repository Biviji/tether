from __future__ import annotations

from fastapi import APIRouter, Depends

from api.dependencies import Services, get_services, require_token
from api.schemas.file import FileListResponse

router = APIRouter(prefix="/api", tags=["files"], dependencies=[Depends(require_token)])


@router.get("/files", response_model=FileListResponse)
def list_files(services: Services = Depends(get_services)) -> FileListResponse:
    listing = services.files.list_files()
    return FileListResponse(root=listing.root_name, files=listing.files, folders=listing.folders)
