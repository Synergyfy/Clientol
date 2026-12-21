import uuid

from sqlalchemy import func, select

from app.models.audit import AuditEvent
from app.models.enums import (
    AuditEventType,
    CampaignApprovalStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    WorkspaceRole,
)
from app.models.outreach import CampaignApproval, OutreachCampaign
from app.services.workspace import add_membership


def _campaign_path(workspace_id, campaign_id=None):
    base = f"/api/v1/workspaces/{workspace_id}/campaigns"
    return base if campaign_id is None else f"{base}/{campaign_id}"


def _create_campaign(client, workspace_id, name="Q1 Outreach"):
    response = client.post(
        _campaign_path(workspace_id),
        json={"name": name, "description": "Prepared campaign"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_contact(
    client,
    workspace_id,
    *,
    email="person@example.com",
    name="Person Example",
    verification="verified",
):
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/contacts",
        json={
            "full_name": name,
            "email": email,
            "email_verification_status": verification,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _add_recipient(client, workspace_id, campaign_id, contact_id, lead_id=None):
    return client.post(
        _campaign_path(workspace_id, campaign_id) + "/recipients",
        json={
            "contact_id": contact_id,
            "workspace_lead_id": lead_id,
        },
    )


def _put_draft(
    client,
    workspace_id,
    campaign_id,
    recipient_id,
    *,
    subject="Hello",
    body="A short message.",
):
    return client.put(
        _campaign_path(workspace_id, campaign_id)
        + f"/recipients/{recipient_id}/message-draft",
        json={
            "subject": subject,
            "body": body,
            "body_format": "plain_text",
            "status": "ready",
        },
    )


def _prepare_and_submit(client, workspace_id, campaign_id, contact_id):
    recipient = _add_recipient(client, workspace_id, campaign_id, contact_id)
    assert recipient.status_code == 201, recipient.text
    recipient_id = recipient.json()["id"]
    draft = _put_draft(client, workspace_id, campaign_id, recipient_id)
    assert draft.status_code == 200, draft.text
    submitted = client.post(
        _campaign_path(workspace_id, campaign_id) + "/submit-review"
    )
    assert submitted.status_code == 200, submitted.text
    return submitted.json(), recipient_id


def test_campaign_creation_listing_and_workspace_isolation(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach A", slug="outreach-a"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Outreach B",
        slug="outreach-b",
        user=make_user(email="outreach-owner-b@example.com"),
    )
    authenticate_as(owner)
    created = _create_campaign(client, workspace.id)

    listed = client.get(_campaign_path(workspace.id))
    assert listed.status_code == 200
    assert listed.headers["X-Total-Count"] == "1"
    assert listed.json()[0]["id"] == created["id"]

    detail = client.get(_campaign_path(workspace.id, created["id"]))
    assert detail.status_code == 200
    assert detail.json()["status"] == "draft"
    assert detail.json()["channel"] == "email"
    assert detail.json()["revision"] >= 1

    authenticate_as(other_owner)
    assert client.get(_campaign_path(other_workspace.id)).json() == []
    assert (
        client.get(_campaign_path(other_workspace.id, created["id"])).status_code
        == 404
    )
    assert (
        client.patch(
            _campaign_path(other_workspace.id, created["id"]),
            json={"name": "Hijacked"},
        ).status_code
        == 404
    )


def test_campaign_submission_requires_recipients_and_message_drafts(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Outreach Submit", slug="outreach-submit"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)

    empty = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert empty.status_code == 422
    assert empty.json()["error"]["code"] == "campaign_validation_error"

    recipient = _add_recipient(
        client, workspace.id, campaign["id"], contact["id"]
    )
    assert recipient.status_code == 201, recipient.text
    assert recipient.json()["status"] == "approved"

    missing_draft = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert missing_draft.status_code == 422
    assert "message draft" in missing_draft.json()["error"]["message"].lower()

    draft = _put_draft(
        client,
        workspace.id,
        campaign["id"],
        recipient.json()["id"],
    )
    assert draft.status_code == 200, draft.text

    submitted = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["status"] == "in_review"
    assert submitted.json()["submitted_at"]


def test_creator_cannot_self_approve_and_approval_permission_is_enforced(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Approval", slug="outreach-approval"
    )
    admin_user = make_user(email="outreach-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    campaign_manager = make_user(email="outreach-manager@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=campaign_manager,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    submitted, _ = _prepare_and_submit(
        client, workspace.id, campaign["id"], contact["id"]
    )
    assert submitted["status"] == "in_review"

    self_approval = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "self"},
    )
    assert self_approval.status_code == 409
    assert "creator" in self_approval.json()["error"]["message"].lower()

    authenticate_as(campaign_manager)
    forbidden = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={},
    )
    assert forbidden.status_code == 403

    authenticate_as(admin_user)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "Approved after review"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"
    approval = approved.json()["latest_approval"]
    assert approval["status"] == "approved"
    assert approval["campaign_revision"] == approved.json()["revision"]

    history = client.get(
        _campaign_path(workspace.id, campaign["id"]) + "/approvals"
    )
    assert history.status_code == 200
    assert len(history.json()) == 1


def test_material_change_invalidates_approval_and_requires_new_revision(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Invalidate", slug="outreach-invalidate"
    )
    admin_user = make_user(email="outreach-invalidate-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    submitted, recipient_id = _prepare_and_submit(
        client, workspace.id, campaign["id"], contact["id"]
    )
    approved_revision = submitted["revision"]

    authenticate_as(admin_user)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "ok"},
    )
    assert approved.status_code == 200, approved.text

    authenticate_as(owner)
    changed = client.patch(
        _campaign_path(workspace.id, campaign["id"]),
        json={"name": "Materially changed campaign"},
    )
    assert changed.status_code == 200, changed.text
    body = changed.json()
    assert body["status"] == "draft"
    assert body["revision"] == approved_revision + 1
    assert body["approved_at"] is None
    assert body["latest_approval"]["status"] == "invalidated"

    history = client.get(
        _campaign_path(workspace.id, campaign["id"]) + "/approvals"
    )
    assert history.json()[0]["status"] == "invalidated"
    assert history.json()[0]["invalidated_at"]


