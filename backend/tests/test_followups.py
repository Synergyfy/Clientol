from __future__ import annotations

import smtplib
import socket
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app.db.session import SessionLocal
from app.models.conversation import Conversation, ConversationMessage
from app.models.delivery import CampaignExecution, DeliveryAttempt
from app.models.enums import (
    CampaignApprovalStatus,
    CampaignExecutionStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    ConversationAssociationStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    EmailVerificationStatus,
    FollowUpProgressionStatus,
    FollowUpRunStatus,
    ImapAuthMode,
    ImapSecurityMode,
    InboundMessageStatus,
    ReplyClassificationCategory,
    WorkspaceRole,
)
from app.models.followup import (
    CampaignFollowUpProgression,
    CampaignFollowUpRun,
    CampaignFollowUpStep,
)
from app.models.mailbox import InboundMessage, MailboxAccount
from app.models.outreach import (
    CampaignApproval,
    CampaignRecipient,
    ContactSuppression,
    OutreachCampaign,
)
from app.schemas.conversations import (
    ConversationAssociationResolveRequest,
    ReplyClassificationRequest,
)
from app.services import (
    conversations,
    email_delivery,
    followups,
    sender_accounts,
)
from app.services.workspace import add_membership


def _key_b64(raw: bytes = b"k" * 32) -> str:
    import base64

    return base64.urlsafe_b64encode(raw).decode("ascii")


def _settings(**overrides):
    values = {
        "email_credential_encryption_key": SecretStr(_key_b64()),
        "email_credential_key_id": "v1",
        "smtp_connection_timeout_seconds": 2.0,
        "smtp_allow_private_hosts": False,
        "smtp_allow_plaintext": False,
        "app_env": "test",
        "email_delivery_allow_unverified_senders": True,
        "email_delivery_global_stop": False,
        "email_delivery_batch_size": 20,
        "email_delivery_max_attempts": 3,
        "email_delivery_retry_base_seconds": 60,
        "email_delivery_retry_max_seconds": 3600,
        "email_delivery_stale_sending_seconds": 600,
        "email_delivery_max_message_bytes": 1_000_000,
        "email_followup_max_steps": 5,
        "email_followup_min_delay_seconds": 300,
        "email_followup_max_delay_seconds": 2_592_000,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


@pytest.fixture()
def delivery_config(monkeypatch):
    settings = _settings()
    monkeypatch.setattr(sender_accounts, "get_settings", lambda: settings)
    monkeypatch.setattr(email_delivery, "get_settings", lambda: settings)
    monkeypatch.setattr(followups, "get_settings", lambda: settings)
    monkeypatch.setattr(
        sender_accounts.socket,
        "getaddrinfo",
        lambda host, port, **kwargs: [
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                6,
                "",
                ("93.184.216.34", port),
            )
        ],
    )
    return settings


