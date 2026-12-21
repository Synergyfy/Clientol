from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, urlencode

from app.discovery.base import (
    ConnectorError,
    ConnectorPage,
    DiscoveryQuery,
    NormalisedCompany,
)
from app.discovery.http import JsonHttpClient, UrllibJsonClient
from app.discovery.rate_limit import InMemorySlidingWindowLimiter, RateLimiter
from app.models.enums import LegalEntityStatus

GLEIF_ATTRIBUTION = "GLEIF LEI Records (CC0 1.0)"


class GLEIFConnector:
    key = "gleif"
    name = "GLEIF LEI Records"
    supported_filters = frozenset(
        {
            "company_name",
            "country",
            "lei",
            "registration_number",
            "jurisdiction",
            "entity_status",
            "registration_status",
        }
    )
    permitted_fields = frozenset(
        {
            "legal_name",
            "trading_name",
            "country",
            "region",
            "city",
            "address",
            "jurisdiction",
            "registration_number",
            "legal_form",
            "organisation_status",
            "registration_status",
            "source_record_id",
        }
    )

    def __init__(
        self,
        *,
        base_url: str,
        timeout_seconds: float,
        user_agent: str,
        client: JsonHttpClient | None = None,
        limiter: RateLimiter | None = None,
        rate_limit_per_minute: int = 60,
        max_retries: int = 2,
        max_retry_delay_seconds: float = 2.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds
        self._user_agent = user_agent
        self._client = client or UrllibJsonClient(
            max_retries=max_retries,
            max_retry_delay_seconds=max_retry_delay_seconds,
        )
        self._limiter = limiter or InMemorySlidingWindowLimiter(
            limit=max(1, rate_limit_per_minute)
        )

    def validate_configuration(self) -> list[str]:
        problems: list[str] = []
        if not self._base_url.startswith(("https://", "http://")):
            problems.append("GLEIF API base URL is invalid")
        if self._timeout <= 0:
            problems.append("GLEIF HTTP timeout must be positive")
        if not self._user_agent.strip():
            problems.append("Discovery User-Agent is missing")
        return problems

    def search(self, query: DiscoveryQuery) -> ConnectorPage:
        self._limiter.check()
        params: list[tuple[str, str]] = [
            ("page[size]", str(query.page_size)),
            ("page[number]", str(query.page)),
        ]
        if query.company_name:
            params.append(("filter[entity.legalName]", query.company_name))
        if query.country:
            params.append(("filter[entity.legalAddress.country]", query.country))
        if query.lei:
            params.append(("filter[lei]", query.lei))
        if query.registration_number:
            params.append(
                ("filter[entity.registeredAs]", query.registration_number)
            )
        if query.jurisdiction:
            params.append(("filter[entity.jurisdiction]", query.jurisdiction))
        if query.entity_status:
            params.append(("filter[entity.status]", query.entity_status.upper()))
        if query.registration_status:
            params.append(
                (
                    "filter[registration.status]",
                    query.registration_status.upper(),
                )
            )
        url = f"{self._base_url}/lei-records?{urlencode(params)}"
        payload = self._client.get_json(
            url,
            headers=self._headers(),
            timeout=self._timeout,
        )
        data = payload.get("data")
        if not isinstance(data, list):
            raise ConnectorError(
                "invalid_response",
                "GLEIF returned no result list.",
            )
        results: list[NormalisedCompany] = []
        for record in data:
            if not isinstance(record, dict):
                continue
            try:
                results.append(self._normalise(record))
            except ConnectorError:
                # One malformed record must not discard the rest of the page.
                continue
        pagination = (
            payload.get("meta", {}).get("pagination", {})
            if isinstance(payload.get("meta"), dict)
            else {}
        )
        current_page = int(pagination.get("currentPage", query.page))
        last_page = int(pagination.get("lastPage", current_page))
        total = int(pagination.get("total", len(results)))
        return ConnectorPage(
            results=results,
            total=total,
            page=current_page,
            page_size=query.page_size,
            has_more=current_page < last_page,
            attribution=GLEIF_ATTRIBUTION,
        )

    def fetch(self, source_record_id: str) -> NormalisedCompany:
        self._limiter.check()
        cleaned_id = source_record_id.strip()
        if not cleaned_id or len(cleaned_id) > 40:
            raise ConnectorError("invalid_record", "A valid GLEIF LEI is required.")
        url = f"{self._base_url}/lei-records/{quote(cleaned_id, safe='')}"
        payload = self._client.get_json(
            url,
            headers=self._headers(),
            timeout=self._timeout,
        )
        data = payload.get("data")
        if not isinstance(data, dict):
            raise ConnectorError("not_found", "The GLEIF record was not found.")
        return self._normalise(data)

    def _headers(self) -> dict[str, str]:
        return {
            "Accept": "application/vnd.api+json",
            "User-Agent": self._user_agent,
        }

    def _normalise(self, record: dict[str, Any]) -> NormalisedCompany:
        attributes = record.get("attributes")
        if not isinstance(attributes, dict):
            raise ConnectorError(
                "invalid_response",
                "GLEIF returned a record without attributes.",
            )
        entity = attributes.get("entity")
        if not isinstance(entity, dict):
            raise ConnectorError(
                "invalid_response",
                "GLEIF returned an entity without legal data.",
            )
        legal_name = entity.get("legalName")
        name = legal_name.get("name") if isinstance(legal_name, dict) else None
        if not isinstance(name, str) or not name.strip():
            raise ConnectorError(
                "invalid_response",
                "GLEIF returned a record without a legal name.",
            )

        registration = attributes.get("registration")
        registration = registration if isinstance(registration, dict) else {}
        legal_address = entity.get("legalAddress")
        legal_address = legal_address if isinstance(legal_address, dict) else {}

        other_names = entity.get("otherNames")
        trading_name = None
        if isinstance(other_names, list):
            for item in other_names:
                if isinstance(item, dict) and isinstance(item.get("name"), str):
                    trading_name = _clip(item["name"], 300)
                    break

        legal_form = entity.get("legalForm")
        legal_form_id = (
            legal_form.get("id") if isinstance(legal_form, dict) else None
        )
        registered_at = entity.get("registeredAt")
        registration_authority = (
            registered_at.get("id")
            if isinstance(registered_at, dict)
            else None
        )

        lei = attributes.get("lei")
        source_record_id = (
            lei if isinstance(lei, str) and lei.strip() else str(record.get("id", ""))
        )
        if not source_record_id:
            raise ConnectorError(
                "invalid_response",
                "GLEIF returned a record without an LEI.",
            )

        links = record.get("links")
        source_url = (
            links.get("self")
            if isinstance(links, dict) and isinstance(links.get("self"), str)
            else f"{self._base_url}/lei-records/{quote(source_record_id, safe='')}"
        )

        country = legal_address.get("country")
        if isinstance(country, str):
            country = country.strip().upper() or None
        else:
            country = None

        retrieved_at = datetime.now(timezone.utc)
        return NormalisedCompany(
            source_record_id=source_record_id,
            legal_name=_clip(name, 300) or name.strip(),
            trading_name=trading_name,
            country=country,
            region=_clip(legal_address.get("region"), 150),
            city=_clip(legal_address.get("city"), 150),
            address=_address_text(legal_address),
            jurisdiction=_clip(entity.get("jurisdiction"), 10),
            lei=(
                _clip(source_record_id, 20)
                if len(source_record_id) == 20
                else None
            ),
            registration_authority=_clip(registration_authority, 100),
            registration_number=_clip(entity.get("registeredAs"), 100),
            registration_status=_clip(registration.get("status"), 50),
            legal_form=_clip(legal_form_id, 100),
            organisation_status=_clip(entity.get("status"), 50),
            legal_entity_status=_normalise_legal_entity_status(
                entity.get("status")
            ),
            source_url=_clip(source_url, 500),
            source_updated_at=_parse_datetime(registration.get("lastUpdateDate")),
            retrieved_at=retrieved_at,
            confidence="high",
            attribution=f"{GLEIF_ATTRIBUTION}; retrieved {retrieved_at.date().isoformat()}",
        )


def _optional_text(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    return cleaned or None


def _clip(value: object, limit: int) -> str | None:
    cleaned = _optional_text(value)
    return cleaned[:limit] if cleaned else None


def _parse_datetime(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _normalise_legal_entity_status(value: object) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    mapping = {
        "ACTIVE": LegalEntityStatus.ACTIVE.value,
        "INACTIVE": LegalEntityStatus.INACTIVE.value,
    }
    return mapping.get(value.strip().upper(), LegalEntityStatus.UNKNOWN.value)


def _address_text(address: dict[str, Any]) -> str | None:
    parts: list[str] = []
    lines = address.get("addressLines")
    if isinstance(lines, list):
        parts.extend(
            line.strip()
            for line in lines
            if isinstance(line, str) and line.strip()
        )
    number = _optional_text(address.get("addressNumber"))
    if number:
        parts.append(number)
    postal_code = _optional_text(address.get("postalCode"))
    if postal_code:
        parts.append(postal_code)
    return ", ".join(parts) or None
