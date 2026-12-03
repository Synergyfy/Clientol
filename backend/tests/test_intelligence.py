from sqlalchemy import func, select

from app.core.normalisation import normalize_organisation_name, normalize_person_name
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    MembershipStatus,
    SourceStatus,
    WorkspaceRole,
)
from app.models.intelligence import (
    Contact,
    DataSource,
    Organisation,
)
from app.models.lead import WorkspaceLead
from app.services.workspace import add_membership


def organisation_payload(**overrides):
    payload = {
        "name": "Northstar Advisory Ltd",
        "trading_name": "Northstar",
        "website_url": "https://www.Northstar.example.com/about/",
        "description": "B2B revenue operations advisory.",
        "industry": "Professional Services",
        "organisation_type": "sme",
        "country": "gb",
        "region": "England",
        "city": "London",
        "company_size_range": "11-50",
        "employee_count": 24,
        "phone": "+44 20 0000 0000",
        "email": "Hello@Northstar.Example.com",
        "linkedin_url": "https://www.linkedin.com/company/northstar",
    }
    payload.update(overrides)
    return payload


def contact_payload(**overrides):
    payload = {
        "first_name": "Jane",
        "last_name": "Doe",
        "title": "VP Sales",
        "job_title": "VP Sales",
        "department": "Sales",
        "seniority": "vp",
        "email": "Jane.Doe@Example.com",
        "email_verification_status": "unverified",
        "profile_url": "https://www.linkedin.com/in/jane-doe",
        "country": "gb",
        "city": "London",
        "professional_status": "active",
    }
    payload.update(overrides)
    return payload


def source_payload(**overrides):
    payload = {
        "name": "Manual research",
        "source_type": "manual",
        "status": "active",
        "description": "Information entered by the sales team.",
        "licence_reference": "internal",
        "attribution_requirements": "No external attribution required.",
    }
    payload.update(overrides)
    return payload


def lead_payload(**overrides):
    payload = {
        "source": "manual",
        "priority": "high",
        "notes": "Warm introduction available.",
    }
    payload.update(overrides)
    return payload


