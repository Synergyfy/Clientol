import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Protocol, Sequence

import jwt
from fastapi import Request
from jwt import PyJWKClient

from app.core.config import get_settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ExternalIdentityClaims:
    """Validated claims returned by an identity provider adapter.

    The provider must validate the external credential (signature, issuer,
    audience, expiry and related checks) before constructing these claims.
    Client-supplied headers or body values must never be treated as claims.
    """

    provider: str
    subject: str
    email: str | None = None
    display_name: str | None = None
    email_verified: bool = False


class IdentityProvider(Protocol):
    """Provider-neutral boundary for authenticating an API request."""

    def authenticate(self, request: Request) -> ExternalIdentityClaims | None:
        """Return validated claims, or None when no valid identity is present."""


class UnconfiguredIdentityProvider:
    """Default provider used when Clerk is not configured in development.

    It never authenticates anyone. Protected endpoints therefore fail closed.
    """

    def authenticate(self, request: Request) -> ExternalIdentityClaims | None:
        return None


def _extract_bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization")
    if not header:
        return None
    parts = header.strip().split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


class ClerkIdentityProvider:
    """Clerk session-token verifier using Clerk's JWKS endpoint.

    Accepted token profile:
    - RS256 signature using a key from CLERK_JWKS_URL
    - exact CLERK_ISSUER
    - exp, iat and sub required; nbf verified when present
    - optional CLERK_AUDIENCE when the token profile emits `aud`
    - `azp` must match one of CLERK_AUTHORIZED_PARTIES
    - provisioning claims: `email` plus boolean `email_verified: true`

    JWKS keys are cached by PyJWKClient and refreshed on its cache lifespan or
    when an unknown key ID requires a refresh.
    """

    def __init__(
        self,
        *,
        issuer: str,
        jwks_url: str,
        authorized_parties: Sequence[str],
        audience: str | None = None,
        cache_seconds: float = 300,
        timeout_seconds: float = 5.0,
        jwks_client: Any | None = None,
    ) -> None:
        self.issuer = issuer.rstrip("/")
        self.jwks_url = jwks_url
        self.authorized_parties = tuple(
            party.strip().rstrip("/")
            for party in authorized_parties
            if party.strip()
        )
        self.audience = audience
        self._jwks_client = jwks_client or PyJWKClient(
            jwks_url,
            cache_keys=True,
            cache_jwk_set=True,
            lifespan=cache_seconds,
            timeout=timeout_seconds,
            cooldown_duration=30,
        )

    def authenticate(self, request: Request) -> ExternalIdentityClaims | None:
        token = _extract_bearer_token(request)
        if token is None:
            return None

        try:
            signing_key = self._jwks_client.get_signing_key_from_jwt(token)
            payload = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256"],
                issuer=self.issuer,
                audience=self.audience,
                leeway=30,
                options={
                    "require": ["exp", "iat", "sub"],
                    "verify_exp": True,
                    "verify_nbf": True,
                    "verify_iat": True,
                    "verify_iss": True,
                    "verify_aud": self.audience is not None,
                },
            )
        except Exception as exc:
            # Never log the token or decoded claims.
            logger.warning(
                "Clerk token verification failed",
                extra={
                    "event": "clerk_token_verification_failed",
                    "error_type": type(exc).__name__,
                },
            )
            return None

        subject = payload.get("sub")
        if not isinstance(subject, str) or not subject.strip():
            return None

        if self.authorized_parties:
            authorized_party = payload.get("azp")
            if not isinstance(authorized_party, str):
                return None
            if authorized_party.rstrip("/") not in self.authorized_parties:
                logger.warning(
                    "Clerk token authorized party rejected",
                    extra={"event": "clerk_authorized_party_rejected"},
                )
                return None

        email = payload.get("email")
        if not isinstance(email, str) or not email.strip():
            email = None

        display_name = payload.get("name")
        if not isinstance(display_name, str) or not display_name.strip():
            display_name = payload.get("full_name")
        if not isinstance(display_name, str) or not display_name.strip():
            display_name = None

        email_verified_claim = payload.get("email_verified")
        email_verified = email_verified_claim is True or (
            isinstance(email_verified_claim, str)
            and email_verified_claim.strip().lower() == "true"
        )

        return ExternalIdentityClaims(
            provider="clerk",
            subject=subject.strip(),
            email=email.strip() if email else None,
            display_name=display_name.strip() if display_name else None,
            email_verified=email_verified,
        )


@lru_cache(maxsize=1)
def get_identity_provider() -> IdentityProvider:
    """Return the configured identity adapter.

    Clerk is used when issuer and JWKS are configured. Otherwise the
    unconfigured provider rejects every protected request. Production settings
    validation prevents the app from starting without Clerk configured.
    """

    settings = get_settings()
    if not settings.clerk_enabled:
        return UnconfiguredIdentityProvider()

    return ClerkIdentityProvider(
        issuer=settings.clerk_issuer,
        jwks_url=settings.clerk_jwks_url,
        authorized_parties=settings.clerk_authorized_party_list,
        audience=settings.clerk_audience_value,
        cache_seconds=settings.clerk_jwks_cache_seconds,
        timeout_seconds=settings.clerk_jwks_timeout_seconds,
    )
