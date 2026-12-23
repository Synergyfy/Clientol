"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminActionButton,
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminEmptyState,
  AdminMetricCard,
  AdminPagination,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
  useAdminClientNow,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { refreshDemoStore, useDemoStore } from "@/lib/demo/demo-api";
import {
  getCreditAdjustmentTotal,
  getOutreachActivityCount,
  getRemainingCredits,
  getUsagePercent,
  getUsageStatus,
  getWorkspaceStatus,
  PLATFORM_USAGE_LABELS,
  PLATFORM_USAGE_STATUS_LABELS,
  type PlatformPlanName,
  type PlatformUsageMetric,
  type PlatformUsageStatus,
  type PlatformWorkspaceStatus,
} from "@/lib/demo/platform-admin-data";
import { creditOperations } from "@/lib/demo/platform-admin-operations";
import {
  computeUsageSummary,
  formatUsagePercent,
  getAdminActivity,
  getCreditHistory,
  getLastActivityIso,
  getPeriodUsage,
  getUsageHistory,
  getUsageRange,
  hasInitialAllocationEvent,
  hasUsageActivityInRange,
  USAGE_RANGE_OPTIONS,
  type UsageRangeKey,
} from "@/lib/demo/platform-usage";

const PAGE_SIZE = 8;
const PLANS: PlatformPlanName[] = ["Trial", "Starter", "Growth", "Scale"];
const USAGE_STATUSES: PlatformUsageStatus[] = [
  "normal",
  "approaching_limit",
  "limit_reached",
  "restricted",
  "suspended",
];
const WORKSPACE_STATUSES: PlatformWorkspaceStatus[] = [
  "active",
  "suspended",
  "restricted",
  "pending_setup",
];
const SUBSCRIPTION_STATUSES = [
  "free_trial",
  "active",
  "past_due",
  "cancelled",
  "expired",
];
const SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "consumed_desc", label: "Credits consumed (high → low)" },
  { value: "consumed_asc", label: "Credits consumed (low → high)" },
  { value: "allocated_desc", label: "Credits allocated (high → low)" },
  { value: "allocated_asc", label: "Credits allocated (low → high)" },
  { value: "remaining_desc", label: "Remaining credits (high → low)" },
  { value: "remaining_asc", label: "Remaining credits (low → high)" },
  { value: "usage_desc", label: "Usage % (high → low)" },
  { value: "usage_asc", label: "Usage % (low → high)" },
  { value: "activity_desc", label: "Last activity (newest)" },
  { value: "activity_asc", label: "Last activity (oldest)" },
];
const USAGE_METRICS = Object.keys(
  PLATFORM_USAGE_LABELS
) as PlatformUsageMetric[];

type DrawerTab =
  | "overview"
  | "usage_history"
  | "credit_history"
  | "admin_activity";
type ConfirmMode = "adjust" | null;

const usageTone = (status: PlatformUsageStatus) =>
  status === "normal"
    ? "green"
    : status === "approaching_limit"
      ? "amber"
      : status === "limit_reached"
        ? "red"
        : status === "restricted"
          ? "indigo"
          : "red";

const workspaceTone = (status: PlatformWorkspaceStatus) =>
  status === "active"
    ? "green"
    : status === "suspended"
      ? "red"
      : status === "restricted"
        ? "indigo"
        : "amber";

