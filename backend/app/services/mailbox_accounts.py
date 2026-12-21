import email
import imaplib
import re
import socket
import ssl
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from email.header import decode_header, make_header
from email.parser import BytesHeaderParser
from email.utils import getaddresses, parsedate_to_datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.credential_encryption import (
    CredentialCipher,
    CredentialEncryptionError,
)
from app.models.enums import (
    AuditEventType,
    ImapAuthMode,
    ImapFailureCategory,
    ImapSecurityMode,
    InboundMessageStatus,
    MailboxAccountStatus,
    MailboxConnectionStatus,
)
from app.models.intelligence import Contact
from app.models.mailbox import InboundMessage, MailboxAccount
from app.models.sender_account import SenderAccount
from app.schemas.mailbox_accounts import (
    InboundMessageResponse,
    InboundRetrievalRequest,
    InboundRetrievalResponse,
    MailboxAccountCreate,
    MailboxAccountResponse,
    MailboxAccountTestResponse,
    MailboxAccountUpdate,
)
from app.services import conversations
from app.services.audit import record_audit_event
from app.services.errors import (
    InboundRetrievalError,
    MailboxAccountEncryptionError,
    MailboxAccountStateError,
    MailboxAccountValidationError,
    SenderAccountValidationError,
)
from app.services.identity import normalize_email
from app.services.sender_accounts import (
    validate_network_destination,
)

_EDITABLE = {
    MailboxAccountStatus.ACTIVE,
    MailboxAccountStatus.SUSPENDED,
}
_SIZE_RE = re.compile(rb"RFC822\.SIZE\s+(\d+)", re.IGNORECASE)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _cipher(settings) -> CredentialCipher:
    try:
        return CredentialCipher.from_settings(settings)
    except CredentialEncryptionError as exc:
        raise MailboxAccountEncryptionError(str(exc)) from exc


def _invalidate_connection(account: MailboxAccount) -> None:
    account.connection_status = (
        MailboxConnectionStatus.PENDING_CONFIGURATION
        if account.auth_mode == ImapAuthMode.PASSWORD
        and not account.encrypted_credentials
        else MailboxConnectionStatus.UNTESTED
    )
    account.last_tested_at = None
    account.last_success_at = None
    account.last_failure_category = None
    account.last_failure_message = None


def get_mailbox_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    account_id: uuid.UUID,
) -> MailboxAccount | None:
    return db.scalar(
        select(MailboxAccount).where(
            MailboxAccount.id == account_id,
            MailboxAccount.workspace_id == workspace_id,
        )
    )


