import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    FeatureSnapshotStatus,
    PredictionStatus,
    PredictionType,
    PredictiveModelStatus,
    PredictiveModelType,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.intelligence import Contact, Organisation
    from app.models.lead import WorkspaceLead
    from app.models.workspace import Workspace, WorkspaceMembership


class PredictiveModelVersion(Base):
    """Registry of predictive model and deterministic baseline versions."""

    __tablename__ = "predictive_model_versions"
    __table_args__ = (
        CheckConstraint("model_name <> ''", name="model_name_not_empty"),
        CheckConstraint("version_identifier <> ''", name="version_not_empty"),
        CheckConstraint(
            "prediction_horizon_days IS NULL OR prediction_horizon_days > 0",
            name="prediction_horizon_positive",
        ),
        CheckConstraint(
            "status NOT IN ('validated', 'active') OR "
            "(training_dataset_metadata IS NOT NULL AND evaluation_metadata IS NOT NULL)",
            name="validated_or_active_requires_evaluation",
        ),
        UniqueConstraint(
            "model_name",
            "version_identifier",
            name="uq_predictive_model_versions_name_version",
        ),
        Index("ix_predictive_model_versions_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    model_name: Mapped[str] = mapped_column(String(150), nullable=False)
    version_identifier: Mapped[str] = mapped_column(String(60), nullable=False)
    model_type: Mapped[PredictiveModelType] = mapped_column(
        Enum(
            PredictiveModelType,
            name="predictive_model_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=False,
    )
    prediction_target: Mapped[str] = mapped_column(String(200), nullable=False)
    prediction_horizon_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    feature_schema_version: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[PredictiveModelStatus] = mapped_column(
        Enum(
            PredictiveModelStatus,
            name="predictive_model_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=PredictiveModelStatus.DRAFT,
        server_default=PredictiveModelStatus.DRAFT.value,
    )
    training_dataset_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    evaluation_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    calibration_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB,
        nullable=True,
    )
    activated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class ProspectFeatureSnapshot(Base):
    """Immutable point-in-time feature snapshot for a workspace lead."""

    __tablename__ = "prospect_feature_snapshots"
    __table_args__ = (
        CheckConstraint(
            "feature_schema_version <> ''",
            name="feature_schema_version_not_empty",
        ),
        CheckConstraint(
            "feature_extraction_version <> ''",
            name="feature_extraction_version_not_empty",
        ),
        Index(
            "ix_prospect_feature_snapshots_workspace_lead_at",
            "workspace_id",
            "workspace_lead_id",
            "snapshot_at",
        ),
        Index(
            "ix_prospect_feature_snapshots_workspace_created",
            "workspace_id",
            "created_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    workspace_lead_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_leads.id", ondelete="CASCADE"),
        nullable=False,
    )
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="SET NULL"),
        nullable=True,
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="SET NULL"),
        nullable=True,
    )
    snapshot_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    feature_schema_version: Mapped[str] = mapped_column(String(40), nullable=False)
    feature_extraction_version: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[FeatureSnapshotStatus] = mapped_column(
        Enum(
            FeatureSnapshotStatus,
            name="feature_snapshot_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=FeatureSnapshotStatus.CREATED,
        server_default=FeatureSnapshotStatus.CREATED.value,
    )
    observed_features: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    derived_features: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    missing_features: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    provenance_references: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )
    source_observation_timestamps: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    freshness_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="unknown",
        server_default="unknown",
    )
    historical_reconstruction_note: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    workspace: Mapped["Workspace"] = relationship()
    workspace_lead: Mapped["WorkspaceLead"] = relationship()
    organisation: Mapped["Organisation | None"] = relationship()
    contact: Mapped["Contact | None"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship()


class ProspectPrediction(Base):
    """Persisted prediction or Stage 0 baseline linked to an immutable snapshot."""

    __tablename__ = "prospect_predictions"
    __table_args__ = (
        CheckConstraint(
            "score_value IS NULL OR (score_value >= 0 AND score_value <= 100)",
            name="score_value_range",
        ),
        CheckConstraint(
            "probability IS NULL OR (probability >= 0 AND probability <= 1)",
            name="probability_range",
        ),
        CheckConstraint(
            "prediction_type <> 'readiness_fit_baseline' OR probability IS NULL",
            name="baseline_must_not_claim_probability",
        ),
        Index(
            "ix_prospect_predictions_workspace_lead_at",
            "workspace_id",
            "workspace_lead_id",
            "predicted_at",
        ),
        Index(
            "ix_prospect_predictions_snapshot",
            "prospect_feature_snapshot_id",
        ),
        Index(
            "ix_prospect_predictions_model_version",
            "model_version_id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    prospect_feature_snapshot_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("prospect_feature_snapshots.id", ondelete="RESTRICT"),
        nullable=False,
    )
    workspace_lead_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_leads.id", ondelete="CASCADE"),
        nullable=False,
    )
    model_version_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("predictive_model_versions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    prediction_type: Mapped[PredictionType] = mapped_column(
        Enum(
            PredictionType,
            name="prediction_type",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=False,
    )
    score_value: Mapped[Decimal | None] = mapped_column(
        Numeric(6, 2),
        nullable=True,
    )
    probability: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 4),
        nullable=True,
    )
    score_label: Mapped[str] = mapped_column(String(60), nullable=False)
    confidence_level: Mapped[str] = mapped_column(String(30), nullable=False)
    uncertainty_reason: Mapped[str] = mapped_column(Text, nullable=False)
    explanation: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    supporting_feature_references: Mapped[list[str]] = mapped_column(
        ARRAY(String(100)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    status: Mapped[PredictionStatus] = mapped_column(
        Enum(
            PredictionStatus,
            name="prediction_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=PredictionStatus.GENERATED,
        server_default=PredictionStatus.GENERATED.value,
    )
    predicted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    workspace: Mapped["Workspace"] = relationship()
    snapshot: Mapped["ProspectFeatureSnapshot"] = relationship()
    workspace_lead: Mapped["WorkspaceLead"] = relationship()
    model_version: Mapped["PredictiveModelVersion"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship()
