import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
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

if TYPE_CHECKING:
    from app.models.intelligence import DataSource, Organisation


class BusinessDataImportBatch(Base):
    """One admin-uploaded CSV/XLSX dataset import and its processing state."""

    __tablename__ = "business_data_import_batches"
    __table_args__ = (
        CheckConstraint(
            "file_format IN ('csv', 'xlsx')",
            name="file_format_valid",
        ),
        CheckConstraint(
            "status IN ('uploaded', 'validating', 'validated', 'importing', "
            "'completed', 'failed', 'cancelled')",
            name="status_valid",
        ),
        Index("ix_business_import_batches_status_created", "status", "created_at"),
        Index("ix_business_import_batches_source_created", "source_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
    )
    dataset_name: Mapped[str] = mapped_column(String(200), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_format: Mapped[str] = mapped_column(String(10), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(600), nullable=False)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    checksum_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="uploaded",
        server_default="uploaded",
    )
    column_mapping: Mapped[dict[str, str]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    detected_columns: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    preview_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    validation_summary: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    options: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    total_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    processed_rows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    new_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    updated_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    duplicate_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    rejected_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    needs_review_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    invalid_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    source: Mapped["DataSource | None"] = relationship()
    row_results: Mapped[list["BusinessDataImportRowResult"]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class BusinessLibraryRecord(Base):
    """Library metadata extending the canonical Organisation record.

    Core business identity and attributes stay in ``organisations`` so imported
    records use the same central business entity as the rest of Clientol.
    """

    __tablename__ = "business_library_records"
    __table_args__ = (
        CheckConstraint(
            "record_status IN ('new', 'active', 'needs_review', "
            "'possible_duplicate', 'excluded', 'invalid')",
            name="record_status_valid",
        ),
        CheckConstraint(
            "quality_status IN ('unverified', 'incomplete', 'verified', "
            "'needs_review', 'invalid')",
            name="quality_status_valid",
        ),
        CheckConstraint(
            "freshness_status IN ('fresh', 'stale', 'unknown')",
            name="freshness_status_valid",
        ),
        Index("ix_business_library_records_source", "source_id"),
        Index("ix_business_library_records_batch", "created_from_batch_id"),
        Index("ix_business_library_records_status", "record_status"),
        Index("ix_business_library_records_quality", "quality_status"),
        Index("ix_business_library_records_prospecting", "is_prospecting_allowed"),
        Index(
            "ix_business_library_records_prospecting_status",
            "is_prospecting_allowed",
            "record_status",
        ),
        Index(
            "uq_business_library_records_source_record",
            "source_id",
            "source_record_id",
            unique=True,
            postgresql_where=text(
                "source_id IS NOT NULL AND source_record_id IS NOT NULL"
            ),
        ),
    )

    organisation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="CASCADE"),
        primary_key=True,
    )
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_from_batch_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("business_data_import_batches.id", ondelete="SET NULL"),
        nullable=True,
    )
    source_record_id: Mapped[str | None] = mapped_column(String(300), nullable=True)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    business_category: Mapped[str | None] = mapped_column(String(150), nullable=True)
    business_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    source_collected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    freshness_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="unknown",
        server_default="unknown",
    )
    quality_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="unverified",
        server_default="unverified",
    )
    record_status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="new",
        server_default="new",
    )
    is_prospecting_allowed: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    exclusion_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    retention_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    organisation: Mapped["Organisation"] = relationship()
    source: Mapped["DataSource | None"] = relationship()
    created_from_batch: Mapped["BusinessDataImportBatch | None"] = relationship()
    provenance: Mapped[list["BusinessLibraryProvenance"]] = relationship(
        back_populates="library_record",
        primaryjoin=(
            "BusinessLibraryRecord.organisation_id "
            "== BusinessLibraryProvenance.organisation_id"
        ),
        foreign_keys="BusinessLibraryProvenance.organisation_id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class BusinessLibraryProvenance(Base):
    """Per-source contribution history for a central business record."""

    __tablename__ = "business_library_provenance"
    __table_args__ = (
        Index("ix_business_library_provenance_record", "organisation_id"),
        Index("ix_business_library_provenance_source", "source_id"),
        Index("ix_business_library_provenance_batch", "import_batch_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    organisation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="SET NULL"),
        nullable=True,
    )
    import_batch_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("business_data_import_batches.id", ondelete="SET NULL"),
        nullable=True,
    )
    source_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_record_id: Mapped[str | None] = mapped_column(String(300), nullable=True)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    collected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    contribution_type: Mapped[str] = mapped_column(
        String(30), nullable=False, default="observed"
    )
    contributed_fields: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    licence_snapshot: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    prospecting_allowed: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    library_record: Mapped["BusinessLibraryRecord"] = relationship(
        back_populates="provenance",
        primaryjoin=(
            "BusinessLibraryProvenance.organisation_id "
            "== BusinessLibraryRecord.organisation_id"
        ),
        foreign_keys="BusinessLibraryProvenance.organisation_id",
    )
    source: Mapped["DataSource | None"] = relationship()
    import_batch: Mapped["BusinessDataImportBatch | None"] = relationship()


class BusinessDataImportRowResult(Base):
    """Per-row outcome retained for import review and audit."""

    __tablename__ = "business_data_import_row_results"
    __table_args__ = (
        Index("ix_business_import_row_results_batch_row", "batch_id", "row_number"),
        Index("ix_business_import_row_results_batch_status", "batch_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("business_data_import_batches.id", ondelete="CASCADE"),
        nullable=False,
    )
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    business_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    source_record_id: Mapped[str | None] = mapped_column(String(300), nullable=True)
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="SET NULL"),
        nullable=True,
    )
    raw_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    normalized_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    batch: Mapped["BusinessDataImportBatch"] = relationship(
        back_populates="row_results"
    )


