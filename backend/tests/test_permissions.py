from types import SimpleNamespace

from app.auth.permissions import (
    ALL_PERMISSIONS,
    Permission,
    is_workspace_owner,
    permissions_for_role,
    role_has_permission,
)
from app.models.enums import WorkspaceRole


def test_owner_has_full_control():
    assert permissions_for_role(WorkspaceRole.OWNER) == ALL_PERMISSIONS
    assert is_workspace_owner(SimpleNamespace(role=WorkspaceRole.OWNER))


def test_admin_excludes_owner_only_operations():
    permissions = permissions_for_role(WorkspaceRole.ADMIN)

    assert Permission.WORKSPACE_UPDATE in permissions
    assert Permission.MEMBERS_UPDATE_ROLE in permissions
    assert Permission.WORKSPACE_DELETE not in permissions
    assert Permission.WORKSPACE_TRANSFER_OWNERSHIP not in permissions


def test_campaign_manager_permissions():
    assert role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.CAMPAIGNS_MANAGE
    )
    assert not role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.MEMBERS_READ
    )
    assert not role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.CAMPAIGNS_APPROVE
    )
    assert role_has_permission(
        WorkspaceRole.OWNER, Permission.CAMPAIGNS_APPROVE
    )
    assert role_has_permission(
        WorkspaceRole.ADMIN, Permission.CAMPAIGNS_APPROVE
    )
    assert role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.SENDER_ACCOUNTS_READ
    )
    assert role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.SENDER_ACCOUNTS_TEST
    )
    assert not role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.SENDER_ACCOUNTS_MANAGE
    )
    assert not role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.SENDER_ACCOUNTS_READ
    )
    assert role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.MAILBOX_ACCOUNTS_READ
    )
    assert role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.MAILBOX_ACCOUNTS_TEST
    )
    assert not role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.MAILBOX_ACCOUNTS_MANAGE
    )
    assert not role_has_permission(
        WorkspaceRole.CAMPAIGN_MANAGER, Permission.INBOUND_MESSAGES_RETRIEVE
    )
    assert role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.INBOUND_MESSAGES_READ
    )
    assert not role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.INBOUND_MESSAGES_RETRIEVE
    )


def test_sales_representative_permissions():
    assert role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.PROSPECTS_MANAGE
    )
    assert role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.CONVERSATIONS_MANAGE
    )
    assert not role_has_permission(
        WorkspaceRole.SALES_REPRESENTATIVE, Permission.MEMBERS_SUSPEND
    )


def test_analyst_is_read_only():
    permissions = permissions_for_role(WorkspaceRole.ANALYST)

    assert Permission.ANALYTICS_READ in permissions
    assert Permission.PROSPECTS_READ in permissions
    assert Permission.PROSPECTS_MANAGE not in permissions
    assert Permission.CAMPAIGNS_MANAGE not in permissions


def test_viewer_is_restricted():
    permissions = permissions_for_role(WorkspaceRole.VIEWER)

    assert permissions == {
        Permission.WORKSPACE_READ,
        Permission.BUSINESS_PROFILE_READ,
        Permission.SERVICES_READ,
        Permission.ANALYTICS_READ,
    }
    assert not is_workspace_owner(SimpleNamespace(role=WorkspaceRole.VIEWER))
