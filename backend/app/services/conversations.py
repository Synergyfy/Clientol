import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, object_session

from app.models.audit import AuditEvent
from app.models.conversation import (
    Conversation,
    ConversationMessage,
    ReplyClassification,
)
from app.models.delivery import DeliveryAttempt
from app.models.enums import (
    AuditEventType,
    CampaignRecipientStatus,
    ConversationAssociationStatus,
    ConversationMessageAssociationStatus,
    ConversationMessageDirection,
    ConversationStatus,
    DeliveryAttemptStatus,
    EmploymentStatus,
    FollowUpProgressionStatus,
    ReplyClassificationCategory,
    ReplyClassificationSource,
)
from app.models.followup import CampaignFollowUpRun, CampaignFollowUpStep
from app.models.intelligence import Contact, ContactOrganisation, Organisation
from app.models.mailbox import InboundMessage
from app.models.outreach import CampaignRecipient, ContactSuppression, OutreachCampaign
from app.schemas.conversations import (
    ConversationMessageResponse,
    ConversationResponse,
    ReplyClassificationRequest,
)
from app.services import followups
from app.services.audit import record_audit_event
from app.services.errors import (
    ConversationStateError,
    ConversationValidationError,
)
from app.services.identity import normalize_email


_UNSUBSCRIBE_PATTERNS = (
    r"\bunsubscribe\b",
    r"\bopt[\s-]?out\b",
    r"do\s+not\s+contact",
    r"don'?t\s+contact",
    r"stop\s+contacting",
    r"remove\s+me\s+from",
    r"no\s+more\s+(?:emails?|messages?)",
    r"never\s+contact\s+me",
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_message_id(value: str | None) -> str | None:
    """Normalise a Message-ID for equality checks without destroying evidence.

    The original header is always preserved on the source record and on the
    conversation link. Malformed or missing values return ``None`` so they can
    never create a positive association.
    """

    if not value:
        return None
    raw = value.strip()
    match = re.search(r"<([^<>]+)>", raw)
    if match:
        raw = match.group(1)
    candidate = raw.strip().strip("<>").strip().lower()
    if not candidate or len(candidate) > 500:
        return None
    if re.search(r"\s", candidate) or "@" not in candidate:
        return None
    return candidate


def parse_message_ids(value: str | None) -> list[str]:
    """Extract all usable IDs from an In-Reply-To or References header."""

    if not value:
        return []
    result: list[str] = []
    for candidate in re.findall(r"<([^<>]+)>", value):
        normalized = normalize_message_id(candidate)
        if normalized and normalized not in result:
            result.append(normalized)
    for candidate in value.replace("<", " ").replace(">", " ").split():
        normalized = normalize_message_id(candidate)
        if normalized and normalized not in result:
            result.append(normalized)
    return result


def _normalized_column(column: Any) -> Any:
    return func.lower(func.trim(func.trim(column), "<>"))


def _find_outbound_attempt(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    message_ids: list[str],
) -> DeliveryAttempt | None:
    if not message_ids:
        return None
    return db.scalar(
        select(DeliveryAttempt)
        .where(
            DeliveryAttempt.workspace_id == workspace_id,
            DeliveryAttempt.status == DeliveryAttemptStatus.ACCEPTED,
            or_(
                _normalized_column(DeliveryAttempt.message_id_header).in_(message_ids),
                _normalized_column(DeliveryAttempt.smtp_message_id).in_(message_ids),
            ),
        )
        .order_by(DeliveryAttempt.completed_at.desc())
        .limit(1)
    )


def _find_inbound_message(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    message_ids: list[str],
    exclude_id: uuid.UUID | None = None,
) -> InboundMessage | None:
    if not message_ids:
        return None
    query = select(InboundMessage).where(
        InboundMessage.workspace_id == workspace_id,
        or_(
            _normalized_column(InboundMessage.message_id).in_(message_ids),
            _normalized_column(InboundMessage.in_reply_to).in_(message_ids),
        ),
    )
    if exclude_id is not None:
        query = query.where(InboundMessage.id != exclude_id)
    return db.scalar(query.order_by(InboundMessage.retrieved_at.desc()).limit(1))


def _contact_is_owned(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID | None,
) -> Contact | None:
    if contact_id is None:
        return None
    contact = db.get(Contact, contact_id)
    if contact is None or contact.owner_workspace_id != workspace_id:
        return None
    return contact


def _organisation_for_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID | None,
) -> uuid.UUID | None:
    if contact_id is None:
        return None
    organisation_id = db.scalar(
        select(ContactOrganisation.organisation_id)
        .where(
            ContactOrganisation.contact_id == contact_id,
            ContactOrganisation.employment_status == EmploymentStatus.CURRENT,
        )
        .order_by(ContactOrganisation.updated_at.desc())
        .limit(1)
    )
    if organisation_id is None:
        return None
    organisation = db.get(Organisation, organisation_id)
    if organisation is None:
        return None
    if organisation.owner_workspace_id not in (None, workspace_id):
        return None
    return organisation_id


def _validate_attempt_evidence(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    attempt: DeliveryAttempt,
) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID] | None:
    campaign = db.get(OutreachCampaign, attempt.campaign_id)
    recipient = db.get(CampaignRecipient, attempt.campaign_recipient_id)
    if campaign is None or recipient is None:
        return None
    if campaign.workspace_id != workspace_id or recipient.workspace_id != workspace_id:
        return None
    if recipient.campaign_id != campaign.id:
        return None
    contact = _contact_is_owned(
        db, workspace_id=workspace_id, contact_id=recipient.contact_id
    )
    if contact is None:
        return None
    return contact.id, campaign.id, recipient.id


@dataclass(frozen=True)
class _EvidenceMatch:
    conversation_id: uuid.UUID
    evidence: str
    campaign_id: uuid.UUID | None = None
    campaign_recipient_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    attempt_id: uuid.UUID | None = None


def _participants(message: InboundMessage) -> list[str]:
    values: list[str] = []
    for raw in [message.from_email, *(message.to_emails or []), *(message.cc_emails or [])]:
        if not raw:
            continue
        try:
            value = normalize_email(raw)
        except ValueError:
            value = raw.strip().lower()
        if value and value not in values:
            values.append(value[:320])
        if len(values) >= 20:
            break
    return values


