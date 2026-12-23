import {
  PLATFORM_PLAN_PRICES_USD,
  PLATFORM_USAGE_LABELS,
  type PlatformAdminState,
  type PlatformStatusEvent,
  type PlatformUsageMetric,
  type PlatformUserRecord,
} from "./platform-admin-data";

export type DashboardRangeKey = "7d" | "30d" | "90d" | "custom";

export interface DashboardRange {
  key: DashboardRangeKey;
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  label: string;
}

export interface SeriesPoint {
  label: string;
  value: number;
  /** Optional drill-down target for interactive chart points. */
  href?: string;
}

export interface DashboardMetrics {
  totalUsers: number;
  activeUsers: number;
  newRegistrations: number;
  payingUsers: number;
  trialUsers: number;
  suspendedUsers: number;
  mrrUsd: number;
  arrUsd: number;
  subscriptionRevenueUsd: number;
  newSubscriptions: number;
  renewals: number;
  cancellations: number;
  failedPayments: number;
  usage: Record<PlatformUsageMetric, number>;
  creditsConsumed: number;
  trends: {
    newRegistrations: number;
    activeUsers: number;
    payingUsers: number;
  };
  series: {
    registrations: SeriesPoint[];
    activeUsers: SeriesPoint[];
    payingUsers: SeriesPoint[];
    subscriptions: SeriesPoint[];
    revenue: SeriesPoint[];
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const DASHBOARD_RANGE_OPTIONS: { value: DashboardRangeKey; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "custom", label: "Custom date range" },
];

export function getDashboardRange(
  key: DashboardRangeKey,
  customFrom: string,
  customTo: string,
  now = new Date()
): DashboardRange {
  const to = new Date(now);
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

  const span = to.getTime() - from.getTime() + 1;
  const previousTo = new Date(from.getTime() - 1);
  const previousFrom = new Date(previousTo.getTime() - span + 1);

  return {
    key,
    from,
    to,
    previousFrom,
    previousTo,
    label:
      key === "custom"
        ? `${formatShortDate(from)} – ${formatShortDate(to)}`
        : DASHBOARD_RANGE_OPTIONS.find((option) => option.value === key)?.label ??
          "Last 30 days",
  };
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function timestampIn(value: string, from: Date, to: Date): boolean {
  const time = new Date(value).getTime();
  return time >= from.getTime() && time <= to.getTime();
}

function historyStatusAt(
  events: PlatformStatusEvent[],
  kind: PlatformStatusEvent["kind"],
  date: Date,
  fallback: string
): string {
  const relevant = events
    .filter(
      (event) =>
        event.kind === kind && new Date(event.timestamp).getTime() <= date.getTime()
    )
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return relevant.at(-1)?.status ?? fallback;
}

function isActiveAt(user: PlatformUserRecord, date: Date): boolean {
  if (new Date(user.registrationDate).getTime() > date.getTime()) return false;
  return historyStatusAt(user.statusHistory, "account", date, "active") === "active";
}

function subscriptionStatusAt(user: PlatformUserRecord, date: Date): string {
  if (new Date(user.registrationDate).getTime() > date.getTime()) return "none";
  return historyStatusAt(
    user.statusHistory,
    "subscription",
    date,
    user.subscriptionPlan === "Trial" ? "free_trial" : "active"
  );
}

function isPayingAt(user: PlatformUserRecord, date: Date): boolean {
  return (
    user.subscriptionPlan !== "Trial" && subscriptionStatusAt(user, date) === "active"
  );
}

function isSubscribedAt(user: PlatformUserRecord, date: Date): boolean {
  return (
    user.subscriptionPlan !== "Trial" &&
    ["active", "past_due"].includes(subscriptionStatusAt(user, date))
  );
}

function percentChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

interface Bucket {
  start: Date;
  end: Date;
  label: string;
}

function buildBuckets(range: DashboardRange): Bucket[] {
  const days = Math.max(1, Math.ceil((range.to.getTime() - range.from.getTime()) / DAY_MS) + 1);
  const count = days <= 7 ? 7 : days <= 35 ? 5 : 12;
  const step = (range.to.getTime() - range.from.getTime() + 1) / count;
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(range.from.getTime() + step * index);
    const end = new Date(
      index === count - 1 ? range.to.getTime() : range.from.getTime() + step * (index + 1) - 1
    );
    const label =
      days <= 7
        ? start.toLocaleDateString("en-GB", { weekday: "short" })
        : formatShortDate(start);
    return { start, end, label };
  });
}