class FakeConnectionSMTP:
    instances: list["FakeConnectionSMTP"] = []

    def __init__(self, host, port, timeout=None, context=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.commands: list[str] = []
        self.__class__.instances.append(self)

    def ehlo(self):
        self.commands.append("ehlo")

    def starttls(self, context=None):
        self.commands.append("starttls")

    def login(self, username, password):
        self.commands.append("login")

    def sendmail(self, *args, **kwargs):
        raise AssertionError("A connection test must never send mail")

    def quit(self):
        self.commands.append("quit")

    def close(self):
        self.commands.append("close")


class FakeDeliverySMTP:
    instances: list["FakeDeliverySMTP"] = []
    error: Exception | None = None

    def __init__(self, host, port, timeout=None, context=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.messages: list = []
        self.commands: list[str] = []
        self.__class__.instances.append(self)

    @classmethod
    def reset(cls):
        cls.instances.clear()
        cls.error = None

    @classmethod
    def sent_messages(cls) -> list:
        return [message for item in cls.instances for message in item.messages]

    def starttls(self, context=None):
        self.commands.append("starttls")

    def login(self, username, password):
        self.commands.append("login")

    def send_message(self, message):
        if self.__class__.error is not None:
            raise self.__class__.error
        self.messages.append(message)
        self.commands.append("send_message")

    def quit(self):
        self.commands.append("quit")

    def close(self):
        self.commands.append("close")


def _campaign_path(workspace_id, campaign_id=None, suffix=""):
    base = f"/api/v1/workspaces/{workspace_id}/campaigns"
    if campaign_id is None:
        return base + suffix
    return f"{base}/{campaign_id}{suffix}"


def _sender_path(workspace_id, account_id=None, suffix=""):
    base = f"/api/v1/workspaces/{workspace_id}/sender-accounts"
    if account_id is None:
        return base + suffix
    return f"{base}/{account_id}{suffix}"


def _create_sender(client, workspace_id, email="sales@example.com"):
    response = client.post(
        _sender_path(workspace_id),
        json={
            "name": "Primary sender",
            "smtp_host": "smtp.example.com",
            "smtp_port": 587,
            "security_mode": "starttls",
            "auth_mode": "password",
            "username": "smtp-user",
            "password": "super-secret-password",
            "from_email": email,
            "from_name": "Sales Team",
            "reply_to_email": "reply@example.com",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _connect_sender(client, workspace_id, account_id, monkeypatch):
    FakeConnectionSMTP.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FakeConnectionSMTP)
    response = client.post(_sender_path(workspace_id, account_id, "/test"))
    assert response.status_code == 200, response.text
    assert response.json()["success"] is True
    return response.json()["account"]


def _create_campaign(client, workspace_id, name="Follow-up campaign"):
    response = client.post(
        _campaign_path(workspace_id),
        json={"name": name, "description": "Follow-up delivery"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_contact(client, workspace_id, *, name, email):
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/contacts",
        json={
            "full_name": name,
            "email": email,
            "email_verification_status": "verified",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _add_recipient_with_draft(
    client, workspace_id, campaign_id, contact, *, subject="Hello", body="Initial message."
):
    recipient = client.post(
        _campaign_path(workspace_id, campaign_id, "/recipients"),
        json={"contact_id": contact["id"]},
    )
    assert recipient.status_code == 201, recipient.text
    recipient_id = recipient.json()["id"]
    draft = client.put(
        _campaign_path(
            workspace_id, campaign_id, f"/recipients/{recipient_id}/message-draft"
        ),
        json={
            "subject": subject,
            "body": body,
            "body_format": "plain_text",
            "status": "ready",
        },
    )
    assert draft.status_code == 200, draft.text
    return recipient.json()


def _put_sequence(client, workspace_id, campaign_id, steps):
    return client.put(
        _campaign_path(workspace_id, campaign_id, "/follow-up-sequence"),
        json={"steps": steps},
    )


def _setup_campaign(
    client,
    db,
    workspace,
    membership,
    owner,
    authenticate_as,
    make_user,
    monkeypatch,
    *,
    recipients=(
        {"name": "Person Example", "email": "person@example.com"},
    ),
    steps=None,
    approve=True,
    activate=True,
    name="Follow-up campaign",
):
    authenticate_as(owner)
    sender = _create_sender(client, workspace.id)
    sender = _connect_sender(client, workspace.id, sender["id"], monkeypatch)
    campaign = _create_campaign(client, workspace.id, name=name)
    assigned = client.put(
        _campaign_path(workspace.id, campaign["id"], "/sender-account"),
        json={"sender_account_id": sender["id"]},
    )
    assert assigned.status_code == 200, assigned.text
    recipient_rows = []
    for item in recipients:
        contact = _create_contact(
            client,
            workspace.id,
            name=item["name"],
            email=item["email"],
        )
        recipient = _add_recipient_with_draft(
            client, workspace.id, campaign["id"], contact
        )
        recipient_rows.append({"recipient": recipient, "contact": contact})
    if steps:
        sequence = _put_sequence(
            client, workspace.id, campaign["id"], steps
        )
        assert sequence.status_code == 200, sequence.text
    if not approve:
        return {
            "sender": sender,
            "campaign": campaign,
            "recipients": recipient_rows,
        }
    submit = client.post(
        _campaign_path(workspace.id, campaign["id"], "/submit-review")
    )
    assert submit.status_code == 200, submit.text
    approver = make_user(email=f"approver-{uuid.uuid4().hex}@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=approver,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(approver)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"], "/approve"),
        json={"comment": "Approved for follow-up flow"},
    )
    assert approved.status_code == 200, approved.text
    campaign_detail = approved.json()
    authenticate_as(owner)
    if activate:
        activated = client.post(
            _campaign_path(workspace.id, campaign["id"], "/activate")
        )
        assert activated.status_code == 200, activated.text
    return {
        "sender": sender,
        "campaign": campaign_detail,
        "recipients": recipient_rows,
        "approver": approver,
    }


def _process(client, workspace_id, campaign_id, limit=20):
    return client.post(
        _campaign_path(workspace_id, campaign_id, "/execution/process"),
        json={"limit": limit},
    )


def _progress(client, workspace_id, campaign_id):
    response = client.get(
        _campaign_path(workspace_id, campaign_id, "/follow-up-progress")
    )
    assert response.status_code == 200, response.text
    return response.json()


def _make_due(db, *, only_recipient_id=None):
    db.expire_all()
    query = select(CampaignFollowUpRun).where(
        CampaignFollowUpRun.status == FollowUpRunStatus.SCHEDULED
    )
    if only_recipient_id is not None:
        query = query.where(
            CampaignFollowUpRun.campaign_recipient_id == only_recipient_id
        )
    due = datetime.now(timezone.utc) - timedelta(minutes=1)
    for run in db.scalars(query).all():
        run.due_at = due
        attempt = db.scalar(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id == run.id
            )
        )
        if attempt is not None:
            attempt.next_retry_at = due
    db.commit()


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
    message_id,
    in_reply_to=None,
    references=None,
    from_email="person@example.com",
    subject="Re: Hello",
    body="Thanks for reaching out.",
    contact_id=None,
):
    now = datetime.now(timezone.utc)
    message = InboundMessage(
        workspace_id=workspace.id,
        mailbox_account_id=mailbox.id,
        uidvalidity=100,
        uid=uid,
        message_id=message_id,
        in_reply_to=in_reply_to,
        references=references,
        from_email=from_email,
        from_name="Person Example",
        to_emails=["sales@example.com"],
        cc_emails=[],
        subject=subject,
        message_date=now,
        body_text=body,
        size_bytes=len(body),
        processing_status=InboundMessageStatus.PARSED,
        contact_id=contact_id,
        retrieved_at=now,
    )
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


def _suppression_count(db, workspace_id, email):
    return int(
        db.scalar(
            select(func.count())
            .select_from(ContactSuppression)
            .where(
                ContactSuppression.workspace_id == workspace_id,
                ContactSuppression.normalized_email == email.lower(),
            )
        )
        or 0
    )


def test_sequence_validation_and_idempotent_update(
    client, db, make_workspace, authenticate_as, delivery_config
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Validation", slug="follow-up-validation"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)

    unsupported = _put_sequence(
        client,
        workspace.id,
        campaign["id"],
        [
            {
                "position": 1,
                "delay_seconds": 300,
                "subject_template": "Hi {{salary}}",
                "body_template": "Body",
            }
        ],
    )
    assert unsupported.status_code == 422
    assert "unsupported template variable" in unsupported.text.lower()

    too_short = _put_sequence(
        client,
        workspace.id,
        campaign["id"],
        [
            {
                "position": 1,
                "delay_seconds": 10,
                "subject_template": "Hi {{recipient_name}}",
                "body_template": "Body",
            }
        ],
    )
    assert too_short.status_code == 422

    non_contiguous = _put_sequence(
        client,
        workspace.id,
        campaign["id"],
        [
            {
                "position": 1,
                "delay_seconds": 300,
                "subject_template": "One",
                "body_template": "Body",
            },
            {
                "position": 3,
                "delay_seconds": 600,
                "subject_template": "Two",
                "body_template": "Body",
            },
        ],
    )
    assert non_contiguous.status_code == 422

    too_many = _put_sequence(
        client,
        workspace.id,
        campaign["id"],
        [
            {
                "position": index,
                "delay_seconds": 300,
                "subject_template": f"Step {index}",
                "body_template": "Body",
            }
            for index in range(1, 7)
        ],
    )
    assert too_many.status_code == 422

    valid_steps = [
        {
            "delay_seconds": 300,
            "subject_template": "Checking in, {{recipient_name}}",
            "body_template": "Hello {{recipient_name}}, following up.",
            "body_format": "plain_text",
        },
        {
            "delay_seconds": 900,
            "subject_template": "One more note",
            "body_template": "Second follow-up for {{campaign_name}}.",
            "body_format": "plain_text",
        },
    ]
    created = _put_sequence(client, workspace.id, campaign["id"], valid_steps)
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["revision"] == 2
    assert [step["position"] for step in body["steps"]] == [1, 2]
    assert body["min_delay_seconds"] == 300
    assert body["max_steps"] == 5

    repeated = _put_sequence(client, workspace.id, campaign["id"], valid_steps)
    assert repeated.status_code == 200, repeated.text
    assert repeated.json()["revision"] == 2
    assert len(repeated.json()["steps"]) == 2

    read = client.get(
        _campaign_path(workspace.id, campaign["id"], "/follow-up-sequence")
    )
    assert read.status_code == 200
    assert len(read.json()["steps"]) == 2


def test_sequence_change_invalidates_approval_and_requires_reapproval(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Approval", slug="follow-up-approval"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "First nudge",
                "body_template": "Body for {{recipient_name}}",
            }
        ],
        activate=False,
    )
    campaign_id = prepared["campaign"]["id"]
    approved_campaign = db.scalar(
        select(OutreachCampaign).where(OutreachCampaign.id == uuid.UUID(campaign_id))
    )
    assert approved_campaign is not None
    db.refresh(approved_campaign)
    approved_revision = approved_campaign.revision
    approval = db.scalar(
        select(CampaignApproval).where(
            CampaignApproval.campaign_id == approved_campaign.id
        )
    )
    assert approval is not None
    assert approval.status == CampaignApprovalStatus.APPROVED

    changed = _put_sequence(
        client,
        workspace.id,
        campaign_id,
        [
            {
                "delay_seconds": 600,
                "subject_template": "Changed nudge",
                "body_template": "Different body for {{recipient_name}}",
            }
        ],
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["revision"] == approved_revision + 1
    db.expire_all()
    refreshed = db.get(OutreachCampaign, approved_campaign.id)
    assert refreshed is not None
    assert refreshed.status == CampaignStatus.DRAFT
    assert refreshed.revision == approved_revision + 1
    refreshed_approval = db.get(CampaignApproval, approval.id)
    assert refreshed_approval is not None
    assert refreshed_approval.status == CampaignApprovalStatus.INVALIDATED

    # Activation must be refused until the changed sequence is re-approved.
    activation = client.post(_campaign_path(workspace.id, campaign_id, "/activate"))
    assert activation.status_code == 409
    assert FakeDeliverySMTP.sent_messages() == []


def test_initial_acceptance_schedules_all_finite_follow_up_steps(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Finite", slug="follow-up-finite"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Following up, {{recipient_name}}",
                "body_template": (
                    "Hello {{recipient_name}} at {{organisation_name}}, "
                    "this is step one from {{sender_name}} about {{campaign_name}}."
                ),
            },
            {
                "delay_seconds": 600,
                "subject_template": "Second follow-up",
                "body_template": "Second body for {{recipient_name}}.",
            },
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    recipient_id = prepared["recipients"][0]["recipient"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)

    initial = _process(client, workspace.id, campaign_id)
    assert initial.status_code == 200, initial.text
    assert initial.json()["accepted_count"] == 1
    assert initial.json()["pending_count"] == 1
    assert initial.json()["status"] == "active"
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    assert FakeDeliverySMTP.sent_messages()[0]["Subject"] == "Hello"

    progress = _progress(client, workspace.id, campaign_id)
    assert len(progress) == 1
    assert progress[0]["status"] == "active"
    assert progress[0]["next_step_position"] == 1
    assert len(progress[0]["runs"]) == 1
    first_run = progress[0]["runs"][0]
    assert first_run["status"] == "scheduled"
    assert first_run["step_position"] == 1
    assert first_run["delivery_attempt_status"] == "pending"
    due_first = datetime.fromisoformat(first_run["due_at"])
    scheduled_first = datetime.fromisoformat(first_run["scheduled_at"])
    assert (due_first - scheduled_first).total_seconds() == 300

    # Future follow-up must not be picked up early.
    db.expire_all()
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 1

    _make_due(db, only_recipient_id=uuid.UUID(recipient_id))
    processed_first = email_delivery.process_due_attempts(db)
    assert processed_first == 1
    messages = FakeDeliverySMTP.sent_messages()
    assert len(messages) == 2
    follow_up_one = messages[1]
    assert follow_up_one["Subject"] == "Following up, Person Example"
    assert "Hello Person Example at , this is step one from Sales Team" in (
        follow_up_one.get_content()
    )
    assert follow_up_one["X-Clientol-Follow-Up-Position"] == "1"
    assert follow_up_one["To"] == "person@example.com"

    db.expire_all()
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "active"
    assert progress[0]["next_step_position"] == 2
    assert [run["status"] for run in progress[0]["runs"]] == [
        "accepted",
        "scheduled",
    ]

    _make_due(db, only_recipient_id=uuid.UUID(recipient_id))
    processed_second = email_delivery.process_due_attempts(db)
    assert processed_second == 1
    messages = FakeDeliverySMTP.sent_messages()
    assert len(messages) == 3
    assert messages[2]["Subject"] == "Second follow-up"
    assert messages[2].get_content().strip() == "Second body for Person Example."
    assert messages[2]["X-Clientol-Follow-Up-Position"] == "2"

    db.expire_all()
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "completed"
    assert progress[0]["next_step_position"] is None
    assert progress[0]["completed_at"] is not None
    assert [run["status"] for run in progress[0]["runs"]] == [
        "accepted",
        "accepted",
    ]
    execution = db.scalar(select(CampaignExecution))
    assert execution is not None
    assert execution.status == CampaignExecutionStatus.COMPLETED
    campaign = db.get(OutreachCampaign, uuid.UUID(campaign_id))
    assert campaign is not None
    assert campaign.status == CampaignStatus.COMPLETED

    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 3


def test_reply_unsubscribe_complaint_and_bounce_cancel_follow_ups_only_for_recipient(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Stops", slug="follow-up-stops"
    )
    recipients = [
        {"name": "Alice Reply", "email": "alice@example.com"},
        {"name": "Bob Unsubscribe", "email": "bob@example.com"},
        {"name": "Cara Unsub", "email": "cara@example.com"},
        {"name": "Dan Complaint", "email": "dan@example.com"},
        {"name": "Eve Bounce", "email": "eve@example.com"},
    ]
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        recipients=recipients,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Follow-up for {{recipient_name}}",
                "body_template": "Following up with {{recipient_name}}.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    initial = _process(client, workspace.id, campaign_id, limit=20)
    assert initial.status_code == 200, initial.text
    assert initial.json()["accepted_count"] == 5
    assert len(FakeDeliverySMTP.sent_messages()) == 5

    db.expire_all()
    recipient_by_email = {
        recipient.normalized_email: recipient
        for recipient in db.scalars(select(CampaignRecipient)).all()
    }
    initial_attempts = {
        attempt.campaign_recipient_id: attempt
        for attempt in db.scalars(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id.is_(None)
            )
        ).all()
    }
    mailbox = _create_mailbox(db, workspace)

    alice = recipient_by_email["alice@example.com"]
    bob = recipient_by_email["bob@example.com"]
    cara = recipient_by_email["cara@example.com"]
    dan = recipient_by_email["dan@example.com"]
    eve = recipient_by_email["eve@example.com"]

    reply_message = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=1,
        message_id="<reply-alice@example.com>",
        in_reply_to=initial_attempts[alice.id].message_id_header,
        from_email="alice@example.com",
        body="Thanks, let us talk next week.",
        contact_id=alice.contact_id,
    )
    reply_conversation = conversations.associate_inbound_message(
        db, message=reply_message, actor_user_id=owner.id
    )
    db.commit()
    assert reply_conversation is not None
    assert reply_conversation.campaign_recipient_id == alice.id

    unsubscribe_message = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=2,
        message_id="<reply-bob@example.com>",
        in_reply_to=initial_attempts[bob.id].message_id_header,
        from_email="bob@example.com",
        body="Please unsubscribe me from all messages.",
        contact_id=bob.contact_id,
    )
    unsubscribe_conversation = conversations.associate_inbound_message(
        db, message=unsubscribe_message, actor_user_id=owner.id
    )
    db.commit()
    assert unsubscribe_conversation is not None

    for recipient, category in [
        (cara, ReplyClassificationCategory.UNSUBSCRIBE),
        (dan, ReplyClassificationCategory.COMPLAINT),
        (eve, ReplyClassificationCategory.BOUNCE_DELIVERY_FAILURE),
    ]:
        conversation = db.scalar(
            select(Conversation).where(
                Conversation.workspace_id == workspace.id,
                Conversation.campaign_recipient_id == recipient.id,
            )
        )
        assert conversation is not None
        conversations.record_classification(
            db,
            conversation=conversation,
            payload=ReplyClassificationRequest(category=category),
            actor_user_id=owner.id,
            actor_membership_id=None,
        )

    db.expire_all()
    expected_statuses = {
        "alice@example.com": CampaignRecipientStatus.REPLIED,
        "bob@example.com": CampaignRecipientStatus.OPTED_OUT,
        "cara@example.com": CampaignRecipientStatus.OPTED_OUT,
        "dan@example.com": CampaignRecipientStatus.OPTED_OUT,
        "eve@example.com": CampaignRecipientStatus.EXCLUDED,
    }
    for email, expected in expected_statuses.items():
        recipient = db.scalar(
            select(CampaignRecipient)
            .where(CampaignRecipient.normalized_email == email)
            .execution_options(populate_existing=True)
        )
        assert recipient is not None
        assert recipient.status == expected, email
        assert recipient.follow_up_blocked is True
        progression = db.scalar(
            select(CampaignFollowUpProgression)
            .where(CampaignFollowUpProgression.campaign_recipient_id == recipient.id)
            .execution_options(populate_existing=True)
        )
        assert progression is not None
        assert progression.status == FollowUpProgressionStatus.STOPPED
        run = db.scalar(
            select(CampaignFollowUpRun)
            .where(CampaignFollowUpRun.campaign_recipient_id == recipient.id)
            .execution_options(populate_existing=True)
        )
        assert run is not None
        assert run.status == FollowUpRunStatus.CANCELLED
        attempt = db.scalar(
            select(DeliveryAttempt)
            .where(DeliveryAttempt.follow_up_run_id == run.id)
            .execution_options(populate_existing=True)
        )
        assert attempt is not None
        assert attempt.status == DeliveryAttemptStatus.CANCELLED
    for email in ["bob@example.com", "cara@example.com", "dan@example.com"]:
        assert _suppression_count(db, workspace.id, email) == 1
    assert _suppression_count(db, workspace.id, "alice@example.com") == 0

    _make_due(db)
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 5


