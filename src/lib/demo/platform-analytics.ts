import type { DemoStoreState } from "./demo-api";
import {
  computeDashboardMetrics,
  type DashboardRange,
  type SeriesPoint,
} from "./platform-admin-metrics";
import {
  getMonthlyPriceUsd,
  getRemainingCredits,
  getUsagePercent,
  getUsageStatus,
  getWorkspaceStatus,
  PLATFORM_USAGE_LABELS,
  type PlatformUsageMetric,
  type PlatformUsageStatus,
  type PlatformUserRecord,
} from "./platform-admin-data";
import {
  getActivityTotal,
  getDiscoveryActivity,
  getOutreachActivity,
  getPeriodCreditConsumed,
  getPeriodUsage,
  timestampInRange,
} from "./platform-usage";

export type AnalyticsRangeKey = "7d" | "30d" | "90d" | "12m" | "custom";

export interface AnalyticsRange {
  key: AnalyticsRangeKey;
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  label: string;
}

export interface AnalyticsBucket {
  start: Date;
  end: Date;
  label: string;
}

export const ANALYTICS_RANGE_OPTIONS: {
  value: AnalyticsRangeKey;
  label: string;
}[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "12m", label: "Last 12 months" },
  { value: "custom", label: "Custom range" },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const LEAD_STATUSES = [
  "new",
  "researching",
  "qualified",
  "unqualified",
  "contacted",
  "engaged",
  "converted",
  "archived",
] as const;
const OPPORTUNITY_STATUSES = [
  "open",
  "qualified",
  "won",
  "lost",
  "disqualified",
] as const;
const USAGE_METRICS = Object.keys(
  PLATFORM_USAGE_LABELS
) as PlatformUsageMetric[];

function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function formatStatusLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getAnalyticsRange(
  key: AnalyticsRangeKey,
  customFrom: string,
  customTo: string,
  nowMs: number
): AnalyticsRange {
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
    const days =
      key === "7d" ? 7 : key === "90d" ? 90 : key === "12m" ? 365 : 30;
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
        : ANALYTICS_RANGE_OPTIONS.find((option) => option.value === key)
            ?.label ?? "Last 12 months",
  };
}

export function getAnalyticsBuckets(range: AnalyticsRange): AnalyticsBucket[] {
  const days = Math.max(
    1,
    Math.ceil((range.to.getTime() - range.from.getTime()) / DAY_MS) + 1
  );
  const count = days <= 7 ? 7 : days <= 35 ? 5 : 12;
  const step = (range.to.getTime() - range.from.getTime() + 1) / count;
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(range.from.getTime() + step * index);
    const end = new Date(
      index === count - 1
        ? range.to.getTime()
        : range.from.getTime() + step * (index + 1) - 1
    );
    const label =
      days <= 7
        ? start.toLocaleDateString("en-GB", { weekday: "short" })
        : days > 180
          ? start.toLocaleDateString("en-GB", { month: "short" })
          : formatShortDate(start);
    return { start, end, label };
  });
}

function toDashboardRange(range: AnalyticsRange): DashboardRange {
  return {
    key: range.key === "12m" ? "custom" : range.key,
    from: range.from,
    to: range.to,
    previousFrom: range.previousFrom,
    previousTo: range.previousTo,
    label: range.label,
  };
}

function sumUsageMetricInRange(
  users: PlatformUserRecord[],
  metric: PlatformUsageMetric,
  from: Date,
  to: Date
): number {
  return users.reduce(
    (sum, user) =>
      sum +
      user.usageEvents
        .filter(
          (event) =>
            event.metric === metric &&
            timestampInRange(event.timestamp, from, to)
        )
        .reduce((eventSum, event) => eventSum + event.amount, 0),
    0
  );
}

function sumCreditConsumedInRange(
  users: PlatformUserRecord[],
  from: Date,
  to: Date
): number {
  return users.reduce(
    (sum, user) => sum + getPeriodCreditConsumed(user, from, to),
    0
  );
}

