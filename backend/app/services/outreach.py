import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    AuditEventType,
    CampaignApprovalStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    EmailVerificationStatus,
    SenderAccountStatus,
    SenderConnectionStatus,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
from app.models.intelligence import Contact, DataSource, SourceObservation
from app.models.lead import WorkspaceLead
from app.models.sender_account import SenderAccount
from app.models.outreach import (
    CampaignApproval,
    CampaignMessageDraft,
    CampaignRecipient,
    ContactSuppression,
    OutreachCampaign,
)
from app.schemas.outreach import (
    CampaignApprovalResponse,
    CampaignCreate,
    CampaignDetailResponse,
    CampaignResponse,
    CampaignUpdate,
    MessageDraftUpsert,
    RecipientCreate,
    RecipientEligibilityResponse,
    RecipientReview,
    SuppressionCreate,
)
from app.services import intelligence
from app.services.audit import record_audit_event
from app.services.errors import (
    CampaignRecipientConflict,
    CampaignStateError,
    CampaignValidationError,
)
from app.services.identity import normalize_email

_EDITABLE_STATUSES = {
    CampaignStatus.DRAFT,
    CampaignStatus.IN_REVIEW,
    CampaignStatus.APPROVED,
}
_TERMINAL_STATUSES = {
    CampaignStatus.COMPLETED,
    CampaignStatus.CANCELLED,
}
_EXTERNAL_SOURCE_TYPES = {
    SourceType.OFFICIAL_API,
    SourceType.LICENSED_PROVIDER,
    SourceType.APPROVED_PUBLIC_DIRECTORY,
    SourceType.OTHER,
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def get_campaign(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
) -> OutreachCampaign | None:
    return db.scalar(
        select(OutreachCampaign).where(
            OutreachCampaign.id == campaign_id,
            OutreachCampaign.workspace_id == workspace_id,
        )
    )


def list_campaigns(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: CampaignStatus | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[OutreachCampaign]:
    query = select(OutreachCampaign).where(
        OutreachCampaign.workspace_id == workspace_id
    )
    if status is not None:
        query = query.where(OutreachCampaign.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(OutreachCampaign.name.ilike(term))
    return list(
        db.scalars(
            query.order_by(OutreachCampaign.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_campaigns(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: CampaignStatus | None = None,
    search: str | None = None,
) -> int:
    query = select(func.count()).select_from(OutreachCampaign).where(
        OutreachCampaign.workspace_id == workspace_id
    )
    if status is not None:
        query = query.where(OutreachCampaign.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(OutreachCampaign.name.ilike(term))
    return int(db.scalar(query) or 0)


def _invalidate_approvals(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    reason: str,
) -> int:
    now = _now()
    approvals = list(
        db.scalars(
            select(CampaignApproval).where(
                CampaignApproval.campaign_id == campaign.id,
                CampaignApproval.status == CampaignApprovalStatus.APPROVED,
            )
        ).all()
    )
    for approval in approvals:
        approval.status = CampaignApprovalStatus.INVALIDATED
        approval.invalidated_at = now
    if approvals:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_APPROVAL_INVALIDATED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={
                "reason": reason,
                "campaign_revision": campaign.revision,
                "invalidated_count": len(approvals),
            },
        )
    return len(approvals)


def _apply_material_change(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    reason: str,
) -> None:
    if campaign.status not in _EDITABLE_STATUSES:
        raise CampaignStateError(
            f"Campaigns in status '{campaign.status.value}' cannot be edited."
        )
    previous_status = campaign.status
    campaign.revision += 1
    campaign.status = CampaignStatus.DRAFT
    campaign.submitted_at = None
    campaign.approved_at = None
    campaign.updated_by_membership_id = actor_membership_id
    if previous_status in {CampaignStatus.IN_REVIEW, CampaignStatus.APPROVED}:
        _invalidate_approvals(
            db,
            campaign=campaign,
            actor_user_id=actor_user_id,
            reason=reason,
        )


def create_campaign(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: CampaignCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    campaign = OutreachCampaign(
        workspace_id=workspace_id,
        name=payload.name,
        description=payload.description,
        status=CampaignStatus.DRAFT,
        created_by_membership_id=actor_membership_id,
        updated_by_membership_id=actor_membership_id,
    )
    db.add(campaign)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={"name": campaign.name, "channel": campaign.channel.value},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def update_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    payload: CampaignUpdate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    values = payload.model_dump(exclude_unset=True)
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="campaign_updated",
    )
    for key, value in values.items():
        setattr(campaign, key, value)
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def assign_sender_account(
    db: Session,
    *,
    campaign: OutreachCampaign,
    sender_account_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    sender = db.get(SenderAccount, sender_account_id)
    if sender is None or sender.workspace_id != campaign.workspace_id:
        raise CampaignValidationError(
            "Sender account not found in this workspace."
        )
    if sender.account_status != SenderAccountStatus.ACTIVE:
        raise CampaignValidationError(
            "The selected sender account is suspended."
        )
    if sender.connection_status != SenderConnectionStatus.CONNECTED:
        raise CampaignValidationError(
            "The selected sender account does not have a current successful "
            "SMTP connection test."
        )
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="sender_account_assigned",
    )
    campaign.sender_account_id = sender.id
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_SENDER_ASSIGNED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={
                "sender_account_id": str(sender.id),
                "campaign_revision": campaign.revision,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def campaign_detail(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> CampaignDetailResponse:
    counts = {
        status: int(count or 0)
        for status, count in db.execute(
            select(CampaignRecipient.status, func.count())
            .where(CampaignRecipient.campaign_id == campaign.id)
            .group_by(CampaignRecipient.status)
        ).all()
    }
    message_draft_count = int(
        db.scalar(
            select(func.count())
            .select_from(CampaignMessageDraft)
            .where(CampaignMessageDraft.campaign_id == campaign.id)
        )
        or 0
    )
    latest_approval = db.scalar(
        select(CampaignApproval)
        .where(CampaignApproval.campaign_id == campaign.id)
        .order_by(CampaignApproval.created_at.desc())
        .limit(1)
    )
    response = CampaignResponse.model_validate(campaign)
    return CampaignDetailResponse(
        **response.model_dump(),
        recipient_count=sum(counts.values()),
        approved_recipient_count=counts.get(
            CampaignRecipientStatus.APPROVED,
            0,
        ),
        pending_recipient_count=counts.get(
            CampaignRecipientStatus.PENDING_REVIEW,
            0,
        ),
        excluded_recipient_count=counts.get(
            CampaignRecipientStatus.EXCLUDED,
            0,
        ),
        message_draft_count=message_draft_count,
        latest_approval=(
            CampaignApprovalResponse.model_validate(latest_approval)
            if latest_approval is not None
            else None
        ),
    )


@dataclass(frozen=True)
class RecipientEligibility:
    status: CampaignRecipientStatus
    eligible: bool
    reasons: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()
    email_verification_status: EmailVerificationStatus = (
        EmailVerificationStatus.UNKNOWN
    )
    consent_status: str = "not_recorded"
    suppressed: bool = False
    suppression_reason: str | None = None


def _suppression_for(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    normalized_email: str | None,
) -> ContactSuppression | None:
    if not normalized_email:
        return None
    return db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == workspace_id,
            ContactSuppression.normalized_email == normalized_email,
        )
    )


def _disallowed_source_name(
    db: Session,
    *,
    contact: Contact,
) -> str | None:
    sources = list(
        db.scalars(
            select(DataSource)
            .join(
                SourceObservation,
                SourceObservation.data_source_id == DataSource.id,
            )
            .where(SourceObservation.contact_id == contact.id)
            .distinct()
        ).all()
    )
    for source in sources:
        if source.source_type not in _EXTERNAL_SOURCE_TYPES:
            continue
        if (
            source.status != SourceStatus.ACTIVE
            or source.licence_status != SourceLicenceStatus.APPROVED
            or not source.commercial_use_allowed
        ):
            return source.name
    return None


def evaluate_recipient_eligibility(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact: Contact,
) -> RecipientEligibility:
    reasons: list[str] = []
    warnings: list[str] = []
    normalized_email = contact.normalized_email
    suppression = _suppression_for(
        db,
        workspace_id=workspace_id,
        normalized_email=normalized_email,
    )

    if contact.owner_workspace_id != workspace_id:
        reasons.append("contact_not_workspace_owned")
    if contact.archived_at is not None:
        reasons.append("contact_archived")
    if not contact.email or not normalized_email:
        reasons.append("missing_email")
    if suppression is not None:
        reasons.append(f"suppressed: {suppression.reason}")
    if contact.email_verification_status in {
        EmailVerificationStatus.RISKY,
        EmailVerificationStatus.INVALID,
    }:
        reasons.append(
            f"email_{contact.email_verification_status.value}"
        )
    blocked_source = _disallowed_source_name(db, contact=contact)
    if blocked_source is not None:
        reasons.append(f"source_not_permitted: {blocked_source}")

    warnings.append(
        "Consent is not recorded. Absence of suppression is not consent."
    )
    if contact.email_verification_status in {
        EmailVerificationStatus.UNKNOWN,
        EmailVerificationStatus.UNVERIFIED,
    }:
        warnings.append(
            "Email verification is "
            f"{contact.email_verification_status.value}; verification is not "
            "permission to contact."
        )

    if reasons:
        return RecipientEligibility(
            status=CampaignRecipientStatus.EXCLUDED,
            eligible=False,
            reasons=tuple(reasons),
            warnings=tuple(warnings),
            email_verification_status=contact.email_verification_status,
            suppressed=suppression is not None,
            suppression_reason=suppression.reason if suppression else None,
        )
    if contact.email_verification_status == EmailVerificationStatus.VERIFIED:
        return RecipientEligibility(
            status=CampaignRecipientStatus.APPROVED,
            eligible=True,
            warnings=tuple(warnings),
            email_verification_status=contact.email_verification_status,
        )
    return RecipientEligibility(
        status=CampaignRecipientStatus.PENDING_REVIEW,
        eligible=False,
        reasons=("manual_recipient_review_required",),
        warnings=tuple(warnings),
        email_verification_status=contact.email_verification_status,
    )


def get_campaign_recipient(
    db: Session,
    *,
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
) -> CampaignRecipient | None:
    return db.scalar(
        select(CampaignRecipient).where(
            CampaignRecipient.id == recipient_id,
            CampaignRecipient.campaign_id == campaign_id,
        )
    )


def list_recipients(
    db: Session,
    *,
    campaign_id: uuid.UUID,
    limit: int = 100,
    offset: int = 0,
) -> list[CampaignRecipient]:
    return list(
        db.scalars(
            select(CampaignRecipient)
            .where(CampaignRecipient.campaign_id == campaign_id)
            .order_by(CampaignRecipient.created_at.asc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_recipients(
    db: Session,
    *,
    campaign_id: uuid.UUID,
) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(CampaignRecipient)
            .where(CampaignRecipient.campaign_id == campaign_id)
        )
        or 0
    )


def add_recipient(
    db: Session,
    *,
    campaign: OutreachCampaign,
    payload: RecipientCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignRecipient:
    if campaign.status not in _EDITABLE_STATUSES:
        raise CampaignStateError(
            f"Campaigns in status '{campaign.status.value}' cannot add recipients."
        )
    contact = db.get(Contact, payload.contact_id)
    if contact is None or contact.owner_workspace_id != campaign.workspace_id:
        raise CampaignValidationError(
            "Contact not found in this workspace. Campaign recipients require "
            "a workspace-owned contact."
        )
    lead = None
    if payload.workspace_lead_id is not None:
        lead = db.get(WorkspaceLead, payload.workspace_lead_id)
        if lead is None or lead.workspace_id != campaign.workspace_id:
            raise CampaignValidationError(
                "Workspace lead not found in this workspace."
            )
        if lead.contact_id is not None and lead.contact_id != contact.id:
            raise CampaignValidationError(
                "The selected workspace lead is linked to a different contact."
            )
    if not contact.email or not contact.normalized_email:
        raise CampaignValidationError(
            "This contact has no usable email address and cannot be added."
        )
    try:
        normalized_email = normalize_email(contact.email)
    except ValueError as exc:
        raise CampaignValidationError(
            "This contact has an invalid email address."
        ) from exc

    existing = db.scalar(
        select(CampaignRecipient).where(
            CampaignRecipient.campaign_id == campaign.id,
            (
                (CampaignRecipient.contact_id == contact.id)
                | (CampaignRecipient.normalized_email == normalized_email)
            ),
        )
    )
    if existing is not None:
        raise CampaignRecipientConflict(
            "This contact or email address is already a recipient in this campaign."
        )

    eligibility = evaluate_recipient_eligibility(
        db,
        workspace_id=campaign.workspace_id,
        contact=contact,
    )
    current_employment = intelligence.get_current_employment(
        db,
        workspace_id=campaign.workspace_id,
        contact_id=contact.id,
    )
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="recipient_added",
    )
    recipient = CampaignRecipient(
        campaign_id=campaign.id,
        workspace_id=campaign.workspace_id,
        contact_id=contact.id,
        workspace_lead_id=lead.id if lead is not None else None,
        email=contact.email,
        normalized_email=normalized_email,
        recipient_name=contact.full_name,
        organisation_name=(
            current_employment.organisation.name
            if current_employment is not None
            else None
        ),
        email_verification_status=contact.email_verification_status,
        consent_status=eligibility.consent_status,
        status=eligibility.status,
        exclusion_reason=(
            "; ".join(eligibility.reasons) if eligibility.reasons else None
        ),
        eligibility_notes=list(eligibility.warnings),
        added_by_membership_id=actor_membership_id,
    )
    db.add(recipient)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_RECIPIENT_ADDED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign_recipient",
            target_id=str(recipient.id),
            event_data={
                "campaign_id": str(campaign.id),
                "contact_id": str(contact.id),
                "recipient_status": recipient.status.value,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CampaignRecipientConflict(
            "This contact or email address is already a recipient in this campaign."
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(recipient)
    return recipient


def review_recipient(
    db: Session,
    *,
    campaign: OutreachCampaign,
    recipient: CampaignRecipient,
    payload: RecipientReview,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignRecipient:
    if recipient.status != CampaignRecipientStatus.PENDING_REVIEW:
        raise CampaignStateError(
            "Only recipients pending review can be reviewed."
        )
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="recipient_reviewed",
    )
    if payload.status == "approved":
        recipient.status = CampaignRecipientStatus.APPROVED
        recipient.exclusion_reason = None
    else:
        recipient.status = CampaignRecipientStatus.EXCLUDED
        recipient.exclusion_reason = payload.reason
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_RECIPIENT_REVIEWED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign_recipient",
            target_id=str(recipient.id),
            event_data={
                "campaign_id": str(campaign.id),
                "recipient_status": recipient.status.value,
                "reason": payload.reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(recipient)
    return recipient


def remove_recipient(
    db: Session,
    *,
    campaign: OutreachCampaign,
    recipient: CampaignRecipient,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> None:
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="recipient_removed",
    )
    recipient_id = recipient.id
    db.delete(recipient)
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_RECIPIENT_REMOVED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign_recipient",
            target_id=str(recipient_id),
            event_data={"campaign_id": str(campaign.id)},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise


def get_message_draft(
    db: Session,
    *,
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
) -> CampaignMessageDraft | None:
    return db.scalar(
        select(CampaignMessageDraft).where(
            CampaignMessageDraft.campaign_id == campaign_id,
            CampaignMessageDraft.recipient_id == recipient_id,
        )
    )


def upsert_message_draft(
    db: Session,
    *,
    campaign: OutreachCampaign,
    recipient: CampaignRecipient,
    payload: MessageDraftUpsert,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> CampaignMessageDraft:
    if recipient.status == CampaignRecipientStatus.EXCLUDED:
        raise CampaignStateError(
            "Message drafts cannot be prepared for excluded recipients."
        )
    if campaign.status not in _EDITABLE_STATUSES:
        raise CampaignStateError(
            f"Campaigns in status '{campaign.status.value}' cannot edit messages."
        )
    draft = get_message_draft(
        db,
        campaign_id=campaign.id,
        recipient_id=recipient.id,
    )
    _apply_material_change(
        db,
        campaign=campaign,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="message_draft_saved",
    )
    if draft is None:
        draft = CampaignMessageDraft(
            workspace_id=campaign.workspace_id,
            campaign_id=campaign.id,
            recipient_id=recipient.id,
            subject=payload.subject,
            body=payload.body,
            body_format=payload.body_format,
            status=payload.status,
            created_by_membership_id=actor_membership_id,
            updated_by_membership_id=actor_membership_id,
        )
        db.add(draft)
    else:
        draft.subject = payload.subject
        draft.body = payload.body
        draft.body_format = payload.body_format
        draft.status = payload.status
        draft.updated_by_membership_id = actor_membership_id
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_MESSAGE_DRAFT_SAVED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign_message_draft",
            target_id=str(draft.id),
            event_data={
                "campaign_id": str(campaign.id),
                "recipient_id": str(recipient.id),
                "body_format": draft.body_format.value,
                "draft_status": draft.status.value,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CampaignRecipientConflict(
            "A message draft already exists for this recipient."
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(draft)
    return draft


def _validate_campaign_ready(
    db: Session,
    *,
    campaign: OutreachCampaign,
) -> None:
    if not campaign.name.strip():
        raise CampaignValidationError("Campaign name is required.")
    recipients = list(
        db.scalars(
            select(CampaignRecipient).where(
                CampaignRecipient.campaign_id == campaign.id
            )
        ).all()
    )
    approved = [
        recipient
        for recipient in recipients
        if recipient.status == CampaignRecipientStatus.APPROVED
    ]
    pending = [
        recipient
        for recipient in recipients
        if recipient.status == CampaignRecipientStatus.PENDING_REVIEW
    ]
    if pending:
        names = ", ".join(recipient.recipient_name for recipient in pending[:3])
        raise CampaignValidationError(
            "Review pending recipients before submission: " + names
        )
    if not approved:
        raise CampaignValidationError(
            "At least one approved recipient is required."
        )
    for recipient in approved:
        contact = db.get(Contact, recipient.contact_id)
        if contact is None:
            raise CampaignValidationError(
                f"Recipient {recipient.recipient_name} no longer has a contact "
                "record."
            )
        if not contact.normalized_email or (
            contact.normalized_email != recipient.normalized_email
        ):
            raise CampaignValidationError(
                f"Recipient {recipient.recipient_name} has a changed or missing "
                "email address. Remove and re-add the recipient."
            )
        eligibility = evaluate_recipient_eligibility(
            db,
            workspace_id=campaign.workspace_id,
            contact=contact,
        )
        if eligibility.status != CampaignRecipientStatus.APPROVED:
            detail = ", ".join(eligibility.reasons) or eligibility.status.value
            raise CampaignValidationError(
                f"Recipient {recipient.recipient_name} is no longer eligible: "
                f"{detail}."
            )
        draft = get_message_draft(
            db,
            campaign_id=campaign.id,
            recipient_id=recipient.id,
        )
        if (
            draft is None
            or not draft.subject.strip()
            or not draft.body.strip()
        ):
            raise CampaignValidationError(
                "A non-empty message draft is required for every approved "
                f"recipient. Missing for {recipient.recipient_name}."
            )
    # The finite follow-up sequence is part of campaign approval. Validate the
    # stored sequence with the current configured bounds before submission.
    from app.services import followups as followup_service

    followup_service.validate_campaign_sequence(db, campaign=campaign)


def submit_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    if campaign.status != CampaignStatus.DRAFT:
        raise CampaignStateError("Only draft campaigns can be submitted.")
    _validate_campaign_ready(db, campaign=campaign)
    campaign.status = CampaignStatus.IN_REVIEW
    campaign.submitted_at = _now()
    campaign.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_SUBMITTED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={"campaign_revision": campaign.revision},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def approve_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    comment: str | None,
) -> OutreachCampaign:
    if campaign.status != CampaignStatus.IN_REVIEW:
        raise CampaignStateError("Only campaigns in review can be approved.")
    if (
        campaign.created_by_membership_id is not None
        and campaign.created_by_membership_id == actor_membership_id
    ):
        raise CampaignStateError(
            "The campaign creator cannot approve their own campaign. A "
            "different authorised approver is required."
        )
    _validate_campaign_ready(db, campaign=campaign)
    now = _now()
    approval = CampaignApproval(
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
        campaign_revision=campaign.revision,
        sender_account_id=campaign.sender_account_id,
        approver_membership_id=actor_membership_id,
        status=CampaignApprovalStatus.APPROVED,
        comment=comment,
        decided_at=now,
    )
    db.add(approval)
    campaign.status = CampaignStatus.APPROVED
    campaign.approved_at = now
    campaign.updated_by_membership_id = actor_membership_id
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_APPROVED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={
                "approval_id": str(approval.id),
                "campaign_revision": campaign.revision,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)

    # Best-effort: supported workflow trigger. Never breaks campaign approval.
    try:
        from app.services import workflow_triggers

        workflow_triggers.dispatch_campaign_approved_trigger(
            db,
            workspace_id=campaign.workspace_id,
            campaign_id=campaign.id,
            actor_user_id=actor_user_id,
            actor_membership_id=actor_membership_id,
        )
    except Exception:
        pass
    return campaign


def reject_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    comment: str | None,
) -> OutreachCampaign:
    if campaign.status != CampaignStatus.IN_REVIEW:
        raise CampaignStateError("Only campaigns in review can be rejected.")
    now = _now()
    approval = CampaignApproval(
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
        campaign_revision=campaign.revision,
        sender_account_id=campaign.sender_account_id,
        approver_membership_id=actor_membership_id,
        status=CampaignApprovalStatus.REJECTED,
        comment=comment,
        decided_at=now,
    )
    db.add(approval)
    campaign.status = CampaignStatus.DRAFT
    campaign.revision += 1
    campaign.submitted_at = None
    campaign.approved_at = None
    campaign.updated_by_membership_id = actor_membership_id
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_REJECTED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
            event_data={
                "approval_id": str(approval.id),
                "previous_revision": campaign.revision - 1,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def pause_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    if campaign.status != CampaignStatus.ACTIVE:
        raise CampaignStateError(
            "Only active campaigns can be paused. Sending execution is not "
            "available in this batch."
        )
    campaign.status = CampaignStatus.PAUSED
    campaign.paused_at = _now()
    campaign.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_PAUSED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def cancel_campaign(
    db: Session,
    *,
    campaign: OutreachCampaign,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> OutreachCampaign:
    if campaign.status in _TERMINAL_STATUSES:
        raise CampaignStateError(
            f"Campaigns in status '{campaign.status.value}' cannot be cancelled."
        )
    campaign.status = CampaignStatus.CANCELLED
    campaign.cancelled_at = _now()
    campaign.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.CAMPAIGN_CANCELLED,
            actor_user_id=actor_user_id,
            workspace_id=campaign.workspace_id,
            target_type="campaign",
            target_id=str(campaign.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(campaign)
    return campaign


def list_approvals(
    db: Session,
    *,
    campaign_id: uuid.UUID,
) -> list[CampaignApproval]:
    return list(
        db.scalars(
            select(CampaignApproval)
            .where(CampaignApproval.campaign_id == campaign_id)
            .order_by(CampaignApproval.created_at.desc())
        ).all()
    )


def recipient_eligibility_response(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    recipient: CampaignRecipient,
) -> RecipientEligibilityResponse:
    contact = db.get(Contact, recipient.contact_id)
    if contact is None:
        return RecipientEligibilityResponse(
            contact_id=recipient.contact_id,
            email=recipient.email,
            email_verification_status=recipient.email_verification_status,
            eligible=False,
            status=CampaignRecipientStatus.EXCLUDED,
            reasons=["contact_not_found"],
        )
    eligibility = evaluate_recipient_eligibility(
        db,
        workspace_id=workspace_id,
        contact=contact,
    )
    return RecipientEligibilityResponse(
        contact_id=contact.id,
        email=contact.email,
        email_verification_status=eligibility.email_verification_status,
        consent_status=eligibility.consent_status,
        eligible=eligibility.eligible,
        status=eligibility.status,
        reasons=list(eligibility.reasons),
        warnings=list(eligibility.warnings),
        suppressed=eligibility.suppressed,
        suppression_reason=eligibility.suppression_reason,
    )


def list_suppressions(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    limit: int = 100,
    offset: int = 0,
) -> list[ContactSuppression]:
    return list(
        db.scalars(
            select(ContactSuppression)
            .where(ContactSuppression.workspace_id == workspace_id)
            .order_by(ContactSuppression.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def create_suppression(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: SuppressionCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> ContactSuppression:
    try:
        normalized_email = normalize_email(payload.email)
    except ValueError as exc:
        raise CampaignValidationError("A valid email address is required.") from exc
    contact = None
    if payload.contact_id is not None:
        contact = db.get(Contact, payload.contact_id)
        if contact is None or contact.owner_workspace_id != workspace_id:
            raise CampaignValidationError(
                "Contact not found in this workspace."
            )
        if contact.normalized_email != normalized_email:
            raise CampaignValidationError(
                "The suppression email does not match the selected contact."
            )
    existing = db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == workspace_id,
            ContactSuppression.normalized_email == normalized_email,
        )
    )
    if existing is not None:
        raise CampaignRecipientConflict(
            "This email is already suppressed in this workspace."
        )
    suppression = ContactSuppression(
        workspace_id=workspace_id,
        contact_id=contact.id if contact is not None else None,
        email=payload.email.strip(),
        normalized_email=normalized_email,
        reason=payload.reason,
        source="manual",
        created_by_membership_id=actor_membership_id,
    )
    db.add(suppression)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CONTACT_SUPPRESSED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact_suppression",
            target_id=str(suppression.id),
            event_data={"reason": suppression.reason, "source": suppression.source},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CampaignRecipientConflict(
            "This email is already suppressed in this workspace."
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(suppression)
    return suppression


def delete_suppression(
    db: Session,
    *,
    suppression: ContactSuppression,
    actor_user_id: uuid.UUID | None,
) -> None:
    suppression_id = suppression.id
    workspace_id = suppression.workspace_id
    db.delete(suppression)
    try:
        record_audit_event(
            db,
            AuditEventType.CONTACT_SUPPRESSION_REMOVED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact_suppression",
            target_id=str(suppression_id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