const subscriptionTone = (status: string) =>
  status === "active"
    ? "green"
    : status === "free_trial"
      ? "amber"
      : status === "past_due"
        ? "red"
        : "slate";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export default function UsageManagement() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const users = store.platformAdmin.users;
  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [adjustType, setAdjustType] = useState<"add" | "deduct">("add");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustNote, setAdjustNote] = useState("");

  const rawRange = searchParams.get("range") ?? "30d";
  const rangeKey: UsageRangeKey = USAGE_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as UsageRangeKey)
    : "30d";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getUsageRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );

  const search = searchParams.get("search") ?? "";
  const planFilter = searchParams.get("plan") ?? "all";
  const usageStatusFilter = searchParams.get("usageStatus") ?? "all";
  const workspaceStatusFilter = searchParams.get("workspaceStatus") ?? "all";
  const subscriptionFilter = searchParams.get("subscription") ?? "all";
  const countryFilter = searchParams.get("country") ?? "all";
  const sort = searchParams.get("sort") ?? "consumed_desc";
  const selectedCustomerId = searchParams.get("customer");
  const selectedUser = users.find(
    (user) =>
      user.workspaceId === selectedCustomerId || user.id === selectedCustomerId
  );

  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "" || value === "all") params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) params.delete("page");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openCustomer = (
    workspaceId: string,
    tab: DrawerTab = "overview"
  ) => {
    const target = users.find((user) => user.workspaceId === workspaceId);
    if (!target) return;
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setAdjustType("add");
    setAdjustAmount("");
    setAdjustReason("");
    setAdjustNote("");
    updateParams({ customer: workspaceId }, false);
  };

  const closeDrawer = () => {
    setDrawerTab("overview");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ customer: null }, false);
  };

  const openAdjust = () => {
    setErrorMessage(null);
    setAdjustType("add");
    setAdjustAmount("");
    setAdjustReason("");
    setAdjustNote("");
    setConfirmMode("adjust");
  };

  const summary = useMemo(
    () => computeUsageSummary(users, range),
    [range, users]
  );

  const countries = useMemo(
    () => [...new Set(users.map((user) => user.country))].sort(),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = users.filter((user) => {
      if (q) {
        const matches =
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q) ||
          user.business.name.toLowerCase().includes(q) ||
          user.workspaceId.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (planFilter !== "all" && user.subscriptionPlan !== planFilter)
        return false;
      if (
        usageStatusFilter !== "all" &&
        getUsageStatus(user) !== usageStatusFilter
      )
        return false;
      if (
        workspaceStatusFilter !== "all" &&
        getWorkspaceStatus(user) !== workspaceStatusFilter
      )
        return false;
      if (
        subscriptionFilter !== "all" &&
        user.subscriptionStatus !== subscriptionFilter
      )
        return false;
      if (countryFilter !== "all" && user.country !== countryFilter)
        return false;
      if (!hasUsageActivityInRange(user, range.from, range.to)) return false;
      return true;
    });

    result.sort((a, b) => {
      const allocatedDiff = a.creditsAllocated - b.creditsAllocated;
      const consumedDiff = a.creditsConsumed - b.creditsConsumed;
      const remainingDiff = getRemainingCredits(a) - getRemainingCredits(b);
      const usageDiff = getUsagePercent(a) - getUsagePercent(b);
      const activityDiff = getLastActivityIso(a).localeCompare(
        getLastActivityIso(b)
      );
      if (sort === "allocated_desc") return -allocatedDiff;
      if (sort === "allocated_asc") return allocatedDiff;
      if (sort === "consumed_asc") return consumedDiff;
      if (sort === "remaining_desc") return -remainingDiff;
      if (sort === "remaining_asc") return remainingDiff;
      if (sort === "usage_desc") return -usageDiff;
      if (sort === "usage_asc") return usageDiff;
      if (sort === "activity_desc") return -activityDiff;
      if (sort === "activity_asc") return activityDiff;
      return -consumedDiff;
    });
    return result;
  }, [
    countryFilter,
    planFilter,
    range.from,
    range.to,
    search,
    sort,
    subscriptionFilter,
    usageStatusFilter,
    users,
    workspaceStatusFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const page = Math.min(
    Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1),
    pageCount
  );
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExport = () => {
    const header = [
      "Workspace ID",
      "Customer Name",
      "Email",
      "Workspace Name",
      "Plan",
      "Workspace Status",
      "Subscription Status",
      "Usage Status",
      "Credits Allocated",
      "Credits Consumed",
      "Credits Remaining",
      "Usage %",
      "Credits Adjustments",
      "Prospect Searches (period)",
      "Organisations Discovered (period)",
      "Contacts Discovered (period)",
      "Leads Created (period)",
      "Outreach Activity (period)",
      "Automation Executions (period)",
      "AI Requests (period)",
      "Last Activity",
      "Date Range",
    ];
    const rows = filtered.map((user) => {
      const period = getPeriodUsage(user, range.from, range.to);
      return [
        user.workspaceId,
        user.name,
        user.email,
        user.business.name,
        user.subscriptionPlan,
        getWorkspaceStatus(user),
        user.subscriptionStatus,
        getUsageStatus(user),
        String(user.creditsAllocated),
        String(user.creditsConsumed),
        String(getRemainingCredits(user)),
        formatUsagePercent(getUsagePercent(user)),
        String(getCreditAdjustmentTotal(user)),
        String(period.prospectSearches),
        String(period.organisationsDiscovered),
        String(period.contactsDiscovered),
        String(period.leadsCreated),
        String(getOutreachActivityCount(period)),
        String(period.automationExecutions),
        String(period.aiRequests),
        getLastActivityIso(user),
        range.label,
      ];
    });
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => csvCell(cell)).join(","))
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "clientol-demo-usage.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast(`Exported ${filtered.length} filtered demo usage records to CSV.`);
  };

  const handleConfirmAdjust = () => {
    if (!selectedUser) return;
    const result = creditOperations.adjustCredits(
      selectedUser.id,
      adminIdentity,
      adjustType,
      Number(adjustAmount),
      adjustReason,
      adjustNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Credit adjustment could not be completed.");
      return;
    }
    setConfirmMode(null);
    setErrorMessage(null);
    setAdjustAmount("");
    setAdjustReason("");
    setAdjustNote("");
    setToast(result.message ?? "Demo credit adjustment saved.");
  };

  const selectedSnapshot = selectedUser
    ? {
        allocated: selectedUser.creditsAllocated,
        consumed: selectedUser.creditsConsumed,
        remaining: getRemainingCredits(selectedUser),
        usagePercent: getUsagePercent(selectedUser),
        adjustments: getCreditAdjustmentTotal(selectedUser),
        status: getUsageStatus(selectedUser),
      }
    : null;
  const selectedPeriodUsage = selectedUser
    ? getPeriodUsage(selectedUser, range.from, range.to)
    : null;
  const selectedUsageHistory = selectedUser
    ? getUsageHistory(selectedUser)
    : [];
  const selectedCreditHistory = selectedUser
    ? getCreditHistory(selectedUser)
    : [];
  const selectedAdminActivity = selectedUser
    ? getAdminActivity(selectedUser)
    : [];

  return (
    <AdminShell
      title="Credit & Usage Management"
      subtitle="Customer credit balances, consumption and usage activity."
    >
      <div className="space-y-5">
        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}
        {errorMessage && !confirmMode ? (
          <AdminToast
            message={errorMessage}
            tone="error"
            onDismiss={() => setErrorMessage(null)}
          />
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  Credit &amp; Usage Management
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Monitor customer credit balances, consumption, plan limits and
                usage activity · {users.length} customer records
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Credits and activity are simulated from the shared demo store.
                Credit snapshot columns are current values; activity columns
                reflect the selected date range.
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
                  aria-label="Usage date range"
                  value={rangeKey}
                  onChange={(event) =>
                    updateParams({
                      range:
                        event.target.value === "30d"
                          ? null
                          : event.target.value,
                      from: null,
                      to: null,
                    })
                  }
                  className={adminSelectClass}
                >
                  {USAGE_RANGE_OPTIONS.map((option) => (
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
                      aria-label="Usage range from date"
                      value={from}
                      onChange={(event) =>
                        updateParams({ from: event.target.value }, false)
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
                      aria-label="Usage range to date"
                      value={to}
                      onChange={(event) =>
                        updateParams({ to: event.target.value }, false)
                      }
                      className={adminInputClass}
                    />
                  </div>
                </>
              ) : null}
              <input
                value={search}
                onChange={(event) => updateParams({ search: event.target.value })}
                placeholder="Search customer, email, workspace or ID"
                aria-label="Search credit and usage records"
                className="w-60 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  refreshDemoStore();
                  setToast("Shared demo state refreshed.");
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
                Export
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <AdminMetricCard
            label="Total Credits Allocated"
            value={summary.totalAllocated.toLocaleString("en-US")}
            filterHref="/super-admin/usage?sort=allocated_desc"
            tone="indigo"
            hint="Current plan allocations · demo snapshot"
          />
          <AdminMetricCard
            label="Total Credits Consumed"
            value={summary.totalConsumed.toLocaleString("en-US")}
            filterHref="/super-admin/usage?sort=consumed_desc"
            tone="amber"
            hint="Lifetime tracked consumption"
          />
          <AdminMetricCard
            label="Total Remaining Credits"
            value={summary.totalRemaining.toLocaleString("en-US")}
            filterHref="/super-admin/usage?sort=remaining_desc"
            tone="green"
            hint="Allocated − consumed + adjustments"
          />
          <AdminMetricCard
            label="Total Credits Purchased"
            value="Not tracked"
            tone="slate"
            hint="No purchased-credit ledger in demo model"
            title="Purchased credits are not supported by the current demo data model; no purchase transactions are invented."
          />
          <AdminMetricCard
            label="Customers Near Credit Limit"
            value={summary.nearLimit}
            filterHref="/super-admin/usage?usageStatus=approaching_limit"
            tone="amber"
            hint="Usage status approaching limit (≥80%)"
          />
          <AdminMetricCard
            label="Customers Exhausted"
            value={summary.exhausted}
            filterHref="/super-admin/usage?usageStatus=limit_reached"
            tone="red"
            hint="Remaining ≤ 0 or ≥100% consumed"
          />
          <AdminMetricCard
            label="Prospect Searches"
            value={summary.periodProspectSearches.toLocaleString("en-US")}
            tone="indigo"
            hint={`Selected range · ${range.label}`}
          />
          <AdminMetricCard
            label="Contacts Discovered"
            value={summary.periodContactsDiscovered.toLocaleString("en-US")}
            tone="indigo"
            hint={`Selected range · ${range.label}`}
          />
          <AdminMetricCard
            label="Outreach Activity"
            value={summary.periodOutreachActivity.toLocaleString("en-US")}
            tone="indigo"
            hint="Email activity + campaigns created in range"
          />
          <AdminMetricCard
            label="Credit Adjustments"
            value={users
              .reduce((sum, user) => sum + getCreditAdjustmentTotal(user), 0)
              .toLocaleString("en-US")}
            tone="slate"
            hint="Net Admin adjustments in shared demo state"
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Plan
              </label>
              <select
                aria-label="Filter usage by plan"
                value={planFilter}
                onChange={(event) =>
                  updateParams({ plan: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All plans</option>
                {PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {plan}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Usage status
              </label>
              <select
                aria-label="Filter usage by usage status"
                value={usageStatusFilter}
                onChange={(event) =>
                  updateParams({ usageStatus: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All usage statuses</option>
                {USAGE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {PLATFORM_USAGE_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Workspace status
              </label>
              <select
                aria-label="Filter usage by workspace status"
                value={workspaceStatusFilter}
                onChange={(event) =>
                  updateParams({ workspaceStatus: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All workspace statuses</option>
                {WORKSPACE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {adminFormatStatus(status)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Subscription status
              </label>
              <select
                aria-label="Filter usage by subscription status"
                value={subscriptionFilter}
                onChange={(event) =>
                  updateParams({ subscription: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All subscription states</option>
                {SUBSCRIPTION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {adminFormatStatus(status)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Country
              </label>
              <select
                aria-label="Filter usage by country"
                value={countryFilter}
                onChange={(event) =>
                  updateParams({ country: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All countries</option>
                {countries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                value={sort}
                onChange={(event) =>
                  updateParams({ sort: event.target.value })
                }
                aria-label="Sort usage records"
                className={adminSelectClass}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
            <p className="text-[11px] text-[#64748B]">
              {filtered.length} of {users.length} customers shown ·{" "}
              {range.label}
            </p>
            <button
              type="button"
              onClick={() => router.replace(pathname, { scroll: false })}
              className="rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
          <table className="w-full min-w-[1850px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Customer</th>
                <th className="px-3 py-3">Workspace</th>
                <th className="px-3 py-3">Plan</th>
                <th className="px-3 py-3">Allocated</th>
                <th className="px-3 py-3">Consumed</th>
                <th className="px-3 py-3">Remaining</th>
                <th className="px-3 py-3">Usage %</th>
                <th className="px-3 py-3" title="Selected date range">
                  Prospect searches
                </th>
                <th className="px-3 py-3" title="Selected date range">
                  Contacts discovered
                </th>
                <th className="px-3 py-3" title="Selected date range">
                  Leads created
                </th>
                <th className="px-3 py-3" title="Email activity + campaigns created in selected date range">
                  Outreach activity
                </th>
                <th className="px-3 py-3" title="Selected date range">
                  Automation usage
                </th>
                <th className="px-3 py-3">Last activity</th>
                <th className="px-3 py-3">Usage status</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((user) => {
                const usageStatus = getUsageStatus(user);
                const workspaceStatus = getWorkspaceStatus(user);
                const percent = getUsagePercent(user);
                const remaining = getRemainingCredits(user);
                const period = getPeriodUsage(user, range.from, range.to);
                return (
                  <tr key={user.workspaceId} className="hover:bg-[#FAFAFF]">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openCustomer(user.workspaceId)}
                        className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {user.name}
                      </button>
                      <p className="text-[10px] text-[#64748B]">{user.email}</p>
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openCustomer(user.workspaceId)}
                        className="text-left font-semibold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {user.business.name}
                      </button>
                      <p className="font-mono text-[10px] text-[#64748B]">
                        {user.workspaceId}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <AdminStatusPill tone={workspaceTone(workspaceStatus)}>
                          {adminFormatStatus(workspaceStatus)}
                        </AdminStatusPill>
                        <AdminStatusPill
                          tone={subscriptionTone(user.subscriptionStatus)}
                        >
                          {adminFormatStatus(user.subscriptionStatus)}
                        </AdminStatusPill>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-semibold text-[#111827]">
                      {user.subscriptionPlan}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {user.creditsAllocated.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {user.creditsConsumed.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 font-semibold text-[#111827]">
                      {remaining.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-[11px] font-semibold text-[#111827]">
                        {formatUsagePercent(percent)}
                      </p>
                      <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-[#E5E7EB]">
                        <div
                          className={`h-full rounded-full ${
                            usageStatus === "limit_reached" ||
                            usageStatus === "suspended"
                              ? "bg-red-500"
                              : usageStatus === "approaching_limit"
                                ? "bg-amber-500"
                                : "bg-[#4F46E5]"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, percent))}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {period.prospectSearches.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {period.contactsDiscovered.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {period.leadsCreated.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {getOutreachActivityCount(period).toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {period.automationExecutions.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {adminFormatDateTime(getLastActivityIso(user))}
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill tone={usageTone(usageStatus)}>
                        {PLATFORM_USAGE_STATUS_LABELS[usageStatus]}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <AdminActionButton
                          onClick={() => openCustomer(user.workspaceId)}
                        >
                          View
                        </AdminActionButton>
                        <AdminActionButton
                          onClick={() =>
                            openCustomer(user.workspaceId, "usage_history")
                          }
                        >
                          History
                        </AdminActionButton>
                        <AdminActionButton
                          tone="primary"
                          onClick={() => {
                            openCustomer(user.workspaceId);
                            openAdjust();
                          }}
                          title="Add or deduct demo credits"
                        >
                          Adjust
                        </AdminActionButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <AdminEmptyState
              icon="toll"
              title="No usage records match these filters"
              description="Try clearing filters, widening the date range or searching a different customer, email, workspace or ID."
              onClear={() => router.replace(pathname, { scroll: false })}
            />
          ) : null}
        </div>

        <AdminPagination
          page={page}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={PAGE_SIZE}
          onPage={(next) => updateParams({ page: String(next) }, false)}
        />
      </div>

      {selectedUser && selectedSnapshot ? (
        <AdminDrawer
          title={selectedUser.business.name}
          subtitle={`${selectedUser.workspaceId} · ${selectedUser.name} · ${PLATFORM_USAGE_STATUS_LABELS[selectedSnapshot.status]}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "usage_history", label: "Usage history" },
                  { key: "credit_history", label: "Credit history" },
                  { key: "admin_activity", label: "Admin activity" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDrawerTab(tab.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    drawerTab === tab.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <button
                type="button"
                onClick={openAdjust}
                className="rounded-lg border border-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:bg-[#EEF2FF] cursor-pointer"
              >
                Adjust credits
              </button>
              <Link
                href={`/super-admin/users?user=${selectedUser.id}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Customer
              </Link>
              <Link
                href={`/super-admin/workspaces?workspace=${selectedUser.workspaceId}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
              <Link
                href={`/super-admin/subscriptions?subscription=${selectedUser.subscriptionId}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Subscription
              </Link>
            </>
          }
        >
          {errorMessage && !confirmMode ? (
            <AdminToast
              message={errorMessage}
              tone="error"
              onDismiss={() => setErrorMessage(null)}
            />
          ) : null}

          {drawerTab === "overview" ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <AdminStatusPill tone={usageTone(selectedSnapshot.status)}>
                  Usage: {PLATFORM_USAGE_STATUS_LABELS[selectedSnapshot.status]}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={workspaceTone(getWorkspaceStatus(selectedUser))}
                >
                  Workspace:{" "}
                  {adminFormatStatus(getWorkspaceStatus(selectedUser))}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={subscriptionTone(selectedUser.subscriptionStatus)}
                >
                  Subscription:{" "}
                  {adminFormatStatus(selectedUser.subscriptionStatus)}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  Plan: {selectedUser.subscriptionPlan}
                </AdminStatusPill>
              </div>

              <AdminSection title="Customer overview">
                <AdminDetailRow label="Customer" value={selectedUser.name} />
                <AdminDetailRow label="Email" value={selectedUser.email} />
                <AdminDetailRow
                  label="Workspace"
                  value={selectedUser.business.name}
                />
                <AdminDetailRow
                  label="Workspace ID"
                  value={selectedUser.workspaceId}
                />
                <AdminDetailRow
                  label="Plan"
                  value={selectedUser.subscriptionPlan}
                />
                <AdminDetailRow
                  label="Workspace status"
                  value={adminFormatStatus(getWorkspaceStatus(selectedUser))}
                />
                <AdminDetailRow
                  label="Subscription status"
                  value={adminFormatStatus(selectedUser.subscriptionStatus)}
                />
                <AdminDetailRow
                  label="Country"
                  value={`${selectedUser.country} · ${selectedUser.countryName}`}
                />
                <AdminDetailRow
                  label="Last activity"
                  value={adminFormatDateTime(getLastActivityIso(selectedUser))}
                />
              </AdminSection>

              <AdminSection title="Credit summary">
                <AdminDetailRow
                  label="Allocated credits"
                  value={selectedSnapshot.allocated.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Consumed credits"
                  value={selectedSnapshot.consumed.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Remaining credits"
                  value={selectedSnapshot.remaining.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Usage percentage"
                  value={formatUsagePercent(selectedSnapshot.usagePercent)}
                />
                <AdminDetailRow
                  label="Admin adjustments (net)"
                  value={`${selectedSnapshot.adjustments >= 0 ? "+" : ""}${selectedSnapshot.adjustments.toLocaleString("en-US")}`}
                />
                <AdminDetailRow
                  label="Credits purchased"
                  value={null}
                  unavailable="Not tracked — no purchase model in demo data"
                />
                <AdminDetailRow
                  label="Current credit cycle"
                  value={null}
                  unavailable="Not tracked — demo credits are a single snapshot with no cycle boundary"
                />
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                  Reset Usage is unavailable because the demo model has no credit
                  cycle or reset boundary. Usage and credit history are never
                  deleted.
                </p>
              </AdminSection>

              <AdminSection title="Usage breakdown">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Activity counts, not credits. Lifetime totals come from the
                  customer usage counters; range values use usage events inside
                  the selected period.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {USAGE_METRICS.map((metric) => (
                    <div
                      key={metric}
                      className="rounded-lg border border-[#F1F5F9] bg-white px-3 py-2"
                    >
                      <p className="text-[10px] font-bold uppercase text-[#64748B]">
                        {PLATFORM_USAGE_LABELS[metric]}
                      </p>
                      <p className="mt-1 text-xs font-bold text-[#111827]">
                        {selectedUser.usage[metric].toLocaleString("en-US")}{" "}
                        <span className="text-[10px] font-normal text-[#64748B]">
                          lifetime
                        </span>
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {(selectedPeriodUsage?.[metric] ?? 0).toLocaleString(
                          "en-US"
                        )}{" "}
                        in {range.label}
                      </p>
                    </div>
                  ))}
                </div>
              </AdminSection>

              <AdminSection
                title="Recent usage history"
                action={
                  <button
                    type="button"
                    onClick={() => setDrawerTab("usage_history")}
                    className="text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                }
              >
                {selectedUsageHistory.slice(0, 4).map((event) => (
                  <div
                    key={event.id}
                    className="border-b border-[#F1F5F9] py-2 last:border-0"
                  >
                    <p className="text-[11px] font-semibold text-[#111827]">
                      {event.activityType} · +{event.amount.toLocaleString("en-US")}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      {adminFormatDateTime(event.timestamp)} · {event.feature}
                    </p>
                  </div>
                ))}
              </AdminSection>

              <AdminSection
                title="Recent credit history"
                action={
                  <button
                    type="button"
                    onClick={() => setDrawerTab("credit_history")}
                    className="text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                }
              >
                {selectedCreditHistory.slice(0, 4).map((event) => (
                  <div
                    key={event.id}
                    className="border-b border-[#F1F5F9] py-2 last:border-0"
                  >
                    <p className="text-[11px] font-semibold text-[#111827]">
                      {event.typeLabel} ·{" "}
                      {event.type === "consumed"
                        ? `−${Math.abs(event.amount).toLocaleString("en-US")}`
                        : `${event.amount >= 0 ? "+" : ""}${event.amount.toLocaleString("en-US")}`}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      {adminFormatDateTime(event.timestamp)} · {event.reason}
                    </p>
                  </div>
                ))}
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "usage_history" ? (
            <AdminSection title="Usage history">
              <p className="mb-3 text-[11px] text-[#64748B]">
                Seeded demo usage events record activity counts only. Per-event
                credit deductions and source record references are not stored in
                the demo data model; credit deductions are shown in Credit
                history.
              </p>
              <div className="space-y-2">
                {selectedUsageHistory.map((event) => (
                  <div
                    key={event.id}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-[#111827]">
                        {event.activityType} · +{event.amount.toLocaleString("en-US")}
                      </p>
                      <span className="text-[10px] text-[#94A3B8]">
                        {adminFormatDateTime(event.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-[#475569]">
                      Feature: {event.feature} · Credits consumed:{" "}
                      {event.creditsConsumed} · Reference: {event.reference}
                    </p>
                  </div>
                ))}
              </div>
            </AdminSection>
          ) : null}

          {drawerTab === "credit_history" ? (
            <AdminSection title="Credit history">
              <p className="mb-3 text-[11px] text-[#64748B]">
                Shows initial plan allocation, plan allocation changes, Admin
                adjustments and simulated usage deductions. Reversals or refunds
                are not supported by the demo credit model.
              </p>
              {!hasInitialAllocationEvent(selectedUser) ? (
                <p className="mb-2 rounded-lg bg-amber-50 p-2.5 text-[10px] text-[#B45309]">
                  No initial allocation event is recorded in this browser
                  session&apos;s history; the current allocation is shown in
                  Credit summary.
                </p>
              ) : null}
              <div className="space-y-2">
                {selectedCreditHistory.map((event) => (
                  <div
                    key={event.id}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[11px] font-bold text-[#111827]">
                          {event.typeLabel}
                        </p>
                        <AdminStatusPill
                          tone={
                            event.type === "adjustment"
                              ? event.amount >= 0
                                ? "green"
                                : "red"
                              : event.type === "allocated"
                                ? "indigo"
                                : "amber"
                          }
                        >
                          {event.type === "consumed"
                            ? `−${Math.abs(event.amount).toLocaleString("en-US")}`
                            : `${event.amount >= 0 ? "+" : ""}${event.amount.toLocaleString("en-US")}`}
                        </AdminStatusPill>
                      </div>
                      <span className="text-[10px] text-[#94A3B8]">
                        {adminFormatDateTime(event.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#475569]">
                      {event.reason}
                    </p>
                    {event.note ? (
                      <p className="mt-0.5 text-[10px] text-[#64748B]">
                        Internal note: {event.note}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[10px] text-[#94A3B8]">
                      Actor: {event.actor ?? "system / usage engine"}
                    </p>
                  </div>
                ))}
              </div>
            </AdminSection>
          ) : null}

          {drawerTab === "admin_activity" ? (
            <AdminSection title="Admin activity">
              <p className="mb-3 text-[11px] text-[#64748B]">
                Credit adjustments, usage-related interventions and relevant
                account changes recorded in the shared demo audit and account
                history. Internal notes remain Admin-only.
              </p>
              {selectedAdminActivity.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No admin activity recorded for this customer yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedAdminActivity.map((event) => (
                    <div
                      key={event.id}
                      className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-bold text-[#111827]">
                          {event.title}
                        </p>
                        <span className="text-[10px] text-[#94A3B8]">
                          {adminFormatDateTime(event.timestamp)}
                        </span>
                      </div>
                      {event.detail ? (
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {event.detail}
                        </p>
                      ) : null}
                      <p className="mt-1 text-[10px] text-[#94A3B8]">
                        Actor: {event.actor} · Source: {event.source}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          ) : null}
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode === "adjust" && selectedUser)}
        title="Adjust demo credits"
        description="Updates the shared demo credit balance and customer-visible credit indicators. It does not change the subscription plan, pricing, billing status or workspace suspension."
        confirmLabel={
          adjustType === "add" ? "Add credits" : "Deduct credits"
        }
        tone={adjustType === "deduct" ? "danger" : "primary"}
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirmAdjust}
      >
        {selectedUser ? (
          <p className="rounded-lg bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
            {selectedUser.business.name} · current remaining balance{" "}
            <strong>{getRemainingCredits(selectedUser).toLocaleString("en-US")}</strong>{" "}
            credits · plan {selectedUser.subscriptionPlan}
          </p>
        ) : null}
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
            Adjustment type *
          </label>
          <select
            value={adjustType}
            onChange={(event) =>
              setAdjustType(event.target.value as "add" | "deduct")
            }
            className={adminSelectClass}
          >
            <option value="add">Add credits</option>
            <option value="deduct">Deduct credits</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
            Amount (whole credits) *
          </label>
          <input
            type="number"
            min={1}
            step={1}
            value={adjustAmount}
            onChange={(event) => setAdjustAmount(event.target.value)}
            placeholder="e.g. 500"
            className={adminInputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
            Reason *
          </label>
          <input
            value={adjustReason}
            onChange={(event) => setAdjustReason(event.target.value)}
            placeholder="e.g. Support goodwill credit"
            className={adminInputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
            Internal note (optional, Admin-only)
          </label>
          <textarea
            rows={2}
            value={adjustNote}
            onChange={(event) => setAdjustNote(event.target.value)}
            className={adminInputClass}
          />
        </div>
        {errorMessage && confirmMode === "adjust" ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}
