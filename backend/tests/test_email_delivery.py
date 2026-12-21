import smtplib
import socket
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from pydantic import SecretStr
from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.delivery import CampaignExecution, DeliveryAttempt
from app.models.enums import (
    CampaignApprovalStatus,
    CampaignExecutionStatus,
    DeliveryAttemptStatus,
    WorkspaceRole,
)
from app.models.outreach import CampaignApproval, OutreachCampaign
from app.services import email_delivery, sender_accounts
from app.services.workspace import add_membership
from app.workers.tasks import email_delivery as email_delivery_tasks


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
    }
    values.update(overrides)
    return SimpleNamespace(**values)


@pytest.fixture()
def delivery_config(monkeypatch):
    settings = _settings()
    monkeypatch.setattr(sender_accounts, "get_settings", lambda: settings)
    monkeypatch.setattr(email_delivery, "get_settings", lambda: settings)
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


def _campaign_path(workspace_id, campaign_id=None):
    base = f"/api/v1/workspaces/{workspace_id}/campaigns"
    return base if campaign_id is None else f"{base}/{campaign_id}"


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


def _create_campaign(client, workspace_id):
    response = client.post(
        _campaign_path(workspace_id),
        json={"name": "Delivery campaign", "description": "Ready to send"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_contact(client, workspace_id, email="person@example.com"):
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/contacts",
        json={
            "full_name": "Person Example",
            "email": email,
            "email_verification_status": "verified",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _prepare_approved_campaign(
    client,
    db,
    workspace,
    owner,
    authenticate_as,
    make_user,
    monkeypatch,
):
    authenticate_as(owner)
    sender = _create_sender(client, workspace.id)
    sender = _connect_sender(client, workspace.id, sender["id"], monkeypatch)
    campaign = _create_campaign(client, workspace.id)

    assigned = client.put(
        _campaign_path(workspace.id, campaign["id"]) + "/sender-account",
        json={"sender_account_id": sender["id"]},
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["sender_account_id"] == sender["id"]

    contact = _create_contact(client, workspace.id)
    recipient = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/recipients",
        json={"contact_id": contact["id"]},
    )
    assert recipient.status_code == 201, recipient.text
    recipient_id = recipient.json()["id"]

    draft = client.put(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{recipient_id}/message-draft",
        json={
            "subject": "Hello",
            "body": "A short message.",
            "body_format": "plain_text",
            "status": "ready",
        },
    )
    assert draft.status_code == 200, draft.text

    submitted = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
    )
    assert submitted.status_code == 200, submitted.text

    approver = make_user(email=f"approver-{uuid.uuid4().hex}@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=approver,
        role=WorkspaceRole.ADMIN,
    )
    authenticate_as(approver)
    approved = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "Approved after review"},
    )
    assert approved.status_code == 200, approved.text
    authenticated_as = approved.json()
    authenticate_as(owner)
    return {
        "sender": sender,
        "campaign": authenticated_as,
        "contact": contact,
        "recipient_id": recipient_id,
    }


def _activate(client, workspace_id, campaign_id):
    return client.post(_campaign_path(workspace_id, campaign_id) + "/activate")


def _process(client, workspace_id, campaign_id, limit=20):
    return client.post(
        _campaign_path(workspace_id, campaign_id) + "/execution/process",
        json={"limit": limit},
    )


def test_activation_requires_approved_campaign_and_assigned_sender(
    client, db, make_workspace, authenticate_as, delivery_config
):
    workspace, _, owner = make_workspace(name="Delivery Gate", slug="delivery-gate")
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)

    not_approved = _activate(client, workspace.id, campaign["id"])
    assert not_approved.status_code == 409
    assert "approved" in not_approved.json()["error"]["message"].lower()