def _create_conversation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID | None,
    campaign_id: uuid.UUID | None,
    campaign_recipient_id: uuid.UUID | None,
    mailbox_account_id: uuid.UUID | None,
    subject: str,
    participants: list[str],
    status: ConversationStatus,
    association_status: ConversationAssociationStatus,
    needs_review: bool,
    notes: str | None,
    actor_user_id: uuid.UUID | None,
) -> Conversation:
    conversation = Conversation(
        workspace_id=workspace_id,
        contact_id=contact_id,
        organisation_id=_organisation_for_contact(
            db, workspace_id=workspace_id, contact_id=contact_id
        ),
        campaign_id=campaign_id,
        campaign_recipient_id=campaign_recipient_id,
        mailbox_account_id=mailbox_account_id,
        subject=subject[:1000],
        participants=participants,
        status=status,
        association_status=association_status,
        needs_review=needs_review,
        association_notes=notes[:1000] if notes else None,
    )
    db.add(conversation)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_CREATED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={
            "association_status": association_status.value,
            "needs_review": needs_review,
            "campaign_id": str(campaign_id) if campaign_id else None,
            "contact_id": str(contact_id) if contact_id else None,
        },
    )
    return conversation


def _link_message(
    db: Session,
    *,
    conversation: Conversation,
    direction: ConversationMessageDirection,
    inbound_message_id: uuid.UUID | None,
    delivery_attempt_id: uuid.UUID | None,
    occurred_at: datetime,
    message_id: str | None,
    original_message_id: str | None,
    association_status: ConversationMessageAssociationStatus,
    notes: str | None,
) -> ConversationMessage:
    query = select(ConversationMessage).where(
        ConversationMessage.workspace_id == conversation.workspace_id
    )
    if direction == ConversationMessageDirection.INBOUND:
        query = query.where(
            ConversationMessage.inbound_message_id == inbound_message_id
        )
    else:
        query = query.where(
            ConversationMessage.delivery_attempt_id == delivery_attempt_id
        )
    existing = db.scalar(query.limit(1))
    if existing is not None:
        return existing
    link = ConversationMessage(
        workspace_id=conversation.workspace_id,
        conversation_id=conversation.id,
        direction=direction,
        inbound_message_id=inbound_message_id,
        delivery_attempt_id=delivery_attempt_id,
        message_id_header=normalize_message_id(message_id),
        original_message_id=original_message_id[:1000] if original_message_id else None,
        occurred_at=occurred_at,
        association_status=association_status,
        notes=notes[:300] if notes else None,
    )
    db.add(link)
    db.flush()
    return link


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _latest(current: datetime | None, candidate: datetime) -> datetime:
    if current is None:
        return _aware(candidate)
    return max(_aware(current), _aware(candidate))


def _touch_conversation(
    conversation: Conversation,
    *,
    inbound_at: datetime | None = None,
    outbound_at: datetime | None = None,
) -> None:
    if inbound_at is not None:
        conversation.last_inbound_at = _latest(
            conversation.last_inbound_at, inbound_at
        )
    if outbound_at is not None:
        conversation.last_outbound_at = _latest(
            conversation.last_outbound_at, outbound_at
        )
    candidates = [
        value
        for value in (
            conversation.last_inbound_at,
            conversation.last_outbound_at,
        )
        if value is not None
    ]
    if candidates:
        conversation.last_message_at = max(_aware(value) for value in candidates)


def _has_explicit_no_contact(message: InboundMessage) -> bool:
    text = f"{message.subject or ''}\n{message.body_text or ''}".lower()
    return any(re.search(pattern, text) for pattern in _UNSUBSCRIBE_PATTERNS)


def _upsert_classification(
    db: Session,
    *,
    conversation: Conversation,
    inbound_message_id: uuid.UUID | None,
    category: ReplyClassificationCategory,
    source: ReplyClassificationSource,
    confidence: float | None,
    notes: str | None,
    reviewer_membership_id: uuid.UUID | None,
    actor_user_id: uuid.UUID | None,
    now: datetime,
) -> ReplyClassification:
    query = select(ReplyClassification).where(
        ReplyClassification.workspace_id == conversation.workspace_id,
        ReplyClassification.conversation_id == conversation.id,
    )
    if inbound_message_id is None:
        query = query.where(ReplyClassification.inbound_message_id.is_(None))
    else:
        query = query.where(
            ReplyClassification.inbound_message_id == inbound_message_id
        )
    existing = db.scalar(query.limit(1))
    if existing is not None:
        correction = existing.category != category or existing.notes != notes
        existing.category = category
        existing.source = source
        existing.confidence = confidence
        existing.notes = notes
        existing.reviewer_membership_id = reviewer_membership_id
        existing.classified_at = now
        record_audit_event(
            db,
            (
                AuditEventType.CONVERSATION_CLASSIFICATION_CORRECTED
                if correction
                else AuditEventType.CONVERSATION_CLASSIFICATION_RECORDED
            ),
            actor_user_id=actor_user_id,
            workspace_id=conversation.workspace_id,
            target_type="conversation",
            target_id=str(conversation.id),
            event_data={
                "category": category.value,
                "source": source.value,
                "inbound_message_id": (
                    str(inbound_message_id) if inbound_message_id else None
                ),
            },
        )
        return existing
    classification = ReplyClassification(
        workspace_id=conversation.workspace_id,
        conversation_id=conversation.id,
        inbound_message_id=inbound_message_id,
        category=category,
        source=source,
        confidence=confidence,
        notes=notes,
        reviewer_membership_id=reviewer_membership_id,
        classified_at=now,
    )
    db.add(classification)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_CLASSIFICATION_RECORDED,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={
            "category": category.value,
            "source": source.value,
            "inbound_message_id": (
                str(inbound_message_id) if inbound_message_id else None
            ),
        },
    )
    return classification


