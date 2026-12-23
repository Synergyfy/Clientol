from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.countries import is_iso_country_code
from app.core.normalisation import (
    normalize_country_code,
    normalize_jurisdiction,
    normalize_lei,
)
from app.models.enums import LegalEntityStatus, SourceLicenceStatus, SourceStatus
from app.schemas.assessment import IcpAssessment
from app.schemas.intelligence import LeadResponse, OrganisationResponse

DiscoveryEntityStatus = Literal["active", "inactive"]
DiscoveryRegistrationStatus = Literal["issued", "lapsed", "retired", "annulled"]


def _clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class DiscoverySearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    company_name: str | None = Field(default=None, max_length=200)
    country: str | None = Field(default=None, max_length=2)
    lei: str | None = Field(default=None, max_length=20)
    registration_number: str | None = Field(default=None, max_length=100)
    jurisdiction: str | None = Field(default=None, max_length=10)
    entity_status: DiscoveryEntityStatus | None = None
    registration_status: DiscoveryRegistrationStatus | None = None
    page: int = Field(default=1, ge=1, le=100)
    page_size: int = Field(default=20, ge=1, le=50)
    use_icp_context: bool = True

    @field_validator("company_name", "registration_number")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_text(value)

    @field_validator("company_name")
    @classmethod
    def validate_company_name(cls, value: str | None) -> str | None:
        if value is not None and len(value) < 2:
            raise ValueError("Company name must be at least 2 characters")
        return value

    @field_validator("country")
    @classmethod
    def clean_country(cls, value: str | None) -> str | None:
        cleaned = normalize_country_code(value)
        if cleaned is not None and not is_iso_country_code(cleaned):
            raise ValueError("Country must be an ISO 3166-1 alpha-2 code")
        return cleaned

    @field_validator("lei")
    @classmethod
    def clean_lei(cls, value: str | None) -> str | None:
        return normalize_lei(value)

    @field_validator("jurisdiction")
    @classmethod
    def clean_jurisdiction(cls, value: str | None) -> str | None:
        return normalize_jurisdiction(value)

    @model_validator(mode="after")
    def require_search_identity(self) -> "DiscoverySearchRequest":
        if not any(
            (
                self.company_name,
                self.lei,
                self.registration_number,
                self.country,
                self.use_icp_context,
            )
        ):
            raise ValueError(
                "Provide a company name, country, LEI, registration number "
                "or use your saved Ideal Clients preferences to search"
            )
        return self


class DiscoverySourceState(BaseModel):
    source_id: UUID
    name: str
    connector_key: str
    licence_status: SourceLicenceStatus
    operational_status: SourceStatus
    eligible: bool
    message: str
    documentation_url: str | None = None
    attribution: str | None = None
    result_count: int = 0
    page: int = 0
    page_size: int = 0
    provider_total: int = 0
    has_more: bool = False
    error: str | None = None


class DiscoveryDuplicateInfo(BaseModel):
    organisation_id: UUID
    name: str
    reason: str
    match_basis: list[str] = Field(default_factory=list)
    confidence: str = "likely"
    existing_lead_id: UUID | None = None


RecordOrigin = Literal["business_library", "external_source"]


class DiscoveryCompanyResult(BaseModel):
    source_id: UUID
    source_name: str
    source_record_id: str
    legal_name: str
    trading_name: str | None = None
    country: str | None = None
    region: str | None = None
    city: str | None = None
    address: str | None = None
    jurisdiction: str | None = None
    lei: str | None = None
    registration_authority: str | None = None
    registration_number: str | None = None
    registration_status: str | None = None
    legal_form: str | None = None
    organisation_status: str | None = None
    legal_entity_status: LegalEntityStatus | None = None
    confidence: str
    source_updated_at: datetime | None = None
    retrieved_at: datetime
    source_url: str | None = None
    attribution: str | None = None
    duplicates: list[DiscoveryDuplicateInfo] = Field(default_factory=list)
    duplicate: DiscoveryDuplicateInfo | None = None
    existing_lead_id: UUID | None = None
    assessment: IcpAssessment
    organisation_id: UUID | None = None
    record_origin: RecordOrigin = "external_source"
    source_context: str | None = None
    freshness_status: str | None = None
    business_category: str | None = None
    missing_fields: list[str] = Field(default_factory=list)


class DiscoverySearchResponse(BaseModel):
    results: list[DiscoveryCompanyResult]
    sources: list[DiscoverySourceState]
    total: int
    page: int
    page_size: int
    has_more: bool
    total_kind: Literal["provider_sum"] = "provider_sum"
    applied_filters: list[str]
    supported_filters: list[str] = Field(default_factory=list)
    client_side_filters: list[str] = Field(default_factory=list)
    unsupported_filters: list[str]
    icp_context_used: list[str]
    retrieved_at: datetime
    library_result_count: int = 0
    external_result_count: int = 0
    external_sources_queried: list[str] = Field(default_factory=list)
    external_sources_skipped: list[str] = Field(default_factory=list)
    search_scope: Literal[
        "business_library", "combined", "external_sources"
    ] = "external_sources"


class DiscoveryConvertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: UUID
    source_record_id: str = Field(min_length=1, max_length=100)
    organisation_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator("source_record_id", "notes")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_text(value)


class DiscoveryConversionResponse(BaseModel):
    lead: LeadResponse
    organisation: OrganisationResponse
    created_organisation: bool
    source_observation_id: UUID
    source_observation_ids: list[UUID] = Field(default_factory=list)
