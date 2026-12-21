import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select

from app.discovery.base import ConnectorError, ConnectorPage, DiscoveryQuery, NormalisedCompany
from app.discovery.gleif import GLEIFConnector
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    MembershipStatus,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
    WorkspaceRole,
)
from app.models.intelligence import DataSource, Organisation, SourceObservation
from app.models.icp import ICPProfile
from app.models.lead import WorkspaceLead
from app.services.workspace import add_membership


def make_source(
    db,
    *,
    workspace_id=None,
    name="GLEIF LEI Records",
    connector_key="gleif",
    licence_status=SourceLicenceStatus.APPROVED,
    status=SourceStatus.ACTIVE,
    commercial_use_allowed=True,
    attribution="GLEIF LEI Records (CC0 1.0)",
):
    source = DataSource(
        owner_workspace_id=workspace_id,
        name=name,
        source_type=SourceType.OFFICIAL_API,
        provider="Test provider",
        documentation_url="https://example.com/docs",
        status=status,
        licence_status=licence_status,
        commercial_use_allowed=commercial_use_allowed,
        permitted_fields=["legal_name", "country"],
        description="Test source",
        licence_reference="CC0 1.0",
        attribution_requirements=attribution,
        retention_requirements="Keep retrieval metadata.",
        rate_limit_notes="Test limit.",
        access_method=SourceAccessMethod.API,
        connector_key=connector_key,
        last_reviewed_at=datetime.now(timezone.utc),
        review_notes="Test review.",
    )
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def company(**overrides):
    values = {
        "source_record_id": "549300TESTLEI0000001",
        "legal_name": "Acme Holdings Ltd",
        "country": "GB",
        "city": "London",
        "region": "GB-ENG",
        "address": "1 Test Street, London, EC1A 1AA",
        "jurisdiction": "GB",
        "lei": "549300TESTLEI0000001",
        "registration_authority": "RA000585",
        "registration_number": "12345678",
        "legal_form": "TEST",
        "organisation_status": "ACTIVE",
        "legal_entity_status": "active",
        "registration_status": "ISSUED",
        "source_url": "https://api.gleif.org/api/v1/lei-records/549300TESTLEI0000001",
        "confidence": "high",
        "attribution": "GLEIF LEI Records (CC0 1.0); retrieved 2026-12-03",
    }
    values.update(overrides)
    return NormalisedCompany(**values)


class FakeConnector:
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
    permitted_fields = frozenset({"legal_name", "country"})

    def __init__(self, *, result=None, error: Exception | None = None):
        self.result = result or company()
        self.error = error
        self.last_query: DiscoveryQuery | None = None
        self.fetch_id: str | None = None

    def validate_configuration(self):
        return []

    def search(self, query):
        self.last_query = query
        if self.error is not None:
            raise self.error
        return ConnectorPage(
            results=[self.result],
            total=1,
            page=query.page,
            page_size=query.page_size,
            has_more=False,
            attribution="GLEIF LEI Records (CC0 1.0)",
        )

    def fetch(self, source_record_id):
        self.fetch_id = source_record_id
        if self.error is not None:
            raise self.error
        return self.result


def install_connector(monkeypatch, connector):
    monkeypatch.setattr(
        "app.discovery.service.get_connector",
        lambda key: connector if key == "gleif" else None,
    )


class FakeHttpClient:
    def __init__(self, payload):
        self.payload = payload
        self.url: str | None = None

    def get_json(self, url, *, headers, timeout):
        self.url = url
        return self.payload


