import logging
import random
import smtplib
import socket
import ssl
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.credential_encryption import (
    CredentialCipher,
    CredentialEncryptionError,
)
from app.models.delivery import (
    CampaignExecution,
    DeliveryAttempt,
    WorkspaceDeliverySettings,
)
from app.models.enums import (
    AuditEventType,
    CampaignApprovalStatus,
    CampaignExecutionStatus,
    CampaignMessageFormat,
    CampaignRecipientStatus,
    CampaignStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    FollowUpProgressionStatus,
    FollowUpRunStatus,
    SenderAccountStatus,
    SenderConnectionStatus,
)
from app.models.followup import (
    CampaignFollowUpRun,
    CampaignFollowUpStep,
)
from app.models.outreach import (
    CampaignApproval,
    CampaignMessageDraft,
    CampaignRecipient,
    OutreachCampaign,
)
from app.models.intelligence import Contact
from app.models.sender_account import SenderAccount
from app.schemas.delivery import (
    CampaignExecutionResponse,
    DeliveryAttemptResponse,
)
from app.services import conversations, followups, outreach
from app.services.audit import record_audit_event
from app.services.errors import (
    CampaignValidationError,
    DeliveryConfigurationError,
    DeliveryStateError,
    DeliveryValidationError,
)


logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def get_delivery_settings(
    db: Session,
    *,
    workspace_id: uuid.UUID,
) -> WorkspaceDeliverySettings:
    settings = db.scalar(
        select(WorkspaceDeliverySettings).where(
            WorkspaceDeliverySettings.workspace_id == workspace_id
        )
    )
    if settings is not None:
        return settings
    settings = WorkspaceDeliverySettings(workspace_id=workspace_id)
    db.add(settings)
    db.flush()
    return settings


