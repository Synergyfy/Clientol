import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission, role_has_permission
from app.db.session import get_db
from app.discovery.base import ConnectorError
from app.discovery import people_save_service, people_service
from app.discovery.people_service import PeopleDiscoveryUnavailableError
from app.schemas.people_discovery import (
    PeopleDiscoveryCapabilityResponse,
    PeopleDiscoverySaveRequest,
    PeopleDiscoverySaveResponse,
    PeopleDiscoverySearchRequest,
    PeopleDiscoverySearchResponse,
)

router = APIRouter(
    prefix="/workspaces/{workspace_id}/organisations/{organisation_id}/people-discovery",
    tags=["people-discovery"],
)


def _api_error(
    status_code: int,
    code: str,
    message: str,
) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )


def _people_error(exc: Exception) -> HTTPException:
    if isinstance(exc, PeopleDiscoveryUnavailableError):
        return _api_error(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "people_discovery_unavailable",
            str(exc),
        )
    if isinstance(exc, LookupError):
        return _api_error(
            status.HTTP_404_NOT_FOUND,
            "organisation_not_found",
            "Organisation not found",
        )
    if isinstance(exc, ConnectorError):
        validation_codes = {
            "unsupported_filter",
            "invalid_query",
            "company_match_required",
            "ambiguous_company_match",
            "invalid_cursor",
            "invalid_filter_value",
            "invalid_selection",
            "search_expired",
            "stale_search",
        }
        if exc.code in validation_codes:
            return _api_error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                exc.code,
                exc.message,
            )
        if exc.code == "rate_limited":
            return _api_error(
                status.HTTP_429_TOO_MANY_REQUESTS,
                exc.code,
                exc.message,
            )
        if exc.code in {
            "configuration_error",
            "provider_authentication_error",
            "rate_limiter_unavailable",
        }:
            return _api_error(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                exc.code,
                exc.message,
            )
        if exc.code == "timeout":
            return _api_error(
                status.HTTP_504_GATEWAY_TIMEOUT,
                exc.code,
                exc.message,
            )
        if exc.code == "not_found":
            return _api_error(
                status.HTTP_404_NOT_FOUND,
                exc.code,
                exc.message,
            )
        return _api_error(
            status.HTTP_502_BAD_GATEWAY,
            exc.code,
            exc.message,
        )
    if isinstance(exc, ValueError):
        return _api_error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "invalid_request",
            str(exc),
        )
    return _api_error(
        status.HTTP_500_INTERNAL_SERVER_ERROR,
        "people_discovery_internal_error",
        "The people-discovery request failed",
    )


@router.get(
    "",
    response_model=PeopleDiscoveryCapabilityResponse,
    summary="Get company-scoped people-discovery availability and capabilities",
)
def read_people_discovery_capabilities(
    organisation_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PROSPECTS_READ)
    ),
    db: Session = Depends(get_db),
) -> PeopleDiscoveryCapabilityResponse:
    try:
        return people_service.get_people_discovery_capabilities(
            db,
            workspace_id=access.workspace.id,
            organisation_id=organisation_id,
        )
    except Exception as exc:
        raise _people_error(exc) from exc


@router.post(
    "/review",
    response_model=PeopleDiscoverySaveResponse,
    summary="Review selected people for duplicate and governance warnings",
)
def review_people(
    organisation_id: uuid.UUID,
    payload: PeopleDiscoverySaveRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> PeopleDiscoverySaveResponse:
    try:
        return people_save_service.review_people(
            db,
            workspace_id=access.workspace.id,
            organisation_id=organisation_id,
            request=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _people_error(exc) from exc


@router.post(
    "/save",
    response_model=PeopleDiscoverySaveResponse,
    summary="Save selected provider people as workspace-owned contacts",
)
def save_people(
    organisation_id: uuid.UUID,
    payload: PeopleDiscoverySaveRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONTACTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> PeopleDiscoverySaveResponse:
    try:
        return people_save_service.save_people(
            db,
            workspace_id=access.workspace.id,
            organisation_id=organisation_id,
            request=payload,
            actor_user_id=access.membership.user_id,
            can_create_leads=role_has_permission(
                access.membership.role,
                Permission.LEADS_MANAGE,
            ),
        )
    except Exception as exc:
        raise _people_error(exc) from exc


@router.post(
    "/search",
    response_model=PeopleDiscoverySearchResponse,
    summary="Search the approved people provider within one visible organisation",
)
def search_people(
    organisation_id: uuid.UUID,
    payload: PeopleDiscoverySearchRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PROSPECTS_READ)
    ),
    db: Session = Depends(get_db),
) -> PeopleDiscoverySearchResponse:
    try:
        return people_service.search_people(
            db,
            workspace_id=access.workspace.id,
            organisation_id=organisation_id,
            request=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _people_error(exc) from exc
