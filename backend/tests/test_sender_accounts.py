import base64
import json
import socket
import smtplib
import ssl
from types import SimpleNamespace

import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app.core.credential_encryption import (
    CredentialCipher,
    CredentialEncryptionError,
)
from app.models.audit import AuditEvent
from app.models.enums import AuditEventType, WorkspaceRole
from app.models.sender_account import SenderAccount
from app.services import sender_accounts
from app.services.workspace import add_membership


def _key_b64(raw: bytes = b"k" * 32) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii")


def _settings(**overrides):
    values = {
        "email_credential_encryption_key": SecretStr(_key_b64()),
        "email_credential_key_id": "v1",
        "smtp_connection_timeout_seconds": 2.0,
        "smtp_allow_private_hosts": False,
        "smtp_allow_plaintext": False,
        "app_env": "test",
    }
    values.update(overrides)
    return SimpleNamespace(**values)


@pytest.fixture()
def sender_settings(monkeypatch):
    settings = _settings()
    monkeypatch.setattr(
        sender_accounts,
        "get_settings",
        lambda: settings,
    )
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
    base = f"/api/v1/workspaces/{workspace_id}/sender-accounts"
    if account_id is None:
        return base + suffix
    return f"{base}/{account_id}{suffix}"


def _payload(**overrides):
    payload = {
        "name": "Primary sender",
        "smtp_host": "smtp.example.com",
        "smtp_port": 587,
        "security_mode": "starttls",
        "auth_mode": "password",
        "username": "smtp-user",
        "password": "super-secret-password",
        "from_email": "sales@example.com",
        "from_name": "Sales Team",
        "reply_to_email": "reply@example.com",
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


class FakeSMTP:
    instances: list["FakeSMTP"] = []

    def __init__(self, host, port, timeout=None, context=None):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.context = context
        self.commands: list[str] = []
        self.__class__.instances.append(self)

    def ehlo(self):
        self.commands.append("ehlo")

    def starttls(self, context=None):
        self.commands.append("starttls")

    def login(self, username, password):
        self.commands.append("login")

    def quit(self):
        self.commands.append("quit")

    def close(self):
        self.commands.append("close")

    def sendmail(self, *args, **kwargs):
        raise AssertionError("SMTP test must not send mail")


class FakeSMTPSSL(FakeSMTP):
    pass


def test_credential_cipher_round_trip_and_fresh_nonces():
    cipher = CredentialCipher(key=b"k" * 32, key_id="v1")
    first = cipher.encrypt("secret-password")
    second = cipher.encrypt("secret-password")

    assert first != second
    assert cipher.decrypt(first) == "secret-password"
    assert cipher.decrypt(second) == "secret-password"
    envelope = json.loads(base64.urlsafe_b64decode(first))
    assert envelope["v"] == 1
    assert envelope["kid"] == "v1"
    assert envelope["n"]
    assert envelope["c"]


def test_credential_cipher_fails_closed_without_valid_key():
    with pytest.raises(CredentialEncryptionError):
        CredentialCipher.from_settings(
            SimpleNamespace(
                email_credential_encryption_key=None,
                email_credential_key_id="v1",
            )
        )
    with pytest.raises(CredentialEncryptionError):
        CredentialCipher.from_settings(
            SimpleNamespace(
                email_credential_encryption_key=SecretStr(
                    base64.urlsafe_b64encode(b"short").decode("ascii")
                ),
                email_credential_key_id="v1",
            )
        )


def test_credential_cipher_detects_tampering():
    cipher = CredentialCipher(key=b"k" * 32, key_id="v1")
    payload = cipher.encrypt("secret-password")
    tampered = payload[:-4] + ("AAAA" if not payload.endswith("AAAA") else "BBBB")
    with pytest.raises(CredentialEncryptionError):
        cipher.decrypt(tampered)


def test_create_account_encrypts_secret_and_never_returns_it(
    client, db, make_workspace, authenticate_as, sender_settings
):
    workspace, _, owner = make_workspace(
        name="Sender Create", slug="sender-create"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)

    assert "password" not in body
    assert "encrypted_credentials" not in body
    assert body["has_credentials"] is True
    assert body["credential_key_id"] == "v1"
    assert body["identity_status"] == "not_verified"
    assert body["connection_status"] == "untested"
    assert body["account_status"] == "active"

    account = db.scalar(select(SenderAccount))
    assert account is not None
    assert account.encrypted_credentials
    assert "super-secret-password" not in account.encrypted_credentials
    cipher = CredentialCipher.from_settings(sender_settings)
    assert cipher.decrypt(account.encrypted_credentials) == "super-secret-password"

    listed = client.get(_path(workspace.id))
    assert listed.status_code == 200
    assert "super-secret-password" not in listed.text
    assert "encrypted_credentials" not in listed.text
    detail = client.get(_path(workspace.id, body["id"]))
    assert detail.status_code == 200
    assert "super-secret-password" not in detail.text


def test_account_without_password_starts_pending_and_credentials_unlock_it(
    client, db, make_workspace, authenticate_as, sender_settings
):
    workspace, _, owner = make_workspace(
        name="Sender Pending", slug="sender-pending"
    )
    authenticate_as(owner)
    created = _create_account(
        client,
        workspace.id,
        password=None,
    )
    assert created["connection_status"] == "pending_configuration"
    assert created["has_credentials"] is False

    replaced = client.put(
        _path(workspace.id, created["id"], "/credentials"),
        json={"password": "later-secret"},
    )
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["connection_status"] == "untested"
    assert replaced.json()["has_credentials"] is True


def test_missing_encryption_key_fails_closed(
    client, db, make_workspace, authenticate_as, sender_settings
):
    workspace, _, owner = make_workspace(
        name="Sender No Key", slug="sender-no-key"
    )
    authenticate_as(owner)
    sender_settings.email_credential_encryption_key = None
    response = client.post(
        _path(workspace.id),
        json=_payload(),
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "credential_encryption_unavailable"
    assert "super-secret-password" not in response.text


def test_smtp_configuration_validation_and_ssrf_protections(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender Validation", slug="sender-validation"
    )
    authenticate_as(owner)

    bad_host = client.post(
        _path(workspace.id),
        json=_payload(smtp_host="https://smtp.example.com"),
    )
    assert bad_host.status_code == 422

    private = client.post(
        _path(workspace.id),
        json=_payload(smtp_host="127.0.0.1"),
    )
    assert private.status_code == 422
    assert "private" in private.json()["error"]["message"].lower()

    plaintext = client.post(
        _path(workspace.id),
        json=_payload(security_mode="plaintext"),
    )
    assert plaintext.status_code == 422
    assert "plaintext" in plaintext.json()["error"]["message"].lower()

    sender_settings.smtp_allow_private_hosts = True
    sender_settings.smtp_allow_plaintext = True
    local = client.post(
        _path(workspace.id),
        json=_payload(
            smtp_host="127.0.0.1",
            smtp_port=1025,
            security_mode="plaintext",
        ),
    )
    assert local.status_code == 201, local.text

    sender_settings.smtp_allow_plaintext = True
    public_plaintext = client.post(
        _path(workspace.id),
        json=_payload(security_mode="plaintext"),
    )
    assert public_plaintext.status_code == 422
    assert "local or private" in public_plaintext.json()["error"]["message"].lower()

    bad_auth = client.post(
        _path(workspace.id),
        json=_payload(username=None),
    )
    assert bad_auth.status_code == 422

    bad_email = client.post(
        _path(workspace.id),
        json=_payload(from_email="not-an-email"),
    )
    assert bad_email.status_code == 422


def test_successful_connection_test_does_not_send_mail(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender Success", slug="sender-success"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeSMTP.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FakeSMTP)

    result = client.post(_path(workspace.id, body["id"], "/test"))
    assert result.status_code == 200, result.text
    payload = result.json()
    assert payload["success"] is True
    assert payload["category"] is None
    assert payload["account"]["connection_status"] == "connected"
    assert payload["account"]["last_success_at"]
    assert payload["account"]["identity_status"] == "not_verified"
    assert "super-secret-password" not in result.text
    assert FakeSMTP.instances
    assert "login" in FakeSMTP.instances[0].commands
    assert "quit" in FakeSMTP.instances[0].commands


def test_implicit_tls_uses_smtp_ssl(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender Implicit", slug="sender-implicit"
    )
    authenticate_as(owner)
    body = _create_account(
        client,
        workspace.id,
        security_mode="implicit_tls",
        smtp_port=465,
    )
    FakeSMTPSSL.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP_SSL", FakeSMTPSSL)

    result = client.post(_path(workspace.id, body["id"], "/test"))
    assert result.status_code == 200, result.text
    assert result.json()["success"] is True
    assert FakeSMTPSSL.instances


@pytest.mark.parametrize(
    ("error", "expected_category"),
    [
        (smtplib.SMTPAuthenticationError(535, b"bad auth"), "authentication_failure"),
        (TimeoutError("timeout"), "connection_timeout"),
        (ssl.SSLError("bad tls"), "tls_failure"),
        (ConnectionRefusedError("refused"), "connection_refused"),
        (smtplib.SMTPException("server rejected"), "server_rejection"),
    ],
)
def test_connection_failure_categories(
    client,
    db,
    make_workspace,
    authenticate_as,
    sender_settings,
    monkeypatch,
    error,
    expected_category,
):
    workspace, _, owner = make_workspace(
        name=f"Sender Failure {expected_category}",
        slug=f"sender-failure-{expected_category}".replace("_", "-"),
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)

    class FailingSMTP:
        def __init__(self, *args, **kwargs):
            raise error

    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FailingSMTP)
    result = client.post(_path(workspace.id, body["id"], "/test"))
    assert result.status_code == 200, result.text
    payload = result.json()
    assert payload["success"] is False
    assert payload["category"] == expected_category
    assert payload["account"]["connection_status"] == "failed"
    assert payload["account"]["last_failure_category"] == expected_category


def test_dns_failure_is_distinguished(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender DNS", slug="sender-dns"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    monkeypatch.setattr(
        sender_accounts.socket,
        "getaddrinfo",
        lambda *args, **kwargs: (_ for _ in ()).throw(
            socket.gaierror("dns failure")
        ),
    )
    result = client.post(_path(workspace.id, body["id"], "/test"))
    assert result.status_code == 200
    assert result.json()["category"] == "dns_resolution"


def test_configuration_and_credential_changes_invalidate_connection(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender Invalidate", slug="sender-invalidate"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeSMTP.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FakeSMTP)
    tested = client.post(_path(workspace.id, body["id"], "/test"))
    assert tested.json()["account"]["connection_status"] == "connected"

    updated = client.patch(
        _path(workspace.id, body["id"]),
        json={"from_name": "Updated Sender"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["connection_status"] == "untested"
    assert updated.json()["last_success_at"] is None

    tested_again = client.post(_path(workspace.id, body["id"], "/test"))
    assert tested_again.json()["account"]["connection_status"] == "connected"

    replaced = client.put(
        _path(workspace.id, body["id"], "/credentials"),
        json={"password": "new-secret-password"},
    )
    assert replaced.status_code == 200, replaced.text
    assert replaced.json()["connection_status"] == "untested"
    assert "new-secret-password" not in replaced.text


def test_suspend_reactivate_and_workspace_permissions(
    client,
    db,
    make_workspace,
    authenticate_as,
    make_user,
    sender_settings,
    monkeypatch,
):
    workspace, _, owner = make_workspace(
        name="Sender Permissions", slug="sender-permissions"
    )
    other_workspace, _, other_owner = make_workspace(
        name="Sender Other",
        slug="sender-other",
        user=make_user(email="sender-other@example.com"),
    )
    manager = make_user(email="sender-manager@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=manager,
        role=WorkspaceRole.CAMPAIGN_MANAGER,
    )
    sales = make_user(email="sender-sales@example.com")
    add_membership(
        db,
        workspace=workspace,
        user=sales,
        role=WorkspaceRole.SALES_REPRESENTATIVE,
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeSMTP.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FakeSMTP)

    authenticate_as(manager)
    assert client.get(_path(workspace.id)).status_code == 200
    assert (
        client.patch(
            _path(workspace.id, body["id"]),
            json={"from_name": "Manager edit"},
        ).status_code
        == 403
    )
    assert client.post(_path(workspace.id, body["id"], "/test")).status_code == 200

    authenticate_as(sales)
    assert client.get(_path(workspace.id)).status_code == 403

    authenticate_as(other_owner)
    assert client.get(_path(other_workspace.id)).json() == []
    assert client.get(_path(other_workspace.id, body["id"])).status_code == 404

    authenticate_as(owner)
    suspended = client.post(_path(workspace.id, body["id"], "/suspend"))
    assert suspended.status_code == 200
    assert suspended.json()["account_status"] == "suspended"
    reactivated = client.post(_path(workspace.id, body["id"], "/reactivate"))
    assert reactivated.status_code == 200
    assert reactivated.json()["account_status"] == "active"


def test_audit_events_never_contain_secrets(
    client, db, make_workspace, authenticate_as, sender_settings, monkeypatch
):
    workspace, _, owner = make_workspace(
        name="Sender Audit", slug="sender-audit"
    )
    authenticate_as(owner)
    body = _create_account(client, workspace.id)
    FakeSMTP.instances.clear()
    monkeypatch.setattr(sender_accounts.smtplib, "SMTP", FakeSMTP)
    assert client.post(_path(workspace.id, body["id"], "/test")).status_code == 200
    assert client.put(
        _path(workspace.id, body["id"], "/credentials"),
        json={"password": "another-secret"},
    ).status_code == 200

    events = list(
        db.scalars(
            select(AuditEvent).where(AuditEvent.workspace_id == workspace.id)
        ).all()
    )
    event_types = {event.event_type for event in events}
    assert AuditEventType.SENDER_ACCOUNT_CREATED.value in event_types
    assert AuditEventType.SENDER_ACCOUNT_TEST_STARTED.value in event_types
    assert AuditEventType.SENDER_ACCOUNT_TEST_SUCCEEDED.value in event_types
    assert AuditEventType.SENDER_ACCOUNT_CREDENTIALS_REPLACED.value in event_types
    serialized = json.dumps([event.event_data for event in events])
    assert "super-secret-password" not in serialized
    assert "another-secret" not in serialized
    assert "encrypted_credentials" not in serialized