def test_gleif_connector_normalises_search_and_fetch():
    payload = {
        "meta": {
            "pagination": {
                "currentPage": 1,
                "lastPage": 3,
                "total": 42,
                "perPage": 2,
            }
        },
        "data": [
            {
                "id": "549300TESTLEI0000001",
                "attributes": {
                    "lei": "549300TESTLEI0000001",
                    "entity": {
                        "legalName": {"name": "Acme Holdings Ltd", "language": "en"},
                        "otherNames": [{"name": "Acme", "language": "en"}],
                        "legalAddress": {
                            "addressLines": ["1 Test Street"],
                            "addressNumber": "Unit 2",
                            "city": "London",
                            "region": "GB-ENG",
                            "country": "GB",
                            "postalCode": "EC1A 1AA",
                        },
                        "jurisdiction": "GB",
                        "registeredAt": {"id": "RA000585"},
                        "registeredAs": "12345678",
                        "legalForm": {"id": "TEST"},
                        "status": "ACTIVE",
                    },
                    "registration": {
                        "status": "ISSUED",
                        "lastUpdateDate": "2026-01-02T03:04:05Z",
                    },
                },
                "links": {
                    "self": "https://api.gleif.org/api/v1/lei-records/549300TESTLEI0000001"
                },
            }
        ],
    }
    client = FakeHttpClient(payload)
    connector = GLEIFConnector(
        base_url="https://api.gleif.org/api/v1",
        timeout_seconds=8,
        user_agent="Clientol-Discovery-Test/1.0",
        client=client,
    )
    page = connector.search(DiscoveryQuery(company_name="Acme", country="GB", page=1, page_size=20))
    assert page.total == 42
    assert page.has_more is True
    assert "filter%5Bentity.legalName%5D=Acme" in client.url
    assert "filter%5Bentity.legalAddress.country%5D=GB" in client.url
    result = page.results[0]
    assert result.legal_name == "Acme Holdings Ltd"
    assert result.trading_name == "Acme"
    assert result.country == "GB"
    assert result.registration_number == "12345678"
    assert result.organisation_status == "ACTIVE"
    assert result.legal_entity_status == "active"
    assert result.lei == "549300TESTLEI0000001"
    assert result.registration_authority == "RA000585"
    assert result.address == "1 Test Street, Unit 2, EC1A 1AA"
    assert result.source_record_id == "549300TESTLEI0000001"
    assert result.source_updated_at is not None


def test_gleif_connector_builds_verified_filter_parameters():
    client = FakeHttpClient({"meta": {"pagination": {"currentPage": 1, "lastPage": 1, "total": 0}}, "data": []})
    connector = GLEIFConnector(
        base_url="https://api.gleif.org/api/v1",
        timeout_seconds=8,
        user_agent="Clientol-Discovery-Test/1.0",
        client=client,
    )
    connector.search(
        DiscoveryQuery(
            company_name="Acme",
            country="GB",
            lei="549300TESTLEI0000001",
            registration_number="12345678",
            jurisdiction="GB",
            entity_status="active",
            registration_status="issued",
            page=2,
            page_size=10,
        )
    )
    assert "filter%5Bentity.legalName%5D=Acme" in client.url
    assert "filter%5Bentity.legalAddress.country%5D=GB" in client.url
    assert "filter%5Blei%5D=549300TESTLEI0000001" in client.url
    assert "filter%5Bentity.registeredAs%5D=12345678" in client.url
    assert "filter%5Bentity.jurisdiction%5D=GB" in client.url
    assert "filter%5Bentity.status%5D=ACTIVE" in client.url
    assert "filter%5Bregistration.status%5D=ISSUED" in client.url
    assert "page%5Bnumber%5D=2" in client.url
    assert "page%5Bsize%5D=10" in client.url
    assert "region" not in connector.supported_filters
    assert "city" not in connector.supported_filters


def test_gleif_connector_maps_http_failures_to_connector_errors():
    class FailingClient:
        def get_json(self, url, *, headers, timeout):
            raise ConnectorError("rate_limited", "The source rate limit was reached.")

    connector = GLEIFConnector(
        base_url="https://api.gleif.org/api/v1",
        timeout_seconds=8,
        user_agent="Clientol-Discovery-Test/1.0",
        client=FailingClient(),
    )
    try:
        connector.search(DiscoveryQuery(company_name="Acme"))
    except ConnectorError as exc:
        assert exc.code == "rate_limited"
    else:
        raise AssertionError("Expected ConnectorError")


