import base64
import json
import socket
from types import SimpleNamespace

import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app.core.credential_encryption import CredentialCipher
from app.models.audit import AuditEvent
from app.models.enums import AuditEventType, InboundMessageStatus, WorkspaceRole
from app.models.mailbox import InboundMessage, MailboxAccount
from app.services import mailbox_accounts, sender_accounts
from app.services.workspace import add_membership


def _key_b64() -> str:
    return base64.urlsafe_b64encode(b"k" * 32).decode("ascii")


def _settings(**overrides):
    values = {
        "email_credential_encryption_key": SecretStr(_key_b64()),
        "email_credential_key_id": "v1",
        "imap_connection_timeout_seconds": 2.0,
        "imap_allow_plaintext": False,
        "imap_max_messages_per_retrieval": 20,
        "imap_max_message_size_bytes": 1_000_000,
        "imap_max_text_chars": 50_000,
        "smtp_allow_private_hosts": False,
        "smtp_allow_plaintext": False,
        "app_env": "test",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


@pytest.fixture()
def mailbox_settings(monkeypatch):
    settings = _settings()
    monkeypatch.setattr(mailbox_accounts, "get_settings", lambda: settings)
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


def _path(workspace_id, account_id=None, suffix=""):
    base = f"/api/v1/workspaces/{workspace_id}/mailbox-accounts"
    if account_id is None:
        return base + suffix
    return f"{base}/{account_id}{suffix}"


def _payload(**overrides):
    payload = {
        "name": "Inbound sales",
        "imap_host": "imap.example.com",
        "imap_port": 993,
        "security_mode": "implicit_tls",
        "auth_mode": "password",
        "username": "imap-user",
        "password": "super-secret-password",
        "mailbox": "INBOX",
    }
    payload.update(overrides)
    return payload


def _create_account(client, workspace_id, **overrides):
    response = client.post(
        _path(workspace_id),
        json=_payload(**overrides),
    )
    assert response.status_code == 201, response.text
    return response.json()


class FakeIMAP:
    instances: list["FakeIMAP"] = []
    messages: dict[int, bytes] = {}
    sizes: dict[int, int] = {}
    uidvalidity = 100
    uidnext = 10
    select_error = None
    login_error = None
    search_override = None

    def __init__(self, host, port, timeout=None, ssl_context=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.ssl_context = ssl_context
        self.commands: list[tuple] = []
        self.__class__.instances.append(self)

    def starttls(self, ssl_context=None):
        self.commands.append(("starttls", ssl_context))

    def login(self, username, password):
        self.commands.append(("login", username))
        if self.login_error is not None:
            raise self.login_error

    def select(self, mailbox, readonly=False):
        self.commands.append(("select", mailbox, readonly))
        if self.select_error is not None:
            raise self.select_error
        return "OK", [b"1"]

    def response(self, name):
        if name == "UIDVALIDITY":
            return "UIDVALIDITY", [str(self.uidvalidity).encode()]
        if name == "UIDNEXT":
            return "UIDNEXT", [str(self.uidnext).encode()]
        return name, [None]

    def uid(self, command, *args):
        self.commands.append(("uid", command, *args))
        if command == "search":
            return "OK", [
                self.search_override
                if self.search_override is not None
                else b"1 2"
            ]
        if command == "fetch":
            uid = int(args[0])
            section = args[1]
            if section == "(RFC822.SIZE)":
                return "OK", [
                    (f"({uid} (RFC822.SIZE {self.sizes.get(uid, 100)}))".encode(), None)
                ]
            raw = self.messages.get(uid, b"")
            return "OK", [
                (
                    f"({uid} ({section} {{ {len(raw)} }}".encode(),
                    raw,
                )
            ]
        return "OK", [b""]

    def logout(self):
        self.commands.append(("logout",))

    def shutdown(self):
        self.commands.append(("shutdown",))


class FakeIMAPSSL(FakeIMAP):
    pass


def _message_bytes(
    *,
    message_id="<message-1@example.com>",
    sender="Alice <alice@example.com>",
    recipient="sales@example.com",
    subject="Hello",
    body="Plain text body",
):
    return (
        f"Message-ID: {message_id}\r\n"
        f"From: {sender}\r\n"
        f"To: {recipient}\r\n"
        f"Subject: {subject}\r\n"
        "Date: Tue, 01 Dec 2026 10:00:00 +0000\r\n"
        "Content-Type: text/plain; charset=utf-8\r\n"
        "\r\n"
        f"{body}\r\n"
    ).encode("utf-8")


def test_create_mailbox_encrypts_and_never_returns_secret(
    client, db, make_workspace, authenticate_as, mailbox_settings
):
    workspace, _, owner = make_workspace(
        name="Mailbox Create", slug="mailbox-create"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    assert "password" not in body
    assert "encrypted_credentials" not in body
    assert body["has_credentials"] is True
    assert body["connection_status"] == "untested"
    account = db.scalar(select(MailboxAccount))
    assert account is not None
    assert "super-secret-password" not in account.encrypted_credentials
    assert (
        CredentialCipher.from_settings(mailbox_settings).decrypt(
            account.encrypted_credentials
        )
        == "super-secret-password"
    )
    assert "super-secret-password" not in client.get(_path(workspace.id)).text


def test_missing_key_and_configuration_validation(
    client, db, make_workspace, authenticate_as, mailbox_settings
):
    workspace, _, owner = make_workspace(
        name="Mailbox Validation", slug="mailbox-validation"
    )
    authenticate_as(owner)
    mailbox_settings.email_credential_encryption_key = None
    missing_key = client.post(_path(workspace.id), json=_payload())
    assert missing_key.status_code == 503
    assert missing_key.json()["error"]["code"] == "credential_encryption_unavailable"

    mailbox_settings.email_credential_encryption_key = SecretStr(_key_b64())
    private = client.post(
        _path(workspace.id),
        json=_payload(imap_host="127.0.0.1"),
    )
    assert private.status_code == 422

    plaintext = client.post(
        _path(workspace.id),
        json=_payload(security_mode="plaintext"),
    )
    assert plaintext.status_code == 422

    missing_user = client.post(
        _path(workspace.id),
        json=_payload(username=None),
    )
    assert missing_user.status_code == 422

    empty_mailbox = client.post(
        _path(workspace.id),
        json=_payload(mailbox=""),
    )
    assert empty_mailbox.status_code == 422


def test_plaintext_private_local_mode_is_explicit(
    client, db, make_workspace, authenticate_as, mailbox_settings
):
    workspace, _, owner = make_workspace(
        name="Mailbox Local", slug="mailbox-local"
    )
    authenticate_as(owner)
    mailbox_settings.smtp_allow_private_hosts = True
    mailbox_settings.imap_allow_plaintext = True
    local = client.post(
        _path(workspace.id),
        json=_payload(
            imap_host="127.0.0.1",
            imap_port=1143,
            security_mode="plaintext",
        ),
    )
    assert local.status_code == 201, local.text


def test_connection_test_selects_mailbox_read_only_without_sending(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox Test", slug="mailbox-test"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeIMAPSSL.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)
    result = client.post(_path(workspace.id, body["id"], "/test"))
    assert result.status_code == 200, result.text
    payload = result.json()
    assert payload["success"] is True
    assert payload["account"]["connection_status"] == "connected"
    assert payload["account"]["last_success_at"]
    assert FakeIMAPSSL.instances
    commands = FakeIMAPSSL.instances[0].commands
    assert ("login", "imap-user") in commands
    assert ("select", "INBOX", True) in commands
    assert ("logout",) in commands
    assert not any(command[0] == "store" for command in commands)


def test_implicit_tls_and_starttls_paths(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox TLS", slug="mailbox-tls"
    )
    authenticate_as(owner)
    implicit = _create_account(client, workspace.id)
    FakeIMAPSSL.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)
    tested = client.post(_path(workspace.id, implicit["id"], "/test"))
    assert tested.status_code == 200
    assert FakeIMAPSSL.instances

    starttls_account = _create_account(
        client,
        workspace.id,
        name="StartTLS account",
        imap_host="imap2.example.com",
        security_mode="starttls",
        imap_port=143,
    )
    FakeIMAP.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4", FakeIMAP)
    tested_starttls = client.post(
        _path(workspace.id, starttls_account["id"], "/test")
    )
    assert tested_starttls.status_code == 200
    assert any(
        command[0] == "starttls" for command in FakeIMAP.instances[0].commands
    )


def test_retrieval_is_bounded_read_only_and_idempotent(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox Retrieve", slug="mailbox-retrieve"
    )
    authenticate_as(owner)
    contact = client.post(
        f"/api/v1/workspaces/{workspace.id}/contacts",
        json={"full_name": "Alice", "email": "alice@example.com"},
    )
    assert contact.status_code == 201
    body = _create_account(client, workspace.id)
    FakeIMAP.messages = {
        1: _message_bytes(message_id="<one@example.com>"),
        2: _message_bytes(
            message_id="<two@example.com>",
            sender="Bob <bob@example.com>",
            subject="Second",
        ),
    }
    FakeIMAP.sizes = {1: 200, 2: 200}
    FakeIMAP.uidvalidity = 100
    FakeIMAP.uidnext = 3
    FakeIMAP.search_override = b"1 2"
    FakeIMAPSSL.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)

    first = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 1},
    )
    assert first.status_code == 200, first.text
    payload = first.json()
    assert payload["stored_count"] == 1
    assert payload["requested_limit"] == 1
    assert payload["uidvalidity"] == 100
    assert payload["messages"][0]["from_email"] == "alice@example.com"
    assert payload["messages"][0]["contact_id"] == contact.json()["id"]
    assert "Plain text body" in payload["messages"][0]["body_text"]
    commands = FakeIMAPSSL.instances[0].commands
    assert ("select", "INBOX", True) in commands
    assert any("BODY.PEEK[HEADER]" in str(command) for command in commands)
    assert not any(command[0] == "store" for command in commands)

    second = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20, "after_uid": 1, "uidvalidity": 100},
    )
    assert second.status_code == 200, second.text
    assert second.json()["stored_count"] == 1
    assert second.json()["skipped_count"] == 1
    listed = client.get(
        f"/api/v1/workspaces/{workspace.id}/inbound-messages?limit=20"
    )
    assert listed.status_code == 200
    assert listed.headers["X-Total-Count"] == "2"
    assert len(listed.json()) == 2

    duplicate = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20, "uidvalidity": 100},
    )
    assert duplicate.status_code == 200
    assert duplicate.json()["stored_count"] == 0
    assert duplicate.json()["skipped_count"] >= 1


