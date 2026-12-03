from dataclasses import dataclass
from typing import Protocol

from fastapi import Request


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
    """Default provider used until a managed OIDC/OAuth provider is selected.

    It never authenticates anyone. Protected endpoints therefore fail closed.
    """

    def authenticate(self, request: Request) -> ExternalIdentityClaims | None:
        return None


def get_identity_provider() -> IdentityProvider:
    """Dependency that will return the configured production adapter later.

    No provider has been approved yet. Do not add a permissive fallback here.
    """

    return UnconfiguredIdentityProvider()