def _block_follow_up(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    recipient: CampaignRecipient | None,
    reason: str,
    now: datetime,
    status: CampaignRecipientStatus,
    actor_user_id: uuid.UUID | None = None,
    progression_status: FollowUpProgressionStatus = FollowUpProgressionStatus.STOPPED,
) -> None:
    if recipient is None or recipient.workspace_id != workspace_id:
        return
    preserve_existing_stop = (
        status == CampaignRecipientStatus.REPLIED
        and recipient.status
        in {
            CampaignRecipientStatus.OPTED_OUT,
            CampaignRecipientStatus.EXCLUDED,
        }
    )
    recipient.follow_up_blocked = True
    recipient.follow_up_block_reason = reason[:300]
    recipient.follow_up_blocked_at = now
    recipient.last_reply_at = now
    if not preserve_existing_stop:
        recipient.status = status
    followups.stop_recipient_follow_ups(
        db,
        workspace_id=workspace_id,
        recipient=recipient,
        reason=reason,
        now=now,
        actor_user_id=actor_user_id,
        progression_status=progression_status,
    )


def _create_suppression_from_conversation(
    db: Session,
    *,
    conversation: Conversation,
    recipient: CampaignRecipient | None,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    reason: str,
    now: datetime,
) -> ContactSuppression | None:
    raw_email = None
    contact_id: uuid.UUID | None = None
    if recipient is not None and recipient.workspace_id == conversation.workspace_id:
        raw_email = recipient.normalized_email
        contact_id = recipient.contact_id
    if raw_email is None and conversation.contact_id is not None:
        contact = _contact_is_owned(
            db,
            workspace_id=conversation.workspace_id,
            contact_id=conversation.contact_id,
        )
        raw_email = contact.normalized_email if contact else None
        contact_id = contact.id if contact else None
    if raw_email is None:
        for participant in conversation.participants or []:
            try:
                raw_email = normalize_email(participant)
            except ValueError:
                continue
            if raw_email:
                break
    if not raw_email:
        return None
    try:
        normalized_email = normalize_email(raw_email)
    except ValueError:
        return None
    existing = db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == conversation.workspace_id,
            ContactSuppression.normalized_email == normalized_email,
        )
    )
    if existing is not None:
        return existing
    suppression = ContactSuppression(
        workspace_id=conversation.workspace_id,
        contact_id=contact_id,
        email=raw_email.strip()[:320],
        normalized_email=normalized_email,
        reason=reason[:300],
        source="conversation_unsubscribe",
        created_by_membership_id=actor_membership_id,
    )
    db.add(suppression)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.CONTACT_SUPPRESSED,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="contact_suppression",
        target_id=str(suppression.id),
        event_data={
            "source": suppression.source,
            "conversation_id": str(conversation.id),
        },
    )
    return suppression


