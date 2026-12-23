"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBarList,
  AdminEmptyState,
  AdminLineChart,
  AdminMetricCard,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatMoney,
  adminInputClass,
  adminSelectClass,
  useAdminClientNow,
} from "@/components/admin/AdminUI";
import { refreshDemoStore, useDemoStore } from "@/lib/demo/demo-api";
import {
  ANALYTICS_RANGE_OPTIONS,
  computePlatformAnalytics,
  getAnalyticsRange,
  type AnalyticsRangeKey,
  type RankingRow,
} from "@/lib/demo/platform-analytics";
import type { SeriesPoint } from "@/lib/demo/platform-admin-metrics";
import { formatUsagePercent } from "@/lib/demo/platform-usage";
import { PLATFORM_USAGE_STATUS_LABELS } from "@/lib/demo/platform-admin-data";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function formatPercent(value: number | null): string {
  return value === null
    ? "Not available"
    : `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
}

function withPointHref(points: SeriesPoint[], href: string): SeriesPoint[] {
  return points.map((point) => ({ ...point, href }));
}

function SectionIntro({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <h2 className="text-sm font-bold text-[#111827]">{title}</h2>
      <p className="mt-0.5 text-[11px] text-[#64748B]">{description}</p>
    </div>
  );
}

function ChartCard({
  title,
  description,
  points,
  label,
  accent,
}: {
  title: string;
  description: string;
  points: SeriesPoint[];
  label: string;
  accent?: string;
}) {
  return (
    <AdminSection title={title}>
      <p className="mb-1 text-[10px] text-[#94A3B8]">{description}</p>
      <AdminLineChart points={points} label={label} accent={accent} />
    </AdminSection>
  );
}

function RankedTable({
  title,
  rows,
  valueLabel,
  emptyText,
}: {
  title: string;
  rows: RankingRow[];
  valueLabel: string;
  emptyText: string;
}) {
  return (
    <AdminSection title={title}>
      {rows.length === 0 ? (
        <p className="py-3 text-[11px] text-[#94A3B8]">{emptyText}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[430px] border-collapse text-left text-[11px]">
            <thead className="border-b border-[#F1F5F9] text-[10px] uppercase text-[#64748B]">
              <tr>
                <th className="py-1.5 pr-2">#</th>
                <th className="py-1.5 pr-2">Customer / workspace</th>
                <th className="py-1.5 pr-2 text-right">{valueLabel}</th>
                <th className="py-1.5 text-right">Links</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-2 pr-2 text-[#94A3B8]">{row.rank}</td>
                  <td className="py-2 pr-2">
                    <p className="font-semibold text-[#111827]">{row.name}</p>
                    <p className="text-[10px] text-[#64748B]">{row.sublabel}</p>
                  </td>
                  <td className="py-2 pr-2 text-right font-bold text-[#111827]">
                    {row.display}
                  </td>
                  <td className="py-2 text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      <Link
                        href={row.workspaceHref}
                        className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                      >
                        Workspace
                      </Link>
                      {row.usageHref ? (
                        <Link
                          href={row.usageHref}
                          className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                        >
                          Usage
                        </Link>
                      ) : null}
                      {row.customerHref ? (
                        <Link
                          href={row.customerHref}
                          className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                        >
                          Customer
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminSection>
  );
}

export default function PlatformAnalytics() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const now = useAdminClientNow();

  const [toast, setToast] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  const rawRange = searchParams.get("range") ?? "12m";
  const rangeKey: AnalyticsRangeKey = ANALYTICS_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as AnalyticsRangeKey)
    : "12m";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getAnalyticsRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );
  const analytics = useMemo(
    () => computePlatformAnalytics(store, range),
    [range, store]
  );
  const {
    growth,
    discovery,
    leads,
    outreach,
    opportunities,
    subscriptions,
    credits,
    insights,
    rankings,
  } = analytics;

  const updateParams = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    });
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const resetFilters = () => {
    router.replace(pathname, { scroll: false });
    setToast("Analytics filters reset to the default view.");
  };

  const handleExport = () => {
    const lines: string[] = [];
    const addRow = (...cells: (string | number)[]) => {
      lines.push(cells.map((cell) => csvCell(String(cell))).join(","));
    };

    addRow("Clientol Platform Analytics (demo / simulated data)");
    addRow("Range", range.label);
    addRow("Generated at", new Date().toLocaleString("en-GB"));
    addRow("");
    addRow("Platform growth overview");
    addRow("Metric", "Value");
    addRow("Total registered Platform Users", growth.totalUsers);
    addRow("New registrations", growth.newRegistrations);
    addRow("Active Platform Users", growth.activeUsers);
    addRow("Active workspaces", growth.activeWorkspaces);
    addRow("Trial subscriptions", growth.trialSubscriptions);
    addRow("Paying customers", growth.payingCustomers);
    addRow("Suspended accounts", growth.suspendedAccounts);
    addRow(
      "Customer growth rate vs prior period",
      growth.growthRate === null ? "Not available" : `${growth.growthRate}%`
    );
    addRow("");
    addRow("Prospect discovery analytics");
    addRow("Total prospect searches", discovery.periodSearches);
    addRow("Organisations discovered", discovery.periodOrganisations);
    addRow("Contacts discovered", discovery.periodContacts);
    addRow("");
    addRow("Lead management analytics");
    addRow("Platform-wide leads created (usage counters)", leads.platformLeadsCreated);
    addRow("Demo workspace seeded leads in period", leads.demoLeadsTotal);
    addRow("Demo workspace new leads", leads.demoNewLeads);
    addRow("Demo workspace qualified leads", leads.demoQualified);
    addRow("Demo workspace unqualified leads", leads.demoUnqualified);
    addRow("Demo workspace converted leads", leads.demoConverted);
    addRow("");
    addRow("Outreach analytics");
    addRow("Platform-wide campaigns created", outreach.platformCampaignsCreated);
    addRow("Platform-wide email activity", outreach.platformEmailActivity);
    addRow("Demo workspace campaigns created", outreach.demoCampaignsCreated);
    addRow("Demo workspace campaigns executed", outreach.demoCampaignsExecuted);
    addRow("Demo workspace emails sent", outreach.demoEmailsSent);
    addRow("Demo workspace replies", outreach.demoReplies);
    addRow("Demo workspace positive replies", outreach.demoPositiveReplies);
    addRow("Demo workspace negative replies", outreach.demoNegativeReplies);
    addRow(
      "Demo workspace reply rate",
      outreach.demoReplyRate === null
        ? "Not available"
        : `${outreach.demoReplyRate.toFixed(1)}%`
    );
    addRow("Emails delivered (tracked)", outreach.demoDeliveredTracked ? "Yes" : "Not tracked");
    addRow("Bounces (tracked)", outreach.demoBouncesTracked ? "Yes" : "Not tracked");
    addRow("");
    addRow("Opportunity analytics");
    addRow("Total opportunities (demo workspace records)", opportunities.total);
    addRow("Open / qualified opportunities", opportunities.open);
    addRow("Won opportunities", opportunities.won);
    addRow("Lost / disqualified opportunities", opportunities.lost);
    addRow(
      "Won share of closed opportunities",
      opportunities.wonShare === null
        ? "Not available"
        : `${opportunities.wonShare.toFixed(1)}%`
    );
    addRow("");
    addRow("Subscription & revenue analytics (simulated)");
    addRow("Total subscriptions", subscriptions.total);
    addRow("Active subscriptions", subscriptions.active);
    addRow("Trial subscriptions", subscriptions.trial);
    addRow("Past-due subscriptions", subscriptions.pastDue);
    addRow("Cancelled subscriptions", subscriptions.cancelled);
    addRow("Expired subscriptions", subscriptions.expired);
    addRow("MRR (simulated)", subscriptions.mrrUsd);
    addRow("ARR (simulated)", subscriptions.arrUsd);
    addRow("New subscription payment records in period", subscriptions.newSubscriptions);
    addRow("Renewal payment records in period", subscriptions.renewals);
    addRow("Cancellation records in period", subscriptions.cancellations);
    addRow("Failed payment records in period", subscriptions.failedPayments);
    addRow("");
    addRow("Credit & usage analytics (demo)");
    addRow("Total credits allocated", credits.totalAllocated);
    addRow("Total credits consumed", credits.totalConsumed);
    addRow("Total credits remaining", credits.totalRemaining);
    addRow("Credits consumed in period", credits.periodCreditsConsumed);
    addRow("Customers approaching credit limit", credits.nearLimit);
    addRow("Customers with exhausted credits", credits.exhausted);
    addRow("");
    addRow("Ranked tables");
    const rankingSections: [string, RankingRow[]][] = [
      ["Most active workspaces", rankings.mostActive],
      ["Highest prospect discovery activity", rankings.discovery],
      ["Highest lead creation", rankings.leadCreation],
      ["Highest outreach activity", rankings.outreach],
      ["Highest credit consumption", rankings.creditConsumption],
      ["Highest opportunity creation (demo records)", rankings.opportunityCreation],
    ];
    rankingSections.forEach(([title, rows]) => {
      addRow(title);
      addRow("Rank", "Workspace / customer", "Value");
      if (rows.length === 0) {
        addRow("", "No data in selected period", "");
      } else {
        rows.forEach((row) => addRow(row.rank, row.name, row.value));
      }
      addRow("");
    });

    const url = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "clientol-demo-platform-analytics.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast("Exported current-period demo analytics report to CSV.");
  };

  const leadScopeEmpty = leads.demoLeadsTotal === 0;
  const outreachScopeEmpty =
    outreach.demoCampaignsCreated === 0 &&
    outreach.demoEmailsSent === 0 &&
    outreach.demoReplies === 0;
  const opportunityScopeEmpty = opportunities.total === 0;

  return (
    <AdminShell
      title="Platform Analytics"
      subtitle="Platform-wide growth, discovery, outreach, subscription and credit analytics."
    >
      <div className="space-y-6">
        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  Platform Analytics
                </h1>
                <AdminStatusPill tone="indigo">
                  Demo / simulated data
                </AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Internal platform-wide view of Clientol growth, customer
                activity, acquisition performance, usage, subscriptions and
                simulated revenue · {range.label}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Not the customer Analytics page. All figures derive from the
                shared demo store; no collected revenue, real delivery or
                production telemetry is implied.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo store refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Date range
                </label>
                <select
                  aria-label="Analytics date range"
                  value={rangeKey}
                  onChange={(event) =>
                    updateParams({
                      range:
                        event.target.value === "12m"
                          ? null
                          : event.target.value,
                      from: null,
                      to: null,
                    })
                  }
                  className={adminSelectClass}
                >
                  {ANALYTICS_RANGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              {rangeKey === "custom" ? (
                <>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      From
                    </label>
                    <input
                      type="date"
                      aria-label="Analytics range from date"
                      value={from}
                      onChange={(event) =>
                        updateParams({ from: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      To
                    </label>
                    <input
                      type="date"
                      aria-label="Analytics range to date"
                      value={to}
                      onChange={(event) =>
                        updateParams({ to: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                </>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Analytics recomputed from the current shared demo state.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export report
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo data scope & calculation notes</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Growth, subscription, discovery, credit and platform outreach
              counters use the shared 12-customer platform demo records and
              their dated demo events.
            </li>
            <li>
              Lead status, campaign/reply and opportunity records come from the
              seeded demo workspace records dated Jan–Mar 2026. With a Last 7 /
              30 / 90 days range these records may be outside the period; choose
              Last 12 months or a custom range covering those dates.
            </li>
            <li>
              MRR, ARR, payment records, replies, SMTP acceptance and credit
              events are simulated. No money collected, real delivery or real
              customer response is implied.
            </li>
          </ul>
        </div>

        {/* B. Platform Growth Overview */}
        <section className="space-y-3">
          <SectionIntro
            title="Platform Growth Overview"
            description="Registered Platform Users, activation, workspaces and subscription growth in the selected period."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminMetricCard
              label="Total Registered Users"
              value={growth.totalUsers.toLocaleString("en-US")}
              filterHref="/super-admin/users"
              tone="indigo"
              hint="Demo platform-user records"
            />
            <AdminMetricCard
              label="New Registrations"
              value={growth.newRegistrations.toLocaleString("en-US")}
              filterHref="/super-admin/users?sort=registered_desc"
              tone="indigo"
              hint={`${range.label} · ${growth.previousRegistrations} in prior period`}
            />
            <AdminMetricCard
              label="Active Platform Users"
              value={growth.activeUsers.toLocaleString("en-US")}
              filterHref="/super-admin/users?status=active"
              tone="green"
              hint="Account status active"
            />
            <AdminMetricCard
              label="Active Workspaces"
              value={growth.activeWorkspaces.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces?status=active"
              tone="green"
              hint="Workspace operational status active"
            />
            <AdminMetricCard
              label="Trial Subscriptions"
              value={growth.trialSubscriptions.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=free_trial"
              tone="amber"
              hint="Subscription status free trial"
            />
            <AdminMetricCard
              label="Paying Customers"
              value={growth.payingCustomers.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=active"
              tone="green"
              hint="Active paid non-trial, not suspended"
            />
            <AdminMetricCard
              label="Suspended Accounts"
              value={growth.suspendedAccounts.toLocaleString("en-US")}
              filterHref="/super-admin/users?status=suspended"
              tone="red"
              hint="Account status suspended"
            />
            <AdminMetricCard
              label="Customer Growth Rate"
              value={
                growth.growthRate === null
                  ? "No baseline"
                  : `${growth.growthRate >= 0 ? "+" : ""}${growth.growthRate}%`
              }
              filterHref="/super-admin/users?sort=registered_desc"
              tone={
                growth.growthRate !== null && growth.growthRate < 0
                  ? "amber"
                  : "green"
              }
              hint="New registrations vs prior equal-length period"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ChartCard
              title="User registration trend"
              description="New demo registrations per bucket; click a point to open User Management."
              points={withPointHref(
                growth.series.registrations,
                "/super-admin/users?sort=registered_desc"
              )}
              label="User registration trend"
            />
            <ChartCard
              title="Active user trend"
              description="Active demo Platform Users at each bucket end; click a point to view active users."
              points={withPointHref(
                growth.series.activeUsers,
                "/super-admin/users?status=active"
              )}
              label="Active user trend"
              accent="#059669"
            />
            <ChartCard
              title="Workspace growth"
              description="Cumulative demo workspaces created by bucket end; click a point to open Workspace Management."
              points={withPointHref(
                growth.series.workspaces,
                "/super-admin/workspaces"
              )}
              label="Workspace growth"
              accent="#0284C7"
            />
            <ChartCard
              title="Subscription growth"
              description="Paid/active or past-due non-trial subscriptions by bucket end; click a point to open Subscription & Billing."
              points={withPointHref(
                growth.series.subscriptions,
                "/super-admin/subscriptions"
              )}
              label="Subscription growth"
              accent="#D97706"
            />
          </div>
        </section>

        {/* C. Prospect Discovery Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Prospect Discovery Analytics"
            description="Discovery activity from shared demo usage counters. Counts are discovered demo records, not verified prospects."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminMetricCard
              label="Total Prospect Searches"
              value={discovery.periodSearches.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint={`${range.label} · demo usage events`}
            />
            <AdminMetricCard
              label="Organisations Discovered"
              value={discovery.periodOrganisations.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint="Not implied verified prospects"
            />
            <AdminMetricCard
              label="Contacts Discovered"
              value={discovery.periodContacts.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint="Demo discovery activity"
            />
            <AdminMetricCard
              label="Discovery Activity"
              value={(
                discovery.periodSearches +
                discovery.periodOrganisations +
                discovery.periodContacts
              ).toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="slate"
              hint="Searches + organisations + contacts"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ChartCard
              title="Discovery activity over time"
              description="Searches + organisations discovered + contacts discovered per bucket; click a point to open Credit & Usage."
              points={withPointHref(
                discovery.seriesActivity,
                "/super-admin/usage"
              )}
              label="Discovery activity trend"
            />
            <ChartCard
              title="Prospect discovery trends"
              description="Prospect searches per bucket; click a point to open Credit & Usage."
              points={withPointHref(
                discovery.seriesSearches,
                "/super-admin/usage"
              )}
              label="Prospect searches trend"
              accent="#7C3AED"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <AdminSection title="Countries with discovery activity">
              <p className="mb-2 text-[10px] text-[#94A3B8]">
                Customer countries with discovery activity in the selected
                period (not prospect countries).
              </p>
              {discovery.countries.length === 0 ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No discovery activity in the selected period.
                </p>
              ) : (
                <AdminBarList items={discovery.countries} />
              )}
            </AdminSection>
            <AdminSection title="Top discovery activity by customer">
              {discovery.topCustomers.length === 0 ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No discovery activity in the selected period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[430px] border-collapse text-left text-[11px]">
                    <thead className="border-b border-[#F1F5F9] text-[10px] uppercase text-[#64748B]">
                      <tr>
                        <th className="py-1.5 pr-2">Customer / workspace</th>
                        <th className="py-1.5 pr-2 text-right">Searches</th>
                        <th className="py-1.5 pr-2 text-right">Contacts</th>
                        <th className="py-1.5 text-right">Links</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {discovery.topCustomers.slice(0, 6).map((row) => (
                        <tr key={row.user.id}>
                          <td className="py-2 pr-2">
                            <p className="font-semibold text-[#111827]">
                              {row.user.business.name}
                            </p>
                            <p className="text-[10px] text-[#64748B]">
                              {row.user.name} · {row.total.toLocaleString("en-US")} total activity
                            </p>
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {row.searches.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {row.contacts.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 text-right">
                            <div className="flex justify-end gap-1">
                              <Link
                                href={`/super-admin/workspaces?workspace=${row.user.workspaceId}`}
                                className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                              >
                                Workspace
                              </Link>
                              <Link
                                href={`/super-admin/usage?customer=${row.user.workspaceId}`}
                                className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                              >
                                Usage
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>
          </div>
        </section>

        {/* D. Lead Management Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Lead Management Analytics"
            description="Platform-wide lead creation uses shared usage counters; status breakdown uses existing seeded demo workspace lead records and existing lead statuses."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminMetricCard
              label="Leads Created (platform)"
              value={leads.platformLeadsCreated.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint={`${range.label} · usage counters`}
            />
            <AdminMetricCard
              label="New Leads (demo records)"
              value={leads.demoNewLeads.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="slate"
              hint="Seeded workspace status = new"
            />
            <AdminMetricCard
              label="Qualified Leads (demo records)"
              value={leads.demoQualified.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="green"
              hint="Existing qualification_status = qualified"
            />
            <AdminMetricCard
              label="Unqualified Leads (demo records)"
              value={leads.demoUnqualified.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="amber"
              hint="Existing qualification_status = unqualified"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ChartCard
              title="Platform lead creation trend"
              description="Platform-wide leads-created usage counter per bucket; click a point to open Credit & Usage."
              points={withPointHref(leads.platformLeadSeries, "/super-admin/usage")}
              label="Platform lead creation trend"
            />
            <ChartCard
              title="Demo workspace lead creation trend"
              description="Seeded demo workspace lead records created per bucket; click a point to open Workspace Management."
              points={withPointHref(leads.demoLeadSeries, "/super-admin/workspaces")}
              label="Demo workspace lead creation trend"
              accent="#0891B2"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <AdminSection title="Leads by status (demo workspace records)">
              {leadScopeEmpty ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No seeded lead records fall in the selected period. Seeded
                  workspace records are dated Jan–Mar 2026; choose Last 12
                  months or a custom range covering those dates.
                </p>
              ) : (
                <AdminBarList items={leads.demoStatusDistribution} />
              )}
            </AdminSection>
            <AdminSection title="Demo lead conversion indicators">
              {leadScopeEmpty ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No seeded lead records in the selected period; conversion
                  indicators are unavailable.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-[10px] text-[#94A3B8]">
                    Calculated only from seeded demo workspace lead records in
                    the selected period ({leads.demoLeadsTotal} record
                    {leads.demoLeadsTotal === 1 ? "" : "s"}). No new funnel is
                    invented.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[#F1F5F9] bg-white p-3">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        Qualified share
                      </p>
                      <p className="mt-1 text-lg font-bold text-[#111827]">
                        {formatPercent(leads.qualifiedShare)}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {leads.demoQualified} qualified of {leads.demoLeadsTotal}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#F1F5F9] bg-white p-3">
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        Converted share
                      </p>
                      <p className="mt-1 text-lg font-bold text-[#111827]">
                        {formatPercent(leads.convertedShare)}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {leads.demoConverted} converted of {leads.demoLeadsTotal}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </AdminSection>
            <AdminSection title="Top workspaces by lead creation">
              {leads.platformTopUsers.length === 0 ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No platform lead creation activity in the selected period.
                </p>
              ) : (
                <div className="space-y-2">
                  {leads.platformTopUsers.slice(0, 5).map((entry, index) => (
                    <div
                      key={entry.user.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-[#111827]">
                          {index + 1}. {entry.user.business.name}
                        </p>
                        <p className="truncate text-[10px] text-[#64748B]">
                          {entry.user.name}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#111827]">
                          {entry.value.toLocaleString("en-US")}
                        </span>
                        <Link
                          href={`/super-admin/workspaces?workspace=${entry.user.workspaceId}`}
                          className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          </div>
          {leadScopeEmpty ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white">
              <AdminEmptyState
                icon="groups"
                title="No seeded demo lead records in this period"
                description="Seeded demo workspace lead records are dated Jan–Mar 2026. Select Last 12 months or a custom range covering those dates to view status breakdown."
              />
            </div>
          ) : null}
        </section>

        {/* E. Outreach Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Outreach Analytics"
            description="Platform-wide outreach activity counters are separated from seeded demo workspace campaign, recipient and reply records. Replies are simulated demo classifications, not real customer responses."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminMetricCard
              label="Campaigns Created (platform)"
              value={outreach.platformCampaignsCreated.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint={`${range.label} · usage counters`}
            />
            <AdminMetricCard
              label="Email Activity (platform)"
              value={outreach.platformEmailActivity.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint="Simulated email activity events"
            />
            <AdminMetricCard
              label="Automation Executions"
              value={outreach.platformAutomationExecutions.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="slate"
              hint="Simulated automation activity"
            />
            <AdminMetricCard
              label="Campaigns Created (demo records)"
              value={outreach.demoCampaignsCreated.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="slate"
              hint="Seeded demo workspace campaign records"
            />
          </div>
          <ChartCard
            title="Outreach activity trend"
            description="Platform-wide email activity + campaigns created per bucket; click a point to open Credit & Usage."
            points={withPointHref(
              outreach.platformSeriesActivity,
              "/super-admin/usage"
            )}
            label="Outreach activity trend"
            accent="#059669"
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <AdminMetricCard
              label="Campaigns Executed"
              value={outreach.demoCampaignsExecuted.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="indigo"
              hint="Approved/active demo campaign records"
            />
            <AdminMetricCard
              label="Emails Sent"
              value={outreach.demoEmailsSent.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="indigo"
              hint="Demo recipient status sent/replied/opted out"
            />
            <AdminMetricCard
              label="Emails Delivered"
              value="Not tracked"
              tone="slate"
              hint={
                outreach.demoSmtpAccepted > 0
                  ? `Delivery receipts absent · ${outreach.demoSmtpAccepted} SMTP-accepted demo message(s)`
                  : "No delivery receipts in demo model"
              }
              title="Delivery receipts are not tracked in the demo store. SMTP acceptance is not the same as delivery."
            />
            <AdminMetricCard
              label="Bounces"
              value="Not tracked"
              tone="slate"
              hint={`${outreach.demoEmailsFailed} failed recipient record(s) in range`}
              title="Bounce receipts are not tracked in the demo store; failed recipient records are shown separately."
            />
            <AdminMetricCard
              label="Replies"
              value={outreach.demoReplies.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="indigo"
              hint="Simulated demo replies with inbound timestamps"
            />
            <AdminMetricCard
              label="Reply Rate"
              value={formatPercent(outreach.demoReplyRate)}
              filterHref="/super-admin/workspaces"
              tone="slate"
              hint="Replies ÷ demo emails sent; n/a when denominator is zero"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <AdminMetricCard
              label="Positive Replies"
              value={outreach.demoPositiveReplies.toLocaleString("en-US")}
              tone="green"
              hint="Demo classification: positive_interest"
            />
            <AdminMetricCard
              label="Negative Replies"
              value={outreach.demoNegativeReplies.toLocaleString("en-US")}
              tone="red"
              hint="Demo classifications: negative/unsubscribe/complaint"
            />
            <AdminMetricCard
              label="Failed Recipient Records"
              value={outreach.demoEmailsFailed.toLocaleString("en-US")}
              tone="amber"
              hint="Demo campaign recipient status = failed"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ChartCard
              title="Demo emails sent trend"
              description="Seeded demo recipient records in sent/replied/opted-out states by updated date; click a point to open Workspace Management."
              points={withPointHref(
                outreach.demoCampaignSeries,
                "/super-admin/workspaces"
              )}
              label="Demo emails sent trend"
              accent="#0284C7"
            />
            <AdminSection title="Demo campaign status distribution">
              {outreachScopeEmpty ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No seeded campaign, sent-recipient or reply records fall in
                  the selected period. Seeded workspace records are dated
                  Jan–Mar 2026.
                </p>
              ) : (
                <>
                  <AdminBarList items={outreach.demoStatusDistribution} />
                  <p className="mt-3 text-[10px] text-[#94A3B8]">
                    Delivery and bounce tracking are not available in the demo
                    model. SMTP acceptance ({outreach.demoSmtpAccepted}) is
                    shown only as a demo technical status, not verified
                    delivery.
                  </p>
                </>
              )}
            </AdminSection>
          </div>
          {outreachScopeEmpty ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white">
              <AdminEmptyState
                icon="mark_email_read"
                title="No seeded demo outreach records in this period"
                description="Seeded demo workspace campaign, recipient and reply records are dated Feb–Mar 2026. Select Last 12 months or a custom range covering those dates."
              />
            </div>
          ) : null}
        </section>

        {/* F. Opportunity Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Opportunity Analytics"
            description="Opportunity metrics use existing seeded demo workspace opportunity records and existing opportunity statuses. Customer opportunity values are never presented as Clientol revenue."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <AdminMetricCard
              label="Total Opportunities"
              value={opportunities.total.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="indigo"
              hint={`${range.label} · demo workspace records`}
            />
            <AdminMetricCard
              label="Open / Qualified"
              value={opportunities.open.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="indigo"
              hint="Existing status open or qualified"
            />
            <AdminMetricCard
              label="Won Opportunities"
              value={opportunities.won.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="green"
              hint="Existing status won"
            />
            <AdminMetricCard
              label="Lost / Disqualified"
              value={opportunities.lost.toLocaleString("en-US")}
              filterHref="/super-admin/workspaces"
              tone="red"
              hint="Existing status lost or disqualified"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <AdminSection title="Opportunity status distribution">
              {opportunityScopeEmpty ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No seeded opportunity records fall in the selected period.
                  Seeded demo workspace records are dated Feb–Mar 2026.
                </p>
              ) : (
                <AdminBarList items={opportunities.statusDistribution} />
              )}
            </AdminSection>
            <div className="lg:col-span-2">
              <ChartCard
                title="Opportunity creation trend"
                description="Seeded demo workspace opportunity records created per bucket; click a point to open Workspace Management."
                points={withPointHref(
                  opportunities.series,
                  "/super-admin/workspaces"
                )}
                label="Opportunity creation trend"
                accent="#7C3AED"
              />
            </div>
          </div>
          <AdminSection title="Conversion indicator">
            {opportunityScopeEmpty ? (
              <p className="py-2 text-[11px] text-[#94A3B8]">
                No seeded opportunity records in the selected period.
              </p>
            ) : (
              <p className="text-[11px] text-[#475569]">
                Won share of closed demo opportunities:{" "}
                <strong className="text-[#111827]">
                  {formatPercent(opportunities.wonShare)}
                </strong>{" "}
                ({opportunities.won} won of {opportunities.closed} closed;
                valid denominator only when closed &gt; 0). Customer
                opportunity estimated values are not presented as Clientol SaaS
                revenue.
              </p>
            )}
          </AdminSection>
          {opportunityScopeEmpty ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white">
              <AdminEmptyState
                icon="handshake"
                title="No seeded demo opportunity records in this period"
                description="Seeded demo workspace opportunity records are dated Feb–Mar 2026. Select Last 12 months or a custom range covering those dates."
              />
            </div>
          ) : null}
        </section>

        {/* G. Subscription & Revenue Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Subscription & Revenue Analytics"
            description="Reuses Batch A2 shared subscription records. MRR and ARR are simulated plan-price run rates, not collected revenue."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
            <AdminMetricCard
              label="Total Subscriptions"
              value={subscriptions.total.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions"
              tone="indigo"
              hint="Demo subscription records"
            />
            <AdminMetricCard
              label="Active Subscriptions"
              value={subscriptions.active.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=active"
              tone="green"
              hint="Subscription status active"
            />
            <AdminMetricCard
              label="Trial Subscriptions"
              value={subscriptions.trial.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=free_trial"
              tone="amber"
              hint="Not counted as paying"
            />
            <AdminMetricCard
              label="Past Due"
              value={subscriptions.pastDue.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=past_due"
              tone="red"
              hint="Subscription status past due"
            />
            <AdminMetricCard
              label="Cancelled"
              value={subscriptions.cancelled.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=cancelled"
              tone="slate"
              hint="Subscription status cancelled"
            />
            <AdminMetricCard
              label="Expired"
              value={subscriptions.expired.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=expired"
              tone="slate"
              hint="Subscription status expired"
            />
            <AdminMetricCard
              label="MRR (Simulated)"
              value={adminFormatMoney(subscriptions.mrrUsd)}
              filterHref="/super-admin/subscriptions?status=active"
              tone="green"
              hint="Active paid non-trial monthly plan price"
            />
            <AdminMetricCard
              label="ARR (Simulated)"
              value={adminFormatMoney(subscriptions.arrUsd)}
              tone="indigo"
              hint="MRR × 12 · not collected revenue"
            />
            <AdminMetricCard
              label="New Subscription Records"
              value={subscriptions.newSubscriptions.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions"
              tone="indigo"
              hint={`Payment records in ${range.label} · simulated`}
            />
            <AdminMetricCard
              label="Renewal Records"
              value={subscriptions.renewals.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions"
              tone="indigo"
              hint={`Simulated payment events in ${range.label}`}
            />
            <AdminMetricCard
              label="Cancellation Records"
              value={subscriptions.cancellations.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?status=cancelled"
              tone="slate"
              hint={`Simulated cancellation events in ${range.label}`}
            />
            <AdminMetricCard
              label="Failed Payment Records"
              value={subscriptions.failedPayments.toLocaleString("en-US")}
              filterHref="/super-admin/subscriptions?payment=failed"
              tone="red"
              hint={`Simulated failed payment events in ${range.label}`}
            />
          </div>
          <AdminSection title="Subscription status distribution">
            <AdminBarList items={subscriptions.statusDistribution} />
            <p className="mt-3 text-[10px] text-[#94A3B8]">
              Trial, past-due, cancelled and expired subscriptions are not
              counted as paying or in MRR. Payment records are simulated; no
              payment gateway or invoice provider is connected.
            </p>
          </AdminSection>
        </section>

        {/* H. Credit & Usage Analytics */}
        <section className="space-y-3">
          <SectionIntro
            title="Credit & Usage Analytics"
            description="Reuses the A3 Credit & Usage model: allocations, tracked consumption, explicit Admin adjustments, usage counters and simulated credit events."
          />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <AdminMetricCard
              label="Credits Allocated"
              value={credits.totalAllocated.toLocaleString("en-US")}
              filterHref="/super-admin/usage?sort=allocated_desc"
              tone="indigo"
              hint="Current demo snapshot"
            />
            <AdminMetricCard
              label="Credits Consumed"
              value={credits.totalConsumed.toLocaleString("en-US")}
              filterHref="/super-admin/usage?sort=consumed_desc"
              tone="amber"
              hint="Lifetime tracked consumption"
            />
            <AdminMetricCard
              label="Credits Remaining"
              value={credits.totalRemaining.toLocaleString("en-US")}
              filterHref="/super-admin/usage?sort=remaining_desc"
              tone="green"
              hint="Allocated − consumed + adjustments"
            />
            <AdminMetricCard
              label="Credits Consumed in Period"
              value={credits.periodCreditsConsumed.toLocaleString("en-US")}
              filterHref="/super-admin/usage"
              tone="indigo"
              hint={`Simulated credit events in ${range.label}`}
            />
            <AdminMetricCard
              label="Approaching Limit"
              value={credits.nearLimit.toLocaleString("en-US")}
              filterHref="/super-admin/usage?usageStatus=approaching_limit"
              tone="amber"
              hint="Usage status approaching limit"
            />
            <AdminMetricCard
              label="Exhausted Credits"
              value={credits.exhausted.toLocaleString("en-US")}
              filterHref="/super-admin/usage?usageStatus=limit_reached"
              tone="red"
              hint="Remaining ≤ 0 or ≥100% consumed"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <AdminSection title="Usage by feature">
              <p className="mb-2 text-[10px] text-[#94A3B8]">
                Activity counts from shared usage events in {range.label}; not
                credits.
              </p>
              <AdminBarList items={credits.usageByFeature} />
            </AdminSection>
            <ChartCard
              title="Credit consumption trend"
              description="Simulated credit consumption events per bucket; click a point to open Credit & Usage."
              points={withPointHref(
                credits.seriesCreditsConsumed,
                "/super-admin/usage?sort=consumed_desc"
              )}
              label="Credit consumption trend"
              accent="#D97706"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <AdminSection title="Highest usage customers">
              {credits.highestUsage.length === 0 ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No usage or credit events in the selected period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
                    <thead className="border-b border-[#F1F5F9] text-[10px] uppercase text-[#64748B]">
                      <tr>
                        <th className="py-1.5 pr-2">Customer / workspace</th>
                        <th className="py-1.5 pr-2 text-right">Activity</th>
                        <th className="py-1.5 pr-2 text-right">Credits (period)</th>
                        <th className="py-1.5 pr-2 text-right">Usage %</th>
                        <th className="py-1.5 text-right">Links</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {credits.highestUsage.slice(0, 6).map((row) => (
                        <tr key={row.user.id}>
                          <td className="py-2 pr-2">
                            <p className="font-semibold text-[#111827]">
                              {row.user.business.name}
                            </p>
                            <p className="text-[10px] text-[#64748B]">
                              {row.user.name} · {row.user.subscriptionPlan}
                            </p>
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {row.periodActivity.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {row.periodCredits.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pr-2 text-right">
                            {formatUsagePercent(row.usagePercent)}
                          </td>
                          <td className="py-2 text-right">
                            <div className="flex justify-end gap-1">
                              <Link
                                href={`/super-admin/usage?customer=${row.user.workspaceId}`}
                                className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                              >
                                Usage
                              </Link>
                              <Link
                                href={`/super-admin/workspaces?workspace=${row.user.workspaceId}`}
                                className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                              >
                                Workspace
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminSection>
            <AdminSection title="Customers approaching or at credit limit">
              {credits.approaching.length === 0 ? (
                <p className="py-3 text-[11px] text-[#94A3B8]">
                  No customers are approaching or at their credit limit in the
                  current snapshot.
                </p>
              ) : (
                <div className="space-y-2">
                  {credits.approaching.map((row) => (
                    <div
                      key={row.user.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                    >
                      <div>
                        <p className="text-[11px] font-bold text-[#111827]">
                          {row.user.business.name}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.user.name} · {row.user.subscriptionPlan} ·{" "}
                          {formatUsagePercent(row.usagePercent)} used ·{" "}
                          {row.remaining.toLocaleString("en-US")} remaining
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AdminStatusPill
                          tone={
                            row.status === "limit_reached" ? "red" : "amber"
                          }
                        >
                          {PLATFORM_USAGE_STATUS_LABELS[row.status]}
                        </AdminStatusPill>
                        <Link
                          href={`/super-admin/usage?customer=${row.user.workspaceId}`}
                          className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                        >
                          View usage
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          </div>
        </section>

        {/* I. Platform Performance Insights */}
        <section className="space-y-3">
          <SectionIntro
            title="Platform Performance Insights"
            description="Operational insights derived from shared demo records only. Unsupported calculations are labelled unavailable instead of inferred."
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {insights.map((insight) => (
              <div
                key={insight.title}
                className="rounded-xl border border-[#E5E7EB] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">
                    {insight.title}
                  </p>
                  <AdminStatusPill tone={insight.tone}>Derived</AdminStatusPill>
                </div>
                <p className="mt-2 text-lg font-bold text-[#111827]">
                  {insight.value}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#64748B]">
                  {insight.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* J. Top Customer / Workspace Performance */}
        <section className="space-y-3">
          <SectionIntro
            title="Top Customer / Workspace Performance"
            description="Ranked from comparable values available in the shared demo store. Rows link to the appropriate Admin detail view."
          />
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <RankedTable
              title="Most active workspaces"
              rows={rankings.mostActive}
              valueLabel="Activity"
              emptyText="No platform usage activity in the selected period."
            />
            <RankedTable
              title="Highest prospect discovery activity"
              rows={rankings.discovery}
              valueLabel="Discovery"
              emptyText="No discovery activity in the selected period."
            />
            <RankedTable
              title="Highest lead creation"
              rows={rankings.leadCreation}
              valueLabel="Leads"
              emptyText="No lead creation activity in the selected period."
            />
            <RankedTable
              title="Highest outreach activity"
              rows={rankings.outreach}
              valueLabel="Outreach"
              emptyText="No outreach activity in the selected period."
            />
            <RankedTable
              title="Highest credit consumption"
              rows={rankings.creditConsumption}
              valueLabel="Credits (period)"
              emptyText="No credit consumption events in the selected period."
            />
            <RankedTable
              title="Highest opportunity creation"
              rows={rankings.opportunityCreation}
              valueLabel="Opportunities"
              emptyText="No seeded demo workspace opportunity records in the selected period. Platform-wide opportunity counters are not stored in the demo model."
            />
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