def create_org(client, workspace_id, **overrides):
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/organisations",
        json=organisation_payload(**overrides),
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_contact(client, workspace_id, **overrides):
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/contacts",
        json=contact_payload(**overrides),
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_organisation_create_get_update_and_normalise(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Org Test", slug="org-test")
    authenticate_as(owner)

    created = create_org(client, workspace.id)
    assert created["name"] == "Northstar Advisory Ltd"
    assert created["website_url"] == "https://www.northstar.example.com/about"
    assert created["normalized_domain"] == "northstar.example.com"
    assert created["country"] == "GB"
    assert created["email"] == "hello@northstar.example.com"
    assert created["linkedin_url"] == "https://www.linkedin.com/company/northstar"

    db.expire_all()
    stored = db.get(Organisation, created["id"])
    assert stored is not None
    assert stored.normalized_name == "northstar advisory"
    assert stored.first_observed_at is not None

    fetched = client.get(
        f"/api/v1/workspaces/{workspace.id}/organisations/{created['id']}"
    )
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "Northstar Advisory Ltd"

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/organisations/{created['id']}",
        json={"name": "Northstar Advisory Group", "city": None, "employee_count": 40},
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["name"] == "Northstar Advisory Group"
    assert body["city"] is None
    assert body["employee_count"] == 40

    archived = client.patch(
        f"/api/v1/workspaces/{workspace.id}/organisations/{created['id']}",
        json={"archived": True},
    )
    assert archived.status_code == 200
    assert archived.json()["archived_at"] is not None

    listed = client.get(f"/api/v1/workspaces/{workspace.id}/organisations")
    assert listed.status_code == 200
    assert listed.json() == []

    listed_archived = client.get(
        f"/api/v1/workspaces/{workspace.id}/organisations?include_archived=true"
    )
    assert listed_archived.status_code == 200
    assert len(listed_archived.json()) == 1


def test_invalid_organisation_input_is_rejected(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Invalid Org", slug="invalid-org")
    authenticate_as(owner)

    base = f"/api/v1/workspaces/{workspace.id}/organisations"
    for payload in (
        organisation_payload(website_url="ftp://example.com"),
        organisation_payload(country="GBR"),
        organisation_payload(employee_count=-1),
        organisation_payload(company_size_range="10000+"),
        organisation_payload(email="not-an-email"),
    ):
        response = client.post(base, json=payload)
        assert response.status_code == 422, response.text


def test_organisation_duplicate_detection_and_override(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Dupe Org", slug="dupe-org")
    authenticate_as(owner)
    first = create_org(client, workspace.id)

    duplicate = client.post(
        f"/api/v1/workspaces/{workspace.id}/organisations",
        json=organisation_payload(name="Different Name", website_url="northstar.example.com"),
    )
    assert duplicate.status_code == 409
    assert first["id"] in duplicate.json()["error"]["message"]

    allowed = client.post(
        f"/api/v1/workspaces/{workspace.id}/organisations",
        json=organisation_payload(
            name="Different Name",
            website_url="northstar.example.com",
            allow_duplicate=True,
        ),
    )
    assert allowed.status_code == 201, allowed.text


def test_contact_create_update_and_duplicate_detection(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Contact Test", slug="contact-test")
    authenticate_as(owner)

    created = create_contact(client, workspace.id)
    assert created["full_name"] == "Jane Doe"
    assert created["email"] == "jane.doe@example.com"
    assert created["email_verification_status"] == "unverified"

    db.expire_all()
    stored = db.get(Contact, created["id"])
    assert stored is not None
    assert stored.normalized_name == "jane doe"
    assert stored.normalized_profile_url == "https://www.linkedin.com/in/jane-doe"

    duplicate = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json=contact_payload(
            first_name="Janet",
            last_name="Smith",
            profile_url=None,
        ),
    )
    assert duplicate.status_code == 409
    assert created["id"] in duplicate.json()["error"]["message"]

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{created['id']}",
        json={"last_name": "Doe-Smith", "email_verification_status": "verified"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["full_name"] == "Jane Doe-Smith"
    assert updated.json()["email_verification_status"] == "verified"


def test_employment_relationships_and_current_conflict(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Employment", slug="employment")
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)
    first_org = create_org(client, workspace.id)
    second_org = create_org(
        client,
        workspace.id,
        name="Second Company",
        website_url="second.example.com",
        email="hello@second.example.com",
    )

    created = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments",
        json={
            "organisation_id": first_org["id"],
            "job_title": "VP Sales",
            "employment_status": "current",
            "start_date": "2023-01-01",
        },
    )
    assert created.status_code == 201, created.text

    conflicting = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments",
        json={
            "organisation_id": second_org["id"],
            "employment_status": "current",
        },
    )
    assert conflicting.status_code == 409

    former = client.patch(
        f"/api/v1/workspaces/{workspace.id}/employments/{created.json()['id']}",
        json={"employment_status": "former", "end_date": "2024-12-31"},
    )
    assert former.status_code == 200, former.text

    new_current = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments",
        json={
            "organisation_id": second_org["id"],
            "employment_status": "current",
            "start_date": "2025-01-01",
        },
    )
    assert new_current.status_code == 201, new_current.text

    history = client.get(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments"
    )
    assert history.status_code == 200
    assert len(history.json()) == 2


def test_employment_invalid_dates_and_cross_workspace_org_rejected(
    client, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(name="Employment Invalid", slug="employment-invalid")
    other_workspace, _, other_owner = make_workspace(
        name="Other",
        slug="other-org",
        user=make_user(email="otherorg@example.com"),
    )
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)

    invalid_dates = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments",
        json={
            "organisation_id": create_org(client, workspace.id)["id"],
            "employment_status": "former",
            "start_date": "2025-01-01",
            "end_date": "2024-01-01",
        },
    )
    assert invalid_dates.status_code == 422

    authenticate_as(other_owner)
    other_org = create_org(
        client,
        other_workspace.id,
        name="Other Company",
        website_url="other.example.com",
        email="hello@other.example.com",
    )
    authenticate_as(owner)
    missing = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}/employments",
        json={"organisation_id": other_org["id"]},
    )
    assert missing.status_code == 422


