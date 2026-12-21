from sqlalchemy import func, select

from app.core.normalisation import normalize_organisation_name, normalize_person_name
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    EmploymentStatus,
    MembershipStatus,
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


def create_employment(client, workspace_id, contact_id, organisation_id, **overrides):
    payload = {
        "organisation_id": organisation_id,
        "job_title": "VP Sales",
        "department": "Sales",
        "seniority": "vp",
        "employment_status": "current",
    }
    payload.update(overrides)
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/contacts/{contact_id}/employments",
        json=payload,
    )
    assert response.status_code == 201, response.text
    return response.json()


def contact_query(client, workspace_id, **params):
    filtered = {key: value for key, value in params.items() if value is not None}
    return client.get(
        f"/api/v1/workspaces/{workspace_id}/contacts",
        params=filtered,
    )


def observation_query(client, workspace_id, **params):
    filtered = {key: value for key, value in params.items() if value is not None}
    return client.get(
        f"/api/v1/workspaces/{workspace_id}/source-observations",
        params=filtered,
    )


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
    assert created["current_employment"] is None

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
    assert updated.json()["current_employment"] is None


def test_email_change_resets_verification_status(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Email Reset", slug="email-reset"
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="old@example.com",
        email_verification_status="verified",
    )

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"email": "new@example.com"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["email"] == "new@example.com"
    assert updated.json()["email_verification_status"] == "unverified"

    db.expire_all()
    stored = db.get(Contact, contact["id"])
    assert stored is not None
    assert stored.email_verification_status.value == "unverified"


def test_same_normalized_email_preserves_verification_status(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Email Same", slug="email-same"
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="Jane.Doe@Example.com",
        email_verification_status="verified",
    )
    assert contact["email"] == "jane.doe@example.com"

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"email": "JANE.DOE@EXAMPLE.COM"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["email"] == "jane.doe@example.com"
    assert updated.json()["email_verification_status"] == "verified"


def test_email_null_transitions_reset_verification_safely(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Email Transitions", slug="email-transitions"
    )
    authenticate_as(owner)

    no_email = create_contact(
        client,
        workspace.id,
        first_name="Noel",
        last_name="Noemail",
        email=None,
        profile_url=None,
        email_verification_status="verified",
    )
    added = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{no_email['id']}",
        json={"email": "added@example.com"},
    )
    assert added.status_code == 200, added.text
    assert added.json()["email_verification_status"] == "unverified"

    with_email = create_contact(
        client,
        workspace.id,
        first_name="Evelyn",
        last_name="Email",
        email="remove@example.com",
        profile_url=None,
        email_verification_status="verified",
    )
    removed = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{with_email['id']}",
        json={"email": None},
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["email"] is None
    assert removed.json()["email_verification_status"] == "unknown"


def test_unrelated_contact_update_preserves_verification_status(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Email Unrelated", slug="email-unrelated"
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="stable@example.com",
        email_verification_status="verified",
    )

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"phone": "+44 20 0000 0000", "city": "Paris"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["email_verification_status"] == "verified"


def test_email_change_preserves_provenance_and_audit_history(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Email Provenance", slug="email-provenance"
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="history-old@example.com",
        email_verification_status="verified",
    )

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"email": "history-new@example.com"},
    )
    assert updated.status_code == 200, updated.text

    observations = observation_query(
        client, workspace.id, contact_id=contact["id"]
    ).json()
    email_values = {
        item["field_value"]
        for item in observations
        if item["field_name"] == "email"
    }
    verification_values = {
        item["field_value"]
        for item in observations
        if item["field_name"] == "email_verification_status"
    }
    assert {"history-old@example.com", "history-new@example.com"} <= email_values
    assert {"verified", "unverified"} <= verification_values

    db.expire_all()
    update_events = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.event_type == AuditEventType.CONTACT_UPDATED.value,
            AuditEvent.target_id == contact["id"],
        )
    )
    assert update_events == 1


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

    fetched_contact = client.get(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}"
    )
    assert fetched_contact.status_code == 200
    assert fetched_contact.json()["current_employment"] == {
        "organisation_id": second_org["id"],
        "organisation_name": "Second Company",
        "job_title": None,
        "department": None,
        "seniority": None,
        "employment_status": "current",
        "start_date": "2025-01-01",
    }

    updated_contact = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"professional_status": "active"},
    )
    assert updated_contact.status_code == 200
    assert (
        updated_contact.json()["current_employment"]["organisation_id"]
        == second_org["id"]
    )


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