def test_recipient_eligibility_missing_unverified_suppressed_and_duplicate(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Outreach Eligibility", slug="outreach-eligibility"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)

    no_email = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json={"full_name": "No Email"},
    )
    assert no_email.status_code == 201
    missing = _add_recipient(
        client,
        workspace.id,
        campaign["id"],
        no_email.json()["id"],
    )
    assert missing.status_code == 422
    assert "no usable email" in missing.json()["error"]["message"].lower()

    unverified = _create_contact(
        client,
        workspace.id,
        email="unverified@example.com",
        name="Unverified Person",
        verification="unverified",
    )
    pending = _add_recipient(
        client, workspace.id, campaign["id"], unverified["id"]
    )
    assert pending.status_code == 201, pending.text
    assert pending.json()["status"] == "pending_review"
    assert pending.json()["consent_status"] == "not_recorded"

    duplicate = _add_recipient(
        client, workspace.id, campaign["id"], unverified["id"]
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "campaign_recipient_conflict"

    reviewed = client.post(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{pending.json()['id']}/review",
        json={"status": "approved"},
    )
    assert reviewed.status_code == 200, reviewed.text
    assert reviewed.json()["status"] == "approved"

    suppressed_contact = _create_contact(
        client,
        workspace.id,
        email="suppressed@example.com",
        name="Suppressed Person",
    )
    suppression = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={
            "email": "suppressed@example.com",
            "reason": "Customer opted out",
        },
    )
    assert suppression.status_code == 201, suppression.text
    excluded = _add_recipient(
        client, workspace.id, campaign["id"], suppressed_contact["id"]
    )
    assert excluded.status_code == 201, excluded.text
    assert excluded.json()["status"] == "excluded"
    assert "suppressed" in (excluded.json()["exclusion_reason"] or "").lower()

    eligibility = client.get(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{excluded.json()['id']}/eligibility"
    )
    assert eligibility.status_code == 200
    assert eligibility.json()["suppressed"] is True
    assert eligibility.json()["eligible"] is False

    risky = _create_contact(
        client,
        workspace.id,
        email="risky@example.com",
        name="Risky Person",
        verification="risky",
    )
    risky_recipient = _add_recipient(
        client, workspace.id, campaign["id"], risky["id"]
    )
    assert risky_recipient.status_code == 201
    assert risky_recipient.json()["status"] == "excluded"
    assert "email_risky" in (risky_recipient.json()["exclusion_reason"] or "")


