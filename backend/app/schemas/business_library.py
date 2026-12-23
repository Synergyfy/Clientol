import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import SourceLicenceStatus, SourceType

SourceSyncFrequency = Literal["manual", "hourly", "daily", "weekly"]


class ImportRowResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    row_number: int
    status: str
    message: str | None = None
    business_name: str | None = None
    source_record_id: str | None = None
    organisation_id: uuid.UUID | None = None
    normalized_data: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ImportBatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_id: uuid.UUID | None = None
    source_name: str | None = None
    dataset_name: str
    original_filename: str
    file_format: str
    file_size_bytes: int | None = None
    checksum_sha256: str | None = None
    status: str
    column_mapping: dict[str, str] = Field(default_factory=dict)
    detected_columns: list[str] = Field(default_factory=list)
    preview_data: dict[str, Any] = Field(default_factory=dict)
    validation_summary: dict[str, Any] = Field(default_factory=dict)
    options: dict[str, Any] = Field(default_factory=dict)
    total_rows: int
    processed_rows: int
    new_count: int
    updated_count: int
    duplicate_count: int
    rejected_count: int
    needs_review_count: int
    invalid_count: int
    error_summary: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ImportBatchDetail(ImportBatchResponse):
    row_results: list[ImportRowResultResponse] = Field(default_factory=list)


class ImportMappingRequest(BaseModel):
    source_id: uuid.UUID | None = None
    dataset_name: str | None = Field(default=None, max_length=200)
    column_mapping: dict[str, str]
    options: dict[str, Any] = Field(default_factory=dict)

    @field_validator("dataset_name")
    @classmethod
    def clean_dataset_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("column_mapping")
    @classmethod
    def validate_mapping(cls, value: dict[str, str]) -> dict[str, str]:
        cleaned: dict[str, str] = {}
        for key, column in value.items():
            if not isinstance(key, str) or not key.strip():
                raise ValueError("Column mapping keys must be field names")
            if not isinstance(column, str) or not column.strip():
                continue
            cleaned[key.strip()] = column.strip()
        return cleaned


class ProvenanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_id: uuid.UUID | None = None
    import_batch_id: uuid.UUID | None = None
    source_name: str | None = None
    source_record_id: str | None = None
    source_url: str | None = None
    collected_at: datetime | None = None
    last_seen_at: datetime | None = None
    contribution_type: str
    contributed_fields: dict[str, Any] = Field(default_factory=dict)
    licence_snapshot: dict[str, Any] = Field(default_factory=dict)
    prospecting_allowed: bool
    created_at: datetime


class BusinessRecordResponse(BaseModel):
    id: uuid.UUID
    business_name: str
    trading_name: str | None = None
    website_url: str | None = None
    business_email: str | None = None
    phone: str | None = None
    country: str | None = None
    region: str | None = None
    city: str | None = None
    address: str | None = None
    industry: str | None = None
    business_category: str | None = None
    description: str | None = None
    registration_number: str | None = None
    registration_jurisdiction: str | None = None
    lei: str | None = None
    business_status: str | None = None
    source_id: uuid.UUID | None = None
    source_name: str | None = None
    source_record_id: str | None = None
    source_url: str | None = None
    created_from_batch_id: uuid.UUID | None = None
    source_collected_at: datetime | None = None
    last_synced_at: datetime | None = None
    freshness_status: str
    quality_status: str
    record_status: str
    is_prospecting_allowed: bool
    exclusion_reason: str | None = None
    retention_until: datetime | None = None
    archived_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class BusinessRecordDetail(BusinessRecordResponse):
    provenance: list[ProvenanceResponse] = Field(default_factory=list)


class BusinessRecordUpdate(BaseModel):
    business_name: str | None = Field(default=None, min_length=1, max_length=300)
    trading_name: str | None = Field(default=None, max_length=300)
    website_url: str | None = Field(default=None, max_length=500)
    business_email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=50)
    country: str | None = Field(default=None, max_length=2)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    address: str | None = Field(default=None, max_length=1000)
    industry: str | None = Field(default=None, max_length=150)
    business_category: str | None = Field(default=None, max_length=150)
    description: str | None = Field(default=None, max_length=5000)
    registration_number: str | None = Field(default=None, max_length=100)
    registration_jurisdiction: str | None = Field(default=None, max_length=10)
    lei: str | None = Field(default=None, max_length=20)
    business_status: str | None = Field(default=None, max_length=50)
    quality_status: str | None = Field(default=None, max_length=30)
    record_status: str | None = Field(default=None, max_length=30)
    is_prospecting_allowed: bool | None = None
    exclusion_reason: str | None = Field(default=None, max_length=1000)
    retention_until: datetime | None = None


class BusinessDataSourceConfigCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    provider: str | None = Field(default=None, max_length=200)
    source_type: SourceType = SourceType.OTHER
    source_website: str | None = Field(default=None, max_length=500)
    collection_method: str = Field(default="file_import", max_length=40)
    licence_status: SourceLicenceStatus = SourceLicenceStatus.PENDING_REVIEW
    commercial_use_allowed: bool = False
    permitted_use: str | None = Field(default=None, max_length=300)
    restrictions: str | None = Field(default=None, max_length=2000)
    allowed_categories: list[str] = Field(default_factory=list)
    sync_frequency: SourceSyncFrequency = "manual"
    sync_enabled: bool = False
    responsible_admin_email: str | None = Field(default=None, max_length=320)
    licence_reference: str | None = Field(default=None, max_length=300)
    attribution_requirements: str | None = Field(default=None, max_length=1000)
    retention_requirements: str | None = Field(default=None, max_length=1000)
    rate_limit_notes: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    connector_key: str | None = Field(default=None, max_length=100)
    connector_config: dict[str, Any] = Field(default_factory=dict)


class BusinessDataSourceConfigUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    provider: str | None = Field(default=None, max_length=200)
    source_website: str | None = Field(default=None, max_length=500)
    collection_method: str | None = Field(default=None, max_length=40)
    licence_status: SourceLicenceStatus | None = None
    commercial_use_allowed: bool | None = None
    permitted_use: str | None = Field(default=None, max_length=300)
    restrictions: str | None = Field(default=None, max_length=2000)
    allowed_categories: list[str] | None = None
    sync_frequency: SourceSyncFrequency | None = None
    sync_enabled: bool | None = None
    responsible_admin_email: str | None = Field(default=None, max_length=320)
    licence_reference: str | None = Field(default=None, max_length=300)
    attribution_requirements: str | None = Field(default=None, max_length=1000)
    retention_requirements: str | None = Field(default=None, max_length=1000)
    rate_limit_notes: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    connector_key: str | None = Field(default=None, max_length=100)
    connector_config: dict[str, Any] | None = None


class BusinessDataSourceResponse(BaseModel):
    id: uuid.UUID
    name: str
    provider: str | None = None
    source_type: str
    source_website: str | None = None
    collection_method: str
    licence_status: str
    commercial_use_allowed: bool
    permitted_use: str | None = None
    restrictions: str | None = None
    allowed_categories: list[str] = Field(default_factory=list)
    sync_frequency: str
    sync_enabled: bool
    sync_status: str
    last_successful_sync_at: datetime | None = None
    next_scheduled_sync_at: datetime | None = None
    last_attempt_at: datetime | None = None
    last_error: str | None = None
    responsible_admin_email: str | None = None
    licence_reference: str | None = None
    attribution_requirements: str | None = None
    retention_requirements: str | None = None
    rate_limit_notes: str | None = None
    description: str | None = None
    connector_key: str | None = None
    record_count: int = 0
    created_at: datetime | None = None
    updated_at: datetime | None = None


class BusinessDataSourceSyncRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_id: uuid.UUID
    trigger: str
    status: str
    started_at: datetime | None = None
    completed_at: datetime | None = None
    records_seen: int
    records_new: int
    records_updated: int
    records_rejected: int
    error_summary: str | None = None
    created_at: datetime


class BusinessLibrarySummaryResponse(BaseModel):
    total_records: int
    import_records: int
    integration_records: int
    updated_recently: int
    needs_review: int
    failed_imports: int
    last_successful_update: datetime | None = None
    total_import_batches: int
    active_sources: int


class ProspectSearchLogResponse(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_name: str | None = None
    actor_user_id: uuid.UUID | None = None
    request_filters: dict[str, Any] = Field(default_factory=dict)
    library_result_count: int
    external_result_count: int
    returned_count: int
    total_results: int
    external_sources: list[dict[str, Any]] = Field(default_factory=list)
    source_failures: list[dict[str, Any]] = Field(default_factory=list)
    search_duration_ms: int
    searched_at: datetime


class ProspectSearchActivityResponse(BaseModel):
    total_searches_30d: int
    searches_24h: int
    average_duration_ms: float | None = None
    library_result_total_30d: int
    external_result_total_30d: int
    recent: list[ProspectSearchLogResponse] = Field(default_factory=list)
