import type { Conversation, ReplyClassification } from "@/lib/conversation-types";
import type { CampaignDetail, CampaignRecipient } from "@/lib/outreach-types";
import type { SenderAccount } from "@/lib/sender-account-types";

import type { DemoStoreState } from "./demo-api";
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsRange,
  type AnalyticsRange,
  type AnalyticsRangeKey,
} from "./platform-analytics";
import type { PlatformAdminNote } from "./platform-admin-data";
import {
  type PlatformAdminAuditEvent,
  type PlatformOperationalEvent,
  type PlatformSenderReview,
} from "./platform-a4-data";
import { timestampInRange } from "./platform-usage";

export const OUTREACH_RANGE_OPTIONS = ANALYTICS_RANGE_OPTIONS;
export type OutreachRangeKey = AnalyticsRangeKey;
export type OutreachRange = AnalyticsRange;
export const getOutreachRange = getAnalyticsRange;

export type SenderOperationalStatus =
  | "connected"
  | "not_connected"
  | "authentication_required"
  | "degraded"
  | "disabled";

export const SENDER_OPERATIONAL_LABELS: Record<SenderOperationalStatus, string> = {
  connected: "Connected",
  not_connected: "Not connected",
  authentication_required: "Authentication required",
  degraded: "Degraded",
  disabled: "Disabled",
};

export interface OutreachWorkspaceContext {
  workspaceId: string;
  workspaceName: string;
  platformUserId: string | null;
  adminWorkspaceId: string;
  ownerName: string;
  ownerEmail: string;
  customerHref: string | null;
  workspaceHref: string;
}

export function resolveWorkspaceContext(
  state: DemoStoreState,
  workspaceId: string
): OutreachWorkspaceContext {
  const demoWorkspace = state.workspaces.find((item) => item.id === workspaceId);
  const primaryDemoWorkspaceId = state.workspaces[0]?.id;
  const platformUser =
    state.platformAdmin.users.find((user) => user.workspaceId === workspaceId) ??
    (workspaceId === primaryDemoWorkspaceId
      ? state.platformAdmin.users.find(
          (user) => user.demoAccountId === "platform_user"
        )
      : undefined);
  return {
    workspaceId,
    workspaceName:
      demoWorkspace?.name ?? platformUser?.business.name ?? workspaceId,
    platformUserId: platformUser?.id ?? null,
    adminWorkspaceId: platformUser?.workspaceId ?? workspaceId,
    ownerName: platformUser?.name ?? "Not available",
    ownerEmail: platformUser?.email ?? "Not available",
    customerHref: platformUser
      ? `/super-admin/users?user=${platformUser.id}`
      : null,
    workspaceHref: platformUser
      ? `/super-admin/workspaces?workspace=${platformUser.workspaceId}`
      : "/super-admin/workspaces",
  };
}

function maxTimestamp(timestamps: (string | null | undefined)[]): string {
  const valid = timestamps.filter(
    (value): value is string => Boolean(value)
  );
  if (valid.length === 0) return "";
  return valid.reduce((latest, candidate) =>
    new Date(candidate).getTime() > new Date(latest).getTime()
      ? candidate
      : latest
  );
}

function recipientsFor(
  state: DemoStoreState,
  campaignId: string
): CampaignRecipient[] {
  return state.campaignRecipients[campaignId] ?? [];
}

const ACCEPTED_RECIPIENT_STATUSES = new Set(["sent", "replied", "opted_out"]);

export interface CampaignMonitorRow {
  campaign: CampaignDetail;
  workspace: OutreachWorkspaceContext;
  sender: SenderAccount | null;
  recipients: CampaignRecipient[];
  recipientCount: number;
  attemptedSends: number;
  acceptedSends: number;
  failedSends: number;
  blockedOrExcluded: number;
  pendingOrApproved: number;
  /** Not tracked in the demo store; SMTP acceptance is not confirmed delivery. */
  confirmedDeliveries: number | null;
  /** Not tracked in the demo store; no bounce receipts exist. */
  bounces: number | null;
  repliesRetrieved: number;
  positiveReplies: number;
  negativeReplies: number;
  classificationCount: number;
  failedOperations: number;
  openEventCount: number;
  createdAt: string;
  lastActivityAt: string;
}

