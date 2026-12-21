import type { WorkspaceRole } from "@/lib/api-types";
import permissionContract from "../../shared/permission-contract.json";

// shared/permission-contract.json is validated against the backend matrix by
// backend/tests/test_permission_contract.py. The backend remains authoritative.
const contract = permissionContract as {
  roles: Record<WorkspaceRole, string[]>;
};

function rolesWith(permission: string): ReadonlySet<WorkspaceRole> {
  const roles = new Set<WorkspaceRole>();
  for (const [role, permissions] of Object.entries(contract.roles)) {
    if (permissions.includes(permission)) {
      roles.add(role as WorkspaceRole);
    }
  }
  return roles;
}

const ORGANISATION_MANAGE_ROLES = rolesWith("organisations:manage");
const CONTACT_MANAGE_ROLES = rolesWith("contacts:manage");
const LEAD_MANAGE_ROLES = rolesWith("leads:manage");
const SOURCE_READ_ROLES = rolesWith("sources:read");
const CAMPAIGN_READ_ROLES = rolesWith("campaigns:read");
const CAMPAIGN_MANAGE_ROLES = rolesWith("campaigns:manage");
const CAMPAIGN_APPROVE_ROLES = rolesWith("campaigns:approve");
const SENDER_READ_ROLES = rolesWith("sender_accounts:read");
const SENDER_MANAGE_ROLES = rolesWith("sender_accounts:manage");
const SENDER_TEST_ROLES = rolesWith("sender_accounts:test");
const MAILBOX_READ_ROLES = rolesWith("mailbox_accounts:read");
const MAILBOX_MANAGE_ROLES = rolesWith("mailbox_accounts:manage");
const MAILBOX_TEST_ROLES = rolesWith("mailbox_accounts:test");
const INBOUND_READ_ROLES = rolesWith("inbound_messages:read");
const INBOUND_RETRIEVE_ROLES = rolesWith("inbound_messages:retrieve");
const CAMPAIGN_ACTIVATE_ROLES = rolesWith("campaigns:activate");
const CAMPAIGN_PAUSE_ROLES = rolesWith("campaigns:pause");
const CAMPAIGN_RESUME_ROLES = rolesWith("campaigns:resume");
const CAMPAIGN_CANCEL_ROLES = rolesWith("campaigns:cancel");
const DELIVERY_READ_ROLES = rolesWith("deliveries:read");
const DELIVERY_MANAGE_ROLES = rolesWith("deliveries:manage");
const CONVERSATION_READ_ROLES = rolesWith("conversations:read");
const CONVERSATION_MANAGE_ROLES = rolesWith("conversations:manage");
const WORKFLOW_READ_ROLES = rolesWith("workflows:read");
const WORKFLOW_MANAGE_ROLES = rolesWith("workflows:manage");
const WORKFLOW_APPROVE_ROLES = rolesWith("workflows:approve");
const WORKFLOW_EXECUTE_ROLES = rolesWith("workflows:execute");
const OPPORTUNITY_READ_ROLES = rolesWith("opportunities:read");
const OPPORTUNITY_MANAGE_ROLES = rolesWith("opportunities:manage");
const OPPORTUNITY_QUALIFY_ROLES = rolesWith("opportunities:qualify");
const OPPORTUNITY_CLOSE_ROLES = rolesWith("opportunities:close");
const PREDICTION_READ_ROLES = rolesWith("predictions:read");
const PREDICTION_GENERATE_ROLES = rolesWith("predictions:generate");

