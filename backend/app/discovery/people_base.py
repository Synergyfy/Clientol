from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol, runtime_checkable

from app.discovery.base import ConnectorError


def _active_filters(query: "PeopleDiscoveryQuery") -> frozenset[str]:
    filters: set[str] = set()
    if query.organisation_legal_name:
        filters.add("company_name")
    if query.organisation_country:
        filters.add("company_country")
    if query.organisation_jurisdiction:
        filters.add("company_jurisdiction")
    if query.organisation_lei:
        filters.add("company_lei")
    if query.organisation_registration_number:
        filters.add("company_registration_number")
    if query.organisation_domain:
        filters.add("company_domain")
    if query.provider_company_id:
        filters.add("provider_company_id")
    if query.person_name:
        filters.add("person_name")
    if query.job_titles:
        filters.add("job_title")
    if query.departments:
        filters.add("department")
    if query.seniorities:
        filters.add("seniority")
    if query.location_country:
        filters.add("location_country")
    if query.has_email is not None:
        filters.add("has_email")
    if query.has_phone is not None:
        filters.add("has_phone")
    return frozenset(filters)


@dataclass(frozen=True)
class PeopleDiscoveryQuery:
    """A company-anchored people search request.

    Providers declare which of the optional filters they support. At least one
    company identifier must be present; the connector must not search the whole
    provider database.
    """

    organisation_legal_name: str | None = None
    organisation_country: str | None = None
    organisation_jurisdiction: str | None = None
    organisation_lei: str | None = None
    organisation_registration_number: str | None = None
    organisation_domain: str | None = None
    provider_company_id: str | None = None
    person_name: str | None = None
    job_titles: tuple[str, ...] = ()
    departments: tuple[str, ...] = ()
    seniorities: tuple[str, ...] = ()
    location_country: str | None = None
    has_email: bool | None = None
    has_phone: bool | None = None
    page: int = 1
    page_size: int = 20
    cursor: str | None = None

    @property
    def active_filters(self) -> frozenset[str]:
        return _active_filters(self)

    @property
    def has_company_anchor(self) -> bool:
        return any(
            (
                self.organisation_legal_name,
                self.organisation_lei,
                self.organisation_registration_number,
                self.organisation_domain,
                self.provider_company_id,
            )
        )


@dataclass(frozen=True)
class NormalisedPerson:
    """Provider-neutral person data mapped to Clientol's existing models.

    Provider quality and classification values are retained as provider
    metadata. They are not independently verified Clientol facts.
    """

    source_record_id: str
    full_name: str
    first_name: str | None = None
    last_name: str | None = None
    job_title: str | None = None
    department: str | None = None
    seniority: str | None = None
    employment_status: str = "current"
    provider_company_id: str | None = None
    provider_company_name: str | None = None
    company_domain: str | None = None
    company_lei: str | None = None
    company_match_confidence: str = "unknown"
    company_match_category: str = "uncertain"
    company_match_note: str | None = None
    email: str | None = None
    provider_email_quality: str | None = None
    email_verification_status: str | None = None
    phone: str | None = None
    profile_url: str | None = None
    country: str | None = None
    region: str | None = None
    city: str | None = None
    source_url: str | None = None
    source_updated_at: datetime | None = None
    retrieved_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    confidence: str = "unknown"
    attribution: str | None = None


@dataclass(frozen=True)
class PeopleConnectorPage:
    results: list[NormalisedPerson]
    total: int
    page: int
    page_size: int
    has_more: bool
    attribution: str
    retrieved_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    next_cursor: str | None = None
    provider_request_id: str | None = None
    estimated_credit_units: int | None = None


@runtime_checkable
class PeopleDiscoveryConnector(Protocol):
    key: str
    name: str
    supported_filters: frozenset[str]
    permitted_fields: frozenset[str]
    max_page_size: int
    supports_exact_fetch: bool

    def validate_configuration(self) -> list[str]:
        """Return configuration problems; an empty list means usable."""

    def search(self, query: PeopleDiscoveryQuery) -> PeopleConnectorPage:
        """Search the provider within one company scope."""

    def fetch(self, source_record_id: str) -> NormalisedPerson:
        """Fetch one exact provider person record.

        Connectors with ``supports_exact_fetch = False`` must raise
        ``ConnectorError("unsupported_operation", ...)``.
        """


def validate_people_query(
    connector: PeopleDiscoveryConnector,
    query: PeopleDiscoveryQuery,
) -> None:
    if not query.has_company_anchor:
        raise ConnectorError(
            "invalid_query",
            "A visible organisation identity is required for people discovery.",
        )
    if query.page < 1:
        raise ConnectorError("invalid_query", "Page must be at least 1.")
    if query.page_size < 1 or query.page_size > connector.max_page_size:
        raise ConnectorError(
            "invalid_query",
            f"Page size must be between 1 and {connector.max_page_size}.",
        )
    unsupported = query.active_filters - connector.supported_filters
    if unsupported:
        raise ConnectorError(
            "unsupported_filter",
            "The source does not support: "
            + ", ".join(sorted(unsupported))
            + ".",
        )