def test_search_uses_only_eligible_sources(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Discovery", slug="discovery")
    authenticate_as(owner)
    approved = make_source(db, name="Approved GLEIF", connector_key="gleif")
    pending = make_source(
        db,
        name="Pending source",
        connector_key="gleif",
        licence_status=SourceLicenceStatus.PENDING_REVIEW,
        commercial_use_allowed=False,
    )
    disabled = make_source(
        db,
        name="Disabled source",
        connector_key="gleif",
        status=SourceStatus.DISABLED,
    )
    connector = FakeConnector()
    install_connector(monkeypatch, connector)

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme", "country": "gb"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["results"]) == 1
    assert body["results"][0]["legal_name"] == "Acme Holdings Ltd"
    assert body["results"][0]["assessment"]["icp_fit"] == "not_configured"
    assert body["results"][0]["assessment"]["buying_intent"] == "unknown"
    assert "lei" in body["supported_filters"]
    assert body["total_kind"] == "provider_sum"
    states = {state["source_id"]: state for state in body["sources"]}
    assert states[str(approved.id)]["eligible"] is True
    assert states[str(pending.id)]["eligible"] is False
    assert "pending_review" in states[str(pending.id)]["message"]
    assert states[str(disabled.id)]["eligible"] is False
    assert connector.last_query is not None
    assert connector.last_query.company_name == "Acme"
    assert connector.last_query.country == "GB"
    db.expire_all()
    assert db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(AuditEvent.event_type == AuditEventType.DISCOVERY_SEARCHED.value)
    ) == 1


def test_search_rejects_invalid_iso_country(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="ISO Country", slug="iso-country")
    authenticate_as(owner)
    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme", "country": "ZZ"},
    )
    assert response.status_code == 422
    assert "ISO 3166-1" in response.text


def test_icp_multiple_countries_require_explicit_selection(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="ICP Countries", slug="icp-countries")
    icp = ICPProfile(
        workspace_id=workspace.id,
        is_primary=True,
        target_countries=["GB", "US"],
    )
    db.add(icp)
    db.commit()
    make_source(db, name="ICP Source")
    authenticate_as(owner)
    connector = FakeConnector()
    install_connector(monkeypatch, connector)

    implicit = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme"},
    )
    assert implicit.status_code == 200, implicit.text
    assert connector.last_query is not None, implicit.text
    assert connector.last_query.country is None
    assert any(
        item.startswith("target_country_selection_required")
        for item in implicit.json()["icp_context_used"]
    )

    explicit = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme", "country": "GB"},
    )
    assert explicit.status_code == 200, explicit.text
    assert connector.last_query.country == "GB"
    assert "country=GB" in explicit.json()["applied_filters"]


def test_search_handles_partial_connector_failure(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Partial", slug="partial")
    authenticate_as(owner)
    make_source(db, name="GLEIF", connector_key="gleif")
    failing_source = make_source(db, name="Failing source", connector_key="failing")

    def get_connector(key):
        if key == "gleif":
            return FakeConnector()
        if key == "failing":
            return FakeConnector(error=ConnectorError("timeout", "Source timed out."))
        return None

    monkeypatch.setattr("app.discovery.service.get_connector", get_connector)
    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["results"]) == 1
    states = {state["source_id"]: state for state in body["sources"]}
    assert states[str(failing_source.id)]["error"] == "Source timed out."
    assert states[str(failing_source.id)]["result_count"] == 0


def test_search_marks_duplicates_and_existing_leads(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Duplicate Search", slug="duplicate-search")
    authenticate_as(owner)
    source = make_source(db)
    existing = Organisation(
        owner_workspace_id=workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        country="GB",
    )
    db.add(existing)
    db.commit()
    db.refresh(existing)
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=existing.id,
        display_name=existing.name,
        source="manual",
    )
    db.add(lead)
    db.commit()
    install_connector(monkeypatch, FakeConnector())

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme"},
    )
    assert response.status_code == 200, response.text
    result = response.json()["results"][0]
    assert result["duplicate"]["organisation_id"] == str(existing.id)
    assert result["duplicate"]["reason"] == "same normalised name and compatible country"
    assert result["existing_lead_id"] == str(lead.id)


