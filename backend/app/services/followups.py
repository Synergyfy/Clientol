"""Finite, approval-bound campaign follow-up sequence helpers.

A campaign may define zero or more ordered follow-up steps. A step is scheduled
only after the preceding campaign message (or previous follow-up) has been
accepted by SMTP. Each scheduled step owns one DeliveryAttempt row so all SMTP
submission, retry, uncertain-outcome and recovery semantics stay in the single
delivery engine.
"""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import make_msgid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.delivery import CampaignExecution, DeliveryAttempt
from app.models.enums import (
    AuditEventType,
    CampaignMessageFormat,
    CampaignRecipientStatus,
    CampaignStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    FollowUpProgressionStatus,
    FollowUpRunStatus,
)
from app.models.followup import (
    CampaignFollowUpProgression,
    CampaignFollowUpRun,
    CampaignFollowUpStep,
)
from app.models.outreach import CampaignRecipient, OutreachCampaign
from app.models.sender_account import SenderAccount
from app.schemas.followup import (
    FollowUpProgressResponse,
    FollowUpRunResponse,
    FollowUpSequenceResponse,
    FollowUpSequenceUpdate,
    FollowUpStepResponse,
)
from app.services import outreach
from app.services.audit import record_audit_event
from app.services.errors import CampaignStateError, CampaignValidationError