def associate_inbound_message(
    db: Session,
    *,
    message: InboundMessage,
    actor_user_id: uuid.UUID | None = None,
    actor_membership_id: uuid.UUID | None = None,
) -> Conversation | None:
    """Associate a stored inbound snapshot with a conversation.

    This function stages changes only; the caller owns the transaction. It is
    idempotent for repeated ingestion of the same snapshot.
    """

    db.flush()
    existing_link = db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.inbound_message_id == message.id
        )
    )
    if existing_link is not None:
        return db.get(Conversation, existing_link.conversation_id)

    workspace_id = message.workspace_id
    evidence: list[_EvidenceMatch] = []
    ambiguous = False

    in_reply_to_ids = parse_message_ids(message.in_reply_to)
    if in_reply_to_ids:
        attempt = _find_outbound_attempt(
            db, workspace_id=workspace_id, message_ids=in_reply_to_ids
        )
        if attempt is not None:
            validated = _validate_attempt_evidence(
                db, workspace_id=workspace_id, attempt=attempt
            )
            if validated is not None:
                contact_id, campaign_id, recipient_id = validated
                existing = db.scalar(
                    select(Conversation).where(
                        Conversation.workspace_id == workspace_id,
                        Conversation.campaign_recipient_id == recipient_id,
                    )
                )
                if existing is None:
                    existing = _create_conversation(
                        db,
                        workspace_id=workspace_id,
                        contact_id=contact_id,
                        campaign_id=campaign_id,
                        campaign_recipient_id=recipient_id,
                        mailbox_account_id=None,
                        subject=message.subject or "",
                        participants=_participants(message),
                        status=ConversationStatus.AWAITING_REPLY,
                        association_status=ConversationAssociationStatus.LINKED,
                        needs_review=False,
                        notes=None,
                        actor_user_id=actor_user_id,
                    )
                evidence.append(
                    _EvidenceMatch(
                        conversation_id=existing.id,
                        evidence="outbound_in_reply_to",
                        campaign_id=campaign_id,
                        campaign_recipient_id=recipient_id,
                        contact_id=contact_id,
                        attempt_id=attempt.id,
                    )
                )
        inbound = _find_inbound_message(
            db,
            workspace_id=workspace_id,
            message_ids=in_reply_to_ids,
            exclude_id=message.id,
        )
        if inbound is not None and inbound.conversation_id is not None:
            candidate = db.get(Conversation, inbound.conversation_id)
            if candidate is not None and candidate.workspace_id == workspace_id:
                evidence.append(
                    _EvidenceMatch(
                        conversation_id=candidate.id,
                        evidence="inbound_in_reply_to",
                    )
                )

    own_message_ids = parse_message_ids(message.message_id)
    if own_message_ids:
        duplicate = _find_inbound_message(
            db,
            workspace_id=workspace_id,
            message_ids=own_message_ids,
            exclude_id=message.id,
        )
        if duplicate is not None and duplicate.conversation_id is not None:
            candidate = db.get(Conversation, duplicate.conversation_id)
            if candidate is not None and candidate.workspace_id == workspace_id:
                evidence.append(
                    _EvidenceMatch(
                        conversation_id=candidate.id,
                        evidence="exact_inbound_message_id",
                    )
                )

    for message_id in parse_message_ids(message.references):
        referenced_attempt = _find_outbound_attempt(
            db, workspace_id=workspace_id, message_ids=[message_id]
        )
        if referenced_attempt is not None:
            validated = _validate_attempt_evidence(
                db, workspace_id=workspace_id, attempt=referenced_attempt
            )
            if validated is not None:
                contact_id, campaign_id, recipient_id = validated
                candidate = db.scalar(
                    select(Conversation).where(
                        Conversation.workspace_id == workspace_id,
                        Conversation.campaign_recipient_id == recipient_id,
                    )
                )
                if candidate is not None:
                    evidence.append(
                        _EvidenceMatch(
                            conversation_id=candidate.id,
                            evidence="references_outbound",
                            campaign_id=campaign_id,
                            campaign_recipient_id=recipient_id,
                            contact_id=contact_id,
                            attempt_id=referenced_attempt.id,
                        )
                    )
        referenced_inbound = _find_inbound_message(
            db,
            workspace_id=workspace_id,
            message_ids=[message_id],
            exclude_id=message.id,
        )
        if referenced_inbound is not None and referenced_inbound.conversation_id:
            candidate = db.get(Conversation, referenced_inbound.conversation_id)
            if candidate is not None and candidate.workspace_id == workspace_id:
                evidence.append(
                    _EvidenceMatch(
                        conversation_id=candidate.id,
                        evidence="references_inbound",
                    )
                )

    distinct_ids = {item.conversation_id for item in evidence}
    if len(distinct_ids) > 1:
        ambiguous = True

    contact = _contact_is_owned(
        db, workspace_id=workspace_id, contact_id=message.contact_id
    )
    if not evidence:
        contact_conversations = list(
            db.scalars(
                select(Conversation).where(
                    Conversation.workspace_id == workspace_id,
                    Conversation.contact_id == message.contact_id,
                ).limit(10)
            ).all()
        )
        if len(contact_conversations) == 1 and contact is not None:
            evidence.append(
                _EvidenceMatch(
                    conversation_id=contact_conversations[0].id,
                    evidence="workspace_contact_support",
                    contact_id=contact.id,
                )
            )
        elif len(contact_conversations) > 1:
            ambiguous = True

    if ambiguous or len(distinct_ids) > 1:
        conversation = _create_conversation(
            db,
            workspace_id=workspace_id,
            contact_id=contact.id if contact else None,
            campaign_id=None,
            campaign_recipient_id=None,
            mailbox_account_id=message.mailbox_account_id,
            subject=message.subject or "",
            participants=_participants(message),
            status=ConversationStatus.NEEDS_REVIEW,
            association_status=ConversationAssociationStatus.AMBIGUOUS,
            needs_review=True,
            notes="Multiple plausible associations; campaign and recipient were not applied.",
            actor_user_id=actor_user_id,
        )
        association_status = ConversationMessageAssociationStatus.AMBIGUOUS
        link_notes = "Multiple plausible message associations."
    elif evidence:
        match = evidence[0]
        conversation = db.get(Conversation, match.conversation_id)
        if conversation is None or conversation.workspace_id != workspace_id:
            conversation = None
        if conversation is None:
            conversation = _create_conversation(
                db,
                workspace_id=workspace_id,
                contact_id=contact.id if contact else None,
                campaign_id=None,
                campaign_recipient_id=None,
                mailbox_account_id=message.mailbox_account_id,
                subject=message.subject or "",
                participants=_participants(message),
                status=ConversationStatus.NEEDS_REVIEW,
                association_status=ConversationAssociationStatus.UNMATCHED,
                needs_review=True,
                notes="The matched conversation was unavailable; association was preserved for review.",
                actor_user_id=actor_user_id,
            )
            association_status = ConversationMessageAssociationStatus.UNMATCHED
            link_notes = "Matched conversation was unavailable."
        else:
            campaign_conflict = (
                match.campaign_id is not None
                and conversation.campaign_id is not None
                and conversation.campaign_id != match.campaign_id
            )
            if campaign_conflict:
                conversation = _create_conversation(
                    db,
                    workspace_id=workspace_id,
                    contact_id=contact.id if contact else None,
                    campaign_id=None,
                    campaign_recipient_id=None,
                    mailbox_account_id=message.mailbox_account_id,
                    subject=message.subject or "",
                    participants=_participants(message),
                    status=ConversationStatus.NEEDS_REVIEW,
                    association_status=ConversationAssociationStatus.AMBIGUOUS,
                    needs_review=True,
                    notes="Conflicting campaign evidence; campaign association was not applied.",
                    actor_user_id=actor_user_id,
                )
                association_status = ConversationMessageAssociationStatus.AMBIGUOUS
                link_notes = "Conflicting campaign evidence."
            else:
                association_status = ConversationMessageAssociationStatus.LINKED
                link_notes = match.evidence
                if match.campaign_id is not None:
                    conversation.campaign_id = match.campaign_id
                if match.campaign_recipient_id is not None:
                    conversation.campaign_recipient_id = match.campaign_recipient_id
                if match.contact_id is not None:
                    conversation.contact_id = match.contact_id
                    conversation.organisation_id = _organisation_for_contact(
                        db,
                        workspace_id=workspace_id,
                        contact_id=match.contact_id,
                    )
                if conversation.mailbox_account_id is None:
                    conversation.mailbox_account_id = message.mailbox_account_id
                if not conversation.subject:
                    conversation.subject = (message.subject or "")[:1000]
                merged_participants = list(conversation.participants or [])
                for participant in _participants(message):
                    if participant not in merged_participants:
                        merged_participants.append(participant)
                conversation.participants = merged_participants[:20]
                conversation.association_status = (
                    ConversationAssociationStatus.REVIEWED
                    if conversation.association_status
                    == ConversationAssociationStatus.REVIEWED
                    else ConversationAssociationStatus.LINKED
                )
                conversation.needs_review = False
                conversation.status = ConversationStatus.REPLIED
    else:
        conversation = _create_conversation(
            db,
            workspace_id=workspace_id,
            contact_id=contact.id if contact else None,
            campaign_id=None,
            campaign_recipient_id=None,
            mailbox_account_id=message.mailbox_account_id,
            subject=message.subject or "",
            participants=_participants(message),
            status=ConversationStatus.NEEDS_REVIEW,
            association_status=ConversationAssociationStatus.UNMATCHED,
            needs_review=True,
            notes="No reliable threading or participant match was found.",
            actor_user_id=actor_user_id,
        )
        association_status = ConversationMessageAssociationStatus.UNMATCHED
        link_notes = "Unmatched inbound message preserved for review."

    occurred_at = message.message_date or message.retrieved_at
    if occurred_at.tzinfo is None:
        occurred_at = occurred_at.replace(tzinfo=timezone.utc)
    _link_message(
        db,
        conversation=conversation,
        direction=ConversationMessageDirection.INBOUND,
        inbound_message_id=message.id,
        delivery_attempt_id=None,
        occurred_at=occurred_at,
        message_id=message.message_id,
        original_message_id=message.message_id,
        association_status=association_status,
        notes=link_notes,
    )
    message.conversation_id = conversation.id
    _touch_conversation(conversation, inbound_at=occurred_at)

    for match in evidence:
        if match.attempt_id is None:
            continue
        matched_attempt = db.get(DeliveryAttempt, match.attempt_id)
        if matched_attempt is None:
            continue
        if conversation.campaign_recipient_id is None or (
            matched_attempt.campaign_recipient_id != conversation.campaign_recipient_id
        ):
            continue
        link_delivery_attempt(
            db,
            attempt=matched_attempt,
            allow_create=False,
            actor_user_id=actor_user_id,
        )

    recipient = None
    if conversation.campaign_recipient_id is not None:
        recipient = db.get(CampaignRecipient, conversation.campaign_recipient_id)
        if recipient is not None and recipient.workspace_id == workspace_id:
            _block_follow_up(
                db,
                workspace_id=workspace_id,
                recipient=recipient,
                reason="Reply received for campaign recipient.",
                now=occurred_at,
                status=CampaignRecipientStatus.REPLIED,
                actor_user_id=actor_user_id,
            )

    if _has_explicit_no_contact(message):
        _upsert_classification(
            db,
            conversation=conversation,
            inbound_message_id=message.id,
            category=ReplyClassificationCategory.UNSUBSCRIBE,
            source=ReplyClassificationSource.RULE,
            confidence=0.9,
            notes="Explicit no-contact language detected in the inbound message.",
            reviewer_membership_id=None,
            actor_user_id=actor_user_id,
            now=occurred_at,
        )
        conversation.needs_review = True
        conversation.status = ConversationStatus.NEEDS_REVIEW
        if recipient is not None:
            _block_follow_up(
                db,
                workspace_id=workspace_id,
                recipient=recipient,
                reason="Explicit unsubscribe/no-contact request.",
                now=occurred_at,
                status=CampaignRecipientStatus.OPTED_OUT,
                actor_user_id=actor_user_id,
            )
            _create_suppression_from_conversation(
                db,
                conversation=conversation,
                recipient=recipient,
                actor_user_id=actor_user_id,
                actor_membership_id=actor_membership_id,
                reason="Explicit unsubscribe/no-contact request in conversation.",
                now=occurred_at,
            )

    return conversation