def test_contact_list_filters_use_current_employment(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Contact Filters", slug="contact-filters"
    )
    authenticate_as(owner)

    alpha = create_org(
        client,
        workspace.id,
        name="Alpha Search Ltd",
        website_url="alpha-search.example.com",
        email="hello@alpha-search.example.com",
    )
    beta = create_org(
        client,
        workspace.id,
        name="Beta Search Ltd",
        website_url="beta-search.example.com",
        email="hello@beta-search.example.com",
    )
    alice = create_contact(
        client,
        workspace.id,
        first_name="Alice",
        last_name="Alpha",
        email="alice@alpha-search.example.com",
        profile_url=None,
        title="Legacy Title",
        job_title="Legacy Title",
    )
    bob = create_contact(
        client,
        workspace.id,
        first_name="Bob",
        last_name="Beta",
        email="bob@beta-search.example.com",
        profile_url=None,
    )
    carol = create_contact(
        client,
        workspace.id,
        first_name="Carol",
        last_name="Gamma",
        email="carol@gamma-search.example.com",
        profile_url=None,
    )
    create_employment(
        client,
        workspace.id,
        alice["id"],
        alpha["id"],
        job_title="VP Sales",
        department="Sales",
        seniority="vp",
        start_date="2023-01-01",
    )
    create_employment(
        client,
        workspace.id,
        bob["id"],
        beta["id"],
        job_title="Head of Engineering",
        department="Engineering",
        seniority="director",
        start_date="2022-01-01",
    )

    by_organisation = contact_query(
        client, workspace.id, organisation_id=alpha["id"]
    )
    assert by_organisation.status_code == 200
    assert [item["id"] for item in by_organisation.json()] == [alice["id"]]
    assert by_organisation.json()[0]["current_employment"] == {
        "organisation_id": alpha["id"],
        "organisation_name": "Alpha Search Ltd",
        "job_title": "VP Sales",
        "department": "Sales",
        "seniority": "vp",
        "employment_status": "current",
        "start_date": "2023-01-01",
    }

    assert [
        item["id"]
        for item in contact_query(client, workspace.id, title="Sales").json()
    ] == [alice["id"]]
    assert contact_query(client, workspace.id, title="Legacy").json() == []
    assert [
        item["id"]
        for item in contact_query(client, workspace.id, department="Engineering").json()
    ] == [bob["id"]]
    assert [
        item["id"]
        for item in contact_query(client, workspace.id, seniority="vp").json()
    ] == [alice["id"]]
    assert [
        item["id"]
        for item in contact_query(client, workspace.id, search="Alice").json()
    ] == [alice["id"]]

    combined = contact_query(
        client,
        workspace.id,
        organisation_id=alpha["id"],
        title="Sales",
        department="Sales",
        seniority="vp",
        has_email=True,
        email_verification_status="unverified",
        employment_status="current",
    )
    assert [item["id"] for item in combined.json()] == [alice["id"]]

    assert (
        contact_query(
            client,
            workspace.id,
            organisation_id=beta["id"],
            department="Sales",
        ).json()
        == []
    )
    assert (
        contact_query(
            client,
            workspace.id,
            organisation_id=alpha["id"],
            employment_status="former",
        ).json()
        == []
    )

    unfiltered = contact_query(client, workspace.id)
    assert [item["id"] for item in unfiltered.json()] == [
        alice["id"],
        bob["id"],
        carol["id"],
    ]
    by_id = {item["id"]: item for item in unfiltered.json()}
    assert by_id[carol["id"]]["current_employment"] is None


