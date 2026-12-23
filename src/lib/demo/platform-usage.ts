import {
  getCreditAdjustmentTotal,
  getOutreachActivityCount,
  getRemainingCredits,
  getUsagePercent,
  getUsageStatus,
  PLATFORM_USAGE_FEATURE_LABELS,
  PLATFORM_USAGE_LABELS,
  type PlatformCreditEvent,
  type PlatformStatusEvent,
  type PlatformUsageMetric,
  type PlatformUsageStatus,
  type PlatformUserRecord,
} from "./platform-admin-data";

export type UsageRangeKey = "7d" | "30d" | "90d" | "custom";

export interface UsageRange {
  key: UsageRangeKey;
  from: Date;
  to: Date;
  label: string;
}

export const USAGE_RANGE_OPTIONS: { value: UsageRangeKey; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "custom", label: "Custom range" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function getUsageRange(
  key: UsageRangeKey,
  customFrom: string,
  customTo: string,
  nowMs: number
): UsageRange {
  const to = new Date(nowMs);
  to.setHours(23, 59, 59, 999);
  let from: Date;

  if (key === "custom") {
    const parsedFrom = customFrom ? new Date(`${customFrom}T00:00:00`) : null;
    const parsedTo = customTo ? new Date(`${customTo}T23:59:59.999`) : null;
    from =
      parsedFrom && !Number.isNaN(parsedFrom.getTime())
        ? parsedFrom
        : new Date(to.getTime() - 29 * DAY_MS);
    if (parsedTo && !Number.isNaN(parsedTo.getTime())) {
      to.setTime(parsedTo.getTime());
    }
    if (to.getTime() < from.getTime()) {
      from = new Date(to.getTime() - DAY_MS);
    }
  } else {
    const days = key === "7d" ? 7 : key === "90d" ? 90 : 30;
    from = new Date(to.getTime() - (days - 1) * DAY_MS);
    from.setHours(0, 0, 0, 0);
  }

  return {
    key,
    from,
    to,
    label:
      key === "custom"
        ? `${formatShortDate(from)} – ${formatShortDate(to)}`
        : USAGE_RANGE_OPTIONS.find((option) => option.value === key)?.label ??
          "Last 30 days",
  };
}

export function timestampInRange(
  value: string,
  from: Date,
  to: Date
): boolean {
  const time = new Date(value).getTime();
  return time >= from.getTime() && time <= to.getTime();
}

export function emptyUsageTotals(): Record<PlatformUsageMetric, number> {
  return {
    prospectSearches: 0,
    organisationsDiscovered: 0,
    contactsDiscovered: 0,
    leadsCreated: 0,
    campaignsCreated: 0,
    emailActivity: 0,
    automationExecutions: 0,
    aiRequests: 0,
  };
}

export function getPeriodUsage(
  user: PlatformUserRecord,
  from: Date,
  to: Date
): Record<PlatformUsageMetric, number> {
  const totals = emptyUsageTotals();
  user.usageEvents.forEach((event) => {
    if (timestampInRange(event.timestamp, from, to)) {
      totals[event.metric] += event.amount;
    }
  });
  return totals;
}

export function getPeriodCreditConsumed(
  user: PlatformUserRecord,
  from: Date,
  to: Date
): number {
  return user.creditEvents
    .filter(
      (event) =>
        event.type === "consumed" &&
        timestampInRange(event.timestamp, from, to)
    )
    .reduce((sum, event) => sum + event.amount, 0);
}

export function getActivityTotal(
  usage: Record<PlatformUsageMetric, number>
): number {
  return (Object.keys(usage) as PlatformUsageMetric[]).reduce(
    (sum, metric) => sum + usage[metric],
    0
  );
}

export function getDiscoveryActivity(
  usage: Record<PlatformUsageMetric, number>
): number {
  return (
    usage.prospectSearches +
    usage.organisationsDiscovered +
    usage.contactsDiscovered
  );
}

export function getOutreachActivity(
  usage: Record<PlatformUsageMetric, number>
): number {
  return getOutreachActivityCount(usage);
}

export function getLastActivityIso(user: PlatformUserRecord): string {
  const timestamps = [
    user.registrationDate,
    ...user.activity.map((event) => event.timestamp),
    ...user.auditEvents.map((event) => event.timestamp),
    ...user.usageEvents.map((event) => event.timestamp),
    ...user.creditEvents.map((event) => event.timestamp),
  ];
  return timestamps.reduce((latest, candidate) =>
    new Date(candidate).getTime() > new Date(latest).getTime()
      ? candidate
      : latest
  );
}

export function hasUsageActivityInRange(
  user: PlatformUserRecord,
  from: Date,
  to: Date
): boolean {
  return user.usageEvents.some((event) =>
    timestampInRange(event.timestamp, from, to)
  );
}

export interface UsageHistoryEntry {
  id: string;
  timestamp: string;
  metric: PlatformUsageMetric;
  activityType: string;
  feature: string;
  amount: number;
  reference: string;
  creditsConsumed: string;
}

export function getUsageHistory(user: PlatformUserRecord): UsageHistoryEntry[] {
  return user.usageEvents
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      metric: event.metric,
      activityType: PLATFORM_USAGE_LABELS[event.metric],
      feature: PLATFORM_USAGE_FEATURE_LABELS[event.metric],
      amount: event.amount,
      // The demo usage event model stores activity counts only; it does not
      // link individual usage events to credit deductions or source records.
      reference: "Not recorded in demo data",
      creditsConsumed: "Not tracked per usage event",
    }));
}

