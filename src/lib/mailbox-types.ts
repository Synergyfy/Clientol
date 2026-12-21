export type ImapSecurityMode = "implicit_tls" | "starttls" | "plaintext";
export type ImapAuthMode = "none" | "password";
export type MailboxConnectionStatus =
  | "pending_configuration"
  | "untested"
  | "connected"
  | "failed";
export type MailboxAccountStatus = "active" | "suspended";
export type ImapFailureCategory =
  | "dns_resolution"
  | "connection_refused"
  | "connection_timeout"
  | "tls_failure"
  | "authentication_failure"
  | "mailbox_unavailable"
  | "invalid_configuration"
  | "encryption_configuration"
  | "connection_error"
  | "parse_error"
  | "unknown";
export type InboundMessageStatus = "received" | "parsed" | "failed";

export interface MailboxAccount {
  id: string;
  workspace_id: string;
  sender_account_id: string | null;
  name: string;
  imap_host: string;
  imap_port: number;
  security_mode: ImapSecurityMode;
  auth_mode: ImapAuthMode;
  username: string | null;
  has_credentials: boolean;
  credential_key_id: string | null;
  mailbox: string;
  connection_status: MailboxConnectionStatus;
  account_status: MailboxAccountStatus;
  last_tested_at: string | null;
  last_success_at: string | null;
  last_failure_category: ImapFailureCategory | null;
  last_failure_message: string | null;
  last_retrieval_at: string | null;
  last_retrieval_message_count: number;
  last_retrieval_error_category: string | null;
  last_retrieval_error_message: string | null;
  created_by_membership_id: string | null;
  updated_by_membership_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MailboxAccountCreate {
  name: string;
  sender_account_id?: string | null;
  imap_host: string;
  imap_port: number;
  security_mode: ImapSecurityMode;
  auth_mode: ImapAuthMode;
  username?: string | null;
  password?: string | null;
  mailbox: string;
}

export interface MailboxAccountTestResult {
  success: boolean;
  category: ImapFailureCategory | null;
  message: string;
  tested_at: string;
  account: MailboxAccount;
}

export interface InboundMessage {
  id: string;
  workspace_id: string;
  mailbox_account_id: string;
  uidvalidity: number;
  uid: number;
  message_id: string | null;
  in_reply_to: string | null;
  references: string | null;
  from_email: string | null;
  from_name: string | null;
  to_emails: string[];
  cc_emails: string[];
  subject: string;
  message_date: string | null;
  body_text: string;
  size_bytes: number | null;
  processing_status: InboundMessageStatus;
  parse_error_category: string | null;
  parse_error_message: string | null;
  contact_id: string | null;
  sender_account_id: string | null;
  retrieved_at: string;
}

export interface InboundRetrievalResult {
  mailbox_account_id: string;
  uidvalidity: number;
  last_uid: number | null;
  requested_limit: number;
  retrieved_count: number;
  stored_count: number;
  skipped_count: number;
  failed_count: number;
  retrieved_at: string;
  messages: InboundMessage[];
}

export const IMAP_SECURITY_OPTIONS: Array<{
  value: ImapSecurityMode;
  label: string;
}> = [
  { value: "implicit_tls", label: "Implicit TLS" },
  { value: "starttls", label: "STARTTLS" },
  { value: "plaintext", label: "Plaintext (local/test only)" },
];

export const IMAP_AUTH_OPTIONS: Array<{
  value: ImapAuthMode;
  label: string;
}> = [
  { value: "password", label: "Username and password" },
  { value: "none", label: "No authentication" },
];