def test_conversion_creates_organisation_observation_and_lead(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Convert", slug="convert")
    authenticate_as(owner)
    source = make_source(db)
    install_connector(monkeypatch, FakeConnector())

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
            "notes": "Converted from approved source.",
        },
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["created_organisation"] is True
    assert body["organisation"]["name"] == "Acme Holdings Ltd"
    assert body["organisation"]["registration_number"] == "12345678"
    assert body["lead"]["organisation_id"] == body["organisation"]["id"]
    assert body["lead"]["notes"] == "Converted from approved source."

    db.expire_all()
    organisation = db.get(Organisation, uuid.UUID(body["organisation"]["id"]))
    assert organisation is not None
    assert organisation.owner_workspace_id == workspace.id
    observation = db.get(SourceObservation, uuid.UUID(body["source_observation_id"]))
    assert observation is not None
    assert observation.owner_workspace_id == workspace.id
    assert observation.source_record_id == "549300TESTLEI0000001"
    assert observation.data_source_id == source.id
    lead = db.get(WorkspaceLead, uuid.UUID(body["lead"]["id"]))
    assert lead is not None
    assert lead.workspace_id == workspace.id
    assert organisation.lei == "549300TESTLEI0000001"
    observations = db.scalars(
        select(SourceObservation).where(
            SourceObservation.organisation_id == organisation.id
        )
    ).all()
    assert len(observations) > 1
    assert any(item.field_name == "lei" and item.field_value == "549300TESTLEI0000001" for item in observations)
    assert any(item.field_name is None for item in observations)


def test_repeat_conversion_reuses_provenance_observations(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Repeat Convert", slug="repeat-convert")
    authenticate_as(owner)
    source = make_source(db)
    install_connector(monkeypatch, FakeConnector())

    first = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
        },
    )
    assert first.status_code == 201, first.text
    organisation_id = first.json()["organisation"]["id"]
    lead_id = first.json()["lead"]["id"]

    archived = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead_id}",
        json={"archived": True},
    )
    assert archived.status_code == 200

    second = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
            "organisation_id": organisation_id,
        },
    )
    assert second.status_code == 201, second.text

    db.expire_all()
    observations = db.scalars(
        select(SourceObservation).where(
            SourceObservation.organisation_id == uuid.UUID(organisation_id)
        )
    ).all()
    field_names = [item.field_name for item in observations]
    assert field_names.count(None) == 1
    assert len(field_names) == len(set(field_names))


def test_conversion_reuses_existing_organisation_and_blocks_duplicate_lead(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Convert Duplicate", slug="convert-duplicate")
    authenticate_as(owner)
    source = make_source(db)
    existing = Organisation(
        owner_workspace_id=workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        country="GB",
    )
    db.add(existing)
    db.commit()
    db.refresh(existing)
    install_connector(monkeypatch, FakeConnector())

    duplicate = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
        },
    )
    assert duplicate.status_code == 409

    converted = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
            "organisation_id": str(existing.id),
        },
    )
    assert converted.status_code == 201, converted.text
    assert converted.json()["created_organisation"] is False
    assert converted.json()["organisation"]["id"] == str(existing.id)

    again = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
            "organisation_id": str(existing.id),
        },
    )
    assert again.status_code == 409


def test_pending_and_disabled_sources_cannot_convert(
    client, db, make_workspace, authenticate_as, monkeypatch
):
    workspace, _, owner = make_workspace(name="Blocked Source", slug="blocked-source")
    authenticate_as(owner)
    pending = make_source(
        db,
        name="Pending",
        licence_status=SourceLicenceStatus.PENDING_REVIEW,
        commercial_use_allowed=False,
    )
    install_connector(monkeypatch, FakeConnector())

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(pending.id),
            "source_record_id": "549300TESTLEI0000001",
        },
    )
    assert response.status_code == 422
    assert "pending_review" in response.json()["error"]["message"]


