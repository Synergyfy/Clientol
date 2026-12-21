import pytest
from sqlalchemy import func, select

from app.auth.provider import ExternalIdentityClaims
from app.models.audit import AuditEvent
from app.models.enums import AuditEventType, UserStatus
from app.services.errors import EmailAlreadyExistsError, IdentityConflictError
from app.services.identity import (
    get_user_by_normalized_email,
    link_external_identity,
    resolve_user_from_claims,
)


def test_normalized_email_lookup(db, make_user):
    user = make_user(email="  Alice@Example.COM ")

    assert user.normalized_email == "alice@example.com"
    assert get_user_by_normalized_email(db, "ALICE@example.com").id == user.id


def test_duplicate_email_is_rejected(db, make_user):
    make_user(email="duplicate@example.com")

    with pytest.raises(EmailAlreadyExistsError):
        make_user(email="DUPLICATE@example.com")


def test_user_can_have_multiple_external_identities(db, make_user):
    user = make_user(email="multi@example.com")
    link_external_identity(
        db,
        user=user,
        provider="oidc",
        provider_subject="subject-one",
    )
    link_external_identity(
        db,
        user=user,
        provider="google",
        provider_subject="subject-two",
    )

    first = resolve_user_from_claims(
        db,
        ExternalIdentityClaims(provider="oidc", subject="subject-one"),
    )
    second = resolve_user_from_claims(
        db,
        ExternalIdentityClaims(provider="google", subject="subject-two"),
    )

    assert first is not None and first.id == user.id
    assert second is not None and second.id == user.id


def test_external_identity_unique_per_provider_subject(db, make_user):
    first = make_user(email="first@example.com")
    second = make_user(email="second@example.com")

    link_external_identity(
        db,
        user=first,
        provider="oidc",
        provider_subject="subject-123",
    )

    with pytest.raises(IdentityConflictError):
        link_external_identity(
            db,
            user=second,
            provider="oidc",
            provider_subject="subject-123",
        )


def test_external_identity_resolves_to_correct_user(db, make_user):
    user = make_user(email="resolved@example.com")
    link_external_identity(
        db,
        user=user,
        provider="oidc",
        provider_subject="subject-resolved",
    )

    claims = ExternalIdentityClaims(
        provider="oidc",
        subject="subject-resolved",
        email="different@example.com",
        email_verified=True,
    )
    resolved = resolve_user_from_claims(db, claims)

    assert resolved is not None
    assert resolved.id == user.id


def test_unknown_identity_is_rejected(db):
    claims = ExternalIdentityClaims(
        provider="oidc",
        subject="unknown-subject",
        email="unknown@example.com",
    )

    assert resolve_user_from_claims(db, claims) is None


def test_identity_link_records_audit_event(db, make_user):
    user = make_user()
    link_external_identity(
        db,
        user=user,
        provider="oidc",
        provider_subject="subject-audit",
    )

    count = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(AuditEvent.event_type == AuditEventType.USER_IDENTITY_LINKED.value)
    )
    assert count == 1


def test_unauthenticated_me_is_rejected(client):
    response = client.get("/api/v1/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_unknown_identity_api_is_rejected(client, authenticate_unknown):
    authenticate_unknown()

    response = client.get("/api/v1/me")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


def test_suspended_user_cannot_access_protected_resources(
    client, make_user, authenticate_as
):
    user = make_user(status=UserStatus.SUSPENDED)
    authenticate_as(user)

    response = client.get("/api/v1/me")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"


def test_me_returns_internal_user(client, make_user, authenticate_as):
    user = make_user(email="me@example.com", display_name="Me User")
    authenticate_as(user)

    response = client.get("/api/v1/me")

    assert response.status_code == 200
    assert response.json()["id"] == str(user.id)
    assert response.json()["email"] == "me@example.com"
    assert "normalized_email" not in response.json()