def test_source_provenance_observations_and_disable(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Provenance", slug="provenance")
    authenticate_as(owner)
    organisation = create_org(client, workspace.id)
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(),
    )
    assert source.status_code == 201, source.text
    source_id = source.json()["id"]

    first = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            "data_source_id": source_id,
            "entity_type": "organisation",
            "organisation_id": organisation["id"],
            "source_record_id": "manual-1",
            "record_url": "https://example.com/source/1",
            "access_method": "manual",
            "retrieved_at": "2026-01-01T10:00:00Z",
            "confidence": "medium",
            "field_name": "employee_count",
            "field_value": "24",
            "attribution": "Manual research",
        },
    )
    assert first.status_code == 201, first.text
    assert first.json()["field_value"] == "24"

    second = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            "data_source_id": source_id,
            "entity_type": "organisation",
            "organisation_id": organisation["id"],
            "retrieved_at": "2026-02-01T10:00:00Z",
            "confidence": "high",
            "field_name": "employee_count",
            "field_value": "40",
        },
    )
    assert second.status_code == 201, second.text

    observations = client.get(
        f"/api/v1/workspaces/{workspace.id}/source-observations"
        f"?organisation_id={organisation['id']}"
    )
    assert observations.status_code == 200
    values = {item["field_value"] for item in observations.json()}
    assert values == {"24", "40"}

    verified = client.patch(
        f"/api/v1/workspaces/{workspace.id}/source-observations/{first.json()['id']}",
        json={"last_verified_at": "2026-03-01T10:00:00Z", "confidence": "high"},
    )
    assert verified.status_code == 200, verified.text
    assert verified.json()["confidence"] == "high"

    disabled = client.patch(
        f"/api/v1/workspaces/{workspace.id}/data-sources/{source_id}",
        json={"status": "disabled"},
    )
    assert disabled.status_code == 200
    assert disabled.json()["status"] == "disabled"

    rejected = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            "data_source_id": source_id,
            "entity_type": "organisation",
            "organisation_id": organisation["id"],
        },
    )
    assert rejected.status_code == 422
    assert "disabled" in rejected.json()["error"]["message"].lower()


def test_observation_requires_matching_entity_reference(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Observation Validation", slug="obs-validation")
    authenticate_as(owner)
    organisation = create_org(client, workspace.id)
    contact = create_contact(client, workspace.id)
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(),
    ).json()

    mismatched = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            "data_source_id": source["id"],
            "entity_type": "organisation",
            "organisation_id": organisation["id"],
            "contact_id": contact["id"],
        },
    )
    assert mismatched.status_code == 422

    wrong_type = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            "data_source_id": source["id"],
            "entity_type": "organisation",
            "contact_id": contact["id"],
        },
    )
    assert wrong_type.status_code == 422