def link_delivery_attempt(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    allow_create: bool,
    actor_user_id: uuid.UUID | None = None,
) -> Conversation | None:
    """Link delivery evidence to an existing conversation.

    Only an SMTP-accepted attempt may create a conversation. Failed, blocked
    and uncertain attempts are linked only where reliable evidence already
    established a conversation, and their real delivery status is preserved.
    """

    db.flush()
    existing_link = db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.delivery_attempt_id == attempt.id
        )
    )
    if existing_link is not None:
        return db.get(Conversation, existing_link.conversation_id)

    if attempt.status in {
        DeliveryAttemptStatus.PENDING,
        DeliveryAttemptStatus.SENDING,
        DeliveryAttemptStatus.RETRY_SCHEDULED,
        DeliveryAttemptStatus.CANCELLED,
    }:
        return None

    accepted = attempt.status == DeliveryAttemptStatus.ACCEPTED
    workspace_id = attempt.workspace_id
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.workspace_id == workspace_id,
            Conversation.campaign_recipient_id == attempt.campaign_recipient_id,
        ).limit(1)
    )
    if conversation is None:
        # Fail closed even if a caller passes allow_create=True: only an
        # SMTP-accepted attempt is evidence that an outbound message exists.
        if not allow_create or not accepted:
            return None
        validated = _validate_attempt_evidence(
            db, workspace_id=workspace_id, attempt=attempt
        )
        if validated is None:
            return None
        contact_id, campaign_id, recipient_id = validated
        recipient = db.get(CampaignRecipient, recipient_id)
        sender = attempt.sender_account
        subject, _body = _attempt_content(
            db,
            attempt=attempt,
            recipient=recipient,
            sender=sender,
        )
        conversation = _create_conversation(
            db,
            workspace_id=workspace_id,
            contact_id=contact_id,
            campaign_id=campaign_id,
            campaign_recipient_id=recipient_id,
            mailbox_account_id=None,
            subject=(subject or "")[:1000],
            participants=[recipient.normalized_email] if recipient else [],
            status=ConversationStatus.AWAITING_REPLY,
            association_status=ConversationAssociationStatus.LINKED,
            needs_review=False,
            notes=None,
            actor_user_id=actor_user_id,
        )
    elif conversation.contact_id is None or conversation.campaign_id is None:
        validated = _validate_attempt_evidence(
            db, workspace_id=workspace_id, attempt=attempt
        )
        if validated is not None:
            contact_id, campaign_id, recipient_id = validated
            if conversation.contact_id is None:
                conversation.contact_id = contact_id
            if conversation.campaign_id is None:
                conversation.campaign_id = campaign_id
            if conversation.campaign_recipient_id is None:
                conversation.campaign_recipient_id = recipient_id

    occurred_at = attempt.completed_at or attempt.started_at or attempt.created_at
    if occurred_at.tzinfo is None:
        occurred_at = occurred_at.replace(tzinfo=timezone.utc)
    _link_message(
        db,
        conversation=conversation,
        direction=ConversationMessageDirection.OUTBOUND,
        inbound_message_id=None,
        delivery_attempt_id=attempt.id,
        occurred_at=occurred_at,
        message_id=attempt.message_id_header,
        original_message_id=attempt.message_id_header,
        association_status=ConversationMessageAssociationStatus.LINKED,
        notes="SMTP accepted for processing; inbox delivery is not confirmed."
        if accepted
        else "Delivery attempt did not result in SMTP acceptance.",
    )
    if accepted:
        _touch_conversation(conversation, outbound_at=occurred_at)
    return conversation


