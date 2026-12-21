import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    FeatureSnapshotStatus,
    PredictionStatus,
    PredictionType,
    PredictiveModelStatus,
    PredictiveModelType,
)


class FeatureSnapshotCreateRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=500)


class BaselinePredictionCreateRequest(BaseModel):
    snapshot_id: uuid.UUID | None = None


class PredictiveModelVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    model_name: str
    version_identifier: str
    model_type: PredictiveModelType
    prediction_target: str
    prediction_horizon_days: int | None
    feature_schema_version: str
    status: PredictiveModelStatus
    training_dataset_metadata: dict[str, Any] | None
    evaluation_metadata: dict[str, Any] | None
    calibration_metadata: dict[str, Any] | None
    activated_at: datetime | None
    created_at: datetime


class ProspectFeatureSnapshotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_lead_id: uuid.UUID
    organisation_id: uuid.UUID | None
    contact_id: uuid.UUID | None
    snapshot_at: datetime
    feature_schema_version: str
    feature_extraction_version: str
    status: FeatureSnapshotStatus
    observed_features: dict[str, Any]
    derived_features: dict[str, Any]
    missing_features: list[str]
    provenance_references: list[dict[str, Any]]
    source_observation_timestamps: dict[str, Any]
    freshness_status: str
    historical_reconstruction_note: str
    created_by_membership_id: uuid.UUID | None
    created_at: datetime


class ProspectPredictionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    workspace_id: uuid.UUID
    prospect_feature_snapshot_id: uuid.UUID
    workspace_lead_id: uuid.UUID
    model_version_id: uuid.UUID
    prediction_type: PredictionType
    score_value: Decimal | None
    probability: Decimal | None
    score_label: str
    confidence_level: str
    uncertainty_reason: str
    explanation: dict[str, Any]
    supporting_feature_references: list[str]
    status: PredictionStatus
    predicted_at: datetime
    created_by_membership_id: uuid.UUID | None
    created_at: datetime