def test_contact_list_current_and_former_employment_semantics(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Contact Former", slug="contact-former"
    )
    authenticate_as(owner)

    old_org = create_org(
        client,
        workspace.id,
        name="Old Employer Ltd",
        website_url="old-employer.example.com",
        email="hello@old-employer.example.com",
    )
    new_org = create_org(
        client,
        workspace.id,
        name="New Employer Ltd",
        website_url="new-employer.example.com",
        email="hello@new-employer.example.com",
    )
    dana = create_contact(
        client,
        workspace.id,
        first_name="Dana",
        last_name="Delta",
        email="dana@delta.example.com",
        profile_url=None,
    )
    create_employment(
        client,
        workspace.id,
        dana["id"],
        old_org["id"],
        job_title="Former Sales",
        department="Sales",
        seniority="director",
        employment_status="former",
        start_date="2020-01-01",
        end_date="2024-12-31",
    )
    create_employment(
        client,
        workspace.id,
        dana["id"],
        new_org["id"],
        job_title="Current Engineering",
        department="Engineering",
        seniority="vp",
        employment_status="current",
        start_date="2025-01-01",
    )

    assert (
        contact_query(
            client, workspace.id, organisation_id=old_org["id"]
        ).json()
        == []
    )
    former = contact_query(
        client,
        workspace.id,
        organisation_id=old_org["id"],
        employment_status="former",
    ).json()
    assert [item["id"] for item in former] == [dana["id"]]
    assert former[0]["current_employment"]["organisation_id"] == new_org["id"]

    assert contact_query(client, workspace.id, title="Former").json() == []
    assert [
        item["id"]
        for item in contact_query(client, workspace.id, title="Current").json()
    ] == [dana["id"]]
    assert contact_query(client, workspace.id, department="Sales").json() == []
    assert [
        item["id"]
        for item in contact_query(
            client, workspace.id, department="Engineering"
        ).json()
    ] == [dana["id"]]
    assert [
        item["id"]
        for item in contact_query(
            client,
            workspace.id,
            organisation_id=old_org["id"],
            employment_status="former",
            title="Former",
        ).json()
    ] == [dana["id"]]
    assert (
        contact_query(
            client,
            workspace.id,
            organisation_id=old_org["id"],
            employment_status="former",
            title="Current",
        ).json()
        == []
    )

    all_contacts = contact_query(client, workspace.id).json()
    assert [item["id"] for item in all_contacts] == [dana["id"]]


def test_contact_list_email_availability_and_verification_filters(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Contact Email Filters", slug="contact-email-filters"
    )
    authenticate_as(owner)

    unverified = create_contact(
        client,
        workspace.id,
        first_name="Una",
        last_name="Unverified",
        email="una@example.com",
        profile_url=None,
        email_verification_status="unverified",
    )
    verified = create_contact(
        client,
        workspace.id,
        first_name="Vera",
        last_name="Verified",
        email="vera@example.com",
        profile_url=None,
        email_verification_status="verified",
    )
    no_email = create_contact(
        client,
        workspace.id,
        first_name="Noel",
        last_name="Noemail",
        email=None,
        profile_url=None,
    )

    with_email = contact_query(client, workspace.id, has_email=True).json()
    assert {item["id"] for item in with_email} == {
        unverified["id"],
        verified["id"],
    }
    without_email = contact_query(client, workspace.id, has_email=False).json()
    assert [item["id"] for item in without_email] == [no_email["id"]]
    assert [
        item["id"]
        for item in contact_query(
            client,
            workspace.id,
            email_verification_status="verified",
        ).json()
    ] == [verified["id"]]
    assert [
        item["id"]
        for item in contact_query(
            client,
            workspace.id,
            has_email=True,
            email_verification_status="verified",
        ).json()
    ] == [verified["id"]]


def test_contact_list_pagination_metadata_and_duplicate_rows(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Contact Pagination", slug="contact-pagination"
    )
    authenticate_as(owner)

    for index in range(3):
        create_contact(
            client,
            workspace.id,
            first_name=f"Page{index}",
            last_name="Person",
            email=f"page{index}@example.com",
            profile_url=None,
        )

    first_page = contact_query(client, workspace.id, limit=2, offset=0)
    assert first_page.status_code == 200
    assert len(first_page.json()) == 2
    assert first_page.headers["X-Total-Count"] == "3"
    assert first_page.headers["X-Limit"] == "2"
    assert first_page.headers["X-Offset"] == "0"

    second_page = contact_query(client, workspace.id, limit=2, offset=2)
    assert second_page.status_code == 200
    assert len(second_page.json()) == 1
    assert second_page.headers["X-Total-Count"] == "3"

    organisation = create_org(
        client,
        workspace.id,
        name="Former History Ltd",
        website_url="former-history.example.com",
        email="hello@former-history.example.com",
    )
    contact = create_contact(
        client,
        workspace.id,
        first_name="History",
        last_name="Person",
        email="history@example.com",
        profile_url=None,
    )
    create_employment(
        client,
        workspace.id,
        contact["id"],
        organisation["id"],
        job_title="Former Role One",
        department="Sales",
        employment_status="former",
    )
    create_employment(
        client,
        workspace.id,
        contact["id"],
        organisation["id"],
        job_title="Former Role Two",
        department="Sales",
        employment_status="former",
    )

    former_rows = contact_query(
        client,
        workspace.id,
        organisation_id=organisation["id"],
        employment_status="former",
    )
    assert former_rows.status_code == 200
    assert [item["id"] for item in former_rows.json()] == [contact["id"]]
    assert former_rows.headers["X-Total-Count"] == "1"


