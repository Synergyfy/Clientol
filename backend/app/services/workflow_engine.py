"""Shared durable execution engine for workspace acquisition workflows.

The engine snapshots a workflow revision into durable step execution rows at
start time, claims one step at a time with a conditional update, evaluates
validated conditions, executes only the supported actions via existing
internal services, and records durable outcomes plus audit events.

No campaign, delivery or follow-up execution system is duplicated here.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.discovery.base import ConnectorError
from app.discovery.people_service import PeopleDiscoveryUnavailableError
from app.models.enums import (
    AuditEventType,
    QualificationStatus,
    WorkflowExecutionStatus,
    WorkflowStatus,
    WorkflowStepStatus,
    WorkflowTriggerType,
)
from app.models.lead import WorkspaceLead
from app.models.outreach import OutreachCampaign
from app.models.workflow import (
    WorkflowExecution,
    WorkflowRevision,
    WorkflowStep,
    WorkflowStepExecution,
    WorkspaceWorkflow,
)
from app.schemas.workflow import WorkflowTriggerRequest
from app.services import workflow_validation
from app.services.audit import record_audit_event
from app.services.errors import (
    ServiceError,
    WorkflowLimitError,
    WorkflowStateError,
    WorkflowValidationError,
)
from app.services.workflow_common import (
    StepBlocked,
    StepNeedsReview,
    artifacts_of,
    merge_context,
    now_utc,
)
from app.services.workflow_conditions import (
    campaign_approval_is_current,
    evaluate_conditions,
)
from app.services.workflow_handlers import execute_step_action

logger = logging.getLogger(__name__)

_TERMINAL_EXECUTION_STATUSES = {
    WorkflowExecutionStatus.COMPLETED,
    WorkflowExecutionStatus.FAILED,
    WorkflowExecutionStatus.BLOCKED,
    WorkflowExecutionStatus.CANCELLED,
}
_ACTIVE_EXECUTION_STATUSES = (
    WorkflowExecutionStatus.PENDING,
    WorkflowExecutionStatus.RUNNING,
    WorkflowExecutionStatus.PAUSED,
)
_ACTIONABLE_STEP_STATUSES = (
    WorkflowStepStatus.PENDING,
    WorkflowStepStatus.RETRY_SCHEDULED,
)


def _now() -> datetime:
    return now_utc()


def _audit(
    db: Session,
    event_type: AuditEventType,
    *,
    execution: WorkflowExecution,
    actor_user_id: uuid.UUID | None,
    event_data: dict[str, Any] | None = None,
) -> None:
    record_audit_event(
        db,
        event_type,
        actor_user_id=actor_user_id,
        workspace_id=execution.workspace_id,
        target_type="workflow_execution",
        target_id=str(execution.id),
        event_data=event_data or {},
    )


def _now_value(now: datetime | None) -> datetime:
    return now if now is not None else _now()


def start_execution(
    db: Session,
    *,
    workflow: WorkspaceWorkflow,
    payload: WorkflowTriggerRequest,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    now: datetime | None = None,
) -> WorkflowExecution:
    now = _now_value(now)
    if workflow.status != WorkflowStatus.ACTIVE:
        raise WorkflowStateError(
            "Only active workflows can be executed. Approve and activate the "
            "workflow first."
        )
    if (
        workflow.approved_revision != workflow.revision
        or workflow.approved_by_membership_id is None
        or workflow.approved_at is None
    ):
        raise WorkflowStateError(
            "The workflow approval is not valid for the current revision."
        )

    trigger_type = workflow.trigger_type
    trigger_payload = dict(payload.trigger_payload or {})
    trigger_config = dict(workflow.trigger_config or {})

    if trigger_type == WorkflowTriggerType.CAMPAIGN_APPROVED:
        campaign_text = trigger_payload.get("campaign_id") or trigger_config.get(
            "campaign_id"
        )
        if not campaign_text:
            raise WorkflowValidationError(
                "A campaign_approved trigger requires a campaign_id in the "
                "trigger payload or workflow trigger configuration."
            )
        try:
            campaign_id = uuid.UUID(str(campaign_text))
        except ValueError as exc:
            raise WorkflowValidationError(
                "campaign_id must be a valid UUID."
            ) from exc
        if (
            trigger_config.get("campaign_id")
            and trigger_payload.get("campaign_id")
            and str(trigger_config["campaign_id"])
            != str(trigger_payload["campaign_id"])
        ):
            raise WorkflowValidationError(
                "Trigger campaign_id does not match the workflow trigger "
                "configuration."
            )
        campaign = db.get(OutreachCampaign, campaign_id)
        if campaign is None or campaign.workspace_id != workflow.workspace_id:
            raise WorkflowValidationError(
                "Campaign not found in this workspace."
            )
        if (
            campaign.status.value not in {"approved", "active"}
            or not campaign_approval_is_current(db, campaign=campaign)
        ):
            raise WorkflowStateError(
                "The campaign is not currently approved; the "
                "campaign_approved trigger cannot start this workflow."
            )
        trigger_payload["campaign_id"] = str(campaign_id)
    elif trigger_type == WorkflowTriggerType.PROSPECT_QUALIFIED:
        lead_text = trigger_payload.get("lead_id")
        if not lead_text:
            raise WorkflowValidationError(
                "A prospect_qualified trigger requires lead_id in the trigger "
                "payload."
            )
        try:
            lead_id = uuid.UUID(str(lead_text))
        except ValueError as exc:
            raise WorkflowValidationError(
                "lead_id must be a valid UUID."
            ) from exc
        lead = db.get(WorkspaceLead, lead_id)
        if lead is None or lead.workspace_id != workflow.workspace_id:
            raise WorkflowValidationError(
                "Workspace lead not found in this workspace."
            )
        if lead.qualification_status != QualificationStatus.QUALIFIED:
            raise WorkflowStateError(
                "The prospect is not qualified; the prospect_qualified trigger "
                "cannot start this workflow."
            )
        icp_config = trigger_config.get("icp_id")
        if icp_config and (
            lead.icp_id is None or str(lead.icp_id) != str(icp_config)
        ):
            raise WorkflowStateError(
                "The qualified prospect does not match the workflow trigger ICP."
            )
        trigger_payload["lead_id"] = str(lead_id)

    idempotency_key = (
        payload.idempotency_key
        or f"{trigger_type.value}:{uuid.uuid4()}"
    )
    if len(idempotency_key) > 300:
        raise WorkflowValidationError(
            "idempotency_key must be at most 300 characters."
        )
    existing = db.scalar(
        select(WorkflowExecution).where(
            WorkflowExecution.workflow_id == workflow.id,
            WorkflowExecution.idempotency_key == idempotency_key,
        )
    )
    if existing is not None:
        if existing.workspace_id != workflow.workspace_id:
            raise WorkflowStateError("Idempotency key conflict.")
        if (
            existing.trigger_type != trigger_type
            or dict(existing.trigger_payload or {}) != trigger_payload
        ):
            raise WorkflowStateError(
                "The idempotency key was already used for a different trigger "
                "payload."
            )
        return existing

    settings = get_settings()
    active_count = int(
        db.scalar(
            select(func.count())
            .select_from(WorkflowExecution)
            .where(
                WorkflowExecution.workspace_id == workflow.workspace_id,
                WorkflowExecution.status.in_(_ACTIVE_EXECUTION_STATUSES),
            )
        )
        or 0
    )
    if active_count >= max(1, settings.workflow_max_active_executions):
        raise WorkflowLimitError(
            "The workspace active workflow execution limit has been reached. "
            "Pause, cancel or finish existing executions first."
        )

    revision = db.scalar(
        select(WorkflowRevision).where(
            WorkflowRevision.workflow_id == workflow.id,
            WorkflowRevision.workspace_id == workflow.workspace_id,
            WorkflowRevision.revision == workflow.approved_revision,
        )
    )
    if revision is not None and revision.steps_snapshot:
        raw_steps = list(revision.steps_snapshot)
    else:
        current = list(
            db.scalars(
                select(WorkflowStep)
                .where(
                    WorkflowStep.workflow_id == workflow.id,
                    WorkflowStep.workspace_id == workflow.workspace_id,
                )
                .order_by(WorkflowStep.position.asc())
            ).all()
        )
        raw_steps = [
            {
                "action_type": step.action_type,
                "label": step.label,
                "config": dict(step.config or {}),
                "conditions": list(step.conditions or []),
            }
            for step in current
        ]
    if not raw_steps:
        raise WorkflowValidationError(
            "The approved workflow revision has no steps to execute."
        )
    try:
        cleaned_steps = workflow_validation.validate_steps(
            raw_steps,
            max_steps=min(int(settings.workflow_max_steps), 20),
        )
    except ValueError as exc:
        raise WorkflowValidationError(
            f"The approved workflow snapshot is invalid: {exc}"
        ) from exc

    execution_id = uuid.uuid4()
    current_steps = {
        step.position: step
        for step in db.scalars(
            select(WorkflowStep).where(
                WorkflowStep.workflow_id == workflow.id,
                WorkflowStep.workspace_id == workflow.workspace_id,
            )
        ).all()
    }
    step_snapshot: list[dict[str, Any]] = []
    for position, step in enumerate(cleaned_steps, start=1):
        step_key = (
            f"wf:{execution_id}:rev:{workflow.revision}:"
            f"step:{position}:{step['action_type']}"
        )
        current = current_steps.get(position)
        step_snapshot.append(
            {
                "position": position,
                "key": step_key,
                "idempotency_key": step_key,
                "workflow_step_id": str(current.id) if current is not None else None,
                "action_type": step["action_type"],
                "label": step.get("label"),
                "config": dict(step.get("config") or {}),
                "conditions": list(step.get("conditions") or []),
            }
        )

    execution = WorkflowExecution(
        id=execution_id,
        workspace_id=workflow.workspace_id,
        workflow_id=workflow.id,
        workflow_revision=workflow.revision,
        trigger_type=trigger_type,
        trigger_payload=trigger_payload,
        snapshot={
            "workflow_id": str(workflow.id),
            "revision": workflow.revision,
            "name": workflow.name,
            "description": workflow.description,
            "trigger_type": trigger_type.value,
            "trigger_config": trigger_config,
            "config": dict(workflow.config or {}),
            "steps": step_snapshot,
        },
        context={
            "artifacts": {},
            "progress": {},
            "trigger_payload": trigger_payload,
        },
        status=WorkflowExecutionStatus.PENDING,
        current_step_position=None,
        idempotency_key=idempotency_key,
        requested_by_membership_id=actor_membership_id,
        requested_at=now,
    )
    db.add(execution)
    try:
        db.flush()
        for item in step_snapshot:
            workflow_step_id = item.get("workflow_step_id")
            db.add(
                WorkflowStepExecution(
                    workspace_id=workflow.workspace_id,
                    workflow_execution_id=execution_id,
                    workflow_step_id=(
                        uuid.UUID(str(workflow_step_id))
                        if workflow_step_id
                        else None
                    ),
                    position=item["position"],
                    action_type=item["action_type"],
                    label=item.get("label"),
                    config=dict(item.get("config") or {}),
                    conditions=list(item.get("conditions") or []),
                    status=WorkflowStepStatus.PENDING,
                    attempt_count=0,
                    idempotency_key=item["key"],
                )
            )
        _audit(
            db,
            AuditEventType.WORKFLOW_EXECUTION_STARTED,
            execution=execution,
            actor_user_id=actor_user_id,
            event_data={
                "workflow_id": str(workflow.id),
                "workflow_revision": workflow.revision,
                "trigger_type": trigger_type.value,
                "step_count": len(step_snapshot),
                "idempotency_key": idempotency_key,
            },
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(WorkflowExecution).where(
                WorkflowExecution.workflow_id == workflow.id,
                WorkflowExecution.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return existing
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(execution)
    return execution


def _claim_step(
    db: Session,
    *,
    step_id: uuid.UUID,
    workspace_id: uuid.UUID,
    now: datetime,
) -> bool:
    result = db.execute(
        update(WorkflowStepExecution)
        .where(
            WorkflowStepExecution.id == step_id,
            WorkflowStepExecution.workspace_id == workspace_id,
            WorkflowStepExecution.status.in_(_ACTIONABLE_STEP_STATUSES),
            or_(
                WorkflowStepExecution.next_retry_at.is_(None),
                WorkflowStepExecution.next_retry_at <= now,
            ),
        )
        .values(
            status=WorkflowStepStatus.RUNNING,
            attempt_count=WorkflowStepExecution.attempt_count + 1,
            started_at=func.coalesce(WorkflowStepExecution.started_at, now),
            next_retry_at=None,
            reason=None,
            updated_at=now,
        )
        .returning(WorkflowStepExecution.id)
        .execution_options(synchronize_session=False)
    )
    return result.first() is not None


def _release_claim(
    db: Session,
    *,
    step_id: uuid.UUID,
    workspace_id: uuid.UUID,
    reason: str,
    now: datetime,
) -> None:
    db.execute(
        update(WorkflowStepExecution)
        .where(
            WorkflowStepExecution.id == step_id,
            WorkflowStepExecution.workspace_id == workspace_id,
            WorkflowStepExecution.status == WorkflowStepStatus.RUNNING,
        )
        .values(
            status=WorkflowStepStatus.PENDING,
            attempt_count=WorkflowStepExecution.attempt_count - 1,
            next_retry_at=None,
            reason=reason,
            updated_at=now,
        )
        .execution_options(synchronize_session=False)
    )


def _complete_step(
    db: Session,
    *,
    execution_id: uuid.UUID,
    step_id: uuid.UUID,
    result: dict[str, Any],
    now: datetime,
    actor_user_id: uuid.UUID | None,
    replayed: bool = False,
) -> WorkflowExecution:
    db.expire_all()
    execution = db.get(WorkflowExecution, execution_id)
    step = db.get(WorkflowStepExecution, step_id)
    if execution is None or step is None:
        raise WorkflowStateError("Workflow execution step no longer exists.")
    artifact = dict(result or {})
    merge_context(execution, artifacts={step.idempotency_key: artifact})
    step.status = WorkflowStepStatus.COMPLETED
    step.result = artifact
    step.completed_at = now
    step.next_retry_at = None
    step.reason = None
    execution.current_step_position = step.position
    execution.next_retry_at = None
    _audit(
        db,
        AuditEventType.WORKFLOW_STEP_COMPLETED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "step_execution_id": str(step.id),
            "position": step.position,
            "action_type": step.action_type,
            "attempt_count": step.attempt_count,
            "replayed_from_artifact": replayed,
        },
    )
    db.commit()
    db.refresh(execution)
    return execution


def _mark_step_blocked(
    db: Session,
    *,
    execution_id: uuid.UUID,
    step_id: uuid.UUID,
    reason: str,
    now: datetime,
    actor_user_id: uuid.UUID | None,
    replayed: bool = False,
) -> WorkflowExecution:
    db.expire_all()
    execution = db.get(WorkflowExecution, execution_id)
    step = db.get(WorkflowStepExecution, step_id)
    if execution is None or step is None:
        raise WorkflowStateError("Workflow execution step no longer exists.")
    detail = (reason or "Workflow step was blocked.")[:4000]
    step.status = WorkflowStepStatus.BLOCKED
    step.reason = detail
    step.completed_at = now
    step.next_retry_at = None
    execution.status = WorkflowExecutionStatus.BLOCKED
    execution.failure_reason = detail
    execution.current_step_position = step.position
    execution.completed_at = now
    execution.next_retry_at = None
    _audit(
        db,
        AuditEventType.WORKFLOW_STEP_BLOCKED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "step_execution_id": str(step.id),
            "position": step.position,
            "action_type": step.action_type,
            "attempt_count": step.attempt_count,
            "reason": detail,
        },
    )
    _audit(
        db,
        AuditEventType.WORKFLOW_EXECUTION_BLOCKED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "position": step.position,
            "action_type": step.action_type,
            "reason": detail,
        },
    )
    db.commit()
    db.refresh(execution)
    return execution


def _mark_step_failed(
    db: Session,
    *,
    execution_id: uuid.UUID,
    step_id: uuid.UUID,
    reason: str,
    now: datetime,
    actor_user_id: uuid.UUID | None,
    audits: bool = True,
) -> WorkflowExecution:
    db.expire_all()
    execution = db.get(WorkflowExecution, execution_id)
    step = db.get(WorkflowStepExecution, step_id)
    if execution is None or step is None:
        raise WorkflowStateError("Workflow execution step no longer exists.")
    detail = (reason or "Workflow step failed.")[:4000]
    step.status = WorkflowStepStatus.FAILED
    step.reason = detail
    step.completed_at = now
    step.next_retry_at = None
    execution.status = WorkflowExecutionStatus.FAILED
    execution.failure_reason = detail
    execution.current_step_position = step.position
    execution.completed_at = now
    execution.next_retry_at = None
    if audits:
        _audit(
            db,
            AuditEventType.WORKFLOW_STEP_FAILED,
            execution=execution,
            actor_user_id=actor_user_id,
            event_data={
                "step_execution_id": str(step.id),
                "position": step.position,
                "action_type": step.action_type,
                "attempt_count": step.attempt_count,
                "reason": detail,
            },
        )
        _audit(
            db,
            AuditEventType.WORKFLOW_EXECUTION_FAILED,
            execution=execution,
            actor_user_id=actor_user_id,
            event_data={
                "position": step.position,
                "action_type": step.action_type,
                "reason": detail,
            },
        )
    db.commit()
    db.refresh(execution)
    return execution


def _mark_step_needs_review(
    db: Session,
    *,
    execution_id: uuid.UUID,
    step_id: uuid.UUID,
    reason: str,
    result: dict[str, Any],
    now: datetime,
    actor_user_id: uuid.UUID | None,
) -> WorkflowExecution:
    db.expire_all()
    execution = db.get(WorkflowExecution, execution_id)
    step = db.get(WorkflowStepExecution, step_id)
    if execution is None or step is None:
        raise WorkflowStateError("Workflow execution step no longer exists.")
    detail = (reason or "Human review is required.")[:4000]
    artifact = dict(result or {})
    artifact.setdefault("reason", detail)
    merge_context(execution, artifacts={step.idempotency_key: artifact})
    step.status = WorkflowStepStatus.NEEDS_REVIEW
    step.result = artifact
    step.reason = detail
    step.completed_at = now
    step.next_retry_at = None
    execution.status = WorkflowExecutionStatus.NEEDS_REVIEW
    execution.current_step_position = step.position
    execution.next_retry_at = None
    execution.failure_reason = None
    _audit(
        db,
        AuditEventType.WORKFLOW_STEP_NEEDS_REVIEW,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "step_execution_id": str(step.id),
            "position": step.position,
            "action_type": step.action_type,
            "reason": detail,
            "suggested_next_action": artifact.get("suggested_next_action"),
        },
    )
    db.commit()
    db.refresh(execution)
    return execution


def _schedule_retry(
    db: Session,
    *,
    execution_id: uuid.UUID,
    step_id: uuid.UUID,
    reason: str,
    now: datetime,
    actor_user_id: uuid.UUID | None,
) -> WorkflowExecution:
    db.expire_all()
    execution = db.get(WorkflowExecution, execution_id)
    step = db.get(WorkflowStepExecution, step_id)
    if execution is None or step is None:
        raise WorkflowStateError("Workflow execution step no longer exists.")
    settings = get_settings()
    base = max(1, int(settings.workflow_retry_base_seconds))
    maximum = max(base, int(settings.workflow_retry_max_seconds))
    delay = min(base * (2 ** max(0, step.attempt_count - 1)), maximum)
    retry_at = now + timedelta(seconds=delay)
    detail = reason[:4000]
    step.status = WorkflowStepStatus.RETRY_SCHEDULED
    step.next_retry_at = retry_at
    step.reason = detail
    execution.next_retry_at = retry_at
    _audit(
        db,
        AuditEventType.WORKFLOW_STEP_RETRY_SCHEDULED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "step_execution_id": str(step.id),
            "position": step.position,
            "action_type": step.action_type,
            "attempt_count": step.attempt_count,
            "max_attempts": max(1, int(settings.workflow_max_attempts)),
            "delay_seconds": delay,
            "next_retry_at": retry_at.isoformat(),
            "reason": detail,
        },
    )
    db.commit()
    db.refresh(execution)
    return execution


def process_execution(
    db: Session,
    *,
    execution: WorkflowExecution,
    actor_user_id: uuid.UUID | None = None,
    actor_membership_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> WorkflowExecution | None:
    execution_id = execution.id
    settings = get_settings()
    max_attempts = max(1, int(settings.workflow_max_attempts))

    while True:
        current_now = _now_value(now)
        db.expire_all()
        execution_row = db.get(WorkflowExecution, execution_id)
        if execution_row is None:
            return None
        if execution_row.status in _TERMINAL_EXECUTION_STATUSES:
            return execution_row
        if execution_row.status in {
            WorkflowExecutionStatus.PAUSED,
            WorkflowExecutionStatus.NEEDS_REVIEW,
        }:
            return execution_row
        if execution_row.status == WorkflowExecutionStatus.PENDING:
            execution_row.status = WorkflowExecutionStatus.RUNNING
            if execution_row.started_at is None:
                execution_row.started_at = current_now
            db.commit()
            continue
        if execution_row.status != WorkflowExecutionStatus.RUNNING:
            return execution_row

        steps = list(
            db.scalars(
                select(WorkflowStepExecution)
                .where(
                    WorkflowStepExecution.workflow_execution_id == execution_id,
                    WorkflowStepExecution.workspace_id
                    == execution_row.workspace_id,
                )
                .order_by(WorkflowStepExecution.position.asc())
            ).all()
        )
        if any(step.status == WorkflowStepStatus.RUNNING for step in steps):
            return execution_row
        actionable = [
            step
            for step in steps
            if step.status in _ACTIONABLE_STEP_STATUSES
        ]
        if not actionable:
            blocked = next(
                (
                    step
                    for step in steps
                    if step.status
                    in {
                        WorkflowStepStatus.BLOCKED,
                        WorkflowStepStatus.FAILED,
                        WorkflowStepStatus.NEEDS_REVIEW,
                    }
                ),
                None,
            )
            if blocked is not None:
                if blocked.status == WorkflowStepStatus.BLOCKED:
                    execution_row.status = WorkflowExecutionStatus.BLOCKED
                    execution_row.failure_reason = blocked.reason
                    execution_row.current_step_position = blocked.position
                elif blocked.status == WorkflowStepStatus.FAILED:
                    execution_row.status = WorkflowExecutionStatus.FAILED
                    execution_row.failure_reason = blocked.reason
                    execution_row.current_step_position = blocked.position
                else:
                    execution_row.status = WorkflowExecutionStatus.NEEDS_REVIEW
                    execution_row.current_step_position = blocked.position
                execution_row.completed_at = current_now
                execution_row.next_retry_at = None
                db.commit()
                db.refresh(execution_row)
                return execution_row
            execution_row.status = WorkflowExecutionStatus.COMPLETED
            execution_row.completed_at = current_now
            execution_row.current_step_position = None
            execution_row.next_retry_at = None
            execution_row.failure_reason = None
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_COMPLETED,
                execution=execution_row,
                actor_user_id=actor_user_id,
                event_data={"step_count": len(steps)},
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row

        next_step = actionable[0]
        if (
            next_step.status == WorkflowStepStatus.RETRY_SCHEDULED
            and next_step.next_retry_at is not None
            and next_step.next_retry_at > current_now
        ):
            execution_row.next_retry_at = next_step.next_retry_at
            db.commit()
            db.refresh(execution_row)
            return execution_row

        workflow = db.get(WorkspaceWorkflow, execution_row.workflow_id)
        if workflow is None or workflow.workspace_id != execution_row.workspace_id:
            execution_row.status = WorkflowExecutionStatus.BLOCKED
            execution_row.failure_reason = "Workflow no longer exists in this workspace."
            execution_row.completed_at = current_now
            execution_row.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_BLOCKED,
                execution=execution_row,
                actor_user_id=actor_user_id,
                event_data={"reason": execution_row.failure_reason},
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row
        if workflow.status.value == "paused":
            execution_row.status = WorkflowExecutionStatus.PAUSED
            execution_row.paused_at = current_now
            execution_row.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_PAUSED,
                execution=execution_row,
                actor_user_id=actor_user_id,
                event_data={"reason": "Workflow is paused."},
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row
        if workflow.status.value == "archived":
            return cancel_execution(
                db,
                execution=execution_row,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
                reason="Workflow was archived.",
            )
        if workflow.status.value != "active":
            execution_row.status = WorkflowExecutionStatus.BLOCKED
            execution_row.failure_reason = "Workflow is not active."
            execution_row.completed_at = current_now
            execution_row.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_BLOCKED,
                execution=execution_row,
                actor_user_id=actor_user_id,
                event_data={"reason": execution_row.failure_reason},
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row

        step_id = next_step.id
        claimed = _claim_step(
            db,
            step_id=step_id,
            workspace_id=execution_row.workspace_id,
            now=current_now,
        )
        if claimed:
            db.execute(
                update(WorkflowExecution)
                .where(WorkflowExecution.id == execution_id)
                .values(
                    next_retry_at=None,
                    updated_at=current_now,
                )
                .execution_options(synchronize_session=False)
            )
        db.commit()
        if not claimed:
            db.expire_all()
            return db.get(WorkflowExecution, execution_id)

        db.expire_all()
        execution_row = db.get(WorkflowExecution, execution_id)
        step = db.get(WorkflowStepExecution, step_id)
        if execution_row is None or step is None:
            return execution_row
        if execution_row.status == WorkflowExecutionStatus.PAUSED:
            _release_claim(
                db,
                step_id=step_id,
                workspace_id=execution_row.workspace_id,
                reason="Execution paused before step action.",
                now=current_now,
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row
        if execution_row.status == WorkflowExecutionStatus.CANCELLED:
            step.status = WorkflowStepStatus.CANCELLED
            step.completed_at = current_now
            step.reason = "Execution cancelled before step action."
            step.next_retry_at = None
            db.commit()
            db.refresh(execution_row)
            return execution_row
        if execution_row.status != WorkflowExecutionStatus.RUNNING:
            _release_claim(
                db,
                step_id=step_id,
                workspace_id=execution_row.workspace_id,
                reason="Execution is no longer running.",
                now=current_now,
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row

        workflow = db.get(WorkspaceWorkflow, execution_row.workflow_id)
        if workflow is None or workflow.workspace_id != execution_row.workspace_id:
            return _mark_step_blocked(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason="Workflow no longer exists in this workspace.",
                now=current_now,
                actor_user_id=actor_user_id,
            )
        if workflow.status.value == "paused":
            _release_claim(
                db,
                step_id=step_id,
                workspace_id=execution_row.workspace_id,
                reason="Workflow paused before step action.",
                now=current_now,
            )
            execution_row = db.get(WorkflowExecution, execution_id)
            execution_row.status = WorkflowExecutionStatus.PAUSED
            execution_row.paused_at = current_now
            execution_row.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_PAUSED,
                execution=execution_row,
                actor_user_id=actor_user_id,
                event_data={"reason": "Workflow is paused."},
            )
            db.commit()
            db.refresh(execution_row)
            return execution_row
        if workflow.status.value == "archived":
            return cancel_execution(
                db,
                execution=execution_row,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
                reason="Workflow was archived.",
            )
        if workflow.status.value != "active":
            return _mark_step_blocked(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason="Workflow is not active.",
                now=current_now,
                actor_user_id=actor_user_id,
            )

        step_key = step.idempotency_key
        existing_artifact = artifacts_of(execution_row).get(step_key)
        if isinstance(existing_artifact, dict):
            _complete_step(
                db,
                execution_id=execution_id,
                step_id=step_id,
                result=existing_artifact,
                now=current_now,
                actor_user_id=actor_user_id,
                replayed=True,
            )
            continue

        conditions_ok, condition_reason = evaluate_conditions(
            db,
            execution=execution_row,
            conditions=list(step.conditions or []),
        )
        if not conditions_ok:
            detail = (
                f"Condition not met for step {step.position} "
                f"({step.action_type}): {condition_reason}"
            )
            return _mark_step_blocked(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason=detail,
                now=current_now,
                actor_user_id=actor_user_id,
            )

        try:
            result = execute_step_action(
                db,
                execution=execution_row,
                step=step,
                workflow=workflow,
                trigger_payload=dict(execution_row.trigger_payload or {}),
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
            )
        except StepNeedsReview as exc:
            db.rollback()
            return _mark_step_needs_review(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason=exc.reason,
                result=exc.result,
                now=current_now,
                actor_user_id=actor_user_id,
            )
        except StepBlocked as exc:
            db.rollback()
            return _mark_step_blocked(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason=str(exc),
                now=current_now,
                actor_user_id=actor_user_id,
            )
        except (
            ServiceError,
            ValueError,
            LookupError,
            ConnectorError,
            PeopleDiscoveryUnavailableError,
            ValidationError,
        ) as exc:
            db.rollback()
            return _mark_step_blocked(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason=f"{type(exc).__name__}: {exc}",
                now=current_now,
                actor_user_id=actor_user_id,
            )
        except Exception as exc:
            db.rollback()
            logger.warning(
                "Workflow step failed unexpectedly",
                extra={
                    "event": "workflow_step_unexpected_failure",
                    "workflow_execution_id": str(execution_id),
                    "step_execution_id": str(step_id),
                    "error_type": type(exc).__name__,
                },
            )
            db.expire_all()
            step_now = db.get(WorkflowStepExecution, step_id)
            execution_now = db.get(WorkflowExecution, execution_id)
            if step_now is None or execution_now is None:
                return execution_now
            detail = (
                f"Attempt {step_now.attempt_count} failed unexpectedly: "
                f"{type(exc).__name__}: {str(exc)[:1000]}"
            )
            if step_now.attempt_count >= max_attempts:
                return _mark_step_failed(
                    db,
                    execution_id=execution_id,
                    step_id=step_id,
                    reason=detail,
                    now=current_now,
                    actor_user_id=actor_user_id,
                )
            return _schedule_retry(
                db,
                execution_id=execution_id,
                step_id=step_id,
                reason=detail,
                now=current_now,
                actor_user_id=actor_user_id,
            )
        else:
            _complete_step(
                db,
                execution_id=execution_id,
                step_id=step_id,
                result=result,
                now=current_now,
                actor_user_id=actor_user_id,
            )
            continue


def pause_execution(
    db: Session,
    *,
    execution: WorkflowExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    reason: str | None = None,
    now: datetime | None = None,
) -> WorkflowExecution:
    current_now = _now_value(now)
    if execution.status not in {
        WorkflowExecutionStatus.PENDING,
        WorkflowExecutionStatus.RUNNING,
    }:
        raise WorkflowStateError(
            "Only pending or running workflow executions can be paused."
        )
    execution.status = WorkflowExecutionStatus.PAUSED
    execution.paused_at = current_now
    execution.paused_by_membership_id = actor_membership_id
    execution.next_retry_at = None
    _audit(
        db,
        AuditEventType.WORKFLOW_EXECUTION_PAUSED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={"reason": reason or "Paused by an authorised user."},
    )
    db.commit()
    db.refresh(execution)
    return execution


def resume_execution(
    db: Session,
    *,
    execution: WorkflowExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    now: datetime | None = None,
) -> WorkflowExecution:
    current_now = _now_value(now)
    if execution.status != WorkflowExecutionStatus.PAUSED:
        raise WorkflowStateError("Only paused workflow executions can be resumed.")
    workflow = db.get(WorkspaceWorkflow, execution.workflow_id)
    if (
        workflow is None
        or workflow.workspace_id != execution.workspace_id
        or workflow.status.value != "active"
        or workflow.approved_revision != execution.workflow_revision
        or workflow.revision != execution.workflow_revision
    ):
        raise WorkflowStateError(
            "Cannot resume the execution unless its workflow is active with a "
            "current approval for the executed revision."
        )
    execution.status = (
        WorkflowExecutionStatus.RUNNING
        if execution.started_at is not None
        else WorkflowExecutionStatus.PENDING
    )
    execution.paused_at = None
    execution.paused_by_membership_id = None
    execution.resumed_by_membership_id = actor_membership_id
    _audit(
        db,
        AuditEventType.WORKFLOW_EXECUTION_RESUMED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={"resumed_by_membership_id": str(actor_membership_id) if actor_membership_id else None},
    )
    db.commit()
    db.refresh(execution)
    return execution


def cancel_execution(
    db: Session,
    *,
    execution: WorkflowExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    reason: str | None = None,
    now: datetime | None = None,
) -> WorkflowExecution:
    current_now = _now_value(now)
    if execution.status in _TERMINAL_EXECUTION_STATUSES:
        raise WorkflowStateError(
            f"Workflow execution in status '{execution.status.value}' cannot "
            "be cancelled."
        )
    if execution.status not in {
        WorkflowExecutionStatus.PENDING,
        WorkflowExecutionStatus.RUNNING,
        WorkflowExecutionStatus.PAUSED,
        WorkflowExecutionStatus.NEEDS_REVIEW,
    }:
        raise WorkflowStateError(
            "Only pending, running, paused or needs-review workflow executions "
            "can be cancelled."
        )
    detail = (reason or "Cancelled by an authorised user.")[:4000]
    execution.status = WorkflowExecutionStatus.CANCELLED
    execution.cancelled_at = current_now
    execution.cancelled_by_membership_id = actor_membership_id
    execution.completed_at = None
    execution.next_retry_at = None
    execution.failure_reason = detail
    steps = list(
        db.scalars(
            select(WorkflowStepExecution).where(
                WorkflowStepExecution.workflow_execution_id == execution.id,
                WorkflowStepExecution.workspace_id == execution.workspace_id,
                WorkflowStepExecution.status.in_(
                    (
                        WorkflowStepStatus.PENDING,
                        WorkflowStepStatus.RETRY_SCHEDULED,
                        WorkflowStepStatus.RUNNING,
                    )
                ),
            )
        ).all()
    )
    for step in steps:
        step.status = WorkflowStepStatus.CANCELLED
        step.completed_at = current_now
        step.next_retry_at = None
        step.reason = detail
    _audit(
        db,
        AuditEventType.WORKFLOW_EXECUTION_CANCELLED,
        execution=execution,
        actor_user_id=actor_user_id,
        event_data={
            "reason": detail,
            "cancelled_step_count": len(steps),
            "cancelled_by_membership_id": str(actor_membership_id)
            if actor_membership_id
            else None,
        },
    )
    db.commit()
    db.refresh(execution)
    return execution


def recover_stale_workflows(
    db: Session,
    *,
    workspace_id: uuid.UUID | None = None,
    now: datetime | None = None,
    limit: int | None = None,
) -> list[WorkflowExecution]:
    current_now = _now_value(now)
    settings = get_settings()
    stale_seconds = max(1, int(settings.workflow_stale_step_seconds))
    cutoff = current_now - timedelta(seconds=stale_seconds)
    batch = max(1, min(int(limit or (int(settings.workflow_batch_size) * 5)), 100))
    statement = select(WorkflowStepExecution.id).where(
        WorkflowStepExecution.status == WorkflowStepStatus.RUNNING,
        WorkflowStepExecution.updated_at <= cutoff,
    )
    if workspace_id is not None:
        statement = statement.where(WorkflowStepExecution.workspace_id == workspace_id)
    step_ids = list(
        db.scalars(statement.order_by(WorkflowStepExecution.updated_at.asc()).limit(batch)).all()
    )
    affected: list[WorkflowExecution] = []
    max_attempts = max(1, int(settings.workflow_max_attempts))
    for step_id in step_ids:
        db.expire_all()
        step = db.get(WorkflowStepExecution, step_id)
        if step is None or step.status != WorkflowStepStatus.RUNNING:
            continue
        execution = db.get(WorkflowExecution, step.workflow_execution_id)
        if execution is None:
            step.status = WorkflowStepStatus.FAILED
            step.reason = "Workflow execution no longer exists."
            step.completed_at = current_now
            step.next_retry_at = None
            db.commit()
            continue
        execution_id = execution.id
        if execution.status == WorkflowExecutionStatus.CANCELLED:
            step.status = WorkflowStepStatus.CANCELLED
            step.reason = "Execution cancelled while the step was running."
            step.completed_at = current_now
            step.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "outcome": "cancelled",
                },
            )
            db.commit()
            continue
        if execution.status in {
            WorkflowExecutionStatus.COMPLETED,
            WorkflowExecutionStatus.FAILED,
            WorkflowExecutionStatus.BLOCKED,
            WorkflowExecutionStatus.NEEDS_REVIEW,
        }:
            step.status = WorkflowStepStatus.CANCELLED
            step.reason = "Recovered stale running step after the execution reached a terminal outcome."
            step.completed_at = current_now
            step.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "outcome": "cancelled_after_terminal",
                },
            )
            db.commit()
            continue
        if execution.status == WorkflowExecutionStatus.PAUSED:
            step.status = WorkflowStepStatus.RETRY_SCHEDULED
            step.next_retry_at = current_now
            step.reason = "Recovered stale running step while execution was paused."
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "outcome": "retry_scheduled_while_paused",
                },
            )
            db.commit()
            db.expire_all()
            refreshed = db.get(WorkflowExecution, execution_id)
            if refreshed is not None:
                affected.append(refreshed)
            continue

        if step.attempt_count >= max_attempts:
            step.status = WorkflowStepStatus.FAILED
            step.reason = "Stale running step exceeded the maximum attempt count."
            step.completed_at = current_now
            step.next_retry_at = None
            execution.status = WorkflowExecutionStatus.FAILED
            execution.failure_reason = step.reason
            execution.current_step_position = step.position
            execution.completed_at = current_now
            execution.next_retry_at = None
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "attempt_count": step.attempt_count,
                    "outcome": "failed",
                },
            )
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_FAILED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "attempt_count": step.attempt_count,
                    "reason": step.reason,
                },
            )
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_FAILED,
                execution=execution,
                actor_user_id=None,
                event_data={"position": step.position, "reason": step.reason},
            )
            db.commit()
        else:
            step.status = WorkflowStepStatus.RETRY_SCHEDULED
            step.next_retry_at = current_now
            step.reason = "Recovered stale running step; retry scheduled."
            if execution.status == WorkflowExecutionStatus.PENDING:
                execution.status = WorkflowExecutionStatus.RUNNING
            execution.next_retry_at = current_now
            _audit(
                db,
                AuditEventType.WORKFLOW_STEP_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                    "attempt_count": step.attempt_count,
                    "outcome": "retry_scheduled",
                },
            )
            _audit(
                db,
                AuditEventType.WORKFLOW_EXECUTION_RECOVERED,
                execution=execution,
                actor_user_id=None,
                event_data={
                    "step_execution_id": str(step.id),
                    "position": step.position,
                },
            )
            db.commit()
        db.expire_all()
        refreshed = db.get(WorkflowExecution, execution_id)
        if refreshed is not None:
            affected.append(refreshed)
    return affected


# Convenient alias used by callers/tasks.
recover_stale_executions = recover_stale_workflows


def list_due_executions(
    db: Session,
    *,
    limit: int | None = None,
    now: datetime | None = None,
) -> list[WorkflowExecution]:
    current_now = _now_value(now)
    settings = get_settings()
    batch = max(1, min(int(limit or settings.workflow_batch_size), 100))
    return list(
        db.scalars(
            select(WorkflowExecution)
            .where(
                WorkflowExecution.status.in_(
                    (
                        WorkflowExecutionStatus.PENDING,
                        WorkflowExecutionStatus.RUNNING,
                    )
                ),
                or_(
                    WorkflowExecution.next_retry_at.is_(None),
                    WorkflowExecution.next_retry_at <= current_now,
                ),
            )
            .order_by(WorkflowExecution.created_at.asc())
            .limit(batch)
        ).all()
    )


def process_due_executions(
    db: Session,
    *,
    limit: int | None = None,
    actor_user_id: uuid.UUID | None = None,
    actor_membership_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> list[WorkflowExecution]:
    recover_stale_workflows(db, now=now, limit=limit)
    results: list[WorkflowExecution] = []
    for execution in list_due_executions(db, limit=limit, now=now):
        execution_id = execution.id
        try:
            processed = process_execution(
                db,
                execution=execution,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
                now=now,
            )
            if processed is not None:
                results.append(processed)
        except Exception:
            db.rollback()
            logger.exception(
                "Workflow execution processing failed",
                extra={
                    "event": "workflow_execution_processing_failed",
                    "workflow_execution_id": str(execution_id),
                },
            )
            refreshed = db.get(WorkflowExecution, execution_id)
            if refreshed is not None:
                results.append(refreshed)
    return results