SUPPORTED_TEMPLATE_VARIABLES = frozenset(
    {
        "recipient_name",
        "organisation_name",
        "campaign_name",
        "sender_name",
    }
)
_TEMPLATE_TOKEN = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")
_EDITABLE_STATUSES = {
    CampaignStatus.DRAFT,
    CampaignStatus.IN_REVIEW,
    CampaignStatus.APPROVED,
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _bounds() -> tuple[int, int, int]:
    settings = get_settings()
    max_steps = int(getattr(settings, "email_followup_max_steps", 5))
    min_delay = int(getattr(settings, "email_followup_min_delay_seconds", 300))
    max_delay = int(
        getattr(settings, "email_followup_max_delay_seconds", 2_592_000)
    )
    return max_steps, min_delay, max_delay


def validate_template(
    template: str | None,
    *,
    field: str,
    max_length: int,
    single_line: bool = False,
) -> str:
    cleaned = (template or "").strip()
    if not cleaned:
        raise CampaignValidationError(f"Follow-up {field} is required.")
    if len(cleaned) > max_length:
        raise CampaignValidationError(
            f"Follow-up {field} must be at most {max_length} characters."
        )
    if single_line and ("\r" in cleaned or "\n" in cleaned):
        raise CampaignValidationError(
            f"Follow-up {field} cannot contain line breaks."
        )
    leftover = _TEMPLATE_TOKEN.sub("", cleaned)
    if "{{" in leftover or "}}" in leftover:
        raise CampaignValidationError(
            f"Follow-up {field} contains a malformed template variable."
        )
    for match in _TEMPLATE_TOKEN.finditer(cleaned):
        name = match.group(1)
        if name not in SUPPORTED_TEMPLATE_VARIABLES:
            allowed = ", ".join(sorted(SUPPORTED_TEMPLATE_VARIABLES))
            raise CampaignValidationError(
                f"Unsupported template variable '{{{{{name}}}}}' in follow-up "
                f"{field}. Supported variables: {allowed}."
            )
    return cleaned


def _template_values(
    *,
    recipient: CampaignRecipient,
    campaign: OutreachCampaign,
    sender: SenderAccount | None,
) -> dict[str, str]:
    return {
        "recipient_name": recipient.recipient_name or "",
        "organisation_name": recipient.organisation_name or "",
        "campaign_name": campaign.name or "",
        "sender_name": (sender.from_name or "") if sender is not None else "",
    }


def render_template(template: str, *, values: dict[str, str]) -> str:
    """Render only known variables; unknown/missing values become empty text.

    Missing personal data is never invented (for example no guessed first name
    or fallback salutation is added).
    """
    return _TEMPLATE_TOKEN.sub(
        lambda match: values.get(match.group(1), ""),
        template,
    )


def render_step_content(
    *,
    step: CampaignFollowUpStep,
    recipient: CampaignRecipient,
    campaign: OutreachCampaign,
    sender: SenderAccount | None,
) -> tuple[str, str]:
    values = _template_values(
        recipient=recipient,
        campaign=campaign,
        sender=sender,
    )
    subject = " ".join(render_template(step.subject_template, values=values).split())
    body = render_template(step.body_template, values=values).strip()
    if not subject:
        raise CampaignValidationError("Rendered follow-up subject is empty.")
    if not body:
        raise CampaignValidationError("Rendered follow-up body is empty.")
    return subject, body


def _normalize_sequence_payload(
    payload: FollowUpSequenceUpdate,
) -> list[dict]:
    max_steps, min_delay, max_delay = _bounds()
    if len(payload.steps) > max_steps:
        raise CampaignValidationError(
            f"A follow-up sequence can contain at most {max_steps} steps."
        )
    normalized: list[dict] = []
    for index, item in enumerate(payload.steps, start=1):
        if item.position is not None and item.position != index:
            raise CampaignValidationError(
                "Follow-up step positions must be contiguous and ordered "
                "starting at 1."
            )
        if item.delay_seconds < min_delay or item.delay_seconds > max_delay:
            raise CampaignValidationError(
                f"Follow-up step {index} delay must be between {min_delay} and "
                f"{max_delay} seconds."
            )
        subject_template = validate_template(
            item.subject_template,
            field="subject_template",
            max_length=500,
            single_line=True,
        )
        body_template = validate_template(
            item.body_template,
            field="body_template",
            max_length=50_000,
        )
        normalized.append(
            {
                "position": index,
                "delay_seconds": item.delay_seconds,
                "subject_template": subject_template,
                "body_template": body_template,
                "body_format": item.body_format,
            }
        )
    return normalized


def list_steps(
    db: Session,
    *,
    campaign_id: uuid.UUID,
) -> list[CampaignFollowUpStep]:
    return list(
        db.scalars(
            select(CampaignFollowUpStep)
            .where(CampaignFollowUpStep.campaign_id == campaign_id)
            .order_by(CampaignFollowUpStep.position.asc())
        ).all()
    )


def validate_campaign_sequence(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> None:
    steps = list_steps(db, campaign_id=campaign.id)
    max_steps, min_delay, max_delay = _bounds()
    if len(steps) > max_steps:
        raise CampaignValidationError(
            f"A follow-up sequence can contain at most {max_steps} steps."
        )
    expected_positions = list(range(1, len(steps) + 1))
    if [step.position for step in steps] != expected_positions:
        raise CampaignValidationError(
            "Follow-up step positions must be contiguous and ordered starting "
            "at 1."
        )
    for step in steps:
        if step.workspace_id != campaign.workspace_id:
            raise CampaignValidationError(
                "A follow-up step does not belong to this workspace."
            )
        if step.delay_seconds < min_delay or step.delay_seconds > max_delay:
            raise CampaignValidationError(
                f"Follow-up step {step.position} delay must be between "
                f"{min_delay} and {max_delay} seconds."
            )
        validate_template(
            step.subject_template,
            field="subject_template",
            max_length=500,
            single_line=True,
        )
        validate_template(
            step.body_template,
            field="body_template",
            max_length=50_000,
        )


def sequence_response(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> FollowUpSequenceResponse:
    max_steps, min_delay, max_delay = _bounds()
    steps = list_steps(db, campaign_id=campaign.id)
    return FollowUpSequenceResponse(
        campaign_id=campaign.id,
        revision=campaign.revision,
        max_steps=max_steps,
        min_delay_seconds=min_delay,
        max_delay_seconds=max_delay,
        steps=[FollowUpStepResponse.model_validate(step) for step in steps],
    )


def update_sequence(
    db: Session,
    *,
    campaign: OutreachCampaign,
    payload: FollowUpSequenceUpdate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> list[CampaignFollowUpStep]:
    if campaign.status not in _EDITABLE_STATUSES:
        raise CampaignStateError(
            f"Campaigns in status '{campaign.status.value}' cannot edit "
            "follow-up sequences."
        )
    normalized = _normalize_sequence_payload(payload)
    existing = list_steps(db, campaign_id=campaign.id)
    existing_signature = [
        (
            step.position,
            step.delay_seconds,
            step.subject_template,
            step.body_template,
            step.body_format,
        )
        for step in existing
    ]
    new_signature = [
        (
            item["position"],
            item["delay_seconds"],
            item["subject_template"],
            item["body_template"],
            item["body_format"],
        )
        for item in normalized
    ]
    if existing_signature == new_signature:
        return existing

    has_progression = db.scalar(
        select(CampaignFollowUpProgression.id)
        .where(
            CampaignFollowUpProgression.workspace_id == campaign.workspace_id,
            CampaignFollowUpProgression.campaign_id == campaign.id,
        )
        .limit(1)
    )
    if has_progression is not None:
        raise CampaignStateError(
            "A follow-up sequence cannot be replaced after execution has "
            "scheduled follow-ups for recipients."
        )

    outreach._apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="follow_up_sequence_updated",
    )
    for step in existing:
        db.delete(step)
    db.flush()
    steps: list[CampaignFollowUpStep] = []
    for item in normalized:
        step = CampaignFollowUpStep(
            workspace_id=campaign.workspace_id,
            campaign_id=campaign.id,
            position=item["position"],
            delay_seconds=item["delay_seconds"],
            subject_template=item["subject_template"],
            body_template=item["body_template"],
            body_format=item["body_format"],
            created_by_membership_id=actor_membership_id,
            updated_by_membership_id=actor_membership_id,
        )
        db.add(step)
        steps.append(step)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_SEQUENCE_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={
                "campaign_revision": campaign.revision,
                "step_count": len(steps),
                "delays": [item["delay_seconds"] for item in normalized],
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    for step in steps:
        db.refresh(step)
    return steps


def get_progression(
    db: Session,
    *,
    execution_id: uuid.UUID,
    recipient_id: uuid.UUID,
) -> CampaignFollowUpProgression | None:
    return db.scalar(
        select(CampaignFollowUpProgression).where(
            CampaignFollowUpProgression.campaign_execution_id == execution_id,
            CampaignFollowUpProgression.campaign_recipient_id == recipient_id,
        )
    )


def get_run(
    db: Session,
    *,
    run_id: uuid.UUID,
) -> CampaignFollowUpRun | None:
    return db.get(CampaignFollowUpRun, run_id)


def _schedule_run(
    db: Session,
    *,
    progression: CampaignFollowUpProgression,
    step: CampaignFollowUpStep,
    accepted_at: datetime,
    actor_user_id: uuid.UUID | None,
) -> CampaignFollowUpRun | None:
    existing = db.scalar(
        select(CampaignFollowUpRun).where(
            CampaignFollowUpRun.progression_id == progression.id,
            CampaignFollowUpRun.step_position == step.position,
        )
    )
    if existing is not None:
        return existing
    execution = db.get(CampaignExecution, progression.campaign_execution_id)
    campaign = db.get(OutreachCampaign, progression.campaign_id)
    recipient = db.get(CampaignRecipient, progression.campaign_recipient_id)
    if execution is None or campaign is None or recipient is None:
        return None
    if (
        execution.workspace_id != progression.workspace_id
        or campaign.workspace_id != progression.workspace_id
        or recipient.workspace_id != progression.workspace_id
    ):
        return None
    if execution.campaign_id != campaign.id or recipient.campaign_id != campaign.id:
        return None
    accepted_at = _aware(accepted_at)
    due_at = accepted_at + timedelta(seconds=step.delay_seconds)
    run: CampaignFollowUpRun | None = None
    try:
        with db.begin_nested():
            run = CampaignFollowUpRun(
                workspace_id=progression.workspace_id,
                campaign_id=progression.campaign_id,
                campaign_execution_id=progression.campaign_execution_id,
                campaign_recipient_id=progression.campaign_recipient_id,
                progression_id=progression.id,
                sequence_step_id=step.id,
                step_position=step.position,
                status=FollowUpRunStatus.SCHEDULED,
                scheduled_at=accepted_at,
                due_at=due_at,
            )
            db.add(run)
            db.flush()
            idempotency_key = (
                f"campaign:{campaign.id}:execution:{execution.id}:"
                f"revision:{campaign.revision}:recipient:{recipient.id}:"
                f"followup:{step.position}"
            )
            attempt = DeliveryAttempt(
                workspace_id=progression.workspace_id,
                campaign_id=campaign.id,
                campaign_execution_id=execution.id,
                campaign_recipient_id=recipient.id,
                campaign_revision=campaign.revision,
                sender_account_id=execution.sender_account_id,
                follow_up_run_id=run.id,
                idempotency_key=idempotency_key,
                status=DeliveryAttemptStatus.PENDING,
                next_retry_at=due_at,
                message_id_header=make_msgid(idstring=f"clientol.fu.{run.id.hex}"),
            )
            db.add(attempt)
            db.flush()
    except IntegrityError:
        run = db.scalar(
            select(CampaignFollowUpRun).where(
                CampaignFollowUpRun.progression_id == progression.id,
                CampaignFollowUpRun.step_position == step.position,
            )
        )
        return run
    record_audit_event(
        db,
        AuditEventType.FOLLOW_UP_SCHEDULED,
        actor_user_id=actor_user_id,
        workspace_id=progression.workspace_id,
        target_type="follow_up_run",
        target_id=str(run.id),
        event_data={
            "campaign_id": str(campaign.id),
            "campaign_recipient_id": str(recipient.id),
            "step_position": step.position,
            "due_at": due_at.isoformat(),
            "delay_seconds": step.delay_seconds,
        },
    )
    return run


def on_initial_attempt_accepted(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    accepted_at: datetime,
    actor_user_id: uuid.UUID | None = None,
) -> CampaignFollowUpProgression | None:
    if attempt.follow_up_run_id is not None:
        return None
    campaign = db.get(OutreachCampaign, attempt.campaign_id)
    execution = db.get(CampaignExecution, attempt.campaign_execution_id)
    recipient = db.scalar(
        select(CampaignRecipient)
        .where(CampaignRecipient.id == attempt.campaign_recipient_id)
        .execution_options(populate_existing=True)
    )
    if campaign is None or execution is None or recipient is None:
        return None
    if (
        campaign.workspace_id != attempt.workspace_id
        or execution.workspace_id != attempt.workspace_id
        or recipient.workspace_id != attempt.workspace_id
    ):
        return None
    if recipient.follow_up_blocked or recipient.status in {
        CampaignRecipientStatus.REPLIED,
        CampaignRecipientStatus.OPTED_OUT,
    }:
        return None
    steps = list_steps(db, campaign_id=campaign.id)
    if not steps:
        return None
    progression = get_progression(
        db,
        execution_id=execution.id,
        recipient_id=recipient.id,
    )
    if progression is None:
        try:
            with db.begin_nested():
                progression = CampaignFollowUpProgression(
                    workspace_id=attempt.workspace_id,
                    campaign_id=campaign.id,
                    campaign_execution_id=execution.id,
                    campaign_recipient_id=recipient.id,
                    status=FollowUpProgressionStatus.ACTIVE,
                    next_step_position=1,
                )
                db.add(progression)
                db.flush()
        except IntegrityError:
            progression = get_progression(
                db,
                execution_id=execution.id,
                recipient_id=recipient.id,
            )
    if progression is None:
        return None
    progression = db.scalar(
        select(CampaignFollowUpProgression)
        .where(CampaignFollowUpProgression.id == progression.id)
        .execution_options(populate_existing=True)
    )
    if progression is None or progression.status != FollowUpProgressionStatus.ACTIVE:
        return progression
    position = progression.next_step_position or 1
    step = next((item for item in steps if item.position == position), None)
    if step is None:
        progression.status = FollowUpProgressionStatus.COMPLETED
        progression.next_step_position = None
        progression.completed_at = _aware(accepted_at)
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_COMPLETED,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="follow_up_progression",
            target_id=str(progression.id),
            event_data={"step_count": len(steps)},
        )
        return progression
    progression.next_step_position = position
    _schedule_run(
        db,
        progression=progression,
        step=step,
        accepted_at=accepted_at,
        actor_user_id=actor_user_id,
    )
    return progression


def on_follow_up_attempt_accepted(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    run: CampaignFollowUpRun,
    accepted_at: datetime,
    actor_user_id: uuid.UUID | None = None,
) -> None:
    progression = db.scalar(
        select(CampaignFollowUpProgression)
        .where(CampaignFollowUpProgression.id == run.progression_id)
        .execution_options(populate_existing=True)
    )
    if progression is None:
        return
    if run.status != FollowUpRunStatus.ACCEPTED:
        run.status = FollowUpRunStatus.ACCEPTED
        run.completed_at = _aware(accepted_at)
        run.reason = None
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_ACCEPTED,
            actor_user_id=actor_user_id,
            workspace_id=run.workspace_id,
            target_type="follow_up_run",
            target_id=str(run.id),
            event_data={"step_position": run.step_position},
        )
    if progression.status != FollowUpProgressionStatus.ACTIVE:
        return
    steps = list_steps(db, campaign_id=progression.campaign_id)
    next_position = run.step_position + 1
    step = next((item for item in steps if item.position == next_position), None)
    if step is None:
        progression.status = FollowUpProgressionStatus.COMPLETED
        progression.next_step_position = None
        progression.reason = None
        progression.completed_at = _aware(accepted_at)
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_COMPLETED,
            actor_user_id=actor_user_id,
            workspace_id=progression.workspace_id,
            target_type="follow_up_progression",
            target_id=str(progression.id),
            event_data={"steps_completed": len(steps)},
        )
        return
    progression.next_step_position = next_position
    _schedule_run(
        db,
        progression=progression,
        step=step,
        accepted_at=accepted_at,
        actor_user_id=actor_user_id,
    )


def mark_run_retry_scheduled(
    db: Session,
    *,
    run: CampaignFollowUpRun,
    next_due_at: datetime | None,
    reason: str | None,
    now: datetime,
) -> None:
    if run.status == FollowUpRunStatus.SENDING:
        run.status = FollowUpRunStatus.SCHEDULED
        if next_due_at is not None:
            run.due_at = _aware(next_due_at)
        run.reason = (reason or "Retry scheduled.")[:300]
    elif run.status == FollowUpRunStatus.SCHEDULED and next_due_at is not None:
        run.due_at = _aware(next_due_at)
        run.reason = (reason or "")[:300] or None


def mark_run_terminal(
    db: Session,
    *,
    run: CampaignFollowUpRun,
    status: FollowUpRunStatus,
    progression_status: FollowUpProgressionStatus,
    reason: str | None,
    now: datetime,
    actor_user_id: uuid.UUID | None = None,
) -> None:
    now = _aware(now)
    run.status = status
    run.completed_at = now
    run.reason = (reason or "")[:300] or None
    progression = db.scalar(
        select(CampaignFollowUpProgression)
        .where(CampaignFollowUpProgression.id == run.progression_id)
        .execution_options(populate_existing=True)
    )
    if progression is not None and progression.status in {
        FollowUpProgressionStatus.PENDING,
        FollowUpProgressionStatus.ACTIVE,
    }:
        progression.status = progression_status
        progression.completed_at = now
        progression.reason = run.reason
    if status == FollowUpRunStatus.SKIPPED:
        event_type = AuditEventType.FOLLOW_UP_SKIPPED
    elif status == FollowUpRunStatus.BLOCKED:
        event_type = AuditEventType.FOLLOW_UP_BLOCKED
    elif status == FollowUpRunStatus.FAILED:
        event_type = AuditEventType.FOLLOW_UP_FAILED
    elif status == FollowUpRunStatus.UNCERTAIN:
        event_type = AuditEventType.FOLLOW_UP_UNCERTAIN
    elif status == FollowUpRunStatus.CANCELLED:
        event_type = AuditEventType.FOLLOW_UP_CANCELLED
    else:
        event_type = AuditEventType.FOLLOW_UP_SKIPPED
    record_audit_event(
        db,
        event_type,
        actor_user_id=actor_user_id,
        workspace_id=run.workspace_id,
        target_type="follow_up_run",
        target_id=str(run.id),
        event_data={
            "step_position": run.step_position,
            "status": status.value,
            "progression_status": progression_status.value,
            "reason": run.reason,
        },
    )


def _refresh_execution_counts_for(
    db: Session,
    *,
    execution_ids: set[uuid.UUID],
) -> None:
    if not execution_ids:
        return
    # Imported lazily: email_delivery imports this module at import time.
    from app.services import email_delivery

    for execution_id in execution_ids:
        execution = db.get(CampaignExecution, execution_id)
        if execution is not None:
            email_delivery.refresh_execution_counts(db, execution=execution)


def stop_recipient_follow_ups(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    recipient: CampaignRecipient | None,
    reason: str,
    now: datetime | None = None,
    actor_user_id: uuid.UUID | None = None,
    progression_status: FollowUpProgressionStatus = FollowUpProgressionStatus.STOPPED,
) -> int:
    """Cancel pending follow-up work for one recipient without committing.

    Only scheduled runs and pending/retry-scheduled follow-up attempts are
    cancelled. An in-flight SMTP submission (SENDING) is left to the delivery
    worker to resolve as accepted/uncertain so an outcome is never lost.
    """
    if recipient is None or recipient.workspace_id != workspace_id:
        return 0
    now = _aware(now or _now())
    runs = list(
        db.scalars(
            select(CampaignFollowUpRun).where(
                CampaignFollowUpRun.workspace_id == workspace_id,
                CampaignFollowUpRun.campaign_recipient_id == recipient.id,
                CampaignFollowUpRun.status == FollowUpRunStatus.SCHEDULED,
            )
        ).all()
    )
    execution_ids: set[uuid.UUID] = set()
    cancelled = 0
    for run in runs:
        run.status = FollowUpRunStatus.CANCELLED
        run.completed_at = now
        run.reason = (reason or "Follow-up cancelled.")[:300]
        attempt = db.scalar(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id == run.id
            )
        )
        if attempt is not None and attempt.status in {
            DeliveryAttemptStatus.PENDING,
            DeliveryAttemptStatus.RETRY_SCHEDULED,
        }:
            attempt.status = DeliveryAttemptStatus.CANCELLED
            attempt.completed_at = now
            attempt.next_retry_at = None
            attempt.failure_message = (reason or "Follow-up cancelled.")[:300]
        execution_ids.add(run.campaign_execution_id)
        cancelled += 1
    progressions = list(
        db.scalars(
            select(CampaignFollowUpProgression).where(
                CampaignFollowUpProgression.workspace_id == workspace_id,
                CampaignFollowUpProgression.campaign_recipient_id == recipient.id,
                CampaignFollowUpProgression.status.in_(
                    [
                        FollowUpProgressionStatus.PENDING,
                        FollowUpProgressionStatus.ACTIVE,
                    ]
                ),
            )
        ).all()
    )
    for progression in progressions:
        progression.status = progression_status
        progression.completed_at = now
        progression.reason = (reason or "Follow-up stopped.")[:300]
        execution_ids.add(progression.campaign_execution_id)
    if cancelled or progressions:
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_CANCELLED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="campaign_recipient",
            target_id=str(recipient.id),
            event_data={
                "cancelled_runs": cancelled,
                "reason": (reason or "")[:300],
                "progression_status": progression_status.value,
            },
        )
        db.flush()
        _refresh_execution_counts_for(db, execution_ids=execution_ids)
    return cancelled


