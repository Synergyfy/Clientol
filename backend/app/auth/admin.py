from dataclasses import dataclass

from fastapi import Depends, HTTPException, status

from app.auth.dependencies import AuthenticatedPrincipal, get_current_principal
from app.core.config import get_settings


@dataclass(frozen=True)
class PlatformAdminPrincipal:
    principal: AuthenticatedPrincipal

    @property
    def user(self):
        return self.principal.user


def require_platform_admin(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> PlatformAdminPrincipal:
    """Authorise an internal Platform Admin API request.

    Admin APIs fail closed unless the verified Clerk account email is listed in
    ``PLATFORM_ADMIN_EMAILS``. Client-supplied roles or headers are never used.
    """

    settings = get_settings()
    allowed = settings.platform_admin_email_set
    email = (principal.user.email or "").strip().lower()
    if not allowed or not email or email not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform administrator access required",
        )
    return PlatformAdminPrincipal(principal=principal)
