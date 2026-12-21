from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

from sqlalchemy import func, select

from app.models.audit import AuditEvent
from app.models.conversation import (
    Conversation,
    ConversationMessage,
    ReplyClassification,
)
from app.models.delivery import CampaignExecution, DeliveryAttempt
from app.models.enums import (
    AuditEventType,
    CampaignApprovalStatus,
    CampaignExecutionStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    ConversationAssociationStatus,
    ConversationMessageAssociationStatus,
    ConversationMessageDirection,
    ConversationStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    EmailVerificationStatus,
    EmploymentStatus,
    ImapAuthMode,
    ImapSecurityMode,
    InboundMessageStatus,
    ReplyClassificationCategory,
    ReplyClassificationSource,
    SenderAccountStatus,
    SenderConnectionStatus,
    SenderIdentityStatus,
    WorkspaceRole,
)
from app.models.intelligence import Contact, ContactOrganisation, Organisation
from app.models.mailbox import InboundMessage, MailboxAccount
from app.models.outreach import (
    CampaignApproval,
    CampaignRecipient,
    ContactSuppression,
    OutreachCampaign,
)
from app.models.sender_account import SenderAccount
from app.schemas.mailbox_accounts import InboundRetrievalRequest
from app.services import conversations, email_delivery, mailbox_accounts
from app.services.workspace import add_membership

NOW = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)


def _path(workspace_id, conversation_id=None, suffix=""):
    base = f"/api/v1/workspaces/{workspace_id}/conversations"
    if conversation_id is None:
        return base + suffix
    return f"{base}/{conversation_id}{suffix}"


def _create_contact(db, workspace, *, email="alice@example.com", name="Alice Example"):
    contact = Contact(
        owner_workspace_id=workspace.id,
        full_name=name,
        normalized_name=name.lower(),
        email=email,
        normalized_email=email.lower(),
        email_verification_status=EmailVerificationStatus.VERIFIED,
    )
    db.add(contact)
    db.flush()
    db.commit()
    db.refresh(contact)
    return contact


def _attach_organisation(db, workspace, contact, *, name="Acme Ltd"):
    organisation = Organisation(
        owner_workspace_id=workspace.id,
        name=name,
        normalized_name=name.lower(),
    )
    db.add(organisation)
    db.flush()
    employment = ContactOrganisation(
        owner_workspace_id=workspace.id,
        contact_id=contact.id,
        organisation_id=organisation.id,
        employment_status=EmploymentStatus.CURRENT,
    )
    db.add(employment)
    db.commit()
    db.refresh(organisation)
    return organisation


def _create_sender(db, workspace, *, email="sales@example.com"):
    sender = SenderAccount(
        workspace_id=workspace.id,
        name="Primary sender",
        smtp_host="smtp.example.com",
        smtp_port=587,
        from_email=email,
        from_name="Sales Team",
        connection_status=SenderConnectionStatus.CONNECTED,
        account_status=SenderAccountStatus.ACTIVE,
        identity_status=SenderIdentityStatus.NOT_VERIFIED,
    )
    db.add(sender)
    db.commit()
    db.refresh(sender)
    return sender


def _create_campaign(
    db,
    workspace,
    *,
    name="Campaign",
    sender=None,
    status=CampaignStatus.ACTIVE,
):
    campaign = OutreachCampaign(
        workspace_id=workspace.id,
        name=name,
        status=status,
        revision=1,
        sender_account_id=sender.id if sender is not None else None,
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)
    return campaign


def _create_recipient(
    db,
    workspace,
    campaign,
    contact,
    *,
    email=None,
    status=CampaignRecipientStatus.APPROVED,
):
    address = email or contact.email or "person@example.com"
    recipient = CampaignRecipient(
        campaign_id=campaign.id,
        workspace_id=workspace.id,
        contact_id=contact.id,
        email=address,
        normalized_email=address.lower(),
        recipient_name=contact.full_name,
        email_verification_status=EmailVerificationStatus.VERIFIED,
        status=status,
    )
    db.add(recipient)
    db.commit()
    db.refresh(recipient)
    return recipient


def _create_execution(db, workspace, campaign, sender):
    execution = CampaignExecution(
        workspace_id=workspace.id,
        campaign_id=campaign.id,
        campaign_revision=campaign.revision,
        sender_account_id=sender.id if sender is not None else None,
        status=CampaignExecutionStatus.ACTIVE,
        requested_at=NOW,
    )
    db.add(execution)
    db.commit()
    db.refresh(execution)
    return execution


def _approve_campaign(db, campaign, sender, membership):
    approval = CampaignApproval(
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
        campaign_revision=campaign.revision,
        sender_account_id=sender.id,
        approver_membership_id=membership.id,
        status=CampaignApprovalStatus.APPROVED,
        decided_at=NOW,
    )
    db.add(approval)
    db.commit()
    db.refresh(approval)
    return approval


