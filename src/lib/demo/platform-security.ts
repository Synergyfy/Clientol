import type { DemoStoreState } from "./demo-api";
import type { PlatformAdminAuditEvent } from "./platform-a4-data";
import {
  PLATFORM_SECURITY_EVENT_CATEGORY_LABELS,
  PLATFORM_SECURITY_EVENT_REVIEW_LABELS,
  PLATFORM_SECURITY_EVENT_SEVERITY_LABELS,
  type PlatformSecurityEvent,
  type PlatformSecurityEventCategory,
  type PlatformSecurityEventReviewStatus,
  type PlatformSecurityEventSeverity,
} from "./platform-a6-data";
import { resolveWorkspaceContext } from "./platform-outreach";
import { timestampInRange } from "./platform-usage";

export type AuditCategory =
  | "account"
  | "access_control"
  | "billing"
  | "credits"
  | "workspace"
  | "platform_intelligence"
  | "outreach"
  | "automation"
  | "operations"
  | "support"
  | "announcements"
  | "notifications"
  | "security"
  | "settings"
  | "admin_account";

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  account: "Account",
  access_control: "Access control",
  billing: "Billing & subscriptions",
  credits: "Credits & usage",
  workspace: "Workspace",
  platform_intelligence: "Platform intelligence",
  outreach: "Outreach",
  automation: "AI & automation",
  operations: "Operations",
  support: "Support",
  announcements: "Announcements",
  notifications: "Notifications",
  security: "Security",
  settings: "Platform settings",
  admin_account: "Admin account",
};

export type AuditActorType = "platform_admin" | "customer" | "system";
export const AUDIT_ACTOR_TYPE_LABELS: Record<AuditActorType, string> = {
  platform_admin: "Platform Admin",
  customer: "Platform User",
  system: "System",
};

export type AuditOutcome = "success" | "failed";
export type AuditSeverity = "info" | "low" | "medium" | "high" | "critical";
export const AUDIT_SEVERITY_LABELS: Record<AuditSeverity, string> = {
  info: "Info",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export interface UnifiedAuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  actorType: AuditActorType;
  action: string;
  actionLabel: string;
  category: AuditCategory;
  resourceType: string;
  resourceLabel: string;
  resourceId: string;
  customerName: string | null;
  workspaceName: string | null;
  workspaceId: string | null;
  outcome: AuditOutcome;
  severity: AuditSeverity;
  source: "platform_audit_log" | "user_audit_history";
  sourceLabel: string;
  detail: string;
  reason: string | null;
  note: string | null;
  previousValues: string | null;
  newValues: string | null;
  metadata: { label: string; value: string }[];
  href: string | null;
  immutable: true;
  sensitive: boolean;
}

function formatLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function actorTypeFor(state: DemoStoreState, actor: string): AuditActorType {
  const normalized = actor.trim().toLowerCase();
  if (
    normalized.includes("(customer)") ||
    state.platformAdmin.users.some(
      (user) => user.email.toLowerCase() === normalized
    )
  ) {
    return "customer";
  }
  if (
    normalized.startsWith("system") ||
    normalized.includes("demo monitoring") ||
    normalized.startsWith("system-guard")
  ) {
    return "system";
  }
  return "platform_admin";
}

function isSensitiveAction(action: string): boolean {
  const normalized = action.toLowerCase();
  return [
    "publish",
    "archive",
    "disable",
    "suspend",
    "restrict",
    "cancel",
    "credit",
    "resolved",
    "resolve",
    "security_event",
    "announcement_scheduled",
  ].some((token) => normalized.includes(token));
}

function severityFor(action: string, category: AuditCategory): AuditSeverity {
  const normalized = action.toLowerCase();
  if (
    category === "security" ||
    normalized.includes("denied") ||
    normalized.includes("suspend") ||
    normalized.includes("restrict")
  ) {
    return "high";
  }
  if (
    normalized.includes("publish") ||
    normalized.includes("archive") ||
    normalized.includes("disable") ||
    normalized.includes("cancel") ||
    normalized.includes("resolve") ||
    normalized.includes("credit") ||
    normalized.includes("plan_changed")
  ) {
    return "medium";
  }
  if (
    normalized.includes("note") ||
    normalized.includes("export") ||
    normalized.includes("refresh") ||
    normalized.includes("read")
  ) {
    return "low";
  }
  return "info";
}