def test_cross_workspace_contact_and_lead_references_are_rejected(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Tenant A", slug="outreach-tenant-a"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Outreach Tenant B",
        slug="outreach-tenant-b",
        user=make_user(email="outreach-tenant-b@example.com"),
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)

    authenticate_as(other_owner)
    other_contact = _create_contact(
        client,
        other_workspace.id,
        email="other-tenant@example.com",
    )
    authenticate_as(owner)
    cross_contact = _add_recipient(
        client,
        workspace.id,
        campaign["id"],
        other_contact["id"],
    )
    assert cross_contact.status_code == 422
    assert "workspace" in cross_contact.json()["error"]["message"].lower()

    missing_lead = _add_recipient(
        client,
        workspace.id,
        campaign["id"],
        _create_contact(
            client,
            workspace.id,
            email="valid-contact@example.com",
        )["id"],
        lead_id=str(uuid.uuid4()),
    )
    assert missing_lead.status_code == 422
    assert "lead" in missing_lead.json()["error"]["message"].lower()


def test_pending_recipients_block_submission_and_can_be_excluded(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Outreach Pending", slug="outreach-pending"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(
        client,
        workspace.id,
        email="unknown-status@example.com",
        verification="unknown",
    )
    recipient = _add_recipient(
        client, workspace.id, campaign["id"], contact["id"]
    )
    assert recipient.status_code == 201
    assert recipient.json()["status"] == "pending_review"

    blocked = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert blocked.status_code == 422
    assert "pending recipients" in blocked.json()["error"]["message"].lower()

    excluded = client.post(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{recipient.json()['id']}/review",
        json={"status": "excluded", "reason": "No permission to contact"},
    )
    assert excluded.status_code == 200
    assert excluded.json()["status"] == "excluded"

    still_empty = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert still_empty.status_code == 422
    assert "approved recipient" in still_empty.json()["error"]["message"].lower()


def test_message_draft_editing_removal_and_invalid_transitions(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Outreach Drafts", slug="outreach-drafts"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    recipient = _add_recipient(
        client, workspace.id, campaign["id"], contact["id"]
    )
    assert recipient.status_code == 201
    recipient_id = recipient.json()["id"]

    empty_draft = _put_draft(
        client,
        workspace.id,
        campaign["id"],
        recipient_id,
        subject="",
        body="",
    )
    assert empty_draft.status_code == 200
    invalid = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert invalid.status_code == 422

    updated = _put_draft(
        client,
        workspace.id,
        campaign["id"],
        recipient_id,
        subject="Updated subject",
        body="Updated body",
    )
    assert updated.status_code == 200
    assert updated.json()["subject"] == "Updated subject"

    approve_draft = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={},
    )
    assert approve_draft.status_code == 409

    pause_draft = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/pause"
    )
    assert pause_draft.status_code == 409

    removed = client.delete(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{recipient_id}"
    )
    assert removed.status_code == 204
    recipients = client.get(
        _campaign_path(workspace.id, campaign["id"]) + "/recipients"
    )
    assert recipients.json() == []

    cancelled = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/cancel"
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    again = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/cancel"
    )
    assert again.status_code == 409


def test_rejection_returns_campaign_to_draft_with_new_revision(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Reject", slug="outreach-reject"
    )
    admin_user = make_user(email="outreach-reject-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    submitted, _ = _prepare_and_submit(
        client, workspace.id, campaign["id"], contact["id"]
    )

    authenticate_as(admin_user)
    rejected = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/reject",
        json={"comment": "Please revise"},
    )
    assert rejected.status_code == 200, rejected.text
    body = rejected.json()
    assert body["status"] == "draft"
    assert body["revision"] == submitted["revision"] + 1
    assert body["latest_approval"]["status"] == "rejected"
    assert body["submitted_at"] is None


def test_suppression_after_preparation_blocks_approval(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Suppression Gate", slug="outreach-suppression-gate"
    )
    admin_user = make_user(email="outreach-gate-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    _prepare_and_submit(client, workspace.id, campaign["id"], contact["id"])

    suppression = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={"email": contact["email"], "reason": "Opted out after review"},
    )
    assert suppression.status_code == 201

    authenticate_as(admin_user)
    blocked = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "attempt"},
    )
    assert blocked.status_code == 422
    assert "no longer eligible" in blocked.json()["error"]["message"].lower()
    assert "suppressed" in blocked.json()["error"]["message"].lower()