def cancel_execution_follow_ups(
    db: Session,
    *,
    execution: CampaignExecution,
    reason: str,
    actor_user_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> int:
    now = _aware(now or _now())
    runs = list(
        db.scalars(
            select(CampaignFollowUpRun).where(
                CampaignFollowUpRun.workspace_id == execution.workspace_id,
                CampaignFollowUpRun.campaign_execution_id == execution.id,
                CampaignFollowUpRun.status == FollowUpRunStatus.SCHEDULED,
            )
        ).all()
    )
    cancelled = 0
    for run in runs:
        run.status = FollowUpRunStatus.CANCELLED
        run.completed_at = now
        run.reason = (reason or "Execution cancelled.")[:300]
        attempt = db.scalar(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id == run.id
            )
        )
        if attempt is not None and attempt.status in {
            DeliveryAttemptStatus.PENDING,
            DeliveryAttemptStatus.RETRY_SCHEDULED,
        }:
            attempt.status = DeliveryAttemptStatus.CANCELLED
            attempt.completed_at = now
            attempt.next_retry_at = None
            attempt.failure_message = (reason or "Execution cancelled.")[:300]
        cancelled += 1
    progressions = list(
        db.scalars(
            select(CampaignFollowUpProgression).where(
                CampaignFollowUpProgression.workspace_id == execution.workspace_id,
                CampaignFollowUpProgression.campaign_execution_id == execution.id,
                CampaignFollowUpProgression.status.in_(
                    [
                        FollowUpProgressionStatus.PENDING,
                        FollowUpProgressionStatus.ACTIVE,
                    ]
                ),
            )
        ).all()
    )
    for progression in progressions:
        progression.status = FollowUpProgressionStatus.CANCELLED
        progression.completed_at = now
        progression.reason = (reason or "Execution cancelled.")[:300]
    if cancelled or progressions:
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_CANCELLED,
            actor_user_id=actor_user_id,
            workspace_id=execution.workspace_id,
            target_type="campaign_execution",
            target_id=str(execution.id),
            event_data={
                "cancelled_runs": cancelled,
                "cancelled_progressions": len(progressions),
                "reason": (reason or "")[:300],
            },
        )
    return cancelled