def test_malformed_and_oversized_messages_are_isolated(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox Malformed", slug="mailbox-malformed"
    )
    authenticate_as(owner)
    mailbox_settings.imap_max_message_size_bytes = 1000
    body = _create_account(client, workspace.id)
    FakeIMAP.messages = {
        1: _message_bytes(message_id="<one@example.com>"),
        2: _message_bytes(message_id="<two@example.com>"),
    }
    FakeIMAP.sizes = {1: 200, 2: 5000}
    FakeIMAP.uidvalidity = 101
    FakeIMAP.uidnext = 3
    FakeIMAP.search_override = b"1 2"
    FakeIMAPSSL.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)

    result = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20},
    )
    assert result.status_code == 200, result.text
    payload = result.json()
    assert payload["failed_count"] == 1
    assert payload["stored_count"] == 2
    statuses = [message["processing_status"] for message in payload["messages"]]
    assert statuses == ["parsed", "failed"]
    assert payload["messages"][1]["parse_error_category"] == "oversized_message"


def test_uidvalidity_change_does_not_reuse_old_identity(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox UID", slug="mailbox-uid"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeIMAP.messages = {1: _message_bytes(message_id="<one@example.com>")}
    FakeIMAP.sizes = {1: 200}
    FakeIMAP.uidvalidity = 100
    FakeIMAP.uidnext = 2
    FakeIMAP.search_override = b"1"
    FakeIMAPSSL.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)
    first = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20},
    )
    assert first.json()["stored_count"] == 1

    FakeIMAP.uidvalidity = 101
    second = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20, "uidvalidity": 100, "after_uid": 1},
    )
    assert second.status_code == 200
    assert second.json()["uidvalidity"] == 101
    assert second.json()["stored_count"] == 1
    count = db.scalar(
        select(func.count()).select_from(InboundMessage)
    )
    assert count == 2