def test_audit_events_and_no_send_or_schedule_endpoints(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Audit", slug="outreach-audit"
    )
    admin_user = make_user(email="outreach-audit-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    submitted, recipient_id = _prepare_and_submit(
        client, workspace.id, campaign["id"], contact["id"]
    )
    authenticate_as(admin_user)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "approved"},
    )
    assert approved.status_code == 200
    authenticate_as(owner)
    changed = client.patch(
        _campaign_path(workspace.id, campaign["id"]),
        json={"description": "changed"},
    )
    assert changed.status_code == 200

    events = set(
        db.scalars(
            select(AuditEvent.event_type).where(
                AuditEvent.workspace_id == workspace.id
            )
        ).all()
    )
    expected = {
        AuditEventType.CAMPAIGN_CREATED.value,
        AuditEventType.CAMPAIGN_RECIPIENT_ADDED.value,
        AuditEventType.CAMPAIGN_MESSAGE_DRAFT_SAVED.value,
        AuditEventType.CAMPAIGN_SUBMITTED.value,
        AuditEventType.CAMPAIGN_APPROVED.value,
        AuditEventType.CAMPAIGN_APPROVAL_INVALIDATED.value,
        AuditEventType.CAMPAIGN_UPDATED.value,
    }
    assert expected <= events

    assert (
        client.post(
            _campaign_path(workspace.id, campaign["id"]) + "/send"
        ).status_code
        == 404
    )
    assert (
        client.post(
            _campaign_path(workspace.id, campaign["id"]) + "/schedule"
        ).status_code
        == 404
    )


def test_suppression_is_workspace_scoped_and_duplicate_safe(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Suppression A", slug="outreach-suppression-a"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Outreach Suppression B",
        slug="outreach-suppression-b",
        user=make_user(email="outreach-suppression-b@example.com"),
    )
    authenticate_as(owner)
    created = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={"email": "optout@example.com", "reason": "Opted out"},
    )
    assert created.status_code == 201
    duplicate = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={"email": "OPTOUT@example.com", "reason": "Again"},
    )
    assert duplicate.status_code == 409

    authenticate_as(other_owner)
    assert (
        client.get(
            f"/api/v1/workspaces/{other_workspace.id}/outreach-suppressions"
        ).json()
        == []
    )
    assert (
        client.delete(
            f"/api/v1/workspaces/{other_workspace.id}/outreach-suppressions/"
            f"{created.json()['id']}"
        ).status_code
        == 404
    )

    authenticate_as(owner)
    deleted = client.delete(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions/"
        f"{created.json()['id']}"
    )
    assert deleted.status_code == 204
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/outreach-suppressions"
        ).json()
        == []
    )


def test_campaign_counts_and_approval_history_are_consistent(
    client, db, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Outreach Counts", slug="outreach-counts"
    )
    admin_user = make_user(email="outreach-counts-admin@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=admin_user,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    submitted, recipient_id = _prepare_and_submit(
        client, workspace.id, campaign["id"], contact["id"]
    )
    detail = client.get(_campaign_path(workspace.id, campaign["id"]))
    assert detail.json()["recipient_count"] == 1
    assert detail.json()["approved_recipient_count"] == 1
    assert detail.json()["message_draft_count"] == 1

    authenticate_as(admin_user)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={},
    )
    assert approved.status_code == 200
    assert _count(db, CampaignApproval) == 1

    authenticate_as(owner)
    changed = client.patch(
        _campaign_path(workspace.id, campaign["id"]),
        json={"name": "Changed after approval"},
    )
    assert changed.status_code == 200
    approvals = client.get(
        _campaign_path(workspace.id, campaign["id"]) + "/approvals"
    ).json()
    assert approvals[0]["status"] == "invalidated"
    campaign_record = db.scalar(
        select(OutreachCampaign).where(OutreachCampaign.id == uuid.UUID(campaign["id"]))
    )
    assert campaign_record is not None
    assert campaign_record.status == CampaignStatus.DRAFT


def _count(db, model) -> int:
    return db.scalar(select(func.count()).select_from(model))
