import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission, role_has_permission
from app.db.session import get_db
from app.models.enums import OpportunityStage, OpportunityStatus
from app.schemas.opportunities import (
    OpportunityCloseRequest,
    OpportunityCreate,
    OpportunityHistoryEvent,
    OpportunityQualifyRequest,
    OpportunityReopenRequest,
    OpportunityResponse,
    OpportunityStageChange,
    OpportunityUpdate,
)
from app.services import opportunities
from app.services.errors import (
    OpportunityDuplicateError,
    OpportunityStateError,
    OpportunityValidationError,
)

router = APIRouter(
    prefix="/workspaces/{workspace_id}/opportunities",
    tags=["opportunities"],
)


def _opportunity_error(exc: Exception) -> HTTPException:
    if isinstance(exc, OpportunityDuplicateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "opportunity_duplicate",
                "message": str(exc),
                "existing_id": exc.existing_id,
            },
        )
    if isinstance(exc, OpportunityStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "opportunity_state_conflict",
                "message": str(exc),
            },
        )
    if isinstance(exc, OpportunityValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "opportunity_validation_error",
                "message": str(exc),
            },
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "opportunity_conflict",
            "message": "The opportunity request conflicts with existing data.",
        },
    )


def _get_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity_id: uuid.UUID,
):
    opp = opportunities.get_opportunity(
        db,
        workspace_id=workspace_id,
        opportunity_id=opportunity_id,
    )
    if opp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Opportunity not found",
        )
    return opp


@router.get(
    "",
    response_model=list[OpportunityResponse],
    summary="List workspace opportunities",
)
def read_opportunities(
    response: Response,
    status_filter: OpportunityStatus | None = Query(default=None, alias="status"),
    stage: OpportunityStage | None = None,
    search: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[OpportunityResponse]:
    total = opportunities.count_opportunities(
        db,
        workspace_id=access.workspace.id,
        status=status_filter,
        stage=stage,
        search=search,
    )
    response.headers["X-Total-Count"] = str(total)
    return [
        OpportunityResponse.model_validate(item)
        for item in opportunities.list_opportunities(
            db,
            workspace_id=access.workspace.id,
            status=status_filter,
            stage=stage,
            search=search,
            limit=limit,
            offset=offset,
        )
    ]


@router.post(
    "",
    response_model=OpportunityResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace opportunity",
)
def create_opportunity(
    payload: OpportunityCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    can_qualify = role_has_permission(
        access.membership.role,
        Permission.OPPORTUNITIES_QUALIFY,
    )
    try:
        opp = opportunities.create_opportunity(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_membership=access.membership,
            can_qualify=can_qualify,
        )
    except (
        OpportunityDuplicateError,
        OpportunityStateError,
        OpportunityValidationError,
    ) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(opp)


@router.get(
    "/{opportunity_id}",
    response_model=OpportunityResponse,
    summary="Get opportunity details",
)
def read_opportunity(
    opportunity_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_READ)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    return OpportunityResponse.model_validate(opp)


@router.patch(
    "/{opportunity_id}",
    response_model=OpportunityResponse,
    summary="Update opportunity details",
)
def update_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.update_opportunity(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/stage",
    response_model=OpportunityResponse,
    summary="Change opportunity stage",
)
def change_opportunity_stage(
    opportunity_id: uuid.UUID,
    payload: OpportunityStageChange,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.change_stage(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/qualify",
    response_model=OpportunityResponse,
    summary="Confirm opportunity qualification",
)
def qualify_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityQualifyRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_QUALIFY)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.mark_qualified(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/won",
    response_model=OpportunityResponse,
    summary="Mark opportunity as won",
)
def win_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityCloseRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_CLOSE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.mark_won(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/lost",
    response_model=OpportunityResponse,
    summary="Mark opportunity as lost",
)
def lose_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityCloseRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_CLOSE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.mark_lost(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/disqualify",
    response_model=OpportunityResponse,
    summary="Disqualify opportunity",
)
def disqualify_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityCloseRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_CLOSE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.disqualify(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.post(
    "/{opportunity_id}/reopen",
    response_model=OpportunityResponse,
    summary="Reopen a closed opportunity",
)
def reopen_opportunity(
    opportunity_id: uuid.UUID,
    payload: OpportunityReopenRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_CLOSE)
    ),
    db: Session = Depends(get_db),
) -> OpportunityResponse:
    opp = _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    try:
        updated = opportunities.reopen_opportunity(
            db,
            workspace_id=access.workspace.id,
            opportunity=opp,
            payload=payload,
            actor_membership=access.membership,
        )
    except (OpportunityStateError, OpportunityValidationError) as exc:
        raise _opportunity_error(exc) from exc
    return OpportunityResponse.model_validate(updated)


@router.get(
    "/{opportunity_id}/history",
    response_model=list[OpportunityHistoryEvent],
    summary="Get opportunity lifecycle audit history",
)
def read_opportunity_history(
    opportunity_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.OPPORTUNITIES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[OpportunityHistoryEvent]:
    _get_or_404(
        db,
        workspace_id=access.workspace.id,
        opportunity_id=opportunity_id,
    )
    return [
        OpportunityHistoryEvent.model_validate(event)
        for event in opportunities.list_history(
            db,
            workspace_id=access.workspace.id,
            opportunity_id=opportunity_id,
        )
    ]