def _create_attempt(
    db,
    workspace,
    campaign,
    execution,
    recipient,
    sender,
    *,
    status=DeliveryAttemptStatus.ACCEPTED,
    message_id="<outbound-1@example.com>",
    smtp_message_id="<smtp-1@example.com>",
):
    attempt = DeliveryAttempt(
        workspace_id=workspace.id,
        campaign_id=campaign.id,
        campaign_execution_id=execution.id,
        campaign_recipient_id=recipient.id,
        campaign_revision=campaign.revision,
        sender_account_id=sender.id if sender is not None else None,
        idempotency_key=f"attempt:{uuid.uuid4()}",
        status=status,
        attempt_number=1,
        started_at=NOW,
        completed_at=NOW,
        response_category="smtp_accepted" if status == DeliveryAttemptStatus.ACCEPTED else None,
        message_id_header=message_id,
        smtp_message_id=smtp_message_id if status == DeliveryAttemptStatus.ACCEPTED else None,
        failure_category=(
            DeliveryFailureCategory.CONNECTION
            if status == DeliveryAttemptStatus.FAILED
            else None
        ),
        failure_message="Fake failure" if status == DeliveryAttemptStatus.FAILED else None,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return attempt


def _create_mailbox(db, workspace):
    account = MailboxAccount(
        workspace_id=workspace.id,
        name="Inbound sales",
        imap_host="imap.example.com",
        imap_port=993,
        security_mode=ImapSecurityMode.IMPLICIT_TLS,
        auth_mode=ImapAuthMode.NONE,
        mailbox="INBOX",
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account


def _create_inbound(
    db,
    workspace,
    mailbox,
    *,
    uid,
    message_id=None,
    in_reply_to=None,
    references=None,
    from_email="alice@example.com",
    subject="Re: Hello",
    body="Thanks for reaching out.",
    contact_id=None,
    occurred_at=NOW,
):
    message = InboundMessage(
        workspace_id=workspace.id,
        mailbox_account_id=mailbox.id,
        uidvalidity=100,
        uid=uid,
        message_id=message_id,
        in_reply_to=in_reply_to,
        references=references,
        from_email=from_email,
        from_name="Alice Example",
        to_emails=["sales@example.com"],
        cc_emails=[],
        subject=subject,
        message_date=occurred_at,
        body_text=body,
        size_bytes=len(body),
        processing_status=InboundMessageStatus.PARSED,
        contact_id=contact_id,
        retrieved_at=occurred_at,
    )
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


def _associate(db, message):
    conversation = conversations.associate_inbound_message(db, message=message)
    db.commit()
    assert conversation is not None
    db.refresh(conversation)
    return conversation


def _link_attempt(db, attempt, *, allow_create):
    conversation = conversations.link_delivery_attempt(
        db,
        attempt=attempt,
        allow_create=allow_create,
    )
    db.commit()
    if conversation is not None:
        db.refresh(conversation)
    return conversation


def test_message_id_normalization_and_reference_parsing():
    assert conversations.normalize_message_id("<ABC@Example.COM>") == "abc@example.com"
    assert conversations.normalize_message_id("  <id@example.com>  ") == "id@example.com"
    assert conversations.normalize_message_id("not-an-id") is None
    assert conversations.normalize_message_id("bad id@example.com") is None
    assert conversations.normalize_message_id(None) is None
    assert conversations.parse_message_ids(
        "<a@example.com> <b@example.com>"
    ) == ["a@example.com", "b@example.com"]
    assert conversations.parse_message_ids(
        "<a@example.com> a@example.com"
    ) == ["a@example.com"]


def test_inbound_reply_links_outbound_evidence_and_blocks_follow_up(
    db, make_workspace, authenticate_as
):
    workspace, membership, owner = make_workspace(
        name="Conversation Reply", slug="conversation-reply"
    )
    authenticate_as(owner)
    contact = _create_contact(db, workspace)
    organisation = _attach_organisation(db, workspace, contact)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    attempt = _create_attempt(
        db,
        workspace,
        campaign,
        execution,
        recipient,
        sender,
        message_id="<outbound-1@example.com>",
    )
    mailbox = _create_mailbox(db, workspace)

    outbound_conversation = _link_attempt(db, attempt, allow_create=True)
    assert outbound_conversation is not None
    assert outbound_conversation.status == ConversationStatus.AWAITING_REPLY
    assert outbound_conversation.contact_id == contact.id
    assert outbound_conversation.organisation_id == organisation.id
    assert outbound_conversation.last_outbound_at is not None

    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<reply-1@example.com>",
        in_reply_to="<outbound-1@example.com>",
        body="Thanks, this is useful.",
        contact_id=contact.id,
    )
    conversation = _associate(db, inbound)

    assert conversation.id == outbound_conversation.id
    assert conversation.status == ConversationStatus.REPLIED
    assert conversation.association_status == ConversationAssociationStatus.LINKED
    assert conversation.needs_review is False
    assert conversation.last_inbound_at is not None
    assert conversation.last_message_at is not None
    assert conversation.mailbox_account_id == mailbox.id
    assert inbound.conversation_id == conversation.id

    db.expire_all()
    refreshed_recipient = db.get(CampaignRecipient, recipient.id)
    assert refreshed_recipient is not None
    assert refreshed_recipient.status == CampaignRecipientStatus.REPLIED
    assert refreshed_recipient.follow_up_blocked is True
    assert refreshed_recipient.follow_up_blocked_at is not None
    assert refreshed_recipient.last_reply_at is not None

    links = list(
        db.scalars(
            select(ConversationMessage)
            .where(ConversationMessage.conversation_id == conversation.id)
            .order_by(ConversationMessage.occurred_at.asc())
        ).all()
    )
    assert len(links) == 2
    assert {link.direction for link in links} == {
        ConversationMessageDirection.INBOUND,
        ConversationMessageDirection.OUTBOUND,
    }
    outbound_link = next(
        link for link in links if link.direction == ConversationMessageDirection.OUTBOUND
    )
    assert outbound_link.delivery_attempt_id == attempt.id
    assert outbound_link.message_id_header == "outbound-1@example.com"
    assert "inbox delivery is not confirmed" in (outbound_link.notes or "")

    # Re-processing the same snapshot must not duplicate evidence.
    same_conversation = _associate(db, inbound)
    assert same_conversation.id == conversation.id
    assert db.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(
            ConversationMessage.conversation_id == conversation.id,
            ConversationMessage.inbound_message_id == inbound.id,
        )
    ) == 1

    event_types = set(
        db.scalars(
            select(AuditEvent.event_type).where(AuditEvent.workspace_id == workspace.id)
        ).all()
    )
    assert AuditEventType.CONVERSATION_CREATED.value in event_types


