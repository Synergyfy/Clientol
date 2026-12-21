import ipaddress
import re
import smtplib
import socket
import ssl
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.credential_encryption import (
    CredentialCipher,
    CredentialEncryptionError,
)
from app.models.enums import (
    AuditEventType,
    SenderAccountStatus,
    SenderConnectionStatus,
    SenderIdentityStatus,
    SmtpAuthMode,
    SmtpFailureCategory,
    SmtpSecurityMode,
)
from app.models.sender_account import SenderAccount
from app.schemas.sender_accounts import (
    SenderAccountCreate,
    SenderAccountResponse,
    SenderAccountTestResponse,
    SenderAccountUpdate,
)
from app.services.audit import record_audit_event
from app.services.errors import (
    SenderAccountEncryptionError,
    SenderAccountStateError,
    SenderAccountValidationError,
)
from app.services.identity import normalize_email

_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
_BLOCKED_SUFFIXES = (
    ".local",
    ".localhost",
    ".internal",
    ".lan",
    ".home",
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _email(value: str | None, *, field: str) -> str:
    if not value:
        raise SenderAccountValidationError(f"{field} is required.")
    cleaned = value.strip()
    try:
        normalize_email(cleaned)
    except ValueError as exc:
        raise SenderAccountValidationError(
            f"{field} must be a valid email address."
        ) from exc
    return cleaned


def _validate_host_syntax(host: str | None) -> None:
    if not host:
        raise SenderAccountValidationError("SMTP hostname is required.")
    cleaned = host.strip()
    if not cleaned:
        raise SenderAccountValidationError("SMTP hostname is required.")
    if any(char in cleaned for char in ("/", "\\", "@", "?", "#")):
        raise SenderAccountValidationError("SMTP hostname is invalid.")
    if "://" in cleaned:
        raise SenderAccountValidationError("SMTP hostname must not include a URL scheme.")
    if cleaned.startswith("[") and cleaned.endswith("]"):
        cleaned = cleaned[1:-1]
    try:
        ipaddress.ip_address(cleaned)
        return
    except ValueError:
        pass
    lowered = cleaned.rstrip(".").lower()
    if not lowered or len(lowered) > 253:
        raise SenderAccountValidationError("SMTP hostname is invalid.")
    if lowered == "localhost":
        return
    if any(lowered.endswith(suffix) for suffix in _BLOCKED_SUFFIXES):
        raise SenderAccountValidationError(
            "SMTP hostname is a local or internal name."
        )
    labels = lowered.split(".")
    if len(labels) < 2 or any(not _LABEL_RE.fullmatch(label) for label in labels):
        raise SenderAccountValidationError("SMTP hostname is invalid.")


def _is_private_ip(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    return any(
        (
            ip.is_private,
            ip.is_loopback,
            ip.is_link_local,
            ip.is_reserved,
            ip.is_multicast,
            ip.is_unspecified,
            getattr(ip, "is_site_local", False),
        )
    )


def _allow_private_hosts(settings) -> bool:
    return bool(
        getattr(settings, "smtp_allow_private_hosts", False)
        and getattr(settings, "app_env", "production") in {"development", "test"}
    )


def _resolve_host(host: str, port: int, settings) -> tuple[str, ...]:
    cleaned = host.strip()
    if cleaned.startswith("[") and cleaned.endswith("]"):
        cleaned = cleaned[1:-1]
    try:
        address = ipaddress.ip_address(cleaned)
    except ValueError:
        address = None
    if address is not None:
        addresses = (str(address),)
    else:
        try:
            infos = socket.getaddrinfo(
                cleaned,
                port,
                type=socket.SOCK_STREAM,
            )
        except socket.gaierror as exc:
            raise SenderAccountValidationError(
                "SMTP hostname could not be resolved.",
                category=SmtpFailureCategory.DNS_RESOLUTION,
            ) from exc
        addresses = tuple(
            sorted(
                {
                    info[4][0]
                    for info in infos
                    if isinstance(info[4], tuple) and info[4]
                }
            )
        )
        if not addresses:
            raise SenderAccountValidationError(
                "SMTP hostname could not be resolved.",
                category=SmtpFailureCategory.DNS_RESOLUTION,
            )
    private_allowed = _allow_private_hosts(settings)
    for value in addresses:
        if _is_private_ip(value) and not private_allowed:
            raise SenderAccountValidationError(
                "SMTP hostname resolves to a private, loopback or reserved "
                "address. This is blocked unless explicitly enabled for local "
                "development or testing.",
                category=SmtpFailureCategory.INVALID_CONFIGURATION,
            )
    return addresses


def validate_network_destination(
    host: str | None,
    port: int,
    settings,
    *,
    resolve: bool = True,
) -> tuple[str, ...]:
    """Reuse the SMTP host/IP policy for other approved mail protocols."""

    _validate_host_syntax(host)
    if port < 1 or port > 65535:
        raise SenderAccountValidationError("Mail server port must be between 1 and 65535.")
    if not resolve:
        return ()
    return _resolve_host(host, port, settings)


def validate_smtp_configuration(
    *,
    smtp_host: str | None,
    smtp_port: int | None,
    security_mode: SmtpSecurityMode | None,
    auth_mode: SmtpAuthMode | None,
    username: str | None,
    has_credentials: bool,
    from_email: str | None,
    reply_to_email: str | None,
    settings,
    resolve: bool = True,
    require_credentials: bool = False,
) -> None:
    _validate_host_syntax(smtp_host)
    if smtp_port is None or smtp_port < 1 or smtp_port > 65535:
        raise SenderAccountValidationError("SMTP port must be between 1 and 65535.")
    if security_mode is None:
        raise SenderAccountValidationError("SMTP security mode is required.")
    if auth_mode is None:
        raise SenderAccountValidationError("SMTP authentication mode is required.")
    _email(from_email, field="From email")
    if reply_to_email:
        _email(reply_to_email, field="Reply-to email")
    if auth_mode == SmtpAuthMode.NONE:
        if username or has_credentials:
            raise SenderAccountValidationError(
                "Username and credentials must not be supplied when SMTP "
                "authentication is disabled."
            )
    else:
        if not username:
            raise SenderAccountValidationError(
                "SMTP username is required when password authentication is enabled."
            )
        if require_credentials and not has_credentials:
            raise SenderAccountValidationError(
                "SMTP credentials are required for this operation.",
                category=SmtpFailureCategory.INVALID_CONFIGURATION,
            )
    if security_mode == SmtpSecurityMode.PLAINTEXT:
        if not bool(getattr(settings, "smtp_allow_plaintext", False)):
            raise SenderAccountValidationError(
                "Plaintext SMTP is disabled. Use STARTTLS or implicit TLS."
            )
        if getattr(settings, "app_env", "production") not in {"development", "test"}:
            raise SenderAccountValidationError(
                "Plaintext SMTP is only permitted in local development or testing."
            )
        addresses = _resolve_host(smtp_host, smtp_port, settings) if resolve else ()
        if resolve and not addresses:
            raise SenderAccountValidationError("SMTP hostname could not be resolved.")
        if resolve and not all(_is_private_ip(address) for address in addresses):
            raise SenderAccountValidationError(
                "Plaintext SMTP is only permitted for local or private hosts."
            )
        return
    if resolve:
        _resolve_host(smtp_host, smtp_port, settings)


def _cipher(settings) -> CredentialCipher:
    try:
        return CredentialCipher.from_settings(settings)
    except CredentialEncryptionError as exc:
        raise SenderAccountEncryptionError(str(exc)) from exc


def _invalidate_connection(account: SenderAccount) -> None:
    account.connection_status = (
        SenderConnectionStatus.PENDING_CONFIGURATION
        if account.auth_mode == SmtpAuthMode.PASSWORD
        and not account.encrypted_credentials
        else SenderConnectionStatus.UNTESTED
    )
    account.last_tested_at = None
    account.last_success_at = None
    account.last_failure_category = None
    account.last_failure_message = None


def get_sender_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    account_id: uuid.UUID,
) -> SenderAccount | None:
    return db.scalar(
        select(SenderAccount).where(
            SenderAccount.id == account_id,
            SenderAccount.workspace_id == workspace_id,
        )
    )


def list_sender_accounts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    limit: int = 50,
    offset: int = 0,
) -> list[SenderAccount]:
    return list(
        db.scalars(
            select(SenderAccount)
            .where(SenderAccount.workspace_id == workspace_id)
            .order_by(SenderAccount.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_sender_accounts(db: Session, *, workspace_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(SenderAccount)
            .where(SenderAccount.workspace_id == workspace_id)
        )
        or 0
    )


def sender_account_response(account: SenderAccount) -> SenderAccountResponse:
    response = SenderAccountResponse.model_validate(account)
    return response.model_copy(
        update={"has_credentials": bool(account.encrypted_credentials)}
    )


def create_sender_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: SenderAccountCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> SenderAccount:
    settings = get_settings()
    password = (
        payload.password.get_secret_value() if payload.password is not None else None
    )
    validate_smtp_configuration(
        smtp_host=payload.smtp_host,
        smtp_port=payload.smtp_port,
        security_mode=payload.security_mode,
        auth_mode=payload.auth_mode,
        username=payload.username,
        has_credentials=bool(password),
        from_email=payload.from_email,
        reply_to_email=payload.reply_to_email,
        settings=settings,
    )
    encrypted = None
    key_id = None
    if password:
        cipher = _cipher(settings)
        encrypted = cipher.encrypt(password)
        key_id = cipher.key_id
    connection_status = (
        SenderConnectionStatus.PENDING_CONFIGURATION
        if payload.auth_mode == SmtpAuthMode.PASSWORD and not encrypted
        else SenderConnectionStatus.UNTESTED
    )
    account = SenderAccount(
        workspace_id=workspace_id,
        name=payload.name,
        smtp_host=payload.smtp_host.strip().lower(),
        smtp_port=payload.smtp_port,
        security_mode=payload.security_mode,
        auth_mode=payload.auth_mode,
        username=payload.username,
        encrypted_credentials=encrypted,
        credential_key_id=key_id,
        from_email=payload.from_email.strip(),
        from_name=payload.from_name,
        reply_to_email=payload.reply_to_email,
        connection_status=connection_status,
        account_status=SenderAccountStatus.ACTIVE,
        identity_status=SenderIdentityStatus.NOT_VERIFIED,
        created_by_membership_id=actor_membership_id,
        updated_by_membership_id=actor_membership_id,
    )
    db.add(account)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.SENDER_ACCOUNT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
            event_data={
                "name": account.name,
                "security_mode": account.security_mode.value,
                "auth_mode": account.auth_mode.value,
                "connection_status": account.connection_status.value,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


def update_sender_account(
    db: Session,
    *,
    account: SenderAccount,
    payload: SenderAccountUpdate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> SenderAccount:
    settings = get_settings()
    values = payload.model_dump(exclude_unset=True)
    merged = {
        "name": values.get("name", account.name),
        "smtp_host": values.get("smtp_host", account.smtp_host),
        "smtp_port": values.get("smtp_port", account.smtp_port),
        "security_mode": values.get("security_mode", account.security_mode),
        "auth_mode": values.get("auth_mode", account.auth_mode),
        "username": values.get("username", account.username),
        "from_email": values.get("from_email", account.from_email),
        "from_name": values.get("from_name", account.from_name),
        "reply_to_email": values.get("reply_to_email", account.reply_to_email),
    }
    if not merged["name"]:
        raise SenderAccountValidationError("Sender account name is required.")
    if merged["auth_mode"] == SmtpAuthMode.NONE:
        merged["username"] = None
        account.encrypted_credentials = None
        account.credential_key_id = None
    validate_smtp_configuration(
        smtp_host=merged["smtp_host"],
        smtp_port=merged["smtp_port"],
        security_mode=merged["security_mode"],
        auth_mode=merged["auth_mode"],
        username=merged["username"],
        has_credentials=bool(account.encrypted_credentials),
        from_email=merged["from_email"],
        reply_to_email=merged["reply_to_email"],
        settings=settings,
    )
    for key, value in merged.items():
        setattr(account, key, value.strip() if isinstance(value, str) else value)
    account.smtp_host = account.smtp_host.lower()
    account.updated_by_membership_id = actor_membership_id
    _invalidate_connection(account)
    try:
        record_audit_event(
            db,
            AuditEventType.SENDER_ACCOUNT_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
            event_data={
                "fields": sorted(values.keys()),
                "connection_status": account.connection_status.value,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


def replace_credentials(
    db: Session,
    *,
    account: SenderAccount,
    password: str,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> SenderAccount:
    if account.auth_mode != SmtpAuthMode.PASSWORD:
        raise SenderAccountStateError(
            "Credentials can only be replaced for password-authenticated accounts."
        )
    settings = get_settings()
    cipher = _cipher(settings)
    account.encrypted_credentials = cipher.encrypt(password)
    account.credential_key_id = cipher.key_id
    account.updated_by_membership_id = actor_membership_id
    _invalidate_connection(account)
    try:
        record_audit_event(
            db,
            AuditEventType.SENDER_ACCOUNT_CREDENTIALS_REPLACED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
            event_data={"connection_status": account.connection_status.value},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


@dataclass(frozen=True)
class SmtpTestOutcome:
    success: bool
    category: SmtpFailureCategory | None
    message: str


def _failure_message(category: SmtpFailureCategory) -> str:
    return {
        SmtpFailureCategory.DNS_RESOLUTION: (
            "The SMTP hostname could not be resolved."
        ),
        SmtpFailureCategory.CONNECTION_REFUSED: (
            "The SMTP server refused the connection."
        ),
        SmtpFailureCategory.CONNECTION_TIMEOUT: (
            "The SMTP connection timed out."
        ),
        SmtpFailureCategory.TLS_FAILURE: (
            "TLS negotiation or certificate validation failed."
        ),
        SmtpFailureCategory.AUTHENTICATION_FAILURE: (
            "The SMTP server rejected authentication."
        ),
        SmtpFailureCategory.SERVER_REJECTION: (
            "The SMTP server rejected the connection or command."
        ),
        SmtpFailureCategory.INVALID_CONFIGURATION: (
            "The sender configuration is invalid or incomplete."
        ),
        SmtpFailureCategory.ENCRYPTION_CONFIGURATION: (
            "Credential encryption is not configured correctly."
        ),
        SmtpFailureCategory.CONNECTION_ERROR: (
            "The SMTP connection could not be established."
        ),
        SmtpFailureCategory.UNKNOWN: (
            "The SMTP connection test failed for an unknown reason."
        ),
    }[category]


def _perform_smtp_test(
    *,
    host: str,
    port: int,
    security_mode: SmtpSecurityMode,
    auth_mode: SmtpAuthMode,
    username: str | None,
    password: str | None,
    timeout: float,
) -> SmtpTestOutcome:
    server = None
    outcome: SmtpTestOutcome | None = None
    context = ssl.create_default_context()
    try:
        if security_mode == SmtpSecurityMode.IMPLICIT_TLS:
            server = smtplib.SMTP_SSL(
                host,
                port,
                timeout=timeout,
                context=context,
            )
            server.ehlo()
        else:
            server = smtplib.SMTP(host, port, timeout=timeout)
            server.ehlo()
            if security_mode == SmtpSecurityMode.STARTTLS:
                server.starttls(context=context)
                server.ehlo()
        if auth_mode == SmtpAuthMode.PASSWORD:
            if not username or not password:
                raise SenderAccountValidationError(
                    "SMTP authentication credentials are incomplete."
                )
            server.login(username, password)
        outcome = SmtpTestOutcome(
            success=True,
            category=None,
            message="SMTP connection and authentication succeeded.",
        )
    except smtplib.SMTPAuthenticationError:
        category = SmtpFailureCategory.AUTHENTICATION_FAILURE
    except ssl.SSLError:
        category = SmtpFailureCategory.TLS_FAILURE
    except ssl.CertificateError:
        category = SmtpFailureCategory.TLS_FAILURE
    except socket.gaierror:
        category = SmtpFailureCategory.DNS_RESOLUTION
    except ConnectionRefusedError:
        category = SmtpFailureCategory.CONNECTION_REFUSED
    except (socket.timeout, TimeoutError):
        category = SmtpFailureCategory.CONNECTION_TIMEOUT
    except smtplib.SMTPRecipientsRefused:
        category = SmtpFailureCategory.SERVER_REJECTION
    except smtplib.SMTPSenderRefused:
        category = SmtpFailureCategory.SERVER_REJECTION
    except smtplib.SMTPDataError:
        category = SmtpFailureCategory.SERVER_REJECTION
    except smtplib.SMTPServerDisconnected:
        category = SmtpFailureCategory.CONNECTION_ERROR
    except smtplib.SMTPException:
        category = SmtpFailureCategory.SERVER_REJECTION
    except SenderAccountValidationError:
        category = SmtpFailureCategory.INVALID_CONFIGURATION
    except OSError:
        category = SmtpFailureCategory.CONNECTION_ERROR
    except Exception:
        category = SmtpFailureCategory.UNKNOWN
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                try:
                    server.close()
                except Exception:
                    pass
    if outcome is not None:
        return outcome
    return SmtpTestOutcome(
        success=False,
        category=category,
        message=_failure_message(category),
    )


def test_sender_account(
    db: Session,
    *,
    account: SenderAccount,
    actor_user_id: uuid.UUID | None,
) -> SenderAccountTestResponse:
    settings = get_settings()
    now = _now()
    record_audit_event(
        db,
        AuditEventType.SENDER_ACCOUNT_TEST_STARTED,
        actor_user_id=actor_user_id,
        workspace_id=account.workspace_id,
        target_type="sender_account",
        target_id=str(account.id),
        event_data={"security_mode": account.security_mode.value},
    )
    db.commit()

    password: str | None = None
    try:
        validate_smtp_configuration(
            smtp_host=account.smtp_host,
            smtp_port=account.smtp_port,
            security_mode=account.security_mode,
            auth_mode=account.auth_mode,
            username=account.username,
            has_credentials=bool(account.encrypted_credentials),
            from_email=account.from_email,
            reply_to_email=account.reply_to_email,
            settings=settings,
            require_credentials=account.auth_mode == SmtpAuthMode.PASSWORD,
        )
        if account.auth_mode == SmtpAuthMode.PASSWORD:
            if not account.encrypted_credentials:
                raise SenderAccountValidationError(
                    "SMTP credentials are not configured.",
                    category=SmtpFailureCategory.INVALID_CONFIGURATION,
                )
            password = _cipher(settings).decrypt(account.encrypted_credentials)
        outcome = _perform_smtp_test(
            host=account.smtp_host,
            port=account.smtp_port,
            security_mode=account.security_mode,
            auth_mode=account.auth_mode,
            username=account.username,
            password=password,
            timeout=float(getattr(settings, "smtp_connection_timeout_seconds", 10.0)),
        )
    except SenderAccountEncryptionError:
        outcome = SmtpTestOutcome(
            success=False,
            category=SmtpFailureCategory.ENCRYPTION_CONFIGURATION,
            message=_failure_message(
                SmtpFailureCategory.ENCRYPTION_CONFIGURATION
            ),
        )
    except CredentialEncryptionError:
        outcome = SmtpTestOutcome(
            success=False,
            category=SmtpFailureCategory.ENCRYPTION_CONFIGURATION,
            message=_failure_message(
                SmtpFailureCategory.ENCRYPTION_CONFIGURATION
            ),
        )
    except SenderAccountValidationError as exc:
        category = exc.category or SmtpFailureCategory.INVALID_CONFIGURATION
        outcome = SmtpTestOutcome(
            success=False,
            category=category,
            message=_failure_message(category),
        )
    except Exception:
        outcome = SmtpTestOutcome(
            success=False,
            category=SmtpFailureCategory.UNKNOWN,
            message=_failure_message(SmtpFailureCategory.UNKNOWN),
        )

    account.last_tested_at = now
    if outcome.success:
        account.connection_status = SenderConnectionStatus.CONNECTED
        account.last_success_at = now
        account.last_failure_category = None
        account.last_failure_message = None
    else:
        account.connection_status = SenderConnectionStatus.FAILED
        account.last_failure_category = outcome.category
        account.last_failure_message = outcome.message
    try:
        record_audit_event(
            db,
            (
                AuditEventType.SENDER_ACCOUNT_TEST_SUCCEEDED
                if outcome.success
                else AuditEventType.SENDER_ACCOUNT_TEST_FAILED
            ),
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
            event_data={
                "success": outcome.success,
                "failure_category": (
                    outcome.category.value if outcome.category else None
                ),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return SenderAccountTestResponse(
        success=outcome.success,
        category=outcome.category,
        message=outcome.message,
        tested_at=now,
        account=sender_account_response(account),
    )


def suspend_sender_account(
    db: Session,
    *,
    account: SenderAccount,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> SenderAccount:
    if account.account_status == SenderAccountStatus.SUSPENDED:
        raise SenderAccountStateError("This sender account is already suspended.")
    account.account_status = SenderAccountStatus.SUSPENDED
    account.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.SENDER_ACCOUNT_SUSPENDED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


def reactivate_sender_account(
    db: Session,
    *,
    account: SenderAccount,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> SenderAccount:
    if account.account_status != SenderAccountStatus.SUSPENDED:
        raise SenderAccountStateError("This sender account is not suspended.")
    settings = get_settings()
    validate_smtp_configuration(
        smtp_host=account.smtp_host,
        smtp_port=account.smtp_port,
        security_mode=account.security_mode,
        auth_mode=account.auth_mode,
        username=account.username,
        has_credentials=bool(account.encrypted_credentials),
        from_email=account.from_email,
        reply_to_email=account.reply_to_email,
        settings=settings,
        require_credentials=account.auth_mode == SmtpAuthMode.PASSWORD,
    )
    if account.auth_mode == SmtpAuthMode.PASSWORD and account.encrypted_credentials:
        try:
            _cipher(settings).decrypt(account.encrypted_credentials)
        except CredentialEncryptionError as exc:
            raise SenderAccountEncryptionError(
                "The stored credential cannot be decrypted with the configured "
                "encryption key."
            ) from exc
    account.account_status = SenderAccountStatus.ACTIVE
    account.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.SENDER_ACCOUNT_REACTIVATED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="sender_account",
            target_id=str(account.id),
            event_data={"connection_status": account.connection_status.value},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account