export function getCampaignRows(state: DemoStoreState): CampaignMonitorRow[] {
  return state.campaigns.map((campaign) => {
    const recipients = recipientsFor(state, campaign.id);
    const accepted = recipients.filter((recipient) =>
      ACCEPTED_RECIPIENT_STATUSES.has(recipient.status)
    ).length;
    const failed = recipients.filter(
      (recipient) => recipient.status === "failed"
    ).length;
    const blocked = recipients.filter(
      (recipient) => recipient.status === "excluded"
    ).length;
    const pending = recipients.filter((recipient) =>
      ["pending_review", "approved", "queued"].includes(recipient.status)
    ).length;
    const conversations = state.conversations.filter(
      (conversation) => conversation.campaign_id === campaign.id
    );
    const classifications = conversations.flatMap(
      (conversation) => state.replyClassifications[conversation.id] ?? []
    );
    const positive = classifications.filter(
      (classification) => classification.category === "positive_interest"
    ).length;
    const negative = classifications.filter((classification) =>
      ["negative_response", "unsubscribe", "complaint"].includes(
        classification.category
      )
    ).length;
    const events = state.platformAdmin.operationalEvents.filter(
      (event) => event.campaignId === campaign.id
    );
    const failedEvents = events.filter((event) =>
      ["campaign_execution", "send_failure", "delivery_failure"].includes(
        event.type
      )
    ).length;
    const sender =
      state.senderAccounts.find(
        (account) => account.id === campaign.sender_account_id
      ) ?? null;
    const lastActivityAt =
      maxTimestamp([
        campaign.updated_at,
        campaign.created_at,
        ...recipients.map((recipient) => recipient.updated_at),
        ...conversations.map((conversation) => conversation.last_message_at),
        ...events.map((event) => event.timestamp),
      ]) || campaign.created_at;
    return {
      campaign,
      workspace: resolveWorkspaceContext(state, campaign.workspace_id),
      sender,
      recipients,
      recipientCount: campaign.recipient_count || recipients.length,
      attemptedSends: accepted + failed,
      acceptedSends: accepted,
      failedSends: failed,
      blockedOrExcluded: blocked,
      pendingOrApproved: pending,
      confirmedDeliveries: null,
      bounces: null,
      repliesRetrieved: conversations.filter(
        (conversation) => conversation.last_inbound_at !== null
      ).length,
      positiveReplies: positive,
      negativeReplies: negative,
      classificationCount: classifications.length,
      failedOperations: failed + failedEvents,
      openEventCount: events.filter((event) => event.status === "open").length,
      createdAt: campaign.created_at,
      lastActivityAt,
    };
  });
}

export function filterCampaignRowsByRange(
  rows: CampaignMonitorRow[],
  range: OutreachRange
): CampaignMonitorRow[] {
  return rows.filter((row) =>
    timestampInRange(row.createdAt, range.from, range.to)
  );
}

export interface OutreachSummary {
  totalCampaigns: number;
  activeCampaigns: number;
  completedCampaigns: number;
  pausedCampaigns: number;
  /** Campaign model has no failed status; shown as not tracked. */
  failedCampaigns: number | null;
  totalEmailsAttempted: number;
  smtpAcceptedSends: number;
  /** Delivery confirmations are not tracked in the demo store. */
  deliveryConfirmations: number | null;
  /** Bounce receipts are not tracked in the demo store. */
  bouncedEmails: number | null;
  repliesRetrieved: number;
  failedSendingOperations: number;
  openOperationalEvents: number;
  failedRecipientRecords: number;
}

export function computeOutreachSummary(
  state: DemoStoreState,
  range: OutreachRange
): OutreachSummary {
  const rows = filterCampaignRowsByRange(getCampaignRows(state), range);
  const events = state.platformAdmin.operationalEvents.filter((event) =>
    timestampInRange(event.timestamp, range.from, range.to)
  );
  const failedEvents = events.filter((event) =>
    ["send_failure", "authentication_error", "campaign_execution", "delivery_failure"].includes(
      event.type
    )
  ).length;
  const failedRecipientRecords = rows.reduce(
    (sum, row) => sum + row.failedSends,
    0
  );
  return {
    totalCampaigns: rows.length,
    activeCampaigns: rows.filter((row) => row.campaign.status === "active")
      .length,
    completedCampaigns: rows.filter(
      (row) => row.campaign.status === "completed"
    ).length,
    pausedCampaigns: rows.filter((row) => row.campaign.status === "paused")
      .length,
    failedCampaigns: null,
    totalEmailsAttempted: rows.reduce(
      (sum, row) => sum + row.attemptedSends,
      0
    ),
    smtpAcceptedSends: rows.reduce((sum, row) => sum + row.acceptedSends, 0),
    deliveryConfirmations: null,
    bouncedEmails: null,
    repliesRetrieved: rows.reduce((sum, row) => sum + row.repliesRetrieved, 0),
    failedSendingOperations: failedRecipientRecords + failedEvents,
    openOperationalEvents: events.filter((event) => event.status === "open")
      .length,
    failedRecipientRecords,
  };
}

