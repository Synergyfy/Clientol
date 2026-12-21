"""Supported workflow trigger dispatch helpers.

Manual launch is handled by an explicit execute request. The two supported
event triggers (campaign approved, prospect qualified) are validated here and
start matching ACTIVE workspace workflows through the shared engine. Event
hooks are best-effort so an unrelated workflow configuration can never break
the underlying campaign approval or lead qualification transaction.
"""
from __future__ import annotations

import logging
import uuid
from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.enums import (
    QualificationStatus,
    WorkflowStatus,
    WorkflowTriggerType,
)
from app.models.lead import WorkspaceLead
from app.models.outreach import OutreachCampaign
from app.models.workflow import WorkflowExecution, WorkspaceWorkflow
from app.schemas.workflow import WorkflowTriggerRequest
from app.services import workflow_engine
from app.services.errors import (
    WorkflowStateError,
    WorkflowValidationError,
)
from app.services.workflow_conditions import campaign_approval_is_current

logger = logging.getLogger(__name__)


def _payload_uuid(value: Any, *, field: str) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError) as exc:
        raise WorkflowValidationError(f"{field} must be a valid UUID.") from exc


def dispatch_trigger(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    trigger_type: WorkflowTriggerType | str,
    trigger_payload: dict[str, Any],
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    idempotency_key: str | None = None,
) -> list[WorkflowExecution]:
    try:
        resolved_type = (
            trigger_type
            if isinstance(trigger_type, WorkflowTriggerType)
            else WorkflowTriggerType(str(trigger_type))
        )
    except ValueError as exc:
        raise WorkflowValidationError(
            "Unsupported workflow trigger type."
        ) from exc
    if resolved_type == WorkflowTriggerType.MANUAL:
        raise WorkflowValidationError(
            "Manual workflows are launched with an explicit execution request."
        )
    try:
        validated = WorkflowTriggerRequest(
            idempotency_key=idempotency_key,
            trigger_payload=trigger_payload,
        )
    except ValidationError as exc:
        raise WorkflowValidationError(str(exc)) from exc
    payload = dict(validated.trigger_payload)

    if resolved_type == WorkflowTriggerType.CAMPAIGN_APPROVED:
        if not payload.get("campaign_id"):
            raise WorkflowValidationError(
                "A campaign_approved trigger requires campaign_id."
            )
        campaign_id = _payload_uuid(payload["campaign_id"], field="campaign_id")
        campaign = db.get(OutreachCampaign, campaign_id)
        if campaign is None or campaign.workspace_id != workspace_id:
            raise WorkflowValidationError("Campaign not found in this workspace.")
        if campaign.status.value not in {"approved", "active"} or not campaign_approval_is_current(
            db, campaign=campaign
        ):
            raise WorkflowStateError(
                "The campaign is not currently approved; the campaign_approved "
                "trigger cannot fire."
            )
        payload["campaign_id"] = str(campaign_id)
        event_ref = f"{campaign_id}:rev:{campaign.revision}"
    else:
        if not payload.get("lead_id"):
            raise WorkflowValidationError(
                "A prospect_qualified trigger requires lead_id."
            )
        lead_id = _payload_uuid(payload["lead_id"], field="lead_id")
        lead = db.get(WorkspaceLead, lead_id)
        if lead is None or lead.workspace_id != workspace_id:
            raise WorkflowValidationError(
                "Workspace lead not found in this workspace."
            )
        if lead.qualification_status != QualificationStatus.QUALIFIED:
            raise WorkflowStateError(
                "The prospect is not qualified; the prospect_qualified trigger "
                "cannot fire."
            )
        payload["lead_id"] = str(lead_id)
        qualified_at = (
            int(lead.qualified_at.timestamp()) if lead.qualified_at else 0
        )
        event_ref = f"{lead_id}:qualified:{qualified_at}"

    workflows = list(
        db.scalars(
            select(WorkspaceWorkflow)
            .where(
                WorkspaceWorkflow.workspace_id == workspace_id,
                WorkspaceWorkflow.status == WorkflowStatus.ACTIVE,
                WorkspaceWorkflow.trigger_type == resolved_type,
            )
            .order_by(WorkspaceWorkflow.created_at.asc())
        ).all()
    )
    if validated.idempotency_key is not None and len(validated.idempotency_key) > 220:
        raise WorkflowValidationError(
            "idempotency_key must be at most 220 characters for trigger dispatch."
        )
    base_key = validated.idempotency_key or (
        f"trigger:{resolved_type.value}:{event_ref}"
    )
    executions: list[WorkflowExecution] = []
    for workflow in workflows:
        config = dict(workflow.trigger_config or {})
        if resolved_type == WorkflowTriggerType.CAMPAIGN_APPROVED:
            configured = config.get("campaign_id")
            if configured and str(configured) != payload["campaign_id"]:
                continue
        if resolved_type == WorkflowTriggerType.PROSPECT_QUALIFIED:
            configured_icp = config.get("icp_id")
            if configured_icp:
                lead = db.get(WorkspaceLead, _payload_uuid(payload["lead_id"], field="lead_id"))
                if (
                    lead is None
                    or lead.icp_id is None
                    or str(lead.icp_id) != str(configured_icp)
                ):
                    continue
        request = WorkflowTriggerRequest(
            idempotency_key=f"{base_key}:wf:{workflow.id}"[:300],
            trigger_payload=payload,
        )
        executions.append(
            workflow_engine.start_execution(
                db,
                workflow=workflow,
                payload=request,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
            )
        )
    return executions


def dispatch_campaign_approved_trigger(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> list[WorkflowExecution]:
    try:
        return dispatch_trigger(
            db,
            workspace_id=workspace_id,
            trigger_type=WorkflowTriggerType.CAMPAIGN_APPROVED,
            trigger_payload={"campaign_id": str(campaign_id)},
            actor_user_id=actor_user_id,
            actor_membership_id=actor_membership_id,
        )
    except Exception:
        db.rollback()
        logger.warning(
            "Campaign approved workflow trigger dispatch failed",
            extra={
                "event": "workflow_trigger_dispatch_failed",
                "trigger_type": WorkflowTriggerType.CAMPAIGN_APPROVED.value,
                "campaign_id": str(campaign_id),
            },
        )
        return []


def dispatch_prospect_qualified_trigger(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None = None,
) -> list[WorkflowExecution]:
    try:
        return dispatch_trigger(
            db,
            workspace_id=workspace_id,
            trigger_type=WorkflowTriggerType.PROSPECT_QUALIFIED,
            trigger_payload={"lead_id": str(lead_id)},
            actor_user_id=actor_user_id,
            actor_membership_id=actor_membership_id,
        )
    except Exception:
        db.rollback()
        logger.warning(
            "Prospect qualified workflow trigger dispatch failed",
            extra={
                "event": "workflow_trigger_dispatch_failed",
                "trigger_type": WorkflowTriggerType.PROSPECT_QUALIFIED.value,
                "lead_id": str(lead_id),
            },
        )
        return []
