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
    CAMPAIGNS_APPROVE = "campaigns:approve"
    CAMPAIGNS_ACTIVATE = "campaigns:activate"
    CAMPAIGNS_PAUSE = "campaigns:pause"
    CAMPAIGNS_RESUME = "campaigns:resume"
    CAMPAIGNS_CANCEL = "campaigns:cancel"

    DELIVERIES_READ = "deliveries:read"
    DELIVERIES_MANAGE = "deliveries:manage"

    SENDER_ACCOUNTS_READ = "sender_accounts:read"
    SENDER_ACCOUNTS_MANAGE = "sender_accounts:manage"
    SENDER_ACCOUNTS_TEST = "sender_accounts:test"

    MAILBOX_ACCOUNTS_READ = "mailbox_accounts:read"
    MAILBOX_ACCOUNTS_MANAGE = "mailbox_accounts:manage"
    MAILBOX_ACCOUNTS_TEST = "mailbox_accounts:test"
    INBOUND_MESSAGES_READ = "inbound_messages:read"
    INBOUND_MESSAGES_RETRIEVE = "inbound_messages:retrieve"

    PROSPECTS_READ = "prospects:read"
    PROSPECTS_MANAGE = "prospects:manage"

    CONVERSATIONS_READ = "conversations:read"
    CONVERSATIONS_MANAGE = "conversations:manage"

    OPPORTUNITIES_READ = "opportunities:read"
    OPPORTUNITIES_MANAGE = "opportunities:manage"
    OPPORTUNITIES_QUALIFY = "opportunities:qualify"
    OPPORTUNITIES_CLOSE = "opportunities:close"

    PREDICTIONS_READ = "predictions:read"
    PREDICTIONS_GENERATE = "predictions:generate"

    ANALYTICS_READ = "analytics:read"
    AUDIT_READ = "audit:read"

    WORKFLOWS_READ = "workflows:read"
    WORKFLOWS_MANAGE = "workflows:manage"
    WORKFLOWS_APPROVE = "workflows:approve"
    WORKFLOWS_EXECUTE = "workflows:execute"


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
        Permission.CAMPAIGNS_ACTIVATE,
        Permission.CAMPAIGNS_PAUSE,
        Permission.CAMPAIGNS_RESUME,
        Permission.CAMPAIGNS_CANCEL,
        Permission.DELIVERIES_READ,
        Permission.SENDER_ACCOUNTS_READ,
        Permission.SENDER_ACCOUNTS_TEST,
        Permission.MAILBOX_ACCOUNTS_READ,
        Permission.MAILBOX_ACCOUNTS_TEST,
        Permission.INBOUND_MESSAGES_READ,
        Permission.ORGANISATIONS_READ,
        Permission.CONTACTS_READ,
        Permission.SOURCES_READ,
        Permission.LEADS_READ,
        Permission.LEADS_MANAGE,
        Permission.LEADS_QUALIFY,
        Permission.PROSPECTS_READ,
        Permission.CONVERSATIONS_READ,
        Permission.OPPORTUNITIES_READ,
        Permission.PREDICTIONS_READ,
        Permission.PREDICTIONS_GENERATE,
        Permission.ANALYTICS_READ,
        Permission.WORKFLOWS_READ,
        Permission.WORKFLOWS_MANAGE,
        Permission.WORKFLOWS_EXECUTE,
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
        Permission.INBOUND_MESSAGES_READ,
        Permission.DELIVERIES_READ,
        Permission.CONVERSATIONS_READ,
        Permission.CONVERSATIONS_MANAGE,
        Permission.OPPORTUNITIES_READ,
        Permission.OPPORTUNITIES_MANAGE,
        Permission.OPPORTUNITIES_QUALIFY,
        Permission.OPPORTUNITIES_CLOSE,
        Permission.PREDICTIONS_READ,
        Permission.PREDICTIONS_GENERATE,
        Permission.ANALYTICS_READ,
        Permission.WORKFLOWS_READ,
        Permission.WORKFLOWS_MANAGE,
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
        Permission.PREDICTIONS_READ,
        Permission.ANALYTICS_READ,
        Permission.DELIVERIES_READ,
        Permission.WORKFLOWS_READ,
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
