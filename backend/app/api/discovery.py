from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.discovery.base import ConnectorError
from app.discovery import service as discovery
from app.schemas.discovery import (
    DiscoveryConversionResponse,
    DiscoveryConvertRequest,
    DiscoverySearchRequest,
    DiscoverySearchResponse,
    DiscoverySourceState,
)
from app.services.errors import DuplicateRecordError, RecordNotWritableError

router = APIRouter(
    prefix="/workspaces/{workspace_id}/discovery",
    tags=["prospect-discovery"],
)


def _service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, DuplicateRecordError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    if isinstance(exc, ConnectorError):
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=exc.message,
        )
    if isinstance(exc, RecordNotWritableError):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        )
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="The discovery request failed",
    )


@router.get(
    "/sources",
    response_model=list[DiscoverySourceState],
    summary="List approved and pending discovery sources",
)
def read_discovery_sources(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PROSPECTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[DiscoverySourceState]:
    return discovery.list_discovery_sources(
        db,
        workspace_id=access.workspace.id,
    )


@router.post(
    "/search",
    response_model=DiscoverySearchResponse,
    summary="Search eligible approved connectors",
)
def search_discovery(
    payload: DiscoverySearchRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PROSPECTS_READ)
    ),
    db: Session = Depends(get_db),
) -> DiscoverySearchResponse:
    try:
        return discovery.search_discovery(
            db,
            workspace_id=access.workspace.id,
            request=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc


@router.post(
    "/convert",
    response_model=DiscoveryConversionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Convert an approved-source result into a workspace lead",
)
def convert_discovery_result(
    payload: DiscoveryConvertRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DiscoveryConversionResponse:
    try:
        return discovery.convert_discovery_result(
            db,
            workspace_id=access.workspace.id,
            request=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _service_error(exc) from exc