def test_activation_rejects_unverified_sender_when_override_is_disabled(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Unverified", slug="delivery-unverified"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    delivery_config.email_delivery_allow_unverified_senders = False

    response = _activate(client, workspace.id, prepared["campaign"]["id"])
    assert response.status_code == 422
    assert "eligible" in response.json()["error"]["message"].lower()


def test_activation_is_refused_without_a_sender(
    client, db, make_workspace, authenticate_as, make_user, delivery_config
):
    workspace, _, owner = make_workspace(
        name="Delivery No Sender", slug="delivery-no-sender"
    )
    authenticate_as(owner)
    campaign = _create_campaign(client, workspace.id)
    contact = _create_contact(client, workspace.id)
    recipient = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/recipients",
        json={"contact_id": contact["id"]},
    )
    assert recipient.status_code == 201, recipient.text
    recipient_id = recipient.json()["id"]
    draft = client.put(
        _campaign_path(workspace.id, campaign["id"])
        + f"/recipients/{recipient_id}/message-draft",
        json={
            "subject": "Hello",
            "body": "Body",
            "body_format": "plain_text",
            "status": "ready",
        },
    )
    assert draft.status_code == 200, draft.text
    assert (
        client.post(
            _campaign_path(workspace.id, campaign["id"]) + "/submit-review"
        ).status_code
        == 200
    )

    approver = make_user(email=f"approver-{uuid.uuid4().hex}@example.com")
    add_membership(
        db, workspace=workspace, user=approver, role=WorkspaceRole.ADMIN
    )
    authenticate_as(approver)
    approval = client.post(
        _campaign_path(workspace.id, campaign["id"]) + "/approve",
        json={"comment": "ok"},
    )
    assert approval.status_code == 200, approval.text

    authenticate_as(owner)
    response = _activate(client, workspace.id, campaign["id"])
    assert response.status_code == 422
    assert "sender" in response.json()["error"]["message"].lower()


def test_activation_creates_idempotent_attempts_and_sends_once(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Success", slug="delivery-success"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]

    activated = _activate(client, workspace.id, campaign_id)
    assert activated.status_code == 200, activated.text
    execution = activated.json()
    assert execution["status"] == "active"
    assert execution["recipient_count"] == 1
    assert execution["pending_count"] == 1
    assert execution["sender_account_id"] == prepared["sender"]["id"]

    attempts = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    )
    assert attempts.status_code == 200
    body = attempts.json()
    assert len(body) == 1
    assert body[0]["status"] == "pending"
    assert body[0]["idempotency_key"].startswith(f"campaign:{campaign_id}:")
    first_key = body[0]["idempotency_key"]

    FakeDeliverySMTP.instances.clear()
    FakeDeliverySMTP.error = None
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)

    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    result = processed.json()
    assert result["processed_count"] == 1
    assert result["accepted_count"] == 1
    assert result["status"] == "completed"
    assert len(FakeDeliverySMTP.instances) == 1
    sent = FakeDeliverySMTP.instances[0].messages
    assert len(sent) == 1
    assert sent[0]["To"] == "person@example.com"
    assert sent[0]["Subject"] == "Hello"
    assert sent[0]["X-Clientol-Campaign-ID"] == campaign_id

    again = _process(client, workspace.id, campaign_id)
    assert again.status_code == 200, again.text
    assert again.json()["processed_count"] == 0
    assert again.json()["accepted_count"] == 1
    assert len(FakeDeliverySMTP.instances) == 1
    assert len(FakeDeliverySMTP.instances[0].messages) == 1

    stored = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert stored["status"] == "accepted"
    assert stored["idempotency_key"] == first_key
    assert stored["smtp_message_id"]


def test_emergency_stop_blocks_before_any_smtp_connection(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Stop", slug="delivery-stop"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    stop = client.put(
        f"/api/v1/workspaces/{workspace.id}/delivery-settings",
        json={"emergency_stop": True},
    )
    assert stop.status_code == 200, stop.text
    assert stop.json()["emergency_stop"] is True

    FakeDeliverySMTP.instances.clear()
    FakeDeliverySMTP.error = None
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)

    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    assert processed.json()["blocked_count"] == 1
    assert processed.json()["accepted_count"] == 0
    assert FakeDeliverySMTP.instances == []

    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["status"] == "blocked"
    assert attempt["failure_category"] == "emergency_stop"


