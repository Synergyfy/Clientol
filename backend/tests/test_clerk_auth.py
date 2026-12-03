from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
import threading
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from pydantic import ValidationError
from sqlalchemy import func, select

from app.auth.provider import (
    ClerkIdentityProvider,
    ExternalIdentityClaims,
    UnconfiguredIdentityProvider,
)
from app.core.config import Settings
from app.db.session import SessionLocal
from app.models.audit import AuditEvent
from app.models.enums import AuditEventType, UserStatus
from app.models.user import ExternalIdentity, User
from app.services.errors import (
    ProvisioningEmailConflict,
    VerifiedEmailRequiredError,
)
from app.services.identity import (
    get_external_identity,
    link_external_identity,
    provision_user_from_claims,
)

ISSUER = "https://clientol-test.clerk.accounts.dev"
JWKS_URL = f"{ISSUER}/.well-known/jwks.json"
AZP = "http://localhost:3000"


@pytest.fixture(scope="module")
def signing_keys():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return private_key, private_key.public_key()


class FakeJwksClient:
    def __init__(self, public_key) -> None:
        self.public_key = public_key
        self.calls = 0

    def get_signing_key_from_jwt(self, token: str):
        self.calls += 1
        return SimpleNamespace(key=self.public_key)


def build_provider(
    public_key,
    *,
    audience: str | None = None,
    authorized_parties: tuple[str, ...] = (AZP,),
    jwks_client=None,
) -> ClerkIdentityProvider:
    return ClerkIdentityProvider(
        issuer=ISSUER,
        jwks_url=JWKS_URL,
        authorized_parties=authorized_parties,
        audience=audience,
        jwks_client=jwks_client or FakeJwksClient(public_key),
    )


def make_token(private_key, **overrides) -> str:
    now = int(time.time())
    payload = {
        "iss": ISSUER,
        "sub": "user_clerk_123",
        "iat": now,
        "nbf": now - 5,
        "exp": now + 300,
        "azp": AZP,
        "email": "clerk-user@example.com",
        "email_verified": True,
        "name": "Clerk User",
    }
    payload.update(overrides)
    return jwt.encode(payload, private_key, algorithm="RS256", headers={"kid": "key-1"})


def request_with_token(token: str | None):
    headers = {}
    if token is not None:
        headers["authorization"] = f"Bearer {token}"
    return SimpleNamespace(headers=headers)


def claims(**overrides) -> ExternalIdentityClaims:
    values = {
        "provider": "clerk",
        "subject": "user_clerk_123",
        "email": "clerk-user@example.com",
        "display_name": "Clerk User",
        "email_verified": True,
    }
    values.update(overrides)
    return ExternalIdentityClaims(**values)


# --- JWT verification -------------------------------------------------------


