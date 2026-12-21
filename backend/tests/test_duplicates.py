from app.models.enums import WorkspaceRole
from app.models.intelligence import Organisation
from app.models.lead import WorkspaceLead
from app.services.duplicates import find_organisation_duplicates
from app.services.workspace import add_membership
from sqlalchemy.exc import IntegrityError
import pytest


def make_org(db, workspace_id, **overrides):
    values = {
        "owner_workspace_id": workspace_id,
        "name": "Acme Holdings Ltd",
        "normalized_name": "acme holdings",
        "country": "GB",
        "registration_number": "12345678",
        "registration_jurisdiction": "GB",
        "website_url": "https://acme.example.com",
        "normalized_domain": "acme.example.com",
    }
    values.update(overrides)
    organisation = Organisation(**values)
    db.add(organisation)
    db.commit()
    db.refresh(organisation)
    return organisation


def test_lei_is_unique_within_workspace(db, make_workspace):
    workspace, _, _ = make_workspace(name="LEI Unique", slug="lei-unique")
    make_org(
        db,
        workspace.id,
        name="First LEI Co",
        normalized_name="first lei co",
        registration_number="111",
        lei="549300TESTLEI0000001",
    )
    with pytest.raises(IntegrityError):
        make_org(
            db,
            workspace.id,
            name="Second LEI Co",
            normalized_name="second lei co",
            registration_number="222",
            lei="549300TESTLEI0000001",
        )
    db.rollback()


def test_duplicate_registration_identity_is_exact(db, make_workspace):
    workspace, _, _ = make_workspace(name="Duplicate Reg", slug="duplicate-reg")
    subject = make_org(db, workspace.id)
    candidate = make_org(
        db,
        None,
        name="Acme Group",
        normalized_name="acme group",
    )

    results = find_organisation_duplicates(
        db,
        workspace_id=workspace.id,
        legal_name=subject.name,
        country=subject.country,
        jurisdiction=subject.registration_jurisdiction,
        registration_number=subject.registration_number,
        exclude_id=subject.id,
    )
    assert len(results) == 1
    assert results[0].organisation.id == candidate.id
    assert results[0].confidence == "exact"
    assert "registration_identity" in results[0].match_basis


def test_duplicate_name_country_and_domain_are_likely(db, make_workspace):
    workspace, _, _ = make_workspace(name="Duplicate Name", slug="duplicate-name")
    subject = make_org(
        db,
        workspace.id,
        name="Original Ltd",
        normalized_name="original",
        registration_number="111",
        normalized_domain="original.example.com",
    )
    candidate = make_org(db, workspace.id)
    results = find_organisation_duplicates(
        db,
        workspace_id=workspace.id,
        legal_name="Acme Holdings Limited",
        country="GB",
        jurisdiction=None,
        registration_number=None,
        website_url="https://www.acme.example.com",
        exclude_id=subject.id,
    )
    assert any(result.organisation.id == candidate.id for result in results)
    found = next(result for result in results if result.organisation.id == candidate.id)
    assert found.confidence == "likely"
    assert "normalized_name_country" in found.match_basis
    assert "domain" in found.match_basis


def test_duplicate_name_with_incompatible_country_is_not_returned(db, make_workspace):
    workspace, _, _ = make_workspace(name="Country Guard", slug="country-guard")
    make_org(db, workspace.id, country="US")
    results = find_organisation_duplicates(
        db,
        workspace_id=workspace.id,
        legal_name="Acme Holdings Ltd",
        country="GB",
        jurisdiction="GB",
        registration_number=None,
    )
    assert results == []


def test_duplicates_respect_workspace_visibility(db, make_workspace, make_user):
    workspace_a, _, _ = make_workspace(name="Dup A", slug="dup-a")
    workspace_b, _, _ = make_workspace(
        name="Dup B",
        slug="dup-b",
        user=make_user(email="dup-b@example.com"),
    )
    private_org = make_org(db, workspace_a.id, name="Private Co", normalized_name="private")
    global_org = make_org(db, None, name="Global Co", normalized_name="global")

    from_b_private = find_organisation_duplicates(
        db,
        workspace_id=workspace_b.id,
        legal_name="Private Co",
        country="GB",
        jurisdiction=None,
        registration_number=None,
    )
    assert all(result.organisation.id != private_org.id for result in from_b_private)

    from_b_global = find_organisation_duplicates(
        db,
        workspace_id=workspace_b.id,
        legal_name="Global Co",
        country="GB",
        jurisdiction=None,
        registration_number=None,
    )
    assert any(result.organisation.id == global_org.id for result in from_b_global)