@dataclass(frozen=True)
class FollowUpGateValidation:
    category: DeliveryFailureCategory | None = None
    message: str | None = None
    stale: bool = False

    @property
    def failed(self) -> bool:
        return self.category is not None or self.stale


def _cancel_attempt_without_send(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    reason: str,
    now: datetime,
    execution: CampaignExecution | None = None,
) -> None:
    attempt.status = DeliveryAttemptStatus.CANCELLED
    attempt.completed_at = _aware(now)
    attempt.next_retry_at = None
    attempt.failure_category = None
    attempt.failure_message = (reason or "Follow-up is no longer scheduled.")[:300]
    db.flush()
    if execution is not None:
        _refresh_execution_counts_for(db, execution_ids={execution.id})


def reconcile_follow_up_attempt(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    execution: CampaignExecution,
    now: datetime | None = None,
    actor_user_id: uuid.UUID | None = None,
) -> str:
    """Reconcile a claimable follow-up attempt against durable DB state.

    Returns ``"ready"``, ``"not_due"`` or ``"resolved"``. Stale, cancelled or
    already-completed runs never send and never mark the recipient ineligible;
    the orphaned attempt is cancelled without SMTP. The caller commits when the
    result is ``"resolved"``.
    """
    if attempt.follow_up_run_id is None:
        return "ready"
    if attempt.status not in {
        DeliveryAttemptStatus.PENDING,
        DeliveryAttemptStatus.RETRY_SCHEDULED,
    }:
        return "resolved"
    now = _aware(now or _now())
    campaign = db.get(OutreachCampaign, attempt.campaign_id)
    recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
    run = db.get(CampaignFollowUpRun, attempt.follow_up_run_id)
    progression = (
        db.get(CampaignFollowUpProgression, run.progression_id)
        if run is not None
        else None
    )
    if (
        campaign is None
        or recipient is None
        or run is None
        or progression is None
        or run.workspace_id != attempt.workspace_id
        or run.campaign_id != campaign.id
        or run.campaign_execution_id != execution.id
        or run.campaign_recipient_id != attempt.campaign_recipient_id
        or progression.workspace_id != attempt.workspace_id
        or progression.campaign_id != campaign.id
        or progression.campaign_execution_id != execution.id
        or progression.campaign_recipient_id != attempt.campaign_recipient_id
    ):
        _cancel_attempt_without_send(
            db,
            attempt=attempt,
            reason="Follow-up run is no longer valid for this recipient.",
            now=now,
            execution=execution,
        )
        record_audit_event(
            db,
            AuditEventType.FOLLOW_UP_SKIPPED,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
            event_data={
                "reason": "stale_follow_up_attempt",
                "retried": False,
            },
        )
        return "resolved"
    if run.status == FollowUpRunStatus.SCHEDULED:
        if _aware(run.due_at) > now:
            return "not_due"
        later_run = db.scalar(
            select(CampaignFollowUpRun.id)
            .where(
                CampaignFollowUpRun.progression_id == progression.id,
                CampaignFollowUpRun.step_position > run.step_position,
            )
            .limit(1)
        )
        if (
            progression.status != FollowUpProgressionStatus.ACTIVE
            or progression.next_step_position != run.step_position
            or later_run is not None
        ):
            reason = "Follow-up step is no longer awaiting delivery."
            _cancel_attempt_without_send(
                db,
                attempt=attempt,
                reason=reason,
                now=now,
                execution=execution,
            )
            mark_run_terminal(
                db,
                run=run,
                status=FollowUpRunStatus.SKIPPED,
                progression_status=FollowUpProgressionStatus.STOPPED,
                reason=reason,
                now=now,
                actor_user_id=actor_user_id,
            )
            return "resolved"
        return "ready"
    # A terminal or in-flight run with a still-claimable attempt is orphaned.
    reason = f"Follow-up step is already {run.status.value}."
    _cancel_attempt_without_send(
        db,
        attempt=attempt,
        reason=reason,
        now=now,
        execution=execution,
    )
    if run.status == FollowUpRunStatus.SENDING:
        mark_run_terminal(
            db,
            run=run,
            status=FollowUpRunStatus.SKIPPED,
            progression_status=FollowUpProgressionStatus.STOPPED,
            reason=reason,
            now=now,
            actor_user_id=actor_user_id,
        )
    return "resolved"