def update_delivery_settings(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload,
    actor_user_id: uuid.UUID | None,
) -> WorkspaceDeliverySettings:
    settings = get_delivery_settings(db, workspace_id=workspace_id)
    values = payload.model_dump(exclude_unset=True)
    quiet_start = values.get("quiet_hours_start", settings.quiet_hours_start)
    quiet_end = values.get("quiet_hours_end", settings.quiet_hours_end)
    if (quiet_start is None) != (quiet_end is None):
        raise DeliveryValidationError(
            "Quiet hours require both a start and an end hour."
        )
    timezone_name = values.get(
        "quiet_hours_timezone", settings.quiet_hours_timezone
    )
    try:
        ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise DeliveryValidationError(
            "Quiet-hours timezone is invalid."
        ) from exc
    for key, value in values.items():
        setattr(settings, key, value)
    settings.quiet_hours_timezone = timezone_name
    try:
        record_audit_event(
            db,
            (
                AuditEventType.DELIVERY_EMERGENCY_STOP_CHANGED
                if "emergency_stop" in values
                else AuditEventType.DELIVERY_SETTINGS_UPDATED
            ),
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="workspace_delivery_settings",
            target_id=str(settings.id),
            event_data={
                "emergency_stop": settings.emergency_stop,
                "fields": sorted(values.keys()),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(settings)
    return settings


def get_execution(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
) -> CampaignExecution | None:
    return db.scalar(
        select(CampaignExecution).where(
            CampaignExecution.workspace_id == workspace_id,
            CampaignExecution.campaign_id == campaign_id,
        )
    )


def get_attempt(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    attempt_id: uuid.UUID,
) -> DeliveryAttempt | None:
    return db.scalar(
        select(DeliveryAttempt).where(
            DeliveryAttempt.workspace_id == workspace_id,
            DeliveryAttempt.id == attempt_id,
        )
    )


def list_attempts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
    limit: int = 200,
    offset: int = 0,
) -> list[DeliveryAttempt]:
    return list(
        db.scalars(
            select(DeliveryAttempt)
            .where(
                DeliveryAttempt.workspace_id == workspace_id,
                DeliveryAttempt.campaign_id == campaign_id,
            )
            .order_by(DeliveryAttempt.created_at.asc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def _campaign_approval_current(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> bool:
    if campaign.sender_account_id is None:
        return False
    return (
        db.scalar(
            select(CampaignApproval.id).where(
                CampaignApproval.campaign_id == campaign.id,
                CampaignApproval.campaign_revision == campaign.revision,
                CampaignApproval.sender_account_id == campaign.sender_account_id,
                CampaignApproval.status == CampaignApprovalStatus.APPROVED,
            )
        )
        is not None
    )


def _sender_identity_permitted(sender: SenderAccount, settings) -> bool:
    # Fail closed: only an explicitly verified identity may deliver in
    # production. SMTP authentication alone is not ownership verification.
    if sender.identity_status.value == "verified":
        return True
    return bool(
        getattr(settings, "email_delivery_allow_unverified_senders", False)
        and getattr(settings, "app_env", "production") in {"development", "test"}
    )


def _sender_eligible(sender: SenderAccount | None, settings) -> bool:
    return bool(
        sender is not None
        and sender.account_status == SenderAccountStatus.ACTIVE
        and sender.connection_status == SenderConnectionStatus.CONNECTED
        and _sender_identity_permitted(sender, settings)
    )


def _idempotency_key(
    *,
    campaign: OutreachCampaign,
    execution: CampaignExecution,
    recipient: CampaignRecipient,
) -> str:
    return (
        f"campaign:{campaign.id}:execution:{execution.id}:"
        f"revision:{campaign.revision}:recipient:{recipient.id}"
    )


def activate_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignExecution:
    if campaign.status != CampaignStatus.APPROVED:
        raise DeliveryStateError(
            "Only approved campaigns can be activated."
        )
    existing = get_execution(
        db,
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
    )
    if existing is not None:
        raise DeliveryStateError("This campaign already has an execution.")
    if campaign.sender_account_id is None:
        raise DeliveryValidationError(
            "Assign an active, connected SMTP sender account before activation."
        )
    sender = db.get(SenderAccount, campaign.sender_account_id)
    settings = get_settings()
    if not _sender_eligible(sender, settings):
        raise DeliveryValidationError(
            "The assigned sender account is not eligible for delivery."
        )
    if not _campaign_approval_current(db, campaign=campaign):
        raise DeliveryValidationError(
            "The campaign approval is not valid for this revision and sender."
        )
    try:
        outreach._validate_campaign_ready(db, campaign=campaign)
    except CampaignValidationError:
        raise
    recipients = list(
        db.scalars(
            select(CampaignRecipient).where(
                CampaignRecipient.campaign_id == campaign.id,
                CampaignRecipient.status == CampaignRecipientStatus.APPROVED,
            )
        ).all()
    )
    if not recipients:
        raise DeliveryValidationError(
            "No approved recipients are available for delivery."
        )
    now = _now()
    execution = CampaignExecution(
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
        campaign_revision=campaign.revision,
        sender_account_id=sender.id,
        status=CampaignExecutionStatus.ACTIVE,
        requested_at=now,
        started_at=now,
        actor_membership_id=actor_membership_id,
        recipient_count=len(recipients),
        pending_count=len(recipients),
    )
    db.add(execution)
    db.flush()
    for recipient in recipients:
        key = _idempotency_key(
            campaign=campaign,
            execution=execution,
            recipient=recipient,
        )
        draft = db.scalar(
            select(CampaignMessageDraft).where(
                CampaignMessageDraft.campaign_id == campaign.id,
                CampaignMessageDraft.recipient_id == recipient.id,
            )
        )
        if draft is None:
            raise DeliveryValidationError(
                "Every approved recipient requires a message draft."
            )
        attempt = DeliveryAttempt(
            workspace_id=campaign.workspace_id,
            campaign_id=campaign.id,
            campaign_execution_id=execution.id,
            campaign_recipient_id=recipient.id,
            campaign_revision=campaign.revision,
            sender_account_id=sender.id,
            idempotency_key=key,
            status=DeliveryAttemptStatus.PENDING,
            message_id_header=make_msgid(idstring=f"clientol.{recipient.id.hex}"),
        )
        db.add(attempt)
        recipient.status = CampaignRecipientStatus.QUEUED
        record_audit_event(
            db,
            AuditEventType.DELIVERY_ATTEMPT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
            event_data={"campaign_id": str(campaign.id)},
        )
    campaign.status = CampaignStatus.ACTIVE
    campaign.updated_by_membership_id = actor_membership_id
    record_audit_event(
        db,
        AuditEventType.DELIVERY_EXECUTION_ACTIVATED,
        actor_user_id=actor_user_id,
        workspace_id=campaign.workspace_id,
        target_type="campaign_execution",
        target_id=str(execution.id),
        event_data={
            "campaign_id": str(campaign.id),
            "campaign_revision": campaign.revision,
            "sender_account_id": str(sender.id),
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(execution)
    return execution


def pause_execution(
    db: Session,
    *,
    execution: CampaignExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignExecution:
    if execution.status != CampaignExecutionStatus.ACTIVE:
        raise DeliveryStateError("Only active executions can be paused.")
    execution.status = CampaignExecutionStatus.PAUSED
    execution.paused_at = _now()
    campaign = db.get(OutreachCampaign, execution.campaign_id)
    if campaign is not None:
        campaign.status = CampaignStatus.PAUSED
        campaign.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.DELIVERY_EXECUTION_PAUSED,
            actor_user_id=actor_user_id,
            workspace_id=execution.workspace_id,
            target_type="campaign_execution",
            target_id=str(execution.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(execution)
    return execution


def resume_execution(
    db: Session,
    *,
    execution: CampaignExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignExecution:
    if execution.status != CampaignExecutionStatus.PAUSED:
        raise DeliveryStateError("Only paused executions can be resumed.")
    execution.status = CampaignExecutionStatus.ACTIVE
    execution.paused_at = None
    campaign = db.get(OutreachCampaign, execution.campaign_id)
    if campaign is not None:
        campaign.status = CampaignStatus.ACTIVE
        campaign.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.DELIVERY_EXECUTION_RESUMED,
            actor_user_id=actor_user_id,
            workspace_id=execution.workspace_id,
            target_type="campaign_execution",
            target_id=str(execution.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(execution)
    return execution


def cancel_execution(
    db: Session,
    *,
    execution: CampaignExecution,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignExecution:
    if execution.status not in {
        CampaignExecutionStatus.ACTIVE,
        CampaignExecutionStatus.PAUSED,
    }:
        raise DeliveryStateError(
            "Only active or paused executions can be cancelled."
        )
    now = _now()
    execution.status = CampaignExecutionStatus.CANCELLED
    execution.cancelled_at = now
    campaign = db.get(OutreachCampaign, execution.campaign_id)
    if campaign is not None:
        campaign.status = CampaignStatus.CANCELLED
        campaign.cancelled_at = now
        campaign.updated_by_membership_id = actor_membership_id
    attempts = list(
        db.scalars(
            select(DeliveryAttempt).where(
                DeliveryAttempt.campaign_execution_id == execution.id,
                DeliveryAttempt.status.in_(
                    [
                        DeliveryAttemptStatus.PENDING,
                        DeliveryAttemptStatus.RETRY_SCHEDULED,
                    ]
                ),
            )
        ).all()
    )
    for attempt in attempts:
        attempt.status = DeliveryAttemptStatus.CANCELLED
        attempt.completed_at = now
        attempt.failure_category = None
        attempt.failure_message = "The campaign execution was cancelled."
    followups.cancel_execution_follow_ups(
        db,
        execution=execution,
        reason="The campaign execution was cancelled.",
        actor_user_id=actor_user_id,
        now=now,
    )
    record_audit_event(
        db,
        AuditEventType.DELIVERY_EXECUTION_CANCELLED,
        actor_user_id=actor_user_id,
        workspace_id=execution.workspace_id,
        target_type="campaign_execution",
        target_id=str(execution.id),
        event_data={"cancelled_attempts": len(attempts)},
    )
    _refresh_execution_counts(db, execution=execution)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(execution)
    return execution


@dataclass(frozen=True)
class GateDecision:
    allowed: bool
    permanent: bool = False
    category: DeliveryFailureCategory | None = None
    message: str = ""
    retry_at: datetime | None = None
    follow_up_stale: bool = False


def _quiet_hours_retry(
    settings: WorkspaceDeliverySettings,
    now: datetime,
) -> datetime | None:
    if settings.quiet_hours_start is None or settings.quiet_hours_end is None:
        return None
    try:
        zone = ZoneInfo(settings.quiet_hours_timezone)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise DeliveryConfigurationError(
            "Delivery quiet-hours timezone is invalid."
        ) from exc
    local = now.astimezone(zone)
    hour = local.hour
    start = settings.quiet_hours_start
    end = settings.quiet_hours_end
    in_quiet = (
        start <= hour < end
        if start <= end
        else hour >= start or hour < end
    )
    if not in_quiet:
        return None
    next_local = local.replace(minute=0, second=0, microsecond=0)
    if start <= end:
        next_local = next_local.replace(hour=end)
    elif hour >= start:
        next_local = (next_local + timedelta(days=1)).replace(hour=end)
    else:
        next_local = next_local.replace(hour=end)
    return next_local.astimezone(timezone.utc)


def _rate_limit_retry(
    db: Session,
    *,
    execution: CampaignExecution,
    attempt: DeliveryAttempt,
    workspace_settings: WorkspaceDeliverySettings,
    now: datetime,
) -> datetime | None:
    since = now - timedelta(hours=1)
    sender_count = int(
        db.scalar(
            select(func.count())
            .select_from(DeliveryAttempt)
            .where(
                DeliveryAttempt.workspace_id == execution.workspace_id,
                DeliveryAttempt.sender_account_id == attempt.sender_account_id,
                DeliveryAttempt.status == DeliveryAttemptStatus.ACCEPTED,
                DeliveryAttempt.completed_at >= since,
            )
        )
        or 0
    )
    campaign_count = int(
        db.scalar(
            select(func.count())
            .select_from(DeliveryAttempt)
            .where(
                DeliveryAttempt.workspace_id == execution.workspace_id,
                DeliveryAttempt.campaign_id == execution.campaign_id,
                DeliveryAttempt.status == DeliveryAttemptStatus.ACCEPTED,
                DeliveryAttempt.completed_at >= since,
            )
        )
        or 0
    )
    if sender_count >= workspace_settings.max_per_sender_per_hour:
        return now + timedelta(hours=1)
    if campaign_count >= workspace_settings.max_per_campaign_per_hour:
        return now + timedelta(hours=1)
    return None


def evaluate_delivery_gate(
    db: Session,
    *,
    execution: CampaignExecution,
    attempt: DeliveryAttempt,
    now: datetime | None = None,
) -> GateDecision:
    settings = get_settings()
    now = now or _now()
    campaign = db.get(OutreachCampaign, execution.campaign_id)
    sender = db.get(SenderAccount, attempt.sender_account_id)
    recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
    workspace_settings = get_delivery_settings(
        db,
        workspace_id=execution.workspace_id,
    )
    if campaign is None or campaign.workspace_id != execution.workspace_id:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.APPROVAL_INVALID,
            "Campaign is no longer available.",
        )
    if execution.status != CampaignExecutionStatus.ACTIVE:
        return GateDecision(
            False,
            False,
            None,
            "Execution is not active.",
        )
    if campaign.status != CampaignStatus.ACTIVE:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.EMERGENCY_STOP,
            "Campaign is not active.",
        )
    if campaign.revision != execution.campaign_revision:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.APPROVAL_INVALID,
            "Campaign revision no longer matches the approved execution.",
        )
    if not _campaign_approval_current(db, campaign=campaign):
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.APPROVAL_INVALID,
            "Campaign approval is no longer valid.",
        )
    if (
        execution.sender_account_id != campaign.sender_account_id
        or attempt.sender_account_id != campaign.sender_account_id
    ):
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.SENDER_INVALID,
            "The assigned sender account changed after approval.",
        )
    if sender is None or sender.workspace_id != execution.workspace_id:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.SENDER_INVALID,
            "The assigned sender account is unavailable.",
        )
    if sender.account_status != SenderAccountStatus.ACTIVE:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.SENDER_INVALID,
            "The assigned sender account is suspended.",
        )
    if sender.connection_status != SenderConnectionStatus.CONNECTED:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.SENDER_INVALID,
            "The sender account has no current successful SMTP connection test.",
        )
    if not _sender_identity_permitted(sender, settings):
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.SENDER_INVALID,
            "Sender identity is not verified for production delivery.",
        )
    if recipient is None or recipient.workspace_id != execution.workspace_id:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.INELIGIBLE,
            "Recipient is no longer available in this workspace.",
        )
    if recipient.campaign_id != campaign.id:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.INELIGIBLE,
            "Recipient does not belong to this campaign.",
        )
    if (
        recipient.follow_up_blocked
        or recipient.status
        in {CampaignRecipientStatus.REPLIED, CampaignRecipientStatus.OPTED_OUT}
    ):
        reason = recipient.follow_up_block_reason or "A reply or no-contact signal was recorded."
        lowered = reason.lower()
        suppressed = (
            recipient.status == CampaignRecipientStatus.OPTED_OUT
            or "no-contact" in lowered
            or "unsubscribe" in lowered
            or "suppression" in lowered
        )
        return GateDecision(
            False,
            True,
            (
                DeliveryFailureCategory.SUPPRESSED
                if suppressed
                else DeliveryFailureCategory.INELIGIBLE
            ),
            f"Follow-up is blocked: {reason}",
        )
    allowed_recipient_statuses = {
        CampaignRecipientStatus.APPROVED,
        CampaignRecipientStatus.QUEUED,
    }
    if attempt.follow_up_run_id is not None:
        # A follow-up is scheduled only after the initial message was accepted,
        # which moves the recipient to SENT.
        allowed_recipient_statuses.add(CampaignRecipientStatus.SENT)
    if recipient.status not in allowed_recipient_statuses:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.INELIGIBLE,
            "Recipient is no longer approved for outreach.",
        )
    if not recipient.email or not recipient.normalized_email:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.INELIGIBLE,
            "Recipient email is missing or invalid.",
        )
    contact = db.get(Contact, recipient.contact_id)
    if contact is None:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.INELIGIBLE,
            "Recipient contact is no longer available.",
        )
    eligibility = outreach.evaluate_recipient_eligibility(
        db,
        workspace_id=execution.workspace_id,
        contact=contact,
    )
    if eligibility.status != CampaignRecipientStatus.APPROVED:
        reasons = ", ".join(eligibility.reasons) or "not eligible"
        return GateDecision(
            False,
            True,
            (
                DeliveryFailureCategory.SUPPRESSED
                if eligibility.suppressed
                else DeliveryFailureCategory.INELIGIBLE
            ),
            f"Recipient is not eligible: {reasons}.",
        )
    follow_up_check = followups.validate_follow_up_for_delivery(
        db,
        attempt=attempt,
        execution=execution,
        campaign=campaign,
        sender=sender,
        recipient=recipient,
        now=now,
    )
    if follow_up_check.stale:
        return GateDecision(
            False,
            False,
            None,
            follow_up_check.message or "Follow-up step is stale.",
            follow_up_stale=True,
        )
    if follow_up_check.category is not None:
        return GateDecision(
            False,
            True,
            follow_up_check.category,
            follow_up_check.message or "Follow-up step is not valid for delivery.",
        )
    if settings.email_delivery_global_stop:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.EMERGENCY_STOP,
            "Global email delivery is stopped.",
        )
    if workspace_settings.emergency_stop:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.EMERGENCY_STOP,
            "Workspace email delivery is stopped.",
        )
    try:
        quiet_retry = _quiet_hours_retry(workspace_settings, now)
    except DeliveryConfigurationError as exc:
        return GateDecision(
            False,
            True,
            DeliveryFailureCategory.CONFIGURATION,
            str(exc),
        )
    if quiet_retry is not None:
        return GateDecision(
            False,
            False,
            DeliveryFailureCategory.QUIET_HOURS,
            "Delivery is deferred by configured quiet hours.",
            quiet_retry,
        )
    limit_retry = _rate_limit_retry(
        db,
        execution=execution,
        attempt=attempt,
        workspace_settings=workspace_settings,
        now=now,
    )
    if limit_retry is not None:
        return GateDecision(
            False,
            False,
            DeliveryFailureCategory.LIMIT_REACHED,
            "Sending limit reached. The attempt will be retried later.",
            limit_retry,
        )
    return GateDecision(True)


