"""Validated condition evaluation for acquisition workflow steps.

Only the supported condition set is implemented. Conditions read workspace-
scoped state and prior step artifacts; they never mutate records.
"""
from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.conversation import Conversation, ReplyClassification
from app.models.delivery import WorkspaceDeliverySettings
from app.models.enums import (
    CampaignApprovalStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    QualificationStatus,
    ReplyClassificationCategory,
    WorkflowConditionType,
)
from app.models.intelligence import Contact
from app.models.lead import WorkspaceLead
from app.models.outreach import (
    CampaignApproval,
    CampaignRecipient,
    ContactSuppression,
    OutreachCampaign,
)
from app.services import outreach
from app.services.workflow_common import (
    StepBlocked,
    as_uuid,
    context_lead_ids,
    context_qualified_lead_ids,
    resolve_campaign_id,
)

_STOP_REPLY_CATEGORIES = (
    ReplyClassificationCategory.UNSUBSCRIBE,
    ReplyClassificationCategory.COMPLAINT,
    ReplyClassificationCategory.NEGATIVE_RESPONSE,
)


def _campaign(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
) -> OutreachCampaign:
    campaign = db.get(OutreachCampaign, campaign_id)
    if campaign is None or campaign.workspace_id != workspace_id:
        raise StepBlocked("Campaign not found in this workspace.")
    return campaign