function workspaceInfoFor(
  state: DemoStoreState,
  workspaceId: string
): {
  name: string;
  workspaceHref: string;
  usageHref: string | null;
  customerHref: string | null;
} {
  const workspace = state.workspaces.find((item) => item.id === workspaceId);
  const primaryDemoWorkspaceId = state.workspaces[0]?.id;
  const platformUser =
    state.platformAdmin.users.find(
      (user) =>
        user.demoAccountId === "platform_user" &&
        workspaceId === primaryDemoWorkspaceId
    ) ?? state.platformAdmin.users.find((user) => user.workspaceId === workspaceId);
  return {
    name: workspace?.name ?? platformUser?.business.name ?? workspaceId,
    workspaceHref: platformUser
      ? `/super-admin/workspaces?workspace=${platformUser.workspaceId}`
      : "/super-admin/workspaces",
    usageHref: platformUser
      ? `/super-admin/usage?customer=${platformUser.workspaceId}`
      : null,
    customerHref: platformUser
      ? `/super-admin/users?user=${platformUser.id}`
      : null,
  };
}

export interface GrowthAnalytics {
  totalUsers: number;
  newRegistrations: number;
  previousRegistrations: number;
  activeUsers: number;
  activeWorkspaces: number;
  trialSubscriptions: number;
  payingCustomers: number;
  suspendedAccounts: number;
  growthRate: number | null;
  series: {
    registrations: SeriesPoint[];
    activeUsers: SeriesPoint[];
    workspaces: SeriesPoint[];
    subscriptions: SeriesPoint[];
  };
}

export interface DiscoveryAnalytics {
  periodSearches: number;
  periodOrganisations: number;
  periodContacts: number;
  seriesActivity: SeriesPoint[];
  seriesSearches: SeriesPoint[];
  seriesContacts: SeriesPoint[];
  countries: { label: string; value: number; display: string }[];
  topCustomers: {
    user: PlatformUserRecord;
    searches: number;
    organisations: number;
    contacts: number;
    total: number;
  }[];
}

export interface LeadAnalytics {
  platformLeadsCreated: number;
  platformLeadSeries: SeriesPoint[];
  platformTopUsers: { user: PlatformUserRecord; value: number }[];
  demoLeadsTotal: number;
  demoNewLeads: number;
  demoQualified: number;
  demoUnqualified: number;
  demoConverted: number;
  demoStatusDistribution: {
    label: string;
    value: number;
    display: string;
  }[];
  demoLeadSeries: SeriesPoint[];
  qualifiedShare: number | null;
  convertedShare: number | null;
  demoTopWorkspaces: {
    workspaceId: string;
    name: string;
    count: number;
    workspaceHref: string;
  }[];
}

export interface OutreachAnalytics {
  platformCampaignsCreated: number;
  platformEmailActivity: number;
  platformAutomationExecutions: number;
  platformSeriesActivity: SeriesPoint[];
  platformTopUsers: { user: PlatformUserRecord; value: number }[];
  demoCampaignsCreated: number;
  demoCampaignsExecuted: number;
  demoEmailsSent: number;
  demoEmailsFailed: number;
  demoDeliveredTracked: boolean;
  demoBouncesTracked: boolean;
  demoSmtpAccepted: number;
  demoReplies: number;
  demoPositiveReplies: number;
  demoNegativeReplies: number;
  demoReplyRate: number | null;
  demoCampaignSeries: SeriesPoint[];
  demoStatusDistribution: { label: string; value: number; display: string }[];
}

export interface OpportunityAnalytics {
  total: number;
  open: number;
  won: number;
  lost: number;
  closed: number;
  wonShare: number | null;
  statusDistribution: { label: string; value: number; display: string }[];
  series: SeriesPoint[];
  topWorkspaces: {
    workspaceId: string;
    name: string;
    count: number;
    workspaceHref: string;
  }[];
}

export interface SubscriptionAnalytics {
  total: number;
  active: number;
  trial: number;
  pastDue: number;
  cancelled: number;
  expired: number;
  mrrUsd: number;
  arrUsd: number;
  newSubscriptions: number;
  renewals: number;
  cancellations: number;
  failedPayments: number;
  statusDistribution: { label: string; value: number; display: string }[];
}

export interface CreditAnalytics {
  totalAllocated: number;
  totalConsumed: number;
  totalRemaining: number;
  periodCreditsConsumed: number;
  nearLimit: number;
  exhausted: number;
  usageByFeature: { label: string; value: number; display: string }[];
  seriesCreditsConsumed: SeriesPoint[];
  highestUsage: {
    user: PlatformUserRecord;
    periodActivity: number;
    periodCredits: number;
    usagePercent: number;
    remaining: number;
  }[];
  approaching: {
    user: PlatformUserRecord;
    usagePercent: number;
    remaining: number;
    status: PlatformUsageStatus;
  }[];
}

