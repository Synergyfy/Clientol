import type { PlatformAdminAuditEvent } from "./platform-a4-data";
import type {
  PlatformAdminNote,
  PlatformPlanName,
} from "./platform-admin-data";

export type PlatformAnnouncementCategory =
  | "product_updates"
  | "maintenance"
  | "billing"
  | "new_features"
  | "security"
  | "service_disruption"
  | "general_announcement";

export type PlatformAnnouncementAudienceType =
  | "all_platform_users"
  | "selected_users"
  | "selected_workspaces"
  | "subscription_plan";

export type PlatformAnnouncementChannel = "in_app" | "email" | "both";

export type PlatformAnnouncementStatus =
  | "draft"
  | "scheduled"
  | "published"
  | "archived";

export const PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS: Record<
  PlatformAnnouncementCategory,
  string
> = {
  product_updates: "Product Updates",
  maintenance: "Maintenance",
  billing: "Billing",
  new_features: "New Features",
  security: "Security",
  service_disruption: "Service Disruption",
  general_announcement: "General Announcement",
};

export const PLATFORM_ANNOUNCEMENT_CATEGORIES = Object.keys(
  PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS
) as PlatformAnnouncementCategory[];

export const PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS: Record<
  PlatformAnnouncementAudienceType,
  string
> = {
  all_platform_users: "All Platform Users",
  selected_users: "Selected Platform Users",
  selected_workspaces: "Selected Workspaces",
  subscription_plan: "Subscription Plan",
};

export const PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS: Record<
  PlatformAnnouncementChannel,
  string
> = {
  in_app: "In-app notification",
  email: "Email (simulated / not delivered)",
  both: "In-app + Email (email simulated / not delivered)",
};

export const PLATFORM_ANNOUNCEMENT_STATUS_LABELS: Record<
  PlatformAnnouncementStatus,
  string
> = {
  draft: "Draft",
  scheduled: "Scheduled",
  published: "Published",
  archived: "Archived",
};

export interface PlatformAnnouncementActivityEvent {
  id: string;
  timestamp: string;
  type:
    | "created"
    | "updated"
    | "scheduled"
    | "schedule_cancelled"
    | "published"
    | "archived"
    | "duplicated"
    | "note_added";
  actor: string;
  detail: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  summary: string;
  message: string;
  category: PlatformAnnouncementCategory;
  audienceType: PlatformAnnouncementAudienceType;
  targetUserIds: string[];
  targetWorkspaceIds: string[];
  targetPlan: PlatformPlanName | null;
  channel: PlatformAnnouncementChannel;
  status: PlatformAnnouncementStatus;
  createdBy: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  scheduledAt: string | null;
  archivedAt: string | null;
  /**
   * Audience snapshot captured at schedule/publish time. Null until then;
   * drafts compute their audience dynamically from current customer records.
   */
  resolvedTargetUserIds: string[] | null;
  /** Admin-only notes; never customer-visible. */
  notes: PlatformAdminNote[];
  activity: PlatformAnnouncementActivityEvent[];
}

export type PlatformSecurityEventCategory =
  | "unauthorised_route_access"
  | "admin_access_denied"
  | "account_suspension"
  | "privilege_access_change"
  | "sensitive_account_modification"
  | "suspicious_activity"
  | "authentication_failure"
  | "session_security_event";

export const PLATFORM_SECURITY_EVENT_CATEGORY_LABELS: Record<
  PlatformSecurityEventCategory,
  string
> = {
  unauthorised_route_access: "Unauthorised route access",
  admin_access_denied: "Admin access denied",
  account_suspension: "Account suspension",
  privilege_access_change: "Privilege / access change",
  sensitive_account_modification: "Sensitive account modification",
  suspicious_activity: "Suspicious activity",
  authentication_failure: "Authentication failure",
  session_security_event: "Session security event",
};

export const PLATFORM_SECURITY_EVENT_SEVERITY_LABELS: Record<
  PlatformSecurityEventSeverity,
  string
> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export type PlatformSecurityEventSeverity =
  | "critical"
  | "high"
  | "medium"
  | "low";

export type PlatformSecurityEventReviewStatus =
  | "unreviewed"
  | "reviewed"
  | "resolved";

export const PLATFORM_SECURITY_EVENT_REVIEW_LABELS: Record<
  PlatformSecurityEventReviewStatus,
  string
> = {
  unreviewed: "Unreviewed",
  reviewed: "Reviewed",
  resolved: "Resolved",
};

