import re
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlsplit, urlunsplit
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    BusinessType,
    ServiceDeliveryModel,
    ServiceEngagementType,
)
from app.services.identity import normalize_email

COUNTRY_CODE_RE = re.compile(r"^[A-Z]{2}$")
CURRENCY_RE = re.compile(r"^[A-Z]{3}$")
COMPANY_SIZE_RANGES = {
    "1-10",
    "11-50",
    "51-100",
    "101-500",
    "501-1000",
    "1000+",
}
ENGAGEMENT_TYPES = {member.value for member in ServiceEngagementType}


def _clean_list(
    values: list[str],
    *,
    field: str,
    max_items: int,
    max_length: int,
) -> list[str]:
    cleaned: list[str] = []
    for raw in values:
        if not isinstance(raw, str):
            raise ValueError(f"{field} entries must be strings")
        value = raw.strip()
        if not value:
            continue
        if len(value) > max_length:
            raise ValueError(f"{field} entries must be at most {max_length} characters")
        if value not in cleaned:
            cleaned.append(value)
    if len(cleaned) > max_items:
        raise ValueError(f"{field} may contain at most {max_items} entries")
    return cleaned


def _country_list(values: list[str], *, field: str) -> list[str]:
    cleaned = _clean_list(values, field=field, max_items=50, max_length=2)
    normalized = [code.upper() for code in cleaned]
    for code in normalized:
        if not COUNTRY_CODE_RE.fullmatch(code):
            raise ValueError(f"{field} must use ISO 3166-1 alpha-2 country codes")
    return normalized


def _normalize_url(value: str | None, *, field: str) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if "://" not in cleaned:
        cleaned = f"https://{cleaned}"
    parsed = urlsplit(cleaned)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError(f"{field} must use http or https")
    if not parsed.hostname or parsed.username or parsed.password:
        raise ValueError(f"{field} must be a valid public URL")
    try:
        _ = parsed.port
    except ValueError as exc:
        raise ValueError(f"{field} must be a valid public URL") from exc
    if "." not in parsed.hostname:
        raise ValueError(f"{field} must be a valid public URL")
    path = parsed.path.rstrip("/")
    return urlunsplit((parsed.scheme, parsed.netloc, path, parsed.query, parsed.fragment))


class BusinessProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(min_length=1, max_length=200)
    trading_name: str | None = Field(default=None, max_length=200)
    business_type: BusinessType
    description: str | None = Field(default=None, max_length=2000)
    website_url: str | None = Field(default=None, max_length=500)
    primary_country: str = Field(min_length=2, max_length=2)
    operating_timezone: str = Field(min_length=1, max_length=64)
    primary_email: str | None = Field(default=None, max_length=320)
    logo_url: str | None = Field(default=None, max_length=500)

    @field_validator("display_name", "trading_name", "description")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("display_name")
    @classmethod
    def display_name_required(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Business display name is required")
        return value

    @field_validator("website_url")
    @classmethod
    def normalize_website(cls, value: str | None) -> str | None:
        return _normalize_url(value, field="Website URL")

    @field_validator("logo_url")
    @classmethod
    def normalize_logo(cls, value: str | None) -> str | None:
        return _normalize_url(value, field="Logo URL")

    @field_validator("primary_country")
    @classmethod
    def normalize_country(cls, value: str) -> str:
        code = value.strip().upper()
        if not COUNTRY_CODE_RE.fullmatch(code):
            raise ValueError("Primary country must be an ISO 3166-1 alpha-2 code")
        return code

    @field_validator("operating_timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        timezone = value.strip()
        try:
            ZoneInfo(timezone)
        except Exception as exc:
            raise ValueError("Operating timezone must be a valid IANA timezone") from exc
        return timezone

    @field_validator("primary_email")
    @classmethod
    def normalize_optional_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return normalize_email(value)


class BusinessProfileResponse(BusinessProfileUpdate):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    created_at: datetime
    updated_at: datetime


class ServiceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    categories: list[str] = Field(default_factory=list)
    delivery_model: ServiceDeliveryModel = ServiceDeliveryModel.NOT_SPECIFIED
    coverage_regions: list[str] = Field(default_factory=list)
    engagement_type: ServiceEngagementType = ServiceEngagementType.PROJECT
    min_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    max_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str = "USD"
    is_active: bool = True

    @field_validator("name", "description")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Service name is required")
        return value

    @field_validator("categories")
    @classmethod
    def clean_categories(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Categories", max_items=10, max_length=100)

    @field_validator("coverage_regions")
    @classmethod
    def clean_coverage(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Coverage regions", max_items=30, max_length=100)

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        code = value.strip().upper()
        if not CURRENCY_RE.fullmatch(code):
            raise ValueError("Currency must be a three-letter ISO 4217 code")
        return code

    @model_validator(mode="after")
    def validate_price_range(self) -> "ServiceCreate":
        if (
            self.min_price is not None
            and self.max_price is not None
            and self.max_price < self.min_price
        ):
            raise ValueError("Maximum price must be greater than or equal to minimum price")
        return self


class ServiceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    categories: list[str] | None = None
    delivery_model: ServiceDeliveryModel | None = None
    coverage_regions: list[str] | None = None
    engagement_type: ServiceEngagementType | None = None
    min_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    max_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = None
    is_active: bool | None = None

    @field_validator("name", "description")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("categories")
    @classmethod
    def clean_categories(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_list(
            value, field="Categories", max_items=10, max_length=100
        )

    @field_validator("coverage_regions")
    @classmethod
    def clean_coverage(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_list(
            value, field="Coverage regions", max_items=30, max_length=100
        )

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        code = value.strip().upper()
        if not CURRENCY_RE.fullmatch(code):
            raise ValueError("Currency must be a three-letter ISO 4217 code")
        return code

    @model_validator(mode="after")
    def validate_price_range(self) -> "ServiceUpdate":
        if (
            self.min_price is not None
            and self.max_price is not None
            and self.max_price < self.min_price
        ):
            raise ValueError("Maximum price must be greater than or equal to minimum price")
        return self


class ServiceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    name: str
    description: str | None
    categories: list[str]
    delivery_model: ServiceDeliveryModel
    coverage_regions: list[str]
    engagement_type: ServiceEngagementType
    min_price: float | None
    max_price: float | None
    currency: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ICPUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(default="Primary ICP", min_length=1, max_length=200)
    target_industries: list[str] = Field(default_factory=list)
    target_countries: list[str] = Field(default_factory=list)
    target_regions: list[str] = Field(default_factory=list)
    company_size_ranges: list[str] = Field(default_factory=list)
    company_types: list[str] = Field(default_factory=list)
    target_revenue_min: Decimal | None = Field(default=None, ge=0)
    target_revenue_max: Decimal | None = Field(default=None, ge=0)
    target_revenue_currency: str = "USD"
    target_job_titles: list[str] = Field(default_factory=list)
    target_departments: list[str] = Field(default_factory=list)
    target_seniority_levels: list[str] = Field(default_factory=list)
    buyer_characteristics: list[str] = Field(default_factory=list)
    intent_signals: list[str] = Field(default_factory=list)
    preferred_engagement_types: list[str] = Field(default_factory=list)
    min_customer_budget: Decimal | None = Field(default=None, ge=0)
    max_customer_budget: Decimal | None = Field(default=None, ge=0)
    budget_currency: str = "USD"
    project_preferences: str | None = Field(default=None, max_length=1000)
    excluded_industries: list[str] = Field(default_factory=list)
    excluded_countries: list[str] = Field(default_factory=list)
    excluded_regions: list[str] = Field(default_factory=list)
    excluded_company_types: list[str] = Field(default_factory=list)
    excluded_company_size_ranges: list[str] = Field(default_factory=list)
    other_exclusions: list[str] = Field(default_factory=list)
    desired_qualified_prospects: int | None = Field(default=None, ge=0, le=1_000_000)
    desired_new_opportunities: int | None = Field(default=None, ge=0, le=1_000_000)
    preferred_acquisition_markets: list[str] = Field(default_factory=list)
    acquisition_preferences: list[str] = Field(default_factory=list)

    @field_validator("name", "project_preferences")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("target_industries")
    @classmethod
    def target_industries_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Target industries", max_items=30, max_length=100)

    @field_validator("target_regions")
    @classmethod
    def target_regions_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Target regions", max_items=30, max_length=100)

    @field_validator("target_countries")
    @classmethod
    def target_countries_list(cls, value: list[str]) -> list[str]:
        return _country_list(value, field="Target countries")

    @field_validator("company_size_ranges")
    @classmethod
    def company_sizes(cls, value: list[str]) -> list[str]:
        cleaned = _clean_list(value, field="Company size ranges", max_items=10, max_length=20)
        if any(item not in COMPANY_SIZE_RANGES for item in cleaned):
            raise ValueError("Company size ranges must use supported ranges")
        return cleaned

    @field_validator("company_types")
    @classmethod
    def company_types_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Company types", max_items=20, max_length=50)

    @field_validator("target_job_titles")
    @classmethod
    def job_titles(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Target job titles", max_items=30, max_length=200)

    @field_validator("target_departments")
    @classmethod
    def departments(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Target departments", max_items=30, max_length=100)

    @field_validator("target_seniority_levels")
    @classmethod
    def seniority(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Seniority levels", max_items=20, max_length=50)

    @field_validator("buyer_characteristics", "other_exclusions")
    @classmethod
    def buyer_characteristics_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Buyer characteristics", max_items=30, max_length=200)

    @field_validator("intent_signals")
    @classmethod
    def signals(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Intent signals", max_items=30, max_length=100)

    @field_validator("preferred_engagement_types")
    @classmethod
    def preferred_engagements(cls, value: list[str]) -> list[str]:
        cleaned = _clean_list(
            value, field="Preferred engagement types", max_items=10, max_length=50
        )
        if any(item not in ENGAGEMENT_TYPES for item in cleaned):
            raise ValueError("Preferred engagement types must use supported values")
        return cleaned

    @field_validator("excluded_industries")
    @classmethod
    def excluded_industries_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Excluded industries", max_items=30, max_length=100)

    @field_validator("excluded_countries")
    @classmethod
    def excluded_countries_list(cls, value: list[str]) -> list[str]:
        return _country_list(value, field="Excluded countries")

    @field_validator("excluded_regions")
    @classmethod
    def excluded_regions_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Excluded regions", max_items=30, max_length=100)

    @field_validator("excluded_company_types")
    @classmethod
    def excluded_company_types_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Excluded company types", max_items=20, max_length=50)

    @field_validator("excluded_company_size_ranges")
    @classmethod
    def excluded_sizes(cls, value: list[str]) -> list[str]:
        cleaned = _clean_list(
            value, field="Excluded company sizes", max_items=10, max_length=20
        )
        if any(item not in COMPANY_SIZE_RANGES for item in cleaned):
            raise ValueError("Excluded company sizes must use supported ranges")
        return cleaned

    @field_validator("preferred_acquisition_markets")
    @classmethod
    def acquisition_markets(kls, value: list[str]) -> list[str]:
        return _clean_list(
            value, field="Preferred acquisition markets", max_items=30, max_length=100
        )

    @field_validator("acquisition_preferences")
    @classmethod
    def acquisition_preferences_list(cls, value: list[str]) -> list[str]:
        return _clean_list(value, field="Acquisition preferences", max_items=20, max_length=200)

    @field_validator("target_revenue_currency", "budget_currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        code = value.strip().upper()
        if not CURRENCY_RE.fullmatch(code):
            raise ValueError("Currency must be a three-letter ISO 4217 code")
        return code

    @model_validator(mode="after")
    def validate_ranges(self) -> "ICPUpdate":
        if (
            self.target_revenue_min is not None
            and self.target_revenue_max is not None
            and self.target_revenue_max < self.target_revenue_min
        ):
            raise ValueError("Maximum target revenue must be greater than or equal to minimum")
        if (
            self.min_customer_budget is not None
            and self.max_customer_budget is not None
            and self.max_customer_budget < self.min_customer_budget
        ):
            raise ValueError("Maximum customer budget must be greater than or equal to minimum")
        return self


class ICPResponse(ICPUpdate):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    is_primary: bool
    schema_version: int
    target_revenue_min: float | None = None
    target_revenue_max: float | None = None
    min_customer_budget: float | None = None
    max_customer_budget: float | None = None
    created_at: datetime
    updated_at: datetime