export interface CreditHistoryEntry {
  id: string;
  timestamp: string;
  type: PlatformCreditEvent["type"];
  typeLabel: string;
  amount: number;
  reason: string;
  actor: string | null;
  note: string | null;
}

export function getCreditHistory(user: PlatformUserRecord): CreditHistoryEntry[] {
  return user.creditEvents
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      type: event.type,
      typeLabel:
        event.type === "consumed"
          ? "Usage deduction"
          : event.type === "allocated"
            ? "Plan allocation"
            : event.amount >= 0
              ? "Admin credit addition"
              : "Admin credit deduction",
      amount: event.amount,
      reason:
        event.reason ??
        (event.type === "consumed"
          ? "Simulated usage deduction (demo)"
          : "Simulated credit event (demo)"),
      actor: event.actor ?? null,
      note: event.note ?? null,
    }));
}

export function hasInitialAllocationEvent(user: PlatformUserRecord): boolean {
  return user.creditEvents.some((event) => event.type === "allocated");
}

export interface AdminActivityEntry {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  actor: string;
  source: string;
  kind: PlatformStatusEvent["kind"];
}

export function getAdminActivity(user: PlatformUserRecord): AdminActivityEntry[] {
  const auditEntries = user.auditEvents.map((event) => ({
    id: `audit-${event.id}`,
    timestamp: event.timestamp,
    title: `Admin audit: ${event.status.replace(/_/g, " ")}`,
    detail: event.reason ?? "",
    actor: event.actor,
    source: "Admin audit log",
    kind: event.kind,
  }));
  const historyEntries = user.statusHistory
    .filter((event) => event.status !== "created")
    .map((event) => ({
      id: `history-${event.id}`,
      timestamp: event.timestamp,
      title: `${event.kind === "credit" ? "Credit" : event.kind === "subscription" ? "Subscription" : event.kind === "restriction" ? "Restriction" : "Account"} history: ${event.status.replace(/_/g, " ")}`,
      detail: event.reason ?? "",
      actor: event.actor,
      source: "Account history",
      kind: event.kind,
    }));
  return [...auditEntries, ...historyEntries]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .filter(
      (entry, index, list) =>
        list.findIndex(
          (candidate) =>
            candidate.timestamp === entry.timestamp &&
            candidate.title === entry.title &&
            candidate.detail === entry.detail
        ) === index
    );
}

export interface UsageSummary {
  totalAllocated: number;
  totalConsumed: number;
  totalRemaining: number;
  creditsPurchasedSupported: boolean;
  nearLimit: number;
  exhausted: number;
  periodProspectSearches: number;
  periodContactsDiscovered: number;
  periodOutreachActivity: number;
}

export function computeUsageSummary(
  users: PlatformUserRecord[],
  range: UsageRange
): UsageSummary {
  let totalAllocated = 0;
  let totalConsumed = 0;
  let totalRemaining = 0;
  let nearLimit = 0;
  let exhausted = 0;
  let periodProspectSearches = 0;
  let periodContactsDiscovered = 0;
  let periodOutreachActivity = 0;

  users.forEach((user) => {
    totalAllocated += user.creditsAllocated;
    totalConsumed += user.creditsConsumed;
    const remaining = getRemainingCredits(user);
    totalRemaining += remaining;
    const status: PlatformUsageStatus = getUsageStatus(user);
    if (status === "approaching_limit") nearLimit += 1;
    if (remaining <= 0 || getUsagePercent(user) >= 100) exhausted += 1;
    const period = getPeriodUsage(user, range.from, range.to);
    periodProspectSearches += period.prospectSearches;
    periodContactsDiscovered += period.contactsDiscovered;
    periodOutreachActivity += getOutreachActivityCount(period);
  });

  return {
    totalAllocated,
    totalConsumed,
    totalRemaining,
    // The demo data model has no purchased-credit transaction ledger.
    creditsPurchasedSupported: false,
    nearLimit,
    exhausted,
    periodProspectSearches,
    periodContactsDiscovered,
    periodOutreachActivity,
  };
}

export function getUserCreditSnapshot(user: PlatformUserRecord): {
  allocated: number;
  consumed: number;
  remaining: number;
  usagePercent: number;
  adjustments: number;
  usageStatus: PlatformUsageStatus;
} {
  return {
    allocated: user.creditsAllocated,
    consumed: user.creditsConsumed,
    remaining: getRemainingCredits(user),
    usagePercent: getUsagePercent(user),
    adjustments: getCreditAdjustmentTotal(user),
    usageStatus: getUsageStatus(user),
  };
}

export function formatUsagePercent(percent: number): string {
  return `${percent.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
}
