import type {
  CampaignExecutionStatus,
  DeliveryAttemptStatus,
} from "./delivery-types";
import type {
  CampaignRecipient,
  CampaignRecipientStatus,
  CampaignStatus,
} from "./outreach-types";

export const CAMPAIGN_STATUS_STYLES: Record<CampaignStatus, string> = {
  draft: "bg-surface-container-high text-on-surface-variant",
  in_review: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  approved: "bg-secondary-container text-on-secondary-container",
  scheduled: "bg-secondary-fixed/50 text-on-secondary-fixed-variant",
  active: "bg-primary text-on-primary",
  paused: "bg-error-container/30 text-error",
  completed: "bg-surface-container-high text-on-surface-variant",
  cancelled: "bg-error-container/40 text-error",
};

export const RECIPIENT_STATUS_STYLES: Record<
  CampaignRecipientStatus,
  string
> = {
  pending_review: "bg-amber-50 text-amber-800",
  approved: "bg-secondary-container text-on-secondary-container",
  excluded: "bg-error-container/40 text-error",
  queued: "bg-surface-container-high text-on-surface-variant",
  sent: "bg-primary-fixed/50 text-on-primary-fixed-variant",
  failed: "bg-error-container/40 text-error",
  replied: "bg-secondary text-on-secondary",
  opted_out: "bg-error-container/30 text-error",
};

export const EXECUTION_STATUS_STYLES: Record<
  CampaignExecutionStatus,
  string
> = {
  active: "bg-primary text-on-primary",
  paused: "bg-error-container/30 text-error",
  completed: "bg-secondary-container text-on-secondary-container",
  cancelled: "bg-error-container/40 text-error",
  failed: "bg-error-container/40 text-error",
};

export const ATTEMPT_STATUS_STYLES: Record<DeliveryAttemptStatus, string> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  sending: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  accepted: "bg-secondary-container text-on-secondary-container",
  retry_scheduled: "bg-amber-50 text-amber-800",
  failed: "bg-error-container/40 text-error",
  blocked: "bg-error-container/30 text-error",
  uncertain: "bg-amber-50 text-amber-900",
  cancelled: "bg-surface-container-high text-on-surface-variant",
};

export function campaignStatusLabel(status: CampaignStatus): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "in_review":
      return "In review";
    case "approved":
      return "Approved";
    case "scheduled":
      return "Scheduled";
    case "active":
      return "Active";
    case "paused":
      return "Paused";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
  }
}

export function recipientStatusLabel(status: CampaignRecipientStatus): string {
  switch (status) {
    case "pending_review":
      return "Needs review";
    case "approved":
      return "Approved";
    case "excluded":
      return "Excluded";
    case "queued":
      return "Queued";
    case "sent":
      return "Accepted by sending service";
    case "failed":
      return "Failed";
    case "replied":
      return "Replied";
    case "opted_out":
      return "Opted out";
  }
}

export function executionStatusLabel(status: CampaignExecutionStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "paused":
      return "Paused";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    case "failed":
      return "Failed";
  }
}

export function attemptStatusLabel(status: DeliveryAttemptStatus): string {
  switch (status) {
    case "pending":
      return "Queued";
    case "sending":
      return "Sending";
    case "accepted":
      return "Accepted (not delivered)";
    case "retry_scheduled":
      return "Retry scheduled";
    case "failed":
      return "Failed";
    case "blocked":
      return "Blocked";
    case "uncertain":
      return "Uncertain — review";
    case "cancelled":
      return "Cancelled";
  }
}

export function formatOutreachDateTime(
  value: string | null | undefined
): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function formatOutreachDate(value: string | null | undefined): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

export function isCampaignEditableStatus(status: CampaignStatus): boolean {
  return status === "draft" || status === "in_review" || status === "approved";
}

export function isCampaignTerminalStatus(status: CampaignStatus): boolean {
  return status === "completed" || status === "cancelled";
}

export interface RecipientCounts {
  total: number;
  approved: number;
  pendingReview: number;
  excluded: number;
  queued: number;
  sent: number;
  replied: number;
  failed: number;
  optedOut: number;
}

export function countCampaignRecipients(
  recipients: CampaignRecipient[]
): RecipientCounts {
  return {
    total: recipients.length,
    approved: recipients.filter((item) => item.status === "approved").length,
    pendingReview: recipients.filter((item) => item.status === "pending_review")
      .length,
    excluded: recipients.filter((item) => item.status === "excluded").length,
    queued: recipients.filter((item) => item.status === "queued").length,
    sent: recipients.filter((item) => item.status === "sent").length,
    replied: recipients.filter((item) => item.status === "replied").length,
    failed: recipients.filter((item) => item.status === "failed").length,
    optedOut: recipients.filter((item) => item.status === "opted_out").length,
  };
}
