import uuid

from sqlalchemy import func, select

from app.models.business import BusinessProfile, Service
from app.models.enums import MembershipStatus, WorkspaceRole
from app.services.workspace import add_membership


def profile_payload(**overrides):
    payload = {
        "display_name": "Northstar Advisory",
        "trading_name": "Northstar",
        "business_type": "consultant",
        "description": "B2B revenue operations advisory.",
        "website_url": "northstar.example.com",
        "primary_country": "gb",
        "operating_timezone": "Europe/London",
        "primary_email": "Hello@Northstar.Example.com",
        "logo_url": "https://cdn.example.com/logo.png",
    }
    payload.update(overrides)
    return payload


def service_payload(**overrides):
    payload = {
        "name": "Revenue operations audit",
        "description": "Two-week diagnostic for B2B sales teams.",
        "categories": ["RevOps", "Consulting"],
        "delivery_model": "remote",
        "coverage_regions": ["UK", "Europe"],
        "engagement_type": "project",
        "min_price": "2500.00",
        "max_price": "7500.00",
        "currency": "gbp",
        "is_active": True,
    }
    payload.update(overrides)
    return payload


def icp_payload(**overrides):
    payload = {
        "name": "Primary ICP",
        "target_industries": ["B2B SaaS", "Fintech"],
        "target_countries": ["gb", "us"],
        "target_regions": ["Europe", "North America"],
        "company_size_ranges": ["51-100", "101-500"],
        "company_types": ["B2B SaaS"],
        "target_revenue_min": "5000000.00",
        "target_revenue_max": "50000000.00",
        "target_revenue_currency": "usd",
        "target_job_titles": ["VP Sales", "Head of Revenue Operations"],
        "target_departments": ["Sales", "RevOps"],
        "target_seniority_levels": ["vp", "director"],
        "buyer_characteristics": ["Recently hired a sales leader"],
        "intent_signals": ["expansion", "hiring", "technology_adoption"],
        "preferred_engagement_types": ["project", "retainer"],
        "min_customer_budget": "10000.00",
        "max_customer_budget": "100000.00",
        "budget_currency": "usd",
        "project_preferences": "Prefer 6-12 week transformation projects.",
        "excluded_industries": ["Gambling"],
        "excluded_countries": ["ru"],
        "excluded_regions": [],
        "excluded_company_types": ["Recruiter"],
        "excluded_company_size_ranges": ["1-10"],
        "other_exclusions": ["No unpaid pilots"],
        "desired_qualified_prospects": 100,
        "desired_new_opportunities": 20,
        "preferred_acquisition_markets": ["United Kingdom", "United States"],
        "acquisition_preferences": ["Prioritise founder-led sales teams"],
    }
    payload.update(overrides)
    return payload