class BusinessDataSourceSyncConfig(Base):
    """Admin governance and scheduling configuration for an approved source."""

    __tablename__ = "business_data_source_sync_configs"
    __table_args__ = (
        CheckConstraint(
            "sync_frequency IN ('manual', 'hourly', 'daily', 'weekly')",
            name="sync_frequency_valid",
        ),
        CheckConstraint(
            "sync_status IN ('idle', 'running', 'paused', 'failed', 'unavailable')",
            name="sync_status_valid",
        ),
        UniqueConstraint("source_id", name="uq_business_source_sync_config_source"),
    )

    source_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="CASCADE"),
        primary_key=True,
    )
    source_website: Mapped[str | None] = mapped_column(String(500), nullable=True)
    collection_method: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="file_import",
        server_default="file_import",
    )
    permitted_use: Mapped[str | None] = mapped_column(String(300), nullable=True)
    restrictions: Mapped[str | None] = mapped_column(Text, nullable=True)
    allowed_categories: Mapped[list[str]] = mapped_column(
        ARRAY(String(150)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    sync_frequency: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="manual",
        server_default="manual",
    )
    sync_enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    sync_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="idle",
        server_default="idle",
    )
    last_successful_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    next_scheduled_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    responsible_admin_email: Mapped[str | None] = mapped_column(
        String(320), nullable=True
    )
    connector_config: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    source: Mapped["DataSource"] = relationship()


class BusinessDataSourceSyncRun(Base):
    """Recorded manual or scheduled synchronisation attempt for a source."""

    __tablename__ = "business_data_source_sync_runs"
    __table_args__ = (
        Index("ix_business_source_sync_runs_source_created", "source_id", "created_at"),
        Index("ix_business_source_sync_runs_status", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    source_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("data_sources.id", ondelete="CASCADE"),
        nullable=False,
    )
    trigger: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="manual",
        server_default="manual",
    )
    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="queued",
        server_default="queued",
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    records_seen: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    records_new: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    records_updated: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    records_rejected: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    source: Mapped["DataSource"] = relationship()