export function canManageOrganisations(role: WorkspaceRole | null | undefined): boolean { return role ? ORGANISATION_MANAGE_ROLES.has(role) : false; }
export function canManageContacts(role: WorkspaceRole | null | undefined): boolean { return role ? CONTACT_MANAGE_ROLES.has(role) : false; }
export function canManageLeads(role: WorkspaceRole | null | undefined): boolean { return role ? LEAD_MANAGE_ROLES.has(role) : false; }
export function canReadSources(role: WorkspaceRole | null | undefined): boolean { return role ? SOURCE_READ_ROLES.has(role) : false; }
export function canReadCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_READ_ROLES.has(role) : false; }
export function canManageCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_MANAGE_ROLES.has(role) : false; }
export function canApproveCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_APPROVE_ROLES.has(role) : false; }
export function canReadSenderAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? SENDER_READ_ROLES.has(role) : false; }
export function canManageSenderAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? SENDER_MANAGE_ROLES.has(role) : false; }
export function canTestSenderAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? SENDER_TEST_ROLES.has(role) : false; }
export function canReadMailboxAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? MAILBOX_READ_ROLES.has(role) : false; }
export function canManageMailboxAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? MAILBOX_MANAGE_ROLES.has(role) : false; }
export function canTestMailboxAccounts(role: WorkspaceRole | null | undefined): boolean { return role ? MAILBOX_TEST_ROLES.has(role) : false; }
export function canReadInboundMessages(role: WorkspaceRole | null | undefined): boolean { return role ? INBOUND_READ_ROLES.has(role) : false; }
export function canRetrieveInboundMessages(role: WorkspaceRole | null | undefined): boolean { return role ? INBOUND_RETRIEVE_ROLES.has(role) : false; }
export function canActivateCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_ACTIVATE_ROLES.has(role) : false; }
export function canPauseCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_PAUSE_ROLES.has(role) : false; }
export function canResumeCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_RESUME_ROLES.has(role) : false; }
export function canCancelCampaigns(role: WorkspaceRole | null | undefined): boolean { return role ? CAMPAIGN_CANCEL_ROLES.has(role) : false; }
export function canReadDeliveries(role: WorkspaceRole | null | undefined): boolean { return role ? DELIVERY_READ_ROLES.has(role) : false; }
export function canManageDeliveries(role: WorkspaceRole | null | undefined): boolean { return role ? DELIVERY_MANAGE_ROLES.has(role) : false; }
export function canReadConversations(role: WorkspaceRole | null | undefined): boolean { return role ? CONVERSATION_READ_ROLES.has(role) : false; }
export function canManageConversations(role: WorkspaceRole | null | undefined): boolean { return role ? CONVERSATION_MANAGE_ROLES.has(role) : false; }
export function canReadWorkflows(role: WorkspaceRole | null | undefined): boolean { return role ? WORKFLOW_READ_ROLES.has(role) : false; }
export function canManageWorkflows(role: WorkspaceRole | null | undefined): boolean { return role ? WORKFLOW_MANAGE_ROLES.has(role) : false; }
export function canApproveWorkflows(role: WorkspaceRole | null | undefined): boolean { return role ? WORKFLOW_APPROVE_ROLES.has(role) : false; }
export function canExecuteWorkflows(role: WorkspaceRole | null | undefined): boolean { return role ? WORKFLOW_EXECUTE_ROLES.has(role) : false; }
export function canReadOpportunities(role: WorkspaceRole | null | undefined): boolean { return role ? OPPORTUNITY_READ_ROLES.has(role) : false; }
export function canManageOpportunities(role: WorkspaceRole | null | undefined): boolean { return role ? OPPORTUNITY_MANAGE_ROLES.has(role) : false; }
export function canQualifyOpportunities(role: WorkspaceRole | null | undefined): boolean { return role ? OPPORTUNITY_QUALIFY_ROLES.has(role) : false; }
export function canCloseOpportunities(role: WorkspaceRole | null | undefined): boolean { return role ? OPPORTUNITY_CLOSE_ROLES.has(role) : false; }
export function canReadPredictions(role: WorkspaceRole | null | undefined): boolean { return role ? PREDICTION_READ_ROLES.has(role) : false; }
export function canGeneratePredictions(role: WorkspaceRole | null | undefined): boolean { return role ? PREDICTION_GENERATE_ROLES.has(role) : false; }
