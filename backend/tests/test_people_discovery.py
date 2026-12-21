import uuid

import pytest

from app.discovery.base import ConnectorError
from app.discovery.people_base import (
    NormalisedPerson,
    PeopleConnectorPage,
    PeopleDiscoveryQuery,
    validate_people_query,
)
from app.discovery.people_governance import evaluate_people_source
from app.discovery.people_registry import (
    clear_people_connector_cache,
    get_people_connector,
    register_people_connector,
)
from app.discovery.people_usage import build_people_search_usage
from app.models.enums import (
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
from app.models.intelligence import DataSource


class FakePeopleConnector:
    key = "fake_people"
    name = "Fake People Provider"
    supported_filters = frozenset({"company_name", "job_title", "seniority"})
    permitted_fields = frozenset(
        {"full_name", "job_title", "email", "profile_url"}
    )
    max_page_size = 50
    supports_exact_fetch = True

    def __init__(self, problems: list[str] | None = None) -> None:
        self.problems = problems or []

    def validate_configuration(self) -> list[str]:
        return list(self.problems)

    def search(self, query: PeopleDiscoveryQuery) -> PeopleConnectorPage:
        return PeopleConnectorPage(
            results=[
                NormalisedPerson(
                    source_record_id="person-1",
                    full_name="Jane Doe",
                    first_name="Jane",
                    last_name="Doe",
                    job_title="VP Sales",
                    provider_company_id="provider-company-1",
                    provider_company_name="Acme Ltd",
                    email="jane@example.com",
                    provider_email_quality="high",
                    profile_url="https://example.com/jane",
                )
            ],
            total=1,
            page=query.page,
            page_size=query.page_size,
            has_more=False,
            attribution="Fake People Provider",
            provider_request_id="request-1",
            estimated_credit_units=1,
        )

    def fetch(self, source_record_id: str) -> NormalisedPerson:
        return self.search(PeopleDiscoveryQuery(organisation_legal_name="Acme"))\
            .results[0]


def _source(**overrides) -> DataSource:
    payload = {
        "owner_workspace_id": None,
        "name": "Fake People Provider",
        "source_type": SourceType.LICENSED_PROVIDER,
        "status": SourceStatus.ACTIVE,
        "licence_status": SourceLicenceStatus.APPROVED,
        "commercial_use_allowed": True,
        "permitted_fields": ["full_name", "job_title"],
        "access_method": SourceAccessMethod.API,
        "connector_key": "fake_people",
    }
    payload.update(overrides)
    return DataSource(**payload)


def test_people_registry_is_separate_and_clears():
    clear_people_connector_cache()
    connector = FakePeopleConnector()
    register_people_connector(connector)

    assert get_people_connector("fake_people") is connector
    assert get_people_connector("gleif") is None

    clear_people_connector_cache()
    assert get_people_connector("fake_people") is None


def test_people_query_requires_company_anchor_and_declared_filters():
    connector = FakePeopleConnector()

    validate_people_query(
        connector,
        PeopleDiscoveryQuery(
            organisation_legal_name="Acme Ltd",
            job_titles=("VP Sales",),
            seniorities=("vp",),
            page_size=20,
        ),
    )

    with pytest.raises(ConnectorError) as missing_company:
        validate_people_query(
            connector,
            PeopleDiscoveryQuery(job_titles=("VP Sales",)),
        )
    assert missing_company.value.code == "invalid_query"

    with pytest.raises(ConnectorError) as unsupported:
        validate_people_query(
            connector,
            PeopleDiscoveryQuery(
                organisation_legal_name="Acme Ltd",
                departments=("Sales",),
            ),
        )
    assert unsupported.value.code == "unsupported_filter"
    assert "department" in unsupported.value.message

    with pytest.raises(ConnectorError) as page_size:
        validate_people_query(
            connector,
            PeopleDiscoveryQuery(
                organisation_legal_name="Acme Ltd",
                page_size=51,
            ),
        )
    assert page_size.value.code == "invalid_query"


def test_people_source_governance_gates_are_independent():
    connector = FakePeopleConnector()

    assert evaluate_people_source(
        _source(),
        connector=connector,
        feature_enabled=True,
    ).eligible

    assert not evaluate_people_source(
        _source(),
        connector=connector,
        feature_enabled=False,
    ).eligible
    assert not evaluate_people_source(
        _source(licence_status=SourceLicenceStatus.PENDING_REVIEW),
        connector=connector,
        feature_enabled=True,
    ).eligible
    assert not evaluate_people_source(
        _source(commercial_use_allowed=False),
        connector=connector,
        feature_enabled=True,
    ).eligible
    assert not evaluate_people_source(
        _source(permitted_fields=[]),
        connector=connector,
        feature_enabled=True,
    ).eligible
    assert not evaluate_people_source(
        _source(status=SourceStatus.DISABLED),
        connector=connector,
        feature_enabled=True,
    ).eligible
    assert not evaluate_people_source(
        _source(),
        connector=None,
        feature_enabled=True,
    ).eligible
    assert not evaluate_people_source(
        _source(),
        connector=FakePeopleConnector(problems=["API key is not configured."]),
        feature_enabled=True,
    ).eligible


def test_people_usage_event_records_workspace_and_provider_consumption():
    connector = FakePeopleConnector()
    query = PeopleDiscoveryQuery(organisation_legal_name="Acme Ltd")
    page = connector.search(query)
    workspace_id = uuid.uuid4()

    event = build_people_search_usage(
        workspace_id=workspace_id,
        provider_key=connector.key,
        page=page,
    )

    assert event.workspace_id == workspace_id
    assert event.provider_key == "fake_people"
    assert event.operation == "search"
    assert event.result_count == 1
    assert event.page == 1
    assert event.page_size == 20
    assert event.total == 1
    assert event.has_more is False
    assert event.estimated_credit_units == 1
    assert event.provider_request_id == "request-1"
    assert event.error_code is None