def test_inbound_threading_and_exact_message_id_stay_in_one_conversation(
    db, make_workspace
):
    workspace, membership, _ = make_workspace(
        name="Conversation Thread", slug="conversation-thread"
    )
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    attempt = _create_attempt(
        db, workspace, campaign, execution, recipient, sender
    )
    mailbox = _create_mailbox(db, workspace)
    conversation = _link_attempt(db, attempt, allow_create=True)
    assert conversation is not None

    first = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<reply-1@example.com>",
        in_reply_to="<outbound-1@example.com>",
        contact_id=contact.id,
    )
    assert _associate(db, first).id == conversation.id

    second = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=2,
        message_id="<reply-2@example.com>",
        in_reply_to="<reply-1@example.com>",
        body="A follow-up in the same thread.",
        contact_id=contact.id,
    )
    assert _associate(db, second).id == conversation.id

    duplicate = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=3,
        message_id="<reply-1@example.com>",
        body="A duplicate snapshot of the first reply.",
        contact_id=contact.id,
    )
    assert _associate(db, duplicate).id == conversation.id

    db.expire_all()
    assert db.scalar(
        select(func.count())
        .select_from(Conversation)
        .where(Conversation.workspace_id == workspace.id)
    ) == 1
    assert db.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(ConversationMessage.conversation_id == conversation.id)
    ) == 4