def test_business_profile_upsert_get_and_update(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Northstar", slug="northstar")
    authenticate_as(owner)

    missing = client.get(f"/api/v1/workspaces/{workspace.id}/business-profile")
    assert missing.status_code == 404

    created = client.put(
        f"/api/v1/workspaces/{workspace.id}/business-profile",
        json=profile_payload(),
    )
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["display_name"] == "Northstar Advisory"
    assert body["business_type"] == "consultant"
    assert body["website_url"] == "https://northstar.example.com"
    assert body["primary_country"] == "GB"
    assert body["primary_email"] == "hello@northstar.example.com"

    updated = client.put(
        f"/api/v1/workspaces/{workspace.id}/business-profile",
        json=profile_payload(display_name="Northstar Advisory Ltd", trading_name=None),
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Northstar Advisory Ltd"

    db.expire_all()
    assert db.scalar(select(func.count()).select_from(BusinessProfile)) == 1

    fetched = client.get(f"/api/v1/workspaces/{workspace.id}/business-profile")
    assert fetched.status_code == 200
    assert fetched.json()["display_name"] == "Northstar Advisory Ltd"


def test_invalid_business_profile_is_rejected(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Invalid", slug="invalid")
    authenticate_as(owner)

    for override in (
        {"website_url": "javascript:alert(1)"},
        {"primary_country": "USA"},
        {"operating_timezone": "Mars/Olympus_Mons"},
        {"primary_email": "not-an-email"},
    ):
        response = client.put(
            f"/api/v1/workspaces/{workspace.id}/business-profile",
            json=profile_payload(**override),
        )
        assert response.status_code == 422, (override, response.text)


def test_service_create_list_update_and_deactivate(
    client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Services", slug="services")
    authenticate_as(owner)
    base = f"/api/v1/workspaces/{workspace.id}/services"

    created = client.post(base, json=service_payload())
    assert created.status_code == 201, created.text
    service = created.json()
    service_id = service["id"]
    assert service["currency"] == "GBP"
    assert service["min_price"] == 2500.0

    listed = client.get(base)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [service_id]

    updated = client.patch(
        f"{base}/{service_id}",
        json={"name": "Revenue operations retainer", "engagement_type": "retainer"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Revenue operations retainer"
    assert updated.json()["engagement_type"] == "retainer"

    deactivated = client.patch(f"{base}/{service_id}", json={"is_active": False})
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False

    listed_again = client.get(base)
    assert listed_again.status_code == 200
    assert listed_again.json()[0]["is_active"] is False


def test_service_price_validation(client, make_workspace, authenticate_as):
    workspace, _, owner = make_workspace(name="Pricing", slug="pricing")
    authenticate_as(owner)
    base = f"/api/v1/workspaces/{workspace.id}/services"

    invalid_create = client.post(
        base,
        json=service_payload(min_price="100.00", max_price="50.00"),
    )
    assert invalid_create.status_code == 422

    created = client.post(base, json=service_payload(min_price="100.00", max_price="200.00"))
    assert created.status_code == 201
    service_id = created.json()["id"]

    invalid_patch = client.patch(
        f"{base}/{service_id}",
        json={"max_price": "50.00"},
    )
    assert invalid_patch.status_code == 422

    invalid_currency = client.post(base, json=service_payload(currency="US"))
    assert invalid_currency.status_code == 422


def test_icp_upsert_and_get(client, make_workspace, authenticate_as):
    workspace, _, owner = make_workspace(name="ICP", slug="icp")
    authenticate_as(owner)
    base = f"/api/v1/workspaces/{workspace.id}/icp"

    assert client.get(base).status_code == 404

    created = client.put(base, json=icp_payload())
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["is_primary"] is True
    assert body["target_countries"] == ["GB", "US"]
    assert body["budget_currency"] == "USD"
    assert body["desired_qualified_prospects"] == 100

    updated = client.put(
        base,
        json=icp_payload(
            target_industries=["B2B SaaS"],
            excluded_countries=["ru", "by"],
            desired_new_opportunities=35,
        ),
    )
    assert updated.status_code == 200
    assert updated.json()["target_industries"] == ["B2B SaaS"]
    assert updated.json()["excluded_countries"] == ["RU", "BY"]
    assert updated.json()["desired_new_opportunities"] == 35

    fetched = client.get(base)
    assert fetched.status_code == 200
    assert fetched.json()["target_industries"] == ["B2B SaaS"]


def test_invalid_icp_is_rejected(client, make_workspace, authenticate_as):
    workspace, _, owner = make_workspace(name="Bad ICP", slug="bad-icp")
    authenticate_as(owner)
    base = f"/api/v1/workspaces/{workspace.id}/icp"

    for override in (
        {"company_size_ranges": ["999-1000"]},
        {"target_countries": ["USA"]},
        {"target_revenue_min": "100.00", "target_revenue_max": "50.00"},
        {"min_customer_budget": "100.00", "max_customer_budget": "50.00"},
        {"budget_currency": "US"},
    ):
        response = client.put(base, json=icp_payload(**override))
        assert response.status_code == 422, (override, response.text)


def test_cross_workspace_business_data_is_hidden(
    client, make_user, make_workspace, authenticate_as
):
    owner_a = make_user(email="owner-a@example.com")
    owner_b = make_user(email="owner-b@example.com")
    workspace_a, _, _ = make_workspace(user=owner_a, name="Alpha", slug="alpha")
    workspace_b, _, _ = make_workspace(user=owner_b, name="Beta", slug="beta")

    authenticate_as(owner_a)
    profile = client.put(
        f"/api/v1/workspaces/{workspace_a.id}/business-profile",
        json=profile_payload(),
    )
    assert profile.status_code == 200
    service = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/services",
        json=service_payload(),
    )
    assert service.status_code == 201
    icp = client.put(
        f"/api/v1/workspaces/{workspace_a.id}/icp",
        json=icp_payload(),
    )
    assert icp.status_code == 200

    authenticate_as(owner_b)
    assert (
        client.get(f"/api/v1/workspaces/{workspace_a.id}/business-profile").status_code
        == 404
    )
    assert (
        client.put(
            f"/api/v1/workspaces/{workspace_a.id}/business-profile",
            json=profile_payload(display_name="Hijacked"),
        ).status_code
        == 404
    )
    assert (
        client.get(f"/api/v1/workspaces/{workspace_a.id}/services").status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_a.id}/services/{service.json()['id']}"
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/workspaces/{workspace_a.id}/services/{service.json()['id']}",
            json={"is_active": False},
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/workspaces/{workspace_a.id}/icp").status_code == 404
    assert (
        client.put(
            f"/api/v1/workspaces/{workspace_a.id}/icp",
            json=icp_payload(name="Hijacked ICP"),
        ).status_code
        == 404
    )
    # The unrelated workspace is still reachable by its own owner.
    assert (
        client.get(f"/api/v1/workspaces/{workspace_b.id}/business-profile").status_code
        == 404
    )


def test_viewer_can_read_profile_and_services_but_not_manage(
    client, db, make_user, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Roles", slug="roles")
    viewer = make_user(email="viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
        actor_user_id=owner.id,
    )

    authenticate_as(owner)
    client.put(
        f"/api/v1/workspaces/{workspace.id}/business-profile",
        json=profile_payload(),
    )
    client.post(
        f"/api/v1/workspaces/{workspace.id}/services",
        json=service_payload(),
    )

    authenticate_as(viewer)
    assert (
        client.get(f"/api/v1/workspaces/{workspace.id}/business-profile").status_code
        == 200
    )
    assert client.get(f"/api/v1/workspaces/{workspace.id}/services").status_code == 200
    assert (
        client.put(
            f"/api/v1/workspaces/{workspace.id}/business-profile",
            json=profile_payload(display_name="Denied"),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{workspace.id}/services",
            json=service_payload(),
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/workspaces/{workspace.id}/icp").status_code == 403


def test_sales_representative_can_read_icp_but_not_manage(
    client, db, make_user, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Sales", slug="sales-roles")
    sales = make_user(email="sales@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
        actor_user_id=owner.id,
    )
    authenticate_as(owner)
    client.put(
        f"/api/v1/workspaces/{workspace.id}/icp",
        json=icp_payload(),
    )

    authenticate_as(sales)
    assert client.get(f"/api/v1/workspaces/{workspace.id}/icp").status_code == 200
    assert (
        client.put(
            f"/api/v1/workspaces/{workspace.id}/icp",
            json=icp_payload(name="Denied"),
        ).status_code
        == 403
    )


def test_suspended_membership_cannot_access_business_data(
    client, db, make_user, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Suspended", slug="suspended")
    suspended = make_user(email="suspended@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=suspended,
        role=WorkspaceRole.ADMIN,
        status=MembershipStatus.SUSPENDED,
        actor_user_id=owner.id,
    )
    authenticate_as(owner)
    client.put(
        f"/api/v1/workspaces/{workspace.id}/business-profile",
        json=profile_payload(),
    )

    authenticate_as(suspended)
    assert (
        client.get(f"/api/v1/workspaces/{workspace.id}/business-profile").status_code
        == 404
    )


def test_service_ids_are_workspace_scoped(client, make_user, make_workspace, authenticate_as):
    owner_a = make_user(email="owner-a@example.com")
    owner_b = make_user(email="owner-b@example.com")
    workspace_a, _, _ = make_workspace(user=owner_a, name="Alpha", slug="alpha-2")
    workspace_b, _, _ = make_workspace(user=owner_b, name="Beta", slug="beta-2")

    authenticate_as(owner_a)
    created = client.post(
        f"/api/v1/workspaces/{workspace_a.id}/services",
        json=service_payload(),
    )
    service_id = created.json()["id"]

    authenticate_as(owner_b)
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace_b.id}/services/{uuid.UUID(service_id)}"
        ).status_code
        == 404
    )


def test_unauthenticated_business_routes_are_rejected(client):
    workspace_id = uuid.uuid4()
    assert client.get(f"/api/v1/workspaces/{workspace_id}/business-profile").status_code == 401
    assert client.get(f"/api/v1/workspaces/{workspace_id}/services").status_code == 401
    assert client.get(f"/api/v1/workspaces/{workspace_id}/icp").status_code == 401