export interface AnalyticsInsight {
  title: string;
  value: string;
  detail: string;
  tone: "green" | "amber" | "red" | "indigo" | "slate";
}

export interface RankingRow {
  id: string;
  rank: number;
  name: string;
  sublabel: string;
  value: number;
  display: string;
  workspaceHref: string;
  usageHref: string | null;
  customerHref: string | null;
}

export interface AnalyticsRankings {
  mostActive: RankingRow[];
  discovery: RankingRow[];
  leadCreation: RankingRow[];
  outreach: RankingRow[];
  creditConsumption: RankingRow[];
  opportunityCreation: RankingRow[];
}

export interface PlatformAnalyticsData {
  growth: GrowthAnalytics;
  discovery: DiscoveryAnalytics;
  leads: LeadAnalytics;
  outreach: OutreachAnalytics;
  opportunities: OpportunityAnalytics;
  subscriptions: SubscriptionAnalytics;
  credits: CreditAnalytics;
  insights: AnalyticsInsight[];
  rankings: AnalyticsRankings;
}

function computeGrowth(
  state: DemoStoreState,
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): GrowthAnalytics {
  const users = state.platformAdmin.users;
  const metrics = computeDashboardMetrics(
    state.platformAdmin,
    toDashboardRange(range)
  );
  const newRegistrations = users.filter((user) =>
    timestampInRange(user.registrationDate, range.from, range.to)
  ).length;
  const previousRegistrations = users.filter((user) =>
    timestampInRange(
      user.registrationDate,
      range.previousFrom,
      range.previousTo
    )
  ).length;
  const activeUsers = users.filter((user) => user.accountStatus === "active");
  const payingCustomers = users.filter(
    (user) =>
      user.subscriptionStatus === "active" &&
      user.subscriptionPlan !== "Trial" &&
      user.accountStatus !== "suspended"
  );

  return {
    totalUsers: users.length,
    newRegistrations,
    previousRegistrations,
    activeUsers: activeUsers.length,
    activeWorkspaces: users.filter(
      (user) => getWorkspaceStatus(user) === "active"
    ).length,
    trialSubscriptions: users.filter(
      (user) => user.subscriptionStatus === "free_trial"
    ).length,
    payingCustomers: payingCustomers.length,
    suspendedAccounts: users.filter(
      (user) => user.accountStatus === "suspended"
    ).length,
    growthRate:
      previousRegistrations > 0
        ? Math.round(
            ((newRegistrations - previousRegistrations) /
              previousRegistrations) *
              100
          )
        : null,
    series: {
      registrations: metrics.series.registrations,
      activeUsers: metrics.series.activeUsers,
      workspaces: buckets.map((bucket) => ({
        label: bucket.label,
        value: users.filter(
          (user) =>
            new Date(user.registrationDate).getTime() <= bucket.end.getTime()
        ).length,
      })),
      subscriptions: metrics.series.subscriptions,
    },
  };
}

function computeDiscovery(
  users: PlatformUserRecord[],
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): DiscoveryAnalytics {
  let periodSearches = 0;
  let periodOrganisations = 0;
  let periodContacts = 0;
  const countryTotals = new Map<string, number>();
  const topCustomers: DiscoveryAnalytics["topCustomers"] = [];

  users.forEach((user) => {
    const period = getPeriodUsage(user, range.from, range.to);
    periodSearches += period.prospectSearches;
    periodOrganisations += period.organisationsDiscovered;
    periodContacts += period.contactsDiscovered;
    const total = getDiscoveryActivity(period);
    if (total > 0) {
      topCustomers.push({
        user,
        searches: period.prospectSearches,
        organisations: period.organisationsDiscovered,
        contacts: period.contactsDiscovered,
        total,
      });
      countryTotals.set(
        user.countryName,
        (countryTotals.get(user.countryName) ?? 0) + total
      );
    }
  });

  topCustomers.sort((a, b) => b.total - a.total);

  return {
    periodSearches,
    periodOrganisations,
    periodContacts,
    seriesActivity: buckets.map((bucket) => ({
      label: bucket.label,
      value:
        sumUsageMetricInRange(
          users,
          "prospectSearches",
          bucket.start,
          bucket.end
        ) +
        sumUsageMetricInRange(
          users,
          "organisationsDiscovered",
          bucket.start,
          bucket.end
        ) +
        sumUsageMetricInRange(
          users,
          "contactsDiscovered",
          bucket.start,
          bucket.end
        ),
    })),
    seriesSearches: buckets.map((bucket) => ({
      label: bucket.label,
      value: sumUsageMetricInRange(
        users,
        "prospectSearches",
        bucket.start,
        bucket.end
      ),
    })),
    seriesContacts: buckets.map((bucket) => ({
      label: bucket.label,
      value: sumUsageMetricInRange(
        users,
        "contactsDiscovered",
        bucket.start,
        bucket.end
      ),
    })),
    countries: [...countryTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({
        label,
        value,
        display: value.toLocaleString("en-US"),
      })),
    topCustomers,
  };
}