def test_ambiguous_inbound_evidence_is_preserved_without_guessing(
    db, make_workspace
):
    workspace, membership, _ = make_workspace(
        name="Conversation Ambiguous", slug="conversation-ambiguous"
    )
    contact_a = _create_contact(db, workspace, email="a@example.com", name="Alice A")
    contact_b = _create_contact(db, workspace, email="b@example.com", name="Bob B")
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient_a = _create_recipient(
        db, workspace, campaign, contact_a, email="a@example.com"
    )
    execution = _create_execution(db, workspace, campaign, sender)
    attempt_a = _create_attempt(
        db,
        workspace,
        campaign,
        execution,
        recipient_a,
        sender,
        message_id="<outbound-a@example.com>",
    )
    # A second execution is not possible for the same campaign, so use a second
    # campaign to model independent outbound evidence.
    campaign_b = _create_campaign(db, workspace, name="Campaign B", sender=sender)
    _approve_campaign(db, campaign_b, sender, membership)
    recipient_b = _create_recipient(
        db, workspace, campaign_b, contact_b, email="b@example.com"
    )
    execution_b = _create_execution(db, workspace, campaign_b, sender)
    attempt_b = _create_attempt(
        db,
        workspace,
        campaign_b,
        execution_b,
        recipient_b,
        sender,
        message_id="<outbound-b@example.com>",
    )
    conversation_a = _link_attempt(db, attempt_a, allow_create=True)
    conversation_b = _link_attempt(db, attempt_b, allow_create=True)
    assert conversation_a is not None and conversation_b is not None
    assert conversation_a.id != conversation_b.id

    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<ambiguous@example.com>",
        references="<outbound-a@example.com> <outbound-b@example.com>",
        contact_id=contact_a.id,
    )
    conversation = _associate(db, inbound)

    assert conversation.id not in {conversation_a.id, conversation_b.id}
    assert conversation.status == ConversationStatus.NEEDS_REVIEW
    assert conversation.association_status == ConversationAssociationStatus.AMBIGUOUS
    assert conversation.needs_review is True
    assert conversation.campaign_id is None
    assert conversation.campaign_recipient_id is None
    assert conversation.contact_id == contact_a.id
    link = db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.inbound_message_id == inbound.id
        )
    )
    assert link is not None
    assert link.association_status == ConversationMessageAssociationStatus.AMBIGUOUS

    db.expire_all()
    for recipient in (recipient_a, recipient_b):
        refreshed = db.get(CampaignRecipient, recipient.id)
        assert refreshed is not None
        assert refreshed.follow_up_blocked is False


def test_unmatched_inbound_is_preserved_for_review_without_content_duplication(
    db, make_workspace
):
    workspace, _, _ = make_workspace(
        name="Conversation Unmatched", slug="conversation-unmatched"
    )
    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<unmatched@example.com>",
        body="This message has no reliable thread evidence.",
        from_email="stranger@example.com",
    )
    conversation = _associate(db, inbound)

    assert conversation.status == ConversationStatus.NEEDS_REVIEW
    assert conversation.association_status == ConversationAssociationStatus.UNMATCHED
    assert conversation.needs_review is True
    assert conversation.campaign_id is None
    assert conversation.contact_id is None
    assert conversation.participants[0] == "stranger@example.com"
    assert "sales@example.com" in conversation.participants
    assert not hasattr(conversation, "body_text")

    link = db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.inbound_message_id == inbound.id
        )
    )
    assert link is not None
    response = conversations.message_response(link)
    assert response.body_text == "This message has no reliable thread evidence."
    assert response.content_unavailable is False
    assert response.source_status == "parsed"

    assert _associate(db, inbound).id == conversation.id
    assert db.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(ConversationMessage.inbound_message_id == inbound.id)
    ) == 1


def test_only_accepted_attempts_can_create_conversations(db, make_workspace):
    workspace, membership, _ = make_workspace(
        name="Conversation Outbound", slug="conversation-outbound"
    )
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    accepted = _create_attempt(
        db, workspace, campaign, execution, recipient, sender
    )
    conversation = _link_attempt(db, accepted, allow_create=True)
    assert conversation is not None
    assert conversation.status == ConversationStatus.AWAITING_REPLY
    link = db.scalar(
        select(ConversationMessage).where(
            ConversationMessage.delivery_attempt_id == accepted.id
        )
    )
    assert link is not None
    response = conversations.message_response(link)
    assert response.delivery_status == DeliveryAttemptStatus.ACCEPTED
    assert response.delivery_label == "smtp_accepted_not_delivery_confirmed"

    failed_contact = _create_contact(
        db, workspace, email="failed@example.com", name="Failed Person"
    )
    failed_campaign = _create_campaign(db, workspace, name="Failed campaign", sender=sender)
    _approve_campaign(db, failed_campaign, sender, membership)
    failed_recipient = _create_recipient(
        db, workspace, failed_campaign, failed_contact, email="failed@example.com"
    )
    failed_execution = _create_execution(db, workspace, failed_campaign, sender)
    failed = _create_attempt(
        db,
        workspace,
        failed_campaign,
        failed_execution,
        failed_recipient,
        sender,
        status=DeliveryAttemptStatus.FAILED,
        message_id="<failed@example.com>",
    )
    assert _link_attempt(db, failed, allow_create=True) is None
    assert db.scalar(
        select(func.count())
        .select_from(Conversation)
        .where(Conversation.campaign_recipient_id == failed_recipient.id)
    ) == 0


