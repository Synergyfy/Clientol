import unicodedata
import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.provider import ExternalIdentityClaims
from app.models.enums import AuditEventType, UserStatus
from app.models.user import ExternalIdentity, User
from app.services.audit import record_audit_event
from app.services.errors import EmailAlreadyExistsError, IdentityConflictError

MAX_EMAIL_LENGTH = 320


def normalize_email(email: str) -> str:
    """Normalize an email for comparison and uniqueness.

    This is deliberately not a substitute for provider-side email verification.
    It only produces a stable comparison key.
    """

    normalized = unicodedata.normalize("NFKC", email).strip().casefold()
    if not normalized or len(normalized) > MAX_EMAIL_LENGTH:
        raise ValueError("A valid email address is required")
    if normalized.count("@") != 1:
        raise ValueError("A valid email address is required")
    local_part, domain = normalized.rsplit("@", 1)
    if not local_part or not domain or any(char.isspace() for char in normalized):
        raise ValueError("A valid email address is required")
    return normalized


def get_user_by_normalized_email(db: Session, email: str) -> User | None:
    return db.scalar(
        select(User).where(User.normalized_email == normalize_email(email))
    )


def get_user_by_id(db: Session, user_id: uuid.UUID) -> User | None:
    return db.get(User, user_id)


def get_external_identity(
    db: Session,
    *,
    provider: str,
    provider_subject: str,
) -> ExternalIdentity | None:
    return db.scalar(
        select(ExternalIdentity).where(
            ExternalIdentity.provider == provider.strip().lower(),
            ExternalIdentity.provider_subject == provider_subject.strip(),
        )
    )


def resolve_user_from_claims(
    db: Session,
    claims: ExternalIdentityClaims,
) -> User | None:
    """Resolve already-validated external claims to an internal user.

    Identity resolution is by provider + subject only. Email addresses are not
    used to auto-link accounts, because provider email claims may be unverified
    or mutable. Unknown identities are rejected.
    """

    identity = get_external_identity(
        db,
        provider=claims.provider,
        provider_subject=claims.subject,
    )
    return identity.user if identity is not None else None


def create_user(
    db: Session,
    *,
    email: str,
    display_name: str,
    status: UserStatus = UserStatus.ACTIVE,
) -> User:
    normalized = normalize_email(email)
    cleaned_name = display_name.strip()
    if not cleaned_name:
        raise ValueError("Display name is required")

    user = User(
        email=email.strip(),
        normalized_email=normalized,
        display_name=cleaned_name[:200],
        status=status,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmailAlreadyExistsError("A user with this email already exists") from exc
    db.refresh(user)
    return user


def link_external_identity(
    db: Session,
    *,
    user: User,
    provider: str,
    provider_subject: str,
) -> ExternalIdentity:
    cleaned_provider = provider.strip().lower()
    cleaned_subject = provider_subject.strip()
    if not cleaned_provider or not cleaned_subject:
        raise ValueError("Provider and provider subject are required")
    if len(cleaned_provider) > 50 or len(cleaned_subject) > 255:
        raise ValueError("Provider identity is too long")

    existing = get_external_identity(
        db,
        provider=cleaned_provider,
        provider_subject=cleaned_subject,
    )
    if existing is not None:
        if existing.user_id == user.id:
            return existing
        raise IdentityConflictError("This external identity is already linked")

    identity = ExternalIdentity(
        user_id=user.id,
        provider=cleaned_provider,
        provider_subject=cleaned_subject,
    )
    db.add(identity)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.USER_IDENTITY_LINKED,
            actor_user_id=user.id,
            target_type="user",
            target_id=str(user.id),
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise IdentityConflictError("This external identity is already linked") from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(identity)
    return identity