def list_conversations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: ConversationStatus | None = None,
    association_status: ConversationAssociationStatus | None = None,
    contact_id: uuid.UUID | None = None,
    campaign_id: uuid.UUID | None = None,
    organisation_id: uuid.UUID | None = None,
    needs_review: bool | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Conversation]:
    query = select(Conversation).where(Conversation.workspace_id == workspace_id)
    if status is not None:
        query = query.where(Conversation.status == status)
    if association_status is not None:
        query = query.where(Conversation.association_status == association_status)
    if contact_id is not None:
        query = query.where(Conversation.contact_id == contact_id)
    if campaign_id is not None:
        query = query.where(Conversation.campaign_id == campaign_id)
    if organisation_id is not None:
        query = query.where(Conversation.organisation_id == organisation_id)
    if needs_review is not None:
        query = query.where(Conversation.needs_review.is_(needs_review))
    return list(
        db.scalars(
            query.order_by(
                func.coalesce(Conversation.last_message_at, Conversation.created_at).desc()
            )
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_conversations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: ConversationStatus | None = None,
    association_status: ConversationAssociationStatus | None = None,
    contact_id: uuid.UUID | None = None,
    campaign_id: uuid.UUID | None = None,
    organisation_id: uuid.UUID | None = None,
    needs_review: bool | None = None,
) -> int:
    query = select(func.count()).select_from(Conversation).where(
        Conversation.workspace_id == workspace_id
    )
    if status is not None:
        query = query.where(Conversation.status == status)
    if association_status is not None:
        query = query.where(Conversation.association_status == association_status)
    if contact_id is not None:
        query = query.where(Conversation.contact_id == contact_id)
    if campaign_id is not None:
        query = query.where(Conversation.campaign_id == campaign_id)
    if organisation_id is not None:
        query = query.where(Conversation.organisation_id == organisation_id)
    if needs_review is not None:
        query = query.where(Conversation.needs_review.is_(needs_review))
    return int(db.scalar(query) or 0)


def get_conversation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
) -> Conversation | None:
    return db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.workspace_id == workspace_id,
        )
    )