def test_review_resolve_status_and_association_ownership(
    db, client, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Conversation Review", slug="conversation-review"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Conversation Other",
        slug="conversation-other",
        user=make_user(email="conversation-review-other@example.com"),
    )
    authenticate_as(owner)
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    recipient = _create_recipient(db, workspace, campaign, contact)
    other_contact = _create_contact(
        db, other_workspace, email="other@example.com", name="Other Contact"
    )
    other_campaign = _create_campaign(
        db, other_workspace, name="Other campaign", sender=None
    )
    other_recipient = _create_recipient(
        db, other_workspace, other_campaign, other_contact, email="other@example.com"
    )
    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<review@example.com>",
        contact_id=contact.id,
    )
    conversation = _associate(db, inbound)
    assert conversation.needs_review is True

    reviewed = client.post(
        _path(workspace.id, conversation.id, "/review"),
        json={"note": "Please review the association."},
    )
    assert reviewed.status_code == 200, reviewed.text
    assert reviewed.json()["needs_review"] is True
    assert reviewed.json()["association_status"] == "ambiguous"

    other_contact_response = client.post(
        _path(workspace.id, conversation.id, "/resolve-association"),
        json={"contact_id": str(other_contact.id)},
    )
    assert other_contact_response.status_code == 422, other_contact_response.text
    other_campaign_response = client.post(
        _path(workspace.id, conversation.id, "/resolve-association"),
        json={"campaign_id": str(other_campaign.id)},
    )
    assert other_campaign_response.status_code == 422, other_campaign_response.text
    other_recipient_response = client.post(
        _path(workspace.id, conversation.id, "/resolve-association"),
        json={"campaign_recipient_id": str(other_recipient.id)},
    )
    assert other_recipient_response.status_code == 422, other_recipient_response.text

    mismatched = client.post(
        _path(workspace.id, conversation.id, "/resolve-association"),
        json={
            "campaign_id": str(campaign.id),
            "campaign_recipient_id": str(other_recipient.id),
        },
    )
    assert mismatched.status_code == 422, mismatched.text

    resolved = client.post(
        _path(workspace.id, conversation.id, "/resolve-association"),
        json={
            "contact_id": str(contact.id),
            "campaign_id": str(campaign.id),
            "campaign_recipient_id": str(recipient.id),
            "note": "Matched by human review.",
        },
    )
    assert resolved.status_code == 200, resolved.text
    body = resolved.json()
    assert body["association_status"] == "reviewed"
    assert body["needs_review"] is False
    assert body["contact_id"] == str(contact.id)
    assert body["campaign_id"] == str(campaign.id)
    assert body["campaign_recipient_id"] == str(recipient.id)
    assert body["status"] == "replied"

    closed = client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "closed"},
    )
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "closed"

    blocked = client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "replied"},
    )
    assert blocked.status_code == 409, blocked.text

    reopened = client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "open"},
    )
    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["status"] == "open"

    assert client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "closed"},
    ).status_code == 200
    assert client.post(
        _path(workspace.id, conversation.id, "/review"),
        json={"note": "Cannot review closed"},
    ).status_code == 409


def test_manual_classification_correction_and_uncertain_review(
    db, client, make_workspace, authenticate_as
):
    workspace, _, owner = make_workspace(
        name="Conversation Classification", slug="conversation-classification"
    )
    authenticate_as(owner)
    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<classification@example.com>",
        body="I am interested in learning more.",
    )
    conversation = _associate(db, inbound)

    first = client.post(
        _path(workspace.id, conversation.id, "/classifications"),
        json={"category": "positive_interest", "notes": "Manual review."},
    )
    assert first.status_code == 201, first.text
    classification = first.json()
    assert classification["source"] == "manual"
    assert classification["category"] == "positive_interest"
    assert classification["reviewer_membership_id"]
    classification_id = classification["id"]

    same = client.post(
        _path(workspace.id, conversation.id, "/classifications"),
        json={"category": "positive_interest", "notes": "Manual review."},
    )
    assert same.status_code == 201, same.text
    assert same.json()["id"] == classification_id

    corrected = client.post(
        _path(workspace.id, conversation.id, "/classifications"),
        json={"category": "request_information", "notes": "Corrected after review."},
    )
    assert corrected.status_code == 201, corrected.text
    assert corrected.json()["id"] == classification_id
    assert corrected.json()["category"] == "request_information"

    other_inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=2,
        message_id="<other-classification@example.com>",
        body="A different thread.",
    )
    other_conversation = _associate(db, other_inbound)
    invalid = client.post(
        _path(workspace.id, conversation.id, "/classifications"),
        json={
            "category": "positive_interest",
            "inbound_message_id": str(other_inbound.id),
        },
    )
    assert invalid.status_code == 422, invalid.text

    uncertain = client.post(
        _path(workspace.id, conversation.id, "/classifications"),
        json={"category": "uncertain", "notes": "Needs a human decision."},
    )
    assert uncertain.status_code == 201, uncertain.text
    detail = client.get(_path(workspace.id, conversation.id))
    assert detail.status_code == 200
    assert detail.json()["status"] == "needs_review"

    event_types = set(
        db.scalars(
            select(AuditEvent.event_type).where(
                AuditEvent.workspace_id == workspace.id
            )
        ).all()
    )
    assert AuditEventType.CONVERSATION_CLASSIFICATION_RECORDED.value in event_types
    assert AuditEventType.CONVERSATION_CLASSIFICATION_CORRECTED.value in event_types