def test_duplicate_candidates_include_existing_lead_id(db, make_workspace):
    workspace, _, _ = make_workspace(name="Dup Lead", slug="dup-lead")
    subject = make_org(db, workspace.id)
    candidate = make_org(
        db,
        workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        registration_number="222",
    )
    lead = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=candidate.id,
        display_name=candidate.name,
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    results = find_organisation_duplicates(
        db,
        workspace_id=workspace.id,
        legal_name=subject.name,
        country=subject.country,
        jurisdiction=subject.registration_jurisdiction,
        registration_number=subject.registration_number,
        exclude_id=subject.id,
    )
    assert results[0].existing_lead_id == lead.id


def test_duplicate_review_endpoint_and_permissions(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(name="Dup API", slug="dup-api")
    subject = make_org(db, workspace.id)
    candidate = make_org(
        db,
        workspace.id,
        name="Acme Holdings Ltd",
        normalized_name="acme holdings",
        registration_number="222",
    )
    authenticate_as(owner)

    response = client.get(
        f"/api/v1/workspaces/{workspace.id}/organisations/{subject.id}/duplicate-candidates"
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["organisation_id"] == str(subject.id)
    assert any(item["organisation_id"] == str(candidate.id) for item in body["candidates"])
    assert body["candidates"][0]["match_basis"]

    analyst = make_user(email="dup-analyst@example.com")
    add_membership(db, workspace=workspace, user=analyst, role=WorkspaceRole.ANALYST)
    authenticate_as(analyst)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/organisations/{subject.id}/duplicate-candidates"
        ).status_code
        == 200
    )

    viewer = make_user(email="dup-viewer@example.com")
    add_membership(db, workspace=workspace, user=viewer, role=WorkspaceRole.VIEWER)
    authenticate_as(viewer)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/organisations/{subject.id}/duplicate-candidates"
        ).status_code
        == 403
    )


def test_duplicate_review_is_tenant_scoped(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace_a, _, _ = make_workspace(name="Dup Scope A", slug="dup-scope-a")
    workspace_b, _, owner_b = make_workspace(
        name="Dup Scope B",
        slug="dup-scope-b",
        user=make_user(email="dup-scope-b@example.com"),
    )
    private_org = make_org(db, workspace_a.id)
    authenticate_as(owner_b)
    response = client.get(
        f"/api/v1/workspaces/{workspace_a.id}/organisations/{private_org.id}/duplicate-candidates"
    )
    assert response.status_code == 404


def test_linking_lead_blocks_another_active_lead(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Link Lead", slug="link-lead")
    org_a = make_org(
        db,
        workspace.id,
        name="Org A",
        normalized_name="org a",
        registration_number="111",
    )
    org_b = make_org(
        db,
        workspace.id,
        name="Org B",
        normalized_name="org b",
        registration_number="222",
    )
    lead_a = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=org_a.id,
        display_name=org_a.name,
    )
    lead_b = WorkspaceLead(
        workspace_id=workspace.id,
        organisation_id=org_b.id,
        display_name=org_b.name,
    )
    db.add_all([lead_a, lead_b])
    db.commit()
    db.refresh(lead_a)
    db.refresh(lead_b)
    authenticate_as(owner)

    blocked = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead_a.id}",
        json={"organisation_id": str(org_b.id)},
    )
    assert blocked.status_code == 409

    archived = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead_b.id}",
        json={"archived": True},
    )
    assert archived.status_code == 200

    linked = client.patch(
        f"/api/v1/workspaces/{workspace.id}/leads/{lead_a.id}",
        json={"organisation_id": str(org_b.id)},
    )
    assert linked.status_code == 200, linked.text
    assert linked.json()["organisation_id"] == str(org_b.id)