export interface PlatformSecurityEvent {
  id: string;
  category: PlatformSecurityEventCategory;
  severity: PlatformSecurityEventSeverity;
  reviewStatus: PlatformSecurityEventReviewStatus;
  timestamp: string;
  actor: string;
  affectedUserId: string | null;
  workspaceId: string | null;
  resourceLabel: string;
  safeDescription: string;
  /** All seeded security events are simulated demo representations. */
  simulated: boolean;
  sourceLabel: string;
  notes: PlatformAdminNote[];
  reviewedAt: string | null;
  reviewedBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

const ADMIN_NAME = "Elena Vance";
const ADMIN_EMAIL = "elena.vance@clientol.io";

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysAgo(days: number, hour = 9): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function daysFromNow(days: number, hour = 9): string {
  return daysAgo(-days, hour);
}

function note(author: string, createdAt: string, body: string): PlatformAdminNote {
  return {
    id: `a6-note-${createdAt}-${body.slice(0, 8)}`,
    createdAt,
    author,
    body,
  };
}

export function createInitialAnnouncements(
  platformUserIds: string[]
): PlatformAnnouncement[] {
  const publishedAt = daysAgo(7, 10);
  const draftCreatedAt = daysAgo(2, 11);
  const scheduledCreatedAt = daysAgo(1, 9);
  const scheduledAt = daysFromNow(3, 9);
  return [
    {
      id: "ANN-001",
      title: "EU & DACH Registry Enrichment Update",
      summary:
        "Expanded German Handelsregister and Dutch KVK coverage for Growth and Scale workspaces.",
      message:
        "We expanded registry enrichment coverage for German and Dutch company records in demo workspaces. Existing saved records and source provenance remain available. In this demo, the notice is delivered as an in-app notification only; no email was sent.",
      category: "product_updates",
      audienceType: "all_platform_users",
      targetUserIds: [],
      targetWorkspaceIds: [],
      targetPlan: null,
      channel: "in_app",
      status: "published",
      createdBy: ADMIN_NAME,
      createdByEmail: ADMIN_EMAIL,
      createdAt: publishedAt,
      updatedAt: publishedAt,
      publishedAt,
      scheduledAt: null,
      archivedAt: null,
      resolvedTargetUserIds: platformUserIds,
      notes: [],
      activity: [
        {
          id: "ANN-001-act-1",
          timestamp: publishedAt,
          type: "created",
          actor: ADMIN_EMAIL,
          detail: "Announcement created (demo seed).",
        },
        {
          id: "ANN-001-act-2",
          timestamp: publishedAt,
          type: "published",
          actor: ADMIN_EMAIL,
          detail: `Published to ${platformUserIds.length} Platform Users; created ${platformUserIds.length} in-app demo notification(s). Email channel not used.`,
        },
      ],
    },
    {
      id: "ANN-002",
      title: "Scheduled Maintenance Window — EU Worker Cluster",
      summary: "Brief 10-minute background queue pause on Sunday 02:00 UTC.",
      message:
        "A simulated 10-minute maintenance window is planned for the EU worker cluster on Sunday at 02:00 UTC. Customer records remain available. This is a draft demo announcement; email delivery is simulated and not connected.",
      category: "maintenance",
      audienceType: "all_platform_users",
      targetUserIds: [],
      targetWorkspaceIds: [],
      targetPlan: null,
      channel: "both",
      status: "draft",
      createdBy: ADMIN_NAME,
      createdByEmail: ADMIN_EMAIL,
      createdAt: draftCreatedAt,
      updatedAt: draftCreatedAt,
      publishedAt: null,
      scheduledAt: null,
      archivedAt: null,
      resolvedTargetUserIds: null,
      notes: [
        note(
          ADMIN_NAME,
          draftCreatedAt,
          "Legacy internal-staff maintenance draft converted to a customer draft; review audience before publishing."
        ),
      ],
      activity: [
        {
          id: "ANN-002-act-1",
          timestamp: draftCreatedAt,
          type: "created",
          actor: ADMIN_EMAIL,
          detail: "Draft announcement created (demo seed).",
        },
      ],
    },
    {
      id: "ANN-003",
      title: "Q1 Product Update: Smarter Prospect Lists",
      summary:
        "New list filters and improved duplicate detection are rolling out to Growth and Scale workspaces.",
      message:
        "Growth and Scale workspaces can now use improved list filters and duplicate detection in the demo environment. This scheduled demo announcement targets the Growth subscription plan. No background scheduler or email delivery service is connected; an Admin must publish or cancel it from the demo console.",
      category: "new_features",
      audienceType: "subscription_plan",
      targetUserIds: [],
      targetWorkspaceIds: [],
      targetPlan: "Growth",
      channel: "both",
      status: "scheduled",
      createdBy: ADMIN_NAME,
      createdByEmail: ADMIN_EMAIL,
      createdAt: scheduledCreatedAt,
      updatedAt: scheduledCreatedAt,
      publishedAt: null,
      scheduledAt,
      archivedAt: null,
      resolvedTargetUserIds: null,
      notes: [
        note(
          ADMIN_NAME,
          scheduledCreatedAt,
          "Scheduled state is stored in shared demo state only; no background scheduler exists in the frontend demo."
        ),
      ],
      activity: [
        {
          id: "ANN-003-act-1",
          timestamp: scheduledCreatedAt,
          type: "created",
          actor: ADMIN_EMAIL,
          detail: "Announcement created (demo seed).",
        },
        {
          id: "ANN-003-act-2",
          timestamp: scheduledCreatedAt,
          type: "scheduled",
          actor: ADMIN_EMAIL,
          detail: "Scheduled for Growth plan customers (demo state only; no background scheduler).",
        },
      ],
    },
  ];
}

export function createInitialSecurityEvents(): PlatformSecurityEvent[] {
  const suspendedAt = daysAgo(21, 15);
  const restrictedAt = daysAgo(4, 13);
  return [
    {
      id: "sec-evt-001",
      category: "unauthorised_route_access",
      severity: "medium",
      reviewStatus: "unreviewed",
      timestamp: hoursAgo(38),
      actor: "Standard customer session (demo)",
      affectedUserId: null,
      workspaceId: null,
      resourceLabel: "Admin route protection",
      safeDescription:
        "A non-admin demo identity attempted to open the admin console. Simulated demo security event; no real authentication telemetry exists.",
      simulated: true,
      sourceLabel: "Seeded demo security alert",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "sec-evt-002",
      category: "account_suspension",
      severity: "high",
      reviewStatus: "reviewed",
      timestamp: suspendedAt,
      actor: ADMIN_EMAIL,
      affectedUserId: "usr-adm-03",
      workspaceId: "ws-adm-03",
      resourceLabel: "Beacon Growth Partners",
      safeDescription:
        "Demo customer account suspended for repeated failed subscription payments.",
      simulated: true,
      sourceLabel: "Derived from seeded account history (simulated)",
      notes: [
        note(
          ADMIN_NAME,
          daysAgo(21, 16),
          "Reviewed simulated suspension record; demo-only security event."
        ),
      ],
      reviewedAt: daysAgo(21, 16),
      reviewedBy: ADMIN_EMAIL,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "sec-evt-003",
      category: "privilege_access_change",
      severity: "medium",
      reviewStatus: "unreviewed",
      timestamp: restrictedAt,
      actor: ADMIN_EMAIL,
      affectedUserId: "usr-adm-07",
      workspaceId: "ws-adm-07",
      resourceLabel: "Meridian Tech Services",
      safeDescription:
        "Campaign creation restriction applied while domain warmup is reviewed (simulated demo event).",
      simulated: true,
      sourceLabel: "Derived from seeded account history (simulated)",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "sec-evt-004",
      category: "suspicious_activity",
      severity: "medium",
      reviewStatus: "unreviewed",
      timestamp: hoursAgo(7),
      actor: "system / demo monitoring",
      affectedUserId: "usr-adm-09",
      workspaceId: "ws-adm-09",
      resourceLabel: "Nordlys Market Intelligence",
      safeDescription:
        "Unusual simulated credit consumption spike alert from demo monitoring.",
      simulated: true,
      sourceLabel: "Seeded demo alert (simulated)",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
  ];
}

export function createInitialA6AuditLog(
  platformUserCount: number
): PlatformAdminAuditEvent[] {
  return [
    {
      id: "audit-seed-ann-003",
      timestamp: daysAgo(1, 9),
      kind: "announcement",
      action: "announcement_scheduled",
      targetId: "ANN-003",
      targetName: "Q1 Product Update: Smarter Prospect Lists",
      actor: ADMIN_EMAIL,
      detail:
        "Scheduled announcement for Growth plan customers (demo state only; no background scheduler or email delivery).",
    },
    {
      id: "audit-seed-ann-002",
      timestamp: daysAgo(2, 11),
      kind: "announcement",
      action: "announcement_created",
      targetId: "ANN-002",
      targetName: "Scheduled Maintenance Window — EU Worker Cluster",
      actor: ADMIN_EMAIL,
      detail: "Created draft announcement (demo seed).",
    },
    {
      id: "audit-seed-ann-001",
      timestamp: daysAgo(7, 10),
      kind: "announcement",
      action: "announcement_published",
      targetId: "ANN-001",
      targetName: "EU & DACH Registry Enrichment Update",
      actor: ADMIN_EMAIL,
      detail: `Published announcement to ${platformUserCount} targeted Platform Users; created ${platformUserCount} in-app demo notification(s). Email channel not used.`,
    },
    {
      id: "audit-seed-sec-001",
      timestamp: hoursAgo(38),
      kind: "security",
      action: "security_alert_recorded",
      targetId: "sec-evt-001",
      targetName: "Simulated admin route access attempt",
      actor: "system-guard",
      detail:
        "Recorded simulated demo security event for unauthorised Admin route access. No real authentication telemetry exists.",
    },
  ];
}