def test_explicit_unsubscribe_creates_suppression_and_gate_blocks_suppressed(
    db, make_workspace, monkeypatch
):
    workspace, membership, _ = make_workspace(
        name="Conversation Unsubscribe", slug="conversation-unsubscribe"
    )
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    attempt = _create_attempt(
        db, workspace, campaign, execution, recipient, sender
    )
    mailbox = _create_mailbox(db, workspace)
    conversation = _link_attempt(db, attempt, allow_create=True)
    assert conversation is not None

    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<unsubscribe@example.com>",
        in_reply_to="<outbound-1@example.com>",
        body="Please unsubscribe me and do not contact me again.",
        contact_id=contact.id,
    )
    conversation = _associate(db, inbound)

    classification = db.scalar(
        select(ReplyClassification).where(
            ReplyClassification.conversation_id == conversation.id
        )
    )
    assert classification is not None
    assert classification.category == ReplyClassificationCategory.UNSUBSCRIBE
    assert classification.source == ReplyClassificationSource.RULE
    assert classification.confidence == 0.9

    db.expire_all()
    refreshed_recipient = db.get(CampaignRecipient, recipient.id)
    assert refreshed_recipient is not None
    assert refreshed_recipient.status == CampaignRecipientStatus.OPTED_OUT
    assert refreshed_recipient.follow_up_blocked is True
    suppression = db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == workspace.id,
            ContactSuppression.normalized_email == "alice@example.com",
        )
    )
    assert suppression is not None
    assert suppression.source == "conversation_unsubscribe"

    refreshed_conversation = db.get(Conversation, conversation.id)
    assert refreshed_conversation is not None
    assert refreshed_conversation.needs_review is True
    assert refreshed_conversation.status == ConversationStatus.NEEDS_REVIEW

    monkeypatch.setattr(
        email_delivery,
        "get_settings",
        lambda: SimpleNamespace(
            email_delivery_global_stop=False,
            email_delivery_allow_unverified_senders=True,
            app_env="test",
        ),
    )
    decision = email_delivery.evaluate_delivery_gate(
        db,
        execution=db.get(CampaignExecution, execution.id),
        attempt=db.get(DeliveryAttempt, attempt.id),
    )
    assert decision.allowed is False
    assert decision.permanent is True
    assert decision.category == DeliveryFailureCategory.SUPPRESSED


def test_manual_no_contact_stops_follow_up_and_uses_participant_fallback(
    db, client, make_workspace, authenticate_as
):
    workspace, membership, owner = make_workspace(
        name="Conversation No Contact", slug="conversation-no-contact"
    )
    authenticate_as(owner)
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    attempt = _create_attempt(
        db, workspace, campaign, execution, recipient, sender
    )
    mailbox = _create_mailbox(db, workspace)
    conversation = _link_attempt(db, attempt, allow_create=True)
    assert conversation is not None
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<manual-no-contact@example.com>",
        in_reply_to="<outbound-1@example.com>",
        contact_id=contact.id,
    )
    conversation = _associate(db, inbound)

    stopped = client.post(
        _path(workspace.id, conversation.id, "/no-contact"),
        json={"notes": "Customer asked us to stop."},
    )
    assert stopped.status_code == 200, stopped.text
    assert stopped.json()["status"] == "closed"

    db.expire_all()
    refreshed_recipient = db.get(CampaignRecipient, recipient.id)
    assert refreshed_recipient is not None
    assert refreshed_recipient.status == CampaignRecipientStatus.OPTED_OUT
    assert refreshed_recipient.follow_up_blocked is True
    manual = db.scalar(
        select(ReplyClassification).where(
            ReplyClassification.conversation_id == conversation.id
        )
    )
    assert manual is not None
    assert manual.category == ReplyClassificationCategory.UNSUBSCRIBE
    assert manual.source == ReplyClassificationSource.MANUAL
    assert db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == workspace.id,
            ContactSuppression.normalized_email == "alice@example.com",
        )
    ) is not None

    assert client.post(
        _path(workspace.id, conversation.id, "/no-contact"),
        json={},
    ).status_code == 409

    # An unmatched conversation with no contact still suppresses the sender
    # address recorded in the preserved participant evidence.
    unmatched_inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=2,
        message_id="<participant-no-contact@example.com>",
        from_email="lead@example.com",
        body="Please do not contact me.",
    )
    unmatched = _associate(db, unmatched_inbound)
    unmatched_stopped = client.post(
        _path(workspace.id, unmatched.id, "/no-contact"),
        json={},
    )
    assert unmatched_stopped.status_code == 200, unmatched_stopped.text
    assert db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.workspace_id == workspace.id,
            ContactSuppression.normalized_email == "lead@example.com",
        )
    ) is not None