def test_mailbox_permissions_workspace_isolation_and_inbound_read(
    client, db, make_workspace, authenticate_as, make_user, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox Permissions", slug="mailbox-permissions"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Mailbox Other",
        slug="mailbox-other",
        user=make_user(email="mailbox-other@example.com"),
    )
    manager = make_user(email="mailbox-manager@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=manager,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
    )
    sales = make_user(email="mailbox-sales@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeIMAP.instances.clear()
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)

    authenticate_as(manager)
    assert client.get(_path(workspace.id)).status_code == 200
    assert client.post(_path(workspace.id, body["id"], "/test")).status_code == 200
    assert (
        client.patch(
            _path(workspace.id, body["id"]),
            json={"name": "Manager edit"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            _path(workspace.id, body["id"], "/retrieve"),
            json={},
        ).status_code
        == 403
    )

    authenticate_as(sales)
    assert client.get(_path(workspace.id)).status_code == 403
    assert (
        client.get(
            f"/api/v1/workspaces/{workspace.id}/inbound-messages"
        ).status_code
        == 200
    )

    authenticate_as(other_owner)
    assert client.get(_path(other_workspace.id)).json() == []
    assert client.get(_path(other_workspace.id, body["id"])).status_code == 404


def test_audit_events_and_safe_responses(
    client, db, make_workspace, authenticate_as, mailbox_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Mailbox Audit", slug="mailbox-audit"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeIMAPSSL.instances.clear()
    FakeIMAP.messages = {1: _message_bytes(message_id="<audit@example.com>")}
    FakeIMAP.sizes = {1: 200}
    FakeIMAP.uidvalidity = 100
    FakeIMAP.uidnext = 2
    FakeIMAP.search_override = b"1"
    monkeypatch.setattr(mailbox_accounts.imaplib, "IMAP4_SSL", FakeIMAPSSL)
    assert client.post(_path(workspace.id, body["id"], "/test")).status_code == 200
    retrieved = client.post(
        _path(workspace.id, body["id"], "/retrieve"),
        json={"limit": 20},
    )
    assert retrieved.status_code == 200, retrieved.text
    assert client.post(
        _path(workspace.id, body["id"], "/suspend")
    ).status_code == 200
    assert client.post(
        _path(workspace.id, body["id"], "/reactivate")
    ).status_code == 200

    events = list(
        db.scalars(
            select(AuditEvent).where(AuditEvent.workspace_id == workspace.id)
        ).all()
    )
    event_types = {event.event_type for event in events}
    assert AuditEventType.MAILBOX_ACCOUNT_CREATED.value in event_types
    assert AuditEventType.MAILBOX_ACCOUNT_TEST_STARTED.value in event_types
    assert AuditEventType.MAILBOX_ACCOUNT_TEST_SUCCEEDED.value in event_types
    assert AuditEventType.MAILBOX_ACCOUNT_SUSPENDED.value in event_types
    assert AuditEventType.MAILBOX_ACCOUNT_REACTIVATED.value in event_types
    assert AuditEventType.INBOUND_RETRIEVAL_STARTED.value in event_types
    assert AuditEventType.INBOUND_RETRIEVAL_COMPLETED.value in event_types
    serialized = json.dumps([event.event_data for event in events])
    assert "super-secret-password" not in serialized
    assert "encrypted_credentials" not in serialized
    assert "Plain text body" not in serialized