def test_contact_list_shared_records_and_cross_workspace_employment_visibility(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(name="Shared A", slug="shared-a")
    workspace_b, _, owner_b = make_workspace(
        name="Shared B",
        slug="shared-b",
        user=make_user(email="sharedb@example.com"),
    )

    shared_org = Organisation(
        owner_workspace_id=None,
        name="Shared Search Company",
        normalized_name=normalize_organisation_name("Shared Search Company"),
        website_url="https://shared-search.example.com",
        normalized_domain="shared-search.example.com",
    )
    shared_contact = Contact(
        owner_workspace_id=None,
        full_name="Shared Person",
        normalized_name=normalize_person_name("Shared Person"),
        email="shared-person@example.com",
        normalized_email="shared-person@example.com",
    )
    hidden_contact = Contact(
        owner_workspace_id=None,
        full_name="Hidden Employment Person",
        normalized_name=normalize_person_name("Hidden Employment Person"),
        email="hidden-person@example.com",
        normalized_email="hidden-person@example.com",
    )
    db.add_all([shared_org, shared_contact, hidden_contact])
    db.flush()
    db.add_all(
        [
            ContactOrganisation(
                owner_workspace_id=None,
                contact_id=shared_contact.id,
                organisation_id=shared_org.id,
                job_title="VP Shared",
                department="Sales",
                seniority="vp",
                employment_status=EmploymentStatus.CURRENT,
            ),
            ContactOrganisation(
                owner_workspace_id=workspace_b.id,
                contact_id=hidden_contact.id,
                organisation_id=shared_org.id,
                job_title="VP Hidden",
                department="Sales",
                seniority="vp",
                employment_status=EmploymentStatus.CURRENT,
            ),
        ]
    )
    db.commit()

    authenticate_as(owner_a)
    body_a = contact_query(client, workspace_a.id).json()
    by_id_a = {item["id"]: item for item in body_a}
    assert by_id_a[str(shared_contact.id)]["current_employment"][
        "organisation_name"
    ] == "Shared Search Company"
    assert by_id_a[str(hidden_contact.id)]["current_employment"] is None
    filtered_a = contact_query(
        client, workspace_a.id, organisation_id=shared_org.id
    ).json()
    assert [item["id"] for item in filtered_a] == [str(shared_contact.id)]
    current_a = contact_query(
        client, workspace_a.id, employment_status="current"
    ).json()
    assert [item["id"] for item in current_a] == [str(shared_contact.id)]

    authenticate_as(owner_b)
    body_b = contact_query(client, workspace_b.id).json()
    by_id_b = {item["id"]: item for item in body_b}
    assert by_id_b[str(shared_contact.id)]["current_employment"] is not None
    assert by_id_b[str(hidden_contact.id)]["current_employment"] is not None
    filtered_b = contact_query(
        client, workspace_b.id, organisation_id=shared_org.id
    ).json()
    assert {item["id"] for item in filtered_b} == {
        str(shared_contact.id),
        str(hidden_contact.id),
    }
    current_b = contact_query(
        client, workspace_b.id, employment_status="current"
    ).json()
    assert {item["id"] for item in current_b} == {
        str(shared_contact.id),
        str(hidden_contact.id),
    }


def test_contact_list_validates_filters_and_keeps_permissions(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, _ = make_workspace(
        name="Contact Validation", slug="contact-validation"
    )
    analyst = make_user(email="contact-analyst@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=analyst,
        role=WorkspaceRole.ANALYST,
    )
    viewer = make_user(email="contact-viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
    )

    authenticate_as(analyst)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/contacts").status_code == 200
    assert (
        contact_query(
            client, workspace.id, employment_status="not-a-status"
        ).status_code
        == 422
    )
    assert (
        contact_query(
            client, workspace.id, email_verification_status="not-a-status"
        ).status_code
        == 422
    )
    assert (
        contact_query(client, workspace.id, organisation_id="not-a-uuid").status_code
        == 422
    )
    assert (
        contact_query(client, workspace.id, has_email="not-a-boolean").status_code
        == 422
    )

    authenticate_as(viewer)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/contacts").status_code == 403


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


def test_source_observation_pagination_headers_and_stable_order(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Observation Pagination", slug="observation-pagination"
    )
    authenticate_as(owner)
    organisation = create_org(
        client,
        workspace.id,
        name="Observation Pagination Ltd",
        website_url="observation-pagination.example.com",
        email="hello@observation-pagination.example.com",
    )
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(name="Pagination source"),
    ).json()

    for index in range(5):
        created = client.post(
            f"/api/v1/workspaces/{workspace.id}/source-observations",
            json={
                "data_source_id": source["id"],
                "entity_type": "organisation",
                "organisation_id": organisation["id"],
                "source_record_id": f"record-{index}",
                "retrieved_at": f"2026-01-01T10:0{index}:00Z",
                "field_name": "employee_count",
                "field_value": str(index + 1),
            },
        )
        assert created.status_code == 201, created.text

    default_page = observation_query(
        client, workspace.id, organisation_id=organisation["id"]
    )
    assert default_page.status_code == 200
    assert default_page.headers["X-Total-Count"] == "5"
    assert default_page.headers["X-Limit"] == "50"
    assert default_page.headers["X-Offset"] == "0"
    assert [item["field_value"] for item in default_page.json()] == [
        "5",
        "4",
        "3",
        "2",
        "1",
    ]

    pages = []
    for offset in (0, 2, 4):
        page = observation_query(
            client,
            workspace.id,
            organisation_id=organisation["id"],
            limit=2,
            offset=offset,
        )
        assert page.status_code == 200
        assert page.headers["X-Total-Count"] == "5"
        assert page.headers["X-Limit"] == "2"
        assert page.headers["X-Offset"] == str(offset)
        pages.append(page.json())

    assert [[item["field_value"] for item in page] for page in pages] == [
        ["5", "4"],
        ["3", "2"],
        ["1"],
    ]
    page_ids = [item["id"] for page in pages for item in page]
    assert len(page_ids) == len(set(page_ids)) == 5

    empty_page = observation_query(
        client,
        workspace.id,
        organisation_id=organisation["id"],
        limit=2,
        offset=6,
    )
    assert empty_page.status_code == 200
    assert empty_page.json() == []
    assert empty_page.headers["X-Total-Count"] == "5"

    too_large = observation_query(
        client,
        workspace.id,
        organisation_id=organisation["id"],
        limit=201,
    )
    assert too_large.status_code == 422


def test_source_observation_pagination_include_employment(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Observation Employment Pagination",
        slug="observation-employment-pagination",
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="pagination-contact@example.com",
    )
    organisation = create_org(
        client,
        workspace.id,
        name="Pagination Employer Ltd",
        website_url="pagination-employer.example.com",
        email="hello@pagination-employer.example.com",
    )
    employment = create_employment(
        client,
        workspace.id,
        contact["id"],
        organisation["id"],
    )
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(name="Employment pagination source"),
    ).json()

    baseline_contact = observation_query(
        client, workspace.id, contact_id=contact["id"]
    )
    baseline_all = observation_query(
        client,
        workspace.id,
        contact_id=contact["id"],
        include_employment=True,
    )
    expected_contact_total = int(baseline_contact.headers["X-Total-Count"]) + 3
    expected_all_total = int(baseline_all.headers["X-Total-Count"]) + 6

    for index in range(3):
        response = client.post(
            f"/api/v1/workspaces/{workspace.id}/source-observations",
            json={
                "data_source_id": source["id"],
                "entity_type": "contact",
                "contact_id": contact["id"],
                "source_record_id": f"contact-record-{index}",
                "retrieved_at": f"2026-01-01T11:0{index}:00Z",
                "field_name": "email",
                "field_value": f"contact-{index}@example.com",
            },
        )
        assert response.status_code == 201, response.text

    for index in range(3):
        response = client.post(
            f"/api/v1/workspaces/{workspace.id}/source-observations",
            json={
                "data_source_id": source["id"],
                "entity_type": "employment",
                "contact_organisation_id": employment["id"],
                "source_record_id": f"employment-record-{index}",
                "retrieved_at": f"2026-01-01T11:1{index}:00Z",
                "field_name": "job_title",
                "field_value": f"Role {index}",
            },
        )
        assert response.status_code == 201, response.text

    contact_only = observation_query(
        client, workspace.id, contact_id=contact["id"]
    )
    assert contact_only.status_code == 200
    assert contact_only.headers["X-Total-Count"] == str(expected_contact_total)
    assert {item["entity_type"] for item in contact_only.json()} == {"contact"}

    all_pages = []
    for offset in range(0, expected_all_total, 2):
        page = observation_query(
            client,
            workspace.id,
            contact_id=contact["id"],
            include_employment=True,
            limit=2,
            offset=offset,
        )
        assert page.status_code == 200
        assert page.headers["X-Total-Count"] == str(expected_all_total)
        all_pages.extend(page.json())

    assert len(all_pages) == expected_all_total
    assert len({item["id"] for item in all_pages}) == expected_all_total
    assert {item["entity_type"] for item in all_pages} == {
        "contact",
        "employment",
    }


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