def test_conversation_permissions_workspace_isolation_and_audit_secrecy(
    db, client, make_workspace, authenticate_as, make_user
):
    workspace, _, owner = make_workspace(
        name="Conversation Permissions", slug="conversation-permissions"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Conversation Permissions Other",
        slug="conversation-permissions-other",
        user=make_user(email="conversation-other-owner@example.com"),
    )
    manager = make_user(email="conversation-manager@example.com")
    add_membership(
        db, workspace=workspace, user=manager, role=WorkspaceRole.CAMPAIGN_MANAGER
    )
    sales = make_user(email="conversation-sales@example.com")
    add_membership(
        db, workspace=workspace, user=sales, role=WorkspaceRole.SALES_REPRESENTATIVE
    )
    analyst = make_user(email="conversation-analyst@example.com")
    add_membership(
        db, workspace=workspace, user=analyst, role=WorkspaceRole.ANALYST
    )
    viewer = make_user(email="conversation-viewer@example.com")
    add_membership(
        db, workspace=workspace, user=viewer, role=WorkspaceRole.VIEWER
    )

    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<permissions@example.com>",
        body="Private conversation body content.",
    )
    conversation = _associate(db, inbound)
    other_mailbox = _create_mailbox(db, other_workspace)
    other_inbound = _create_inbound(
        db,
        other_workspace,
        other_mailbox,
        uid=1,
        message_id="<other-workspace@example.com>",
        body="Other workspace body.",
    )
    other_conversation = _associate(db, other_inbound)

    authenticate_as(owner)
    assert client.get(_path(workspace.id)).status_code == 200
    assert client.get(_path(workspace.id, conversation.id)).status_code == 200
    assert client.get(_path(workspace.id, other_conversation.id)).status_code == 404
    assert client.get(
        _path(workspace.id, other_conversation.id, "/messages")
    ).status_code == 404

    authenticate_as(manager)
    assert client.get(_path(workspace.id, conversation.id)).status_code == 200
    assert client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "open"},
    ).status_code == 403

    authenticate_as(analyst)
    assert client.get(_path(workspace.id, conversation.id)).status_code == 200
    assert client.get(
        _path(workspace.id, conversation.id, "/messages")
    ).status_code == 200
    assert client.post(
        _path(workspace.id, conversation.id, "/review"),
        json={"note": "Analyst cannot manage."},
    ).status_code == 403

    authenticate_as(sales)
    assert client.get(_path(workspace.id, conversation.id)).status_code == 200
    assert client.patch(
        _path(workspace.id, conversation.id, "/status"),
        json={"status": "awaiting_reply"},
    ).status_code == 200
    assert client.post(
        _path(workspace.id, conversation.id, "/review"),
        json={"note": "Sales can review."},
    ).status_code == 200

    authenticate_as(viewer)
    assert client.get(_path(workspace.id)).status_code == 403
    assert client.get(_path(workspace.id, conversation.id)).status_code == 403

    authenticate_as(analyst)
    audit = client.get(_path(workspace.id, conversation.id, "/audit"))
    assert audit.status_code == 200
    serialized = json.dumps(audit.json())
    assert "Private conversation body content." not in serialized
    assert "encrypted_credentials" not in serialized

    authenticate_as(other_owner)
    assert client.get(_path(other_workspace.id)).status_code == 200
    assert client.get(_path(other_workspace.id, conversation.id)).status_code == 404


def test_conversation_pagination_and_filters(db, client, make_workspace, authenticate_as):
    workspace, _, owner = make_workspace(
        name="Conversation Filters", slug="conversation-filters"
    )
    authenticate_as(owner)
    mailbox = _create_mailbox(db, workspace)
    created = []
    for index, status in enumerate(
        (ConversationStatus.NEEDS_REVIEW, ConversationStatus.REPLIED, ConversationStatus.OPEN),
        start=1,
    ):
        inbound = _create_inbound(
            db,
            workspace,
            mailbox,
            uid=index,
            message_id=f"<filter-{index}@example.com>",
        )
        conversation = _associate(db, inbound)
        conversation.status = status
        conversation.association_status = (
            ConversationAssociationStatus.UNMATCHED
            if index < 3
            else ConversationAssociationStatus.LINKED
        )
        conversation.needs_review = index == 1
        db.commit()
        created.append(conversation.id)

    first_page = client.get(_path(workspace.id) + "?limit=1&offset=0")
    assert first_page.status_code == 200
    assert first_page.headers["X-Total-Count"] == "3"
    assert len(first_page.json()) == 1

    second_page = client.get(_path(workspace.id) + "?limit=1&offset=2")
    assert second_page.status_code == 200
    assert len(second_page.json()) == 1
    assert second_page.json()[0]["id"] != first_page.json()[0]["id"]

    review_filter = client.get(
        _path(workspace.id) + "?status=needs_review&limit=20"
    )
    assert review_filter.status_code == 200
    assert review_filter.headers["X-Total-Count"] == "1"
    assert review_filter.json()[0]["id"] == str(created[0])

    association_filter = client.get(
        _path(workspace.id) + "?association_status=unmatched&limit=20"
    )
    assert association_filter.status_code == 200
    assert association_filter.headers["X-Total-Count"] == "2"

    needs_review_filter = client.get(
        _path(workspace.id) + "?needs_review=true&limit=20"
    )
    assert needs_review_filter.status_code == 200
    assert needs_review_filter.headers["X-Total-Count"] == "1"

    assert client.get(_path(workspace.id) + "?limit=0").status_code == 422


