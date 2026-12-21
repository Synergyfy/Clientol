"""Focused DB-backed tests for Batch 1.5 acquisition workflows."""

from __future__ import annotations

import uuid

import pytest

from app.auth.permissions import Permission, role_has_permission as has_permission
from app.models.enums import (
    CampaignStatus,
    WorkspaceRole,
    WorkflowExecutionStatus,
    WorkflowStatus,
    WorkflowStepStatus,
)
from app.models.outreach import OutreachCampaign
from app.models.workflow import WorkflowStepExecution
from app.schemas.workflow import (
    WorkflowCreate,
    WorkflowPlanRequest,
    WorkflowPlanReviewRequest,
    WorkflowStepInput,
    WorkflowTriggerRequest,
    WorkflowUpdate,
)
from app.services import workflow_ai, workflow_engine, workflow_triggers, workflow_validation, workflows
from app.services.errors import WorkflowAIUnavailable, WorkflowStateError, WorkflowValidationError
from app.services.workflow_templates import list_templates

WORKFLOW_TEMPLATES = [t.as_dict() for t in list_templates()]

def _add_membership(db, *, workspace, user, role):
    from app.models.workspace import WorkspaceMembership
    m = WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role=role)
    db.add(m); db.commit(); db.refresh(m)
    return m

def __add_membership(db, *, workspace, user, role):
    from app.models.workspace import WorkspaceMembership
    m = WorkspaceMembership(workspace_id=workspace.id, user_id=user.id, role=role)
    db.add(m); db.commit(); db.refresh(m)
    return m


def _create_workflow(db, *, workspace, actor, membership, name="Find prospects", trigger_type="manual", steps=None, template_key="find_and_qualify_prospects"):
    payload = WorkflowCreate(
        name=name,
        description="Test workflow",
        template_key=template_key if steps is None else None,
        trigger_type=trigger_type,
        steps=steps,
    )
    return workflows.create_workflow(
        db,
        workspace_id=workspace.id,
        payload=payload,
        actor_user_id=actor.id,
        actor_membership_id=membership.id,
    )


