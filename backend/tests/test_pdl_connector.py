import logging

import pytest

from app.discovery.base import ConnectorError
from app.discovery.pdl import PDLConnector
from app.discovery.people_base import PeopleDiscoveryQuery


class FakeLimiter:
    def __init__(self) -> None:
        self.calls = 0
        self.error: ConnectorError | None = None

    def check(self) -> None:
        self.calls += 1
        if self.error is not None:
            raise self.error


class FakePostClient:
    def __init__(self, payload=None, error: Exception | None = None) -> None:
        self.payload = payload or {"data": [], "total": 0}
        self.error = error
        self.calls: list[dict] = []

    def post_json(self, url, *, headers, timeout, body):
        self.calls.append(
            {
                "url": url,
                "headers": headers,
                "timeout": timeout,
                "body": body,
            }
        )
        if self.error is not None:
            raise self.error
        return self.payload


def _connector(client: FakePostClient, limiter: FakeLimiter | None = None):
    return PDLConnector(
        base_url="https://api.pdl.test/v5",
        api_key="test-secret-key",
        timeout_seconds=2,
        user_agent="Clientol test",
        limiter=limiter or FakeLimiter(),
        client=client,
    )


def _person(**overrides):
    payload = {
        "id": "pdl-person-1",
        "full_name": "Jane Doe",
        "first_name": "Jane",
        "last_name": "Doe",
        "job_title": "VP Sales",
        "job_title_levels": ["vp"],
        "job_company_id": "pdl-company-1",
        "job_company_name": "Acme Ltd",
        "job_company_website": "acme.example",
        "work_email": "jane@acme.example",
        "phone_numbers": ["+44 20 0000 0000"],
        "profiles": ["https://www.linkedin.com/in/jane-doe"],
        "location_country": "United Kingdom",
        "location_region": "England",
        "location_locality": "London",
        "job_last_verified": "2026-01-01",
    }
    payload.update(overrides)
    return payload


def test_pdl_request_construction_uses_company_domain_and_supported_filters():
    client = FakePostClient({"data": [_person()], "total": 1})
    limiter = FakeLimiter()
    connector = _connector(client, limiter)

    page = connector.search(
        PeopleDiscoveryQuery(
            organisation_domain="acme.example",
            job_titles=("VP Sales",),
            seniorities=("vp",),
            page_size=20,
        )
    )

    assert limiter.calls == 1
    call = client.calls[0]
    assert call["url"] == "https://api.pdl.test/v5/person/search"
    assert call["headers"]["X-Api-Key"] == "test-secret-key"
    must = call["body"]["query"]["bool"]["must"]
    assert {"term": {"job_company_website": "acme.example"}} in must
    assert {"match_phrase": {"job_title": "VP Sales"}} in must
    assert {"terms": {"job_title_levels": ["vp"]}} in must
    assert call["body"]["size"] == 20
    assert call["body"]["titlecase"] is True
    assert page.total == 1
    assert page.has_more is False
    assert len(page.results) == 1
    assert page.results[0].email == "jane@acme.example"
    assert page.results[0].company_match_confidence == "high"


def test_pdl_legal_name_fallback_marks_match_low_confidence():
    client = FakePostClient({"data": [_person()], "total": 1})
    connector = _connector(client)

    page = connector.search(
        PeopleDiscoveryQuery(organisation_legal_name="Acme Ltd")
    )

    must = client.calls[0]["body"]["query"]["bool"]["must"]
    assert {"match_phrase": {"job_company_name": "Acme Ltd"}} in must
    assert page.results[0].company_match_confidence == "low"
    assert "verify" in (page.results[0].company_match_note or "").lower()


def test_pdl_scroll_token_is_sent_and_returned():
    client = FakePostClient(
        {"data": [_person()], "total": 2, "scroll_token": "next-token"}
    )
    connector = _connector(client)

    page = connector.search(
        PeopleDiscoveryQuery(
            organisation_domain="acme.example",
            cursor="provider-cursor",
        )
    )

    assert client.calls[0]["body"]["scroll_token"] == "provider-cursor"
    assert page.has_more is True
    assert page.next_cursor == "next-token"


def test_pdl_skips_malformed_records_and_preserves_unknown_values():
    client = FakePostClient(
        {
            "data": [
                {"full_name": "Missing Id"},
                {"id": "missing-name"},
                _person(
                    full_name=None,
                    first_name="No",
                    last_name="Mail",
                    work_email=None,
                    emails=[],
                    phone_numbers=[],
                    profiles=[],
                    location_country=None,
                    location_region=None,
                    location_locality=None,
                ),
            ],
            "total": 3,
        }
    )
    connector = _connector(client)

    page = connector.search(
        PeopleDiscoveryQuery(organisation_domain="acme.example")
    )

    assert len(page.results) == 1
    person = page.results[0]
    assert person.full_name == "No Mail"
    assert person.email is None
    assert person.phone is None
    assert person.profile_url is None
    assert person.country is None
    assert person.seniority == "vp"


def test_pdl_malformed_response_is_structured():
    connector = _connector(FakePostClient({"people": []}))

    with pytest.raises(ConnectorError) as exc:
        connector.search(
            PeopleDiscoveryQuery(organisation_domain="acme.example")
        )
    assert exc.value.code == "invalid_response"


def test_pdl_rejects_department_and_invalid_seniority():
    connector = _connector(FakePostClient())

    with pytest.raises(ConnectorError) as department:
        connector.search(
            PeopleDiscoveryQuery(
                organisation_domain="acme.example",
                departments=("Sales",),
            )
        )
    assert department.value.code == "unsupported_filter"

    with pytest.raises(ConnectorError) as seniority:
        connector.search(
            PeopleDiscoveryQuery(
                organisation_domain="acme.example",
                seniorities=("not-a-level",),
            )
        )
    assert seniority.value.code == "invalid_filter_value"


def test_pdl_propagates_rate_limit_and_provider_errors_without_secrets(caplog):
    limiter = FakeLimiter()
    limiter.error = ConnectorError(
        "rate_limited",
        "The provider rate limit was reached.",
        retryable=True,
    )
    connector = _connector(FakePostClient(), limiter)
    with caplog.at_level(logging.INFO):
        with pytest.raises(ConnectorError) as rate:
            connector.search(
                PeopleDiscoveryQuery(organisation_domain="acme.example")
            )
    assert rate.value.code == "rate_limited"
    assert "test-secret-key" not in caplog.text

    client_error = ConnectorError("http_error", "PDL returned HTTP 500.")
    connector = _connector(FakePostClient(error=client_error))
    with pytest.raises(ConnectorError) as provider:
        connector.search(
            PeopleDiscoveryQuery(organisation_domain="acme.example")
        )
    assert provider.value.code == "http_error"