def test_manual_contact_creation_records_provenance(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Manual Contact Provenance", slug="manual-contact-provenance"
    )
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)

    response = observation_query(client, workspace.id, contact_id=contact["id"])
    assert response.status_code == 200, response.text
    observations = response.json()
    by_field = {item["field_name"]: item for item in observations}

    assert set(by_field) == {
        "full_name",
        "email",
        "email_verification_status",
        "profile_url",
        "title",
        "job_title",
        "department",
        "seniority",
    }
    assert by_field["full_name"]["field_value"] == "Jane Doe"
    assert by_field["email"]["field_value"] == "jane.doe@example.com"
    assert by_field["email_verification_status"]["field_value"] == "unverified"

    for observation in observations:
        assert observation["entity_type"] == "contact"
        assert observation["contact_id"] == contact["id"]
        assert observation["contact_organisation_id"] is None
        assert observation["access_method"] == "manual"
        assert observation["confidence"] == "unknown"
        assert observation["last_verified_at"] is None
        assert observation["source_record_id"].startswith("manual:contact:")
        assert observation["data_source"]["name"] == "Clientol manual entry"
        assert observation["data_source"]["source_type"] == "manual"
        assert observation["data_source"]["provenance_kind"] == "manual"


def test_manual_employment_creation_records_provenance(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Manual Employment Provenance", slug="manual-employment-provenance"
    )
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)
    organisation = create_org(client, workspace.id)
    employment = create_employment(
        client,
        workspace.id,
        contact["id"],
        organisation["id"],
        job_title="VP Sales",
        department="Sales",
        seniority="vp",
        employment_status="current",
        start_date="2023-01-01",
    )

    response = observation_query(
        client,
        workspace.id,
        contact_organisation_id=employment["id"],
    )
    assert response.status_code == 200, response.text
    observations = response.json()
    by_field = {item["field_name"]: item for item in observations}

    assert set(by_field) == {
        "organisation_id",
        "job_title",
        "department",
        "seniority",
        "employment_status",
        "start_date",
    }
    assert by_field["organisation_id"]["field_value"] == organisation["id"]
    assert by_field["job_title"]["field_value"] == "VP Sales"
    assert by_field["department"]["field_value"] == "Sales"
    assert by_field["seniority"]["field_value"] == "vp"
    assert by_field["employment_status"]["field_value"] == "current"
    assert by_field["start_date"]["field_value"] == "2023-01-01"

    for observation in observations:
        assert observation["entity_type"] == "employment"
        assert observation["contact_id"] is None
        assert observation["contact_organisation_id"] == employment["id"]
        assert observation["access_method"] == "manual"
        assert observation["confidence"] == "unknown"
        assert observation["last_verified_at"] is None
        assert observation["source_record_id"].startswith("manual:employment:")
        assert observation["data_source"]["source_type"] == "manual"
        assert observation["data_source"]["provenance_kind"] == "manual"