def test_manual_resolution_to_recipient_with_inbound_blocks_follow_ups(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Resolve", slug="follow-up-resolve"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Resolved follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    assert len(FakeDeliverySMTP.sent_messages()) == 1

    db.expire_all()
    recipient = db.scalar(select(CampaignRecipient))
    assert recipient is not None
    mailbox = _create_mailbox(db, workspace)
    inbound = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=20,
        message_id="<unmatched-resolve@example.com>",
        in_reply_to="<unknown@example.com>",
        from_email="unknown@example.com",
        contact_id=None,
    )
    conversation = conversations.associate_inbound_message(
        db, message=inbound, actor_user_id=owner.id
    )
    db.commit()
    assert conversation is not None
    assert conversation.campaign_recipient_id is None
    assert conversation.needs_review is True

    resolved = conversations.resolve_association(
        db,
        conversation=conversation,
        payload=ConversationAssociationResolveRequest(
            campaign_id=uuid.UUID(campaign_id),
            campaign_recipient_id=recipient.id,
            note="Matched during manual review.",
        ),
        actor_user_id=owner.id,
        actor_membership_id=membership.id,
    )
    assert resolved.campaign_recipient_id == recipient.id

    db.expire_all()
    refreshed = db.get(CampaignRecipient, recipient.id)
    assert refreshed is not None
    assert refreshed.status == CampaignRecipientStatus.REPLIED
    assert refreshed.follow_up_blocked is True
    run = db.scalar(select(CampaignFollowUpRun))
    assert run is not None
    assert run.status == FollowUpRunStatus.CANCELLED
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id == run.id)
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.CANCELLED
    progression = db.scalar(select(CampaignFollowUpProgression))
    assert progression is not None
    assert progression.status == FollowUpProgressionStatus.STOPPED
    assert _suppression_count(db, workspace.id, "person@example.com") == 0

    _make_due(db)
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 1


