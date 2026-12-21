import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.predictions import (
    BaselinePredictionCreateRequest,
    FeatureSnapshotCreateRequest,
    PredictiveModelVersionResponse,
    ProspectFeatureSnapshotResponse,
    ProspectPredictionResponse,
)
from app.services import leads as leads_service
from app.services import prediction as prediction_service
from app.services.errors import PredictionStateError, PredictionValidationError

router = APIRouter(
    prefix="/workspaces/{workspace_id}",
    tags=["predictions"],
)


def _get_lead_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
):
    lead = leads_service.get_lead(
        db,
        workspace_id=workspace_id,
        lead_id=lead_id,
    )
    if lead is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lead not found",
        )
    return lead


@router.post(
    "/leads/{lead_id}/feature-snapshots",
    response_model=ProspectFeatureSnapshotResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Capture an immutable point-in-time feature snapshot for a lead",
)
def create_lead_feature_snapshot(
    lead_id: uuid.UUID,
    payload: FeatureSnapshotCreateRequest | None = None,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PREDICTIONS_GENERATE)
    ),
    db: Session = Depends(get_db),
) -> ProspectFeatureSnapshotResponse:
    del payload
    lead = _get_lead_or_404(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    snapshot = prediction_service.create_feature_snapshot(
        db,
        workspace_id=access.workspace.id,
        lead=lead,
        actor_membership=access.membership,
    )
    return ProspectFeatureSnapshotResponse.model_validate(snapshot)


@router.get(
    "/leads/{lead_id}/feature-snapshots",
    response_model=list[ProspectFeatureSnapshotResponse],
    summary="List point-in-time feature snapshots for a lead",
)
def read_lead_feature_snapshots(
    lead_id: uuid.UUID,
    limit: int = Query(default=20, ge=1, le=100),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PREDICTIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ProspectFeatureSnapshotResponse]:
    _get_lead_or_404(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    return [
        ProspectFeatureSnapshotResponse.model_validate(item)
        for item in prediction_service.list_feature_snapshots(
            db,
            workspace_id=access.workspace.id,
            lead_id=lead_id,
            limit=limit,
        )
    ]


@router.post(
    "/leads/{lead_id}/baseline-predictions",
    response_model=ProspectPredictionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate a deterministic Stage 0 Readiness/Fit Baseline for a lead",
)
def create_lead_baseline_prediction(
    lead_id: uuid.UUID,
    payload: BaselinePredictionCreateRequest | None = None,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PREDICTIONS_GENERATE)
    ),
    db: Session = Depends(get_db),
) -> ProspectPredictionResponse:
    lead = _get_lead_or_404(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    try:
        prediction = prediction_service.generate_stage0_baseline_prediction(
            db,
            workspace_id=access.workspace.id,
            lead=lead,
            actor_membership=access.membership,
            snapshot_id=payload.snapshot_id if payload else None,
        )
    except (PredictionValidationError, PredictionStateError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    return ProspectPredictionResponse.model_validate(prediction)


@router.get(
    "/leads/{lead_id}/predictions",
    response_model=list[ProspectPredictionResponse],
    summary="List persisted predictions and baselines for a lead",
)
def read_lead_predictions(
    lead_id: uuid.UUID,
    limit: int = Query(default=20, ge=1, le=100),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PREDICTIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ProspectPredictionResponse]:
    _get_lead_or_404(
        db,
        workspace_id=access.workspace.id,
        lead_id=lead_id,
    )
    return [
        ProspectPredictionResponse.model_validate(item)
        for item in prediction_service.list_lead_predictions(
            db,
            workspace_id=access.workspace.id,
            lead_id=lead_id,
            limit=limit,
        )
    ]


@router.get(
    "/predictive-models",
    response_model=list[PredictiveModelVersionResponse],
    summary="List registered predictive model and baseline versions",
)
def read_predictive_models(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.PREDICTIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[PredictiveModelVersionResponse]:
    del access
    return [
        PredictiveModelVersionResponse.model_validate(item)
        for item in prediction_service.list_model_versions(db)
    ]
