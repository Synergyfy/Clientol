from datetime import datetime, timezone
from typing import Any

from app.discovery.base import ConnectorError
from app.discovery.http import JsonHttpPostClient, UrllibJsonClient
from app.discovery.people_base import (
    NormalisedPerson,
    PeopleConnectorPage,
    PeopleDiscoveryQuery,
    validate_people_query,
)
from app.discovery.rate_limit import RateLimiter

PDL_SENIORITY_LEVELS = frozenset(
    {
        "unpaid",
        "training",
        "entry",
        "manager",
        "senior",
        "partner",
        "director",
        "vp",
        "owner",
        "cxo",
    }
)


def _string(value: Any) -> str | None:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned or None
    return None


def _as_int(value: Any, fallback: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


def _first_string(value: Any) -> str | None:
    if not isinstance(value, list):
        return None
    for item in value:
        if isinstance(item, str) and item.strip():
            return item.strip()
        if isinstance(item, dict):
            for key in ("url", "address", "name"):
                cleaned = _string(item.get(key))
                if cleaned:
                    return cleaned
    return None


def _current_professional_email(value: Any) -> str | None:
    if not isinstance(value, list):
        return None
    for item in value:
        if not isinstance(item, dict):
            continue
        if item.get("type") != "current_professional":
            continue
        address = _string(item.get("address"))
        if address:
            return address
    return None


def _parse_datetime(value: Any) -> datetime | None:
    raw = _string(value)
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


class PDLConnector:
    key = "pdl"
    name = "People Data Labs"
    supported_filters = frozenset(
        {
            "company_name",
            "company_domain",
            "person_name",
            "job_title",
            "seniority",
        }
    )
    permitted_fields = frozenset(
        {
            "full_name",
            "first_name",
            "last_name",
            "job_title",
            "seniority",
            "provider_company_id",
            "provider_company_name",
            "company_domain",
            "email",
            "provider_email_quality",
            "phone",
            "profile_url",
            "country",
            "region",
            "city",
            "source_record_id",
            "source_updated_at",
            "retrieved_at",
            "confidence",
            "attribution",
        }
    )
    max_page_size = 100
    supports_exact_fetch = False

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str | None,
        timeout_seconds: float,
        user_agent: str,
        limiter: RateLimiter,
        client: JsonHttpPostClient | None = None,
        max_retries: int = 2,
        max_retry_delay_seconds: float = 2.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = (api_key or "").strip()
        self._timeout = timeout_seconds
        self._user_agent = user_agent
        self._limiter = limiter
        self._client = client or UrllibJsonClient(
            max_retries=max_retries,
            max_retry_delay_seconds=max_retry_delay_seconds,
        )

    def validate_configuration(self) -> list[str]:
        problems: list[str] = []
        if not self._base_url:
            problems.append("PDL API base URL is not configured.")
        if not self._api_key:
            problems.append("PDL API key is not configured.")
        return problems

    def search(self, query: PeopleDiscoveryQuery) -> PeopleConnectorPage:
        validate_people_query(self, query)
        invalid_levels = set(query.seniorities) - PDL_SENIORITY_LEVELS
        if invalid_levels:
            raise ConnectorError(
                "invalid_filter_value",
                "Unsupported PDL seniority value: "
                + ", ".join(sorted(invalid_levels))
                + ".",
            )
        problems = self.validate_configuration()
        if problems:
            raise ConnectorError("configuration_error", "; ".join(problems))

        self._limiter.check()
        payload = self._client.post_json(
            f"{self._base_url}/person/search",
            headers={
                "Accept": "application/json",
                "X-Api-Key": self._api_key,
                "User-Agent": self._user_agent,
            },
            timeout=self._timeout,
            body=self._build_body(query),
        )

        data = payload.get("data")
        if not isinstance(data, list):
            raise ConnectorError(
                "invalid_response",
                "PDL returned an unexpected person-search response.",
            )
        scroll_token = _string(payload.get("scroll_token"))
        total = _as_int(payload.get("total"), len(data))
        results: list[NormalisedPerson] = []
        for item in data:
            person = self._normalise_person(item, query)
            if person is not None:
                results.append(person)
        return PeopleConnectorPage(
            results=results,
            total=total,
            page=query.page,
            page_size=query.page_size,
            has_more=bool(scroll_token),
            attribution="People Data Labs",
            next_cursor=scroll_token,
            estimated_credit_units=None,
        )

    def fetch(self, source_record_id: str) -> NormalisedPerson:
        raise ConnectorError(
            "unsupported_operation",
            "PDL exact-fetch is not enabled in this batch.",
        )

    def _build_body(self, query: PeopleDiscoveryQuery) -> dict[str, Any]:
        must: list[dict[str, Any]] = []
        if query.organisation_domain:
            must.append(
                {"term": {"job_company_website": query.organisation_domain}}
            )
        elif query.organisation_legal_name:
            must.append(
                {"match_phrase": {"job_company_name": query.organisation_legal_name}}
            )
        if query.person_name:
            must.append({"match_phrase": {"full_name": query.person_name}})
        if query.job_titles:
            must.append({"match_phrase": {"job_title": query.job_titles[0]}})
        if query.seniorities:
            must.append({"terms": {"job_title_levels": list(query.seniorities)}})

        body: dict[str, Any] = {
            "query": {"bool": {"must": must}},
            "size": query.page_size,
            "titlecase": True,
        }
        if query.cursor:
            body["scroll_token"] = query.cursor
        return body

    def _normalise_person(
        self,
        item: Any,
        query: PeopleDiscoveryQuery,
    ) -> NormalisedPerson | None:
        if not isinstance(item, dict):
            return None
        source_record_id = _string(item.get("id"))
        if not source_record_id:
            return None

        first_name = _string(item.get("first_name"))
        last_name = _string(item.get("last_name"))
        full_name = _string(item.get("full_name"))
        if not full_name:
            parts = [part for part in (first_name, last_name) if part]
            full_name = " ".join(parts) if parts else None
        if not full_name:
            return None

        levels = item.get("job_title_levels")
        seniority = None
        if isinstance(levels, list):
            level_values = [
                str(level).strip() for level in levels if str(level).strip()
            ]
            seniority = ", ".join(level_values) or None

        company_domain = _string(item.get("job_company_website"))
        company_match_confidence = (
            "high" if query.organisation_domain else "low"
        )
        company_match_note = (
            "Matched by company domain."
            if query.organisation_domain
            else "Matched by legal name only; verify the company identity."
        )

        return NormalisedPerson(
            source_record_id=source_record_id,
            full_name=full_name,
            first_name=first_name,
            last_name=last_name,
            job_title=_string(item.get("job_title")),
            department=None,
            seniority=seniority,
            employment_status="current",
            provider_company_id=_string(item.get("job_company_id")),
            provider_company_name=_string(item.get("job_company_name")),
            company_domain=company_domain,
            company_lei=None,
            company_match_confidence=company_match_confidence,
            company_match_note=company_match_note,
            email=(
                _string(item.get("work_email"))
                or _current_professional_email(item.get("emails"))
            ),
            provider_email_quality=None,
            email_verification_status=None,
            phone=_first_string(item.get("phone_numbers")),
            profile_url=(
                _string(item.get("linkedin_url"))
                or _first_string(item.get("profiles"))
            ),
            country=_string(item.get("location_country")),
            region=_string(item.get("location_region")),
            city=_string(item.get("location_locality")),
            source_url=None,
            source_updated_at=_parse_datetime(
                item.get("job_last_verified") or item.get("job_last_changed")
            ),
            confidence="unknown",
            attribution="People Data Labs",
        )
