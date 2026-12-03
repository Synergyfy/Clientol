import logging
import uuid
from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth.permissions import (
    Permission,
    is_workspace_owner,
    role_has_permission,
)
from app.auth.provider import IdentityProvider, get_identity_provider
from app.db.session import get_db
from app.models.enums import UserStatus
from app.models.user import User
from app.models.workspace import Workspace, WorkspaceMembership
from app.services.errors import IdentityProvisioningError
from app.services.identity import (
    provision_user_from_claims,
    resolve_user_from_claims,
    touch_last_login,
)
from app.services.workspace import get_workspace_access as resolve_workspace_access

logger = logging.getLogger(__name__)

_UNAUTHENTICATED = "Authentication required"
_INACTIVE_ACCOUNT = "Account is not active"
_WORKSPACE_NOT_FOUND = "Workspace not found"
_INSUFFICIENT_PERMISSIONS = "Insufficient permissions"

_UNAUTHENTICATED_HEADERS = {"WWW-Authenticate": "Bearer"}


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user: User


@dataclass(frozen=True)
class WorkspaceAccess:
    workspace: Workspace
    membership: WorkspaceMembership


def get_current_principal(
    request: Request,
    db: Session = Depends(get_db),
    provider: IdentityProvider = Depends(get_identity_provider),
) -> AuthenticatedPrincipal:
    """Resolve an internal principal from provider-validated claims.

    The provider is the only source of identity. Client-supplied user IDs,
    emails, roles and membership claims are never accepted.
    """

    claims = provider.authenticate(request)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=_UNAUTHENTICATED,
            headers=_UNAUTHENTICATED_HEADERS,
        )

    user = resolve_user_from_claims(db, claims)
    if user is None:
        try:
            user = provision_user_from_claims(db, claims)
        except IdentityProvisioningError as exc:
            logger.warning(
                "Identity provisioning rejected",
                extra={
                    "event": "identity_provisioning_rejected",
                    "error_type": type(exc).__name__,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=_UNAUTHENTICATED,
                headers=_UNAUTHENTICATED_HEADERS,
            ) from exc

    if user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=_INACTIVE_ACCOUNT,
        )

    touch_last_login(db, user)
    return AuthenticatedPrincipal(user=user)


def get_current_user(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> User:
    return principal.user


def get_workspace_access(
    workspace_id: uuid.UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> WorkspaceAccess:
    """Resolve workspace access from authenticated identity and membership."""

    access = resolve_workspace_access(
        db,
        user_id=principal.user.id,
        workspace_id=workspace_id,
    )
    if access is None:
        # A non-member, suspended membership and suspended workspace all look
        # identical to avoid revealing workspace existence.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=_WORKSPACE_NOT_FOUND,
        )

    workspace, membership = access
    return WorkspaceAccess(workspace=workspace, membership=membership)


def require_workspace_permission(
    permission: Permission,
) -> Callable[..., WorkspaceAccess]:
    def dependency(
        access: WorkspaceAccess = Depends(get_workspace_access),
    ) -> WorkspaceAccess:
        if not role_has_permission(access.membership.role, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=_INSUFFICIENT_PERMISSIONS,
            )
        return access

    return dependency


def require_workspace_owner(
    access: WorkspaceAccess = Depends(get_workspace_access),
) -> WorkspaceAccess:
    if not is_workspace_owner(access.membership):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=_INSUFFICIENT_PERMISSIONS,
        )
    return access
