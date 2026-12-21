import pytest
from fastapi import HTTPException

from app.auth.dependencies import WorkspaceAccess, require_workspace_owner
from app.auth.permissions import (
    Permission,
    role_has_permission,
)
from app.models.enums import MembershipStatus, WorkspaceRole
from app.services.workspace import add_membership


def test_non_member_cannot_access_other_workspace(
    client, make_user, make_workspace, authenticate_as
):
    workspace, _, _ = make_workspace(name="Alpha", slug="alpha")
    outsider = make_user(email="outsider@example.com")
    authenticate_as(outsider)

    response = client.get(f"/api/v1/workspaces/{workspace.id}")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_non_member_cannot_enumerate_members(
    client, make_user, make_workspace, authenticate_as
):
    workspace, _, _ = make_workspace(name="Alpha", slug="alpha")
    outsider = make_user(email="outsider@example.com")
    authenticate_as(outsider)

    response = client.get(f"/api/v1/workspaces/{workspace.id}/members")

    assert response.status_code == 404


def test_suspended_membership_cannot_access_workspace(
    client, db, make_user, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Alpha", slug="alpha")
    suspended = make_user(email="suspended@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=suspended,
        role=WorkspaceRole.VIEWER,
        status=MembershipStatus.SUSPENDED,
        actor_user_id=owner.id,
    )
    authenticate_as(suspended)

    response = client.get(f"/api/v1/workspaces/{workspace.id}")

    assert response.status_code == 404


def test_viewer_can_read_workspace_but_not_members(
    client, db, make_user, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(name="Alpha", slug="alpha")
    viewer = make_user(email="viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
        actor_user_id=owner.id,
    )
    authenticate_as(viewer)

    assert client.get(f"/api/v1/workspaces/{workspace.id}").status_code == 200
    members = client.get(f"/api/v1/workspaces/{workspace.id}/members")
    assert members.status_code == 403
    assert members.json()["error"]["code"] == "forbidden"


def test_listing_is_isolated_per_user(
    client, make_user, make_workspace, authenticate_as
):
    owner_a = make_user(email="owner-a@example.com")
    owner_b = make_user(email="owner-b@example.com")
    alpha, _, _ = make_workspace(user=owner_a, name="Alpha", slug="alpha")
    beta, _, _ = make_workspace(user=owner_b, name="Beta", slug="beta")

    authenticate_as(owner_a)
    assert [w["id"] for w in client.get("/api/v1/workspaces").json()] == [
        str(alpha.id)
    ]

    authenticate_as(owner_b)
    assert [w["id"] for w in client.get("/api/v1/workspaces").json()] == [
        str(beta.id)
    ]


def test_client_supplied_workspace_id_does_not_bypass_membership(
    client, make_user, make_workspace, authenticate_as
):
    owner_a = make_user(email="owner-a@example.com")
    owner_b = make_user(email="owner-b@example.com")
    alpha, _, _ = make_workspace(user=owner_a, name="Alpha", slug="alpha")
    beta, _, _ = make_workspace(user=owner_b, name="Beta", slug="beta")
    authenticate_as(owner_a)

    # Alpha's owner must not be able to read Beta by guessing or supplying its
    # identifier directly.
    assert client.get(f"/api/v1/workspaces/{beta.id}").status_code == 404
    assert client.get(f"/api/v1/workspaces/{alpha.id}").status_code == 200


def test_sales_representative_cannot_use_owner_only_dependency(
    db, make_user, make_workspace
):
    workspace, _, owner = make_workspace(name="Alpha", slug="alpha")
    sales = make_user(email="sales@example.com")
    membership = add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
        actor_user_id=owner.id,
    )
    access = WorkspaceAccess(workspace=workspace, membership=membership)

    with pytest.raises(HTTPException) as exc:
        require_workspace_owner(access)

    assert exc.value.status_code == 403
    assert role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.PROSPECTS_MANAGE
    )
    assert not role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE,
        Permission.WORKSPACE_TRANSFER_OWNERSHIP,
    )