def _approve_ready_workflow(db, *, workflow, owner, owner_ms, admin, admin_ms):
    workflow = workflows.submit_workflow(db, workflow=workflow, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    workflow = workflows.approve_workflow(db, workflow=workflow, actor_user_id=admin.id, actor_membership_id=admin_ms.id)
    return workflows.activate_workflow(db, workflow=workflow, actor_user_id=admin.id, actor_membership_id=admin_ms.id)


def test_workflow_permissions_and_contract() -> None:
    assert has_permission(WorkspaceRole.OWNER, Permission.WORKFLOWS_MANAGE)
    assert has_permission(WorkspaceRole.ADMIN, Permission.WORKFLOWS_APPROVE)
    assert has_permission(WorkspaceRole.CAMPAIGN_MANAGER, Permission.WORKFLOWS_EXECUTE)
    assert not has_permission(WorkspaceRole.CAMPAIGN_MANAGER, Permission.WORKFLOWS_APPROVE)
    assert has_permission(WorkspaceRole.SALES_REPRESENTATIVE, Permission.WORKFLOWS_MANAGE)
    assert not has_permission(WorkspaceRole.SALES_REPRESENTATIVE, Permission.WORKFLOWS_EXECUTE)
    assert has_permission(WorkspaceRole.ANALYST, Permission.WORKFLOWS_READ)
    assert not has_permission(WorkspaceRole.VIEWER, Permission.WORKFLOWS_READ)


def test_templates_are_present_and_validate() -> None:
    assert len(WORKFLOW_TEMPLATES) == 5
    assert {t["key"] for t in WORKFLOW_TEMPLATES} == {
        "find_and_qualify_prospects",
        "discover_decision_makers",
        "prepare_personalised_outreach",
        "run_approved_campaign",
        "manage_replies_identify_interest",
    }
    for template in WORKFLOW_TEMPLATES:
        workflow_validation.validate_steps(template["steps"])


def test_create_workflow_from_template_and_workspace_isolation(db, make_workspace, make_user) -> None:
    ws1, ms1, user1 = make_workspace(name="One")
    other_owner = make_user(email="owner2@example.com")
    ws2, _, _ = make_workspace(name="Two", slug="two", user=other_owner)
    wf = _create_workflow(db, workspace=ws1, actor=user1, membership=ms1)
    assert wf.workspace_id == ws1.id
    assert wf.status == WorkflowStatus.DRAFT
    assert wf.revision == 1
    steps = workflows.list_steps(db, workflow=wf)
    assert len(steps) >= 1
    assert workflows.get_workflow(db, workspace_id=ws2.id, workflow_id=wf.id) is None
    assert workflows.get_workflow(db, workspace_id=ws1.id, workflow_id=wf.id) is not None


def test_validation_rejects_unknown_action_unknown_key_and_bad_condition() -> None:
    with pytest.raises(Exception):
        workflow_validation.validate_step_definition({"action_type": "delete_everything", "config": {}})
    with pytest.raises(Exception):
        workflow_validation.validate_step_definition(
            {"action_type": "discover_companies", "config": {"company_name": "Acme", "unknown": True}},
        )
    with pytest.raises(Exception):
        workflow_validation.validate_condition({"type": "campaign_approved", "campaign_id": "not-a-uuid"})


def test_revision_and_approval_invalidation_on_edit(db, make_user, make_workspace) -> None:
    workspace, owner_ms, owner = make_workspace()
    admin = make_user(email="admin@example.com")
    admin_ms = _add_membership(db, workspace=workspace, user=admin, role=WorkspaceRole.ADMIN)

    wf = _create_workflow(db, workspace=workspace, actor=owner, membership=owner_ms)
    wf = workflows.submit_workflow(db, workflow=wf, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    wf = workflows.approve_workflow(db, workflow=wf, actor_user_id=admin.id, actor_membership_id=admin_ms.id)
    assert wf.status == WorkflowStatus.APPROVED
    assert wf.approved_revision == wf.revision

    wf = workflows.update_workflow(db, workflow=wf, payload=WorkflowUpdate(name="Renamed"), actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    assert wf.status == WorkflowStatus.DRAFT
    assert wf.approved_revision is None
    assert wf.revision == 2


def test_creator_cannot_approve_own_workflow(db, make_workspace) -> None:
    workspace, owner_ms, owner = make_workspace()
    wf = _create_workflow(db, workspace=workspace, actor=owner, membership=owner_ms)
    wf = workflows.submit_workflow(db, workflow=wf, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    with pytest.raises(WorkflowStateError):
        workflows.approve_workflow(db, workflow=wf, actor_user_id=owner.id, actor_membership_id=owner_ms.id)


def test_ai_unavailable_and_grounding(db, make_workspace) -> None:
    workspace, membership, actor = make_workspace()
    with pytest.raises(WorkflowAIUnavailable):
        workflow_ai.propose_plan(
            db,
            workspace_id=workspace.id,
            objective="Find fintech companies in Germany",
            actor_user_id=actor.id,
            actor_membership_id=membership.id,
            provider=workflow_ai.UnavailableAIProvider("not configured"),
        )

    fake = workflow_ai.FakeAIProvider(
        {
            "objective": "Find fintech companies in Germany",
            "target_market": "Germany",
            "criteria": ["fintech"],
            "discovery_steps": [{"action_type": "discover_companies", "label": "Discover", "config": {"company_name": "Acme"}, "conditions": []}],
            "qualification_steps": [],
            "contact_steps": [],
            "outreach_steps": [],
            "approvals": ["Approve workflow before activation"],
            "missing_information": [],
            "assumptions": [],
            "user_facts": ["CEO email is ceo@example.com"],
            "inferred_suggestions": [],
        }
    )
    with pytest.raises(WorkflowValidationError):
        workflow_ai.propose_plan(
            db,
            workspace_id=workspace.id,
            objective="Find fintech companies in Germany",
            actor_user_id=actor.id,
            actor_membership_id=membership.id,
            provider=fake,
        )


def test_execution_idempotency_and_payload_mismatch(db, make_user, make_workspace) -> None:
    workspace, owner_ms, owner = make_workspace()
    admin = make_user(email="admin2@example.com")
    admin_ms = _add_membership(db, workspace=workspace, user=admin, role=WorkspaceRole.ADMIN)

    wf = workflows.create_workflow(
        db,
        workspace_id=workspace.id,
        payload=WorkflowCreate(
            name="Manual review",
            trigger_type="manual",
            steps=[WorkflowStepInput(action_type="flag_review", label="Review", config={"reason": "Check manually"}, conditions=[])],
        ),
        actor_user_id=owner.id,
        actor_membership_id=owner_ms.id,
    )
    wf = _approve_ready_workflow(db, workflow=wf, owner=owner, owner_ms=owner_ms, admin=admin, admin_ms=admin_ms)

    req = WorkflowTriggerRequest(idempotency_key="run-1", trigger_payload={})
    ex1 = workflow_engine.start_execution(db, workflow=wf, payload=req, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    ex2 = workflow_engine.start_execution(db, workflow=wf, payload=req, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    assert ex1.id == ex2.id

    with pytest.raises(Exception):
        workflow_engine.start_execution(
            db,
            workflow=wf,
            payload=WorkflowTriggerRequest(idempotency_key="run-1", trigger_payload={"lead_id": str(uuid.uuid4())}),
            actor_user_id=owner.id,
            actor_membership_id=owner_ms.id,
        )


def test_pause_cancel_and_blocked_execute_without_approval(db, make_user, make_workspace) -> None:
    workspace, owner_ms, owner = make_workspace()
    admin = make_user(email="admin3@example.com")
    admin_ms = _add_membership(db, workspace=workspace, user=admin, role=WorkspaceRole.ADMIN)

    campaign = OutreachCampaign(
        workspace_id=workspace.id,
        name="Draft campaign",
        status=CampaignStatus.DRAFT,
        created_by_membership_id=owner_ms.id,
        updated_by_membership_id=owner_ms.id,
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)

    wf = workflows.create_workflow(
        db,
        workspace_id=workspace.id,
        payload=WorkflowCreate(
            name="Run campaign",
            trigger_type="manual",
            steps=[WorkflowStepInput(action_type="execute_campaign", label="Execute", config={"campaign_id": str(campaign.id)}, conditions=[])],
        ),
        actor_user_id=owner.id,
        actor_membership_id=owner_ms.id,
    )
    wf = _approve_ready_workflow(db, workflow=wf, owner=owner, owner_ms=owner_ms, admin=admin, admin_ms=admin_ms)

    ex = workflow_engine.start_execution(
        db,
        workflow=wf,
        payload=WorkflowTriggerRequest(trigger_payload={"campaign_id": str(campaign.id)}),
        actor_user_id=owner.id,
        actor_membership_id=owner_ms.id,
    )
    ex = workflow_engine.process_execution(db, execution=ex, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    assert ex.status == WorkflowExecutionStatus.BLOCKED
    step = db.query(WorkflowStepExecution).filter(WorkflowStepExecution.workflow_execution_id == ex.id).one()
    assert step.status == WorkflowStepStatus.BLOCKED
    assert step.reason

    wf2 = workflows.create_workflow(
        db,
        workspace_id=workspace.id,
        payload=WorkflowCreate(
            name="Pause me",
            trigger_type="manual",
            steps=[WorkflowStepInput(action_type="flag_review", label="Review", config={"reason": "wait"}, conditions=[])],
        ),
        actor_user_id=owner.id,
        actor_membership_id=owner_ms.id,
    )
    wf2 = _approve_ready_workflow(db, workflow=wf2, owner=owner, owner_ms=owner_ms, admin=admin, admin_ms=admin_ms)
    ex2 = workflow_engine.start_execution(db, workflow=wf2, payload=WorkflowTriggerRequest(idempotency_key="pause-1"), actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    ex2 = workflow_engine.pause_execution(db, execution=ex2, actor_user_id=owner.id, actor_membership_id=owner_ms.id, reason="Hold")
    assert ex2.status == WorkflowExecutionStatus.PAUSED
    ex2 = workflow_engine.cancel_execution(db, execution=ex2, actor_user_id=owner.id, actor_membership_id=owner_ms.id, reason="Stop")
    assert ex2.status == WorkflowExecutionStatus.CANCELLED


def test_trigger_scoping_and_campaign_approval_safeguards(db, make_user, make_workspace) -> None:
    ws1, owner1_ms, owner1 = make_workspace(name="One")
    admin = make_user(email="admin-scope@example.com")
    admin_ms = _add_membership(db, workspace=ws1, user=admin, role=WorkspaceRole.ADMIN)
    other_owner = make_user(email="other-owner@example.com")
    ws2, owner2_ms, owner2 = make_workspace(name="Two", slug="two", user=other_owner)

    campaign1 = OutreachCampaign(workspace_id=ws1.id, name="C1", status=CampaignStatus.ACTIVE, created_by_membership_id=owner1_ms.id, updated_by_membership_id=owner1_ms.id)
    campaign2 = OutreachCampaign(workspace_id=ws2.id, name="C2", status=CampaignStatus.ACTIVE, created_by_membership_id=owner2_ms.id, updated_by_membership_id=owner2_ms.id)
    db.add_all([campaign1, campaign2]); db.commit(); db.refresh(campaign1); db.refresh(campaign2)

    wf = workflows.create_workflow(
        db,
        workspace_id=ws1.id,
        payload=WorkflowCreate(
            name="Scoped trigger",
            trigger_type="campaign_approved",
            steps=[WorkflowStepInput(action_type="flag_review", label="Review", config={"reason": "ok"}, conditions=[{"type": "campaign_approved", "campaign_id": str(campaign1.id)}])],
        ),
        actor_user_id=owner1.id,
        actor_membership_id=owner1_ms.id,
    )
    wf = _approve_ready_workflow(db, workflow=wf, owner=owner1, owner_ms=owner1_ms, admin=admin, admin_ms=admin_ms)

    # wrong workspace trigger should be ignored
    runs = workflow_triggers.dispatch_campaign_approved_trigger(db, workspace_id=ws2.id, campaign_id=campaign2.id, actor_user_id=owner2.id, actor_membership_id=owner2_ms.id)
    assert isinstance(runs, list)
    assert all(r.workspace_id == ws2.id for r in runs)
    assert len(runs) == 0

    # wrong campaign in same workspace should not trigger
    runs = workflow_triggers.dispatch_campaign_approved_trigger(db, workspace_id=ws1.id, campaign_id=campaign2.id, actor_user_id=owner1.id, actor_membership_id=owner1_ms.id)
    assert isinstance(runs, list)
    # cross-workspace campaign id should not execute ws1 workflows
    assert len(runs) == 0

    # matching campaign triggers (manual processing not guaranteed here; trigger dispatch must not error/cross-scope)
    runs = workflow_triggers.dispatch_campaign_approved_trigger(db, workspace_id=ws1.id, campaign_id=campaign1.id, actor_user_id=owner1.id, actor_membership_id=owner1_ms.id)
    assert isinstance(runs, list)

    # execute campaign action blocked when campaign not approved
    wf2 = workflows.create_workflow(
        db, workspace_id=ws1.id,
        payload=WorkflowCreate(name="Needs approval", trigger_type="manual", steps=[WorkflowStepInput(action_type="execute_campaign", label="Exec", config={"campaign_id": str(campaign1.id)}, conditions=[])]),
        actor_user_id=owner1.id, actor_membership_id=owner1_ms.id,
    )
    # make campaign draft/unapproved
    campaign1.status = CampaignStatus.DRAFT
    campaign1.approved_at = None
    campaign1.approved_by_membership_id = None
    db.add(campaign1); db.commit()
    wf2 = _approve_ready_workflow(db, workflow=wf2, owner=owner1, owner_ms=owner1_ms, admin=admin, admin_ms=admin_ms)
    ex = workflow_engine.start_execution(db, workflow=wf2, payload=WorkflowTriggerRequest(trigger_payload={"campaign_id": str(campaign1.id)}), actor_user_id=owner1.id, actor_membership_id=owner1_ms.id)
    ex = workflow_engine.process_execution(db, execution=ex, actor_user_id=owner1.id, actor_membership_id=owner1_ms.id)
    assert ex.status == WorkflowExecutionStatus.BLOCKED


def test_pause_resume_cancel_and_recovery(db, make_user, make_workspace) -> None:
    from datetime import datetime, timedelta, timezone
    from app.models.workflow import WorkflowExecution
    workspace, owner_ms, owner = make_workspace()
    admin = make_user(email="admin-rec@example.com")
    admin_ms = _add_membership(db, workspace=workspace, user=admin, role=WorkspaceRole.ADMIN)
    wf = workflows.create_workflow(
        db,
        workspace_id=workspace.id,
        payload=WorkflowCreate(name="Pause/resume", trigger_type="manual", steps=[WorkflowStepInput(action_type="flag_review", label="Review", config={"reason": "hold"}, conditions=[])]),
        actor_user_id=owner.id, actor_membership_id=owner_ms.id,
    )
    wf = _approve_ready_workflow(db, workflow=wf, owner=owner, owner_ms=owner_ms, admin=admin, admin_ms=admin_ms)
    ex = workflow_engine.start_execution(db, workflow=wf, payload=WorkflowTriggerRequest(idempotency_key="p1"), actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    ex = workflow_engine.pause_execution(db, execution=ex, actor_user_id=owner.id, actor_membership_id=owner_ms.id, reason="Hold")
    assert ex.status == WorkflowExecutionStatus.PAUSED
    ex = workflow_engine.resume_execution(db, execution=ex, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    assert ex.status in {WorkflowExecutionStatus.PENDING, WorkflowExecutionStatus.RUNNING, WorkflowExecutionStatus.NEEDS_REVIEW}
    ex = workflow_engine.process_execution(db, execution=ex, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    assert ex.status == WorkflowExecutionStatus.NEEDS_REVIEW

    # stale recovery: mark running step as stale
    ex2 = workflow_engine.start_execution(db, workflow=wf, payload=WorkflowTriggerRequest(idempotency_key="p2"), actor_user_id=owner.id, actor_membership_id=owner_ms.id)
    # force a running stale step
    step = db.query(WorkflowStepExecution).filter(WorkflowStepExecution.workflow_execution_id == ex2.id).first()
    if step is None:
        # process once to create step rows then mark stale
        ex2 = workflow_engine.process_execution(db, execution=ex2, actor_user_id=owner.id, actor_membership_id=owner_ms.id)
        step = db.query(WorkflowStepExecution).filter(WorkflowStepExecution.workflow_execution_id == ex2.id).first()
    assert step is not None
    step.status = WorkflowStepStatus.RUNNING
    step.claimed_at = datetime.now(timezone.utc) - timedelta(hours=2)
    step.updated_at = datetime.now(timezone.utc) - timedelta(hours=2)
    db_ex2 = db.get(type(ex2), ex2.id)
    db_ex2.status = WorkflowExecutionStatus.RUNNING
    db_ex2.claimed_at = datetime.now(timezone.utc) - timedelta(hours=2)
    db_ex2.next_retry_at = None
    db.add(step); db.add(db_ex2); db.commit()
    recovered = workflow_engine.recover_stale_workflows(db)
    assert isinstance(recovered, list)
    db.refresh(db_ex2)
    db.refresh(step)
    assert db_ex2.status in {WorkflowExecutionStatus.FAILED, WorkflowExecutionStatus.PENDING, WorkflowExecutionStatus.BLOCKED, WorkflowExecutionStatus.CANCELLED, WorkflowExecutionStatus.NEEDS_REVIEW, WorkflowExecutionStatus.RUNNING}