def test_ambiguous_unmatched_and_cross_recipient_inbound_do_not_stop_wrong_recipient(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Ambiguous", slug="follow-up-ambiguous"
    )
    recipients = [
        {"name": "Alice One", "email": "alice@example.com"},
        {"name": "Bob Two", "email": "bob@example.com"},
    ]
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        recipients=recipients,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Nudge {{recipient_name}}",
                "body_template": "Hello {{recipient_name}}.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    assert len(FakeDeliverySMTP.sent_messages()) == 2

    db.expire_all()
    attempts = list(
        db.scalars(
            select(DeliveryAttempt).where(
                DeliveryAttempt.follow_up_run_id.is_(None)
            )
        ).all()
    )
    assert len(attempts) == 2
    mailbox = _create_mailbox(db, workspace)

    ambiguous_message = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=10,
        message_id="<ambiguous@example.com>",
        references=(
            f"{attempts[0].message_id_header} {attempts[1].message_id_header}"
        ),
        from_email="someone@example.com",
        body="Unsubscribe me maybe?",
        contact_id=None,
    )
    ambiguous = conversations.associate_inbound_message(
        db, message=ambiguous_message, actor_user_id=owner.id
    )
    db.commit()
    assert ambiguous is not None
    assert ambiguous.association_status == ConversationAssociationStatus.AMBIGUOUS
    assert ambiguous.campaign_id is None
    assert ambiguous.campaign_recipient_id is None
    assert ambiguous.needs_review is True

    unmatched_message = _create_inbound(
        db,
        workspace,
        mailbox,
        uid=11,
        message_id="<unmatched@example.com>",
        in_reply_to="<unknown-outbound@example.com>",
        from_email="stranger@example.com",
        body="Unsubscribe",
        contact_id=None,
    )
    unmatched = conversations.associate_inbound_message(
        db, message=unmatched_message, actor_user_id=owner.id
    )
    db.commit()
    assert unmatched is not None
    assert unmatched.campaign_recipient_id is None
    assert unmatched.needs_review is True

    db.expire_all()
    assert (
        db.scalar(
            select(func.count())
            .select_from(CampaignFollowUpRun)
            .where(CampaignFollowUpRun.status == FollowUpRunStatus.SCHEDULED)
        )
        == 2
    )
    for recipient in db.scalars(select(CampaignRecipient)).all():
        assert recipient.follow_up_blocked is False
        assert recipient.status == CampaignRecipientStatus.SENT

    _make_due(db)
    assert email_delivery.process_due_attempts(db) == 2
    sent = FakeDeliverySMTP.sent_messages()
    assert len(sent) == 4
    assert sorted(message["To"] for message in sent) == [
        "alice@example.com",
        "alice@example.com",
        "bob@example.com",
        "bob@example.com",
    ]