def test_contact_and_employment_observations_can_be_retrieved_together(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Combined Provenance", slug="combined-provenance"
    )
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)
    organisation = create_org(client, workspace.id)
    employment = create_employment(
        client,
        workspace.id,
        contact["id"],
        organisation["id"],
    )

    contact_only = observation_query(
        client, workspace.id, contact_id=contact["id"]
    )
    assert contact_only.status_code == 200
    assert {item["entity_type"] for item in contact_only.json()} == {"contact"}

    combined = observation_query(
        client,
        workspace.id,
        contact_id=contact["id"],
        include_employment=True,
    )
    assert combined.status_code == 200, combined.text
    combined_observations = combined.json()
    assert {item["entity_type"] for item in combined_observations} == {
        "contact",
        "employment",
    }
    assert any(
        item["contact_organisation_id"] == employment["id"]
        for item in combined_observations
    )

    invalid = observation_query(
        client,
        workspace.id,
        include_employment=True,
    )
    assert invalid.status_code == 422


def test_cross_workspace_observation_isolation(
    client, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(
        name="Observation Isolation A", slug="observation-isolation-a"
    )
    workspace_b, _, owner_b = make_workspace(
        name="Observation Isolation B",
        slug="observation-isolation-b",
        user=make_user(email="observation-b@example.com"),
    )
    authenticate_as(owner_a)
    contact = create_contact(client, workspace_a.id)
    observations = observation_query(
        client, workspace_a.id, contact_id=contact["id"]
    ).json()
    assert observations
    observation_id = observations[0]["id"]

    authenticate_as(owner_b)
    assert (
        observation_query(
            client, workspace_b.id, contact_id=contact["id"]
        ).json()
        == []
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_b.id}/source-observations/"
            f"{observation_id}",
            json={"confidence": "high"},
        ).status_code
        == 404
    )


