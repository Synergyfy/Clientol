import type {
  DeliveryAttemptStatus,
  DeliveryFailureCategory,
} from "@/lib/delivery-types";
import type { InboundMessageStatus } from "@/lib/mailbox-types";

export type ConversationStatus =
  | "open"
  | "awaiting_reply"
  | "replied"
  | "needs_review"
  | "closed";

export type ConversationAssociationStatus =
  | "linked"
  | "unmatched"
  | "ambiguous"
  | "reviewed";

export type ConversationMessageDirection = "inbound" | "outbound";

export type ConversationMessageAssociationStatus =
  | "linked"
  | "ambiguous"
  | "unmatched";

export type ReplyClassificationCategory =
  | "positive_interest"
  | "negative_response"
  | "referral"
  | "request_information"
  | "out_of_office"
  | "unsubscribe"
  | "complaint"
  | "bounce_delivery_failure"
  | "uncertain";

export type ReplyClassificationSource = "manual" | "rule";

export interface Conversation {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  organisation_id: string | null;
  campaign_id: string | null;
  campaign_recipient_id: string | null;
  mailbox_account_id: string | null;
  subject: string;
  participants: string[];
  status: ConversationStatus;
  association_status: ConversationAssociationStatus;
  needs_review: boolean;
  association_notes: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  created_at: string;
  updated_at: string;
  contact_name: string | null;
  campaign_name: string | null;
  organisation_name: string | null;
  primary_participant: string | null;
}

export interface ConversationMessage {
  id: string;
  workspace_id: string;
  conversation_id: string;
  direction: ConversationMessageDirection;
  inbound_message_id: string | null;
  delivery_attempt_id: string | null;
  message_id_header: string | null;
  original_message_id: string | null;
  occurred_at: string;
  association_status: ConversationMessageAssociationStatus;
  notes: string | null;
  created_at: string;
  subject: string | null;
  body_text: string | null;
  from_email: string | null;
  from_name: string | null;
  to_emails: string[];
  cc_emails: string[];
  timestamp: string | null;
  source_status: InboundMessageStatus | null;
  content_unavailable: boolean;
  delivery_status: DeliveryAttemptStatus | null;
  delivery_failure_category: DeliveryFailureCategory | null;
  delivery_failure_message: string | null;
  delivery_evidence: string | null;
  delivery_label: string | null;
  campaign_id: string | null;
  campaign_recipient_id: string | null;
  smtp_message_id: string | null;
}

export interface ReplyClassification {
  id: string;
  workspace_id: string;
  conversation_id: string;
  inbound_message_id: string | null;
  category: ReplyClassificationCategory;
  source: ReplyClassificationSource;
  confidence: number | null;
  notes: string | null;
  reviewer_membership_id: string | null;
  classified_at: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationAuditEvent {
  id: string;
  workspace_id: string | null;
  event_type: string;
  actor_user_id: string | null;
  target_type: string | null;
  target_id: string | null;
  event_data: Record<string, unknown> | null;
  created_at: string;
}

export const CONVERSATION_STATUS_OPTIONS: Array<{
  value: ConversationStatus;
  label: string;
}> = [
  { value: "open", label: "Open" },
  { value: "awaiting_reply", label: "Awaiting reply" },
  { value: "replied", label: "Replied" },
  { value: "needs_review", label: "Needs review" },
  { value: "closed", label: "Closed" },
];

export const REPLY_CLASSIFICATION_OPTIONS: Array<{
  value: ReplyClassificationCategory;
  label: string;
}> = [
  { value: "positive_interest", label: "Positive interest" },
  { value: "request_information", label: "Request for information" },
  { value: "referral", label: "Referral" },
  { value: "out_of_office", label: "Out of office" },
  { value: "negative_response", label: "Negative response" },
  { value: "complaint", label: "Complaint" },
  { value: "bounce_delivery_failure", label: "Bounce / delivery failure" },
  { value: "unsubscribe", label: "Unsubscribe / no contact" },
  { value: "uncertain", label: "Uncertain — needs review" },
];

export function deliveryMessageLabel(message: ConversationMessage): string {
  if (message.direction === "inbound") {
    return message.source_status === "failed"
      ? "Inbound snapshot could not be parsed safely"
      : "Inbound message snapshot";
  }
  switch (message.delivery_label) {
    case "smtp_accepted_not_delivery_confirmed":
      return "SMTP accepted for processing — inbox delivery not confirmed";
    case "uncertain_not_retried":
      return "Uncertain submission — not retried and not confirmed sent";
    case "blocked_not_sent":
      return "Blocked before sending";
    case "failed_not_sent":
      return "Failed before sending";
    default:
      return "Delivery attempt evidence";
  }
}