def test_valid_clerk_token_is_accepted(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    result = provider.authenticate(request_with_token(make_token(private_key)))

    assert result is not None
    assert result.provider == "clerk"
    assert result.subject == "user_clerk_123"
    assert result.email == "clerk-user@example.com"
    assert result.email_verified is True
    assert result.display_name == "Clerk User"


def test_invalid_signature_is_rejected(signing_keys):
    _, public_key = signing_keys
    attacker_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    provider = build_provider(public_key)

    assert provider.authenticate(request_with_token(make_token(attacker_key))) is None


def test_expired_token_is_rejected(signing_keys):
    private_key, public_key = signing_keys
    expired_at = int(time.time()) - 120
    provider = build_provider(public_key)

    token = make_token(private_key, exp=expired_at)
    assert provider.authenticate(request_with_token(token)) is None


def test_wrong_issuer_is_rejected(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    token = make_token(private_key, iss="https://unexpected.example.com")
    assert provider.authenticate(request_with_token(token)) is None


def test_missing_subject_is_rejected(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    payload = {
        "iss": ISSUER,
        "iat": int(time.time()),
        "exp": int(time.time()) + 300,
        "azp": AZP,
    }
    token = jwt.encode(
        payload,
        private_key,
        algorithm="RS256",
        headers={"kid": "key-1"},
    )
    assert provider.authenticate(request_with_token(token)) is None


def test_audience_is_validated_when_configured(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key, audience="clientol-api")

    wrong = make_token(private_key, aud="other-api")
    assert provider.authenticate(request_with_token(wrong)) is None

    correct = make_token(private_key, aud="clientol-api")
    result = provider.authenticate(request_with_token(correct))
    assert result is not None and result.subject == "user_clerk_123"


def test_unexpected_authorized_party_is_rejected(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    token = make_token(private_key, azp="https://evil.example.com")
    assert provider.authenticate(request_with_token(token)) is None


def test_missing_or_malformed_bearer_token_is_rejected(signing_keys):
    _, public_key = signing_keys
    provider = build_provider(public_key)

    assert provider.authenticate(request_with_token(None)) is None
    assert (
        provider.authenticate(
            SimpleNamespace(headers={"authorization": "Basic abc"})
        )
        is None
    )
    assert provider.authenticate(request_with_token("not-a-jwt")) is None


def test_unverified_email_claim_is_preserved_for_provisioning(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    token = make_token(private_key, email_verified=False)
    result = provider.authenticate(request_with_token(token))

    assert result is not None
    assert result.email_verified is False


def test_string_true_email_verified_claim_is_accepted(signing_keys):
    private_key, public_key = signing_keys
    provider = build_provider(public_key)

    token = make_token(private_key, email_verified="true")
    result = provider.authenticate(request_with_token(token))

    assert result is not None
    assert result.email_verified is True


# --- Configuration fail-closed ---------------------------------------------


def test_unconfigured_provider_never_authenticates():
    provider = UnconfiguredIdentityProvider()

    assert provider.authenticate(SimpleNamespace(headers={})) is None


def test_production_requires_clerk_configuration():
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            database_url="postgresql+psycopg://user:pass@localhost:5432/clientol",
            redis_url="redis://localhost:6379/0",
            celery_broker_url="redis://localhost:6379/1",
            celery_result_backend="redis://localhost:6379/2",
            clerk_issuer="",
            clerk_jwks_url="",
            clerk_authorized_parties="",
        )


# --- Provisioning -----------------------------------------------------------


def test_verified_unknown_identity_provisions_user(db):
    user = provision_user_from_claims(db, claims())

    assert user.status == UserStatus.ACTIVE
    assert user.normalized_email == "clerk-user@example.com"
    identity = get_external_identity(
        db,
        provider="clerk",
        provider_subject="user_clerk_123",
    )
    assert identity is not None and identity.user_id == user.id
    assert (
        db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(AuditEvent.event_type == AuditEventType.USER_IDENTITY_LINKED.value)
        )
        == 1
    )


def test_existing_identity_resolves_without_email_claim(db, make_user):
    user = make_user(email="existing@example.com")
    link_external_identity(
        db,
        user=user,
        provider="clerk",
        provider_subject="existing-clerk-subject",
    )

    resolved = provision_user_from_claims(
        db,
        claims(subject="existing-clerk-subject", email=None, email_verified=False),
    )
    assert resolved.id == user.id


def test_unverified_email_cannot_provision(db):
    with pytest.raises(VerifiedEmailRequiredError):
        provision_user_from_claims(
            db,
            claims(subject="unverified", email_verified=False),
        )

    assert db.scalar(select(func.count()).select_from(User)) == 0


def test_verified_email_conflict_does_not_auto_link(db, make_user):
    existing = make_user(email="taken@example.com")

    with pytest.raises(ProvisioningEmailConflict):
        provision_user_from_claims(
            db,
            claims(subject="new-subject", email=existing.email),
        )

    assert db.scalar(select(func.count()).select_from(ExternalIdentity)) == 0


def test_concurrent_provisioning_is_idempotent(db):
    provision_claims = claims(subject="concurrent-subject")
    barrier = threading.Barrier(2)
    results: list[str] = []
    errors: list[Exception] = []

    def worker() -> None:
        session = SessionLocal()
        try:
            barrier.wait(timeout=10)
            user = provision_user_from_claims(session, provision_claims)
            results.append(str(user.id))
        except Exception as exc:  # pragma: no cover - asserted below
            errors.append(exc)
        finally:
            session.close()

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(worker) for _ in range(2)]
        for future in futures:
            future.result(timeout=20)

    assert not errors
    assert len(results) == 2
    assert results[0] == results[1]
    assert db.scalar(select(func.count()).select_from(User)) == 1
    assert db.scalar(select(func.count()).select_from(ExternalIdentity)) == 1


def test_api_provisions_verified_unknown_identity(
    client, authenticate_claims, db
):
    authenticate_claims(claims(subject="api-clerk-subject"))

    response = client.get("/api/v1/me")

    assert response.status_code == 200
    assert response.json()["email"] == "clerk-user@example.com"
    identity = get_external_identity(
        db,
        provider="clerk",
        provider_subject="api-clerk-subject",
    )
    assert identity is not None
    refreshed = db.get(User, identity.user_id)
    assert refreshed is not None
    assert refreshed.last_login_at is not None


def test_deactivated_user_is_rejected(client, make_user, authenticate_as):
    user = make_user(status=UserStatus.DEACTIVATED)
    authenticate_as(user)

    response = client.get("/api/v1/me")

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "forbidden"
