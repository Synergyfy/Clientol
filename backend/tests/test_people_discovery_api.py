import time
from types import SimpleNamespace
from uuid import UUID

import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app.discovery.base import ConnectorError
from app.discovery.people_base import (
    NormalisedPerson,
    PeopleConnectorPage,
    PeopleDiscoveryQuery,
)
from app.discovery.people_registry import (
    clear_people_connector_cache,
    register_people_connector,
)
from app.discovery import people_save_service, people_service
from app.discovery.people_cursor import (
    decode_people_cursor,
    encode_people_cursor,
)
from app.discovery.people_selection import (
    decode_people_search_token,
    decode_people_selection,
    encode_people_search_token,
    encode_people_selection,
)
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    EmailVerificationStatus,
    EmploymentStatus,
    LeadStatus,
    QualificationStatus,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
    WorkspaceRole,
)
from app.models.intelligence import (
    Contact,
    ContactOrganisation,
    DataSource,
    SourceObservation,
)
from app.models.lead import WorkspaceLead
from app.services.workspace import add_membership


class FakePDLConnector:
    key = "pdl"
    name = "Fake PDL"
    supported_filters = frozenset(
        {"company_name", "company_domain", "person_name", "job_title", "seniority"}
    )
    permitted_fields = frozenset(
        {"full_name", "job_title", "email", "profile_url"}
    )
    max_page_size = 50
    supports_exact_fetch = False

    def __init__(self, *, next_cursor: str | None = None) -> None:
        self.next_cursor = next_cursor
        self.last_query: PeopleDiscoveryQuery | None = None

    def validate_configuration(self) -> list[str]:
        return []

    def search(self, query: PeopleDiscoveryQuery) -> PeopleConnectorPage:
        self.last_query = query
        return PeopleConnectorPage(
            results=[
                NormalisedPerson(
                    source_record_id="pdl-person-1",
                    full_name="Jane Doe",
                    first_name="Jane",
                    last_name="Doe",
                    job_title="VP Sales",
                    seniority="vp",
                    provider_company_id="pdl-company-1",
                    provider_company_name="Acme PDL",
                    company_domain="acme-pdl.example",
                    company_match_confidence=(
                        "high" if query.organisation_domain else "low"
                    ),
                    company_match_note=(
                        "Matched by company domain."
                        if query.organisation_domain
                        else "Matched by legal name only; verify the company identity."
                    ),
                    email="jane@acme-pdl.example",
                    provider_email_quality="provider-reported",
                    profile_url="https://example.com/jane",
                )
            ],
            total=1,
            page=query.page,
            page_size=query.page_size,
            has_more=bool(self.next_cursor),
            attribution="Fake PDL",
            next_cursor=self.next_cursor,
            estimated_credit_units=None,
        )

    def fetch(self, source_record_id: str) -> NormalisedPerson:
        raise ConnectorError(
            "unsupported_operation",
            "Exact fetch is not enabled.",
        )


@pytest.fixture(autouse=True)
def clean_people_registry():
    clear_people_connector_cache()
    yield
    clear_people_connector_cache()


def _settings(*, enabled: bool = True):
    return SimpleNamespace(
        people_discovery_enabled=enabled,
        people_discovery_provider="pdl",
        people_discovery_max_page_size=50,
        people_discovery_cursor_secret=SecretStr("test-cursor-secret"),
        people_discovery_cursor_ttl_seconds=1800,
        people_discovery_selection_ttl_seconds=1800,
        people_discovery_problems=lambda: (
            [] if enabled else ["People discovery is disabled."]
        ),
    )


def _install_settings(monkeypatch, *, enabled: bool = True):
    monkeypatch.setattr(
        people_service,
        "get_settings",
        lambda: _settings(enabled=enabled),
    )
    monkeypatch.setattr(
        people_save_service,
        "get_settings",
        lambda: _settings(enabled=enabled),
    )


_PERMITTED_FIELDS = [
    "source_record_id",
    "full_name",
    "first_name",
    "last_name",
    "job_title",
    "seniority",
    "provider_company_id",
    "provider_company_name",
    "email",
    "provider_email_quality",
    "profile_url",
]