def test_lead_lifecycle_and_qualification(
    client, db, make_workspace, authenticate_as
):
    workspace, membership, owner = make_workspace(name="Leads", slug="leads")
    authenticate_as(owner)
    organisation = create_org(client, workspace.id)
    contact = create_contact(client, workspace.id)

    response = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json=lead_payload(
            organisation_id=organisation["id"],
            contact_id=contact["id"],
            assigned_member_id=str(membership.id),
        ),
    )
    assert response.status_code == 201, response.text
    lead = response.json()
    assert lead["display_name"] == "Jane Doe"
    assert lead["status"] == "new"
    assert lead["priority"] == "high"

    duplicate = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json=lead_payload(organisation_id=organisation["id"]),
    )
    assert duplicate.status_code == 409

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead['id']}",
        json={"status": "researching", "notes": "Found a buying signal."},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["status"] == "researching"
    assert updated.json()["notes"] == "Found a buying signal."
    assert updated.json()["last_activity_at"] is not None

    qualified = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead['id']}/qualify",
        json={
            "qualification_status": "qualified",
            "qualification_method": "manual",
            "qualification_reason": "Matches target industry and size.",
            "qualification_notes": "Manual review completed.",
            "matched_criteria": ["Industry: B2B SaaS", "Company size: 51-100"],
            "unknown_criteria": ["Current revenue"],
            "mismatched_criteria": [],
        },
    )
    assert qualified.status_code == 200, qualified.text
    body = qualified.json()
    assert body["qualification_status"] == "qualified"
    assert body["qualification_method"] == "manual"
    assert body["qualified_at"] is not None
    assert body["matched_criteria"] == [
        "Industry: B2B SaaS",
        "Company size: 51-100",
    ]
    # Qualification is deliberately separate from outreach/status.
    assert body["status"] == "researching"

    listed = client.get(f"/api/v1/workspaces/{workspace.id}/leads")
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    archived = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead['id']}",
        json={"archived": True},
    )
    assert archived.status_code == 200
    assert archived.json()["archived_at"] is not None
    assert client.get(f"/api/v1/workspaces/{workspace.id}/leads").json() == []

    db.expire_all()
    assert db.scalar(select(func.count()).select_from(WorkspaceLead)) == 1
    assert db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(AuditEvent.event_type == AuditEventType.LEAD_QUALIFIED.value)
    ) == 1


def test_lead_validation_and_icp_scope(
    client, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(name="Lead Validation", slug="lead-validation")
    other_workspace, _, other_owner = make_workspace(
        name="Other Leads",
        slug="other-leads",
        user=make_user(email="otherleads@example.com"),
    )
    authenticate_as(other_owner)
    other_org = create_org(
        client,
        other_workspace.id,
        name="Other Co",
        website_url="otherco.example.com",
        email="hello@otherco.example.com",
    )
    authenticate_as(owner)

    no_name = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json={"source": "manual"},
    )
    assert no_name.status_code == 422

    bad_org = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json={"display_name": "Bad lead", "organisation_id": other_org["id"]},
    )
    assert bad_org.status_code == 422

    lead = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json={"display_name": "Standalone lead"},
    )
    assert lead.status_code == 201

    bad_icp = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.json()['id']}/qualify",
        json={
            "qualification_status": "qualified",
            "icp_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert bad_icp.status_code == 422

    ai = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead.json()['id']}/qualify",
        json={
            "qualification_status": "needs_review",
            "qualification_method": "ai_assisted",
        },
    )
    assert ai.status_code == 422


def test_cross_workspace_isolation(
    client, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(name="Workspace A", slug="workspace-a")
    workspace_b, _, owner_b = make_workspace(
        name="Workspace B", slug="workspace-b", user=make_user(email="b@example.com")
    )
    authenticate_as(owner_a)
    org = create_org(client, workspace_a.id)
    contact = create_contact(client, workspace_a.id)
    lead = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/leads",
        json=lead_payload(
            organisation_id=org["id"],
            contact_id=contact["id"],
        ),
    ).json()
    source = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/data-sources",
        json=source_payload(),
    ).json()

    authenticate_as(owner_b)
    # Paths for workspace A fail membership resolution entirely.
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_a.id}/organisations/{org['id']}"
        ).status_code
        == 404
    )
    # Workspace B's own paths cannot see A's records by guessing IDs.
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_b.id}/organisations/{org['id']}"
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_b.id}/contacts/{contact['id']}",
            json={"city": "Berlin"},
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_b.id}/leads/{lead['id']}"
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_b.id}/leads/{lead['id']}",
            json={"notes": "leaked"},
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_b.id}/source-observations?data_source_id={source['id']}"
        ).status_code
        == 200
    )
    assert client.get(f"/api/v1/workspaces/{workspace_b.id}/organisations").json() == []
    assert client.get(f"/api/v1/workspaces/{workspace_b.id}/contacts").json() == []
    assert client.get(f"/api/v1/workspaces/{workspace_b.id}/leads").json() == []


