from __future__ import annotations

import uuid

from app.models.conversation import Conversation
from app.models.enums import (
    ConversationAssociationStatus,
    ConversationStatus,
    LeadStatus,
    WorkspaceRole,
)
from app.models.intelligence import Contact, Organisation
from app.models.lead import WorkspaceLead
from app.services.workspace import add_membership


def _base_url(workspace_id: uuid.UUID, opp_id: uuid.UUID | None = None, suffix: str = "") -> str:
    url = f"/api/v1/workspaces/{workspace_id}/opportunities"
    if opp_id is not None:
        url += f"/{opp_id}"
    return url + suffix


def _seed_entities(db, workspace_id: uuid.UUID):
    org = Organisation(
        owner_workspace_id=workspace_id,
        name="FinScale Ltd",
        normalized_name="finscale ltd",
        normalized_domain="finscale.io",
        country="GB",
    )
    contact = Contact(
        owner_workspace_id=workspace_id,
        full_name="Elena Rostova",
        normalized_name="elena rostova",
        email="elena@finscale.io",
        normalized_email="elena@finscale.io",
    )
    db.add_all([org, contact])
    db.flush()

    lead = WorkspaceLead(
        workspace_id=workspace_id,
        organisation_id=org.id,
        contact_id=contact.id,
        display_name="FinScale — Elena Rostova",
        status=LeadStatus.QUALIFIED,
    )
    conversation = Conversation(
        workspace_id=workspace_id,
        organisation_id=org.id,
        contact_id=contact.id,
        subject="Q2 RevOps Advisory",
        status=ConversationStatus.REPLIED,
        association_status=ConversationAssociationStatus.LINKED,
    )
    db.add_all([lead, conversation])
    db.commit()
    db.refresh(org)
    db.refresh(contact)
    db.refresh(lead)
    db.refresh(conversation)
    return org, contact, lead, conversation


def test_create_opportunity_from_lead_and_confirm_qualification(
    client, db, make_workspace, authenticate_as
):
    workspace, membership, owner = make_workspace()
    org, contact, lead, _ = _seed_entities(db, workspace.id)
    authenticate_as(owner)

    # Default creation starts as OPEN (requires human qualification confirmation)
    resp = client.post(
        _base_url(workspace.id),
        json={
            "title": "FinScale RevOps Implementation",
            "workspace_lead_id": str(lead.id),
            "estimated_value": "24000.00",
            "currency": "usd",
        },
    )
    assert resp.status_code == 201, resp.text
    opp = resp.json()
    assert opp["status"] == "open"
    assert opp["stage"] == "discovery"
    assert opp["organisation_id"] == str(org.id)
    assert opp["contact_id"] == str(contact.id)
    assert opp["currency"] == "USD"
    assert opp["qualified_at"] is None
    assert opp["confirmed_by_membership_id"] is None
    assert opp["created_by_membership_id"] == str(membership.id)

    # Confirm qualification
    qual_resp = client.post(
        _base_url(workspace.id, uuid.UUID(opp["id"]), "/qualify"),
        json={"qualification_reason": "Budget confirmed for Q2 rollout."},
    )
    assert qual_resp.status_code == 200, qual_resp.text
    qualified = qual_resp.json()
    assert qualified["status"] == "qualified"
    assert qualified["stage"] == "needs_assessment"
    assert qualified["qualified_at"] is not None
    assert qualified["confirmed_by_membership_id"] == str(membership.id)
    assert qualified["qualification_reason"] == "Budget confirmed for Q2 rollout."

    # Audit history records creation and qualification
    hist_resp = client.get(_base_url(workspace.id, uuid.UUID(opp["id"]), "/history"))
    assert hist_resp.status_code == 200
    events = [e["event_type"] for e in hist_resp.json()]
    assert events == ["opportunity_created", "opportunity_qualified"]