def _add_source(
    db,
    workspace_id,
    *,
    licence_status: SourceLicenceStatus = SourceLicenceStatus.APPROVED,
    commercial_use_allowed: bool = True,
    permitted_fields: list[str] | None = None,
    status: SourceStatus = SourceStatus.ACTIVE,
):
    source = DataSource(
        owner_workspace_id=workspace_id,
        name="PDL People",
        source_type=SourceType.LICENSED_PROVIDER,
        provider="People Data Labs",
        documentation_url="https://docs.peopledatalabs.com/docs/reference-person-search-api",
        status=status,
        licence_status=licence_status,
        commercial_use_allowed=commercial_use_allowed,
        permitted_fields=(
            list(permitted_fields)
            if permitted_fields is not None
            else list(_PERMITTED_FIELDS)
        ),
        access_method=SourceAccessMethod.API,
        connector_key="pdl",
        attribution_requirements="People Data Labs",
    )
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


def _create_organisation(
    client,
    workspace_id,
    *,
    website: str | None,
    name: str = "Acme PDL",
    allow_duplicate: bool = False,
) -> dict:
    payload = {
        "name": name,
        "website_url": website,
        "email": "hello@acme-pdl.example",
    }
    if allow_duplicate:
        payload["allow_duplicate"] = True
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/organisations",
        json=payload,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _capabilities_path(workspace_id, organisation_id):
    return (
        f"/api/v1/workspaces/{workspace_id}/organisations/"
        f"{organisation_id}/people-discovery"
    )


