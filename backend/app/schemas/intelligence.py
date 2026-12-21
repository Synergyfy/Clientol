from datetime import date, datetime, timezone
from typing import Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.core.normalisation import (
    clean_string_list,
    normalize_country_code,
    normalize_http_url,
    normalize_jurisdiction,
    normalize_lei,
    normalize_person_name,
)
from app.models.enums import (
    ConfidenceLevel,
    EmailVerificationStatus,
    EmploymentStatus,
    LeadPriority,
    LeadStatus,
    LegalEntityStatus,
    OrganisationType,
    QualificationMethod,
    QualificationStatus,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
from app.services.identity import normalize_email

COMPANY_SIZE_RANGES = {
    "1-10",
    "11-50",
    "51-100",
    "101-500",
    "501-1000",
    "1000+",
}

EntityType = Literal["organisation", "contact", "employment"]


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalise_optional_email(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return normalize_email(cleaned)


class OrganisationBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=300)
    trading_name: str | None = Field(default=None, max_length=300)
    website_url: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=5000)
    industry: str | None = Field(default=None, max_length=150)
    sub_industry: str | None = Field(default=None, max_length=150)
    organisation_type: OrganisationType | None = None
    country: str | None = Field(default=None, max_length=2)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    address: str | None = Field(default=None, max_length=1000)
    company_size_range: str | None = Field(default=None, max_length=20)
    employee_count: int | None = Field(default=None, ge=0, le=10_000_000)
    revenue_range: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=320)
    linkedin_url: str | None = Field(default=None, max_length=500)
    lei: str | None = Field(default=None, max_length=20)
    registration_authority: str | None = Field(default=None, max_length=100)
    registration_number: str | None = Field(default=None, max_length=100)
    registration_jurisdiction: str | None = Field(default=None, max_length=10)
    registration_status: str | None = Field(default=None, max_length=50)
    legal_form: str | None = Field(default=None, max_length=100)
    organisation_status: str | None = Field(default=None, max_length=50)
    legal_entity_status: LegalEntityStatus | None = None

    @field_validator(
        "name",
        "trading_name",
        "description",
        "industry",
        "sub_industry",
        "region",
        "city",
        "address",
        "revenue_range",
        "phone",
        "registration_authority",
        "registration_number",
        "registration_status",
        "legal_form",
        "organisation_status",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str) -> str:
        if not value:
            raise ValueError("Organisation name is required")
        return value

    @field_validator("website_url")
    @classmethod
    def clean_website(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("linkedin_url")
    @classmethod
    def clean_linkedin(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("country")
    @classmethod
    def clean_country(cls, value: str | None) -> str | None:
        return normalize_country_code(value)

    @field_validator("registration_jurisdiction")
    @classmethod
    def clean_registration_jurisdiction(cls, value: str | None) -> str | None:
        return normalize_jurisdiction(value)

    @field_validator("lei")
    @classmethod
    def clean_lei(cls, value: str | None) -> str | None:
        return normalize_lei(value)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _normalise_optional_email(value)

    @field_validator("company_size_range")
    @classmethod
    def clean_size_range(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if cleaned not in COMPANY_SIZE_RANGES:
            raise ValueError(
                "Company size must be one of: " + ", ".join(sorted(COMPANY_SIZE_RANGES))
            )
        return cleaned


class OrganisationCreate(OrganisationBase):
    allow_duplicate: bool = False


class OrganisationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=300)
    trading_name: str | None = Field(default=None, max_length=300)
    website_url: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=5000)
    industry: str | None = Field(default=None, max_length=150)
    sub_industry: str | None = Field(default=None, max_length=150)
    organisation_type: OrganisationType | None = None
    country: str | None = Field(default=None, max_length=2)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    address: str | None = Field(default=None, max_length=1000)
    company_size_range: str | None = Field(default=None, max_length=20)
    employee_count: int | None = Field(default=None, ge=0, le=10_000_000)
    revenue_range: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=320)
    linkedin_url: str | None = Field(default=None, max_length=500)
    lei: str | None = Field(default=None, max_length=20)
    registration_authority: str | None = Field(default=None, max_length=100)
    registration_number: str | None = Field(default=None, max_length=100)
    registration_jurisdiction: str | None = Field(default=None, max_length=10)
    registration_status: str | None = Field(default=None, max_length=50)
    legal_form: str | None = Field(default=None, max_length=100)
    organisation_status: str | None = Field(default=None, max_length=50)
    legal_entity_status: LegalEntityStatus | None = None
    archived: bool | None = None

    @field_validator(
        "name",
        "trading_name",
        "description",
        "industry",
        "sub_industry",
        "region",
        "city",
        "address",
        "revenue_range",
        "phone",
        "registration_authority",
        "registration_number",
        "registration_status",
        "legal_form",
        "organisation_status",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value:
            raise ValueError("Organisation name cannot be blank")
        return value

    @field_validator("website_url")
    @classmethod
    def clean_website(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("linkedin_url")
    @classmethod
    def clean_linkedin(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("country")
    @classmethod
    def clean_country(cls, value: str | None) -> str | None:
        return normalize_country_code(value)

    @field_validator("registration_jurisdiction")
    @classmethod
    def clean_registration_jurisdiction(cls, value: str | None) -> str | None:
        return normalize_jurisdiction(value)

    @field_validator("lei")
    @classmethod
    def clean_lei(cls, value: str | None) -> str | None:
        return normalize_lei(value)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _normalise_optional_email(value)

    @field_validator("company_size_range")
    @classmethod
    def clean_size_range(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if cleaned not in COMPANY_SIZE_RANGES:
            raise ValueError(
                "Company size must be one of: " + ", ".join(sorted(COMPANY_SIZE_RANGES))
            )
        return cleaned


class OrganisationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    trading_name: str | None
    website_url: str | None
    normalized_domain: str | None
    description: str | None
    industry: str | None
    sub_industry: str | None
    organisation_type: OrganisationType | None
    country: str | None
    region: str | None
    city: str | None
    address: str | None
    company_size_range: str | None
    employee_count: int | None
    revenue_range: str | None
    phone: str | None
    email: str | None
    linkedin_url: str | None
    lei: str | None
    registration_authority: str | None
    registration_number: str | None
    registration_jurisdiction: str | None
    registration_status: str | None
    legal_form: str | None
    organisation_status: str | None
    legal_entity_status: LegalEntityStatus | None
    first_observed_at: datetime | None
    last_observed_at: datetime | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ContactBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, max_length=150)
    last_name: str | None = Field(default=None, max_length=150)
    full_name: str | None = Field(default=None, max_length=300)
    title: str | None = Field(default=None, max_length=200)
    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=320)
    email_verification_status: EmailVerificationStatus = EmailVerificationStatus.UNKNOWN
    phone: str | None = Field(default=None, max_length=50)
    profile_url: str | None = Field(default=None, max_length=500)
    country: str | None = Field(default=None, max_length=2)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    professional_status: str | None = Field(default=None, max_length=100)

    @field_validator(
        "first_name",
        "last_name",
        "title",
        "job_title",
        "department",
        "seniority",
        "phone",
        "region",
        "city",
        "professional_status",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _normalise_optional_email(value)

    @field_validator("profile_url")
    @classmethod
    def clean_profile_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("country")
    @classmethod
    def clean_country(cls, value: str | None) -> str | None:
        return normalize_country_code(value)

    @model_validator(mode="after")
    def derive_full_name(self) -> "ContactBase":
        if not self.full_name:
            parts = [part for part in (self.first_name, self.last_name) if part]
            if parts:
                self.full_name = " ".join(parts)
        if not self.full_name:
            raise ValueError("A contact full name or first/last name is required")
        return self


class ContactCreate(ContactBase):
    allow_duplicate: bool = False


class ContactUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, max_length=150)
    last_name: str | None = Field(default=None, max_length=150)
    full_name: str | None = Field(default=None, max_length=300)
    title: str | None = Field(default=None, max_length=200)
    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=320)
    email_verification_status: EmailVerificationStatus | None = None
    phone: str | None = Field(default=None, max_length=50)
    profile_url: str | None = Field(default=None, max_length=500)
    country: str | None = Field(default=None, max_length=2)
    region: str | None = Field(default=None, max_length=150)
    city: str | None = Field(default=None, max_length=150)
    professional_status: str | None = Field(default=None, max_length=100)
    archived: bool | None = None

    @field_validator(
        "first_name",
        "last_name",
        "full_name",
        "title",
        "job_title",
        "department",
        "seniority",
        "phone",
        "region",
        "city",
        "professional_status",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _normalise_optional_email(value)

    @field_validator("profile_url")
    @classmethod
    def clean_profile_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("country")
    @classmethod
    def clean_country(cls, value: str | None) -> str | None:
        return normalize_country_code(value)

    @model_validator(mode="after")
    def at_least_one_name(self) -> "ContactUpdate":
        if (
            self.full_name is not None
            and not self.full_name
            and self.first_name is None
            and self.last_name is None
        ):
            raise ValueError("A contact full name or first/last name is required")
        return self


class CurrentEmploymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    organisation_id: UUID
    organisation_name: str
    job_title: str | None
    department: str | None
    seniority: str | None
    employment_status: EmploymentStatus
    start_date: date | None


class ContactResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    first_name: str | None
    last_name: str | None
    full_name: str
    normalized_name: str
    title: str | None
    job_title: str | None
    department: str | None
    seniority: str | None
    email: str | None
    email_verification_status: EmailVerificationStatus
    phone: str | None
    profile_url: str | None
    country: str | None
    region: str | None
    city: str | None
    professional_status: str | None
    current_employment: CurrentEmploymentResponse | None = None
    first_observed_at: datetime | None
    last_observed_at: datetime | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime


class EmploymentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organisation_id: UUID
    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    employment_status: EmploymentStatus = EmploymentStatus.UNKNOWN
    start_date: date | None = None
    end_date: date | None = None

    @field_validator("job_title", "department", "seniority")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @model_validator(mode="after")
    def valid_dates(self) -> "EmploymentCreate":
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date cannot be before start date")
        return self


class EmploymentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_title: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    seniority: str | None = Field(default=None, max_length=100)
    employment_status: EmploymentStatus | None = None
    start_date: date | None = None
    end_date: date | None = None

    @field_validator("job_title", "department", "seniority")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class EmploymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    contact_id: UUID
    organisation_id: UUID
    job_title: str | None
    department: str | None
    seniority: str | None
    employment_status: EmploymentStatus
    start_date: date | None
    end_date: date | None
    first_observed_at: datetime | None
    last_observed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class DataSourceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    source_type: SourceType
    provider: str | None = Field(default=None, max_length=200)
    documentation_url: str | None = Field(default=None, max_length=500)
    status: SourceStatus = SourceStatus.ACTIVE
    licence_status: SourceLicenceStatus = SourceLicenceStatus.PENDING_REVIEW
    commercial_use_allowed: bool = False
    permitted_fields: list[str] = Field(default_factory=list)
    description: str | None = Field(default=None, max_length=2000)
    licence_reference: str | None = Field(default=None, max_length=300)
    attribution_requirements: str | None = Field(default=None, max_length=2000)
    retention_requirements: str | None = Field(default=None, max_length=2000)
    rate_limit_notes: str | None = Field(default=None, max_length=500)
    access_method: SourceAccessMethod = SourceAccessMethod.MANUAL
    connector_key: str | None = Field(default=None, max_length=100)
    last_reviewed_at: datetime | None = None
    review_notes: str | None = Field(default=None, max_length=2000)

    @field_validator(
        "name",
        "provider",
        "description",
        "licence_reference",
        "attribution_requirements",
        "retention_requirements",
        "rate_limit_notes",
        "connector_key",
        "review_notes",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("documentation_url")
    @classmethod
    def clean_documentation_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("permitted_fields")
    @classmethod
    def clean_permitted_fields(cls, value: list[str]) -> list[str]:
        return clean_string_list(
            value,
            field="Permitted fields",
            max_items=50,
            max_length=100,
        )

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str | None) -> str | None:
        if not value:
            raise ValueError("Source name is required")
        return value


class DataSourceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    source_type: SourceType | None = None
    provider: str | None = Field(default=None, max_length=200)
    documentation_url: str | None = Field(default=None, max_length=500)
    status: SourceStatus | None = None
    licence_status: SourceLicenceStatus | None = None
    commercial_use_allowed: bool | None = None
    permitted_fields: list[str] | None = None
    description: str | None = Field(default=None, max_length=2000)
    licence_reference: str | None = Field(default=None, max_length=300)
    attribution_requirements: str | None = Field(default=None, max_length=2000)
    retention_requirements: str | None = Field(default=None, max_length=2000)
    rate_limit_notes: str | None = Field(default=None, max_length=500)
    access_method: SourceAccessMethod | None = None
    connector_key: str | None = Field(default=None, max_length=100)
    last_reviewed_at: datetime | None = None
    review_notes: str | None = Field(default=None, max_length=2000)

    @field_validator(
        "name",
        "provider",
        "description",
        "licence_reference",
        "attribution_requirements",
        "retention_requirements",
        "rate_limit_notes",
        "connector_key",
        "review_notes",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("documentation_url")
    @classmethod
    def clean_documentation_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @field_validator("permitted_fields")
    @classmethod
    def clean_permitted_fields(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        return clean_string_list(
            value,
            field="Permitted fields",
            max_items=50,
            max_length=100,
        )


class DataSourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    source_type: SourceType
    provider: str | None
    documentation_url: str | None
    status: SourceStatus
    licence_status: SourceLicenceStatus
    commercial_use_allowed: bool
    permitted_fields: list[str]
    description: str | None
    licence_reference: str | None
    attribution_requirements: str | None
    retention_requirements: str | None
    rate_limit_notes: str | None
    access_method: SourceAccessMethod
    connector_key: str | None
    last_reviewed_at: datetime | None
    review_notes: str | None
    created_at: datetime
    updated_at: datetime


class SourceObservationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    data_source_id: UUID
    entity_type: EntityType
    organisation_id: UUID | None = None
    contact_id: UUID | None = None
    contact_organisation_id: UUID | None = None
    source_record_id: str | None = Field(default=None, max_length=300)
    record_url: str | None = Field(default=None, max_length=500)
    access_method: SourceAccessMethod = SourceAccessMethod.MANUAL
    retrieved_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    last_verified_at: datetime | None = None
    confidence: ConfidenceLevel = ConfidenceLevel.UNKNOWN
    field_name: str | None = Field(default=None, max_length=100)
    field_value: str | None = Field(default=None, max_length=5000)
    attribution: str | None = Field(default=None, max_length=500)

    @field_validator(
        "source_record_id",
        "field_name",
        "field_value",
        "attribution",
    )
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("record_url")
    @classmethod
    def clean_record_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value)

    @model_validator(mode="after")
    def validate_entity_reference(self) -> "SourceObservationCreate":
        references = {
            "organisation": self.organisation_id,
            "contact": self.contact_id,
            "employment": self.contact_organisation_id,
        }
        if references[self.entity_type] is None:
            raise ValueError(f"entity_type={self.entity_type} requires its matching ID")
        if sum(value is not None for value in references.values()) != 1:
            raise ValueError("Provide exactly one entity reference")
        return self


class SourceObservationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    last_verified_at: datetime | None = None
    confidence: ConfidenceLevel | None = None
    attribution: str | None = Field(default=None, max_length=500)

    @field_validator("attribution")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class ObservationSourceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    source_type: SourceType

    @computed_field
    @property
    def provenance_kind(self) -> Literal[
        "manual", "customer_provided", "external", "other"
    ]:
        if self.source_type == SourceType.MANUAL:
            return "manual"
        if self.source_type in {
            SourceType.CUSTOMER_IMPORT,
            SourceType.CUSTOMER_INTEGRATION,
        }:
            return "customer_provided"
        if self.source_type in {
            SourceType.OFFICIAL_API,
            SourceType.LICENSED_PROVIDER,
            SourceType.APPROVED_PUBLIC_DIRECTORY,
        }:
            return "external"
        return "other"


class SourceObservationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    data_source_id: UUID
    data_source: ObservationSourceResponse
    entity_type: str
    organisation_id: UUID | None
    contact_id: UUID | None
    contact_organisation_id: UUID | None
    source_record_id: str | None
    record_url: str | None
    access_method: SourceAccessMethod
    retrieved_at: datetime
    last_verified_at: datetime | None
    confidence: ConfidenceLevel
    field_name: str | None
    field_value: str | None
    attribution: str | None
    created_at: datetime
    updated_at: datetime


class LeadCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=300)
    organisation_id: UUID | None = None
    contact_id: UUID | None = None
    source: str | None = Field(default=None, max_length=100)
    status: LeadStatus = LeadStatus.NEW
    priority: LeadPriority = LeadPriority.MEDIUM
    assigned_member_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=5000)
    allow_duplicate: bool = False

    @field_validator("display_name", "source", "notes")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class LeadUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=300)
    organisation_id: UUID | None = None
    contact_id: UUID | None = None
    source: str | None = Field(default=None, max_length=100)
    status: LeadStatus | None = None
    priority: LeadPriority | None = None
    assigned_member_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=5000)
    last_activity_at: datetime | None = None
    archived: bool | None = None

    @field_validator("display_name", "source", "notes")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class LeadQualify(BaseModel):
    model_config = ConfigDict(extra="forbid")

    qualification_status: QualificationStatus
    qualification_method: QualificationMethod = QualificationMethod.MANUAL
    qualification_reason: str | None = Field(default=None, max_length=2000)
    qualification_notes: str | None = Field(default=None, max_length=5000)
    icp_id: UUID | None = None
    matched_criteria: list[str] = Field(default_factory=list)
    unknown_criteria: list[str] = Field(default_factory=list)
    mismatched_criteria: list[str] = Field(default_factory=list)

    @field_validator("qualification_reason", "qualification_notes")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator(
        "matched_criteria",
        "unknown_criteria",
        "mismatched_criteria",
    )
    @classmethod
    def clean_criteria(cls, value: list[str]) -> list[str]:
        return clean_string_list(
            value,
            field="Criteria",
            max_items=50,
            max_length=300,
        )

    @model_validator(mode="after")
    def ai_not_available(self) -> "LeadQualify":
        if self.qualification_method == QualificationMethod.AI_ASSISTED:
            raise ValueError("AI-assisted qualification is not available in this release")
        return self


class LeadResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    organisation_id: UUID | None
    contact_id: UUID | None
    display_name: str
    source: str | None
    status: LeadStatus
    priority: LeadPriority
    assigned_member_id: UUID | None
    notes: str | None
    qualification_status: QualificationStatus
    qualification_method: QualificationMethod | None
    qualification_reason: str | None
    qualification_notes: str | None
    qualified_at: datetime | None
    icp_id: UUID | None
    matched_criteria: list[str]
    unknown_criteria: list[str]
    mismatched_criteria: list[str]
    last_activity_at: datetime | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
