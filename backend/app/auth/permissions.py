from enum import Enum
from typing import TYPE_CHECKING

from app.models.enums import WorkspaceRole

if TYPE_CHECKING:
    from app.models.workspace import WorkspaceMembership


class Permission(str, Enum):
    WORKSPACE_READ = "workspace:read"
    WORKSPACE_UPDATE = "workspace:update"
    WORKSPACE_DELETE = "workspace:delete"
    WORKSPACE_TRANSFER_OWNERSHIP = "workspace:transfer_ownership"

    MEMBERS_READ = "members:read"
    MEMBERS_INVITE = "members:invite"
    MEMBERS_UPDATE_ROLE = "members:update_role"
    MEMBERS_SUSPEND = "members:suspend"

    BUSINESS_PROFILE_READ = "business_profile:read"
    BUSINESS_PROFILE_MANAGE = "business_profile:manage"

    SERVICES_READ = "services:read"
    SERVICES_MANAGE = "services:manage"

    ICP_READ = "icp:read"
    ICP_MANAGE = "icp:manage"

    ORGANISATIONS_READ = "organisations:read"
    ORGANISATIONS_MANAGE = "organisations:manage"

    CONTACTS_READ = "contacts:read"
    CONTACTS_MANAGE = "contacts:manage"

    SOURCES_READ = "sources:read"
    SOURCES_MANAGE = "sources:manage"

    LEADS_READ = "leads:read"
    LEADS_MANAGE = "leads:manage"
    LEADS_QUALIFY = "leads:qualify"

    CAMPAIGNS_READ = "campaigns:read"
    CAMPAIGNS_MANAGE = "campaigns:manage"

    PROSPECTS_READ = "prospects:read"
    PROSPECTS_MANAGE = "prospects:manage"

    CONVERSATIONS_READ = "conversations:read"
    CONVERSATIONS_MANAGE = "conversations:manage"

    OPPORTUNITIES_READ = "opportunities:read"
    OPPORTUNITIES_MANAGE = "opportunities:manage"

    ANALYTICS_READ = "analytics:read"
    AUDIT_READ = "audit:read"


ALL_PERMISSIONS = frozenset(Permission)

_ADMIN_PERMISSIONS = ALL_PERMISSIONS - {
    Permission.WORKSPACE_DELETE,
    Permission.WORKSPACE_TRANSFER_OWNERSHIP,
}

_CAMPAIGN_MANAGER_PERMISSIONS = frozenset(
    {
        Permission.WORKSPACE_READ,
        Permission.BUSINESS_PROFILE_READ,
        Permission.SERVICES_READ,
        Permission.ICP_READ,
        Permission.CAMPAIGNS_READ,
        Permission.CAMPAIGNS_MANAGE,
        Permission.ORGANISATIONS_READ,
        Permission.CONTACTS_READ,
        Permission.SOURCES_READ,
        Permission.LEADS_READ,
        Permission.LEADS_MANAGE,
        Permission.LEADS_QUALIFY,
        Permission.PROSPECTS_READ,
        Permission.CONVERSATIONS_READ,
        Permission.OPPORTUNITIES_READ,
        Permission.ANALYTICS_READ,
    }
)

_SALES_REPRESENTATIVE_PERMISSIONS = frozenset(
    {
        Permission.WORKSPACE_READ,
        Permission.BUSINESS_PROFILE_READ,
        Permission.SERVICES_READ,
        Permission.ICP_READ,
        Permission.CAMPAIGNS_READ,
        Permission.ORGANISATIONS_READ,
        Permission.ORGANISATIONS_MANAGE,
        Permission.CONTACTS_READ,
        Permission.CONTACTS_MANAGE,
        Permission.SOURCES_READ,
        Permission.LEADS_READ,
        Permission.LEADS_MANAGE,
        Permission.LEADS_QUALIFY,
        Permission.PROSPECTS_READ,
        Permission.PROSPECTS_MANAGE,
        Permission.CONVERSATIONS_READ,
        Permission.CONVERSATIONS_MANAGE,
        Permission.OPPORTUNITIES_READ,
        Permission.OPPORTUNITIES_MANAGE,
        Permission.ANALYTICS_READ,
    }
)

_ANALYST_PERMISSIONS = frozenset(
    {
        Permission.WORKSPACE_READ,
        Permission.BUSINESS_PROFILE_READ,
        Permission.SERVICES_READ,
        Permission.ICP_READ,
        Permission.CAMPAIGNS_READ,
        Permission.ORGANISATIONS_READ,
        Permission.CONTACTS_READ,
        Permission.SOURCES_READ,
        Permission.LEADS_READ,
        Permission.PROSPECTS_READ,
        Permission.CONVERSATIONS_READ,
        Permission.OPPORTUNITIES_READ,
        Permission.ANALYTICS_READ,
    }
)

_VIEWER_PERMISSIONS = frozenset(
    {
        Permission.WORKSPACE_READ,
        Permission.BUSINESS_PROFILE_READ,
        Permission.SERVICES_READ,
        Permission.ANALYTICS_READ,
    }
)

# Central permission matrix. Extend this mapping rather than adding role checks
# to endpoint code.
ROLE_PERMISSIONS: dict[WorkspaceRole, frozenset[Permission]] = {
    WorkspaceRole.OWNER: ALL_PERMISSIONS,
    WorkspaceRole.ADMIN: frozenset(_ADMIN_PERMISSIONS),
    WorkspaceRole.CAMPAIGN_MANAGER: _CAMPAIGN_MANAGER_PERMISSIONS,
    WorkspaceRole.SALES_REPRESENTATIVE: _SALES_REPRESENTATIVE_PERMISSIONS,
    WorkspaceRole.ANALYST: _ANALYST_PERMISSIONS,
    WorkspaceRole.VIEWER: _VIEWER_PERMISSIONS,
}


def permissions_for_role(role: WorkspaceRole) -> frozenset[Permission]:
    return ROLE_PERMISSIONS.get(role, frozenset())


def role_has_permission(role: WorkspaceRole, permission: Permission) -> bool:
    return permission in permissions_for_role(role)


def is_workspace_owner(membership: "WorkspaceMembership") -> bool:
    return membership.role == WorkspaceRole.OWNER
