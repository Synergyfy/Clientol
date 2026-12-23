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
  adminFormatDate,
  adminFormatDateTime,
  adminFormatMoney,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
  useAdminClientNow,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  refreshDemoStore,
  useDemoStore,
} from "@/lib/demo/demo-api";
import {
  getSubscriptionAmountUsd,
  getWorkspaceStatus,
  PLATFORM_USAGE_LABELS,
  type PlatformPlanName,
  type PlatformUsageMetric,
  type PlatformUserRecord,
  type PlatformWorkspaceStatus,
} from "@/lib/demo/platform-admin-data";
import {
  workspaceOperations,
  type WorkspaceEditInput,
} from "@/lib/demo/platform-admin-operations";

const PAGE_SIZE = 8;
const PLANS: PlatformPlanName[] = ["Trial", "Starter", "Growth", "Scale"];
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

type ConfirmMode = "suspend" | "activate" | "restrict" | "remove_restriction" | null;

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

const daysAgoTimestamp = (now: number, days: number) =>
  now - days * 24 * 60 * 60 * 1000;

const lastActivityOf = (user: PlatformUserRecord) =>
  user.activity[0]?.timestamp ?? user.registrationDate;

function activityTimeline(user: PlatformUserRecord) {
  const events = [
    ...user.auditEvents.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: `Admin audit: ${adminFormatStatus(event.status)}`,
      detail: event.reason ?? "",
      actor: event.actor,
      kind: event.kind,
    })),
    ...user.statusHistory.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: `${adminFormatStatus(event.kind)}: ${adminFormatStatus(event.status)}`,
      detail: event.reason ?? "",
      actor: event.actor,
      kind: event.kind,
    })),
    ...user.activity.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: event.description,
      detail: event.status,
      actor: "Demo activity log",
      kind: "activity" as const,
    })),
  ];
  return events
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 25);
}