@dataclass(frozen=True)
class SendOutcome:
    status: DeliveryAttemptStatus
    category: DeliveryFailureCategory | None
    message: str


def _build_message(
    *,
    sender: SenderAccount,
    recipient: CampaignRecipient,
    campaign: OutreachCampaign,
    subject: str,
    body: str,
    body_format: CampaignMessageFormat,
    message_id: str,
    follow_up_position: int | None = None,
) -> EmailMessage:
    message = EmailMessage()
    message["From"] = (
        f"{sender.from_name} <{sender.from_email}>"
        if sender.from_name
        else sender.from_email
    )
    message["To"] = recipient.email
    message["Subject"] = subject
    message["Message-ID"] = message_id
    message["X-Clientol-Campaign-ID"] = str(campaign.id)
    message["X-Clientol-Recipient-ID"] = str(recipient.id)
    if follow_up_position is not None:
        message["X-Clientol-Follow-Up-Position"] = str(follow_up_position)
    if sender.reply_to_email:
        message["Reply-To"] = sender.reply_to_email
    if body_format == CampaignMessageFormat.HTML:
        message.set_content(body, subtype="html")
    else:
        message.set_content(body)
    return message


def _smtp_send(
    *,
    sender: SenderAccount,
    password: str | None,
    message: EmailMessage,
    timeout: float,
) -> SendOutcome:
    server = None
    context = ssl.create_default_context()
    try:
        if sender.security_mode.value == "implicit_tls":
            server = smtplib.SMTP_SSL(
                sender.smtp_host,
                sender.smtp_port,
                timeout=timeout,
                context=context,
            )
        else:
            server = smtplib.SMTP(
                sender.smtp_host,
                sender.smtp_port,
                timeout=timeout,
            )
            if sender.security_mode.value == "starttls":
                server.starttls(context=context)
        if sender.auth_mode.value == "password":
            if not sender.username or not password:
                return SendOutcome(
                    DeliveryAttemptStatus.FAILED,
                    DeliveryFailureCategory.AUTHENTICATION,
                    "SMTP authentication credentials are incomplete.",
                )
            server.login(sender.username, password)
        server.send_message(message)
        return SendOutcome(
            DeliveryAttemptStatus.ACCEPTED,
            None,
            "The SMTP server accepted the message for processing.",
        )
    except smtplib.SMTPAuthenticationError:
        return SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.AUTHENTICATION,
            "The SMTP server rejected authentication.",
        )
    except smtplib.SMTPRecipientsRefused:
        return SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.RECIPIENT_REJECTED,
            "The SMTP server rejected the recipient.",
        )
    except smtplib.SMTPSenderRefused:
        return SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.SENDER_REJECTED,
            "The SMTP server rejected the sender identity.",
        )
    except smtplib.SMTPDataError:
        return SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.MESSAGE_REJECTED,
            "The SMTP server rejected the message content.",
        )
    except smtplib.SMTPServerDisconnected:
        return SendOutcome(
            DeliveryAttemptStatus.UNCERTAIN,
            DeliveryFailureCategory.AMBIGUOUS,
            "The SMTP connection closed before confirmation. Delivery is uncertain.",
        )
    except smtplib.SMTPException:
        return SendOutcome(
            DeliveryAttemptStatus.UNCERTAIN,
            DeliveryFailureCategory.AMBIGUOUS,
            "SMTP did not confirm the submission. Delivery is uncertain.",
        )
    except ssl.SSLError:
        return SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.TLS,
            "TLS negotiation or certificate validation failed.",
        )
    except (socket.timeout, TimeoutError):
        return SendOutcome(
            DeliveryAttemptStatus.RETRY_SCHEDULED,
            DeliveryFailureCategory.CONNECTION,
            "The SMTP connection timed out.",
        )
    except OSError:
        return SendOutcome(
            DeliveryAttemptStatus.RETRY_SCHEDULED,
            DeliveryFailureCategory.CONNECTION,
            "The SMTP connection could not be established.",
        )
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                try:
                    server.close()
                except Exception:
                    pass


