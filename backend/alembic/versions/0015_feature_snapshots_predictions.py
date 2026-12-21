"""point-in-time feature snapshots and prediction persistence

Revision ID: 0015_feature_snapshots_predictions
Revises: 0014_opportunities
Create Date: 2026-12-19 15:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0015_feature_snapshots_predictions"
down_revision: Union[str, Sequence[str], None] = "0014_opportunities"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "predictive_model_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("model_name", sa.String(length=150), nullable=False),
        sa.Column("version_identifier", sa.String(length=60), nullable=False),
        sa.Column(
            "model_type",
            sa.Enum(
                "deterministic_baseline",
                "logistic_regression",
                name="predictive_model_type",
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=False,
        ),
        sa.Column("prediction_target", sa.String(length=200), nullable=False),
        sa.Column("prediction_horizon_days", sa.Integer(), nullable=True),
        sa.Column("feature_schema_version", sa.String(length=40), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "draft",
                "baseline",
                "validated",
                "active",
                "retired",
                name="predictive_model_status",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default="draft",
            nullable=False,
        ),
        sa.Column(
            "training_dataset_metadata",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "evaluation_metadata",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column(
            "calibration_metadata",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
        sa.Column("activated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "model_name <> ''",
            name="ck_predictive_model_versions_model_name_not_empty",
        ),
        sa.CheckConstraint(
            "version_identifier <> ''",
            name="ck_predictive_model_versions_version_not_empty",
        ),
        sa.CheckConstraint(
            "prediction_horizon_days IS NULL OR prediction_horizon_days > 0",
            name="ck_predictive_model_versions_prediction_horizon_positive",
        ),
        sa.CheckConstraint(
            "status NOT IN ('validated', 'active') OR "
            "(training_dataset_metadata IS NOT NULL AND evaluation_metadata IS NOT NULL)",
            name="ck_predictive_model_versions_validated_or_active_requires_evaluation",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "model_name",
            "version_identifier",
            name="uq_predictive_model_versions_name_version",
        ),
    )
    op.create_index(
        "ix_predictive_model_versions_status",
        "predictive_model_versions",
        ["status"],
    )

    op.create_table(
        "prospect_feature_snapshots",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_lead_id", sa.Uuid(), nullable=False),
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column("contact_id", sa.Uuid(), nullable=True),
        sa.Column("snapshot_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("feature_schema_version", sa.String(length=40), nullable=False),
        sa.Column("feature_extraction_version", sa.String(length=40), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "created",
                "partial",
                "failed",
                name="feature_snapshot_status",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default="created",
            nullable=False,
        ),
        sa.Column(
            "observed_features",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "derived_features",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "missing_features",
            postgresql.ARRAY(sa.String(length=100)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            "provenance_references",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "source_observation_timestamps",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "freshness_status",
            sa.String(length=30),
            server_default="unknown",
            nullable=False,
        ),
        sa.Column("historical_reconstruction_note", sa.Text(), nullable=False),
        sa.Column("created_by_membership_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "feature_schema_version <> ''",
            name="ck_prospect_feature_snapshots_feature_schema_version_not_empty",
        ),
        sa.CheckConstraint(
            "feature_extraction_version <> ''",
            name="ck_prospect_feature_snapshots_feature_extraction_version_not_empty",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"], ["workspaces.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["workspace_lead_id"], ["workspace_leads.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"], ["organisations.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["contact_id"], ["contacts.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["created_by_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_prospect_feature_snapshots_workspace_lead_at",
        "prospect_feature_snapshots",
        ["workspace_id", "workspace_lead_id", "snapshot_at"],
    )
    op.create_index(
        "ix_prospect_feature_snapshots_workspace_created",
        "prospect_feature_snapshots",
        ["workspace_id", "created_at"],
    )

    op.create_table(
        "prospect_predictions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("prospect_feature_snapshot_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_lead_id", sa.Uuid(), nullable=False),
        sa.Column("model_version_id", sa.Uuid(), nullable=False),
        sa.Column(
            "prediction_type",
            sa.Enum(
                "readiness_fit_baseline",
                "opportunity_likelihood",
                name="prediction_type",
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=False,
        ),
        sa.Column("score_value", sa.Numeric(precision=6, scale=2), nullable=True),
        sa.Column("probability", sa.Numeric(precision=5, scale=4), nullable=True),
        sa.Column("score_label", sa.String(length=60), nullable=False),
        sa.Column("confidence_level", sa.String(length=30), nullable=False),
        sa.Column("uncertainty_reason", sa.Text(), nullable=False),
        sa.Column(
            "explanation",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "supporting_feature_references",
            postgresql.ARRAY(sa.String(length=100)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "generated",
                "superseded",
                "failed",
                name="prediction_status",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default="generated",
            nullable=False,
        ),
        sa.Column("predicted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by_membership_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "score_value IS NULL OR (score_value >= 0 AND score_value <= 100)",
            name="ck_prospect_predictions_score_value_range",
        ),
        sa.CheckConstraint(
            "probability IS NULL OR (probability >= 0 AND probability <= 1)",
            name="ck_prospect_predictions_probability_range",
        ),
        sa.CheckConstraint(
            "prediction_type <> 'readiness_fit_baseline' OR probability IS NULL",
            name="ck_prospect_predictions_baseline_must_not_claim_probability",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"], ["workspaces.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["prospect_feature_snapshot_id"],
            ["prospect_feature_snapshots.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_lead_id"], ["workspace_leads.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["model_version_id"],
            ["predictive_model_versions.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_membership_id"],
            ["workspace_memberships.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_prospect_predictions_workspace_lead_at",
        "prospect_predictions",
        ["workspace_id", "workspace_lead_id", "predicted_at"],
    )
    op.create_index(
        "ix_prospect_predictions_snapshot",
        "prospect_predictions",
        ["prospect_feature_snapshot_id"],
    )
    op.create_index(
        "ix_prospect_predictions_model_version",
        "prospect_predictions",
        ["model_version_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_prospect_predictions_model_version", table_name="prospect_predictions")
    op.drop_index("ix_prospect_predictions_snapshot", table_name="prospect_predictions")
    op.drop_index("ix_prospect_predictions_workspace_lead_at", table_name="prospect_predictions")
    op.drop_table("prospect_predictions")

    op.drop_index("ix_prospect_feature_snapshots_workspace_created", table_name="prospect_feature_snapshots")
    op.drop_index("ix_prospect_feature_snapshots_workspace_lead_at", table_name="prospect_feature_snapshots")
    op.drop_table("prospect_feature_snapshots")

    op.drop_index("ix_predictive_model_versions_status", table_name="predictive_model_versions")
    op.drop_table("predictive_model_versions")