def campaign_approval_is_current(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> bool:
    statement = select(CampaignApproval.id).where(
        CampaignApproval.campaign_id == campaign.id,
        CampaignApproval.workspace_id == campaign.workspace_id,
        CampaignApproval.campaign_revision == campaign.revision,
        CampaignApproval.status == CampaignApprovalStatus.APPROVED,
        CampaignApproval.invalidated_at.is_(None),
    )
    if campaign.sender_account_id is None:
        statement = statement.where(CampaignApproval.sender_account_id.is_(None))
    else:
        statement = statement.where(
            CampaignApproval.sender_account_id == campaign.sender_account_id
        )
    return db.scalar(statement.limit(1)) is not None


def _required_campaign(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> OutreachCampaign:
    campaign_id = resolve_campaign_id(
        execution,
        explicit=condition.get("campaign_id"),
    )
    if campaign_id is None:
        raise StepBlocked(
            "No campaign is in scope for this condition. Provide campaign_id "
            "or run a campaign preparation step first."
        )
    return _campaign(
        db,
        workspace_id=execution.workspace_id,
        campaign_id=campaign_id,
    )


def _optional_campaign(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> OutreachCampaign | None:
    campaign_id = resolve_campaign_id(
        execution,
        explicit=condition.get("campaign_id"),
    )
    if campaign_id is None:
        return None
    return _campaign(
        db,
        workspace_id=execution.workspace_id,
        campaign_id=campaign_id,
    )


def _leads_qualified(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    if condition.get("lead_ids"):
        raw_ids = list(condition["lead_ids"])
    else:
        raw_ids = context_qualified_lead_ids(execution)
        if not raw_ids:
            raw_ids = context_lead_ids(execution)
    minimum = int(condition.get("min_count", 1))
    if not raw_ids:
        return (
            False,
            "leads_qualified: no leads are in scope for this condition "
            f"(required at least {minimum} qualified lead(s)).",
        )
    lead_ids: list[uuid.UUID] = []
    for item in raw_ids:
        text = str(item)
        try:
            lead_ids.append(uuid.UUID(text))
        except ValueError:
            continue
    if not lead_ids:
        return False, "leads_qualified: no valid leads are in scope."
    count = int(
        db.scalar(
            select(func.count())
            .select_from(WorkspaceLead)
            .where(
                WorkspaceLead.workspace_id == execution.workspace_id,
                WorkspaceLead.id.in_(lead_ids),
                WorkspaceLead.archived_at.is_(None),
                WorkspaceLead.qualification_status
                == QualificationStatus.QUALIFIED,
            )
        )
        or 0
    )
    if count >= minimum:
        return True, None
    return (
        False,
        f"leads_qualified: {count} qualified lead(s) in scope, required at "
        f"least {minimum}.",
    )


def _campaign_approved(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    campaign = _required_campaign(db, execution=execution, condition=condition)
    if campaign.status not in {CampaignStatus.APPROVED, CampaignStatus.ACTIVE}:
        return (
            False,
            "campaign_approved: campaign status is "
            f"'{campaign.status.value}', expected approved or active.",
        )
    if not campaign_approval_is_current(db, campaign=campaign):
        return (
            False,
            "campaign_approved: no current non-invalidated campaign approval "
            "exists for the campaign revision.",
        )
    return True, None


def _campaign_status(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    campaign = _required_campaign(db, execution=execution, condition=condition)
    expected = str(condition.get("status") or "")
    if campaign.status.value != expected:
        return (
            False,
            "campaign_status: campaign status is "
            f"'{campaign.status.value}', expected '{expected}'.",
        )
    return True, None


def _recipients_eligible(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    campaign = _required_campaign(db, execution=execution, condition=condition)
    minimum = int(condition.get("min_count", 1))
    recipients = list(
        db.scalars(
            select(CampaignRecipient).where(
                CampaignRecipient.campaign_id == campaign.id,
                CampaignRecipient.workspace_id == execution.workspace_id,
            )
        ).all()
    )
    eligible_count = 0
    for recipient in recipients:
        if recipient.status != CampaignRecipientStatus.APPROVED:
            continue
        if recipient.follow_up_blocked:
            continue
        contact = db.get(Contact, recipient.contact_id)
        if contact is None or contact.owner_workspace_id != execution.workspace_id:
            continue
        eligibility = outreach.evaluate_recipient_eligibility(
            db,
            workspace_id=execution.workspace_id,
            contact=contact,
        )
        if eligibility.eligible and eligibility.status == CampaignRecipientStatus.APPROVED:
            eligible_count += 1
    if eligible_count >= minimum:
        return True, None
    return (
        False,
        f"recipients_eligible: {eligible_count} eligible approved "
        f"recipient(s), required at least {minimum}.",
    )


def _no_stop_signals(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    settings = get_settings()
    if settings.email_delivery_global_stop:
        return False, "no_stop_signals: global email delivery emergency stop is enabled."
    workspace_settings = db.scalar(
        select(WorkspaceDeliverySettings).where(
            WorkspaceDeliverySettings.workspace_id == execution.workspace_id
        )
    )
    if workspace_settings is not None and workspace_settings.emergency_stop:
        return False, "no_stop_signals: workspace email delivery emergency stop is enabled."

    campaign = _optional_campaign(db, execution=execution, condition=condition)
    recipient_filter = []
    if campaign is not None:
        recipient_filter.append(CampaignRecipient.campaign_id == campaign.id)
    blocked_recipient = db.scalar(
        select(CampaignRecipient.id)
        .where(
            CampaignRecipient.workspace_id == execution.workspace_id,
            *recipient_filter,
            or_(
                CampaignRecipient.follow_up_blocked.is_(True),
                CampaignRecipient.status == CampaignRecipientStatus.OPTED_OUT,
            ),
        )
        .limit(1)
    )
    if blocked_recipient is not None:
        return (
            False,
            "no_stop_signals: a campaign recipient has a follow-up block or "
            "opt-out stop signal.",
        )

    if campaign is not None:
        recipient_emails = list(
            db.scalars(
                select(CampaignRecipient.normalized_email).where(
                    CampaignRecipient.campaign_id == campaign.id,
                    CampaignRecipient.workspace_id == execution.workspace_id,
                )
            ).all()
        )
        if recipient_emails:
            suppression = db.scalar(
                select(ContactSuppression.id)
                .where(
                    ContactSuppression.workspace_id == execution.workspace_id,
                    ContactSuppression.normalized_email.in_(recipient_emails),
                )
                .limit(1)
            )
            if suppression is not None:
                return (
                    False,
                    "no_stop_signals: a campaign recipient email address is "
                    "suppressed.",
                )

    reply_statement = (
        select(ReplyClassification.id)
        .select_from(ReplyClassification)
        .join(
            Conversation,
            Conversation.id == ReplyClassification.conversation_id,
        )
        .where(
            ReplyClassification.workspace_id == execution.workspace_id,
            Conversation.workspace_id == execution.workspace_id,
            ReplyClassification.category.in_(tuple(_STOP_REPLY_CATEGORIES)),
        )
    )
    if campaign is not None:
        reply_statement = reply_statement.where(
            Conversation.campaign_id == campaign.id
        )
    if db.scalar(reply_statement.limit(1)) is not None:
        return (
            False,
            "no_stop_signals: a stop-signal reply classification "
            "(unsubscribe, complaint or negative response) exists in scope.",
        )
    return True, None


def _has_replies(
    db: Session,
    *,
    execution: Any,
    condition: dict[str, Any],
) -> tuple[bool, str | None]:
    campaign = _optional_campaign(db, execution=execution, condition=condition)
    minimum = int(condition.get("min_count", 1))
    category = condition.get("category")
    statement = select(func.count(func.distinct(Conversation.id))).select_from(
        Conversation
    )
    if category:
        statement = statement.join(
            ReplyClassification,
            ReplyClassification.conversation_id == Conversation.id,
        ).where(
            Conversation.workspace_id == execution.workspace_id,
            ReplyClassification.workspace_id == execution.workspace_id,
            ReplyClassification.category
            == ReplyClassificationCategory(str(category)),
        )
    else:
        statement = statement.where(
            Conversation.workspace_id == execution.workspace_id,
            Conversation.last_inbound_at.is_not(None),
        )
    if campaign is not None:
        statement = statement.where(Conversation.campaign_id == campaign.id)
    count = int(db.scalar(statement) or 0)
    if count >= minimum:
        return True, None
    label = f" classified as '{category}'" if category else ""
    return (
        False,
        f"has_replies: {count} conversation(s) with replies{label}, required "
        f"at least {minimum}.",
    )


_CONDITION_HANDLERS = {
    WorkflowConditionType.LEADS_QUALIFIED.value: _leads_qualified,
    WorkflowConditionType.CAMPAIGN_APPROVED.value: _campaign_approved,
    WorkflowConditionType.CAMPAIGN_STATUS.value: _campaign_status,
    WorkflowConditionType.RECIPIENTS_ELIGIBLE.value: _recipients_eligible,
    WorkflowConditionType.NO_STOP_SIGNALS.value: _no_stop_signals,
    WorkflowConditionType.HAS_REPLIES.value: _has_replies,
}


def evaluate_conditions(
    db: Session,
    *,
    execution: Any,
    conditions: list[dict[str, Any]] | None,
) -> tuple[bool, str | None]:
    for condition in conditions or []:
        if not isinstance(condition, dict):
            return False, "A workflow condition is malformed."
        condition_type = str(condition.get("type") or "")
        handler = _CONDITION_HANDLERS.get(condition_type)
        if handler is None:
            return (
                False,
                f"Unsupported workflow condition '{condition_type}'.",
            )
        try:
            satisfied, reason = handler(
                db,
                execution=execution,
                condition=condition,
            )
        except StepBlocked as exc:
            return False, str(exc)
        except Exception as exc:  # domain validation during evaluation
            return (
                False,
                f"Condition '{condition_type}' could not be evaluated: "
                f"{type(exc).__name__}: {str(exc)[:500]}",
            )
        if not satisfied:
            return False, reason or f"Condition '{condition_type}' was not met."
    return True, None