export function getSenderOperationalStatus(
  account: SenderAccount
): SenderOperationalStatus {
  if (account.account_status === "suspended") return "disabled";
  if (account.connection_status === "connected") return "connected";
  if (account.connection_status === "failed") {
    return account.last_failure_category === "authentication_failure"
      ? "authentication_required"
      : "degraded";
  }
  return "not_connected";
}

export interface SenderMonitorRow {
  account: SenderAccount;
  workspace: OutreachWorkspaceContext;
  operationalStatus: SenderOperationalStatus;
  review: PlatformSenderReview | null;
  campaignCount: number;
  lastSendActivityAt: string | null;
  failedSendCount: number;
  openEventCount: number;
}

export function getSenderRows(state: DemoStoreState): SenderMonitorRow[] {
  return state.senderAccounts.map((account) => {
    const campaigns = state.campaigns.filter(
      (campaign) => campaign.sender_account_id === account.id
    );
    const campaignIds = new Set(campaigns.map((campaign) => campaign.id));
    const recipients = Object.entries(state.campaignRecipients)
      .filter(([campaignId]) => campaignIds.has(campaignId))
      .flatMap(([, list]) => list);
    const lastSendActivityAt =
      maxTimestamp([
        ...recipients.map((recipient) => recipient.updated_at),
        ...campaigns.map((campaign) => campaign.updated_at),
        account.last_success_at,
      ]) || null;
    return {
      account,
      workspace: resolveWorkspaceContext(state, account.workspace_id),
      operationalStatus: getSenderOperationalStatus(account),
      review: state.platformAdmin.senderReviews[account.id] ?? null,
      campaignCount: campaigns.length,
      lastSendActivityAt,
      failedSendCount: recipients.filter(
        (recipient) => recipient.status === "failed"
      ).length,
      openEventCount: state.platformAdmin.operationalEvents.filter(
        (event) =>
          event.senderAccountId === account.id && event.status === "open"
      ).length,
    };
  });
}

export interface OperationalEventRow {
  event: PlatformOperationalEvent;
  workspace: OutreachWorkspaceContext;
  campaignName: string | null;
  senderName: string | null;
}

export function getOperationalEventRows(
  state: DemoStoreState
): OperationalEventRow[] {
  return state.platformAdmin.operationalEvents
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((event) => ({
      event,
      workspace: resolveWorkspaceContext(state, event.workspaceId),
      campaignName:
        state.campaigns.find((campaign) => campaign.id === event.campaignId)
          ?.name ?? null,
      senderName:
        state.senderAccounts.find(
          (account) => account.id === event.senderAccountId
        )?.name ?? null,
    }));
}

export interface CampaignReplyActivity {
  conversation: Conversation;
  classifications: ReplyClassification[];
}

export function getCampaignReplyActivity(
  state: DemoStoreState,
  campaignId: string
): CampaignReplyActivity[] {
  return state.conversations
    .filter((conversation) => conversation.campaign_id === campaignId)
    .map((conversation) => ({
      conversation,
      classifications: state.replyClassifications[conversation.id] ?? [],
    }));
}

export function getCampaignEvents(
  state: DemoStoreState,
  campaignId: string
): PlatformOperationalEvent[] {
  return state.platformAdmin.operationalEvents
    .filter((event) => event.campaignId === campaignId)
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getSenderEvents(
  state: DemoStoreState,
  senderId: string
): PlatformOperationalEvent[] {
  return state.platformAdmin.operationalEvents
    .filter((event) => event.senderAccountId === senderId)
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getCampaignNotes(
  state: DemoStoreState,
  campaignId: string
): PlatformAdminNote[] {
  return state.platformAdmin.campaignNotes[campaignId] ?? [];
}

export function getSenderNotes(
  state: DemoStoreState,
  senderId: string
): PlatformAdminNote[] {
  return state.platformAdmin.senderNotes[senderId] ?? [];
}

export function getAuditEntries(
  state: DemoStoreState,
  kind: PlatformAdminAuditEvent["kind"],
  targetId: string
): PlatformAdminAuditEvent[] {
  return state.platformAdmin.auditLog
    .filter((entry) => entry.kind === kind && entry.targetId === targetId)
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}