def validate_follow_up_for_delivery(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    execution: CampaignExecution,
    campaign: OutreachCampaign,
    sender: SenderAccount | None,
    recipient: CampaignRecipient,
    now: datetime | None = None,
) -> FollowUpGateValidation:
    """Validate follow-up linkage, sequence approval evidence and templates."""
    if attempt.follow_up_run_id is None:
        return FollowUpGateValidation()
    run = db.get(CampaignFollowUpRun, attempt.follow_up_run_id)
    progression = (
        db.get(CampaignFollowUpProgression, run.progression_id)
        if run is not None
        else None
    )
    if (
        run is None
        or progression is None
        or run.workspace_id != execution.workspace_id
        or run.campaign_id != campaign.id
        or run.campaign_execution_id != execution.id
        or run.campaign_recipient_id != recipient.id
        or progression.workspace_id != execution.workspace_id
        or progression.campaign_id != campaign.id
        or progression.campaign_execution_id != execution.id
        or progression.campaign_recipient_id != recipient.id
    ):
        return FollowUpGateValidation(
            message="Follow-up run is no longer available for this recipient.",
            stale=True,
        )
    expected_run_status = (
        FollowUpRunStatus.SENDING
        if attempt.status == DeliveryAttemptStatus.SENDING
        else FollowUpRunStatus.SCHEDULED
    )
    if run.status != expected_run_status:
        return FollowUpGateValidation(
            message="Follow-up step is stale or has already been resolved.",
            stale=True,
        )
    if (
        progression.status != FollowUpProgressionStatus.ACTIVE
        or progression.next_step_position != run.step_position
    ):
        return FollowUpGateValidation(
            message="Follow-up progression is no longer awaiting this step.",
            stale=True,
        )
    later_run = db.scalar(
        select(CampaignFollowUpRun.id)
        .where(
            CampaignFollowUpRun.progression_id == progression.id,
            CampaignFollowUpRun.step_position > run.step_position,
        )
        .limit(1)
    )
    if later_run is not None:
        return FollowUpGateValidation(
            message="A later follow-up step already exists for this recipient.",
            stale=True,
        )
    try:
        validate_campaign_sequence(db, campaign=campaign)
    except CampaignValidationError as exc:
        return FollowUpGateValidation(
            category=DeliveryFailureCategory.APPROVAL_INVALID,
            message=str(exc),
        )
    step = db.get(CampaignFollowUpStep, run.sequence_step_id)
    if (
        step is None
        or step.workspace_id != execution.workspace_id
        or step.campaign_id != campaign.id
        or step.position != run.step_position
    ):
        return FollowUpGateValidation(
            category=DeliveryFailureCategory.APPROVAL_INVALID,
            message="Follow-up step no longer matches the approved campaign sequence.",
        )
    try:
        render_step_content(
            step=step,
            recipient=recipient,
            campaign=campaign,
            sender=sender,
        )
    except CampaignValidationError as exc:
        return FollowUpGateValidation(
            category=DeliveryFailureCategory.CONFIGURATION,
            message=str(exc),
        )
    return FollowUpGateValidation()


