export type SmtpSecurityMode = "starttls" | "implicit_tls" | "plaintext";
export type SmtpAuthMode = "none" | "password";
export type SenderConnectionStatus =
  | "pending_configuration"
  | "untested"
  | "connected"
  | "failed";
export type SenderAccountStatus = "active" | "suspended";
export type SenderIdentityStatus = "not_verified";
export type SmtpFailureCategory =
  | "dns_resolution"
  | "connection_refused"
  | "connection_timeout"
  | "tls_failure"
  | "authentication_failure"
  | "server_rejection"
  | "invalid_configuration"
  | "encryption_configuration"
  | "connection_error"
  | "unknown";

export interface SenderAccount {
  id: string;
  workspace_id: string;
  name: string;
  smtp_host: string;
  smtp_port: number;
  security_mode: SmtpSecurityMode;
  auth_mode: SmtpAuthMode;
  username: string | null;
  has_credentials: boolean;
  credential_key_id: string | null;
  from_email: string;
  from_name: string | null;
  reply_to_email: string | null;
  connection_status: SenderConnectionStatus;
  account_status: SenderAccountStatus;
  identity_status: SenderIdentityStatus;
  last_tested_at: string | null;
  last_success_at: string | null;
  last_failure_category: SmtpFailureCategory | null;
  last_failure_message: string | null;
  created_by_membership_id: string | null;
  updated_by_membership_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SenderAccountCreate {
  name: string;
  smtp_host: string;
  smtp_port: number;
  security_mode: SmtpSecurityMode;
  auth_mode: SmtpAuthMode;
  username?: string | null;
  password?: string | null;
  from_email: string;
  from_name?: string | null;
  reply_to_email?: string | null;
}

export interface SenderAccountUpdate {
  name?: string;
  smtp_host?: string;
  smtp_port?: number;
  security_mode?: SmtpSecurityMode;
  auth_mode?: SmtpAuthMode;
  username?: string | null;
  from_email?: string;
  from_name?: string | null;
  reply_to_email?: string | null;
}

export interface SenderAccountTestResult {
  success: boolean;
  category: SmtpFailureCategory | null;
  message: string;
  tested_at: string;
  account: SenderAccount;
}

export const SECURITY_MODE_OPTIONS: Array<{
  value: SmtpSecurityMode;
  label: string;
}> = [
  { value: "starttls", label: "STARTTLS" },
  { value: "implicit_tls", label: "Implicit TLS" },
  { value: "plaintext", label: "Plaintext (local/test only)" },
];

export const AUTH_MODE_OPTIONS: Array<{
  value: SmtpAuthMode;
  label: string;
}> = [
  { value: "password", label: "Username and password" },
  { value: "none", label: "No authentication" },
];