def list_mailbox_accounts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    limit: int = 50,
    offset: int = 0,
) -> list[MailboxAccount]:
    return list(
        db.scalars(
            select(MailboxAccount)
            .where(MailboxAccount.workspace_id == workspace_id)
            .order_by(MailboxAccount.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_mailbox_accounts(db: Session, *, workspace_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(MailboxAccount)
            .where(MailboxAccount.workspace_id == workspace_id)
        )
        or 0
    )


def mailbox_account_response(account: MailboxAccount) -> MailboxAccountResponse:
    response = MailboxAccountResponse.model_validate(account)
    return response.model_copy(
        update={"has_credentials": bool(account.encrypted_credentials)}
    )


def _validate_sender_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    sender_account_id: uuid.UUID | None,
) -> None:
    if sender_account_id is None:
        return
    sender = db.get(SenderAccount, sender_account_id)
    if sender is None or sender.workspace_id != workspace_id:
        raise MailboxAccountValidationError(
            "Sender account not found in this workspace."
        )


def validate_imap_configuration(
    *,
    imap_host: str | None,
    imap_port: int | None,
    security_mode: ImapSecurityMode | None,
    auth_mode: ImapAuthMode | None,
    username: str | None,
    has_credentials: bool,
    mailbox: str | None,
    settings,
    resolve: bool = True,
    require_credentials: bool = False,
) -> None:
    if not mailbox or not mailbox.strip():
        raise MailboxAccountValidationError("Mailbox folder is required.")
    if not imap_host:
        raise MailboxAccountValidationError("IMAP hostname is required.")
    if imap_port is None or imap_port < 1 or imap_port > 65535:
        raise MailboxAccountValidationError(
            "IMAP port must be between 1 and 65535."
        )
    if security_mode is None:
        raise MailboxAccountValidationError("IMAP security mode is required.")
    if auth_mode is None:
        raise MailboxAccountValidationError(
            "IMAP authentication mode is required."
        )
    if auth_mode == ImapAuthMode.NONE:
        if username or has_credentials:
            raise MailboxAccountValidationError(
                "Username and credentials must not be supplied when IMAP "
                "authentication is disabled."
            )
    else:
        if not username:
            raise MailboxAccountValidationError(
                "IMAP username is required when password authentication is enabled."
            )
        if require_credentials and not has_credentials:
            raise MailboxAccountValidationError(
                "IMAP credentials are required for this operation.",
                category=ImapFailureCategory.INVALID_CONFIGURATION,
            )
    addresses = ()
    try:
        addresses = validate_network_destination(
            imap_host,
            imap_port,
            settings,
            resolve=resolve,
        )
    except SenderAccountValidationError as exc:
        category = ImapFailureCategory.INVALID_CONFIGURATION
        if exc.category is not None and exc.category.value == "dns_resolution":
            category = ImapFailureCategory.DNS_RESOLUTION
        raise MailboxAccountValidationError(
            str(exc),
            category=category,
        ) from exc
    if security_mode == ImapSecurityMode.PLAINTEXT:
        if not bool(getattr(settings, "imap_allow_plaintext", False)):
            raise MailboxAccountValidationError(
                "Plaintext IMAP is disabled. Use implicit TLS or STARTTLS."
            )
        if getattr(settings, "app_env", "production") not in {"development", "test"}:
            raise MailboxAccountValidationError(
                "Plaintext IMAP is only permitted in local development or testing."
            )
        if resolve and not addresses:
            raise MailboxAccountValidationError("IMAP hostname could not be resolved.")
        if resolve and not all(
            _is_private_address(address) for address in addresses
        ):
            raise MailboxAccountValidationError(
                "Plaintext IMAP is only permitted for local or private hosts."
            )


def _is_private_address(value: str) -> bool:
    import ipaddress

    ip = ipaddress.ip_address(value)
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


def create_mailbox_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: MailboxAccountCreate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> MailboxAccount:
    settings = get_settings()
    _validate_sender_account(
        db,
        workspace_id=workspace_id,
        sender_account_id=payload.sender_account_id,
    )
    password = (
        payload.password.get_secret_value() if payload.password is not None else None
    )
    validate_imap_configuration(
        imap_host=payload.imap_host,
        imap_port=payload.imap_port,
        security_mode=payload.security_mode,
        auth_mode=payload.auth_mode,
        username=payload.username,
        has_credentials=bool(password),
        mailbox=payload.mailbox,
        settings=settings,
    )
    encrypted = None
    key_id = None
    if password:
        cipher = _cipher(settings)
        encrypted = cipher.encrypt(password)
        key_id = cipher.key_id
    account = MailboxAccount(
        workspace_id=workspace_id,
        sender_account_id=payload.sender_account_id,
        name=payload.name,
        imap_host=payload.imap_host.strip().lower(),
        imap_port=payload.imap_port,
        security_mode=payload.security_mode,
        auth_mode=payload.auth_mode,
        username=payload.username,
        encrypted_credentials=encrypted,
        credential_key_id=key_id,
        mailbox=payload.mailbox.strip(),
        connection_status=(
            MailboxConnectionStatus.PENDING_CONFIGURATION
            if payload.auth_mode == ImapAuthMode.PASSWORD and not encrypted
            else MailboxConnectionStatus.UNTESTED
        ),
        account_status=MailboxAccountStatus.ACTIVE,
        created_by_membership_id=actor_membership_id,
        updated_by_membership_id=actor_membership_id,
    )
    db.add(account)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.MAILBOX_ACCOUNT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
            event_data={
                "name": account.name,
                "security_mode": account.security_mode.value,
                "auth_mode": account.auth_mode.value,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


def update_mailbox_account(
    db: Session,
    *,
    account: MailboxAccount,
    payload: MailboxAccountUpdate,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> MailboxAccount:
    settings = get_settings()
    values = payload.model_dump(exclude_unset=True)
    if "sender_account_id" in values:
        _validate_sender_account(
            db,
            workspace_id=account.workspace_id,
            sender_account_id=values["sender_account_id"],
        )
    merged = {
        "name": values.get("name", account.name),
        "sender_account_id": values.get(
            "sender_account_id", account.sender_account_id
        ),
        "imap_host": values.get("imap_host", account.imap_host),
        "imap_port": values.get("imap_port", account.imap_port),
        "security_mode": values.get("security_mode", account.security_mode),
        "auth_mode": values.get("auth_mode", account.auth_mode),
        "username": values.get("username", account.username),
        "mailbox": values.get("mailbox", account.mailbox),
    }
    if not merged["name"]:
        raise MailboxAccountValidationError("Mailbox account name is required.")
    if merged["auth_mode"] == ImapAuthMode.NONE:
        merged["username"] = None
        account.encrypted_credentials = None
        account.credential_key_id = None
    validate_imap_configuration(
        imap_host=merged["imap_host"],
        imap_port=merged["imap_port"],
        security_mode=merged["security_mode"],
        auth_mode=merged["auth_mode"],
        username=merged["username"],
        has_credentials=bool(account.encrypted_credentials),
        mailbox=merged["mailbox"],
        settings=settings,
    )
    for key, value in merged.items():
        setattr(account, key, value.strip() if isinstance(value, str) else value)
    account.imap_host = account.imap_host.lower()
    account.updated_by_membership_id = actor_membership_id
    _invalidate_connection(account)
    try:
        record_audit_event(
            db,
            AuditEventType.MAILBOX_ACCOUNT_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
            event_data={"fields": sorted(values.keys())},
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
    account: MailboxAccount,
    password: str,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> MailboxAccount:
    if account.auth_mode != ImapAuthMode.PASSWORD:
        raise MailboxAccountStateError(
            "Credentials can only be replaced for password-authenticated mailboxes."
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
            AuditEventType.MAILBOX_ACCOUNT_CREDENTIALS_REPLACED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


class _ImapFailure(Exception):
    def __init__(self, category: ImapFailureCategory) -> None:
        super().__init__(category.value)
        self.category = category


def _failure_message(category: ImapFailureCategory) -> str:
    return {
        ImapFailureCategory.DNS_RESOLUTION: "The IMAP hostname could not be resolved.",
        ImapFailureCategory.CONNECTION_REFUSED: "The IMAP server refused the connection.",
        ImapFailureCategory.CONNECTION_TIMEOUT: "The IMAP connection timed out.",
        ImapFailureCategory.TLS_FAILURE: "TLS negotiation or certificate validation failed.",
        ImapFailureCategory.AUTHENTICATION_FAILURE: "The IMAP server rejected authentication.",
        ImapFailureCategory.MAILBOX_UNAVAILABLE: "The configured mailbox is not accessible.",
        ImapFailureCategory.INVALID_CONFIGURATION: "The mailbox configuration is invalid or incomplete.",
        ImapFailureCategory.ENCRYPTION_CONFIGURATION: "Credential encryption is not configured correctly.",
        ImapFailureCategory.CONNECTION_ERROR: "The IMAP connection could not be established.",
        ImapFailureCategory.PARSE_ERROR: "A retrieved message could not be parsed safely.",
        ImapFailureCategory.UNKNOWN: "The IMAP operation failed for an unknown reason.",
    }[category]


def _connect(
    *,
    host: str,
    port: int,
    security_mode: ImapSecurityMode,
    timeout: float,
) -> imaplib.IMAP4:
    context = ssl.create_default_context()
    try:
        if security_mode == ImapSecurityMode.IMPLICIT_TLS:
            return imaplib.IMAP4_SSL(
                host,
                port,
                ssl_context=context,
                timeout=timeout,
            )
        connection = imaplib.IMAP4(host, port, timeout=timeout)
        if security_mode == ImapSecurityMode.STARTTLS:
            connection.starttls(ssl_context=context)
        return connection
    except socket.gaierror as exc:
        raise _ImapFailure(ImapFailureCategory.DNS_RESOLUTION) from exc
    except ConnectionRefusedError as exc:
        raise _ImapFailure(ImapFailureCategory.CONNECTION_REFUSED) from exc
    except (socket.timeout, TimeoutError) as exc:
        raise _ImapFailure(ImapFailureCategory.CONNECTION_TIMEOUT) from exc
    except (ssl.SSLError, ssl.CertificateError) as exc:
        raise _ImapFailure(ImapFailureCategory.TLS_FAILURE) from exc
    except imaplib.IMAP4.error as exc:
        raise _ImapFailure(ImapFailureCategory.CONNECTION_ERROR) from exc
    except OSError as exc:
        raise _ImapFailure(ImapFailureCategory.CONNECTION_ERROR) from exc


def _close(connection: imaplib.IMAP4 | None) -> None:
    if connection is None:
        return
    try:
        connection.logout()
    except Exception:
        try:
            connection.shutdown()
        except Exception:
            pass


def _open_session(
    *,
    account: MailboxAccount,
    password: str | None,
    settings,
    require_mailbox: bool,
) -> imaplib.IMAP4:
    try:
        connection = _connect(
            host=account.imap_host,
            port=account.imap_port,
            security_mode=account.security_mode,
            timeout=float(getattr(settings, "imap_connection_timeout_seconds", 10.0)),
        )
    except _ImapFailure:
        raise
    try:
        if account.auth_mode == ImapAuthMode.PASSWORD:
            if not account.username or not password:
                raise _ImapFailure(ImapFailureCategory.INVALID_CONFIGURATION)
            try:
                connection.login(account.username, password)
            except imaplib.IMAP4.error as exc:
                raise _ImapFailure(
                    ImapFailureCategory.AUTHENTICATION_FAILURE
                ) from exc
        if require_mailbox:
            try:
                status, _ = connection.select(account.mailbox, readonly=True)
            except imaplib.IMAP4.error as exc:
                raise _ImapFailure(
                    ImapFailureCategory.MAILBOX_UNAVAILABLE
                ) from exc
            if status != "OK":
                raise _ImapFailure(ImapFailureCategory.MAILBOX_UNAVAILABLE)
        return connection
    except Exception:
        _close(connection)
        raise


def test_mailbox_account(
    db: Session,
    *,
    account: MailboxAccount,
    actor_user_id: uuid.UUID | None,
) -> MailboxAccountTestResponse:
    settings = get_settings()
    now = _now()
    record_audit_event(
        db,
        AuditEventType.MAILBOX_ACCOUNT_TEST_STARTED,
        actor_user_id=actor_user_id,
        workspace_id=account.workspace_id,
        target_type="mailbox_account",
        target_id=str(account.id),
        event_data={"security_mode": account.security_mode.value},
    )
    db.commit()

    connection = None
    category: ImapFailureCategory | None = None
    try:
        validate_imap_configuration(
            imap_host=account.imap_host,
            imap_port=account.imap_port,
            security_mode=account.security_mode,
            auth_mode=account.auth_mode,
            username=account.username,
            has_credentials=bool(account.encrypted_credentials),
            mailbox=account.mailbox,
            settings=settings,
            require_credentials=account.auth_mode == ImapAuthMode.PASSWORD,
        )
        password = None
        if account.auth_mode == ImapAuthMode.PASSWORD:
            password = _cipher(settings).decrypt(account.encrypted_credentials or "")
        connection = _open_session(
            account=account,
            password=password,
            settings=settings,
            require_mailbox=True,
        )
    except MailboxAccountEncryptionError:
        category = ImapFailureCategory.ENCRYPTION_CONFIGURATION
    except CredentialEncryptionError:
        category = ImapFailureCategory.ENCRYPTION_CONFIGURATION
    except MailboxAccountValidationError as exc:
        category = exc.category or ImapFailureCategory.INVALID_CONFIGURATION
    except _ImapFailure as exc:
        category = exc.category
    except Exception:
        category = ImapFailureCategory.UNKNOWN
    finally:
        _close(connection)

    success = category is None
    account.last_tested_at = now
    if success:
        account.connection_status = MailboxConnectionStatus.CONNECTED
        account.last_success_at = now
        account.last_failure_category = None
        account.last_failure_message = None
    else:
        account.connection_status = MailboxConnectionStatus.FAILED
        account.last_failure_category = category
        account.last_failure_message = _failure_message(category)
    try:
        record_audit_event(
            db,
            (
                AuditEventType.MAILBOX_ACCOUNT_TEST_SUCCEEDED
                if success
                else AuditEventType.MAILBOX_ACCOUNT_TEST_FAILED
            ),
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
            event_data={
                "success": success,
                "failure_category": category.value if category else None,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return MailboxAccountTestResponse(
        success=success,
        category=category,
        message=(
            "IMAP connection, authentication and read-only mailbox selection succeeded."
            if success
            else _failure_message(category)
        ),
        tested_at=now,
        account=mailbox_account_response(account),
    )


def _response_number(connection: imaplib.IMAP4, name: str) -> int | None:
    try:
        _, data = connection.response(name)
    except Exception:
        return None
    if not data:
        return None
    raw = data[0]
    if isinstance(raw, bytes):
        raw = raw.decode("ascii", "ignore")
    match = re.search(r"(\d+)", str(raw))
    return int(match.group(1)) if match else None


def _fetch_bytes(connection: imaplib.IMAP4, uid: int, section: str) -> bytes | None:
    try:
        _, data = connection.uid("fetch", str(uid), f"({section})")
    except imaplib.IMAP4.error:
        return None
    for item in data:
        if isinstance(item, tuple) and len(item) >= 2:
            payload = item[1]
            if isinstance(payload, (bytes, bytearray)):
                return bytes(payload)
    return None


def _fetch_size(connection: imaplib.IMAP4, uid: int) -> int | None:
    try:
        _, data = connection.uid("fetch", str(uid), "(RFC822.SIZE)")
    except imaplib.IMAP4.error:
        return None
    for item in data:
        if isinstance(item, tuple) and item:
            match = _SIZE_RE.search(bytes(item[0]))
            if match:
                return int(match.group(1))
        if isinstance(item, bytes):
            match = _SIZE_RE.search(item)
            if match:
                return int(match.group(1))
    return None


def _decode_header(value: str | None, max_length: int) -> str | None:
    if not value:
        return None
    try:
        decoded = str(make_header(decode_header(value))).strip()
    except Exception:
        decoded = value.strip()
    return decoded[:max_length] or None


def _address_list(value: str | None, *, limit: int = 20) -> list[str]:
    if not value:
        return []
    addresses = []
    for _, address in getaddresses([value]):
        cleaned = address.strip()
        if cleaned:
            addresses.append(cleaned[:320])
        if len(addresses) >= limit:
            break
    return addresses


def _extract_text(raw: bytes, *, max_chars: int) -> str:
    message = email.message_from_bytes(raw)
    parts: list[str] = []
    for part in message.walk():
        if part.is_multipart():
            continue
        if part.get_content_type() != "text/plain":
            continue
        if part.get_content_disposition() == "attachment":
            continue
        if part.get_filename():
            continue
        payload = part.get_payload(decode=True)
        if not payload:
            continue
        charset = part.get_content_charset() or "utf-8"
        try:
            text = payload.decode(charset, errors="replace")
        except LookupError:
            text = payload.decode("utf-8", errors="replace")
        parts.append(text)
        if sum(len(part) for part in parts) >= max_chars:
            break
    combined = "\n".join(parts).strip()
    return combined[:max_chars]


@dataclass(frozen=True)
class _ParsedMessage:
    message_id: str | None
    in_reply_to: str | None
    references: str | None
    from_email: str | None
    from_name: str | None
    to_emails: list[str]
    cc_emails: list[str]
    subject: str
    message_date: datetime | None
    body_text: str
    status: InboundMessageStatus
    parse_error_category: str | None
    parse_error_message: str | None


def _parse_message(
    *,
    header_bytes: bytes,
    raw_bytes: bytes | None,
    max_chars: int,
) -> _ParsedMessage:
    header = BytesHeaderParser().parsebytes(header_bytes)
    subject = _decode_header(header.get("Subject"), 1000) or ""
    from_values = getaddresses(
        [header.get("From", "")]
    )
    from_name = None
    from_email = None
    if from_values:
        name, address = from_values[0]
        from_name = _decode_header(name, 300)
        from_email = address.strip()[:320] or None
    message_date = None
    raw_date = header.get("Date")
    if raw_date:
        try:
            message_date = parsedate_to_datetime(raw_date)
            if message_date.tzinfo is None:
                message_date = message_date.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError, OverflowError):
            message_date = None
    body_text = ""
    status = InboundMessageStatus.PARSED
    error_category = None
    error_message = None
    if raw_bytes is not None:
        try:
            body_text = _extract_text(raw_bytes, max_chars=max_chars)
        except Exception:
            status = InboundMessageStatus.FAILED
            error_category = "mime_parse"
            error_message = "The message body could not be parsed safely."
    else:
        status = InboundMessageStatus.FAILED
        error_category = "oversized_message"
        error_message = "The message exceeds the configured retrieval size limit."
    return _ParsedMessage(
        message_id=_decode_header(header.get("Message-ID"), 1000),
        in_reply_to=_decode_header(header.get("In-Reply-To"), 1000),
        references=_decode_header(header.get("References"), 1000),
        from_email=from_email,
        from_name=from_name,
        to_emails=_address_list(header.get("To")),
        cc_emails=_address_list(header.get("Cc")),
        subject=subject,
        message_date=message_date,
        body_text=body_text,
        status=status,
        parse_error_category=error_category,
        parse_error_message=error_message,
    )


def _match_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    from_email: str | None,
) -> uuid.UUID | None:
    if not from_email:
        return None
    try:
        normalized = normalize_email(from_email)
    except ValueError:
        return None
    return db.scalar(
        select(Contact.id).where(
            Contact.owner_workspace_id == workspace_id,
            Contact.normalized_email == normalized,
            Contact.archived_at.is_(None),
        )
    )


def _match_sender_account(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    account: MailboxAccount,
    to_emails: list[str],
) -> uuid.UUID | None:
    if account.sender_account_id is not None:
        return account.sender_account_id
    if not to_emails:
        return None
    return db.scalar(
        select(SenderAccount.id)
        .where(
            SenderAccount.workspace_id == workspace_id,
            SenderAccount.from_email.in_(to_emails),
        )
        .limit(1)
    )


def list_inbound_messages(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    mailbox_account_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[InboundMessage]:
    query = select(InboundMessage).where(
        InboundMessage.workspace_id == workspace_id
    )
    if mailbox_account_id is not None:
        query = query.where(
            InboundMessage.mailbox_account_id == mailbox_account_id
        )
    return list(
        db.scalars(
            query.order_by(InboundMessage.retrieved_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_inbound_messages(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    mailbox_account_id: uuid.UUID | None = None,
) -> int:
    query = select(func.count()).select_from(InboundMessage).where(
        InboundMessage.workspace_id == workspace_id
    )
    if mailbox_account_id is not None:
        query = query.where(
            InboundMessage.mailbox_account_id == mailbox_account_id
        )
    return int(db.scalar(query) or 0)


def get_inbound_message(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    message_id: uuid.UUID,
) -> InboundMessage | None:
    return db.scalar(
        select(InboundMessage).where(
            InboundMessage.id == message_id,
            InboundMessage.workspace_id == workspace_id,
        )
    )


def retrieve_messages(
    db: Session,
    *,
    account: MailboxAccount,
    request: InboundRetrievalRequest,
    actor_user_id: uuid.UUID | None,
) -> InboundRetrievalResponse:
    settings = get_settings()
    limit = min(
        request.limit or int(getattr(settings, "imap_max_messages_per_retrieval", 20)),
        int(getattr(settings, "imap_max_messages_per_retrieval", 20)),
    )
    max_size = int(getattr(settings, "imap_max_message_size_bytes", 1_000_000))
    max_chars = int(getattr(settings, "imap_max_text_chars", 50_000))
    record_audit_event(
        db,
        AuditEventType.INBOUND_RETRIEVAL_STARTED,
        actor_user_id=actor_user_id,
        workspace_id=account.workspace_id,
        target_type="mailbox_account",
        target_id=str(account.id),
        event_data={"limit": limit, "mailbox": account.mailbox},
    )
    db.commit()

    connection = None
    uidvalidity = None
    last_uid = None
    stored_messages: list[InboundMessage] = []
    skipped = 0
    failed = 0
    try:
        validate_imap_configuration(
            imap_host=account.imap_host,
            imap_port=account.imap_port,
            security_mode=account.security_mode,
            auth_mode=account.auth_mode,
            username=account.username,
            has_credentials=bool(account.encrypted_credentials),
            mailbox=account.mailbox,
            settings=settings,
            require_credentials=account.auth_mode == ImapAuthMode.PASSWORD,
        )
        password = None
        if account.auth_mode == ImapAuthMode.PASSWORD:
            password = _cipher(settings).decrypt(account.encrypted_credentials or "")
        connection = _open_session(
            account=account,
            password=password,
            settings=settings,
            require_mailbox=True,
        )
        uidvalidity = _response_number(connection, "UIDVALIDITY")
        if not uidvalidity:
            raise _ImapFailure(ImapFailureCategory.MAILBOX_UNAVAILABLE)
        uidnext = _response_number(connection, "UIDNEXT")
        after_uid = request.after_uid
        if (
            request.uidvalidity is not None
            and request.uidvalidity != uidvalidity
        ):
            after_uid = None
        start = (
            after_uid + 1
            if after_uid is not None
            else max(1, (uidnext or 1) - limit * 4)
        )
        try:
            status, data = connection.uid("search", None, f"UID {start}:*")
        except imaplib.IMAP4.error as exc:
            raise _ImapFailure(
                ImapFailureCategory.MAILBOX_UNAVAILABLE
            ) from exc
        if status != "OK" or not data or not data[0]:
            uids: list[int] = []
        else:
            raw_uids = data[0]
            if isinstance(raw_uids, bytes):
                raw_uids = raw_uids.decode("ascii", "ignore")
            uids = [
                int(value)
                for value in str(raw_uids).split()
                if value.isdigit()
            ]
        uids = uids[:limit]
        last_uid = max(uids) if uids else None
        existing = set()
        if uids:
            existing = set(
                db.scalars(
                    select(InboundMessage.uid).where(
                        InboundMessage.mailbox_account_id == account.id,
                        InboundMessage.uidvalidity == uidvalidity,
                        InboundMessage.uid.in_(uids),
                    )
                ).all()
            )
        now = _now()
        for uid in uids:
            if uid in existing:
                skipped += 1
                continue
            header_bytes = _fetch_bytes(connection, uid, "BODY.PEEK[HEADER]")
            if header_bytes is None:
                failed += 1
                continue
            size = _fetch_size(connection, uid)
            raw_bytes = None
            if size is None or size <= max_size:
                raw_bytes = _fetch_bytes(connection, uid, "BODY.PEEK[]")
            try:
                parsed = _parse_message(
                    header_bytes=header_bytes,
                    raw_bytes=raw_bytes,
                    max_chars=max_chars,
                )
            except Exception:
                parsed = _ParsedMessage(
                    message_id=None,
                    in_reply_to=None,
                    references=None,
                    from_email=None,
                    from_name=None,
                    to_emails=[],
                    cc_emails=[],
                    subject="",
                    message_date=None,
                    body_text="",
                    status=InboundMessageStatus.FAILED,
                    parse_error_category="mime_parse",
                    parse_error_message="The message could not be parsed safely.",
                )
            if parsed.status == InboundMessageStatus.FAILED:
                failed += 1
            message = InboundMessage(
                workspace_id=account.workspace_id,
                mailbox_account_id=account.id,
                uidvalidity=uidvalidity,
                uid=uid,
                message_id=parsed.message_id,
                in_reply_to=parsed.in_reply_to,
                references=parsed.references,
                from_email=parsed.from_email,
                from_name=parsed.from_name,
                to_emails=parsed.to_emails,
                cc_emails=parsed.cc_emails,
                subject=parsed.subject,
                message_date=parsed.message_date,
                body_text=parsed.body_text,
                size_bytes=size,
                processing_status=parsed.status,
                parse_error_category=parsed.parse_error_category,
                parse_error_message=parsed.parse_error_message,
                contact_id=_match_contact(
                    db,
                    workspace_id=account.workspace_id,
                    from_email=parsed.from_email,
                ),
                sender_account_id=_match_sender_account(
                    db,
                    workspace_id=account.workspace_id,
                    account=account,
                    to_emails=parsed.to_emails,
                ),
                retrieved_at=now,
            )
            db.add(message)
            stored_messages.append(message)
        account.last_retrieval_at = now
        account.last_retrieval_message_count = len(stored_messages)
        account.last_retrieval_error_category = None
        account.last_retrieval_error_message = None
        db.flush()
        for message in stored_messages:
            conversations.associate_inbound_message(
                db,
                message=message,
                actor_user_id=actor_user_id,
            )
        record_audit_event(
            db,
            AuditEventType.INBOUND_RETRIEVAL_COMPLETED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
            event_data={
                "stored_count": len(stored_messages),
                "skipped_count": skipped,
                "failed_count": failed,
            },
        )
        db.commit()
    except MailboxAccountEncryptionError:
        db.rollback()
        _record_retrieval_failure(
            db,
            account=account,
            category=ImapFailureCategory.ENCRYPTION_CONFIGURATION,
            actor_user_id=actor_user_id,
        )
        raise InboundRetrievalError(
            _failure_message(ImapFailureCategory.ENCRYPTION_CONFIGURATION),
            category=ImapFailureCategory.ENCRYPTION_CONFIGURATION,
        )
    except CredentialEncryptionError:
        db.rollback()
        _record_retrieval_failure(
            db,
            account=account,
            category=ImapFailureCategory.ENCRYPTION_CONFIGURATION,
            actor_user_id=actor_user_id,
        )
        raise InboundRetrievalError(
            _failure_message(ImapFailureCategory.ENCRYPTION_CONFIGURATION),
            category=ImapFailureCategory.ENCRYPTION_CONFIGURATION,
        )
    except MailboxAccountValidationError as exc:
        db.rollback()
        category = exc.category or ImapFailureCategory.INVALID_CONFIGURATION
        _record_retrieval_failure(
            db,
            account=account,
            category=category,
            actor_user_id=actor_user_id,
        )
        raise InboundRetrievalError(
            _failure_message(category), category=category
        ) from exc
    except _ImapFailure as exc:
        db.rollback()
        _record_retrieval_failure(
            db,
            account=account,
            category=exc.category,
            actor_user_id=actor_user_id,
        )
        raise InboundRetrievalError(
            _failure_message(exc.category), category=exc.category
        ) from exc
    except Exception as exc:
        db.rollback()
        _record_retrieval_failure(
            db,
            account=account,
            category=ImapFailureCategory.UNKNOWN,
            actor_user_id=actor_user_id,
        )
        raise InboundRetrievalError(
            _failure_message(ImapFailureCategory.UNKNOWN),
            category=ImapFailureCategory.UNKNOWN,
        ) from exc
    finally:
        _close(connection)

    db.refresh(account)
    return InboundRetrievalResponse(
        mailbox_account_id=account.id,
        uidvalidity=uidvalidity or 0,
        last_uid=last_uid,
        requested_limit=limit,
        retrieved_count=len(uids),
        stored_count=len(stored_messages),
        skipped_count=skipped,
        failed_count=failed,
        retrieved_at=account.last_retrieval_at or _now(),
        messages=[
            InboundMessageResponse.model_validate(message)
            for message in stored_messages
        ],
    )


def _record_retrieval_failure(
    db: Session,
    *,
    account: MailboxAccount,
    category: ImapFailureCategory,
    actor_user_id: uuid.UUID | None,
) -> None:
    account.last_retrieval_at = _now()
    account.last_retrieval_message_count = 0
    account.last_retrieval_error_category = category.value
    account.last_retrieval_error_message = _failure_message(category)
    try:
        record_audit_event(
            db,
            AuditEventType.INBOUND_RETRIEVAL_FAILED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
            event_data={"failure_category": category.value},
        )
        db.commit()
    except Exception:
        db.rollback()


def suspend_mailbox_account(
    db: Session,
    *,
    account: MailboxAccount,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> MailboxAccount:
    if account.account_status == MailboxAccountStatus.SUSPENDED:
        raise MailboxAccountStateError("This mailbox is already suspended.")
    account.account_status = MailboxAccountStatus.SUSPENDED
    account.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.MAILBOX_ACCOUNT_SUSPENDED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account


def reactivate_mailbox_account(
    db: Session,
    *,
    account: MailboxAccount,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
) -> MailboxAccount:
    if account.account_status != MailboxAccountStatus.SUSPENDED:
        raise MailboxAccountStateError("This mailbox is not suspended.")
    settings = get_settings()
    validate_imap_configuration(
        imap_host=account.imap_host,
        imap_port=account.imap_port,
        security_mode=account.security_mode,
        auth_mode=account.auth_mode,
        username=account.username,
        has_credentials=bool(account.encrypted_credentials),
        mailbox=account.mailbox,
        settings=settings,
        require_credentials=account.auth_mode == ImapAuthMode.PASSWORD,
    )
    if account.auth_mode == ImapAuthMode.PASSWORD and account.encrypted_credentials:
        try:
            _cipher(settings).decrypt(account.encrypted_credentials)
        except CredentialEncryptionError as exc:
            raise MailboxAccountEncryptionError(
                "The stored credential cannot be decrypted with the configured "
                "encryption key."
            ) from exc
    account.account_status = MailboxAccountStatus.ACTIVE
    account.updated_by_membership_id = actor_membership_id
    try:
        record_audit_event(
            db,
            AuditEventType.MAILBOX_ACCOUNT_REACTIVATED,
            actor_user_id=actor_user_id,
            workspace_id=account.workspace_id,
            target_type="mailbox_account",
            target_id=str(account.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(account)
    return account