def test_create_opportunity_from_conversation_and_duplicate_protection(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace()
    _, _, _, conversation = _seed_entities(db, workspace.id)
    authenticate_as(owner)

    resp1 = client.post(
        _base_url(workspace.id),
        json={
            "title": "FinScale Conversation Deal",
            "source_conversation_id": str(conversation.id),
            "confirm_qualified": True,
            "qualification_reason": "Prospect requested proposal on call.",
        },
    )
    assert resp1.status_code == 201, resp1.text
    assert resp1.json()["status"] == "qualified"
    assert resp1.json()["source_conversation_id"] == str(conversation.id)

    # Duplicate active opportunity from the same conversation is blocked
    resp2 = client.post(
        _base_url(workspace.id),
        json={
            "title": "FinScale Conversation Deal Duplicate",
            "source_conversation_id": str(conversation.id),
        },
    )
    assert resp2.status_code == 409
    assert resp2.json()["detail"]["code"] == "opportunity_duplicate"


def test_lead_duplicate_protection_and_allow_duplicate_distinct_engagement(
    client, db, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace()
    _, _, lead, _ = _seed_entities(db, workspace.id)
    authenticate_as(owner)

    resp1 = client.post(
        _base_url(workspace.id),
        json={"title": "Engagement 1", "workspace_lead_id": str(lead.id)},
    )
    assert resp1.status_code == 201

    resp_dup = client.post(
        _base_url(workspace.id),
        json={"title": "Engagement 1 Accidental Retry", "workspace_lead_id": str(lead.id)},
    )
    assert resp_dup.status_code == 409

    # Distinct engagement explicitly allowed
    resp2 = client.post(
        _base_url(workspace.id),
        json={
            "title": "Engagement 2 — Separate Retainer",
            "workspace_lead_id": str(lead.id),
            "allow_duplicate": True,
        },
    )
    assert resp2.status_code == 201


def test_workspace_isolation_and_related_record_ownership(
    client, db, make_workspace, make_user, authenticate_as
):
    ws_a, _, owner_a = make_workspace(name="Workspace A")
    user_b = make_user(email="ownerb@example.com")
    ws_b, _, _ = make_workspace(user=user_b, name="Workspace B")

    org_b, contact_b, lead_b, conv_b = _seed_entities(db, ws_b.id)
    authenticate_as(owner_a)

    # Cross-workspace lead/org/contact/conversation rejected with 422
    for payload in (
        {"title": "Cross Lead", "workspace_lead_id": str(lead_b.id)},
        {"title": "Cross Conv", "source_conversation_id": str(conv_b.id)},
        {"title": "Cross Org", "organisation_id": str(org_b.id)},
        {"title": "Cross Contact", "contact_id": str(contact_b.id)},
    ):
        resp = client.post(_base_url(ws_a.id), json=payload)
        assert resp.status_code == 422, resp.text

    # Owner A cannot list or read Workspace B opportunities
    assert client.get(_base_url(ws_b.id)).status_code == 403


def test_lifecycle_transitions_won_lost_disqualify_and_reopen(
    client, db, make_workspace, authenticate_as
):
    workspace, membership, owner = make_workspace()
    _, _, lead, _ = _seed_entities(db, workspace.id)
    authenticate_as(owner)

    create_resp = client.post(
        _base_url(workspace.id),
        json={"title": "Lifecycle Deal", "workspace_lead_id": str(lead.id)},
    )
    opp_id = uuid.UUID(create_resp.json()["id"])

    # Cannot jump directly to closed stage via stage endpoint
    bad_stage = client.post(
        _base_url(workspace.id, opp_id, "/stage"),
        json={"stage": "closed"},
    )
    assert bad_stage.status_code == 409

    # Valid stage change
    stage_resp = client.post(
        _base_url(workspace.id, opp_id, "/stage"),
        json={"stage": "proposal", "reason": "Sent SOW"},
    )
    assert stage_resp.status_code == 200
    assert stage_resp.json()["stage"] == "proposal"

    # Mark Won sets won_at, closed_at, closed_by_membership_id, stage=closed
    won_resp = client.post(
        _base_url(workspace.id, opp_id, "/won"),
        json={"outcome_reason": "Signed MSA"},
    )
    assert won_resp.status_code == 200
    won = won_resp.json()
    assert won["status"] == "won"
    assert won["stage"] == "closed"
    assert won["won_at"] is not None
    assert won["lost_at"] is None
    assert won["closed_at"] is not None
    assert won["closed_by_membership_id"] == str(membership.id)

    # Cannot edit or mark lost once closed
    assert (
        client.patch(
            _base_url(workspace.id, opp_id),
            json={"title": "Edited Closed"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            _base_url(workspace.id, opp_id, "/lost"),
            json={"outcome_reason": "Contradictory"},
        ).status_code
        == 409
    )

    # Reopen restores active status and clears terminal timestamps
    reopen_resp = client.post(
        _base_url(workspace.id, opp_id, "/reopen"),
        json={"reason": "Customer requested scope revision", "stage": "negotiation"},
    )
    assert reopen_resp.status_code == 200
    reopened = reopen_resp.json()
    assert reopened["status"] == "qualified"
    assert reopened["stage"] == "negotiation"
    assert reopened["won_at"] is None
    assert reopened["closed_at"] is None

    # Mark Lost
    lost_resp = client.post(
        _base_url(workspace.id, opp_id, "/lost"),
        json={"outcome_reason": "Budget frozen"},
    )
    assert lost_resp.status_code == 200
    lost = lost_resp.json()
    assert lost["status"] == "lost"
    assert lost["stage"] == "closed"
    assert lost["lost_at"] is not None
    assert lost["won_at"] is None
    assert lost["closed_at"] is not None

    # Audit history captures full sequence
    hist = client.get(_base_url(workspace.id, opp_id, "/history")).json()
    assert [e["event_type"] for e in hist] == [
        "opportunity_created",
        "opportunity_stage_changed",
        "opportunity_won",
        "opportunity_reopened",
        "opportunity_lost",
    ]


def test_permission_boundaries(
    client, db, make_workspace, make_user, authenticate_as
):
    workspace, _, owner = make_workspace()
    org, _, lead, _ = _seed_entities(db, workspace.id)

    viewer = make_user(email="viewer@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=viewer,
        role=WorkspaceRole.VIEWER,
        invited_by=owner,
    )
    campaign_mgr = make_user(email="cm@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=campaign_mgr,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
        invited_by=owner,
    )
    sales_rep = make_user(email="rep@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales_rep,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
        invited_by=owner,
    )
    db.commit()

    # Viewer cannot read or create
    authenticate_as(viewer)
    assert client.get(_base_url(workspace.id)).status_code == 403
    assert (
        client.post(
            _base_url(workspace.id),
            json={"title": "Blocked", "organisation_id": str(org.id)},
        ).status_code
        == 403
    )

    # Campaign manager can read, but cannot create
    authenticate_as(campaign_mgr)
    assert client.get(_base_url(workspace.id)).status_code == 200
    assert (
        client.post(
            _base_url(workspace.id),
            json={"title": "Blocked", "organisation_id": str(org.id)},
        ).status_code
        == 403
    )

    # Sales rep can create, qualify, and close
    authenticate_as(sales_rep)
    created = client.post(
        _base_url(workspace.id),
        json={"title": "Rep Deal", "workspace_lead_id": str(lead.id)},
    )
    assert created.status_code == 201
    opp_id = uuid.UUID(created.json()["id"])
    assert (
        client.post(
            _base_url(workspace.id, opp_id, "/qualify"),
            json={"qualification_reason": "Qualified by rep"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            _base_url(workspace.id, opp_id, "/disqualify"),
            json={"outcome_reason": "No fit"},
        ).status_code
        == 200
    )
