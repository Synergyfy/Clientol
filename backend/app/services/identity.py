import unicodedata
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.provider import ExternalIdentityClaims
from app.models.enums import AuditEventType, UserStatus
from app.models.user import ExternalIdentity, User
from app.services.audit import record_audit_event
from app.services.errors import (
    EmailAlreadyExistsError,
    IdentityConflictError,
    IdentityProvisioningError,
    ProvisioningEmailConflict,
    VerifiedEmailRequiredError,
)

MAX_EMAIL_LENGTH = 320
LOGIN_TOUCH_INTERVAL = timedelta(minutes=5)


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


def provision_user_from_claims(
    db: Session,
    claims: ExternalIdentityClaims,
) -> User:
    """Provision a new internal user from verified external claims.

    A new account is created only when:
    - the external identity is not already linked, and
    - the token contains a verified email claim, and
    - that email is not already used by another internal user.

    User creation, identity linking and the audit event are committed as one
    transaction. Concurrent first requests are handled by unique constraints;
    the losing request re-reads the winning identity.
    """

    provider = claims.provider.strip().lower()
    subject = claims.subject.strip()
    if not provider or not subject:
        raise IdentityProvisioningError("External identity is incomplete")

    existing = get_external_identity(
        db,
        provider=provider,
        provider_subject=subject,
    )
    if existing is not None:
        return existing.user

    if not claims.email_verified or not claims.email:
        raise VerifiedEmailRequiredError(
            "A verified email claim is required for account provisioning"
        )

    try:
        normalized_email = normalize_email(claims.email)
    except ValueError as exc:
        raise VerifiedEmailRequiredError(
            "A valid verified email claim is required for account provisioning"
        ) from exc

    if get_user_by_normalized_email(db, normalized_email) is not None:
        # Never auto-link an existing account solely by email.
        raise ProvisioningEmailConflict(
            "The verified email belongs to an existing internal user"
        )

    display_name = (
        claims.display_name.strip()
        if claims.display_name and claims.display_name.strip()
        else claims.email.split("@", 1)[0]
    )[:200] or "Clientol user"

    user = User(
        email=claims.email.strip()[:320],
        normalized_email=normalized_email,
        display_name=display_name,
        status=UserStatus.ACTIVE,
    )
    identity = ExternalIdentity(
        user=user,
        provider=provider,
        provider_subject=subject,
    )

    try:
        db.add(user)
        db.flush()
        db.add(identity)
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
        # A concurrent request may have provisioned the same subject.
        existing = get_external_identity(
            db,
            provider=provider,
            provider_subject=subject,
        )
        if existing is not None:
            return existing.user
        raise IdentityProvisioningError("Account provisioning conflict") from exc
    except Exception:
        db.rollback()
        raise

    db.refresh(user)
    return user


def touch_last_login(
    db: Session,
    user: User,
    *,
    minimum_interval: timedelta = LOGIN_TOUCH_INTERVAL,
) -> None:
    """Update last_login_at without writing on every API request."""

    now = datetime.now(timezone.utc)
    last_login = user.last_login_at
    if last_login is not None and now - last_login < minimum_interval:
        return

    user.last_login_at = now
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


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