function computeLeads(
  state: DemoStoreState,
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): LeadAnalytics {
  const users = state.platformAdmin.users;
  const platformLeadsCreated = sumUsageMetricInRange(
    users,
    "leadsCreated",
    range.from,
    range.to
  );
  const platformTopUsers = users
    .map((user) => ({
      user,
      value: getPeriodUsage(user, range.from, range.to).leadsCreated,
    }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const demoLeads = state.leads.filter((lead) =>
    timestampInRange(lead.created_at, range.from, range.to)
  );
  const statusCounts = new Map<string, number>();
  demoLeads.forEach((lead) => {
    statusCounts.set(lead.status, (statusCounts.get(lead.status) ?? 0) + 1);
  });
  const demoTopWorkspaceCounts = new Map<string, number>();
  demoLeads.forEach(() => {
    // Demo workspace lead records do not carry a workspace_id field; all
    // seeded leads belong to the primary demo workspace.
    const workspaceId = state.workspaces[0]?.id ?? "demo-workspace";
    demoTopWorkspaceCounts.set(
      workspaceId,
      (demoTopWorkspaceCounts.get(workspaceId) ?? 0) + 1
    );
  });
  const demoTopWorkspaces = [...demoTopWorkspaceCounts.entries()]
    .map(([workspaceId, count]) => {
      const info = workspaceInfoFor(state, workspaceId);
      return {
        workspaceId,
        name: info.name,
        count,
        workspaceHref: info.workspaceHref,
      };
    })
    .sort((a, b) => b.count - a.count);

  const qualified = demoLeads.filter(
    (lead) => lead.qualification_status === "qualified"
  ).length;
  const unqualified = demoLeads.filter(
    (lead) => lead.qualification_status === "unqualified"
  ).length;
  const converted = demoLeads.filter(
    (lead) => lead.status === "converted"
  ).length;
  const total = demoLeads.length;

  return {
    platformLeadsCreated,
    platformLeadSeries: buckets.map((bucket) => ({
      label: bucket.label,
      value: sumUsageMetricInRange(
        users,
        "leadsCreated",
        bucket.start,
        bucket.end
      ),
    })),
    platformTopUsers,
    demoLeadsTotal: total,
    demoNewLeads: demoLeads.filter((lead) => lead.status === "new").length,
    demoQualified: qualified,
    demoUnqualified: unqualified,
    demoConverted: converted,
    demoStatusDistribution: LEAD_STATUSES.map((status) => ({
      label: formatStatusLabel(status),
      value: statusCounts.get(status) ?? 0,
      display: (statusCounts.get(status) ?? 0).toLocaleString("en-US"),
    })),
    demoLeadSeries: buckets.map((bucket) => ({
      label: bucket.label,
      value: state.leads.filter((lead) =>
        timestampInRange(lead.created_at, bucket.start, bucket.end)
      ).length,
    })),
    qualifiedShare: total > 0 ? (qualified / total) * 100 : null,
    convertedShare: total > 0 ? (converted / total) * 100 : null,
    demoTopWorkspaces,
  };
}

function computeOutreach(
  state: DemoStoreState,
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): OutreachAnalytics {
  const users = state.platformAdmin.users;
  const platformCampaignsCreated = sumUsageMetricInRange(
    users,
    "campaignsCreated",
    range.from,
    range.to
  );
  const platformEmailActivity = sumUsageMetricInRange(
    users,
    "emailActivity",
    range.from,
    range.to
  );
  const platformAutomationExecutions = sumUsageMetricInRange(
    users,
    "automationExecutions",
    range.from,
    range.to
  );
  const platformTopUsers = users
    .map((user) => ({
      user,
      value: getOutreachActivity(getPeriodUsage(user, range.from, range.to)),
    }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const demoCampaignsCreated = state.campaigns.filter((campaign) =>
    timestampInRange(campaign.created_at, range.from, range.to)
  ).length;
  const demoCampaignsExecuted = state.campaigns.filter((campaign) => {
    const executedAt =
      campaign.approved_at ??
      (["active", "paused", "completed"].includes(campaign.status)
        ? campaign.updated_at
        : null);
    return executedAt
      ? timestampInRange(executedAt, range.from, range.to)
      : false;
  }).length;

  const recipients = Object.values(state.campaignRecipients).flat();
  const sentStatuses = new Set(["sent", "replied", "opted_out"]);
  const sentRecipients = recipients.filter(
    (recipient) =>
      sentStatuses.has(recipient.status) &&
      timestampInRange(recipient.updated_at, range.from, range.to)
  );
  const demoEmailsFailed = recipients.filter(
    (recipient) =>
      recipient.status === "failed" &&
      timestampInRange(recipient.updated_at, range.from, range.to)
  ).length;
  const smtpAccepted = Object.values(state.conversationMessages)
    .flat()
    .filter(
      (message) =>
        message.direction === "outbound" &&
        message.delivery_status === "accepted" &&
        timestampInRange(message.occurred_at, range.from, range.to)
    ).length;

  const replies = state.conversations.filter(
    (conversation) =>
      conversation.last_inbound_at !== null &&
      timestampInRange(conversation.last_inbound_at, range.from, range.to)
  ).length;
  const classifications = Object.values(state.replyClassifications)
    .flat()
    .filter((classification) =>
      timestampInRange(classification.classified_at, range.from, range.to)
    );
  const positiveReplies = classifications.filter(
    (classification) => classification.category === "positive_interest"
  ).length;
  const negativeReplies = classifications.filter((classification) =>
    ["negative_response", "unsubscribe", "complaint"].includes(
      classification.category
    )
  ).length;

  const demoStatusCounts = new Map<string, number>();
  state.campaigns
    .filter((campaign) =>
      timestampInRange(campaign.created_at, range.from, range.to)
    )
    .forEach((campaign) => {
      demoStatusCounts.set(
        campaign.status,
        (demoStatusCounts.get(campaign.status) ?? 0) + 1
      );
    });

  return {
    platformCampaignsCreated,
    platformEmailActivity,
    platformAutomationExecutions,
    platformSeriesActivity: buckets.map((bucket) => ({
      label: bucket.label,
      value:
        sumUsageMetricInRange(
          users,
          "emailActivity",
          bucket.start,
          bucket.end
        ) +
        sumUsageMetricInRange(
          users,
          "campaignsCreated",
          bucket.start,
          bucket.end
        ),
    })),
    platformTopUsers,
    demoCampaignsCreated,
    demoCampaignsExecuted,
    demoEmailsSent: sentRecipients.length,
    demoEmailsFailed,
    // No delivery/bounce receipts exist in the shared demo store.
    demoDeliveredTracked: false,
    demoBouncesTracked: false,
    demoSmtpAccepted: smtpAccepted,
    demoReplies: replies,
    demoPositiveReplies: positiveReplies,
    demoNegativeReplies: negativeReplies,
    demoReplyRate:
      sentRecipients.length > 0 ? (replies / sentRecipients.length) * 100 : null,
    demoCampaignSeries: buckets.map((bucket) => ({
      label: bucket.label,
      value: sentRecipients.filter((recipient) =>
        timestampInRange(recipient.updated_at, bucket.start, bucket.end)
      ).length,
    })),
    demoStatusDistribution: [...demoStatusCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([status, count]) => ({
        label: formatStatusLabel(status),
        value: count,
        display: count.toLocaleString("en-US"),
      })),
  };
}

function computeOpportunities(
  state: DemoStoreState,
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): OpportunityAnalytics {
  const opportunities = state.opportunities.filter((opportunity) =>
    timestampInRange(opportunity.created_at, range.from, range.to)
  );
  const open = opportunities.filter((opportunity) =>
    ["open", "qualified"].includes(opportunity.status)
  ).length;
  const won = opportunities.filter(
    (opportunity) => opportunity.status === "won"
  ).length;
  const lost = opportunities.filter((opportunity) =>
    ["lost", "disqualified"].includes(opportunity.status)
  ).length;
  const closed = won + lost;

  const workspaceCounts = new Map<string, number>();
  opportunities.forEach((opportunity) => {
    workspaceCounts.set(
      opportunity.workspace_id,
      (workspaceCounts.get(opportunity.workspace_id) ?? 0) + 1
    );
  });

  return {
    total: opportunities.length,
    open,
    won,
    lost,
    closed,
    wonShare: closed > 0 ? (won / closed) * 100 : null,
    statusDistribution: OPPORTUNITY_STATUSES.map((status) => {
      const count = opportunities.filter(
        (opportunity) => opportunity.status === status
      ).length;
      return {
        label: formatStatusLabel(status),
        value: count,
        display: count.toLocaleString("en-US"),
      };
    }),
    series: buckets.map((bucket) => ({
      label: bucket.label,
      value: state.opportunities.filter((opportunity) =>
        timestampInRange(opportunity.created_at, bucket.start, bucket.end)
      ).length,
    })),
    topWorkspaces: [...workspaceCounts.entries()]
      .map(([workspaceId, count]) => {
        const info = workspaceInfoFor(state, workspaceId);
        return {
          workspaceId,
          name: info.name,
          count,
          workspaceHref: info.workspaceHref,
        };
      })
      .sort((a, b) => b.count - a.count),
  };
}

function computeSubscriptions(
  state: DemoStoreState,
  range: AnalyticsRange
): SubscriptionAnalytics {
  const users = state.platformAdmin.users;
  const activeUsers = users.filter(
    (user) =>
      user.subscriptionStatus === "active" && user.subscriptionPlan !== "Trial"
  );
  const mrrUsd = activeUsers.reduce(
    (sum, user) => sum + getMonthlyPriceUsd(user),
    0
  );
  const paymentEvents = users.flatMap((user) => user.paymentHistory);
  const eventsInRange = paymentEvents.filter((event) =>
    timestampInRange(event.timestamp, range.from, range.to)
  );

  return {
    total: users.length,
    active: users.filter((user) => user.subscriptionStatus === "active").length,
    trial: users.filter((user) => user.subscriptionStatus === "free_trial")
      .length,
    pastDue: users.filter((user) => user.subscriptionStatus === "past_due")
      .length,
    cancelled: users.filter((user) => user.subscriptionStatus === "cancelled")
      .length,
    expired: users.filter((user) => user.subscriptionStatus === "expired")
      .length,
    mrrUsd,
    arrUsd: mrrUsd * 12,
    newSubscriptions: eventsInRange.filter((event) => event.type === "payment")
      .length,
    renewals: eventsInRange.filter((event) => event.type === "renewal").length,
    cancellations: eventsInRange.filter(
      (event) => event.type === "cancellation"
    ).length,
    failedPayments: eventsInRange.filter(
      (event) => event.type === "failed_payment"
    ).length,
    statusDistribution: [
      "free_trial",
      "active",
      "past_due",
      "cancelled",
      "expired",
    ].map((status) => {
      const count = users.filter(
        (user) => user.subscriptionStatus === status
      ).length;
      return {
        label: formatStatusLabel(status),
        value: count,
        display: count.toLocaleString("en-US"),
      };
    }),
  };
}

function computeCredits(
  state: DemoStoreState,
  range: AnalyticsRange,
  buckets: AnalyticsBucket[]
): CreditAnalytics {
  const users = state.platformAdmin.users;
  const totalAllocated = users.reduce(
    (sum, user) => sum + user.creditsAllocated,
    0
  );
  const totalConsumed = users.reduce(
    (sum, user) => sum + user.creditsConsumed,
    0
  );
  const totalRemaining = users.reduce(
    (sum, user) => sum + getRemainingCredits(user),
    0
  );
  const featureTotals = new Map<PlatformUsageMetric, number>();
  USAGE_METRICS.forEach((metric) => featureTotals.set(metric, 0));

  const highestUsage: CreditAnalytics["highestUsage"] = [];
  const approaching: CreditAnalytics["approaching"] = [];
  let nearLimit = 0;
  let exhausted = 0;

  users.forEach((user) => {
    const period = getPeriodUsage(user, range.from, range.to);
    USAGE_METRICS.forEach((metric) => {
      featureTotals.set(metric, (featureTotals.get(metric) ?? 0) + period[metric]);
    });
    const periodCredits = getPeriodCreditConsumed(user, range.from, range.to);
    const periodActivity = getActivityTotal(period);
    const remaining = getRemainingCredits(user);
    const usagePercent = getUsagePercent(user);
    const status = getUsageStatus(user);
    if (status === "approaching_limit") nearLimit += 1;
    if (remaining <= 0 || usagePercent >= 100) exhausted += 1;
    if (periodCredits > 0 || periodActivity > 0) {
      highestUsage.push({
        user,
        periodActivity,
        periodCredits,
        usagePercent,
        remaining,
      });
    }
    if (status === "approaching_limit" || status === "limit_reached") {
      approaching.push({ user, usagePercent, remaining, status });
    }
  });

  highestUsage.sort(
    (a, b) => b.periodCredits - a.periodCredits || b.periodActivity - a.periodActivity
  );
  approaching.sort((a, b) => b.usagePercent - a.usagePercent);

  return {
    totalAllocated,
    totalConsumed,
    totalRemaining,
    periodCreditsConsumed: sumCreditConsumedInRange(
      users,
      range.from,
      range.to
    ),
    nearLimit,
    exhausted,
    usageByFeature: USAGE_METRICS.map((metric) => ({
      label: PLATFORM_USAGE_LABELS[metric],
      value: featureTotals.get(metric) ?? 0,
      display: (featureTotals.get(metric) ?? 0).toLocaleString("en-US"),
    })),
    seriesCreditsConsumed: buckets.map((bucket) => ({
      label: bucket.label,
      value: sumCreditConsumedInRange(users, bucket.start, bucket.end),
    })),
    highestUsage: highestUsage.slice(0, 8),
    approaching,
  };
}

function buildRankings(
  state: DemoStoreState,
  range: AnalyticsRange
): AnalyticsRankings {
  const users = state.platformAdmin.users;
  const periodMetrics = new Map(
    users.map((user) => [user.id, getPeriodUsage(user, range.from, range.to)])
  );
  const periodCredits = new Map(
    users.map((user) => [
      user.id,
      getPeriodCreditConsumed(user, range.from, range.to),
    ])
  );

  const rankUsers = (
    valueFor: (user: PlatformUserRecord) => number
  ): RankingRow[] =>
    users
      .map((user) => ({
        user,
        value: valueFor(user),
      }))
      .filter((entry) => entry.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
      .map((entry, index) => ({
        id: entry.user.id,
        rank: index + 1,
        name: entry.user.business.name,
        sublabel: `${entry.user.name} · ${entry.user.email}`,
        value: entry.value,
        display: entry.value.toLocaleString("en-US"),
        workspaceHref: `/super-admin/workspaces?workspace=${entry.user.workspaceId}`,
        usageHref: `/super-admin/usage?customer=${entry.user.workspaceId}`,
        customerHref: `/super-admin/users?user=${entry.user.id}`,
      }));

  const demoOpportunities = state.opportunities.filter((opportunity) =>
    timestampInRange(opportunity.created_at, range.from, range.to)
  );
  const opportunityCounts = new Map<string, number>();
  demoOpportunities.forEach((opportunity) => {
    opportunityCounts.set(
      opportunity.workspace_id,
      (opportunityCounts.get(opportunity.workspace_id) ?? 0) + 1
    );
  });
  const opportunityCreation: RankingRow[] = [...opportunityCounts.entries()]
    .map(([workspaceId, count]) => {
      const info = workspaceInfoFor(state, workspaceId);
      return {
        id: workspaceId,
        rank: 0,
        name: info.name,
        sublabel: "Seeded demo workspace opportunity records",
        value: count,
        display: count.toLocaleString("en-US"),
        workspaceHref: info.workspaceHref,
        usageHref: info.usageHref,
        customerHref: info.customerHref,
      };
    })
    .sort((a, b) => b.value - a.value)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  return {
    mostActive: rankUsers((user) =>
      getActivityTotal(periodMetrics.get(user.id) ?? getPeriodUsage(user, range.from, range.to))
    ),
    discovery: rankUsers((user) =>
      getDiscoveryActivity(periodMetrics.get(user.id) ?? getPeriodUsage(user, range.from, range.to))
    ),
    leadCreation: rankUsers(
      (user) => (periodMetrics.get(user.id) ?? getPeriodUsage(user, range.from, range.to)).leadsCreated
    ),
    outreach: rankUsers((user) =>
      getOutreachActivity(periodMetrics.get(user.id) ?? getPeriodUsage(user, range.from, range.to))
    ),
    creditConsumption: rankUsers(
      (user) => periodCredits.get(user.id) ?? 0
    ),
    opportunityCreation,
  };
}

function buildInsights(
  state: DemoStoreState,
  range: AnalyticsRange,
  growth: GrowthAnalytics,
  subscriptions: SubscriptionAnalytics,
  credits: CreditAnalytics
): AnalyticsInsight[] {
  const users = state.platformAdmin.users;
  const total = users.length;
  const periodActivity = users.map((user) =>
    getActivityTotal(getPeriodUsage(user, range.from, range.to))
  );
  const lowEngagement = periodActivity.filter((value) => value === 0).length;
  const outreachAdopters = users.filter(
    (user) => user.usage.campaignsCreated > 0
  ).length;
  const automationAdopters = users.filter(
    (user) => user.usage.automationExecutions > 0
  ).length;
  const topFeatures = credits.usageByFeature
    .slice()
    .sort((a, b) => b.value - a.value)
    .slice(0, 2);

  return [
    {
      title: "Customer registration growth",
      value:
        growth.growthRate === null
          ? "No prior baseline"
          : `${growth.growthRate >= 0 ? "+" : ""}${growth.growthRate}%`,
      detail: `${growth.newRegistrations} new registrations in ${range.label} vs ${growth.previousRegistrations} in the prior period.`,
      tone: growth.growthRate !== null && growth.growthRate < 0 ? "amber" : "green",
    },
    {
      title: "Trial-to-paid conversion",
      value: "Not measurable",
      detail:
        "Demo records do not store trial conversion event history, so no conversion rate is calculated.",
      tone: "slate",
    },
    {
      title: "Subscription cancellations",
      value: `${subscriptions.cancelled} cancelled account${subscriptions.cancelled === 1 ? "" : "s"}`,
      detail: `${subscriptions.cancellations} cancellation record(s) in ${range.label}; ${subscriptions.pastDue} past-due subscription(s) currently.`,
      tone: subscriptions.cancelled > 0 || subscriptions.pastDue > 0 ? "amber" : "green",
    },
    {
      title: "Customers with high usage",
      value: `${credits.nearLimit + credits.exhausted}`,
      detail: `${credits.nearLimit} approaching credit limit (≥80%) and ${credits.exhausted} with exhausted credits.`,
      tone: credits.exhausted > 0 ? "red" : credits.nearLimit > 0 ? "amber" : "green",
    },
    {
      title: "Low platform engagement",
      value: `${lowEngagement}`,
      detail:
        "Customers with no recorded usage events in the selected period.",
      tone: lowEngagement > 0 ? "amber" : "green",
    },
    {
      title: "Outreach adoption",
      value: total > 0 ? `${Math.round((outreachAdopters / total) * 100)}%` : "Not available",
      detail: `${outreachAdopters} of ${total} customers have created at least one campaign (lifetime demo counters).`,
      tone: "indigo",
    },
    {
      title: "Automation adoption",
      value: total > 0 ? `${Math.round((automationAdopters / total) * 100)}%` : "Not available",
      detail: `${automationAdopters} of ${total} customers have recorded automation executions (lifetime demo counters).`,
      tone: "indigo",
    },
    {
      title: "Features with highest usage",
      value: topFeatures[0]?.label ?? "Not available",
      detail:
        topFeatures.length >= 2
          ? `${topFeatures[0].label}: ${topFeatures[0].display} · ${topFeatures[1].label}: ${topFeatures[1].display} in selected period.`
          : "Insufficient usage activity in the selected period.",
      tone: "indigo",
    },
  ];
}

export function computePlatformAnalytics(
  state: DemoStoreState,
  range: AnalyticsRange
): PlatformAnalyticsData {
  const buckets = getAnalyticsBuckets(range);
  const growth = computeGrowth(state, range, buckets);
  const discovery = computeDiscovery(state.platformAdmin.users, range, buckets);
  const leads = computeLeads(state, range, buckets);
  const outreach = computeOutreach(state, range, buckets);
  const opportunities = computeOpportunities(state, range, buckets);
  const subscriptions = computeSubscriptions(state, range);
  const credits = computeCredits(state, range, buckets);
  return {
    growth,
    discovery,
    leads,
    outreach,
    opportunities,
    subscriptions,
    credits,
    insights: buildInsights(
      state,
      range,
      growth,
      subscriptions,
      credits
    ),
    rankings: buildRankings(state, range),
  };
}