export function computeDashboardMetrics(
  state: PlatformAdminState,
  range: DashboardRange
): DashboardMetrics {
  const users = state.users;
  const payingUsers = users.filter(
    (user) =>
      user.subscriptionStatus === "active" &&
      user.subscriptionPlan !== "Trial" &&
      user.accountStatus !== "suspended"
  );
  const trialUsers = users.filter((user) => user.subscriptionStatus === "free_trial");
  const suspendedUsers = users.filter((user) => user.accountStatus === "suspended");
  const activeUsers = users.filter((user) => user.accountStatus === "active");

  const newRegistrations = users.filter((user) =>
    timestampIn(user.registrationDate, range.from, range.to)
  ).length;
  const previousNewRegistrations = users.filter((user) =>
    timestampIn(user.registrationDate, range.previousFrom, range.previousTo)
  ).length;

  const revenueEvents = users.flatMap((user) =>
    user.paymentHistory.map((event) => ({ user, event }))
  );
  const paidEvents = revenueEvents.filter(
    ({ event }) => event.status === "paid" && timestampIn(event.timestamp, range.from, range.to)
  );

  const usage = Object.fromEntries(
    (Object.keys(PLATFORM_USAGE_LABELS) as PlatformUsageMetric[]).map((metric) => [
      metric,
      users.reduce(
        (sum, user) =>
          sum +
          user.usageEvents
            .filter(
              (event) =>
                event.metric === metric && timestampIn(event.timestamp, range.from, range.to)
            )
            .reduce((eventSum, event) => eventSum + event.amount, 0),
        0
      ),
    ])
  ) as Record<PlatformUsageMetric, number>;

  const creditsConsumed = users.reduce(
    (sum, user) =>
      sum +
      user.creditEvents
        .filter(
          (event) => event.type === "consumed" && timestampIn(event.timestamp, range.from, range.to)
        )
        .reduce((eventSum, event) => eventSum + event.amount, 0),
    0
  );

  const buckets = buildBuckets(range);
  const registrations = buckets.map((bucket) => ({
    label: bucket.label,
    value: users.filter((user) =>
      timestampIn(user.registrationDate, bucket.start, bucket.end)
    ).length,
  }));
  const activeSeries = buckets.map((bucket) => ({
    label: bucket.label,
    value: users.filter((user) => isActiveAt(user, bucket.end)).length,
  }));
  const payingSeries = buckets.map((bucket) => ({
    label: bucket.label,
    value: users.filter((user) => isPayingAt(user, bucket.end)).length,
  }));
  const subscriptionSeries = buckets.map((bucket) => ({
    label: bucket.label,
    value: users.filter((user) => isSubscribedAt(user, bucket.end)).length,
  }));
  const revenue = buckets.map((bucket) => ({
    label: bucket.label,
    value: paidEvents
      .filter(({ event }) => timestampIn(event.timestamp, bucket.start, bucket.end))
      .reduce((sum, { event }) => sum + event.amountUsd, 0),
  }));

  const previousActive = users.filter((user) => isActiveAt(user, range.previousTo)).length;
  const previousPaying = users.filter((user) => isPayingAt(user, range.previousTo)).length;

  return {
    totalUsers: users.length,
    activeUsers: activeUsers.length,
    newRegistrations,
    payingUsers: payingUsers.length,
    trialUsers: trialUsers.length,
    suspendedUsers: suspendedUsers.length,
    mrrUsd: payingUsers.reduce(
      (sum, user) => sum + PLATFORM_PLAN_PRICES_USD[user.subscriptionPlan],
      0
    ),
    arrUsd:
      payingUsers.reduce((sum, user) => sum + PLATFORM_PLAN_PRICES_USD[user.subscriptionPlan], 0) *
      12,
    subscriptionRevenueUsd: paidEvents.reduce((sum, { event }) => sum + event.amountUsd, 0),
    newSubscriptions: revenueEvents.filter(
      ({ event }) => event.type === "payment" && timestampIn(event.timestamp, range.from, range.to)
    ).length,
    renewals: revenueEvents.filter(
      ({ event }) => event.type === "renewal" && timestampIn(event.timestamp, range.from, range.to)
    ).length,
    cancellations: revenueEvents.filter(
      ({ event }) =>
        event.type === "cancellation" && timestampIn(event.timestamp, range.from, range.to)
    ).length,
    failedPayments: revenueEvents.filter(
      ({ event }) =>
        event.type === "failed_payment" && timestampIn(event.timestamp, range.from, range.to)
    ).length,
    usage,
    creditsConsumed,
    trends: {
      newRegistrations: percentChange(newRegistrations, previousNewRegistrations),
      activeUsers: percentChange(activeUsers.length, previousActive),
      payingUsers: percentChange(payingUsers.length, previousPaying),
    },
    series: {
      registrations,
      activeUsers: activeSeries,
      payingUsers: payingSeries,
      subscriptions: subscriptionSeries,
      revenue,
    },
  };
}