class _FakeConnection:
    def __init__(self, header: bytes, raw: bytes) -> None:
        self.header = header
        self.raw = raw

    def response(self, name):
        if name == "UIDVALIDITY":
            return "UIDVALIDITY", [b"100"]
        if name == "UIDNEXT":
            return "UIDNEXT", [b"2"]
        return name, [b""]

    def uid(self, command, *args):
        if command == "search":
            return "OK", [b"1"]
        if command == "fetch":
            section = args[1]
            if section == "(RFC822.SIZE)":
                return "OK", [(b"(1 (RFC822.SIZE 300))", None)]
            if section == "(BODY.PEEK[HEADER])":
                return "OK", [(b"(1 (BODY.PEEK[HEADER] { %d }" % len(self.header), self.header)]
            return "OK", [(b"(1 (BODY.PEEK[])", self.raw)]
        return "OK", [b""]

    def logout(self):
        return None


def test_mailbox_retrieval_associates_inbound_message(
    db, make_workspace, monkeypatch
):
    workspace, membership, owner = make_workspace(
        name="Conversation Retrieval", slug="conversation-retrieval"
    )
    contact = _create_contact(db, workspace)
    sender = _create_sender(db, workspace)
    campaign = _create_campaign(db, workspace, sender=sender)
    _approve_campaign(db, campaign, sender, membership)
    recipient = _create_recipient(db, workspace, campaign, contact)
    execution = _create_execution(db, workspace, campaign, sender)
    attempt = _create_attempt(
        db, workspace, campaign, execution, recipient, sender
    )
    mailbox = _create_mailbox(db, workspace)
    conversation = _link_attempt(db, attempt, allow_create=True)
    assert conversation is not None

    raw = (
        b"Message-ID: <retrieved-reply@example.com>\r\n"
        b"In-Reply-To: <outbound-1@example.com>\r\n"
        b"From: Alice <alice@example.com>\r\n"
        b"To: sales@example.com\r\n"
        b"Subject: Re: Hello\r\n"
        b"Date: Tue, 01 Dec 2026 10:00:00 +0000\r\n"
        b"Content-Type: text/plain; charset=utf-8\r\n"
        b"\r\n"
        b"Retrieved reply body.\r\n"
    )
    header = raw.split(b"\r\n\r\n", 1)[0] + b"\r\n\r\n"
    fake = _FakeConnection(header, raw)

    monkeypatch.setattr(
        mailbox_accounts,
        "get_settings",
        lambda: SimpleNamespace(
            imap_max_messages_per_retrieval=20,
            imap_max_message_size_bytes=1_000_000,
            imap_max_text_chars=50_000,
        ),
    )
    monkeypatch.setattr(mailbox_accounts, "validate_imap_configuration", lambda **kwargs: None)
    monkeypatch.setattr(mailbox_accounts, "_open_session", lambda **kwargs: fake)

    result = mailbox_accounts.retrieve_messages(
        db,
        account=mailbox,
        request=InboundRetrievalRequest(limit=20),
        actor_user_id=owner.id,
    )
    assert result.stored_count == 1
    assert result.failed_count == 0

    stored = db.scalar(
        select(InboundMessage).where(
            InboundMessage.message_id == "<retrieved-reply@example.com>"
        )
    )
    assert stored is not None
    assert stored.conversation_id == conversation.id
    refreshed = db.get(Conversation, conversation.id)
    assert refreshed is not None
    assert refreshed.mailbox_account_id == mailbox.id
    assert refreshed.status == ConversationStatus.REPLIED
    assert db.scalar(
        select(func.count())
        .select_from(ConversationMessage)
        .where(ConversationMessage.conversation_id == conversation.id)
    ) == 2