def progress_responses(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
) -> list[FollowUpProgressResponse]:
    progressions = list(
        db.scalars(
            select(CampaignFollowUpProgression)
            .where(
                CampaignFollowUpProgression.workspace_id == workspace_id,
                CampaignFollowUpProgression.campaign_id == campaign_id,
            )
            .order_by(CampaignFollowUpProgression.created_at.asc())
        ).all()
    )
    if not progressions:
        return []
    progression_ids = [item.id for item in progressions]
    runs = list(
        db.scalars(
            select(CampaignFollowUpRun)
            .where(CampaignFollowUpRun.progression_id.in_(progression_ids))
            .order_by(CampaignFollowUpRun.step_position.asc())
        ).all()
    )
    attempts = list(
        db.scalars(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id.in_([run.id for run in runs])
            )
        ).all()
    )
    attempt_by_run = {
        attempt.follow_up_run_id: attempt
        for attempt in attempts
        if attempt.follow_up_run_id is not None
    }
    runs_by_progression: dict[uuid.UUID, list[FollowUpRunResponse]] = {}
    for run in runs:
        attempt = attempt_by_run.get(run.id)
        runs_by_progression.setdefault(run.progression_id, []).append(
            FollowUpRunResponse(
                id=run.id,
                workspace_id=run.workspace_id,
                campaign_id=run.campaign_id,
                campaign_execution_id=run.campaign_execution_id,
                campaign_recipient_id=run.campaign_recipient_id,
                progression_id=run.progression_id,
                sequence_step_id=run.sequence_step_id,
                step_position=run.step_position,
                status=run.status,
                scheduled_at=run.scheduled_at,
                due_at=run.due_at,
                completed_at=run.completed_at,
                reason=run.reason,
                delivery_attempt_id=attempt.id if attempt is not None else None,
                delivery_attempt_status=(
                    attempt.status if attempt is not None else None
                ),
                failure_category=(
                    attempt.failure_category if attempt is not None else None
                ),
                failure_message=(
                    attempt.failure_message if attempt is not None else None
                ),
            )
        )
    recipient_ids = {item.campaign_recipient_id for item in progressions}
    recipients = {
        recipient.id: recipient
        for recipient in db.scalars(
            select(CampaignRecipient).where(CampaignRecipient.id.in_(recipient_ids))
        ).all()
    }
    responses: list[FollowUpProgressResponse] = []
    for progression in progressions:
        recipient = recipients.get(progression.campaign_recipient_id)
        responses.append(
            FollowUpProgressResponse(
                id=progression.id,
                workspace_id=progression.workspace_id,
                campaign_id=progression.campaign_id,
                campaign_execution_id=progression.campaign_execution_id,
                campaign_recipient_id=progression.campaign_recipient_id,
                recipient_name=recipient.recipient_name if recipient else None,
                recipient_email=recipient.email if recipient else None,
                status=progression.status,
                next_step_position=progression.next_step_position,
                reason=progression.reason,
                completed_at=progression.completed_at,
                created_at=progression.created_at,
                updated_at=progression.updated_at,
                runs=runs_by_progression.get(progression.id, []),
            )
        )
    return responses
