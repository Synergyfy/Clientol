"""business data library, import batches, provenance and source sync config

Revision ID: 0016_business_data_library
Revises: 0015_feature_snapshots_predictions
Create Date: 2026-12-23 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "0016_business_data_library"
down_revision: Union[str, Sequence[str], None] = "0015_feature_snapshots_predictions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "business_data_import_batches",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=True),
        sa.Column("dataset_name", sa.String(length=200), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("file_format", sa.String(length=10), nullable=False),
        sa.Column("storage_path", sa.String(length=600), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=True),
        sa.Column("checksum_sha256", sa.String(length=64), nullable=True),
        sa.Column(
            "status",
            sa.String(length=30),
            server_default="uploaded",
            nullable=False,
        ),
        sa.Column(
            "column_mapping",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "detected_columns",
            postgresql.ARRAY(sa.String(length=200)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column(
            "preview_data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "validation_summary",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("total_rows", sa.Integer(), server_default="0", nullable=False),
        sa.Column("processed_rows", sa.Integer(), server_default="0", nullable=False),
        sa.Column("new_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("updated_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("duplicate_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("rejected_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("needs_review_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("invalid_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error_summary", sa.Text(), nullable=True),
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "file_format IN ('csv', 'xlsx')",
            name="ck_business_data_import_batches_file_format_valid",
        ),
        sa.CheckConstraint(
            "status IN ('uploaded', 'validating', 'validated', 'importing', "
            "'completed', 'failed', 'cancelled')",
            name="ck_business_data_import_batches_status_valid",
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_business_import_batches_status_created",
        "business_data_import_batches",
        ["status", "created_at"],
    )
    op.create_index(
        "ix_business_import_batches_source_created",
        "business_data_import_batches",
        ["source_id", "created_at"],
    )

    op.create_table(
        "business_library_records",
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=True),
        sa.Column("created_from_batch_id", sa.Uuid(), nullable=True),
        sa.Column("source_record_id", sa.String(length=300), nullable=True),
        sa.Column("source_url", sa.String(length=500), nullable=True),
        sa.Column("source_name", sa.String(length=200), nullable=True),
        sa.Column("business_category", sa.String(length=150), nullable=True),
        sa.Column("business_status", sa.String(length=50), nullable=True),
        sa.Column("source_collected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "freshness_status",
            sa.String(length=20),
            server_default="unknown",
            nullable=False,
        ),
        sa.Column(
            "quality_status",
            sa.String(length=30),
            server_default="unverified",
            nullable=False,
        ),
        sa.Column(
            "record_status",
            sa.String(length=30),
            server_default="new",
            nullable=False,
        ),
        sa.Column(
            "is_prospecting_allowed",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("exclusion_reason", sa.Text(), nullable=True),
        sa.Column("retention_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "record_status IN ('new', 'active', 'needs_review', "
            "'possible_duplicate', 'excluded', 'invalid')",
            name="ck_business_library_records_record_status_valid",
        ),
        sa.CheckConstraint(
            "quality_status IN ('unverified', 'incomplete', 'verified', "
            "'needs_review', 'invalid')",
            name="ck_business_library_records_quality_status_valid",
        ),
        sa.CheckConstraint(
            "freshness_status IN ('fresh', 'stale', 'unknown')",
            name="ck_business_library_records_freshness_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"], ["organisations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["created_from_batch_id"],
            ["business_data_import_batches.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("organisation_id"),
    )
    op.create_index("ix_business_library_records_source", "business_library_records", ["source_id"])
    op.create_index("ix_business_library_records_batch", "business_library_records", ["created_from_batch_id"])
    op.create_index("ix_business_library_records_status", "business_library_records", ["record_status"])
    op.create_index("ix_business_library_records_quality", "business_library_records", ["quality_status"])
    op.create_index("ix_business_library_records_prospecting", "business_library_records", ["is_prospecting_allowed"])
    op.create_index(
        "uq_business_library_records_source_record",
        "business_library_records",
        ["source_id", "source_record_id"],
        unique=True,
        postgresql_where=sa.text(
            "source_id IS NOT NULL AND source_record_id IS NOT NULL"
        ),
    )

    op.create_table(
        "business_library_provenance",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("organisation_id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=True),
        sa.Column("import_batch_id", sa.Uuid(), nullable=True),
        sa.Column("source_name", sa.String(length=200), nullable=True),
        sa.Column("source_record_id", sa.String(length=300), nullable=True),
        sa.Column("source_url", sa.String(length=500), nullable=True),
        sa.Column("collected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("contribution_type", sa.String(length=30), server_default="observed", nullable=False),
        sa.Column(
            "contributed_fields",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "licence_snapshot",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "prospecting_allowed",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"], ["organisations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["import_batch_id"],
            ["business_data_import_batches.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_business_library_provenance_record",
        "business_library_provenance",
        ["organisation_id"],
    )
    op.create_index(
        "ix_business_library_provenance_source",
        "business_library_provenance",
        ["source_id"],
    )
    op.create_index(
        "ix_business_library_provenance_batch",
        "business_library_provenance",
        ["import_batch_id"],
    )

    op.create_table(
        "business_data_import_row_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("batch_id", sa.Uuid(), nullable=False),
        sa.Column("row_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("business_name", sa.String(length=300), nullable=True),
        sa.Column("source_record_id", sa.String(length=300), nullable=True),
        sa.Column("organisation_id", sa.Uuid(), nullable=True),
        sa.Column(
            "raw_data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "normalized_data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["batch_id"], ["business_data_import_batches.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["organisation_id"], ["organisations.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_business_import_row_results_batch_row",
        "business_data_import_row_results",
        ["batch_id", "row_number"],
    )
    op.create_index(
        "ix_business_import_row_results_batch_status",
        "business_data_import_row_results",
        ["batch_id", "status"],
    )

    op.create_table(
        "business_data_source_sync_configs",
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("source_website", sa.String(length=500), nullable=True),
        sa.Column("collection_method", sa.String(length=40), server_default="file_import", nullable=False),
        sa.Column("permitted_use", sa.String(length=300), nullable=True),
        sa.Column("restrictions", sa.Text(), nullable=True),
        sa.Column(
            "allowed_categories",
            postgresql.ARRAY(sa.String(length=150)),
            server_default=sa.text("'{}'::varchar[]"),
            nullable=False,
        ),
        sa.Column("sync_frequency", sa.String(length=20), server_default="manual", nullable=False),
        sa.Column(
            "sync_enabled",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("sync_status", sa.String(length=20), server_default="idle", nullable=False),
        sa.Column("last_successful_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_scheduled_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("responsible_admin_email", sa.String(length=320), nullable=True),
        sa.Column(
            "connector_config",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "sync_frequency IN ('manual', 'hourly', 'daily', 'weekly')",
            name="ck_business_data_source_sync_configs_sync_frequency_valid",
        ),
        sa.CheckConstraint(
            "sync_status IN ('idle', 'running', 'paused', 'failed', 'unavailable')",
            name="ck_business_data_source_sync_configs_sync_status_valid",
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("source_id"),
        sa.UniqueConstraint("source_id", name="uq_business_source_sync_config_source"),
    )

    op.create_table(
        "business_data_source_sync_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("trigger", sa.String(length=20), server_default="manual", nullable=False),
        sa.Column("status", sa.String(length=20), server_default="queued", nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("records_seen", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_new", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_updated", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_rejected", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error_summary", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["source_id"], ["data_sources.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_business_source_sync_runs_source_created",
        "business_data_source_sync_runs",
        ["source_id", "created_at"],
    )
    op.create_index(
        "ix_business_source_sync_runs_status",
        "business_data_source_sync_runs",
        ["status"],
    )


def downgrade() -> None:
    op.drop_index("ix_business_source_sync_runs_status", table_name="business_data_source_sync_runs")
    op.drop_index(
        "ix_business_source_sync_runs_source_created",
        table_name="business_data_source_sync_runs",
    )
    op.drop_table("business_data_source_sync_runs")
    op.drop_table("business_data_source_sync_configs")
    op.drop_index(
        "ix_business_import_row_results_batch_status",
        table_name="business_data_import_row_results",
    )
    op.drop_index(
        "ix_business_import_row_results_batch_row",
        table_name="business_data_import_row_results",
    )
    op.drop_table("business_data_import_row_results")
    op.drop_index("ix_business_library_provenance_batch", table_name="business_library_provenance")
    op.drop_index("ix_business_library_provenance_source", table_name="business_library_provenance")
    op.drop_index("ix_business_library_provenance_record", table_name="business_library_provenance")
    op.drop_table("business_library_provenance")
    op.drop_index(
        "uq_business_library_records_source_record",
        table_name="business_library_records",
    )
    op.drop_index("ix_business_library_records_prospecting", table_name="business_library_records")
    op.drop_index("ix_business_library_records_quality", table_name="business_library_records")
    op.drop_index("ix_business_library_records_status", table_name="business_library_records")
    op.drop_index("ix_business_library_records_batch", table_name="business_library_records")
    op.drop_index("ix_business_library_records_source", table_name="business_library_records")
    op.drop_table("business_library_records")
    op.drop_index(
        "ix_business_import_batches_source_created",
        table_name="business_data_import_batches",
    )
    op.drop_index(
        "ix_business_import_batches_status_created",
        table_name="business_data_import_batches",
    )
    op.drop_table("business_data_import_batches")
