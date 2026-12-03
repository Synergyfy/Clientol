export type WorkspaceRole =
  | "owner"
  | "admin"
  | "campaign_manager"
  | "sales_representative"
  | "analyst"
  | "viewer";

export type WorkspaceStatus = "active" | "suspended";
export type MembershipStatus = "active" | "invited" | "suspended";
export type UserStatus = "active" | "suspended" | "deactivated";

export interface MeResponse {
  id: string;
  email: string;
  display_name: string;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  status: WorkspaceStatus;
  role: WorkspaceRole;
  created_at: string;
}
