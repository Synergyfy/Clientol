import type { DemoStoreState } from "./demo-api";
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsRange,
  type AnalyticsRange,
  type AnalyticsRangeKey,
} from "./platform-analytics";
import type { PlatformAdminAuditEvent } from "./platform-a4-data";
import {
  PLATFORM_SUPPORT_CATEGORIES,
  PLATFORM_SUPPORT_CATEGORY_LABELS,
  PLATFORM_SUPPORT_PRIORITY_LABELS,
  PLATFORM_SUPPORT_STATUS_LABELS,
  type PlatformSupportCategory,
  type PlatformSupportPriority,
  type PlatformSupportRequest,
  type PlatformSupportStatus,
} from "./platform-a5-data";
import { timestampInRange } from "./platform-usage";

export const SUPPORT_RANGE_OPTIONS = ANALYTICS_RANGE_OPTIONS;
export type SupportRangeKey = AnalyticsRangeKey;
export type SupportRange = AnalyticsRange;
export const getSupportRange = getAnalyticsRange;

export const SUPPORT_STATUS_OPTIONS = Object.keys(
  PLATFORM_SUPPORT_STATUS_LABELS
) as PlatformSupportStatus[];
export const SUPPORT_PRIORITY_OPTIONS = Object.keys(
  PLATFORM_SUPPORT_PRIORITY_LABELS
) as PlatformSupportPriority[];
export const SUPPORT_CATEGORY_OPTIONS = PLATFORM_SUPPORT_CATEGORIES;
export const SUPPORT_CATEGORY_LABELS = PLATFORM_SUPPORT_CATEGORY_LABELS;
export const SUPPORT_PRIORITY_LABELS = PLATFORM_SUPPORT_PRIORITY_LABELS;
export const SUPPORT_STATUS_LABELS = PLATFORM_SUPPORT_STATUS_LABELS;

export const SUPPORT_SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "priority", label: "Priority (urgent first)" },
  { value: "updated", label: "Last updated (newest)" },
];

export interface SupportSummary {
  total: number;
  open: number;
  new: number;
  inProgress: number;
  waitingCustomer: number;
  resolved: number;
  closed: number;
  highPriority: number;
  unassigned: number;
  /** No due-date/SLA model exists in the demo data. */
  overdue: number | null;
  averageResolutionHours: number | null;
}

export function ticketsInRange(
  tickets: PlatformSupportRequest[],
  range: SupportRange
): PlatformSupportRequest[] {
  return tickets.filter((ticket) =>
    timestampInRange(ticket.createdAt, range.from, range.to)
  );
}

export function computeSupportSummary(
  tickets: PlatformSupportRequest[]
): SupportSummary {
  const resolvedTickets = tickets.filter(
    (ticket) => ticket.resolvedAt !== null
  );
  const resolutionHours = resolvedTickets
    .map((ticket) => {
      if (!ticket.resolvedAt) return null;
      const created = new Date(ticket.createdAt).getTime();
      const resolved = new Date(ticket.resolvedAt).getTime();
      if (Number.isNaN(created) || Number.isNaN(resolved)) return null;
      return Math.max(0, (resolved - created) / (60 * 60 * 1000));
    })
    .filter((value): value is number => value !== null);
  return {
    total: tickets.length,
    open: tickets.filter((ticket) => ticket.status === "open").length,
    new: tickets.filter((ticket) => ticket.status === "new").length,
    inProgress: tickets.filter((ticket) => ticket.status === "in_progress")
      .length,
    waitingCustomer: tickets.filter(
      (ticket) => ticket.status === "waiting_customer"
    ).length,
    resolved: tickets.filter((ticket) => ticket.status === "resolved").length,
    closed: tickets.filter((ticket) => ticket.status === "closed").length,
    highPriority: tickets.filter((ticket) =>
      ["high", "urgent"].includes(ticket.priority)
    ).length,
    unassigned: tickets.filter((ticket) => ticket.assignedAdminId === null)
      .length,
    overdue: null,
    averageResolutionHours:
      resolutionHours.length > 0
        ? resolutionHours.reduce((sum, value) => sum + value, 0) /
          resolutionHours.length
        : null,
  };
}

export function formatResolutionTime(hours: number | null): string {
  if (hours === null) return "Not available";
  if (hours < 24) {
    return `${hours.toLocaleString("en-US", { maximumFractionDigits: 1 })} h`;
  }
  const days = hours / 24;
  return `${days.toLocaleString("en-US", { maximumFractionDigits: 1 })} d`;
}

export function getSupportAuditEntries(
  state: DemoStoreState,
  ticketId: string
): PlatformAdminAuditEvent[] {
  return state.platformAdmin.auditLog
    .filter((entry) => entry.kind === "support" && entry.targetId === ticketId)
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getCustomerSupportTickets(
  state: DemoStoreState,
  platformUserId: string | undefined
): PlatformSupportRequest[] {
  if (!platformUserId) return [];
  return state.platformAdmin.supportRequests
    .filter(
      (ticket) =>
        ticket.platformUserId === platformUserId && !ticket.internalOnly
    )
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function priorityRank(priority: PlatformSupportPriority): number {
  return { urgent: 0, high: 1, normal: 2, low: 3 }[priority];
}

export function ticketCategoryLabel(category: PlatformSupportCategory): string {
  return PLATFORM_SUPPORT_CATEGORY_LABELS[category];
}