def test_global_stop_blocks_before_any_smtp_connection(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Recheck", slug="delivery-recheck"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    delivery_config.email_delivery_global_stop = True
    FakeDeliverySMTP.instances.clear()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    stopped = _process(client, workspace.id, campaign_id)
    assert stopped.status_code == 200, stopped.text
    assert stopped.json()["blocked_count"] == 1
    assert FakeDeliverySMTP.instances == []
    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["failure_category"] == "emergency_stop"


def test_sender_suspension_after_activation_blocks_delivery(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Suspension", slug="delivery-suspension"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    suspended = client.post(
        _sender_path(workspace.id, prepared["sender"]["id"], "/suspend")
    )
    assert suspended.status_code == 200, suspended.text

    FakeDeliverySMTP.instances.clear()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    assert processed.json()["blocked_count"] == 1
    assert FakeDeliverySMTP.instances == []
    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["status"] == "blocked"
    assert attempt["failure_category"] == "sender_invalid"


def test_ambiguous_smtp_outcome_is_uncertain_and_never_retried(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Ambiguous", slug="delivery-ambiguous"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    FakeDeliverySMTP.instances.clear()
    FakeDeliverySMTP.error = smtplib.SMTPServerDisconnected("connection dropped")
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)

    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    assert processed.json()["uncertain_count"] == 1
    assert processed.json()["status"] == "completed"
    assert len(FakeDeliverySMTP.instances) == 1

    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["status"] == "uncertain"
    assert attempt["failure_category"] == "ambiguous"
    assert attempt["next_retry_at"] is None

    FakeDeliverySMTP.error = None
    again = _process(client, workspace.id, campaign_id)
    assert again.status_code == 200
    assert again.json()["processed_count"] == 0
    assert len(FakeDeliverySMTP.instances) == 1


def test_suppression_after_activation_blocks_and_excludes_recipient(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Suppression", slug="delivery-suppression"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    suppression = client.post(
        f"/api/v1/workspaces/{workspace.id}/outreach-suppressions",
        json={"email": "person@example.com", "reason": "Requested no contact"},
    )
    assert suppression.status_code == 201, suppression.text

    FakeDeliverySMTP.instances.clear()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    assert processed.json()["blocked_count"] == 1
    assert FakeDeliverySMTP.instances == []

    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["failure_category"] == "suppressed"
    recipients = client.get(
        _campaign_path(workspace.id, campaign_id) + "/recipients"
    ).json()
    assert recipients[0]["status"] == "excluded"


def test_revision_change_after_activation_blocks_delivery(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Revision", slug="delivery-revision"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    # Defence in depth: even if a campaign revision changes while an execution
    # is active, the pre-send gate must refuse to send the stale revision.
    db.expire_all()
    campaign = db.scalar(
        select(OutreachCampaign).where(OutreachCampaign.id == uuid.UUID(campaign_id))
    )
    assert campaign is not None
    campaign.revision += 1
    approval = db.scalar(
        select(CampaignApproval).where(CampaignApproval.campaign_id == campaign.id)
    )
    if approval is not None:
        approval.status = CampaignApprovalStatus.INVALIDATED
    db.commit()

    FakeDeliverySMTP.instances.clear()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    processed = _process(client, workspace.id, campaign_id)
    assert processed.status_code == 200, processed.text
    assert processed.json()["blocked_count"] == 1
    assert FakeDeliverySMTP.instances == []

    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["failure_category"] == "approval_invalid"


def test_pause_resume_cancel_and_execution_permissions(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Controls", slug="delivery-controls"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    manager = make_user(email=f"manager-{uuid.uuid4().hex}@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=manager,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
    )
    sales = make_user(email=f"sales-{uuid.uuid4().hex}@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
    )

    authenticate_as(manager)
    assert _activate(client, workspace.id, campaign_id).status_code == 200
    paused = client.post(
        _campaign_path(workspace.id, campaign_id) + "/execution/pause"
    )
    assert paused.status_code == 200, paused.text
    assert paused.json()["status"] == "paused"

    FakeDeliverySMTP.instances.clear()
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)
    authenticate_as(owner)
    assert _process(client, workspace.id, campaign_id).json()["processed_count"] == 0
    assert FakeDeliverySMTP.instances == []

    authenticate_as(manager)
    resumed = client.post(
        _campaign_path(workspace.id, campaign_id) + "/execution/resume"
    )
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["status"] == "active"

    cancelled = client.post(
        _campaign_path(workspace.id, campaign_id) + "/execution/cancel"
    )
    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    attempt = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert attempt["status"] == "cancelled"
    authenticate_as(owner)
    assert _process(client, workspace.id, campaign_id).json()["processed_count"] == 0
    assert FakeDeliverySMTP.instances == []

    authenticate_as(sales)
    forbidden = _activate(client, workspace.id, campaign_id)
    assert forbidden.status_code == 403
    assert (
        client.get(f"/api/v1/workspaces/{workspace.id}/delivery-settings").status_code
        == 200
    )


def test_stale_sending_attempts_recover_as_uncertain(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Recovery", slug="delivery-recovery"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    db.expire_all()
    attempt = db.scalar(select(DeliveryAttempt))
    assert attempt is not None
    attempt.status = DeliveryAttemptStatus.SENDING
    attempt.started_at = datetime.now(timezone.utc) - timedelta(hours=2)
    db.commit()

    recovered = client.post(
        _campaign_path(workspace.id, campaign_id) + "/execution/recover"
    )
    assert recovered.status_code == 200, recovered.text
    assert recovered.json()["recovered_count"] == 1

    refreshed = client.get(
        _campaign_path(workspace.id, campaign_id) + "/delivery-attempts"
    ).json()[0]
    assert refreshed["status"] == "uncertain"
    assert refreshed["failure_category"] == "ambiguous"

    execution = db.scalar(select(CampaignExecution))
    assert execution is not None
    assert execution.uncertain_count == 1
    assert execution.status == CampaignExecutionStatus.COMPLETED


def test_stale_worker_cannot_overwrite_an_accepted_attempt(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    delivery_config,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Delivery Claim", slug="delivery-claim"
    )
    prepared = _prepare_approved_campaign(
        client, db, workspace, owner, authenticate_as, make_user, monkeypatch
    )
    campaign_id = prepared["campaign"]["id"]
    assert _activate(client, workspace.id, campaign_id).status_code == 200

    FakeDeliverySMTP.instances.clear()
    FakeDeliverySMTP.error = None
    monkeypatch.setattr(email_delivery.smtplib, "SMTP", FakeDeliverySMTP)

    session_a = SessionLocal()
    session_b = SessionLocal()
    try:
        attempt_id = session_a.scalar(select(DeliveryAttempt.id))
        assert attempt_id is not None
        stale = session_b.get(DeliveryAttempt, attempt_id)
        assert stale is not None
        assert stale.status == DeliveryAttemptStatus.PENDING

        assert (
            email_delivery._process_attempt(
                session_a, attempt_id=attempt_id
            )
            is True
        )
        # Worker B holds a stale copy. Its gate sees the recipient as sent and
        # must not overwrite the accepted attempt from worker A.
        assert (
            email_delivery._process_attempt(
                session_b, attempt_id=attempt_id
            )
            is False
        )
        assert len(FakeDeliverySMTP.instances) == 1
        assert len(FakeDeliverySMTP.instances[0].messages) == 1

        session_b.expire_all()
        final = session_b.get(DeliveryAttempt, attempt_id)
        assert final is not None
        assert final.status == DeliveryAttemptStatus.ACCEPTED
    finally:
        session_a.close()
        session_b.close()


def test_worker_tasks_delegate_with_bounded_limits(monkeypatch):
    calls: list[tuple[str, int | None]] = []

    def fake_process(db, limit=None):
        calls.append(("due", limit))
        return 2

    monkeypatch.setattr(
        email_delivery_tasks.email_delivery,
        "process_due_attempts",
        fake_process,
    )
    assert email_delivery_tasks.process_due_attempts.run(limit=7) == {
        "processed": 2
    }
    assert calls == [("due", 7)]
    assert email_delivery_tasks.recover_stale_attempts.run() == {"recovered": 0}
