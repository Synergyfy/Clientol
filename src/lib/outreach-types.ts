import type { DeliveryAttemptStatus, DeliveryFailureCategory } from "@/lib/delivery-types";
import type { EmailVerificationStatus } from "@/lib/intelligence-types";

export type CampaignStatus =
  | "draft"
  | "in_review"
  | "approved"
  | "scheduled"
  | "active"
  | "paused"
  | "completed"
  | "cancelled";

export type CampaignRecipientStatus =
  | "pending_review"
  | "approved"
  | "excluded"
  | "queued"
  | "sent"
  | "failed"
  | "replied"
  | "opted_out";

export type CampaignApprovalStatus =
  | "approved"
  | "rejected"
  | "invalidated";

export type CampaignMessageFormat = "plain_text" | "html";
export type CampaignMessageStatus = "draft" | "ready";

export interface CampaignApproval {
  id: string;
  campaign_id: string;
  campaign_revision: number;
  sender_account_id: string | null;
  approver_membership_id: string | null;
  status: CampaignApprovalStatus;
  comment: string | null;
  decided_at: string;
  invalidated_at: string | null;
  created_at: string;
}

export interface Campaign {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  channel: "email";
  revision: number;
  sender_account_id: string | null;
  created_by_membership_id: string | null;
  updated_by_membership_id: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  paused_at: string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignDetail extends Campaign {
  recipient_count: number;
  approved_recipient_count: number;
  pending_recipient_count: number;
  excluded_recipient_count: number;
  message_draft_count: number;
  latest_approval: CampaignApproval | null;
}

export interface CampaignRecipient {
  id: string;
  campaign_id: string;
  workspace_id: string;
  contact_id: string;
  workspace_lead_id: string | null;
  email: string;
  recipient_name: string;
  organisation_name: string | null;
  email_verification_status: EmailVerificationStatus;
  consent_status: string;
  status: CampaignRecipientStatus;
  exclusion_reason: string | null;
  follow_up_blocked: boolean;
  follow_up_block_reason: string | null;
  follow_up_blocked_at: string | null;
  last_reply_at: string | null;
  eligibility_notes: string[];
  added_by_membership_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipientEligibility {
  contact_id: string;
  email: string | null;
  email_verification_status: EmailVerificationStatus;
  consent_status: string;
  eligible: boolean;
  status: CampaignRecipientStatus;
  reasons: string[];
  warnings: string[];
  suppressed: boolean;
  suppression_reason: string | null;
}

export interface MessageDraft {
  id: string;
  campaign_id: string;
  recipient_id: string;
  workspace_id: string;
  subject: string;
  body: string;
  body_format: CampaignMessageFormat;
  status: CampaignMessageStatus;
  created_by_membership_id: string | null;
  updated_by_membership_id: string | null;
  created_at: string;
  updated_at: string;
}

export type FollowUpProgressionStatus =
  | "pending"
  | "active"
  | "completed"
  | "stopped"
  | "blocked"
  | "failed"
  | "uncertain"
  | "cancelled";

export type FollowUpRunStatus =
  | "scheduled"
  | "sending"
  | "accepted"
  | "skipped"
  | "blocked"
  | "failed"
  | "uncertain"
  | "cancelled";

export interface FollowUpStep {
  id: string;
  workspace_id: string;
  campaign_id: string;
  position: number;
  delay_seconds: number;
  subject_template: string;
  body_template: string;
  body_format: CampaignMessageFormat;
  created_by_membership_id: string | null;
  updated_by_membership_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowUpSequence {
  campaign_id: string;
  revision: number;
  max_steps: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  steps: FollowUpStep[];
}

export interface FollowUpRun {
  id: string;
  workspace_id: string;
  campaign_id: string;
  campaign_execution_id: string;
  campaign_recipient_id: string;
  progression_id: string;
  sequence_step_id: string;
  step_position: number;
  status: FollowUpRunStatus;
  scheduled_at: string;
  due_at: string;
  completed_at: string | null;
  reason: string | null;
  delivery_attempt_id: string | null;
  delivery_attempt_status: DeliveryAttemptStatus | null;
  failure_category: DeliveryFailureCategory | null;
  failure_message: string | null;
}

export interface FollowUpProgress {
  id: string;
  workspace_id: string;
  campaign_id: string;
  campaign_execution_id: string;
  campaign_recipient_id: string;
  recipient_name: string | null;
  recipient_email: string | null;
  status: FollowUpProgressionStatus;
  next_step_position: number | null;
  reason: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  runs: FollowUpRun[];
}

export interface Suppression {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  email: string;
  normalized_email: string;
  reason: string;
  source: string;
  created_by_membership_id: string | null;
  created_at: string;
}

export const CAMPAIGN_STATUS_OPTIONS: Array<{
  value: CampaignStatus;
  label: string;
}> = [
  { value: "draft", label: "Draft" },
  { value: "in_review", label: "In review" },
  { value: "approved", label: "Approved preparation" },
  { value: "scheduled", label: "Scheduled" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const RECIPIENT_STATUS_OPTIONS: Array<{
  value: CampaignRecipientStatus;
  label: string;
}> = [
  { value: "pending_review", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "excluded", label: "Excluded" },
  { value: "queued", label: "Queued" },
  { value: "sent", label: "Sent" },
  { value: "failed", label: "Failed" },
  { value: "replied", label: "Replied" },
  { value: "opted_out", label: "Opted out" },
];