def test_global_records_are_shared_read_only_and_observations_stay_private(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(name="Global A", slug="global-a")
    workspace_b, _, owner_b = make_workspace(
        name="Global B", slug="global-b", user=make_user(email="globalb@example.com")
    )
    global_org = Organisation(
        owner_workspace_id=None,
        name="Shared Company",
        normalized_name=normalize_organisation_name("Shared Company"),
        website_url="https://shared.example.com",
        normalized_domain="shared.example.com",
    )
    global_contact = Contact(
        owner_workspace_id=None,
        full_name="Shared Person",
        normalized_name=normalize_person_name("Shared Person"),
        email="shared@example.com",
        normalized_email="shared@example.com",
    )
    global_source = DataSource(
        owner_workspace_id=None,
        name="Global manual source",
        source_type="manual",
        status=SourceStatus.ACTIVE,
    )
    db.add_all([global_org, global_contact, global_source])
    db.commit()
    db.refresh(global_org)
    db.refresh(global_contact)
    db.refresh(global_source)

    authenticate_as(owner_a)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_a.id}/organisations/{global_org.id}"
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_a.id}/contacts/{global_contact.id}"
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_a.id}/organisations/{global_org.id}",
            json={"city": "Paris"},
        ).status_code
        == 403
    )

    observation = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/source-observations",
        json={
            "data_source_id": str(global_source.id),
            "entity_type": "organisation",
            "organisation_id": str(global_org.id),
            "field_name": "phone",
            "field_value": "private-a-value",
        },
    )
    assert observation.status_code == 201, observation.text

    authenticate_as(owner_b)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_b.id}/organisations/{global_org.id}"
        ).status_code
        == 200
    )
    b_observations = client.get(
        f"/api/v1/workspaces/{workspace_b.id}/source-observations"
        f"?organisation_id={global_org.id}"
    )
    assert b_observations.status_code == 200
    assert b_observations.json() == []


def test_permissions_viewer_analyst_and_sales(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(name="Permissions", slug="permissions")

    analyst = make_user(email="analyst@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=analyst,
        role=WorkspaceRole.ANALYST,
    )
    viewer = make_user(email="viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
    )
    sales = make_user(email="sales@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
    )

    authenticate_as(owner)
    create_org(client, workspace.id)

    authenticate_as(analyst)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/organisations").status_code == 200
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/organisations",
            json=organisation_payload(
                name="Analyst Org",
                website_url="analyst.example.com",
                email="analyst@analyst.example.com",
            ),
        ).status_code
        == 403
    )

    authenticate_as(viewer)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/organisations").status_code == 403
    assert client.get(f"/api/v1/workspaces/{workspace.id}/leads").status_code == 403

    authenticate_as(sales)
    sales_org = create_org(
        client,
        workspace.id,
        name="Sales Org",
        website_url="sales.example.com",
        email="hello@sales.example.com",
    )
    assert client.get(f"/api/v1/workspaces/{workspace.id}/leads").status_code == 200
    sales_lead = client.post(
        f"/api/v1/workspaces/{workspace.id}/leads",
        json={"display_name": "Sales lead", "organisation_id": sales_org["id"]},
    )
    assert sales_lead.status_code == 201


def test_suspended_membership_is_rejected(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, _ = make_workspace(name="Suspended", slug="suspended")
    suspended = make_user(email="suspended@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=suspended,
        role=WorkspaceRole.ADMIN,
        status=MembershipStatus.SUSPENDED,
    )
    authenticate_as(suspended)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/leads").status_code == 404
    assert (
        client.get(f"/api/v1/workspaces/{workspace.id}/organisations").status_code
        == 404
    )


def test_unauthenticated_access_is_rejected(client, make_workspace):
    workspace, _, _ = make_workspace(name="Unauth", slug="unauth")
    assert client.get(f"/api/v1/workspaces/{workspace.id}/leads").status_code == 401
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/organisations",
            json=organisation_payload(),
        ).status_code
        == 401
    )
