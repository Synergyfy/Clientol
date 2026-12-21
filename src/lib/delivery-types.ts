export type CampaignExecutionStatus =
  | "active"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export type DeliveryAttemptStatus =
  | "pending"
  | "sending"
  | "accepted"
  | "retry_scheduled"
  | "failed"
  | "blocked"
  | "uncertain"
  | "cancelled";

export type DeliveryFailureCategory =
  | "authentication"
  | "configuration"
  | "tls"
  | "connection"
  | "rate_limited"
  | "recipient_rejected"
  | "sender_rejected"
  | "message_rejected"
  | "suppressed"
  | "ineligible"
  | "quiet_hours"
  | "limit_reached"
  | "emergency_stop"
  | "approval_invalid"
  | "sender_invalid"
  | "ambiguous"
  | "unknown";

export interface CampaignExecution {
  id: string;
  workspace_id: string;
  campaign_id: string;
  campaign_revision: number;
  sender_account_id: string | null;
  status: CampaignExecutionStatus;
  requested_at: string;
  started_at: string | null;
  completed_at: string | null;
  paused_at: string | null;
  cancelled_at: string | null;
  actor_membership_id: string | null;
  recipient_count: number;
  pending_count: number;
  accepted_count: number;
  failed_count: number;
  blocked_count: number;
  uncertain_count: number;
  failure_category: DeliveryFailureCategory | null;
  failure_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryAttempt {
  id: string;
  workspace_id: string;
  campaign_id: string;
  campaign_execution_id: string;
  campaign_recipient_id: string;
  campaign_revision: number;
  sender_account_id: string | null;
  idempotency_key: string;
  status: DeliveryAttemptStatus;
  attempt_number: number;
  started_at: string | null;
  completed_at: string | null;
  next_retry_at: string | null;
  response_category: string | null;
  smtp_message_id: string | null;
  message_id_header: string | null;
  failure_category: DeliveryFailureCategory | null;
  failure_message: string | null;
  created_at: string;
  updated_at: string;
  recipient_name: string | null;
  recipient_email: string | null;
}

export interface DeliverySettings {
  id: string;
  workspace_id: string;
  emergency_stop: boolean;
  max_per_sender_per_hour: number;
  max_per_campaign_per_hour: number;
  quiet_hours_start: number | null;
  quiet_hours_end: number | null;
  quiet_hours_timezone: string;
  created_at: string;
  updated_at: string;
}

export interface DeliveryProcessResult extends CampaignExecution {
  processed_count: number;
}

export interface DeliveryRecoveryResult {
  recovered_count: number;
  message: string;
}