export default function WorkspaceManagement() {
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
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [drawerTab, setDrawerTab] = useState<
    "overview" | "edit" | "activity" | "notes"
  >("overview");
  const [editDraft, setEditDraft] = useState<WorkspaceEditInput>({
    name: "",
    businessType: "",
    services: "",
    description: "",
    website: "",
  });
  const [internalNote, setInternalNote] = useState("");

  const search = searchParams.get("search") ?? "";
  const statusFilter = searchParams.get("status") ?? "all";
  const subscriptionFilter = searchParams.get("subscription") ?? "all";
  const paidOnly = searchParams.get("paid") === "1";
  const planFilter = searchParams.get("plan") ?? "all";
  const countryFilter = searchParams.get("country") ?? "all";
  const industryFilter = searchParams.get("industry") ?? "all";
  const createdFilter = searchParams.get("created") ?? "all";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const sort = searchParams.get("sort") ?? "name_asc";
  const selectedWorkspaceId = searchParams.get("workspace");
  const selectedUser = users.find(
    (user) => user.workspaceId === selectedWorkspaceId
  );

  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "" || value === "all" || value === "0")
        params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) params.delete("page");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openWorkspace = (
    workspaceId: string,
    tab: "overview" | "edit" | "activity" | "notes" = "overview"
  ) => {
    const target = users.find((user) => user.workspaceId === workspaceId);
    if (!target) return;
    if (tab === "edit") setEditDraft(toEditDraft(target));
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setInternalNote("");
    updateParams({ workspace: workspaceId }, false);
  };

  const closeDrawer = () => {
    setConfirmMode(null);
    setErrorMessage(null);
    setDrawerTab("overview");
    updateParams({ workspace: null }, false);
  };

  const summary = useMemo(
    () => ({
      total: users.length,
      active: users.filter((user) => getWorkspaceStatus(user) === "active").length,
      suspended: users.filter(
        (user) => getWorkspaceStatus(user) === "suspended"
      ).length,
      trial: users.filter(
        (user) => user.subscriptionStatus === "free_trial"
      ).length,
      paid: users.filter(
        (user) =>
          user.subscriptionStatus === "active" &&
          user.subscriptionPlan !== "Trial"
      ).length,
      recent: users.filter(
        (user) =>
          new Date(user.registrationDate).getTime() >= daysAgoTimestamp(now, 30)
      ).length,
    }),
    [now, users]
  );

  const industries = useMemo(
    () => [...new Set(users.map((user) => user.business.type))].sort(),
    [users]
  );
  const countries = useMemo(
    () => [...new Set(users.map((user) => user.country))].sort(),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = users.filter((user) => {
      const workspaceStatus = getWorkspaceStatus(user);
      if (q) {
        const matches =
          user.business.name.toLowerCase().includes(q) ||
          user.workspaceId.toLowerCase().includes(q) ||
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (statusFilter !== "all" && workspaceStatus !== statusFilter) return false;
      if (subscriptionFilter !== "all" && user.subscriptionStatus !== subscriptionFilter)
        return false;
      if (
        paidOnly &&
        !(user.subscriptionStatus === "active" && user.subscriptionPlan !== "Trial")
      )
        return false;
      if (planFilter !== "all" && user.subscriptionPlan !== planFilter) return false;
      if (countryFilter !== "all" && user.country !== countryFilter) return false;
      if (industryFilter !== "all" && user.business.type !== industryFilter)
        return false;
      const created = new Date(user.registrationDate).getTime();
      if (createdFilter === "30d" && created < daysAgoTimestamp(now, 30)) return false;
      if (createdFilter === "90d" && created < daysAgoTimestamp(now, 90)) return false;
      if (createdFilter === "custom") {
        if (from) {
          const start = new Date(`${from}T00:00:00`).getTime();
          if (!Number.isNaN(start) && created < start) return false;
        }
        if (to) {
          const end = new Date(`${to}T23:59:59.999`).getTime();
          if (!Number.isNaN(end) && created > end) return false;
        }
      }
      return true;
    });

    result.sort((a, b) => {
      if (sort === "name_desc")
        return b.business.name.localeCompare(a.business.name);
      if (sort === "created_asc")
        return a.registrationDate.localeCompare(b.registrationDate);
      if (sort === "created_desc")
        return b.registrationDate.localeCompare(a.registrationDate);
      if (sort === "members_desc") return b.memberCount - a.memberCount;
      if (sort === "activity_desc")
        return lastActivityOf(b).localeCompare(lastActivityOf(a));
      return a.business.name.localeCompare(b.business.name);
    });
    return result;
  }, [
    countryFilter,
    createdFilter,
    from,
    industryFilter,
    now,
    paidOnly,
    planFilter,
    search,
    sort,
    statusFilter,
    subscriptionFilter,
    to,
    users,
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
      "Workspace Name",
      "Owner",
      "Owner Email",
      "Country",
      "Business Type",
      "Created",
      "Plan",
      "Subscription Status",
      "Workspace Status",
      "Members",
      "Last Activity",
    ];
    const rows = filtered.map((user) => [
      user.workspaceId,
      user.business.name,
      user.name,
      user.email,
      user.countryName,
      user.business.type,
      user.registrationDate,
      user.subscriptionPlan,
      user.subscriptionStatus,
      getWorkspaceStatus(user),
      String(user.memberCount),
      lastActivityOf(user),
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "clientol-demo-workspaces.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast(`Exported ${filtered.length} demo workspaces to CSV.`);
  };

  const openConfirm = (mode: Exclude<ConfirmMode, null>) => {
    setErrorMessage(null);
    setReason("");
    setNote("");
    setDrawerTab("overview");
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    if (!selectedUser) return;
    const user = selectedUser;
    let result;
    if (confirmMode === "suspend") {
      result = workspaceOperations.suspend(user.id, adminIdentity, reason, note);
    } else if (confirmMode === "activate") {
      result = workspaceOperations.activate(user.id, adminIdentity);
    } else if (confirmMode === "restrict") {
      result = workspaceOperations.restrict(user.id, adminIdentity, reason);
    } else if (confirmMode === "remove_restriction") {
      result = workspaceOperations.removeRestriction(
        user.id,
        adminIdentity,
        reason
      );
    } else {
      return;
    }
    if (!result.ok) {
      setErrorMessage(result.error ?? "Action could not be completed.");
      return;
    }
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Demo workspace state updated.");
  };

  const handleSaveEdit = () => {
    if (!selectedUser) return;
    const result = workspaceOperations.edit(
      selectedUser.id,
      adminIdentity,
      editDraft
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save workspace.");
      return;
    }
    setDrawerTab("overview");
    setErrorMessage(null);
    setToast(result.message ?? "Workspace updated.");
  };

  const handleSaveNote = () => {
    if (!selectedUser) return;
    const result = workspaceOperations.addNote(
      selectedUser.id,
      adminIdentity,
      internalNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save note.");
      return;
    }
    setInternalNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal note saved.");
  };

  const confirmTitle =
    confirmMode === "suspend"
      ? "Suspend demo workspace"
      : confirmMode === "activate"
        ? "Reactivate demo workspace"
        : confirmMode === "restrict"
          ? "Apply workspace restriction"
          : "Remove workspace restriction";

  const confirmDescription =
    confirmMode === "suspend"
      ? "Customer access to this workspace will be disabled and running demo outreach/automation jobs paused. Records and history are preserved."
      : confirmMode === "activate"
        ? "Workspace access will be restored. Any active campaign/automation restriction remains in force, and paused jobs are not auto-resumed."
        : confirmMode === "restrict"
          ? "Applies the defined Campaign & Automation execution restriction. New outreach and automation changes are blocked; other workspace records remain readable."
          : "Restores campaign and automation capabilities for this workspace.";

  return (
    <AdminShell
      title="Workspace Management"
      subtitle="Monitor and manage customer workspaces."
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
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  Workspace Management
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Manage and monitor customer workspaces · {summary.total} total
                workspaces
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                A workspace is a customer operating environment, not a separate
                product account category. Workspace status is separate from
                subscription status.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo store refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={search}
                onChange={(event) => updateParams({ search: event.target.value })}
                placeholder="Search name, ID, owner or email"
                aria-label="Search workspaces"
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
              <span
                title="Workspace creation requires backend provisioning and billing setup. No fake production workspace is created in this demo."
                aria-disabled="true"
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#94A3B8] cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-base">
                  add_business
                </span>
                Create Workspace unavailable
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <AdminMetricCard
            label="Total Workspaces"
            value={summary.total}
            filterHref="/super-admin/workspaces"
            tone="indigo"
          />
          <AdminMetricCard
            label="Active Workspaces"
            value={summary.active}
            filterHref="/super-admin/workspaces?status=active"
            tone="green"
          />
          <AdminMetricCard
            label="Suspended Workspaces"
            value={summary.suspended}
            filterHref="/super-admin/workspaces?status=suspended"
            tone="red"
          />
          <AdminMetricCard
            label="Trial Workspaces"
            value={summary.trial}
            filterHref="/super-admin/workspaces?subscription=free_trial"
            tone="amber"
          />
          <AdminMetricCard
            label="Paid Workspaces"
            value={summary.paid}
            filterHref="/super-admin/workspaces?subscription=active&paid=1"
            tone="green"
          />
          <AdminMetricCard
            label="Created Recently (30d)"
            value={summary.recent}
            filterHref="/super-admin/workspaces?created=30d"
            tone="indigo"
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Workspace status
              </label>
              <select
                value={statusFilter}
                onChange={(event) =>
                  updateParams({ status: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All statuses</option>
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
                value={subscriptionFilter}
                onChange={(event) =>
                  updateParams({ subscription: event.target.value, paid: null })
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
                Plan
              </label>
              <select
                value={planFilter}
                onChange={(event) => updateParams({ plan: event.target.value })}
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
                Country
              </label>
              <select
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
                Industry / business type
              </label>
              <select
                value={industryFilter}
                onChange={(event) =>
                  updateParams({ industry: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All industries</option>
                {industries.map((industry) => (
                  <option key={industry} value={industry}>
                    {industry}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Creation date
              </label>
              <select
                value={createdFilter}
                onChange={(event) =>
                  updateParams({ created: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">Any time</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="custom">Custom range</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                value={sort}
                onChange={(event) => updateParams({ sort: event.target.value })}
                aria-label="Sort workspaces"
                className={adminSelectClass}
              >
                <option value="name_asc">Name A–Z</option>
                <option value="name_desc">Name Z–A</option>
                <option value="created_desc">Newest created</option>
                <option value="created_asc">Oldest created</option>
                <option value="members_desc">Most members</option>
                <option value="activity_desc">Most recent activity</option>
              </select>
            </div>
            {createdFilter === "custom" ? (
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    From
                  </label>
                  <input
                    type="date"
                    value={from}
                    onChange={(event) =>
                      updateParams({ from: event.target.value }, false)
                    }
                    className={adminInputClass}
                  />
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    To
                  </label>
                  <input
                    type="date"
                    value={to}
                    onChange={(event) =>
                      updateParams({ to: event.target.value }, false)
                    }
                    className={adminInputClass}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
            <p className="text-[11px] text-[#64748B]">
              {filtered.length} of {users.length} workspaces shown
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
          <table className="w-full min-w-[1500px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Workspace</th>
                <th className="px-3 py-3">Workspace ID</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Country</th>
                <th className="px-3 py-3">Industry</th>
                <th className="px-3 py-3">Created</th>
                <th className="px-3 py-3">Plan</th>
                <th className="px-3 py-3">Subscription status</th>
                <th className="px-3 py-3">Workspace status</th>
                <th className="px-3 py-3">Members</th>
                <th className="px-3 py-3">Last activity</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((user) => {
                const workspaceStatus = getWorkspaceStatus(user);
                return (
                  <tr key={user.workspaceId} className="hover:bg-[#FAFAFF]">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openWorkspace(user.workspaceId)}
                        className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {user.business.name}
                      </button>
                    </td>
                    <td className="px-3 py-3 font-mono text-[10px] text-[#64748B]">
                      {user.workspaceId}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#111827]">{user.name}</p>
                      <p className="text-[10px] text-[#64748B]">{user.email}</p>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {user.country} · {user.countryName}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {user.business.type}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {adminFormatDate(user.registrationDate)}
                    </td>
                    <td className="px-3 py-3 font-semibold text-[#111827]">
                      {user.subscriptionPlan}
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill
                        tone={subscriptionTone(user.subscriptionStatus)}
                      >
                        {adminFormatStatus(user.subscriptionStatus)}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill tone={workspaceTone(workspaceStatus)}>
                        {adminFormatStatus(workspaceStatus)}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {user.memberCount}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {adminFormatDateTime(lastActivityOf(user))}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <AdminActionButton
                          onClick={() => openWorkspace(user.workspaceId)}
                        >
                          View
                        </AdminActionButton>
                        <AdminActionButton
                          onClick={() => openWorkspace(user.workspaceId, "edit")}
                        >
                          Edit
                        </AdminActionButton>
                        {workspaceStatus === "suspended" ||
                        workspaceStatus === "restricted" ? (
                          <AdminActionButton
                            tone="success"
                            onClick={() => {
                              updateParams({ workspace: user.workspaceId }, false);
                              openConfirm("activate");
                            }}
                            title="Restore workspace access (subscription restrictions still apply)"
                          >
                            Activate
                          </AdminActionButton>
                        ) : (
                          <AdminActionButton
                            tone="danger"
                            onClick={() => {
                              updateParams({ workspace: user.workspaceId }, false);
                              openConfirm("suspend");
                            }}
                          >
                            Suspend
                          </AdminActionButton>
                        )}
                        {workspaceStatus === "restricted" ? (
                          <AdminActionButton
                            tone="success"
                            onClick={() => {
                              updateParams({ workspace: user.workspaceId }, false);
                              openConfirm("remove_restriction");
                            }}
                            title="Remove the campaign and automation restriction"
                          >
                            Remove restriction
                          </AdminActionButton>
                        ) : workspaceStatus !== "suspended" ? (
                          <AdminActionButton
                            onClick={() => {
                              updateParams({ workspace: user.workspaceId }, false);
                              openConfirm("restrict");
                            }}
                            title="Apply Campaign & Automation execution restriction"
                          >
                            Restrict
                          </AdminActionButton>
                        ) : null}
                        <AdminActionButton
                          onClick={() => openWorkspace(user.workspaceId, "notes")}
                          title="Add an admin-only internal note"
                        >
                          Note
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
              icon="domain"
              title="No workspaces match these filters"
              description="Try clearing filters or searching a different workspace name, ID or owner."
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

      {/* Workspace detail drawer */}
      {selectedUser ? (
        <AdminDrawer
          title={selectedUser.business.name}
          subtitle={`${selectedUser.workspaceId} · Owner ${selectedUser.name} · ${adminFormatStatus(
            getWorkspaceStatus(selectedUser)
          )}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "edit", label: "Edit" },
                  { key: "activity", label: "Activity" },
                  { key: "notes", label: "Internal notes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    if (tab.key === "edit") setEditDraft(toEditDraft(selectedUser));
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
              <Link
                href={`/super-admin/users?user=${selectedUser.id}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Owner
              </Link>
              <Link
                href={`/super-admin/subscriptions?subscription=${selectedUser.subscriptionId}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Subscription
              </Link>
              {getWorkspaceStatus(selectedUser) === "suspended" ||
              getWorkspaceStatus(selectedUser) === "restricted" ? (
                <button
                  type="button"
                  onClick={() => openConfirm("activate")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Activate
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openConfirm("suspend")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Suspend
                </button>
              )}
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
                <AdminStatusPill tone={workspaceTone(getWorkspaceStatus(selectedUser))}>
                  Workspace: {adminFormatStatus(getWorkspaceStatus(selectedUser))}
                </AdminStatusPill>
                <AdminStatusPill tone={subscriptionTone(selectedUser.subscriptionStatus)}>
                  Subscription: {adminFormatStatus(selectedUser.subscriptionStatus)}
                </AdminStatusPill>
                {selectedUser.restriction?.active ? (
                  <AdminStatusPill tone="indigo">
                    Campaign &amp; automation execution paused
                  </AdminStatusPill>
                ) : null}
              </div>

              <AdminSection title="Overview">
                <AdminDetailRow label="Workspace name" value={selectedUser.business.name} />
                <AdminDetailRow label="Workspace ID" value={selectedUser.workspaceId} />
                <AdminDetailRow
                  label="Owner"
                  value={`${selectedUser.name} · ${selectedUser.email}`}
                />
                <AdminDetailRow
                  label="Creation date"
                  value={adminFormatDate(selectedUser.registrationDate)}
                />
                <AdminDetailRow
                  label="Workspace status"
                  value={adminFormatStatus(getWorkspaceStatus(selectedUser))}
                />
                <AdminDetailRow
                  label="Last activity"
                  value={adminFormatDateTime(lastActivityOf(selectedUser))}
                />
              </AdminSection>

              <AdminSection title="Business profile">
                <AdminDetailRow
                  label="Business name"
                  value={selectedUser.business.name}
                />
                <AdminDetailRow
                  label="Country"
                  value={`${selectedUser.country} · ${selectedUser.countryName}`}
                />
                <AdminDetailRow
                  label="Industry / business type"
                  value={selectedUser.business.type}
                />
                <AdminDetailRow
                  label="Business description"
                  value={selectedUser.workspaceDescription}
                />
                <AdminDetailRow
                  label="Website"
                  value={selectedUser.workspaceWebsite}
                />
                <AdminDetailRow
                  label="Services"
                  value={
                    selectedUser.business.services.length
                      ? selectedUser.business.services.join(", ")
                      : null
                  }
                />
              </AdminSection>

              <AdminSection title="Owner and members">
                <AdminDetailRow label="Workspace owner" value={selectedUser.name} />
                <AdminDetailRow label="Owner email" value={selectedUser.email} />
                <AdminDetailRow
                  label="Internal workspace role"
                  value="Owner"
                />
                <AdminDetailRow
                  label="Membership status"
                  value={
                    selectedUser.accountStatus === "suspended"
                      ? "Suspended"
                      : "Active"
                  }
                />
                <AdminDetailRow
                  label="Member list"
                  value={`${selectedUser.memberCount} owner record in demo data; no separate team member records available`}
                />
              </AdminSection>

              <AdminSection title="Subscription">
                <AdminDetailRow
                  label="Current plan"
                  value={selectedUser.subscriptionPlan}
                />
                <AdminDetailRow
                  label="Subscription status"
                  value={adminFormatStatus(selectedUser.subscriptionStatus)}
                />
                <AdminDetailRow
                  label="Billing interval"
                  value={adminFormatStatus(selectedUser.billingInterval)}
                />
                <AdminDetailRow
                  label="Amount"
                  value={adminFormatMoney(
                    getSubscriptionAmountUsd(selectedUser),
                    selectedUser.currency
                  )}
                />
                <AdminDetailRow
                  label="Start date"
                  value={adminFormatDate(selectedUser.subscriptionStartDate)}
                />
                <AdminDetailRow
                  label="Renewal date"
                  value={adminFormatDate(selectedUser.renewalDate)}
                />
                <AdminDetailRow
                  label="Trial expiry"
                  value={adminFormatDate(selectedUser.trialExpiresAt)}
                />
              </AdminSection>

              <AdminSection title="Usage">
                <AdminDetailRow
                  label="Credits consumed / allocated"
                  value={`${selectedUser.creditsConsumed.toLocaleString("en-US")} / ${selectedUser.creditsAllocated.toLocaleString("en-US")}`}
                />
                {(Object.keys(PLATFORM_USAGE_LABELS) as PlatformUsageMetric[]).map(
                  (metric) => (
                    <AdminDetailRow
                      key={metric}
                      label={PLATFORM_USAGE_LABELS[metric]}
                      value={selectedUser.usage[metric].toLocaleString("en-US")}
                    />
                  )
                )}
              </AdminSection>

              <AdminSection
                title="Recent activity"
                action={
                  <button
                    type="button"
                    onClick={() => setDrawerTab("activity")}
                    className="text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                }
              >
                {activityTimeline(selectedUser)
                  .slice(0, 4)
                  .map((event) => (
                    <div
                      key={event.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <p className="text-[11px] font-semibold text-[#111827]">
                        {event.title}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {adminFormatDateTime(event.timestamp)} · {event.actor}
                      </p>
                    </div>
                  ))}
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "edit" ? (
            <AdminSection title="Edit workspace (demo administration)">
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Workspace / business name *
                  </label>
                  <input
                    value={editDraft.name}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, name: event.target.value })
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Industry / business type
                  </label>
                  <input
                    value={editDraft.businessType}
                    onChange={(event) =>
                      setEditDraft({
                        ...editDraft,
                        businessType: event.target.value,
                      })
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Services (comma separated)
                  </label>
                  <input
                    value={editDraft.services}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, services: event.target.value })
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Business description
                  </label>
                  <textarea
                    rows={3}
                    value={editDraft.description}
                    onChange={(event) =>
                      setEditDraft({
                        ...editDraft,
                        description: event.target.value,
                      })
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Website
                  </label>
                  <input
                    value={editDraft.website}
                    onChange={(event) =>
                      setEditDraft({ ...editDraft, website: event.target.value })
                    }
                    placeholder="https://example.com"
                    className={adminInputClass}
                  />
                </div>
                <p className="text-[10px] text-[#94A3B8]">
                  Owner email, workspace ID, subscription and credit balance are
                  not editable here. Customer-facing workspace and business
                  profile data will reflect saved changes for the demo identity.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                  >
                    Save workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab("overview")}
                    className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </AdminSection>
          ) : null}

          {drawerTab === "activity" ? (
            <AdminSection title="Workspace activity and admin interventions">
              <div className="space-y-2">
                {activityTimeline(selectedUser).map((event) => (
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
                      Actor: {event.actor} · Source: {adminFormatStatus(event.kind)}
                    </p>
                  </div>
                ))}
              </div>
            </AdminSection>
          ) : null}

          {drawerTab === "notes" ? (
            <>
              <AdminSection title="Add internal workspace note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in the shared demo state and never
                  appear in the customer workspace.
                </p>
                <textarea
                  rows={3}
                  value={internalNote}
                  onChange={(event) => setInternalNote(event.target.value)}
                  placeholder="Internal operational note"
                  aria-label="Internal workspace note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (admin only)">
                {selectedUser.workspaceNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal workspace notes recorded yet.
                  </p>
                ) : (
                  selectedUser.workspaceNotes.map((entry) => (
                    <div
                      key={entry.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <p className="text-[11px] text-[#111827]">{entry.body}</p>
                      <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                        {entry.author} · {adminFormatDateTime(entry.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </AdminSection>
            </>
          ) : null}
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode && selectedUser)}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmMode === "suspend"
            ? "Suspend workspace"
            : confirmMode === "activate"
              ? "Activate workspace"
              : confirmMode === "restrict"
                ? "Apply restriction"
                : "Remove restriction"
        }
        tone={confirmMode === "suspend" ? "danger" : "primary"}
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "suspend" || confirmMode === "restrict" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                {confirmMode === "suspend"
                  ? "Suspension reason *"
                  : "Restriction reason *"}
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={
                  confirmMode === "suspend"
                    ? "Reason for suspending workspace"
                    : "Reason for pausing campaigns and automation"
                }
                className={adminInputClass}
              />
            </div>
            {confirmMode === "suspend" ? (
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Internal note (optional, admin only)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className={adminInputClass}
                />
              </div>
            ) : (
              <p className="rounded-lg bg-indigo-50 p-2.5 text-[10px] text-[#4338CA]">
                Defined effect: Campaign and Automation execution is paused. New
                outreach campaigns and workflow changes are blocked; existing
                records remain readable.
              </p>
            )}
          </>
        ) : null}
        {confirmMode === "remove_restriction" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal reason (optional)
            </label>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {errorMessage && confirmMode ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}

function toEditDraft(user: PlatformUserRecord): WorkspaceEditInput {
  return {
    name: user.business.name,
    businessType: user.business.type,
    services: user.business.services.join(", "),
    description: user.workspaceDescription ?? "",
    website: user.workspaceWebsite ?? "",
  };
}