def test_pause_preserves_pending_follow_up_and_resume_sends(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Pause", slug="follow-up-pause"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Paused follow-up",
                "body_template": "Body after resume.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    assert (
        client.post(
            _campaign_path(workspace.id, campaign_id, "/execution/pause")
        ).status_code
        == 200
    )
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "active"
    assert progress[0]["runs"][0]["status"] == "scheduled"

    assert (
        client.post(
            _campaign_path(workspace.id, campaign_id, "/execution/resume")
        ).status_code
        == 200
    )
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 2
    assert FakeDeliverySMTP.sent_messages()[1]["Subject"] == "Paused follow-up"


def test_workspace_emergency_stop_blocks_follow_up_without_excluding_recipient(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Stop", slug="follow-up-stop"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Stopped follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    stop = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={"emergency_stop": True},
    )
    assert stop.status_code == 200, stop.text
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 1

    db.expire_all()
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "blocked"
    assert progress[0]["runs"][0]["status"] == "blocked"
    assert progress[0]["runs"][0]["failure_category"] == "emergency_stop"
    recipient = db.scalar(select(CampaignRecipient))
    assert recipient is not None
    assert recipient.status == CampaignRecipientStatus.SENT


def test_cancel_execution_cancels_pending_follow_ups(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Cancel", slug="follow-up-cancel"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Cancelled follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    cancelled = client.post(
        _campaign_path(workspace.id, campaign_id, "/execution/cancel")
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    db.expire_all()
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "cancelled"
    assert progress[0]["runs"][0]["status"] == "cancelled"
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.CANCELLED
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 1


def test_suppression_makes_recipient_ineligible_for_follow_up(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Suppression", slug="follow-up-suppression"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Should not send",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    suppression = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={"email": "person@example.com", "reason": "Requested no contact"},
    )
    assert suppression.status_code == 201, suppression.text
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 1

    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.BLOCKED
    assert attempt.failure_category == DeliveryFailureCategory.SUPPRESSED
    recipient = db.scalar(select(CampaignRecipient))
    assert recipient is not None
    assert recipient.status == CampaignRecipientStatus.EXCLUDED
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "stopped"
    assert progress[0]["runs"][0]["status"] == "skipped"
    assert progress[0]["runs"][0]["failure_category"] == "suppressed"


def test_quiet_hours_defer_follow_up_without_sending(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Quiet", slug="follow-up-quiet"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Quiet hours follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    hour = datetime.now(timezone.utc).hour
    quiet = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={
            "quiet_hours_start": hour,
            "quiet_hours_end": (hour + 1) % 24,
            "quiet_hours_timezone": "UTC",
        },
    )
    assert quiet.status_code == 200, quiet.text
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.RETRY_SCHEDULED
    assert attempt.failure_category == DeliveryFailureCategory.QUIET_HOURS
    assert attempt.next_retry_at is not None
    assert attempt.next_retry_at > datetime.now(timezone.utc)
    run = db.scalar(select(CampaignFollowUpRun))
    assert run is not None
    assert run.status == FollowUpRunStatus.SCHEDULED
    assert run.due_at == attempt.next_retry_at
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "active"

    non_quiet_start = (hour + 1) % 24
    non_quiet_end = (hour + 2) % 24
    cleared = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={
            "quiet_hours_start": non_quiet_start,
            "quiet_hours_end": non_quiet_end,
            "quiet_hours_timezone": "UTC",
        },
    )
    assert cleared.status_code == 200, cleared.text
    _make_due(db)
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 2
    assert FakeDeliverySMTP.sent_messages()[1]["Subject"] == "Quiet hours follow-up"


