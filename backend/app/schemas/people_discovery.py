from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import SourceLicenceStatus, SourceStatus


class PeopleDiscoverySourceInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    connector_key: str
    status: SourceStatus
    licence_status: SourceLicenceStatus
    commercial_use_allowed: bool
    permitted_fields: list[str]
    attribution: str | None = None
    documentation_url: str | None = None


CompanyMatchCategory = Literal[
    "exact_domain",
    "strong_name",
    "possible_name",
    "uncertain",
]


class PeopleCompanyMatch(BaseModel):
    basis: Literal["domain", "legal_name", "unavailable"]
    category: CompanyMatchCategory
    confidence: Literal["high", "medium", "low", "unknown"]
    note: str
    organisation_name: str
    ambiguous: bool = False
    requires_refinement: bool = False


class PeopleDiscoveryCapabilityResponse(BaseModel):
    enabled: bool
    available: bool
    message: str
    source: PeopleDiscoverySourceInfo | None = None
    supported_filters: list[str] = Field(default_factory=list)
    unsupported_filters: list[str] = Field(default_factory=list)
    max_page_size: int
    company_match: PeopleCompanyMatch


class PeopleDiscoverySearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    person_name: str | None = Field(default=None, max_length=200)
    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    location_country: str | None = Field(default=None, max_length=100)
    cursor: str | None = Field(default=None, max_length=4000)
    page: int = Field(default=1, ge=1, le=1000)
    page_size: int = Field(default=20, ge=1, le=50)

    @field_validator(
        "person_name",
        "job_title",
        "department",
        "seniority",
        "location_country",
        "cursor",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class PeoplePersonResult(BaseModel):
    """Validated normalized person data from a signed search result."""

    source_record_id: str = Field(min_length=1, max_length=300)
    full_name: str = Field(min_length=1, max_length=300)
    first_name: str | None = Field(default=None, max_length=150)
    last_name: str | None = Field(default=None, max_length=150)
    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    employment_status: str = Field(default="current", max_length=30)
    provider_company_id: str | None = Field(default=None, max_length=300)
    provider_company_name: str | None = Field(default=None, max_length=300)
    company_domain: str | None = Field(default=None, max_length=255)
    company_lei: str | None = Field(default=None, max_length=20)
    company_match_confidence: str = Field(default="unknown", max_length=30)
    company_match_category: CompanyMatchCategory = "uncertain"
    company_match_note: str | None = Field(default=None, max_length=500)
    email: str | None = Field(default=None, max_length=320)
    provider_email_quality: str | None = Field(default=None, max_length=100)
    email_verification_status: str | None = Field(default=None, max_length=30)
    phone: str | None = Field(default=None, max_length=50)
    profile_url: str | None = Field(default=None, max_length=500)
    country: str | None = Field(default=None, max_length=100)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    source_url: str | None = Field(default=None, max_length=500)
    source_updated_at: datetime | None = None
    retrieved_at: datetime
    confidence: str = Field(default="unknown", max_length=30)
    attribution: str | None = Field(default=None, max_length=500)


class PeopleDiscoveryResult(PeoplePersonResult):
    selection_token: str = Field(min_length=1, max_length=16000)


class PeopleDiscoverySearchResponse(BaseModel):
    results: list[PeopleDiscoveryResult]
    total: int
    page: int
    page_size: int
    has_more: bool
    next_cursor: str | None = None
    search_token: str = Field(min_length=1, max_length=16000)
    supported_filters: list[str] = Field(default_factory=list)
    unsupported_filters: list[str] = Field(default_factory=list)
    provider_reported_fields: list[str] = Field(default_factory=list)
    unavailable_fields: list[str] = Field(default_factory=list)
    applied_filters: list[str] = Field(default_factory=list)
    company_match: PeopleCompanyMatch
    source: PeopleDiscoverySourceInfo
    retrieved_at: datetime
    attribution: str | None = None


class PeopleDiscoverySaveSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selection_token: str = Field(min_length=1, max_length=16000)
    create_lead: bool = False


class PeopleDiscoverySaveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    search_token: str = Field(min_length=1, max_length=16000)
    selections: list[PeopleDiscoverySaveSelection] = Field(
        min_length=1,
        max_length=25,
    )


class PeopleDuplicateCandidate(BaseModel):
    id: UUID
    name: str
    reason: str


class PeopleLeadOutcome(BaseModel):
    status: Literal[
        "not_requested",
        "created",
        "duplicate",
        "not_permitted",
        "failed",
    ]
    lead_id: UUID | None = None
    message: str | None = None


class PeopleDiscoverySaveResult(BaseModel):
    source_record_id: str | None = None
    full_name: str | None = None
    job_title: str | None = None
    email: str | None = None
    company_match_confidence: str | None = None
    company_match_category: CompanyMatchCategory | None = None
    outcome: Literal[
        "ready",
        "saved",
        "already_exists",
        "duplicate",
        "blocked",
        "failed",
    ]
    message: str
    contact_id: UUID | None = None
    employment_id: UUID | None = None
    duplicate_candidates: list[PeopleDuplicateCandidate] = Field(
        default_factory=list
    )
    lead: PeopleLeadOutcome | None = None


class PeopleDiscoverySaveResponse(BaseModel):
    results: list[PeopleDiscoverySaveResult]
    requested_count: int
    ready_count: int = 0
    saved_count: int = 0
    already_exists_count: int = 0
    duplicate_count: int = 0
    blocked_count: int = 0
    failed_count: int = 0
    source: PeopleDiscoverySourceInfo | None = None
