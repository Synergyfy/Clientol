import { deliveryMessageLabel } from "./conversation-types";
import type {
  Conversation,
  ConversationAssociationStatus,
  ConversationMessage,
  ConversationStatus,
  ReplyClassificationCategory,
} from "./conversation-types";

export const CONVERSATION_STATUS_STYLES: Record<
  ConversationStatus,
  string
> = {
  open: "bg-surface-container text-on-surface",
  awaiting_reply: "bg-primary-fixed text-on-primary-fixed-variant",
  replied: "bg-secondary-fixed text-on-secondary-fixed-variant",
  needs_review: "bg-tertiary-container text-on-tertiary-container",
  closed: "bg-surface-container-high text-on-surface-variant",
};

export const CONVERSATION_STATUS_LABELS: Record<ConversationStatus, string> = {
  open: "Open",
  awaiting_reply: "Awaiting reply",
  replied: "Replied",
  needs_review: "Needs review",
  closed: "Closed",
};

export const ASSOCIATION_STYLES: Record<
  ConversationAssociationStatus,
  string
> = {
  linked: "bg-secondary-fixed text-on-secondary-fixed-variant",
  reviewed: "bg-primary-fixed text-on-primary-fixed-variant",
  ambiguous: "bg-error-container text-error",
  unmatched: "bg-surface-container-high text-on-surface-variant",
};

export const ASSOCIATION_LABELS: Record<
  ConversationAssociationStatus,
  string
> = {
  linked: "Linked",
  reviewed: "Reviewed",
  ambiguous: "Ambiguous",
  unmatched: "Unmatched",
};

export const CLASSIFICATION_STYLES: Record<
  ReplyClassificationCategory,
  string
> = {
  positive_interest: "bg-secondary-fixed text-on-secondary-fixed-variant",
  request_information: "bg-primary-fixed text-on-primary-fixed-variant",
  referral: "bg-primary-fixed text-on-primary-fixed-variant",
  out_of_office: "bg-surface-container text-on-surface-variant",
  negative_response: "bg-error-container text-error",
  complaint: "bg-error-container text-error",
  bounce_delivery_failure: "bg-error-container text-error",
  unsubscribe: "bg-error-container text-error",
  uncertain: "bg-tertiary-container text-on-tertiary-container",
};

export const CLASSIFICATION_LABELS: Record<
  ReplyClassificationCategory,
  string
> = {
  positive_interest: "Positive interest",
  request_information: "Request for information",
  referral: "Referral",
  out_of_office: "Out of office",
  negative_response: "Negative response",
  complaint: "Complaint",
  bounce_delivery_failure: "Bounce / delivery failure",
  unsubscribe: "Unsubscribe / no contact",
  uncertain: "Uncertain - needs review",
};

export function formatRecordDate(
  value: string | null | undefined,
  fallback = "Not recorded"
): string {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(parsed);
}

export function conversationParticipantLabel(
  conversation: Conversation
): string {
  return (
    conversation.contact_name ||
    conversation.primary_participant ||
    conversation.participants[0] ||
    "Unidentified sender"
  );
}

export function conversationLastActivity(
  conversation: Conversation
): { label: string; timestamp: string | null } {
  if (conversation.last_message_at) {
    return {
      label: `Last message ${formatRecordDate(conversation.last_message_at)}`,
      timestamp: conversation.last_message_at,
    };
  }
  return {
    label: `Created ${formatRecordDate(conversation.created_at)}`,
    timestamp: conversation.created_at,
  };
}

export function conversationInboundSummary(
  conversation: Conversation
): string {
  if (conversation.last_inbound_at) {
    return `Inbound reply recorded ${formatRecordDate(conversation.last_inbound_at)}`;
  }
  return "No inbound reply recorded";
}

export function messageDirectionLabel(
  message: ConversationMessage
): "Inbound reply" | "Outbound message" {
  return message.direction === "inbound"
    ? "Inbound reply"
    : "Outbound message";
}

export function messageDeliverySummary(
  message: ConversationMessage
): string {
  if (message.direction === "inbound") {
    return deliveryMessageLabel(message);
  }
  switch (message.delivery_status) {
    case "accepted":
      return "SMTP accepted for processing - inbox delivery not confirmed";
    case "failed":
      return message.delivery_label === "failed_not_sent"
        ? "Failed before sending - not delivered"
        : "Delivery failed - inbox delivery not confirmed";
    case "blocked":
      return "Blocked before sending - not delivered";
    case "uncertain":
      return "Uncertain submission - not retried and not confirmed sent";
    case "pending":
      return "Queued - not sent yet";
    case "sending":
      return "Sending in progress - delivery not confirmed";
    case "cancelled":
      return "Cancelled before sending - not delivered";
    case "retry_scheduled":
      return "Retry scheduled - not delivered yet";
    default:
      return `${deliveryMessageLabel(message)} - delivery not confirmed`;
  }
}

export function messageEvidenceTone(message: ConversationMessage): string {
  if (message.direction === "inbound") {
    return message.source_status === "failed"
      ? "bg-error-container/40 text-error"
      : "bg-secondary-container text-on-secondary-container";
  }
  switch (message.delivery_status) {
    case "accepted":
      return "bg-primary-fixed text-on-primary-fixed-variant";
    case "uncertain":
    case "retry_scheduled":
      return "bg-amber-50 text-amber-900";
    case "blocked":
    case "failed":
    case "cancelled":
      return "bg-error-container text-error";
    default:
      return "bg-surface-container-high text-on-surface-variant";
  }
}

export function messageEvidenceBorder(message: ConversationMessage): string {
  if (message.direction === "inbound") {
    return "border-primary/25 bg-primary-fixed/10";
  }
  if (
    message.delivery_status === "blocked" ||
    message.delivery_status === "failed" ||
    message.delivery_status === "cancelled"
  ) {
    return "border-error/25 bg-error-container/10";
  }
  return "border-outline-variant/25 bg-surface-container-lowest";
}

export function conversationHasInboundMessages(
  messages: ConversationMessage[]
): boolean {
  return messages.some((message) => message.direction === "inbound");
}