def list_messages(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    limit: int = 200,
    offset: int = 0,
) -> list[ConversationMessage]:
    return list(
        db.scalars(
            select(ConversationMessage)
            .where(
                ConversationMessage.conversation_id == conversation_id,
                ConversationMessage.workspace_id == workspace_id,
            )
            .order_by(ConversationMessage.occurred_at.asc(), ConversationMessage.id.asc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_messages(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(ConversationMessage)
            .where(
                ConversationMessage.conversation_id == conversation_id,
                ConversationMessage.workspace_id == workspace_id,
            )
        )
        or 0
    )


def conversation_response(conversation: Conversation) -> ConversationResponse:
    response = ConversationResponse.model_validate(conversation)
    if conversation.contact is not None:
        response.contact_name = conversation.contact.full_name
    if conversation.campaign is not None:
        response.campaign_name = conversation.campaign.name
    if conversation.organisation is not None:
        response.organisation_name = conversation.organisation.name
    response.primary_participant = (
        conversation.participants[0] if conversation.participants else None
    )
    return response


def _attempt_content(
    db: Session,
    *,
    attempt: DeliveryAttempt,
    recipient: CampaignRecipient | None,
    sender: Any,
) -> tuple[str | None, str | None]:
    """Present outbound evidence without duplicating message content.

    Follow-up attempts resolve their step template so the conversation does
    not misreport the initial campaign draft as the follow-up message.
    """
    if recipient is None:
        return None, None
    if attempt.follow_up_run_id is not None:
        run = db.get(CampaignFollowUpRun, attempt.follow_up_run_id)
        step = (
            db.get(CampaignFollowUpStep, run.sequence_step_id)
            if run is not None
            else None
        )
        campaign = db.get(OutreachCampaign, attempt.campaign_id)
        if step is None or campaign is None:
            return None, None
        try:
            return followups.render_step_content(
                step=step,
                recipient=recipient,
                campaign=campaign,
                sender=sender,
            )
        except Exception:
            return step.subject_template, step.body_template
    draft = recipient.message_draft
    if draft is None:
        return None, None
    return draft.subject, draft.body


def message_response(link: ConversationMessage) -> ConversationMessageResponse:
    response = ConversationMessageResponse.model_validate(link)
    if link.inbound_message is not None:
        message = link.inbound_message
        response.subject = message.subject
        response.body_text = message.body_text
        response.from_email = message.from_email
        response.from_name = message.from_name
        response.to_emails = list(message.to_emails or [])
        response.cc_emails = list(message.cc_emails or [])
        response.timestamp = message.message_date or message.retrieved_at
        response.source_status = message.processing_status.value
        response.content_unavailable = not bool(message.body_text)
    if link.delivery_attempt is not None:
        attempt = link.delivery_attempt
        recipient = attempt.recipient
        sender = attempt.sender_account
        session = object_session(attempt)
        subject: str | None = None
        body: str | None = None
        if session is not None:
            subject, body = _attempt_content(
                session,
                attempt=attempt,
                recipient=recipient,
                sender=sender,
            )
        elif recipient is not None and recipient.message_draft is not None:
            subject = recipient.message_draft.subject
            body = recipient.message_draft.body
        response.subject = subject
        response.body_text = body
        response.content_unavailable = not bool(body)
        response.from_email = sender.from_email if sender is not None else None
        response.from_name = sender.from_name if sender is not None else None
        response.to_emails = [recipient.normalized_email] if recipient else []
        response.timestamp = (
            attempt.completed_at or attempt.started_at or attempt.created_at
        )
        response.delivery_status = attempt.status
        response.delivery_failure_category = (
            attempt.failure_category.value if attempt.failure_category else None
        )
        response.delivery_failure_message = attempt.failure_message
        response.delivery_evidence = attempt.response_category
        response.campaign_id = attempt.campaign_id
        response.campaign_recipient_id = attempt.campaign_recipient_id
        response.smtp_message_id = attempt.smtp_message_id
        if attempt.status == DeliveryAttemptStatus.ACCEPTED:
            response.delivery_label = "smtp_accepted_not_delivery_confirmed"
        elif attempt.status == DeliveryAttemptStatus.UNCERTAIN:
            response.delivery_label = "uncertain_not_retried"
        elif attempt.status == DeliveryAttemptStatus.BLOCKED:
            response.delivery_label = "blocked_not_sent"
        elif attempt.status == DeliveryAttemptStatus.FAILED:
            response.delivery_label = "failed_not_sent"
        else:
            response.delivery_label = attempt.status.value
    return response


def update_status(
    db: Session,
    *,
    conversation: Conversation,
    status: ConversationStatus,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> Conversation:
    previous = conversation.status
    if previous == ConversationStatus.CLOSED and status != ConversationStatus.OPEN:
        raise ConversationStateError(
            "A closed conversation must be reopened before it can be changed."
        )
    conversation.status = status
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_STATUS_UPDATED,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={"from": previous.value, "to": status.value},
    )
    db.commit()
    db.refresh(conversation)
    return conversation


def mark_review(
    db: Session,
    *,
    conversation: Conversation,
    note: str | None,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> Conversation:
    assert_conversation_active(conversation)
    conversation.status = ConversationStatus.NEEDS_REVIEW
    conversation.association_status = ConversationAssociationStatus.AMBIGUOUS
    conversation.needs_review = True
    conversation.association_notes = (note or "Association marked for review.")[:1000]
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_ASSOCIATION_MARKED_REVIEW,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={"needs_review": True},
    )
    db.commit()
    db.refresh(conversation)
    return conversation


def _status_from_activity(conversation: Conversation) -> ConversationStatus:
    if conversation.last_inbound_at is not None:
        return ConversationStatus.REPLIED
    if conversation.last_outbound_at is not None:
        return ConversationStatus.AWAITING_REPLY
    return ConversationStatus.OPEN


def resolve_association(
    db: Session,
    *,
    conversation: Conversation,
    payload: Any,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> Conversation:
    assert_conversation_active(conversation)
    fields = payload.model_fields_set
    contact_id = payload.contact_id if "contact_id" in fields else None
    campaign_id = payload.campaign_id if "campaign_id" in fields else None
    recipient_id = (
        payload.campaign_recipient_id if "campaign_recipient_id" in fields else None
    )

    if "contact_id" in fields and contact_id is not None:
        if _contact_is_owned(
            db, workspace_id=conversation.workspace_id, contact_id=contact_id
        ) is None:
            raise ConversationValidationError("Contact not found in this workspace.")
        conversation.contact_id = contact_id
        conversation.organisation_id = _organisation_for_contact(
            db, workspace_id=conversation.workspace_id, contact_id=contact_id
        )
    elif "contact_id" in fields:
        conversation.contact_id = None
        conversation.organisation_id = None

    if "campaign_id" in fields and campaign_id is not None:
        campaign = db.get(OutreachCampaign, campaign_id)
        if campaign is None or campaign.workspace_id != conversation.workspace_id:
            raise ConversationValidationError("Campaign not found in this workspace.")
        conversation.campaign_id = campaign_id
    elif "campaign_id" in fields:
        conversation.campaign_id = None

    if "campaign_recipient_id" in fields and recipient_id is not None:
        recipient = db.get(CampaignRecipient, recipient_id)
        if (
            recipient is None
            or recipient.workspace_id != conversation.workspace_id
            or (
                conversation.campaign_id is not None
                and recipient.campaign_id != conversation.campaign_id
            )
        ):
            raise ConversationValidationError(
                "Campaign recipient is not valid for this workspace/campaign."
            )
        conversation.campaign_recipient_id = recipient_id
    elif "campaign_recipient_id" in fields:
        conversation.campaign_recipient_id = None

    # A recipient is authoritative for its campaign and contact. This prevents a
    # reviewed association from mixing a contact/campaign with a recipient that
    # belongs to different records.
    if conversation.campaign_recipient_id is not None:
        recipient = db.get(CampaignRecipient, conversation.campaign_recipient_id)
        if (
            recipient is None
            or recipient.workspace_id != conversation.workspace_id
        ):
            raise ConversationValidationError(
                "Campaign recipient is not valid for this workspace."
            )
        if conversation.campaign_id is None:
            conversation.campaign_id = recipient.campaign_id
        elif conversation.campaign_id != recipient.campaign_id:
            raise ConversationValidationError(
                "Campaign recipient does not belong to the selected campaign."
            )
        if conversation.contact_id is None:
            conversation.contact_id = recipient.contact_id
            conversation.organisation_id = _organisation_for_contact(
                db,
                workspace_id=conversation.workspace_id,
                contact_id=recipient.contact_id,
            )
        elif conversation.contact_id != recipient.contact_id:
            raise ConversationValidationError(
                "Campaign recipient does not match the selected contact."
            )

    if conversation.campaign_recipient_id is not None:
        reviewed_recipient = db.get(
            CampaignRecipient, conversation.campaign_recipient_id
        )
        has_inbound = (
            db.scalar(
                select(ConversationMessage.id)
                .where(
                    ConversationMessage.conversation_id == conversation.id,
                    ConversationMessage.workspace_id == conversation.workspace_id,
                    ConversationMessage.direction
                    == ConversationMessageDirection.INBOUND,
                )
                .limit(1)
            )
            is not None
        )
        if (
            reviewed_recipient is not None
            and reviewed_recipient.workspace_id == conversation.workspace_id
            and has_inbound
            and not reviewed_recipient.follow_up_blocked
        ):
            _block_follow_up(
                db,
                workspace_id=conversation.workspace_id,
                recipient=reviewed_recipient,
                reason="Inbound reply associated with campaign recipient during review.",
                now=_now(),
                status=CampaignRecipientStatus.REPLIED,
                actor_user_id=actor_user_id,
            )

    conversation.association_status = ConversationAssociationStatus.REVIEWED
    conversation.needs_review = False
    conversation.association_notes = (
        payload.note[:1000] if payload.note else "Association resolved by review."
    )
    conversation.status = _status_from_activity(conversation)
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_ASSOCIATION_RESOLVED,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={
            "contact_id": str(conversation.contact_id) if conversation.contact_id else None,
            "campaign_id": (
                str(conversation.campaign_id) if conversation.campaign_id else None
            ),
            "campaign_recipient_id": (
                str(conversation.campaign_recipient_id)
                if conversation.campaign_recipient_id
                else None
            ),
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(conversation)
    return conversation


def record_classification(
    db: Session,
    *,
    conversation: Conversation,
    payload: ReplyClassificationRequest,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> ReplyClassification:
    assert_conversation_active(conversation)
    inbound_message_id = payload.inbound_message_id
    if inbound_message_id is not None:
        linked = db.scalar(
            select(ConversationMessage.id).where(
                ConversationMessage.conversation_id == conversation.id,
                ConversationMessage.workspace_id == conversation.workspace_id,
                ConversationMessage.inbound_message_id == inbound_message_id,
            )
        )
        if linked is None:
            raise ConversationValidationError(
                "Inbound message is not linked to this conversation."
            )
    else:
        inbound_message_id = db.scalar(
            select(ConversationMessage.inbound_message_id)
            .where(
                ConversationMessage.conversation_id == conversation.id,
                ConversationMessage.workspace_id == conversation.workspace_id,
                ConversationMessage.direction == ConversationMessageDirection.INBOUND,
                ConversationMessage.inbound_message_id.is_not(None),
            )
            .order_by(ConversationMessage.occurred_at.desc())
            .limit(1)
        )
    now = _now()
    classification = _upsert_classification(
        db,
        conversation=conversation,
        inbound_message_id=inbound_message_id,
        category=payload.category,
        source=ReplyClassificationSource.MANUAL,
        confidence=None,
        notes=payload.notes,
        reviewer_membership_id=actor_membership_id,
        actor_user_id=actor_user_id,
        now=now,
    )
    if payload.category == ReplyClassificationCategory.UNCERTAIN:
        conversation.needs_review = True
        conversation.status = ConversationStatus.NEEDS_REVIEW
    elif conversation.campaign_recipient_id is not None:
        recipient = db.get(CampaignRecipient, conversation.campaign_recipient_id)
        if recipient is not None and recipient.workspace_id == conversation.workspace_id:
            if payload.category in {
                ReplyClassificationCategory.UNSUBSCRIBE,
                ReplyClassificationCategory.COMPLAINT,
            }:
                reason = f"Conversation classified as {payload.category.value}."
                _block_follow_up(
                    db,
                    workspace_id=conversation.workspace_id,
                    recipient=recipient,
                    reason=reason,
                    now=now,
                    status=CampaignRecipientStatus.OPTED_OUT,
                    actor_user_id=actor_user_id,
                )
                _create_suppression_from_conversation(
                    db,
                    conversation=conversation,
                    recipient=recipient,
                    reason=reason,
                    now=now,
                    actor_user_id=actor_user_id,
                    actor_membership_id=actor_membership_id,
                )
            elif payload.category == ReplyClassificationCategory.BOUNCE_DELIVERY_FAILURE:
                _block_follow_up(
                    db,
                    workspace_id=conversation.workspace_id,
                    recipient=recipient,
                    reason="Conversation classified as a bounce delivery failure.",
                    now=now,
                    status=CampaignRecipientStatus.EXCLUDED,
                    actor_user_id=actor_user_id,
                )
            else:
                _block_follow_up(
                    db,
                    workspace_id=conversation.workspace_id,
                    recipient=recipient,
                    reason=f"Confirmed reply classified as {payload.category.value}.",
                    now=now,
                    status=CampaignRecipientStatus.REPLIED,
                    actor_user_id=actor_user_id,
                )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(classification)
    return classification


def list_classifications(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    limit: int = 50,
    offset: int = 0,
) -> list[ReplyClassification]:
    return list(
        db.scalars(
            select(ReplyClassification)
            .where(
                ReplyClassification.workspace_id == workspace_id,
                ReplyClassification.conversation_id == conversation_id,
            )
            .order_by(ReplyClassification.classified_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def record_no_contact(
    db: Session,
    *,
    conversation: Conversation,
    notes: str | None,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> Conversation:
    assert_conversation_active(conversation)
    now = _now()
    inbound_message_id = db.scalar(
        select(ConversationMessage.inbound_message_id)
        .where(
            ConversationMessage.conversation_id == conversation.id,
            ConversationMessage.workspace_id == conversation.workspace_id,
            ConversationMessage.direction == ConversationMessageDirection.INBOUND,
            ConversationMessage.inbound_message_id.is_not(None),
        )
        .order_by(ConversationMessage.occurred_at.desc())
        .limit(1)
    )
    _upsert_classification(
        db,
        conversation=conversation,
        inbound_message_id=inbound_message_id,
        category=ReplyClassificationCategory.UNSUBSCRIBE,
        source=ReplyClassificationSource.MANUAL,
        confidence=None,
        notes=notes or "Explicit no-contact decision recorded by an authorised user.",
        reviewer_membership_id=actor_membership_id,
        actor_user_id=actor_user_id,
        now=now,
    )
    recipient = None
    if conversation.campaign_recipient_id is not None:
        recipient = db.get(CampaignRecipient, conversation.campaign_recipient_id)
    _block_follow_up(
        db,
        workspace_id=conversation.workspace_id,
        recipient=recipient,
        reason="Explicit no-contact decision recorded.",
        now=now,
        status=CampaignRecipientStatus.OPTED_OUT,
        actor_user_id=actor_user_id,
    )
    _create_suppression_from_conversation(
        db,
        conversation=conversation,
        recipient=recipient,
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        reason="Explicit no-contact decision recorded in conversation.",
        now=now,
    )
    conversation.status = ConversationStatus.CLOSED
    conversation.needs_review = False
    record_audit_event(
        db,
        AuditEventType.CONVERSATION_NO_CONTACT_RECORDED,
        actor_user_id=actor_user_id,
        workspace_id=conversation.workspace_id,
        target_type="conversation",
        target_id=str(conversation.id),
        event_data={
            "campaign_recipient_id": (
                str(recipient.id) if recipient is not None else None
            ),
            "suppression": True,
        },
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(conversation)
    return conversation


def list_conversation_audit(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    limit: int = 50,
    offset: int = 0,
) -> list[AuditEvent]:
    return list(
        db.scalars(
            select(AuditEvent)
            .where(
                AuditEvent.workspace_id == workspace_id,
                AuditEvent.target_type == "conversation",
                AuditEvent.target_id == str(conversation_id),
            )
            .order_by(AuditEvent.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_conversation_audit(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(
                AuditEvent.workspace_id == workspace_id,
                AuditEvent.target_type == "conversation",
                AuditEvent.target_id == str(conversation_id),
            )
        )
        or 0
    )


def assert_conversation_active(conversation: Conversation) -> None:
    if conversation.status == ConversationStatus.CLOSED:
        raise ConversationStateError(
            "Closed conversations cannot be changed without reopening them."
        )