def _retry_at(attempt_number: int, now: datetime) -> datetime:
    settings = get_settings()
    base = int(getattr(settings, "email_delivery_retry_base_seconds", 60))
    maximum = int(getattr(settings, "email_delivery_retry_max_seconds", 3600))
    delay = min(base * (2 ** max(0, attempt_number - 1)), maximum)
    jitter = random.randint(0, max(1, delay // 5))
    return now + timedelta(seconds=delay + jitter)


def _refresh_execution_counts(
    db: Session,
    *,
    execution: CampaignExecution,
) -> None:
    db.flush()
    counts = {
        status: int(count or 0)
        for status, count in db.execute(
            select(DeliveryAttempt.status, func.count())
            .where(DeliveryAttempt.campaign_execution_id == execution.id)
            .group_by(DeliveryAttempt.status)
        ).all()
    }
    execution.pending_count = (
        counts.get(DeliveryAttemptStatus.PENDING, 0)
        + counts.get(DeliveryAttemptStatus.RETRY_SCHEDULED, 0)
        + counts.get(DeliveryAttemptStatus.SENDING, 0)
    )
    execution.accepted_count = counts.get(DeliveryAttemptStatus.ACCEPTED, 0)
    execution.failed_count = counts.get(DeliveryAttemptStatus.FAILED, 0)
    execution.blocked_count = counts.get(DeliveryAttemptStatus.BLOCKED, 0)
    execution.uncertain_count = counts.get(DeliveryAttemptStatus.UNCERTAIN, 0)
    if execution.pending_count == 0 and execution.status == CampaignExecutionStatus.ACTIVE:
        execution.status = CampaignExecutionStatus.COMPLETED
        execution.completed_at = _now()
        campaign = db.get(OutreachCampaign, execution.campaign_id)
        if campaign is not None:
            campaign.status = CampaignStatus.COMPLETED
            campaign.completed_at = execution.completed_at


def refresh_execution_counts(
    db: Session,
    *,
    execution: CampaignExecution,
) -> None:
    """Public wrapper used by follow-up cancellation hooks."""
    _refresh_execution_counts(db, execution=execution)


def _follow_up_run_for_attempt(
    db: Session,
    attempt: DeliveryAttempt,
) -> CampaignFollowUpRun | None:
    if attempt.follow_up_run_id is None:
        return None
    run = db.get(CampaignFollowUpRun, attempt.follow_up_run_id)
    if run is None:
        return None
    if (
        run.workspace_id != attempt.workspace_id
        or run.campaign_execution_id != attempt.campaign_execution_id
        or run.campaign_recipient_id != attempt.campaign_recipient_id
    ):
        return None
    return run


def _finish_attempt(
    db: Session,
    *,
    execution: CampaignExecution,
    attempt: DeliveryAttempt,
    outcome: SendOutcome,
    actor_user_id: uuid.UUID | None,
) -> None:
    now = _now()
    attempt.completed_at = now
    run = _follow_up_run_for_attempt(db, attempt)
    if outcome.status == DeliveryAttemptStatus.ACCEPTED:
        attempt.status = DeliveryAttemptStatus.ACCEPTED
        attempt.response_category = "smtp_accepted"
        attempt.smtp_message_id = attempt.message_id_header
        attempt.failure_category = None
        attempt.failure_message = None
        attempt.next_retry_at = None
        recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
        if (
            recipient is not None
            and not recipient.follow_up_blocked
            and recipient.status
            not in {
                CampaignRecipientStatus.REPLIED,
                CampaignRecipientStatus.OPTED_OUT,
                CampaignRecipientStatus.EXCLUDED,
            }
        ):
            recipient.status = CampaignRecipientStatus.SENT
        record_audit_event(
            db,
            AuditEventType.DELIVERY_ATTEMPT_ACCEPTED,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
            event_data={
                "campaign_id": str(attempt.campaign_id),
                "attempt_number": attempt.attempt_number,
            },
        )
        # Persist SMTP acceptance before follow-up bookkeeping. Follow-up
        # scheduling is part of the same transaction, but an unexpected
        # bookkeeping error must never turn an accepted send into a retry.
        db.flush()
        try:
            with db.begin_nested():
                if run is not None:
                    fresh_run = db.scalar(
                        select(CampaignFollowUpRun)
                        .where(CampaignFollowUpRun.id == run.id)
                        .execution_options(populate_existing=True)
                    )
                    if fresh_run is not None:
                        followups.on_follow_up_attempt_accepted(
                            db,
                            attempt=attempt,
                            run=fresh_run,
                            accepted_at=now,
                            actor_user_id=actor_user_id,
                        )
                else:
                    followups.on_initial_attempt_accepted(
                        db,
                        attempt=attempt,
                        accepted_at=now,
                        actor_user_id=actor_user_id,
                    )
        except Exception:
            logger.exception(
                "Follow-up scheduling after SMTP acceptance failed for attempt %s",
                attempt.id,
            )
    elif outcome.status == DeliveryAttemptStatus.RETRY_SCHEDULED:
        max_attempts = int(
            getattr(get_settings(), "email_delivery_max_attempts", 3)
        )
        if attempt.attempt_number < max_attempts:
            attempt.status = DeliveryAttemptStatus.RETRY_SCHEDULED
            attempt.next_retry_at = _retry_at(attempt.attempt_number, now)
            attempt.failure_category = outcome.category
            attempt.failure_message = outcome.message
            if run is not None:
                followups.mark_run_retry_scheduled(
                    db,
                    run=run,
                    next_due_at=attempt.next_retry_at,
                    reason=outcome.message,
                    now=now,
                )
            record_audit_event(
                db,
                AuditEventType.DELIVERY_ATTEMPT_RETRY_SCHEDULED,
                actor_user_id=actor_user_id,
                workspace_id=attempt.workspace_id,
                target_type="delivery_attempt",
                target_id=str(attempt.id),
                event_data={
                    "attempt_number": attempt.attempt_number,
                    "next_retry_at": attempt.next_retry_at.isoformat(),
                },
            )
        else:
            attempt.status = DeliveryAttemptStatus.FAILED
            attempt.failure_category = outcome.category
            attempt.failure_message = outcome.message
            attempt.next_retry_at = None
            if run is not None:
                followups.mark_run_terminal(
                    db,
                    run=run,
                    status=FollowUpRunStatus.FAILED,
                    progression_status=FollowUpProgressionStatus.FAILED,
                    reason=outcome.message,
                    now=now,
                    actor_user_id=actor_user_id,
                )
            else:
                recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
                if (
                    recipient is not None
                    and not recipient.follow_up_blocked
                    and recipient.status
                    not in {
                        CampaignRecipientStatus.REPLIED,
                        CampaignRecipientStatus.OPTED_OUT,
                    }
                ):
                    recipient.status = CampaignRecipientStatus.FAILED
            record_audit_event(
                db,
                AuditEventType.DELIVERY_ATTEMPT_FAILED,
                actor_user_id=actor_user_id,
                workspace_id=attempt.workspace_id,
                target_type="delivery_attempt",
                target_id=str(attempt.id),
                event_data={"failure_category": outcome.category.value if outcome.category else None},
            )
    elif outcome.status == DeliveryAttemptStatus.UNCERTAIN:
        attempt.status = DeliveryAttemptStatus.UNCERTAIN
        attempt.failure_category = DeliveryFailureCategory.AMBIGUOUS
        attempt.failure_message = outcome.message
        attempt.next_retry_at = None
        if run is not None:
            followups.mark_run_terminal(
                db,
                run=run,
                status=FollowUpRunStatus.UNCERTAIN,
                progression_status=FollowUpProgressionStatus.UNCERTAIN,
                reason=outcome.message,
                now=now,
                actor_user_id=actor_user_id,
            )
        record_audit_event(
            db,
            AuditEventType.DELIVERY_ATTEMPT_UNCERTAIN,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
        )
    else:
        attempt.status = DeliveryAttemptStatus.FAILED
        attempt.failure_category = outcome.category
        attempt.failure_message = outcome.message
        attempt.next_retry_at = None
        if run is not None:
            followups.mark_run_terminal(
                db,
                run=run,
                status=FollowUpRunStatus.FAILED,
                progression_status=FollowUpProgressionStatus.FAILED,
                reason=outcome.message,
                now=now,
                actor_user_id=actor_user_id,
            )
        else:
            recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
            if (
                recipient is not None
                and not recipient.follow_up_blocked
                and recipient.status
                not in {
                    CampaignRecipientStatus.REPLIED,
                    CampaignRecipientStatus.OPTED_OUT,
                }
            ):
                recipient.status = CampaignRecipientStatus.FAILED
        record_audit_event(
            db,
            AuditEventType.DELIVERY_ATTEMPT_FAILED,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
            event_data={"failure_category": outcome.category.value if outcome.category else None},
        )
    conversations.link_delivery_attempt(
        db,
        attempt=attempt,
        allow_create=attempt.status == DeliveryAttemptStatus.ACCEPTED,
        actor_user_id=actor_user_id,
    )
    _refresh_execution_counts(db, execution=execution)


def _apply_gate_rejection(
    db: Session,
    *,
    execution: CampaignExecution,
    attempt: DeliveryAttempt,
    gate: GateDecision,
    now: datetime,
    actor_user_id: uuid.UUID | None,
    from_sending: bool = False,
) -> bool:
    retryable = gate.retry_at is not None and not gate.permanent
    stale = gate.follow_up_stale
    allowed_statuses = (
        [DeliveryAttemptStatus.SENDING]
        if from_sending
        else [
            DeliveryAttemptStatus.PENDING,
            DeliveryAttemptStatus.RETRY_SCHEDULED,
        ]
    )
    # Only the worker that observes a still-claimable/claimed status may record
    # the rejection. This prevents a stale batch from overwriting a delivery
    # another worker already accepted.
    rejection = db.execute(
        update(DeliveryAttempt)
        .where(
            DeliveryAttempt.id == attempt.id,
            DeliveryAttempt.status.in_(allowed_statuses),
        )
        .values(
            status=(
                DeliveryAttemptStatus.CANCELLED
                if stale
                else (
                    DeliveryAttemptStatus.RETRY_SCHEDULED
                    if retryable
                    else DeliveryAttemptStatus.BLOCKED
                )
            ),
            next_retry_at=gate.retry_at if retryable else None,
            completed_at=None if retryable else now,
            failure_category=None if stale else gate.category,
            failure_message=gate.message,
        )
    )
    if rejection.rowcount != 1:
        db.rollback()
        return False
    recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
    if (
        not stale
        and not retryable
        and gate.category
        in {
            DeliveryFailureCategory.SUPPRESSED,
            DeliveryFailureCategory.INELIGIBLE,
        }
    ):
        if (
            recipient is not None
            and recipient.status
            not in {
                CampaignRecipientStatus.REPLIED,
                CampaignRecipientStatus.OPTED_OUT,
                CampaignRecipientStatus.EXCLUDED,
            }
        ):
            recipient.status = CampaignRecipientStatus.EXCLUDED
            recipient.exclusion_reason = gate.message[:300]
    if attempt.follow_up_run_id is not None:
        run = _follow_up_run_for_attempt(db, attempt)
        if run is not None and run.status in {
            FollowUpRunStatus.SCHEDULED,
            FollowUpRunStatus.SENDING,
        }:
            if retryable:
                followups.mark_run_retry_scheduled(
                    db,
                    run=run,
                    next_due_at=gate.retry_at,
                    reason=gate.message,
                    now=now,
                )
            else:
                stop_signal = (
                    stale
                    or gate.category == DeliveryFailureCategory.SUPPRESSED
                    or (
                        recipient is not None
                        and (
                            recipient.follow_up_blocked
                            or recipient.status
                            in {
                                CampaignRecipientStatus.REPLIED,
                                CampaignRecipientStatus.OPTED_OUT,
                            }
                        )
                    )
                )
                if stop_signal:
                    followups.mark_run_terminal(
                        db,
                        run=run,
                        status=FollowUpRunStatus.SKIPPED,
                        progression_status=FollowUpProgressionStatus.STOPPED,
                        reason=gate.message,
                        now=now,
                        actor_user_id=actor_user_id,
                    )
                else:
                    followups.mark_run_terminal(
                        db,
                        run=run,
                        status=FollowUpRunStatus.BLOCKED,
                        progression_status=FollowUpProgressionStatus.BLOCKED,
                        reason=gate.message,
                        now=now,
                        actor_user_id=actor_user_id,
                    )
    record_audit_event(
        db,
        AuditEventType.DELIVERY_GATE_REJECTED,
        actor_user_id=actor_user_id,
        workspace_id=attempt.workspace_id,
        target_type="delivery_attempt",
        target_id=str(attempt.id),
        event_data={
            "failure_category": (
                gate.category.value if gate.category is not None else None
            ),
            "retryable": retryable,
            "follow_up_stale": stale,
        },
    )
    _refresh_execution_counts(db, execution=execution)
    db.commit()
    return True


def _release_claimed_without_send(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    execution: CampaignExecution | None,
    actor_user_id: uuid.UUID | None,
) -> bool:
    now = _now()
    if execution is not None and execution.status == CampaignExecutionStatus.PAUSED:
        release = db.execute(
            update(DeliveryAttempt)
            .where(
                DeliveryAttempt.id == attempt.id,
                DeliveryAttempt.status == DeliveryAttemptStatus.SENDING,
            )
            .values(
                status=DeliveryAttemptStatus.PENDING,
                attempt_number=DeliveryAttempt.attempt_number - 1,
                started_at=None,
            )
        )
        if release.rowcount != 1:
            db.rollback()
            return False
        if attempt.follow_up_run_id is not None:
            db.execute(
                update(CampaignFollowUpRun)
                .where(
                    CampaignFollowUpRun.id == attempt.follow_up_run_id,
                    CampaignFollowUpRun.status == FollowUpRunStatus.SENDING,
                )
                .values(
                    status=FollowUpRunStatus.SCHEDULED,
                    reason="Execution paused before submission.",
                )
            )
        db.commit()
        return False
    # Cancelled/failed/missing execution: resolve the already-claimed attempt
    # without opening SMTP so it never remains stuck in SENDING.
    finalize = db.execute(
        update(DeliveryAttempt)
        .where(
            DeliveryAttempt.id == attempt.id,
            DeliveryAttempt.status == DeliveryAttemptStatus.SENDING,
        )
        .values(
            status=DeliveryAttemptStatus.CANCELLED,
            completed_at=now,
            next_retry_at=None,
            failure_category=None,
            failure_message="The campaign execution is no longer active.",
        )
    )
    if finalize.rowcount != 1:
        db.rollback()
        return False
    if attempt.follow_up_run_id is not None:
        run = _follow_up_run_for_attempt(db, attempt)
        if run is not None and run.status == FollowUpRunStatus.SENDING:
            followups.mark_run_terminal(
                db,
                run=run,
                status=FollowUpRunStatus.CANCELLED,
                progression_status=FollowUpProgressionStatus.CANCELLED,
                reason="The campaign execution is no longer active.",
                now=now,
                actor_user_id=actor_user_id,
            )
    if execution is not None:
        _refresh_execution_counts(db, execution=execution)
    db.commit()
    return False


def _process_attempt(
    db: Session,
    *,
    attempt_id: uuid.UUID,
    actor_user_id: uuid.UUID | None = None,
) -> bool:
    attempt = db.get(DeliveryAttempt, attempt_id)
    if attempt is None or attempt.status not in {
        DeliveryAttemptStatus.PENDING,
        DeliveryAttemptStatus.RETRY_SCHEDULED,
    }:
        return False
    now = _now()
    if (
        attempt.next_retry_at is not None
        and attempt.next_retry_at > now
    ):
        return False
    execution = db.get(CampaignExecution, attempt.campaign_execution_id)
    if execution is None or execution.status != CampaignExecutionStatus.ACTIVE:
        return False
    if attempt.follow_up_run_id is not None:
        state = followups.reconcile_follow_up_attempt(
            db,
            attempt=attempt,
            execution=execution,
            now=now,
            actor_user_id=actor_user_id,
        )
        if state == "not_due":
            return False
        if state == "resolved":
            db.commit()
            return False
    gate = evaluate_delivery_gate(db, execution=execution, attempt=attempt, now=now)
    if not gate.allowed:
        return _apply_gate_rejection(
            db,
            execution=execution,
            attempt=attempt,
            gate=gate,
            now=now,
            actor_user_id=actor_user_id,
            from_sending=False,
        )
    # Atomically claim the attempt and its follow-up step. Two workers may hold
    # the same stale row in their batch after an earlier commit released row
    # locks; only the update that observes a still-claimable status may open
    # SMTP.
    claim = db.execute(
        update(DeliveryAttempt)
        .where(
            DeliveryAttempt.id == attempt.id,
            DeliveryAttempt.status.in_(
                [
                    DeliveryAttemptStatus.PENDING,
                    DeliveryAttemptStatus.RETRY_SCHEDULED,
                ]
            ),
        )
        .values(
            status=DeliveryAttemptStatus.SENDING,
            attempt_number=DeliveryAttempt.attempt_number + 1,
            started_at=now,
        )
    )
    if claim.rowcount != 1:
        db.rollback()
        return False
    if attempt.follow_up_run_id is not None:
        run_claim = db.execute(
            update(CampaignFollowUpRun)
            .where(
                CampaignFollowUpRun.id == attempt.follow_up_run_id,
                CampaignFollowUpRun.workspace_id == attempt.workspace_id,
                CampaignFollowUpRun.campaign_execution_id
                == attempt.campaign_execution_id,
                CampaignFollowUpRun.campaign_recipient_id
                == attempt.campaign_recipient_id,
                CampaignFollowUpRun.status == FollowUpRunStatus.SCHEDULED,
                CampaignFollowUpRun.due_at <= now,
            )
            .values(status=FollowUpRunStatus.SENDING)
        )
        if run_claim.rowcount != 1:
            db.rollback()
            return False
    db.commit()

    # The claim committed. Re-read all state and re-run the pre-send gate
    # immediately before opening SMTP so a concurrent reply, pause,
    # cancellation, suppression or approval change is observed.
    db.expire_all()
    attempt = db.get(DeliveryAttempt, attempt_id)
    if attempt is None or attempt.status != DeliveryAttemptStatus.SENDING:
        return False
    execution = db.get(CampaignExecution, attempt.campaign_execution_id)
    if execution is None or execution.status != CampaignExecutionStatus.ACTIVE:
        return _release_claimed_without_send(
            db,
            attempt=attempt,
            execution=execution,
            actor_user_id=actor_user_id,
        )
    gate = evaluate_delivery_gate(
        db,
        execution=execution,
        attempt=attempt,
        now=_now(),
    )
    if not gate.allowed:
        return _apply_gate_rejection(
            db,
            execution=execution,
            attempt=attempt,
            gate=gate,
            now=_now(),
            actor_user_id=actor_user_id,
            from_sending=True,
        )

    settings = get_settings()
    campaign = db.get(OutreachCampaign, attempt.campaign_id)
    sender = db.get(SenderAccount, attempt.sender_account_id)
    recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
    if campaign is None or sender is None or recipient is None:
        outcome = SendOutcome(
            DeliveryAttemptStatus.FAILED,
            DeliveryFailureCategory.CONFIGURATION,
            "Delivery prerequisites are no longer available.",
        )
    else:
        password = None
        try:
            if sender.auth_mode.value == "password":
                cipher = CredentialCipher.from_settings(settings)
                password = cipher.decrypt(sender.encrypted_credentials or "")
            if attempt.follow_up_run_id is not None:
                run = _follow_up_run_for_attempt(db, attempt)
                step = (
                    db.get(CampaignFollowUpStep, run.sequence_step_id)
                    if run is not None
                    else None
                )
                if run is None or step is None:
                    raise CampaignValidationError(
                        "Follow-up step definition is no longer available."
                    )
                subject, body = followups.render_step_content(
                    step=step,
                    recipient=recipient,
                    campaign=campaign,
                    sender=sender,
                )
                message = _build_message(
                    sender=sender,
                    recipient=recipient,
                    campaign=campaign,
                    subject=subject,
                    body=body,
                    body_format=step.body_format,
                    message_id=attempt.message_id_header
                    or make_msgid(idstring=f"clientol.{attempt.id.hex}"),
                    follow_up_position=step.position,
                )
            else:
                draft = db.scalar(
                    select(CampaignMessageDraft).where(
                        CampaignMessageDraft.campaign_id == attempt.campaign_id,
                        CampaignMessageDraft.recipient_id
                        == attempt.campaign_recipient_id,
                    )
                )
                if draft is None:
                    raise CampaignValidationError(
                        "Message draft is no longer available."
                    )
                message = _build_message(
                    sender=sender,
                    recipient=recipient,
                    campaign=campaign,
                    subject=draft.subject,
                    body=draft.body,
                    body_format=draft.body_format,
                    message_id=attempt.message_id_header
                    or make_msgid(idstring=f"clientol.{attempt.id.hex}"),
                )
            max_message_bytes = int(
                getattr(settings, "email_delivery_max_message_bytes", 1_000_000)
            )
            if len(message.as_bytes()) > max_message_bytes:
                outcome = SendOutcome(
                    DeliveryAttemptStatus.FAILED,
                    DeliveryFailureCategory.MESSAGE_REJECTED,
                    "The message exceeds the configured delivery size limit.",
                )
            else:
                outcome = _smtp_send(
                    sender=sender,
                    password=password,
                    message=message,
                    timeout=float(
                        getattr(settings, "smtp_connection_timeout_seconds", 10.0)
                    ),
                )
        except CredentialEncryptionError:
            outcome = SendOutcome(
                DeliveryAttemptStatus.FAILED,
                DeliveryFailureCategory.CONFIGURATION,
                "Sender credentials could not be decrypted.",
            )
        except CampaignValidationError as exc:
            outcome = SendOutcome(
                DeliveryAttemptStatus.FAILED,
                DeliveryFailureCategory.CONFIGURATION,
                str(exc),
            )
        except Exception:
            outcome = SendOutcome(
                DeliveryAttemptStatus.FAILED,
                DeliveryFailureCategory.CONFIGURATION,
                "The delivery could not be prepared safely.",
            )
    _finish_attempt(
        db,
        execution=execution,
        attempt=attempt,
        outcome=outcome,
        actor_user_id=actor_user_id,
    )
    db.commit()
    if execution.status == CampaignExecutionStatus.COMPLETED:
        record_audit_event(
            db,
            AuditEventType.DELIVERY_EXECUTION_COMPLETED,
            actor_user_id=actor_user_id,
            workspace_id=execution.workspace_id,
            target_type="campaign_execution",
            target_id=str(execution.id),
            event_data={
                "accepted_count": execution.accepted_count,
                "failed_count": execution.failed_count,
                "blocked_count": execution.blocked_count,
                "uncertain_count": execution.uncertain_count,
            },
        )
        db.commit()
    return True


def process_execution(
    db: Session,
    *,
    execution: CampaignExecution,
    limit: int | None = None,
    actor_user_id: uuid.UUID | None = None,
) -> int:
    settings = get_settings()
    batch = min(
        limit or int(getattr(settings, "email_delivery_batch_size", 20)),
        int(getattr(settings, "email_delivery_batch_size", 20)),
    )
    now = _now()
    attempts = list(
        db.scalars(
            select(DeliveryAttempt)
            .where(
                DeliveryAttempt.campaign_execution_id == execution.id,
                DeliveryAttempt.status.in_(
                    [
                        DeliveryAttemptStatus.PENDING,
                        DeliveryAttemptStatus.RETRY_SCHEDULED,
                    ]
                ),
                or_(
                    DeliveryAttempt.next_retry_at.is_(None),
                    DeliveryAttempt.next_retry_at <= now,
                ),
            )
            .order_by(DeliveryAttempt.created_at.asc())
            .limit(batch)
            .with_for_update(skip_locked=True)
        ).all()
    )
    processed = 0
    for attempt in attempts:
        if _process_attempt(db, attempt_id=attempt.id, actor_user_id=actor_user_id):
            processed += 1
    return processed


def process_due_attempts(
    db: Session,
    *,
    limit: int | None = None,
    actor_user_id: uuid.UUID | None = None,
) -> int:
    settings = get_settings()
    batch = min(
        limit or int(getattr(settings, "email_delivery_batch_size", 20)),
        int(getattr(settings, "email_delivery_batch_size", 20)),
    )
    now = _now()
    attempts = list(
        db.scalars(
            select(DeliveryAttempt)
            .join(
                CampaignExecution,
                CampaignExecution.id == DeliveryAttempt.campaign_execution_id,
            )
            .where(
                DeliveryAttempt.status.in_(
                    [
                        DeliveryAttemptStatus.PENDING,
                        DeliveryAttemptStatus.RETRY_SCHEDULED,
                    ]
                ),
                CampaignExecution.status == CampaignExecutionStatus.ACTIVE,
                or_(
                    DeliveryAttempt.next_retry_at.is_(None),
                    DeliveryAttempt.next_retry_at <= now,
                ),
            )
            .order_by(DeliveryAttempt.created_at.asc())
            .limit(batch)
            .with_for_update(skip_locked=True)
        ).all()
    )
    processed = 0
    for attempt in attempts:
        if _process_attempt(db, attempt_id=attempt.id, actor_user_id=actor_user_id):
            processed += 1
    return processed


def recover_stale_attempts(
    db: Session,
    *,
    execution: CampaignExecution,
    actor_user_id: uuid.UUID | None,
) -> int:
    settings = get_settings()
    threshold = _now() - timedelta(
        seconds=int(getattr(settings, "email_delivery_stale_sending_seconds", 600))
    )
    attempts = list(
        db.scalars(
            select(DeliveryAttempt).where(
                DeliveryAttempt.campaign_execution_id == execution.id,
                DeliveryAttempt.status == DeliveryAttemptStatus.SENDING,
                DeliveryAttempt.started_at < threshold,
            )
        ).all()
    )
    for attempt in attempts:
        now = _now()
        attempt.status = DeliveryAttemptStatus.UNCERTAIN
        attempt.failure_category = DeliveryFailureCategory.AMBIGUOUS
        attempt.failure_message = (
            "The worker stopped during submission. Review before retrying."
        )
        attempt.completed_at = now
        if attempt.follow_up_run_id is not None:
            run = _follow_up_run_for_attempt(db, attempt)
            if run is not None and run.status == FollowUpRunStatus.SENDING:
                followups.mark_run_terminal(
                    db,
                    run=run,
                    status=FollowUpRunStatus.UNCERTAIN,
                    progression_status=FollowUpProgressionStatus.UNCERTAIN,
                    reason=attempt.failure_message,
                    now=now,
                    actor_user_id=actor_user_id,
                )
        record_audit_event(
            db,
            AuditEventType.DELIVERY_ATTEMPT_UNCERTAIN,
            actor_user_id=actor_user_id,
            workspace_id=attempt.workspace_id,
            target_type="delivery_attempt",
            target_id=str(attempt.id),
            event_data={"reason": "stale_sending_recovery"},
        )
    _refresh_execution_counts(db, execution=execution)
    db.commit()
    return len(attempts)


def execution_response(execution: CampaignExecution) -> CampaignExecutionResponse:
    return CampaignExecutionResponse.model_validate(execution)


def attempt_response(attempt: DeliveryAttempt) -> DeliveryAttemptResponse:
    response = DeliveryAttemptResponse.model_validate(attempt)
    return response.model_copy(
        update={
            "recipient_name": (
                attempt.recipient.recipient_name if attempt.recipient else None
            ),
            "recipient_email": (
                attempt.recipient.email if attempt.recipient else None
            ),
        }
    )