def test_cross_workspace_private_source_is_invisible(
    client, db, make_workspace, authenticate_as, make_user, monkeypatch
):
    workspace_a, _, _ = make_workspace(name="Source A", slug="source-a")
    workspace_b, _, owner_b = make_workspace(
        name="Source B",
        slug="source-b",
        user=make_user(email="sourceb@example.com"),
    )
    private_source = make_source(db, workspace_id=workspace_a.id, name="Private A")
    install_connector(monkeypatch, FakeConnector())

    authenticate_as(owner_b)
    sources = client.get(f"/api/v1/workspaces/{workspace_b.id}/discovery/sources")
    assert sources.status_code == 200
    assert all(item["source_id"] != str(private_source.id) for item in sources.json())

    convert = client.post(
        f"/api/v1/workspaces/{workspace_b.id}/discovery/convert",
        json={
            "source_id": str(private_source.id),
            "source_record_id": "549300TESTLEI0000001",
        },
    )
    assert convert.status_code == 422
    assert "not found" in convert.json()["error"]["message"].lower()


def test_discovery_permissions(
    client, db, make_workspace, authenticate_as, make_user, monkeypatch
):
    workspace, _, owner = make_workspace(name="Discovery Permissions", slug="discovery-permissions")
    analyst = make_user(email="discovery-analyst@example.com")
    add_membership(db, workspace=workspace, user=analyst, role=WorkspaceRole.ANALYST)
    viewer = make_user(email="discovery-viewer@example.com")
    add_membership(db, workspace=workspace, user=viewer, role=WorkspaceRole.VIEWER)
    sales = make_user(email="discovery-sales@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
    )
    source = make_source(db)
    install_connector(monkeypatch, FakeConnector())

    authenticate_as(analyst)
    search = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/search",
        json={"company_name": "Acme"},
    )
    assert search.status_code == 200
    convert = client.post(
        f"/api/v1/workspaces/{workspace.id}/discovery/convert",
        json={
            "source_id": str(source.id),
            "source_record_id": "549300TESTLEI0000001",
        },
    )
    assert convert.status_code == 403

    authenticate_as(viewer)
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/discovery/search",
            json={"company_name": "Acme"},
        ).status_code
        == 403
    )

    authenticate_as(sales)
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/discovery/convert",
            json={
                "source_id": str(source.id),
                "source_record_id": "549300TESTLEI0000001",
            },
        ).status_code
        == 201
    )


def test_suspended_membership_cannot_use_discovery(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, _ = make_workspace(name="Suspended Discovery", slug="suspended-discovery")
    suspended = make_user(email="suspended-discovery@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=suspended,
        role=WorkspaceRole.ADMIN,
        status=MembershipStatus.SUSPENDED,
    )
    authenticate_as(suspended)
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/discovery/search",
            json={"company_name": "Acme"},
        ).status_code
        == 404
    )


def test_global_source_is_read_only_through_workspace_endpoint(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Global Source", slug="global-source")
    authenticate_as(owner)
    source = make_source(db, workspace_id=None, name="Global source")
    response = client.patch(
        f"/api/v1/workspaces/{workspace.id}/data-sources/{source.id}",
        json={"status": "disabled"},
    )
    assert response.status_code == 403


def test_workspace_source_cannot_self_approve(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Self Approve", slug="self-approve")
    authenticate_as(owner)
    base = f"/api/v1/workspaces/{workspace.id}/data-sources"

    approved = client.post(
        base,
        json={
            "name": "Self-approved source",
            "source_type": "official_api",
            "licence_status": "approved",
            "commercial_use_allowed": True,
            "connector_key": "gleif",
        },
    )
    assert approved.status_code == 422

    created = client.post(
        base,
        json={
            "name": "Workspace source",
            "source_type": "manual",
            "connector_key": "gleif",
        },
    )
    assert created.status_code == 201, created.text
    source_id = created.json()["id"]

    patch = client.patch(
        f"{base}/{source_id}",
        json={
            "licence_status": "approved",
            "commercial_use_allowed": True,
        },
    )
    assert patch.status_code == 422