def test_rate_limit_defers_follow_up_then_sends_after_limit_increase(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Limit", slug="follow-up-limit"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Limited follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    limit = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={"max_per_sender_per_hour": 1, "max_per_campaign_per_hour": 1},
    )
    assert limit.status_code == 200, limit.text

    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    _make_due(db)

    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.RETRY_SCHEDULED
    assert attempt.failure_category == DeliveryFailureCategory.LIMIT_REACHED
    run = db.scalar(select(CampaignFollowUpRun))
    assert run is not None
    assert run.status == FollowUpRunStatus.SCHEDULED

    raised = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={"max_per_sender_per_hour": 100, "max_per_campaign_per_hour": 100},
    )
    assert raised.status_code == 200, raised.text
    _make_due(db)
    assert email_delivery.process_due_attempts(db) == 1
    assert len(FakeDeliverySMTP.sent_messages()) == 2
    assert FakeDeliverySMTP.sent_messages()[1]["Subject"] == "Limited follow-up"


def test_concurrent_follow_up_claims_do_not_duplicate_sends_or_runs(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Concurrency", slug="follow-up-concurrency"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Concurrent follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    assert len(FakeDeliverySMTP.sent_messages()) == 1

    # Replaying scheduling for the already accepted initial attempt must be
    # idempotent and keep exactly one run/attempt per progression step.
    db.expire_all()
    progression = db.scalar(select(CampaignFollowUpProgression))
    assert progression is not None
    initial_attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_(None))
    )
    assert initial_attempt is not None
    for _ in range(2):
        followups.on_initial_attempt_accepted(
            db,
            attempt=initial_attempt,
            accepted_at=datetime.now(timezone.utc),
            actor_user_id=owner.id,
        )
        db.commit()
    assert (
        db.scalar(
            select(func.count())
            .select_from(CampaignFollowUpRun)
            .where(CampaignFollowUpRun.progression_id == progression.id)
        )
        == 1
    )

    _make_due(db)
    follow_up_attempt_id = db.scalar(
        select(DeliveryAttempt.id).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert follow_up_attempt_id is not None
    FakeDeliverySMTP.instances.clear()
    session_a = SessionLocal()
    session_b = SessionLocal()
    try:
        stale = session_b.get(DeliveryAttempt, follow_up_attempt_id)
        assert stale is not None
        assert stale.status == DeliveryAttemptStatus.PENDING
        assert (
            email_delivery._process_attempt(
                session_a, attempt_id=follow_up_attempt_id, actor_user_id=owner.id
            )
            is True
        )
        assert (
            email_delivery._process_attempt(
                session_b, attempt_id=follow_up_attempt_id, actor_user_id=owner.id
            )
            is False
        )
        assert len(FakeDeliverySMTP.sent_messages()) == 1
        session_b.expire_all()
        final = session_b.get(DeliveryAttempt, follow_up_attempt_id)
        assert final is not None
        assert final.status == DeliveryAttemptStatus.ACCEPTED
        runs = list(session_b.scalars(select(CampaignFollowUpRun)).all())
        assert len(runs) == 1
        assert runs[0].status == FollowUpRunStatus.ACCEPTED
        progression = session_b.get(
            CampaignFollowUpProgression, runs[0].progression_id
        )
        assert progression is not None
        assert progression.status == FollowUpProgressionStatus.COMPLETED
    finally:
        session_a.close()
        session_b.close()


def test_uncertain_follow_up_smtp_outcome_is_never_retried(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Uncertain", slug="follow-up-uncertain"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Uncertain follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    FakeDeliverySMTP.instances.clear()
    FakeDeliverySMTP.error = smtplib.SMTPServerDisconnected("dropped")
    assert email_delivery.process_due_attempts(db) == 1
    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    assert attempt is not None
    assert attempt.status == DeliveryAttemptStatus.UNCERTAIN
    assert attempt.failure_category == DeliveryFailureCategory.AMBIGUOUS
    assert attempt.next_retry_at is None
    run = db.scalar(select(CampaignFollowUpRun))
    assert run is not None
    assert run.status == FollowUpRunStatus.UNCERTAIN
    progression = db.scalar(select(CampaignFollowUpProgression))
    assert progression is not None
    assert progression.status == FollowUpProgressionStatus.UNCERTAIN
    assert FakeDeliverySMTP.sent_messages() == []

    FakeDeliverySMTP.error = None
    assert email_delivery.process_due_attempts(db) == 0
    assert FakeDeliverySMTP.sent_messages() == []


def test_stale_follow_up_sending_recovers_as_uncertain(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Recovery", slug="follow-up-recovery"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Recovered follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200

    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    run = db.scalar(select(CampaignFollowUpRun))
    execution = db.scalar(select(CampaignExecution))
    assert attempt is not None and run is not None and execution is not None
    attempt.status = DeliveryAttemptStatus.SENDING
    attempt.started_at = datetime.now(timezone.utc) - timedelta(hours=2)
    run.status = FollowUpRunStatus.SENDING
    db.commit()

    recovered = email_delivery.recover_stale_attempts(
        db, execution=execution, actor_user_id=owner.id
    )
    assert recovered == 1
    db.expire_all()
    attempt = db.get(DeliveryAttempt, attempt.id)
    run = db.get(CampaignFollowUpRun, run.id)
    progression = db.scalar(select(CampaignFollowUpProgression))
    assert attempt is not None and run is not None and progression is not None
    assert attempt.status == DeliveryAttemptStatus.UNCERTAIN
    assert attempt.failure_category == DeliveryFailureCategory.AMBIGUOUS
    assert run.status == FollowUpRunStatus.UNCERTAIN
    assert progression.status == FollowUpProgressionStatus.UNCERTAIN
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    assert email_delivery.process_due_attempts(db) == 0
    assert len(FakeDeliverySMTP.sent_messages()) == 1


def test_stale_follow_up_run_resolves_without_sending_or_excluding_recipient(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, membership, owner = make_workspace(
        name="Follow-up Stale", slug="follow-up-stale"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Stale follow-up",
                "body_template": "Body.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    db.expire_all()
    progression = db.scalar(select(CampaignFollowUpProgression))
    assert progression is not None
    progression.status = FollowUpProgressionStatus.STOPPED
    progression.reason = "Manually stopped progression."
    db.commit()

    email_delivery.process_due_attempts(db)
    assert len(FakeDeliverySMTP.sent_messages()) == 1
    db.expire_all()
    attempt = db.scalar(
        select(DeliveryAttempt).where(DeliveryAttempt.follow_up_run_id.is_not(None))
    )
    run = db.scalar(select(CampaignFollowUpRun))
    assert attempt is not None and run is not None
    assert attempt.status == DeliveryAttemptStatus.CANCELLED
    assert attempt.failure_category is None
    assert run.status == FollowUpRunStatus.SKIPPED
    recipient = db.scalar(select(CampaignRecipient))
    assert recipient is not None
    assert recipient.status == CampaignRecipientStatus.SENT
    progression = db.get(CampaignFollowUpProgression, progression.id)
    assert progression is not None
    assert progression.status == FollowUpProgressionStatus.STOPPED
    assert progression.reason == "Manually stopped progression."


def test_worker_task_processes_due_follow_up_discovered_from_database(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    from app.workers.tasks import email_delivery as email_delivery_tasks

    workspace, membership, owner = make_workspace(
        name="Follow-up Worker", slug="follow-up-worker"
    )
    prepared = _setup_campaign(
        client,
        db,
        workspace,
        membership,
        owner,
        authenticate_as,
        make_user,
        monkeypatch,
        steps=[
            {
                "delay_seconds": 300,
                "subject_template": "Worker follow-up",
                "body_template": "Discovered from DB.",
            }
        ],
    )
    campaign_id = prepared["campaign"]["id"]
    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace.id, campaign_id).status_code == 200
    _make_due(db)

    result = email_delivery_tasks.process_due_attempts.run(limit=20)
    assert result == {"processed": 1}
    messages = FakeDeliverySMTP.sent_messages()
    assert len(messages) == 2
    assert messages[1]["Subject"] == "Worker follow-up"
    progress = _progress(client, workspace.id, campaign_id)
    assert progress[0]["status"] == "completed"


def test_cross_workspace_follow_up_isolation_and_access(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace_a, membership_a, owner_a = make_workspace(
        name="Follow-up A", slug="follow-up-a"
    )
    workspace_b, membership_b, owner_b = make_workspace(
        name="Follow-up B",
        slug="follow-up-b",
        user=make_user(email="owner-b@example.com"),
    )
    steps = [
        {
            "delay_seconds": 300,
            "subject_template": "Nudge {{recipient_name}}",
            "body_template": "Hello {{recipient_name}}.",
        }
    ]
    prepared_a = _setup_campaign(
        client,
        db,
        workspace_a,
        membership_a,
        owner_a,
        authenticate_as,
        make_user,
        monkeypatch,
        recipients=[{"name": "Alice A", "email": "alice-a@example.com"}],
        steps=steps,
        name="Campaign A",
    )
    prepared_b = _setup_campaign(
        client,
        db,
        workspace_b,
        membership_b,
        owner_b,
        authenticate_as,
        make_user,
        monkeypatch,
        recipients=[{"name": "Bob B", "email": "bob-b@example.com"}],
        steps=steps,
        name="Campaign B",
    )
    campaign_a_id = prepared_a["campaign"]["id"]
    campaign_b_id = prepared_b["campaign"]["id"]

    authenticate_as(owner_a)
    cross_read = client.get(
        _campaign_path(
            workspace_a.id, campaign_b_id, "/follow-up-sequence"
        )
    )
    assert cross_read.status_code == 404
    cross_write = _put_sequence(client, workspace_a.id, campaign_b_id, steps=[])
    assert cross_write.status_code == 404
    cross_progress = client.get(
        _campaign_path(workspace_a.id, campaign_b_id, "/follow-up-progress")
    )
    assert cross_progress.status_code == 404

    FakeDeliverySMTP.reset()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    assert _process(client, workspace_a.id, campaign_a_id).status_code == 200
    authenticate_as(owner_b)
    assert _process(client, workspace_b.id, campaign_b_id).status_code == 200
    assert len(FakeDeliverySMTP.sent_messages()) == 2

    # Stop workspace A's recipient directly through conversation evidence.
    db.expire_all()
    recipient_a = db.scalar(
        select(CampaignRecipient).where(
            CampaignRecipient.workspace_id == workspace_a.id
        )
    )
    conversation_a = db.scalar(
        select(Conversation).where(
            Conversation.workspace_id == workspace_a.id,
            Conversation.campaign_recipient_id == recipient_a.id,
        )
    )
    assert recipient_a is not None and conversation_a is not None
    conversations.record_classification(
        db,
        conversation=conversation_a,
        payload=ReplyClassificationRequest(
            category=ReplyClassificationCategory.UNSUBSCRIBE
        ),
        actor_user_id=owner_a.id,
        actor_membership_id=None,
    )

    _make_due(db)
    FakeDeliverySMTP.instances.clear()
    assert email_delivery.process_due_attempts(db) == 1
    messages = FakeDeliverySMTP.sent_messages()
    assert len(messages) == 1
    assert messages[0]["To"] == "bob-b@example.com"
    assert messages[0]["Subject"] == "Nudge Bob B"
    db.expire_all()
    run_a = db.scalar(
        select(CampaignFollowUpRun).where(
            CampaignFollowUpRun.workspace_id == workspace_a.id
        )
    )
    run_b = db.scalar(
        select(CampaignFollowUpRun).where(
            CampaignFollowUpRun.workspace_id == workspace_b.id
        )
    )
    assert run_a is not None and run_b is not None
    assert run_a.status == FollowUpRunStatus.CANCELLED
    assert run_b.status == FollowUpRunStatus.ACCEPTED