def test_shared_contact_observations_remain_workspace_private(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(
        name="Shared Evidence A", slug="shared-evidence-a"
    )
    workspace_b, _, owner_b = make_workspace(
        name="Shared Evidence B",
        slug="shared-evidence-b",
        user=make_user(email="shared-evidence-b@example.com"),
    )
    global_contact = Contact(
        owner_workspace_id=None,
        full_name="Shared Evidence Person",
        normalized_name=normalize_person_name("Shared Evidence Person"),
        email="shared-evidence@example.com",
        normalized_email="shared-evidence@example.com",
    )
    db.add(global_contact)
    db.commit()
    db.refresh(global_contact)

    authenticate_as(owner_a)
    source = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/data-sources",
        json=source_payload(name="Workspace A evidence source"),
    ).json()
    created = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/source-observations",
        json={
            "data_source_id": source["id"],
            "entity_type": "contact",
            "contact_id": str(global_contact.id),
            "source_record_id": "shared-1",
            "field_name": "email",
            "field_value": "shared-evidence@example.com",
        },
    )
    assert created.status_code == 201, created.text
    observation_id = created.json()["id"]

    a_observations = observation_query(
        client, workspace_a.id, contact_id=str(global_contact.id)
    ).json()
    assert [item["id"] for item in a_observations] == [observation_id]

    authenticate_as(owner_b)
    assert (
        observation_query(
            client, workspace_b.id, contact_id=str(global_contact.id)
        ).json()
        == []
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_b.id}/source-observations/"
            f"{observation_id}",
            json={"confidence": "high"},
        ).status_code
        == 404
    )


def test_observation_source_governance_and_external_classification(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace_a, _, owner_a = make_workspace(
        name="Observation Sources A", slug="observation-sources-a"
    )
    workspace_b, _, owner_b = make_workspace(
        name="Observation Sources B",
        slug="observation-sources-b",
        user=make_user(email="observation-sources-b@example.com"),
    )

    authenticate_as(owner_a)
    contact = create_contact(client, workspace_a.id)
    source = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/data-sources",
        json=source_payload(name="Workspace A private source"),
    ).json()

    authenticate_as(owner_b)
    other_contact = create_contact(
        client,
        workspace_b.id,
        email="other-contact@example.com",
    )
    inaccessible = client.post(
        f"/api/v1/workspaces/{workspace_b.id}/source-observations",
        json={
            "data_source_id": source["id"],
            "entity_type": "contact",
            "contact_id": other_contact["id"],
            "field_name": "email",
            "field_value": "other-contact@example.com",
        },
    )
    assert inaccessible.status_code == 422

    authenticate_as(owner_a)
    pending_external = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/data-sources",
        json=source_payload(
            name="Pending external source",
            source_type="licensed_provider",
        ),
    ).json()
    unapproved = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/source-observations",
        json={
            "data_source_id": pending_external["id"],
            "entity_type": "contact",
            "contact_id": contact["id"],
            "field_name": "email",
            "field_value": "pending@example.com",
        },
    )
    assert unapproved.status_code == 422
    assert "not approved" in unapproved.json()["error"]["message"].lower()

    non_commercial = DataSource(
        owner_workspace_id=workspace_a.id,
        name="Approved non-commercial source",
        source_type=SourceType.OFFICIAL_API,
        status=SourceStatus.ACTIVE,
        licence_status=SourceLicenceStatus.APPROVED,
        commercial_use_allowed=False,
        permitted_fields=["email"],
        access_method=SourceAccessMethod.API,
    )
    approved = DataSource(
        owner_workspace_id=workspace_a.id,
        name="Approved external source",
        source_type=SourceType.OFFICIAL_API,
        status=SourceStatus.ACTIVE,
        licence_status=SourceLicenceStatus.APPROVED,
        commercial_use_allowed=True,
        permitted_fields=["email"],
        access_method=SourceAccessMethod.API,
    )
    db.add_all([non_commercial, approved])
    db.commit()
    db.refresh(non_commercial)
    db.refresh(approved)

    commercial_rejected = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/source-observations",
        json={
            "data_source_id": str(non_commercial.id),
            "entity_type": "contact",
            "contact_id": contact["id"],
            "field_name": "email",
            "field_value": "noncommercial@example.com",
        },
    )
    assert commercial_rejected.status_code == 422
    assert "commercial use" in commercial_rejected.json()["error"]["message"].lower()

    external = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/source-observations",
        json={
            "data_source_id": str(approved.id),
            "entity_type": "contact",
            "contact_id": contact["id"],
            "source_record_id": "external-1",
            "field_name": "email",
            "field_value": "external@example.com",
            "confidence": "high",
        },
    )
    assert external.status_code == 201, external.text
    assert external.json()["data_source"]["provenance_kind"] == "external"
    assert external.json()["data_source"]["source_type"] == "official_api"