def _search_token(
    client,
    workspace_id,
    organisation_id,
    *,
    job_title: str = "VP Sales",
) -> tuple[str, str]:
    response = client.post(
        _capabilities_path(workspace_id, organisation_id) + "/search",
        json={"job_title": job_title, "page_size": 20},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    token = body["results"][0]["selection_token"]
    search_token = body["search_token"]
    assert token
    assert search_token
    return token, search_token


def _save(
    client,
    workspace_id,
    organisation_id,
    search_token: str,
    tokens: list[str],
    *,
    create_lead: bool = False,
):
    return client.post(
        _capabilities_path(workspace_id, organisation_id) + "/save",
        json={
            "search_token": search_token,
            "selections": [
                {"selection_token": token, "create_lead": create_lead}
                for token in tokens
            ],
        },
    )


def _review(
    client,
    workspace_id,
    organisation_id,
    search_token: str,
    tokens: list[str],
):
    return client.post(
        _capabilities_path(workspace_id, organisation_id) + "/review",
        json={
            "search_token": search_token,
            "selections": [
                {"selection_token": token, "create_lead": False}
                for token in tokens
            ],
        },
    )


def _variant_token(
    token: str,
    *,
    source_record_id: str,
    full_name: str,
    email: str,
) -> str:
    decoded = decode_people_selection(
        secret="test-cursor-secret",
        token=token,
    )
    person = dict(decoded.person)
    person.update(
        {
            "source_record_id": source_record_id,
            "full_name": full_name,
            "first_name": full_name.split(" ")[0],
            "last_name": full_name.split(" ")[-1],
            "email": email,
            "profile_url": f"https://example.com/{source_record_id}",
        }
    )
    return encode_people_selection(
        secret="test-cursor-secret",
        context=decoded.context,
        person=person,
        ttl_seconds=1800,
    )


def test_people_discovery_capabilities_and_company_match(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Capabilities", slug="people-capabilities"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    source = _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    response = client.get(_capabilities_path(workspace.id, organisation["id"]))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["enabled"] is True
    assert body["available"] is True
    assert body["source"]["id"] == str(source.id)
    assert "company_domain" in body["supported_filters"]
    assert "job_title" in body["supported_filters"]
    assert "department" in body["unsupported_filters"]
    assert "location_country" in body["unsupported_filters"]
    assert body["company_match"]["basis"] == "domain"
    assert body["company_match"]["category"] == "exact_domain"
    assert body["company_match"]["confidence"] == "high"
    assert body["company_match"]["organisation_name"] == "Acme PDL"


def test_people_discovery_search_normalises_and_audits(
    client, db, monkeypatch, make_workspace, authenticate_as, caplog
):
    workspace, _, owner = make_workspace(
        name="People Search", slug="people-search"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    connector = FakePDLConnector()
    register_people_connector(connector)
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={
            "job_title": "VP Sales",
            "seniority": "vp",
            "page": 1,
            "page_size": 20,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] == 1
    assert body["results"][0]["full_name"] == "Jane Doe"
    assert body["results"][0]["provider_email_quality"] == "provider-reported"
    assert body["results"][0]["email_verification_status"] is None
    assert body["company_match"]["basis"] == "domain"
    assert body["company_match"]["category"] == "exact_domain"
    assert body["results"][0]["company_match_category"] == "exact_domain"
    assert "email" in body["provider_reported_fields"]
    assert "department" in body["unavailable_fields"]
    assert body["search_token"]
    assert body["source"]["connector_key"] == "pdl"
    assert body["next_cursor"] is None

    assert connector.last_query is not None
    assert connector.last_query.organisation_domain == "acme-pdl.example"
    assert connector.last_query.job_titles == ("VP Sales",)
    assert connector.last_query.seniorities == ("vp",)

    db.expire_all()
    events = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.event_type == AuditEventType.DISCOVERY_SEARCHED.value,
            AuditEvent.target_type == "people_discovery_search",
        )
    )
    assert events == 1
    assert "test-api-key" not in caplog.text


def test_people_discovery_cursor_is_signed_and_bound(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Cursor", slug="people-cursor"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    connector = FakePDLConnector(next_cursor="provider-next")
    register_people_connector(connector)
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    first = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales", "page_size": 20},
    )
    assert first.status_code == 200, first.text
    cursor = first.json()["next_cursor"]
    assert cursor
    assert cursor != "provider-next"

    second = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={
            "job_title": "VP Sales",
            "cursor": cursor,
            "page": 2,
            "page_size": 20,
        },
    )
    assert second.status_code == 200, second.text
    assert connector.last_query is not None
    assert connector.last_query.cursor == "provider-next"

    tampered = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={
            "job_title": "VP Sales",
            "cursor": cursor[:-2] + "xx",
            "page": 2,
            "page_size": 20,
        },
    )
    assert tampered.status_code == 422

    changed_scope = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={
            "job_title": "Director",
            "cursor": cursor,
            "page": 2,
            "page_size": 20,
        },
    )
    assert changed_scope.status_code == 422


