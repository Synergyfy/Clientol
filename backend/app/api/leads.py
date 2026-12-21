import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import LeadStatus
from app.schemas.assessment import LeadAssessmentResponse
from app.schemas.intelligence import (
    LeadCreate,
    LeadQualify,
    LeadResponse,
    LeadUpdate,
)
from app.services import assessment as assessment_service
from app.services import leads
from app.services.errors import DuplicateRecordError

router = APIRouter(prefix="/workspaces/{workspace_id}/leads", tags=["leads"])


def _service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, DuplicateRecordError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="The lead conflicts with existing data",
    )


@router.get(
    "",
    response_model=list[LeadResponse],
    summary="List workspace leads",
)
def read_leads(
    lead_status: LeadStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    include_archived: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[LeadResponse]:
    return [
        LeadResponse.model_validate(lead)
        for lead in leads.list_leads(
            db,
            workspace_id=access.workspace.id,
            status=lead_status,
            search=search,
            include_archived=include_archived,
            limit=limit,
            offset=offset,
        )
    ]


@router.post(
    "",
    response_model=LeadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace lead",
)
def create_lead(
    payload: LeadCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> LeadResponse:
    try:
        lead = leads.create_lead(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (DuplicateRecordError, ValueError) as exc:
        raise _service_error(exc) from exc
    return LeadResponse.model_validate(lead)


@router.get(
    "/{lead_id}",
    response_model=LeadResponse,
    summary="Get a workspace lead",
)
def read_lead(
    lead_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_READ)
    ),
    db: Session = Depends(get_db),
) -> LeadResponse:
    lead = leads.get_lead(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    if lead is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead not found",
        )
    return LeadResponse.model_validate(lead)


@router.get(
    "/{lead_id}/assessment",
    response_model=LeadAssessmentResponse,
    summary="Get the deterministic ICP assessment for a lead",
)
def read_lead_assessment(
    lead_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_READ)
    ),
    db: Session = Depends(get_db),
) -> LeadAssessmentResponse:
    lead = leads.get_lead(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    if lead is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead not found",
        )
    return assessment_service.assess_lead(
        db,
        workspace_id=access.workspace.id,
        lead=lead,
    )


@router.patch(
    "/{lead_id}",
    response_model=LeadResponse,
    summary="Update workspace lead status, assignment, notes or links",
)
def update_lead(
    lead_id: uuid.UUID,
    payload: LeadUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> LeadResponse:
    lead = leads.get_lead(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    if lead is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead not found",
        )
    try:
        updated = leads.update_lead(
            db,
            workspace_id=access.workspace.id,
            lead=lead,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except (DuplicateRecordError, ValueError) as exc:
        raise _service_error(exc) from exc
    return LeadResponse.model_validate(updated)


@router.post(
    "/{lead_id}/qualify",
    response_model=LeadResponse,
    summary="Record an explicit lead qualification decision",
)
def qualify_lead(
    lead_id: uuid.UUID,
    payload: LeadQualify,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.LEADS_QUALIFY)
    ),
    db: Session = Depends(get_db),
) -> LeadResponse:
    lead = leads.get_lead(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    if lead is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead not found",
        )
    try:
        qualified = leads.qualify_lead(
            db,
            workspace_id=access.workspace.id,
            lead=lead,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except ValueError as exc:
        raise _service_error(exc) from exc
    return LeadResponse.model_validate(qualified)