def test_manual_observation_history_is_preserved(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Manual History", slug="manual-history"
    )
    authenticate_as(owner)
    contact = create_contact(
        client,
        workspace.id,
        email="first@example.com",
        phone="+44 20 0000 0000",
    )

    initial = observation_query(
        client, workspace.id, contact_id=contact["id"]
    ).json()
    assert any(
        item["field_name"] == "email" and item["field_value"] == "first@example.com"
        for item in initial
    )

    updated = client.patch(
        f"/api/v1/workspaces/{workspace.id}/contacts/{contact['id']}",
        json={"email": "second@example.com", "phone": None},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["email"] == "second@example.com"
    assert updated.json()["phone"] is None

    observations = observation_query(
        client, workspace.id, contact_id=contact["id"]
    ).json()
    email_values = [
        item["field_value"]
        for item in observations
        if item["field_name"] == "email"
    ]
    phone_values = [
        item["field_value"]
        for item in observations
        if item["field_name"] == "phone"
    ]
    assert set(email_values) == {"first@example.com", "second@example.com"}
    assert set(phone_values) == {"+44 20 0000 0000", None}


def test_repeated_observation_submission_deduplicates_stable_values(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Observation Dedupe", slug="observation-dedupe"
    )
    authenticate_as(owner)
    contact = create_contact(client, workspace.id)
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(name="Stable observation source"),
    ).json()

    payload = {
        "data_source_id": source["id"],
        "entity_type": "contact",
        "contact_id": contact["id"],
        "source_record_id": "stable-1",
        "field_name": "email",
        "field_value": "stable@example.com",
        "confidence": "high",
    }
    first = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json=payload,
    )
    second = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json=payload,
    )
    assert first.status_code == 201, first.text
    assert second.status_code == 201, second.text
    assert first.json()["id"] == second.json()["id"]

    changed = client.post(
        f"/api/v1/workspaces/{workspace.id}/source-observations",
        json={
            **payload,
            "field_value": "changed@example.com",
        },
    )
    assert changed.status_code == 201, changed.text
    assert changed.json()["id"] != first.json()["id"]

    observations = observation_query(
        client, workspace.id, contact_id=contact["id"]
    ).json()
    stable = [
        item
        for item in observations
        if item["source_record_id"] == "stable-1"
        and item["field_name"] == "email"
    ]
    assert len(stable) == 2
    assert {item["field_value"] for item in stable} == {
        "stable@example.com",
        "changed@example.com",
    }


def test_observation_retrieval_permissions(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Observation Permissions", slug="observation-permissions"
    )
    analyst = make_user(email="observation-analyst@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=analyst,
        role=WorkspaceRole.ANALYST,
    )
    viewer = make_user(email="observation-viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
    )

    authenticate_as(owner)
    contact = create_contact(client, workspace.id)
    source = client.post(
        f"/api/v1/workspaces/{workspace.id}/data-sources",
        json=source_payload(name="Permission source"),
    ).json()

    assert (
        observation_query(client, workspace.id, contact_id=contact["id"]).status_code
        == 200
    )

    authenticate_as(analyst)
    assert (
        observation_query(client, workspace.id, contact_id=contact["id"]).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/source-observations",
            json={
                "data_source_id": source["id"],
                "entity_type": "contact",
                "contact_id": contact["id"],
                "field_name": "email",
                "field_value": "analyst@example.com",
            },
        ).status_code
        == 403
    )

    authenticate_as(viewer)
    assert (
        observation_query(client, workspace.id, contact_id=contact["id"]).status_code
        == 403
    )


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
