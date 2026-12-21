import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.delivery import (
    CampaignExecutionResponse,
    DeliveryAttemptResponse,
    DeliveryProcessRequest,
    DeliveryProcessResponse,
    DeliveryRecoveryResponse,
    DeliverySettingsResponse,
    DeliverySettingsUpdate,
)
from app.services import email_delivery, outreach
from app.services.errors import (
    CampaignValidationError,
    DeliveryConfigurationError,
    DeliveryStateError,
    DeliveryValidationError,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["delivery"])


def _delivery_error(exc: Exception) -> HTTPException:
    if isinstance(exc, DeliveryStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "delivery_state_conflict", "message": str(exc)},
        )
    if isinstance(exc, (DeliveryValidationError, CampaignValidationError)):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "delivery_validation_error", "message": str(exc)},
        )
    if isinstance(exc, DeliveryConfigurationError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "delivery_configuration_error", "message": str(exc)},
        )
    if isinstance(exc, LookupError):
        return HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "validation_error", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "delivery_conflict",
            "message": "The delivery request conflicts with existing data.",
        },
    )


def _get_campaign_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
):
    campaign = outreach.get_campaign(
        db,
        workspace_id=workspace_id,
        campaign_id=campaign_id,
    )
    if campaign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campaign not found",
        )
    return campaign


def _get_execution_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
):
    execution = email_delivery.get_execution(
        db,
        workspace_id=workspace_id,
        campaign_id=campaign_id,
    )
    if execution is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campaign execution not found",
        )
    return execution


@router.get(
    "/delivery-settings",
    response_model=DeliverySettingsResponse,
    summary="Get workspace delivery controls",
)
def read_delivery_settings(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_READ)
    ),
    db: Session = Depends(get_db),
) -> DeliverySettingsResponse:
    settings = email_delivery.get_delivery_settings(
        db,
        workspace_id=access.workspace.id,
    )
    db.commit()
    return DeliverySettingsResponse.model_validate(settings)


@router.put(
    "/delivery-settings",
    response_model=DeliverySettingsResponse,
    summary="Update workspace delivery limits, quiet hours or emergency stop",
)
def update_delivery_settings(
    payload: DeliverySettingsUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DeliverySettingsResponse:
    try:
        settings = email_delivery.update_delivery_settings(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return DeliverySettingsResponse.model_validate(settings)


@router.post(
    "/campaigns/{campaign_id}/activate",
    response_model=CampaignExecutionResponse,
    summary="Activate an approved campaign with a bound sender account",
)
def activate_campaign(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_ACTIVATE)
    ),
    db: Session = Depends(get_db),
) -> CampaignExecutionResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        execution = email_delivery.activate_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return email_delivery.execution_response(execution)


@router.get(
    "/campaigns/{campaign_id}/execution",
    response_model=CampaignExecutionResponse,
    summary="Get campaign execution status",
)
def read_execution(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_READ)
    ),
    db: Session = Depends(get_db),
) -> CampaignExecutionResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    return email_delivery.execution_response(execution)


@router.post(
    "/campaigns/{campaign_id}/execution/pause",
    response_model=CampaignExecutionResponse,
    summary="Pause campaign execution",
)
def pause_execution(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_PAUSE)
    ),
    db: Session = Depends(get_db),
) -> CampaignExecutionResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        execution = email_delivery.pause_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return email_delivery.execution_response(execution)


@router.post(
    "/campaigns/{campaign_id}/execution/resume",
    response_model=CampaignExecutionResponse,
    summary="Resume paused campaign execution",
)
def resume_execution(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_RESUME)
    ),
    db: Session = Depends(get_db),
) -> CampaignExecutionResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        execution = email_delivery.resume_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return email_delivery.execution_response(execution)


@router.post(
    "/campaigns/{campaign_id}/execution/cancel",
    response_model=CampaignExecutionResponse,
    summary="Cancel campaign execution",
)
def cancel_execution(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_CANCEL)
    ),
    db: Session = Depends(get_db),
) -> CampaignExecutionResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        execution = email_delivery.cancel_execution(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return email_delivery.execution_response(execution)


@router.get(
    "/campaigns/{campaign_id}/delivery-attempts",
    response_model=list[DeliveryAttemptResponse],
    summary="List recipient-level delivery attempts",
)
def read_delivery_attempts(
    campaign_id: uuid.UUID,
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[DeliveryAttemptResponse]:
    _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    attempts = email_delivery.list_attempts(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
        limit=limit,
        offset=offset,
    )
    return [email_delivery.attempt_response(attempt) for attempt in attempts]


@router.get(
    "/delivery-attempts/{attempt_id}",
    response_model=DeliveryAttemptResponse,
    summary="Get one delivery attempt",
)
def read_delivery_attempt(
    attempt_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_READ)
    ),
    db: Session = Depends(get_db),
) -> DeliveryAttemptResponse:
    attempt = email_delivery.get_attempt(
        db,
        workspace_id=access.workspace.id,
        attempt_id=attempt_id,
    )
    if attempt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Delivery attempt not found",
        )
    return email_delivery.attempt_response(attempt)


@router.post(
    "/campaigns/{campaign_id}/execution/process",
    response_model=DeliveryProcessResponse,
    summary="Process a bounded batch of due deliveries",
)
def process_execution(
    campaign_id: uuid.UUID,
    payload: DeliveryProcessRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DeliveryProcessResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        processed = email_delivery.process_execution(
            db,
            execution=execution,
            limit=payload.limit,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    db.refresh(execution)
    return DeliveryProcessResponse(
        **email_delivery.execution_response(execution).model_dump(),
        processed_count=processed,
    )


@router.post(
    "/campaigns/{campaign_id}/execution/recover",
    response_model=DeliveryRecoveryResponse,
    summary="Recover stale in-progress delivery attempts safely",
)
def recover_execution(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.DELIVERIES_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> DeliveryRecoveryResponse:
    execution = _get_execution_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        recovered = email_delivery.recover_stale_attempts(
            db,
            execution=execution,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _delivery_error(exc) from exc
    return DeliveryRecoveryResponse(
        recovered_count=recovered,
        message=(
            f"Recovered {recovered} stale delivery attempt(s) as uncertain."
        ),
    )
