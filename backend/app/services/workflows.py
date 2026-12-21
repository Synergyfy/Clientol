"""Workspace-scoped acquisition workflow lifecycle and revision management."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.enums import (
    AuditEventType,
    WorkflowPlanStatus,
    WorkflowSource,
    WorkflowStatus,
    WorkflowTriggerType,
)
from app.models.workflow import (
    WorkflowExecution,
    WorkflowPlanProposal,
    WorkflowRevision,
    WorkflowStep,
    WorkspaceWorkflow,
)
from app.schemas.workflow import (
    AcquisitionPlan,
    WorkflowCreate,
    WorkflowPlanReviewRequest,
    WorkflowUpdate,
)
from app.services import workflow_templates, workflow_validation
from app.services.audit import record_audit_event
from app.services.errors import (
    WorkflowStateError,
    WorkflowValidationError,
)

_EDITABLE_STATUSES = {
    WorkflowStatus.DRAFT,
    WorkflowStatus.PENDING_APPROVAL,
    WorkflowStatus.APPROVED,
}
# Explicit non-terminal execution statuses (kept literal for clarity/safety).
_TERMINAL_EXECUTION_STATUSES = {
    "completed",
    "failed",
    "blocked",
    "cancelled",
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _step_payload(step: WorkflowStep | dict[str, Any]) -> dict[str, Any]:
    if isinstance(step, dict):
        return {
            "position": int(step["position"]),
            "action_type": str(step["action_type"]),
            "label": step.get("label"),
            "config": dict(step.get("config") or {}),
            "conditions": list(step.get("conditions") or []),
        }
    return {
        "position": step.position,
        "action_type": step.action_type,
        "label": step.label,
        "config": dict(step.config or {}),
        "conditions": list(step.conditions or []),
    }


def _current_steps(db: Session, workflow_id: uuid.UUID) -> list[WorkflowStep]:
    return list(
        db.scalars(
            select(WorkflowStep)
            .where(WorkflowStep.workflow_id == workflow_id)
            .order_by(WorkflowStep.position.asc())
        ).all()
    )


def _revision_snapshot(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_membership_id: uuid.UUID | None,
    change_reason: str | None,
) -> WorkflowRevision:
    steps = _current_steps(db, workflow.id)
    revision = WorkflowRevision(
        workspace_id=workflow.workspace_id,
        workflow_id=workflow.id,
        revision=workflow.revision,
        name=workflow.name,
        description=workflow.description,
        template_key=workflow.template_key,
        template_version=workflow.template_version,
        source=workflow.source,
        trigger_type=workflow.trigger_type,
        trigger_config=dict(workflow.trigger_config or {}),
        config=dict(workflow.config or {}),
        steps_snapshot=[
            _step_payload(step) for step in steps
        ],
        actor_membership_id=actor_membership_id,
        change_reason=change_reason,
    )
    db.add(revision)
    return revision


def get_workflow(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    workflow_id: uuid.UUID,
) -> WorkspaceWorkflow | None:
    return db.scalar(
        select(WorkspaceWorkflow).where(
            WorkspaceWorkflow.id == workflow_id,
            WorkspaceWorkflow.workspace_id == workspace_id,
        )
    )


def list_workflows(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: WorkflowStatus | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[WorkspaceWorkflow]:
    statement = select(WorkspaceWorkflow).where(
        WorkspaceWorkflow.workspace_id == workspace_id
    )
    if status is not None:
        statement = statement.where(WorkspaceWorkflow.status == status)
    statement = (
        statement.order_by(WorkspaceWorkflow.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(statement).all())


def count_workflows(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: WorkflowStatus | None = None,
) -> int:
    statement = (
        select(func.count())
        .select_from(WorkspaceWorkflow)
        .where(WorkspaceWorkflow.workspace_id == workspace_id)
    )
    if status is not None:
        statement = statement.where(WorkspaceWorkflow.status == status)
    return int(db.scalar(statement) or 0)


def list_revisions(
    db: Session,
    *,
    workspace_id: uuid.UUID | None = None,
    workflow_id: uuid.UUID | None = None,
    workflow: WorkspaceWorkflow | None = None,
) -> list[WorkflowRevision]:
    if workflow is not None:
        workspace_id = workflow.workspace_id
        workflow_id = workflow.id
    if workspace_id is None or workflow_id is None:
        raise ValueError("workspace_id/workflow_id or workflow is required")
    return list(
        db.scalars(
            select(WorkflowRevision)
            .where(
                WorkflowRevision.workspace_id == workspace_id,
                WorkflowRevision.workflow_id == workflow_id,
            )
            .order_by(WorkflowRevision.revision.asc())
        ).all()
    )


def list_steps(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
) -> list[WorkflowStep]:
    return list(
        db.scalars(
            select(WorkflowStep)
            .where(
                WorkflowStep.workflow_id == workflow.id,
                WorkflowStep.workspace_id == workflow.workspace_id,
            )
            .order_by(WorkflowStep.position.asc())
        ).all()
    )


def _normalise_steps(
    raw_steps: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    settings = get_settings()
    max_steps = min(int(settings.workflow_max_steps), 20)
    try:
        return workflow_validation.validate_steps(
            raw_steps,
            max_steps=max_steps,
        )
    except ValueError as exc:
        raise WorkflowValidationError(str(exc)) from exc


def _add_steps(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    steps: list[dict[str, Any]],
) -> None:
    for position, step in enumerate(steps, start=1):
        db.add(
            WorkflowStep(
                workspace_id=workflow.workspace_id,
                workflow_id=workflow.id,
                position=position,
                action_type=step["action_type"],
                label=step.get("label"),
                config=dict(step.get("config") or {}),
                conditions=list(step.get("conditions") or []),
            )
        )
    db.flush()


def create_workflow(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: WorkflowCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    template = None
    if payload.template_key:
        template = workflow_templates.get_template(payload.template_key)
        if template is None:
            raise WorkflowValidationError("Workflow template not found.")
        if (
            payload.template_version is not None
            and payload.template_version != template.version
        ):
            raise WorkflowValidationError(
                f"Template version {payload.template_version} is not available "
                f"for '{template.key}'. Current version is {template.version}."
            )
    name = payload.name or (template.name if template is not None else None)
    if not name:
        raise WorkflowValidationError("Workflow name is required.")
    if len(name) > 200:
        raise WorkflowValidationError(
            "Workflow name must be at most 200 characters."
        )
    description = (
        payload.description
        if payload.description is not None
        else (template.description if template is not None else None)
    )
    config = dict(payload.config or {})
    if not config and template is not None:
        config = dict(template.config)
    trigger_type = payload.trigger_type or (
        template.trigger_type if template is not None else WorkflowTriggerType.MANUAL
    )
    if "trigger_config" in payload.model_fields_set:
        trigger_config_raw = payload.trigger_config
    elif template is not None:
        trigger_config_raw = dict(template.trigger_config)
    else:
        trigger_config_raw = {}
    try:
        trigger_type, trigger_config = workflow_validation.validate_trigger(
            trigger_type,
            trigger_config_raw,
        )
    except ValueError as exc:
        raise WorkflowValidationError(str(exc)) from exc

    if template is not None:
        raw_steps = [
            {
                "action_type": step["action_type"],
                "label": step.get("label"),
                "config": dict(step.get("config") or {}),
                "conditions": list(step.get("conditions") or []),
            }
            for step in template.steps
        ]
    else:
        raw_steps = [
            step.model_dump(mode="json") for step in (payload.steps or [])
        ]
    steps = _normalise_steps(raw_steps)

    workflow = WorkspaceWorkflow(
        workspace_id=workspace_id,
        name=name,
        description=description,
        template_key=template.key if template is not None else None,
        template_version=template.version if template is not None else 1,
        source=(
            WorkflowSource.TEMPLATE
            if template is not None
            else WorkflowSource.CUSTOM
        ),
        status=WorkflowStatus.DRAFT,
        revision=1,
        trigger_type=trigger_type,
        trigger_config=trigger_config,
        config=config,
        created_by_membership_id=actor_membership_id,
        updated_by_membership_id=actor_membership_id,
    )
    db.add(workflow)
    db.flush()
    _add_steps(db, workflow=workflow, steps=steps)
    _revision_snapshot(
        db,
        workflow=workflow,
        actor_membership_id=actor_membership_id,
        change_reason=(
            f"Created from template {template.key} v{template.version}"
            if template is not None
            else "Workflow created"
        ),
    )
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_CREATED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={
            "source": workflow.source.value,
            "template_key": workflow.template_key,
            "template_version": workflow.template_version,
            "revision": workflow.revision,
            "step_count": len(steps),
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def update_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    payload: WorkflowUpdate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status not in _EDITABLE_STATUSES:
        raise WorkflowStateError(
            "Workflows can only be edited while draft, pending approval or "
            "approved. Pause or archive an active workflow first."
        )
    changed_fields: list[str] = []
    if payload.name is not None:
        workflow.name = payload.name
        changed_fields.append("name")
    if "description" in payload.model_fields_set:
        workflow.description = payload.description
        changed_fields.append("description")
    if payload.config is not None:
        workflow.config = dict(payload.config)
        changed_fields.append("config")

    if payload.trigger_type is not None or payload.trigger_config is not None:
        resolved_type = payload.trigger_type or workflow.trigger_type
        if payload.trigger_config is not None:
            raw_trigger_config = payload.trigger_config
        else:
            raw_trigger_config = dict(workflow.trigger_config or {})
        try:
            trigger_type, trigger_config = workflow_validation.validate_trigger(
                resolved_type,
                raw_trigger_config,
            )
        except ValueError as exc:
            raise WorkflowValidationError(str(exc)) from exc
        if trigger_type != workflow.trigger_type:
            changed_fields.append("trigger_type")
        if trigger_config != dict(workflow.trigger_config or {}):
            changed_fields.append("trigger_config")
        workflow.trigger_type = trigger_type
        workflow.trigger_config = trigger_config

    new_steps: list[dict[str, Any]] | None = None
    if payload.steps is not None:
        new_steps = _normalise_steps(
            [step.model_dump(mode="json") for step in payload.steps]
        )
        changed_fields.append("steps")
        for existing in _current_steps(db, workflow.id):
            db.delete(existing)
        db.flush()
        _add_steps(db, workflow=workflow, steps=new_steps)

    if not changed_fields:
        # The request contained fields but no material difference; still treat
        # an explicit save as a revision to preserve an editable audit trail.
        changed_fields.append("definition")

    previous_status = workflow.status
    workflow.revision += 1
    workflow.updated_by_membership_id = actor_membership_id
    # A material edit always invalidates any current approval.
    workflow.status = WorkflowStatus.DRAFT
    approval_invalidated = (
        previous_status != WorkflowStatus.DRAFT
        or workflow.approved_revision is not None
    )
    workflow.approved_revision = None
    workflow.approved_by_membership_id = None
    workflow.approved_at = None
    db.flush()
    _revision_snapshot(
        db,
        workflow=workflow,
        actor_membership_id=actor_membership_id,
        change_reason=payload.change_reason or "Workflow updated",
    )
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_UPDATED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={
            "revision": workflow.revision,
            "changed_fields": sorted(set(changed_fields)),
            "approval_invalidated": approval_invalidated,
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def submit_for_approval(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.DRAFT:
        raise WorkflowStateError(
            "Only draft workflows can be submitted for approval."
        )
    steps = _current_steps(db, workflow.id)
    if not steps:
        raise WorkflowValidationError("A workflow requires at least one step.")
    workflow.status = WorkflowStatus.PENDING_APPROVAL
    workflow.updated_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_SUBMITTED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"revision": workflow.revision, "step_count": len(steps)},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def submit_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    reason: str | None = None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.DRAFT:
        raise WorkflowStateError("Only draft workflows can be submitted for approval.")
    workflow.status = WorkflowStatus.PENDING_APPROVAL
    workflow.updated_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_SUBMITTED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"reason": reason, "revision": workflow.revision},
    )
    db.commit()
    db.refresh(workflow)
    return workflow


def approve_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    comment: str | None = None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.PENDING_APPROVAL:
        raise WorkflowStateError(
            "Only workflows pending approval can be approved."
        )
    if (
        workflow.created_by_membership_id is not None
        and workflow.created_by_membership_id == actor_membership_id
    ):
        raise WorkflowStateError(
            "The workflow creator cannot approve their own workflow."
        )
    workflow.status = WorkflowStatus.APPROVED
    workflow.approved_revision = workflow.revision
    workflow.approved_by_membership_id = actor_membership_id
    workflow.approved_at = _now()
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_APPROVED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={
            "revision": workflow.revision,
            "comment": comment,
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def reject_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    comment: str | None = None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.PENDING_APPROVAL:
        raise WorkflowStateError(
            "Only workflows pending approval can be rejected."
        )
    workflow.status = WorkflowStatus.DRAFT
    workflow.approved_revision = None
    workflow.approved_by_membership_id = None
    workflow.approved_at = None
    workflow.updated_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_REJECTED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"revision": workflow.revision, "comment": comment},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def activate_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status == WorkflowStatus.ARCHIVED:
        raise WorkflowStateError("Archived workflows cannot be activated.")
    if workflow.status != WorkflowStatus.APPROVED:
        raise WorkflowStateError(
            "Only approved workflows can be activated."
        )
    if (
        workflow.approved_revision != workflow.revision
        or workflow.approved_by_membership_id is None
        or workflow.approved_at is None
    ):
        raise WorkflowStateError(
            "The workflow approval is not valid for the current revision."
        )
    workflow.status = WorkflowStatus.ACTIVE
    workflow.activated_at = _now()
    workflow.activated_by_membership_id = actor_membership_id
    workflow.paused_at = None
    workflow.paused_by_membership_id = None
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_ACTIVATED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={
            "revision": workflow.revision,
            "approved_revision": workflow.approved_revision,
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def pause_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.ACTIVE:
        raise WorkflowStateError("Only active workflows can be paused.")
    workflow.status = WorkflowStatus.PAUSED
    workflow.paused_at = _now()
    workflow.paused_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_PAUSED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"revision": workflow.revision},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def resume_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status != WorkflowStatus.PAUSED:
        raise WorkflowStateError("Only paused workflows can be resumed.")
    if (
        workflow.approved_revision != workflow.revision
        or workflow.approved_by_membership_id is None
    ):
        raise WorkflowStateError(
            "The workflow approval is not valid for the current revision."
        )
    workflow.status = WorkflowStatus.ACTIVE
    workflow.paused_at = None
    workflow.paused_by_membership_id = None
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_RESUMED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"revision": workflow.revision},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workflow)
    return workflow


def archive_workflow(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkspaceWorkflow:
    if workflow.status == WorkflowStatus.ARCHIVED:
        raise WorkflowStateError("Workflow is already archived.")
    workflow.status = WorkflowStatus.ARCHIVED
    workflow.archived_at = _now()
    workflow.archived_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_ARCHIVED,
        actor_user_id=actor_user_id,
        workspace_id=workflow.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={"revision": workflow.revision},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    # Cancel active executions so an archived workflow cannot keep working.
    from app.services import workflow_engine

    executions = list(
        db.scalars(
            select(WorkflowExecution).where(
                WorkflowExecution.workspace_id == workflow.workspace_id,
                WorkflowExecution.workflow_id == workflow.id,
            )
        ).all()
    )
    for execution in executions:
        if execution.status.value not in _TERMINAL_EXECUTION_STATUSES:
            workflow_engine.cancel_execution(
                db,
                execution=execution,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
                reason="Workflow was archived.",
            )
    db.refresh(workflow)
    return workflow


def list_plan_proposals(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    limit: int = 50,
    offset: int = 0,
) -> list[WorkflowPlanProposal]:
    return list(
        db.scalars(
            select(WorkflowPlanProposal)
            .where(WorkflowPlanProposal.workspace_id == workspace_id)
            .order_by(WorkflowPlanProposal.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def get_plan_proposal(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    plan_id: uuid.UUID,
) -> WorkflowPlanProposal | None:
    return db.scalar(
        select(WorkflowPlanProposal).where(
            WorkflowPlanProposal.id == plan_id,
            WorkflowPlanProposal.workspace_id == workspace_id,
        )
    )


def review_plan_proposal(
    db: Session,
    *,
    plan: WorkflowPlanProposal,
    payload: WorkflowPlanReviewRequest,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> WorkflowPlanProposal:
    if plan.status != WorkflowPlanStatus.PROPOSED:
        raise WorkflowStateError("Only proposed AI plans can be reviewed.")
    now = _now()
    if payload.decision == "reject":
        plan.status = WorkflowPlanStatus.REJECTED
        plan.reviewed_by_membership_id = actor_membership_id
        plan.reviewed_at = now
        record_audit_event(
            db,
            AuditEventType.WORKFLOW_PLAN_REJECTED,
            actor_user_id=actor_user_id,
            workspace_id=plan.workspace_id,
            target_type="workflow_plan_proposal",
            target_id=str(plan.id),
            event_data={"comment": payload.comment},
        )
        try:
            db.commit()
        except Exception:
            db.rollback()
            raise
        db.refresh(plan)
        return plan

    if (
        plan.created_by_membership_id is not None
        and plan.created_by_membership_id == actor_membership_id
    ):
        raise WorkflowStateError(
            "The plan creator cannot approve their own AI plan."
        )
    try:
        acquisition = AcquisitionPlan.model_validate(plan.plan_data)
        raw_steps = acquisition.flattened_steps()
        steps = _normalise_steps(raw_steps)
    except Exception as exc:
        if isinstance(exc, WorkflowValidationError):
            raise
        raise WorkflowValidationError(
            f"The stored AI plan is invalid: {exc}"
        ) from exc

    objective_preview = " ".join(plan.objective.split())
    if len(objective_preview) > 120:
        objective_preview = objective_preview[:117] + "..."
    workflow = WorkspaceWorkflow(
        workspace_id=plan.workspace_id,
        name=f"AI plan: {objective_preview}"[:200],
        description=(
            "Draft workflow created from an approved AI plan proposal. "
            "It still requires workflow approval and activation and cannot "
            "send or activate campaigns by itself."
        ),
        template_key=None,
        template_version=1,
        source=WorkflowSource.AI,
        status=WorkflowStatus.DRAFT,
        revision=1,
        trigger_type=WorkflowTriggerType.MANUAL,
        trigger_config={},
        config={
            "proposal_id": str(plan.id),
            "objective": plan.objective,
            "target_market": acquisition.target_market,
            "criteria": list(acquisition.criteria),
            "approvals": list(acquisition.approvals),
            "missing_information": list(acquisition.missing_information),
            "assumptions": list(acquisition.assumptions),
            "user_facts": list(acquisition.user_facts),
            "inferred_suggestions": list(acquisition.inferred_suggestions),
        },
        created_by_membership_id=actor_membership_id,
        updated_by_membership_id=actor_membership_id,
    )
    db.add(workflow)
    db.flush()
    _add_steps(db, workflow=workflow, steps=steps)
    _revision_snapshot(
        db,
        workflow=workflow,
        actor_membership_id=actor_membership_id,
        change_reason=f"Approved AI plan proposal {plan.id}",
    )
    plan.status = WorkflowPlanStatus.APPROVED
    plan.reviewed_by_membership_id = actor_membership_id
    plan.reviewed_at = now
    plan.workflow_id = workflow.id
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_PLAN_APPROVED,
        actor_user_id=actor_user_id,
        workspace_id=plan.workspace_id,
        target_type="workflow_plan_proposal",
        target_id=str(plan.id),
        event_data={
            "workflow_id": str(workflow.id),
            "workflow_status": workflow.status.value,
            "comment": payload.comment,
        },
    )
    record_audit_event(
        db,
        AuditEventType.WORKFLOW_CREATED,
        actor_user_id=actor_user_id,
        workspace_id=plan.workspace_id,
        target_type="workflow",
        target_id=str(workflow.id),
        event_data={
            "source": workflow.source.value,
            "proposal_id": str(plan.id),
            "revision": workflow.revision,
            "step_count": len(steps),
            "status": workflow.status.value,
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(plan)
    return plan