def test_people_discovery_rejects_unsupported_filters_and_bad_page_size(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Filters", slug="people-filters"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    path = _capabilities_path(workspace.id, organisation["id"]) + "/search"

    department = client.post(
        path,
        json={"department": "Sales"},
    )
    assert department.status_code == 422
    assert "department" in department.json()["error"]["message"].lower()

    too_large = client.post(
        path,
        json={"job_title": "VP Sales", "page_size": 51},
    )
    assert too_large.status_code == 422


def test_people_discovery_governance_feature_and_source_state(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Governance", slug="people-governance"
    )
    authenticate_as(owner)
    register_people_connector(FakePDLConnector())
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    path = _capabilities_path(workspace.id, organisation["id"])

    _install_settings(monkeypatch, enabled=False)
    disabled = client.get(path)
    assert disabled.status_code == 200
    assert disabled.json()["available"] is False
    assert "disabled" in disabled.json()["message"].lower()
    assert client.post(path + "/search", json={"job_title": "VP Sales"}).status_code == 503

    _install_settings(monkeypatch, enabled=True)
    pending_source = _add_source(
        db,
        workspace.id,
        licence_status=SourceLicenceStatus.PENDING_REVIEW,
        commercial_use_allowed=False,
    )
    pending = client.post(path + "/search", json={"job_title": "VP Sales"})
    assert pending.status_code == 503
    assert "licence" in pending.json()["error"]["message"].lower()
    assert pending_source.licence_status == SourceLicenceStatus.PENDING_REVIEW


def test_people_discovery_workspace_and_permission_isolation(
    client, db, monkeypatch, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="People Isolation A", slug="people-isolation-a"
    )
    other_workspace, _, other_owner = make_workspace(
        name="People Isolation B",
        slug="people-isolation-b",
        user=make_user(email="people-isolation-b@example.com"),
    )
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    source = _add_source(db, workspace.id)
    authenticate_as(owner)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    path = _capabilities_path(workspace.id, organisation["id"])

    viewer = make_user(email="people-viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
    )
    authenticate_as(viewer)
    assert client.get(path).status_code == 403

    authenticate_as(other_owner)
    assert (
        client.get(
            _capabilities_path(other_workspace.id, organisation["id"])
        ).status_code
        == 404
    )
    assert source.owner_workspace_id == workspace.id


def test_people_discovery_redacts_fields_not_permitted_by_source(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Redaction", slug="people-redaction"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(
        db,
        workspace.id,
        permitted_fields=["source_record_id", "full_name"],
    )
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 200, response.text
    person = response.json()["results"][0]
    assert person["full_name"] == "Jane Doe"
    assert person["source_record_id"] == "pdl-person-1"
    assert person["job_title"] is None
    assert person["email"] is None
    assert person["provider_email_quality"] is None
    assert person["profile_url"] is None


def test_people_discovery_requires_name_and_record_id_permission(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Required Fields", slug="people-required-fields"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id, permitted_fields=["full_name"])
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 503
    assert "required people fields" in response.json()["error"]["message"].lower()


def test_people_discovery_legal_name_fallback_is_low_confidence(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Name Match", slug="people-name-match"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    connector = FakePDLConnector()
    register_people_connector(connector)
    _add_source(db, workspace.id)
    organisation = _create_organisation(client, workspace.id, website=None)

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["company_match"]["basis"] == "legal_name"
    assert body["company_match"]["category"] == "possible_name"
    assert body["company_match"]["confidence"] == "low"
    assert "website domain" in body["company_match"]["note"].lower()
    assert connector.last_query is not None
    assert connector.last_query.organisation_legal_name == "Acme PDL"
    assert connector.last_query.organisation_domain is None
    assert body["results"][0]["company_match_confidence"] == "medium"
    assert body["results"][0]["company_match_category"] == "strong_name"


def test_people_discovery_company_match_unavailable(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    class JobTitleOnlyConnector(FakePDLConnector):
        supported_filters = frozenset({"job_title"})

    workspace, _, owner = make_workspace(
        name="People Company Match", slug="people-company-match"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(JobTitleOnlyConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website=None
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 422
    assert "company" in response.json()["error"]["message"].lower()


def _count(db, model) -> int:
    return db.scalar(select(func.count()).select_from(model))


def test_people_save_creates_workspace_contact_and_provenance(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save", slug="people-save"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    source = _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    response = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 1
    assert body["duplicate_count"] == 0
    assert body["results"][0]["outcome"] == "saved"
    assert body["results"][0]["lead"]["status"] == "not_requested"

    contact = db.scalar(select(Contact))
    assert contact is not None
    assert contact.owner_workspace_id == workspace.id
    assert contact.full_name == "Jane Doe"
    assert contact.email == "jane@acme-pdl.example"
    assert contact.job_title == "VP Sales"
    assert contact.email_verification_status == EmailVerificationStatus.UNKNOWN
    assert str(contact.id) == body["results"][0]["contact_id"]

    employment = db.scalar(select(ContactOrganisation))
    assert employment is not None
    assert employment.contact_id == contact.id
    assert employment.organisation_id == UUID(organisation["id"])
    assert employment.employment_status == EmploymentStatus.CURRENT
    assert employment.owner_workspace_id == workspace.id

    observations = list(
        db.scalars(
            select(SourceObservation).where(
                SourceObservation.contact_id == contact.id
            )
        ).all()
    )
    fields = {observation.field_name for observation in observations}
    assert {"full_name", "email", "job_title", "provider_email_quality"} <= fields
    assert all(
        observation.source_record_id == "pdl-person-1"
        for observation in observations
    )
    assert all(
        observation.data_source_id == source.id for observation in observations
    )
    assert all(
        observation.attribution == "People Data Labs"
        for observation in observations
    )
    assert _count(db, WorkspaceLead) == 0

    events = set(
        db.scalars(
            select(AuditEvent.event_type).where(
                AuditEvent.workspace_id == workspace.id
            )
        ).all()
    )
    assert AuditEventType.CONTACT_CREATED.value in events
    assert AuditEventType.EMPLOYMENT_CREATED.value in events
    assert AuditEventType.DISCOVERY_RESULT_CONVERTED.value in events
    assert AuditEventType.PEOPLE_DISCOVERY_SAVE_ATTEMPTED.value in events


def test_people_save_blocks_unapproved_or_disabled_source(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Governance", slug="people-save-governance"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    source = _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    source.licence_status = SourceLicenceStatus.PENDING_REVIEW
    db.commit()
    pending = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert pending.status_code == 200
    assert pending.json()["blocked_count"] == 1
    assert pending.json()["results"][0]["outcome"] == "blocked"
    reviewed = _review(client, workspace.id, organisation["id"], search_token, [token])
    assert reviewed.status_code == 200
    assert reviewed.json()["results"][0]["outcome"] == "blocked"
    assert _count(db, Contact) == 0

    source.licence_status = SourceLicenceStatus.RESTRICTED
    db.commit()
    restricted = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert restricted.json()["blocked_count"] == 1

    source.licence_status = SourceLicenceStatus.APPROVED
    source.status = SourceStatus.DISABLED
    db.commit()
    disabled = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert disabled.json()["blocked_count"] == 1

    source.status = SourceStatus.ACTIVE
    source.commercial_use_allowed = False
    db.commit()
    uncommercial = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert uncommercial.json()["blocked_count"] == 1
    assert "commercial" in uncommercial.json()["results"][0]["message"].lower()

    source.commercial_use_allowed = True
    db.delete(source)
    db.commit()
    missing = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert missing.json()["blocked_count"] == 1

    assert _count(db, Contact) == 0
    assert _count(db, ContactOrganisation) == 0


def test_people_save_enforces_field_level_permissions_at_save_time(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Fields", slug="people-save-fields"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    source = _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    source.permitted_fields = ["source_record_id", "full_name"]
    db.commit()

    response = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert response.status_code == 200, response.text
    assert response.json()["saved_count"] == 1

    contact = db.scalar(select(Contact))
    assert contact is not None
    assert contact.full_name == "Jane Doe"
    assert contact.email is None
    assert contact.job_title is None
    assert contact.profile_url is None
    fields = set(
        db.scalars(
            select(SourceObservation.field_name).where(
                SourceObservation.contact_id == contact.id
            )
        ).all()
    )
    assert fields == {"full_name"}


def test_people_save_does_not_promote_provider_email_quality(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Verification", slug="people-save-verification"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    assert _save(client, workspace.id, organisation["id"], search_token, [token]).status_code == 200

    contact = db.scalar(select(Contact))
    assert contact is not None
    assert contact.email == "jane@acme-pdl.example"
    assert contact.email_verification_status == EmailVerificationStatus.UNKNOWN
    fields = set(
        db.scalars(
            select(SourceObservation.field_name).where(
                SourceObservation.contact_id == contact.id
            )
        ).all()
    )
    assert "provider_email_quality" in fields
    assert "email_verification_status" not in fields


def test_people_save_duplicate_preserves_manual_contact(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Duplicate", slug="people-save-duplicate"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    existing = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json={
            "full_name": "Jane Doe",
            "email": "jane@acme-pdl.example",
            "phone": "manual-phone",
            "job_title": "Manual Title",
        },
    )
    assert existing.status_code == 201, existing.text
    existing_id = existing.json()["id"]

    response = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 0
    assert body["duplicate_count"] == 1
    result = body["results"][0]
    assert result["outcome"] == "duplicate"
    assert result["contact_id"] == existing_id
    assert result["duplicate_candidates"][0]["id"] == existing_id
    assert _count(db, Contact) == 1
    assert _count(db, ContactOrganisation) == 0

    stored = db.scalar(select(Contact).where(Contact.id == UUID(existing_id)))
    assert stored is not None
    assert stored.phone == "manual-phone"
    assert stored.job_title == "Manual Title"
    assert stored.email == "jane@acme-pdl.example"


def test_people_save_repeated_request_is_idempotent(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Repeat", slug="people-save-repeat"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    first = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert first.status_code == 200
    contact_id = first.json()["results"][0]["contact_id"]
    contact_count = _count(db, Contact)
    employment_count = _count(db, ContactOrganisation)
    observation_count = _count(db, SourceObservation)

    second = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert second.status_code == 200, second.text
    assert second.json()["already_exists_count"] == 1
    assert second.json()["results"][0]["outcome"] == "already_exists"
    assert second.json()["results"][0]["contact_id"] == contact_id
    assert _count(db, Contact) == contact_count
    assert _count(db, ContactOrganisation) == employment_count
    assert _count(db, SourceObservation) == observation_count

    attempts = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.workspace_id == workspace.id,
            AuditEvent.event_type
            == AuditEventType.PEOPLE_DISCOVERY_SAVE_ATTEMPTED.value,
        )
    )
    assert attempts == 2


def test_people_save_supports_partial_success(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Partial", slug="people-save-partial"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    duplicate_token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )
    new_token = _variant_token(
        duplicate_token,
        source_record_id="pdl-person-2",
        full_name="John Smith",
        email="john@acme-pdl.example",
    )

    existing = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json={
            "full_name": "Jane Existing",
            "email": "jane@acme-pdl.example",
        },
    )
    assert existing.status_code == 201

    response = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [duplicate_token, new_token],
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["saved_count"] == 1
    assert body["duplicate_count"] == 1
    outcomes = [result["outcome"] for result in body["results"]]
    assert outcomes == ["duplicate", "saved"]

    stored = db.scalar(select(Contact).where(Contact.full_name == "John Smith"))
    assert stored is not None
    assert stored.owner_workspace_id == workspace.id
    assert _count(db, Contact) == 2
    assert _count(db, ContactOrganisation) == 1


def test_people_save_does_not_create_lead_unless_requested(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save No Lead", slug="people-save-no-lead"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    response = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert response.status_code == 200
    assert response.json()["saved_count"] == 1
    assert _count(db, WorkspaceLead) == 0


def test_people_save_creates_explicit_unqualified_lead(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Lead", slug="people-save-lead"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    response = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [token],
        create_lead=True,
    )
    assert response.status_code == 200, response.text
    result = response.json()["results"][0]
    assert result["outcome"] == "saved"
    assert result["lead"]["status"] == "created"

    lead = db.scalar(select(WorkspaceLead))
    assert lead is not None
    assert lead.contact_id is not None
    assert lead.organisation_id == UUID(organisation["id"])
    assert lead.status == LeadStatus.NEW
    assert lead.qualification_status == QualificationStatus.UNREVIEWED
    assert lead.assigned_member_id is None
    assert lead.qualified_at is None
    assert lead.source == "people_discovery"
    assert result["lead"]["lead_id"] == str(lead.id)


def test_people_save_reports_lead_duplicate_without_losing_contact(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Lead Duplicate", slug="people-save-lead-duplicate"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    first_token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )
    second_token = _variant_token(
        first_token,
        source_record_id="pdl-person-3",
        full_name="Alex Second",
        email="alex@acme-pdl.example",
    )

    first = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [first_token],
        create_lead=True,
    )
    assert first.status_code == 200
    first_lead_id = first.json()["results"][0]["lead"]["lead_id"]

    second = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [second_token],
        create_lead=True,
    )
    assert second.status_code == 200, second.text
    result = second.json()["results"][0]
    assert result["outcome"] == "saved"
    assert result["lead"]["status"] == "duplicate"
    assert result["lead"]["lead_id"] == first_lead_id
    assert _count(db, WorkspaceLead) == 1
    assert _count(db, Contact) == 2


def test_people_save_workspace_organisation_and_permission_isolation(
    client, db, monkeypatch, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="People Save Isolation A", slug="people-save-isolation-a"
    )
    other_workspace, _, other_owner = make_workspace(
        name="People Save Isolation B",
        slug="people-save-isolation-b",
        user=make_user(email="people-save-isolation-b@example.com"),
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    viewer = make_user(email="people-save-viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
    )
    authenticate_as(viewer)
    forbidden = _save(client, workspace.id, organisation["id"], search_token, [token])
    assert forbidden.status_code == 403

    authenticate_as(other_owner)
    hidden = _save(
        client,
        other_workspace.id,
        organisation["id"],
        search_token,
        [token],
    )
    assert hidden.status_code == 404

    other_organisation = _create_organisation(
        client, other_workspace.id, website="other-pdl.example"
    )
    cross_workspace = _save(
        client,
        other_workspace.id,
        other_organisation["id"],
        search_token,
        [token],
    )
    assert cross_workspace.status_code == 422
    assert cross_workspace.json()["error"]["code"] == "stale_search"
    assert _count(db, Contact) == 0


def test_people_save_rejects_tampered_and_expired_tokens(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Save Tokens", slug="people-save-tokens"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    tampered = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [token[:-2] + "xx"],
    )
    assert tampered.status_code == 200
    assert tampered.json()["failed_count"] == 1

    decoded = decode_people_selection(secret="test-cursor-secret", token=token)
    expired_token = encode_people_selection(
        secret="test-cursor-secret",
        context=decoded.context,
        person=decoded.person,
        ttl_seconds=60,
        now=time.time() - 10_000,
    )
    expired = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [expired_token],
    )
    assert expired.status_code == 200
    assert expired.json()["failed_count"] == 1
    assert _count(db, Contact) == 0


def test_people_review_reports_duplicate_without_writing(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Review Duplicate", slug="people-review-duplicate"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )

    existing = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json={
            "full_name": "Jane Existing",
            "email": "jane@acme-pdl.example",
        },
    )
    assert existing.status_code == 201
    existing_id = existing.json()["id"]

    response = _review(client, workspace.id, organisation["id"], search_token, [token])
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["duplicate_count"] == 1
    result = body["results"][0]
    assert result["outcome"] == "duplicate"
    assert result["duplicate_candidates"][0]["id"] == existing_id
    assert _count(db, Contact) == 1
    assert _count(db, ContactOrganisation) == 0
    assert _count(db, WorkspaceLead) == 0
    save_attempts = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.event_type
            == AuditEventType.PEOPLE_DISCOVERY_SAVE_ATTEMPTED.value
        )
    )
    assert save_attempts == 0
    reviews = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.event_type
            == AuditEventType.PEOPLE_DISCOVERY_REVIEWED.value
        )
    )
    assert reviews == 1


def test_company_name_partial_match_is_possible(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Partial Match", slug="people-partial-match"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client,
        workspace.id,
        website=None,
        name="Acme PDL Group",
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["company_match"]["category"] == "possible_name"
    assert body["results"][0]["company_match_category"] == "possible_name"
    assert body["results"][0]["company_match_confidence"] == "low"


def test_company_name_mismatch_is_uncertain_and_save_is_blocked(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Uncertain Match", slug="people-uncertain-match"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client,
        workspace.id,
        website=None,
        name="Globex Corporation",
    )

    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )
    search = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert search.status_code == 200, search.text
    assert search.json()["results"][0]["company_match_category"] == "uncertain"

    saved = _save(
        client,
        workspace.id,
        organisation["id"],
        search_token,
        [token],
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["blocked_count"] == 1
    assert "not confidently linked" in (
        saved.json()["results"][0]["message"].lower()
    )
    assert _count(db, Contact) == 0


def test_ambiguous_company_name_requires_refinement(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Ambiguous Match", slug="people-ambiguous-match"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    connector = FakePDLConnector()
    register_people_connector(connector)
    _add_source(db, workspace.id)
    first = _create_organisation(
        client,
        workspace.id,
        website=None,
        name="Acme PDL",
    )
    _create_organisation(
        client,
        workspace.id,
        website=None,
        name="Acme PDL Ltd",
        allow_duplicate=True,
    )

    capability = client.get(_capabilities_path(workspace.id, first["id"]))
    assert capability.status_code == 200, capability.text
    match = capability.json()["company_match"]
    assert match["ambiguous"] is True
    assert match["requires_refinement"] is True
    assert match["category"] == "uncertain"

    response = client.post(
        _capabilities_path(workspace.id, first["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "ambiguous_company_match"
    assert connector.last_query is None


def test_selection_from_previous_search_is_rejected(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Stale Selection", slug="people-stale-selection"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    old_token, _ = _search_token(
        client,
        workspace.id,
        organisation["id"],
        job_title="VP Sales",
    )
    _, current_search_token = _search_token(
        client,
        workspace.id,
        organisation["id"],
        job_title="Director",
    )

    response = _save(
        client,
        workspace.id,
        organisation["id"],
        current_search_token,
        [old_token],
    )
    assert response.status_code == 200, response.text
    assert response.json()["failed_count"] == 1
    assert "earlier search" in response.json()["results"][0]["message"].lower()
    assert _count(db, Contact) == 0


def test_expired_search_token_is_rejected(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Expired Search", slug="people-expired-search"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    token, search_token = _search_token(
        client, workspace.id, organisation["id"]
    )
    context = decode_people_search_token(
        secret="test-cursor-secret",
        token=search_token,
    )
    expired_search_token = encode_people_search_token(
        secret="test-cursor-secret",
        context=context,
        ttl_seconds=60,
        now=time.time() - 10_000,
    )

    response = _save(
        client,
        workspace.id,
        organisation["id"],
        expired_search_token,
        [token],
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "search_expired"
    assert _count(db, Contact) == 0


def test_expired_pagination_cursor_is_rejected(
    client, db, monkeypatch, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="People Expired Cursor", slug="people-expired-cursor"
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FakePDLConnector(next_cursor="provider-next"))
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )
    first = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales", "page_size": 20},
    )
    assert first.status_code == 200, first.text
    cursor = first.json()["next_cursor"]
    context, provider_cursor = decode_people_cursor(
        secret="test-cursor-secret",
        token=cursor,
    )
    expired_cursor = encode_people_cursor(
        secret="test-cursor-secret",
        context=context,
        provider_cursor=provider_cursor,
        ttl_seconds=60,
        now=time.time() - 10_000,
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={
            "job_title": "VP Sales",
            "cursor": expired_cursor,
            "page": 2,
            "page_size": 20,
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_cursor"


@pytest.mark.parametrize(
    ("error_code", "expected_status"),
    [
        ("provider_authentication_error", 503),
        ("provider_permission_error", 502),
        ("rate_limited", 429),
        ("timeout", 504),
        ("provider_unavailable", 502),
        ("invalid_response", 502),
    ],
)
def test_provider_errors_return_stable_codes_and_are_audited(
    client,
    db,
    monkeypatch,
    make_workspace,
    authenticate_as,
    error_code,
    expected_status,
):
    class FailingConnector(FakePDLConnector):
        def search(self, query):
            raise ConnectorError(error_code, "Safe provider error.")

    workspace, _, owner = make_workspace(
        name=f"People Error {error_code}",
        slug=f"people-error-{error_code}".replace("_", "-"),
    )
    authenticate_as(owner)
    _install_settings(monkeypatch)
    register_people_connector(FailingConnector())
    _add_source(db, workspace.id)
    organisation = _create_organisation(
        client, workspace.id, website="acme-pdl.example"
    )

    response = client.post(
        _capabilities_path(workspace.id, organisation["id"]) + "/search",
        json={"job_title": "VP Sales"},
    )
    assert response.status_code == expected_status, response.text
    assert response.json()["error"]["code"] == error_code

    failures = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.workspace_id == workspace.id,
            AuditEvent.event_type
            == AuditEventType.PEOPLE_DISCOVERY_SEARCH_FAILED.value,
        )
    )
    assert failures == 1
