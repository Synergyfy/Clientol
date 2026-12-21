import pytest
from sqlalchemy import func, select

import app.services.workspace as workspace_service
from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    MembershipStatus,
    WorkspaceRole,
)
from app.models.workspace import Workspace, WorkspaceMembership
from app.services.errors import WorkspaceSlugConflict
from app.services.workspace import (
    change_membership_role,
    create_workspace,
    suspend_membership,
    suspend_workspace,
)


def test_create_workspace_creates_initial_owner_and_audit(db, make_user):
    user = make_user()
    workspace, membership = create_workspace(
        db,
        user=user,
        name="Alpha Workspace",
        slug="alpha-workspace",
    )

    assert workspace.slug == "alpha-workspace"
    assert membership.role == WorkspaceRole.OWNER
    assert membership.status == MembershipStatus.ACTIVE
    assert membership.user_id == user.id
    assert membership.workspace_id == workspace.id

    event_types = set(
        db.scalars(
            select(AuditEvent.event_type).where(
                AuditEvent.workspace_id == workspace.id
            )
        ).all()
    )
    assert AuditEventType.WORKSPACE_CREATED.value in event_types
    assert AuditEventType.MEMBERSHIP_CREATED.value in event_types


def test_generated_slug_handles_short_name(db, make_user):
    user = make_user()
    workspace, _ = create_workspace(db, user=user, name="A")

    assert workspace.slug == "a"


def test_explicit_duplicate_slug_is_rejected(db, make_user):
    user = make_user()
    create_workspace(db, user=user, name="First", slug="shared-slug")

    with pytest.raises(WorkspaceSlugConflict):
        create_workspace(db, user=user, name="Second", slug="shared-slug")


def test_workspace_creation_rolls_back_if_membership_fails(
    db, make_user, monkeypatch
):
    user = make_user()

    class BrokenMembership:
        def __init__(self, *args, **kwargs):
            raise RuntimeError("membership construction failed")

    monkeypatch.setattr(workspace_service, "WorkspaceMembership", BrokenMembership)

    with pytest.raises(RuntimeError):
        create_workspace(
            db,
            user=user,
            name="Will Roll Back",
            slug="will-roll-back",
        )

    db.expire_all()
    assert db.scalar(select(func.count()).select_from(Workspace)) == 0
    assert db.scalar(select(func.count()).select_from(WorkspaceMembership)) == 0
    assert db.scalar(select(func.count()).select_from(AuditEvent)) == 0


def test_api_workspace_flow(client, make_user, authenticate_as):
    user = make_user(email="owner@example.com", display_name="Owner")
    authenticate_as(user)

    me = client.get("/api/v1/me")
    assert me.status_code == 200

    created = client.post(
        "/api/v1/workspaces",
        json={"name": "Clientol Sales", "slug": "clientol-sales"},
    )
    assert created.status_code == 201
    workspace_id = created.json()["id"]
    assert created.json()["role"] == "owner"

    listed = client.get("/api/v1/workspaces")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [workspace_id]

    detail = client.get(f"/api/v1/workspaces/{workspace_id}")
    assert detail.status_code == 200
    assert detail.json()["slug"] == "clientol-sales"

    members = client.get(f"/api/v1/workspaces/{workspace_id}/members")
    assert members.status_code == 200
    assert members.json()[0]["user_id"] == str(user.id)
    assert members.json()[0]["role"] == "owner"


def test_client_supplied_role_or_user_id_is_rejected(
    client, db, make_user, authenticate_as
):
    user = make_user()
    authenticate_as(user)

    response = client.post(
        "/api/v1/workspaces",
        json={
            "name": "Should Fail",
            "role": "owner",
            "user_id": str(user.id),
        },
    )

    assert response.status_code == 422
    assert db.scalar(select(func.count()).select_from(Workspace)) == 0


def test_workspace_listing_excludes_suspended_membership_and_workspace(
    client, db, make_user, authenticate_as
):
    user = make_user()
    active_workspace, _ = create_workspace(
        db, user=user, name="Active", slug="active"
    )
    suspended_membership_workspace, suspended_membership = create_workspace(
        db, user=user, name="Suspended Member", slug="suspended-member"
    )
    suspended_workspace, _ = create_workspace(
        db, user=user, name="Suspended Workspace", slug="suspended-workspace"
    )

    suspend_membership(
        db,
        membership=suspended_membership,
        actor_user_id=user.id,
    )
    suspend_workspace(
        db,
        workspace=suspended_workspace,
        actor_user_id=user.id,
    )
    authenticate_as(user)

    response = client.get("/api/v1/workspaces")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [str(active_workspace.id)]


def test_security_events_are_audited(db, make_user):
    user = make_user()
    workspace, membership = create_workspace(
        db, user=user, name="Audited", slug="audited"
    )

    change_membership_role(
        db,
        membership=membership,
        new_role=WorkspaceRole.ADMIN,
        actor_user_id=user.id,
    )
    suspend_membership(db, membership=membership, actor_user_id=user.id)
    suspend_workspace(db, workspace=workspace, actor_user_id=user.id)

    event_types = set(
        db.scalars(
            select(AuditEvent.event_type).where(
                AuditEvent.workspace_id == workspace.id
            )
        ).all()
    )
    assert {
        AuditEventType.MEMBERSHIP_ROLE_CHANGED.value,
        AuditEventType.MEMBERSHIP_SUSPENDED.value,
        AuditEventType.WORKSPACE_SUSPENDED.value,
    }.issubset(event_types)


def test_suspended_workspace_is_inaccessible(
    client, db, make_user, authenticate_as
):
    user = make_user()
    workspace, _ = create_workspace(db, user=user, name="Paused", slug="paused")
    suspend_workspace(db, workspace=workspace, actor_user_id=user.id)
    authenticate_as(user)

    response = client.get(f"/api/v1/workspaces/{workspace.id}")

    assert response.status_code == 404


def test_suspended_membership_is_inaccessible(
    client, db, make_user, authenticate_as
):
    user = make_user()
    workspace, membership = create_workspace(
        db, user=user, name="Member Paused", slug="member-paused"
    )
    suspend_membership(db, membership=membership, actor_user_id=user.id)
    authenticate_as(user)

    response = client.get(f"/api/v1/workspaces/{workspace.id}")

    assert response.status_code == 404


def test_unauthenticated_workspace_requests_are_rejected(client):
    assert client.get("/api/v1/workspaces").status_code == 401
    assert client.post("/api/v1/workspaces", json={"name": "No Auth"}).status_code == 401