function platformAuditCategory(kind: PlatformAdminAuditEvent["kind"]): AuditCategory {
  if (kind === "source") return "platform_intelligence";
  if (kind === "campaign" || kind === "sender") return "outreach";
  if (kind === "workflow" || kind === "automation_issue") return "automation";
  if (kind === "operational_event") return "operations";
  if (kind === "support") return "support";
  if (kind === "announcement") return "announcements";
  if (kind === "notification") return "notifications";
  if (kind === "security") return "security";
  if (kind === "settings") return "settings";
  if (kind === "admin_account") return "admin_account";
  return "account";
}

function platformAuditResource(
  state: DemoStoreState,
  entry: PlatformAdminAuditEvent
): {
  resourceType: string;
  href: string | null;
  customerName: string | null;
  workspaceName: string | null;
  workspaceId: string | null;
  resourceLabel: string;
} {
  const targetName = entry.targetName;
  if (entry.kind === "announcement") {
    return {
      resourceType: "announcement",
      href: `/super-admin/announcements?announcement=${entry.targetId}`,
      customerName: null,
      workspaceName: null,
      workspaceId: null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "notification") {
    if (entry.action === "notifications_marked_read") {
      const user = state.platformAdmin.users.find(
        (candidate) => candidate.id === entry.targetId
      );
      return {
        resourceType: "platform_user",
        href: `/super-admin/users?user=${entry.targetId}`,
        customerName: user?.name ?? null,
        workspaceName: user?.business.name ?? null,
        workspaceId: user?.workspaceId ?? null,
        resourceLabel: targetName,
      };
    }
    return {
      resourceType: "in_app_notification",
      href: `/super-admin/announcements?announcement=${entry.targetId}`,
      customerName: null,
      workspaceName: null,
      workspaceId: null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "source") {
    return {
      resourceType: "data_source",
      href: `/super-admin/data-sources?source=${entry.targetId}`,
      customerName: null,
      workspaceName: null,
      workspaceId: null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "campaign") {
    const campaign = state.campaigns.find(
      (item) => item.id === entry.targetId
    );
    const context = campaign
      ? resolveWorkspaceContext(state, campaign.workspace_id)
      : null;
    return {
      resourceType: "campaign",
      href: `/super-admin/outreach?view=campaigns&campaign=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "sender") {
    const sender = state.senderAccounts.find(
      (item) => item.id === entry.targetId
    );
    const context = sender
      ? resolveWorkspaceContext(state, sender.workspace_id)
      : null;
    return {
      resourceType: "sender_account",
      href: `/super-admin/outreach?view=senders&senderDrawer=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "operational_event") {
    const event = state.platformAdmin.operationalEvents.find(
      (item) => item.id === entry.targetId
    );
    const context = event
      ? resolveWorkspaceContext(state, event.workspaceId)
      : null;
    return {
      resourceType: "operational_event",
      href: `/super-admin/outreach?view=events&event=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "workflow") {
    const workflow = state.workflows.find(
      (item) => item.id === entry.targetId
    );
    const context = workflow
      ? resolveWorkspaceContext(state, workflow.workspace_id)
      : null;
    return {
      resourceType: "workflow",
      href: `/super-admin/automation?tab=workflows&workflow=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "automation_issue") {
    const issue = state.platformAdmin.automationIssues.find(
      (item) => item.id === entry.targetId
    );
    const context = issue
      ? resolveWorkspaceContext(state, issue.workspaceId)
      : null;
    return {
      resourceType: "automation_issue",
      href: `/super-admin/automation?tab=issues&issue=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "support") {
    const ticket = state.platformAdmin.supportRequests.find(
      (item) => item.id === entry.targetId
    );
    return {
      resourceType: "support_ticket",
      href: `/super-admin/support?ticket=${entry.targetId}`,
      customerName: ticket?.customerName ?? null,
      workspaceName: ticket?.workspaceName ?? null,
      workspaceId: ticket?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "settings") {
    return {
      resourceType: entry.targetId.startsWith("feature:")
        ? "feature_flag"
        : "platform_settings",
      href: entry.targetId.startsWith("feature:")
        ? "/super-admin/settings?tab=features"
        : "/super-admin/settings",
      customerName: null,
      workspaceName: null,
      workspaceId: null,
      resourceLabel: targetName,
    };
  }
  if (entry.kind === "admin_account") {
    return {
      resourceType: "admin_account",
      href: "/super-admin/account",
      customerName: null,
      workspaceName: null,
      workspaceId: null,
      resourceLabel: targetName,
    };
  }
  const securityEvent = state.platformAdmin.securityEvents.find(
    (item) => item.id === entry.targetId
  );
  if (securityEvent) {
    const context = securityEvent.workspaceId
      ? resolveWorkspaceContext(state, securityEvent.workspaceId)
      : null;
    return {
      resourceType: "security_event",
      href: `/super-admin/security?tab=events&securityEvent=${entry.targetId}`,
      customerName: context?.ownerName ?? null,
      workspaceName: context?.workspaceName ?? null,
      workspaceId: context?.workspaceId ?? null,
      resourceLabel: targetName,
    };
  }
  return {
    resourceType: entry.kind,
    href: null,
    customerName: null,
    workspaceName: null,
    workspaceId: null,
    resourceLabel: targetName,
  };
}

export function getUnifiedAuditEvents(
  state: DemoStoreState
): UnifiedAuditEvent[] {
  const globalEvents: UnifiedAuditEvent[] = state.platformAdmin.auditLog.map(
    (entry) => {
      const category = platformAuditCategory(entry.kind);
      const resource = platformAuditResource(state, entry);
      const actorType = actorTypeFor(state, entry.actor);
      return {
        id: entry.id,
        timestamp: entry.timestamp,
        actor: entry.actor,
        actorType,
        action: entry.action,
        actionLabel: formatLabel(entry.action),
        category,
        resourceType: resource.resourceType,
        resourceLabel: resource.resourceLabel,
        resourceId: entry.targetId,
        customerName: resource.customerName,
        workspaceName: resource.workspaceName,
        workspaceId: resource.workspaceId,
        outcome: "success",
        severity: severityFor(entry.action, category),
        source: "platform_audit_log",
        sourceLabel: "Platform Admin audit log",
        detail: entry.detail,
        reason: entry.reason ?? null,
        note: entry.note ?? null,
        previousValues: null,
        newValues: null,
        metadata: [
          { label: "Audit kind", value: entry.kind },
          { label: "Target ID", value: entry.targetId },
          { label: "Target", value: entry.targetName },
        ],
        href: resource.href,
        immutable: true as const,
        sensitive: isSensitiveAction(entry.action),
      };
    }
  );

  const userAuditEvents: UnifiedAuditEvent[] = state.platformAdmin.users.flatMap(
    (user) =>
      user.auditEvents.map((event) => {
        const category: AuditCategory =
          event.kind === "restriction"
            ? "access_control"
            : event.kind === "subscription"
              ? "billing"
              : event.kind === "credit"
                ? "credits"
                : "account";
        const resourceType =
          event.kind === "restriction"
            ? "account_access"
            : event.kind === "subscription"
              ? "subscription"
              : event.kind === "credit"
                ? "customer_credit"
                : "platform_user";
        const actorType = actorTypeFor(state, event.actor);
        return {
          id: `user-audit-${event.id}`,
          timestamp: event.timestamp,
          actor: event.actor,
          actorType,
          action: event.status,
          actionLabel: formatLabel(event.status),
          category,
          resourceType,
          resourceLabel: user.business.name,
          resourceId: user.id,
          customerName: user.name,
          workspaceName: user.business.name,
          workspaceId: user.workspaceId,
          outcome: "success" as const,
          severity: severityFor(event.status, category),
          source: "user_audit_history" as const,
          sourceLabel: "User audit history (A1–A3)",
          detail: event.reason ?? "Recorded Admin/user audit history entry.",
          reason: event.reason ?? null,
          note: event.note ?? null,
          previousValues: null,
          newValues: null,
          metadata: [
            { label: "User ID", value: user.id },
            { label: "Workspace ID", value: user.workspaceId },
            { label: "Audit kind", value: event.kind },
          ],
          href: `/super-admin/users?user=${user.id}`,
          immutable: true as const,
          sensitive: isSensitiveAction(event.status),
        };
      })
  );

  return [...globalEvents, ...userAuditEvents].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
}

export function auditEventsInRange(
  events: UnifiedAuditEvent[],
  range: { from: Date; to: Date }
): UnifiedAuditEvent[] {
  return events.filter((event) =>
    timestampInRange(event.timestamp, range.from, range.to)
  );
}

export interface SecurityEventRow {
  event: PlatformSecurityEvent;
  affectedUserName: string | null;
  workspaceName: string | null;
  customerHref: string | null;
  workspaceHref: string | null;
}

export function getSecurityEventRows(
  state: DemoStoreState
): SecurityEventRow[] {
  return state.platformAdmin.securityEvents
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((event) => {
      const user =
        state.platformAdmin.users.find(
          (candidate) => candidate.id === event.affectedUserId
        ) ??
        (event.workspaceId
          ? state.platformAdmin.users.find(
              (candidate) => candidate.workspaceId === event.workspaceId
            )
          : undefined);
      const context = event.workspaceId
        ? resolveWorkspaceContext(state, event.workspaceId)
        : null;
      return {
        event,
        affectedUserName: user?.name ?? null,
        workspaceName:
          context?.workspaceName ?? user?.business.name ?? null,
        customerHref: context?.customerHref ?? null,
        workspaceHref: context?.workspaceHref ?? null,
      };
    });
}

export function getSecurityEventAuditEntries(
  state: DemoStoreState,
  eventId: string
): PlatformAdminAuditEvent[] {
  return state.platformAdmin.auditLog
    .filter(
      (entry) => entry.kind === "security" && entry.targetId === eventId
    )
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export interface SecuritySummary {
  totalAuditEvents: number;
  adminActions: number;
  userWorkspaceChanges: number;
  authenticationEvents: number | null;
  failedAccessAttempts: number;
  securityAlerts: number;
  unreviewedSecurityEvents: number;
  sensitiveAdministrativeActions: number;
  successfulActions: number;
  failedActions: number;
}

export function computeSecuritySummary(
  state: DemoStoreState,
  range: { from: Date; to: Date }
): SecuritySummary {
  const events = auditEventsInRange(getUnifiedAuditEvents(state), range);
  const securityEvents = state.platformAdmin.securityEvents.filter((event) =>
    timestampInRange(event.timestamp, range.from, range.to)
  );
  return {
    totalAuditEvents: events.length,
    adminActions: events.filter((event) => event.actorType === "platform_admin")
      .length,
    userWorkspaceChanges: events.filter((event) =>
      ["account", "access_control", "workspace", "credits", "billing"].includes(
        event.category
      )
    ).length,
    // No authentication/session telemetry exists in the demo model.
    authenticationEvents: null,
    failedAccessAttempts: securityEvents.filter((event) =>
      ["unauthorised_route_access", "admin_access_denied"].includes(
        event.category
      )
    ).length,
    securityAlerts: securityEvents.length,
    unreviewedSecurityEvents: securityEvents.filter(
      (event) => event.reviewStatus === "unreviewed"
    ).length,
    sensitiveAdministrativeActions: events.filter((event) => event.sensitive)
      .length,
    successfulActions: events.filter((event) => event.outcome === "success")
      .length,
    failedActions: events.filter((event) => event.outcome === "failed").length,
  };
}

export interface SecurityOverviewData {
  adminActivitySeries: { label: string; value: number }[];
  categoryDistribution: { label: string; value: number; display: string }[];
  recentAudit: UnifiedAuditEvent[];
  recentSecurityEvents: SecurityEventRow[];
  unreviewedAlerts: SecurityEventRow[];
  sensitiveOperations: UnifiedAuditEvent[];
}

export function getSecurityOverviewData(
  state: DemoStoreState,
  range: { from: Date; to: Date },
  buckets: { start: Date; end: Date; label: string }[]
): SecurityOverviewData {
  const events = auditEventsInRange(getUnifiedAuditEvents(state), range);
  const adminEvents = events.filter(
    (event) => event.actorType === "platform_admin"
  );
  const categoryCounts = new Map<string, number>();
  events.forEach((event) => {
    categoryCounts.set(
      event.category,
      (categoryCounts.get(event.category) ?? 0) + 1
    );
  });
  const securityEvents = getSecurityEventRows(state).filter((row) =>
    timestampInRange(row.event.timestamp, range.from, range.to)
  );
  return {
    adminActivitySeries: buckets.map((bucket) => ({
      label: bucket.label,
      value: adminEvents.filter((event) =>
        timestampInRange(event.timestamp, bucket.start, bucket.end)
      ).length,
    })),
    categoryDistribution: [...categoryCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, count]) => ({
        label: AUDIT_CATEGORY_LABELS[category as AuditCategory] ?? category,
        value: count,
        display: count.toLocaleString("en-US"),
      })),
    recentAudit: events.slice(0, 6),
    recentSecurityEvents: securityEvents.slice(0, 5),
    unreviewedAlerts: securityEvents.filter(
      (row) => row.event.reviewStatus === "unreviewed"
    ),
    sensitiveOperations: events.filter((event) => event.sensitive).slice(0, 6),
  };
}

export {
  PLATFORM_SECURITY_EVENT_CATEGORY_LABELS,
  PLATFORM_SECURITY_EVENT_REVIEW_LABELS,
  PLATFORM_SECURITY_EVENT_SEVERITY_LABELS,
};
export type {
  PlatformSecurityEventCategory,
  PlatformSecurityEventReviewStatus,
  PlatformSecurityEventSeverity,
};
