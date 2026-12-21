from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol, runtime_checkable


class ConnectorError(Exception):
    """A bounded, user-safe connector failure."""

    def __init__(self, code: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


@dataclass(frozen=True)
class DiscoveryQuery:
    company_name: str | None = None
    country: str | None = None
    lei: str | None = None
    registration_number: str | None = None
    jurisdiction: str | None = None
    entity_status: str | None = None
    registration_status: str | None = None
    page: int = 1
    page_size: int = 20


@dataclass(frozen=True)
class NormalisedCompany:
    source_record_id: str
    legal_name: str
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
    legal_entity_status: str | None = None
    trading_name: str | None = None
    source_url: str | None = None
    source_updated_at: datetime | None = None
    retrieved_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    confidence: str = "high"
    attribution: str | None = None


@dataclass(frozen=True)
class ConnectorPage:
    results: list[NormalisedCompany]
    total: int
    page: int
    page_size: int
    has_more: bool
    attribution: str
    retrieved_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


@runtime_checkable
class DiscoveryConnector(Protocol):
    key: str
    name: str
    supported_filters: frozenset[str]
    permitted_fields: frozenset[str]

    def validate_configuration(self) -> list[str]:
        """Return configuration problems; an empty list means usable."""

    def search(self, query: DiscoveryQuery) -> ConnectorPage:
        """Search the source and return normalised company records."""

    def fetch(self, source_record_id: str) -> NormalisedCompany:
        """Fetch one exact source record for conversion."""
