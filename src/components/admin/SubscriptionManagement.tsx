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
import { refreshDemoStore, useDemoStore } from "@/lib/demo/demo-api";
import {
  getMonthlyPriceUsd,
  getPlanCatalogItem,
  getSubscriptionAmountUsd,
  getWorkspaceStatus,
  PLATFORM_PLAN_CATALOG,
  type PlatformBillingInterval,
  type PlatformPaymentStatus,
  type PlatformPlanName,
  type PlatformUserRecord,
} from "@/lib/demo/platform-admin-data";
import { subscriptionOperations } from "@/lib/demo/platform-admin-operations";

const PAGE_SIZE = 8;
const PLANS: PlatformPlanName[] = ["Trial", "Starter", "Growth", "Scale"];
const SUBSCRIPTION_STATUSES = [
  "free_trial",
  "active",
  "past_due",
  "cancelled",
  "expired",
];
const PAYMENT_STATUSES: PlatformPaymentStatus[] = [
  "paid",
  "pending",
  "failed",
  "not_applicable",
];
const INTERVALS: PlatformBillingInterval[] = ["monthly", "annual"];

type DrawerTab = "overview" | "billing_history" | "notes";
type ConfirmMode =
  | "change_plan"
  | "extend_trial"
  | "activate"
  | "mark_paid"
  | "mark_failed"
  | "cancel"
  | "renew"
  | null;

const subscriptionTone = (status: string) =>
  status === "active"
    ? "green"
    : status === "free_trial"
      ? "amber"
      : status === "past_due"
        ? "red"
        : "slate";

const paymentTone = (status: PlatformPaymentStatus) =>
  status === "paid"
    ? "green"
    : status === "pending"
      ? "amber"
      : status === "failed"
        ? "red"
        : "slate";

const daysFromNowTimestamp = (now: number, days: number) =>
  now + days * 24 * 60 * 60 * 1000;

function billingHistory(user: PlatformUserRecord) {
  const entries = [
    ...user.statusHistory
      .filter((event) => event.kind === "subscription")
      .map((event) => ({
        id: event.id,
        timestamp: event.timestamp,
        title: `Subscription: ${adminFormatStatus(event.status)}`,
        detail: event.reason ?? "",
        actor: event.actor,
      })),
    ...user.paymentHistory.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: `${adminFormatStatus(event.type)} · ${adminFormatStatus(event.status)}`,
      detail: `${event.description} · Simulated amount ${adminFormatMoney(event.amountUsd)} (demo record)`,
      actor: "Seeded demo billing history",
    })),
    ...user.auditEvents
      .filter((event) => event.kind === "subscription")
      .map((event) => ({
        id: event.id,
        timestamp: event.timestamp,
        title: `Admin audit: ${adminFormatStatus(event.status)}`,
        detail: event.reason ?? "",
        actor: event.actor,
      })),
  ];
  return entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export default function SubscriptionManagement() {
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
  const [newPlan, setNewPlan] = useState<PlatformPlanName>("Starter");
  const [days, setDays] = useState("14");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [timing, setTiming] = useState<"immediate" | "period_end">("immediate");
  const [billingNote, setBillingNote] = useState("");
  const [showPlans, setShowPlans] = useState(false);

  const search = searchParams.get("search") ?? "";
  const statusFilter = searchParams.get("status") ?? "all";
  const planFilter = searchParams.get("plan") ?? "all";
  const intervalFilter = searchParams.get("interval") ?? "all";
  const paymentFilter = searchParams.get("payment") ?? "all";
  const countryFilter = searchParams.get("country") ?? "all";
  const renewalFilter = searchParams.get("renewal") ?? "all";
  const sort = searchParams.get("sort") ?? "customer_asc";
  const selectedSubscriptionId = searchParams.get("subscription");
  const selectedUser = users.find(
    (user) => user.subscriptionId === selectedSubscriptionId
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

  const openSubscription = (subscriptionId: string, tab: DrawerTab = "overview") => {
    const target = users.find((user) => user.subscriptionId === subscriptionId);
    if (!target) return;
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setBillingNote("");
    updateParams({ subscription: subscriptionId }, false);
  };

  const closeDrawer = () => {
    setDrawerTab("overview");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ subscription: null }, false);
  };

  const mrrUsd = useMemo(
    () =>
      users
        .filter(
          (user) =>
            user.subscriptionStatus === "active" &&
            user.subscriptionPlan !== "Trial"
        )
        .reduce((sum, user) => sum + getMonthlyPriceUsd(user), 0),
    [users]
  );

  const summary = useMemo(
    () => ({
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
      failedPayments: users.filter((user) => user.paymentStatus === "failed")
        .length,
      upcomingRenewals: users.filter(
        (user) =>
          user.subscriptionStatus === "active" &&
          user.renewalDate &&
          new Date(user.renewalDate).getTime() <= daysFromNowTimestamp(now, 30)
      ).length,
    }),
    [mrrUsd, now, users]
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
          user.business.name.toLowerCase().includes(q) ||
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q) ||
          user.subscriptionId.toLowerCase().includes(q) ||
          user.workspaceId.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (statusFilter !== "all" && user.subscriptionStatus !== statusFilter)
        return false;
      if (planFilter !== "all" && user.subscriptionPlan !== planFilter)
        return false;
      if (intervalFilter !== "all" && user.billingInterval !== intervalFilter)
        return false;
      if (paymentFilter !== "all" && user.paymentStatus !== paymentFilter)
        return false;
      if (countryFilter !== "all" && user.country !== countryFilter) return false;
      if (renewalFilter !== "all") {
        if (!user.renewalDate) return false;
        const renewal = new Date(user.renewalDate).getTime();
        if (renewalFilter === "30d" && renewal > daysFromNowTimestamp(now, 30))
          return false;
        if (renewalFilter === "90d" && renewal > daysFromNowTimestamp(now, 90))
          return false;
        if (renewalFilter === "overdue" && renewal >= now) return false;
      }
      return true;
    });

    result.sort((a, b) => {
      if (sort === "amount_desc")
        return getSubscriptionAmountUsd(b) - getSubscriptionAmountUsd(a);
      if (sort === "amount_asc")
        return getSubscriptionAmountUsd(a) - getSubscriptionAmountUsd(b);
      if (sort === "start_desc")
        return b.subscriptionStartDate.localeCompare(a.subscriptionStartDate);
      if (sort === "start_asc")
        return a.subscriptionStartDate.localeCompare(b.subscriptionStartDate);
      if (sort === "renewal_asc")
        return (a.renewalDate ?? "9999").localeCompare(b.renewalDate ?? "9999");
      if (sort === "renewal_desc")
        return (b.renewalDate ?? "").localeCompare(a.renewalDate ?? "");
      if (sort === "customer_desc")
        return b.business.name.localeCompare(a.business.name);
      return a.business.name.localeCompare(b.business.name);
    });
    return result;
  }, [
    countryFilter,
    intervalFilter,
    now,
    paymentFilter,
    planFilter,
    renewalFilter,
    search,
    sort,
    statusFilter,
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
      "Subscription ID",
      "Workspace",
      "Workspace ID",
      "Owner",
      "Owner Email",
      "Plan",
      "Billing Interval",
      "Amount",
      "Currency",
      "Subscription Status",
      "Start Date",
      "Renewal Date",
      "Trial Expiry",
      "Payment Status",
    ];
    const rows = filtered.map((user) => [
      user.subscriptionId,
      user.business.name,
      user.workspaceId,
      user.name,
      user.email,
      user.subscriptionPlan,
      user.billingInterval,
      String(getSubscriptionAmountUsd(user)),
      user.currency,
      user.subscriptionStatus,
      user.subscriptionStartDate,
      user.renewalDate ?? "",
      user.trialExpiresAt ?? "",
      user.paymentStatus,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "clientol-demo-subscriptions.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast(`Exported ${filtered.length} demo subscriptions to CSV.`);
  };

  const openConfirm = (
    mode: Exclude<ConfirmMode, null>,
    target?: PlatformUserRecord
  ) => {
    setErrorMessage(null);
    setReason("");
    setNote("");
    setDays("14");
    setTiming("immediate");
    const subject = target ?? selectedUser;
    if (subject) {
      const currentIndex = PLANS.indexOf(subject.subscriptionPlan);
      const nextIndex =
        currentIndex >= 0 && currentIndex < PLANS.length - 1
          ? currentIndex + 1
          : 1;
      setNewPlan(PLANS[nextIndex]);
    }
    setDrawerTab("overview");
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    if (!selectedUser) return;
    const user = selectedUser;
    let result;

    if (confirmMode === "change_plan") {
      result = subscriptionOperations.changePlan(
        user.id,
        adminIdentity,
        newPlan,
        note
      );
    } else if (confirmMode === "extend_trial") {
      result = subscriptionOperations.extendTrial(
        user.id,
        adminIdentity,
        Number(days),
        reason
      );
    } else if (confirmMode === "activate") {
      result = subscriptionOperations.activate(
        user.id,
        adminIdentity,
        reason
      );
    } else if (confirmMode === "mark_paid") {
      result = subscriptionOperations.markPaid(user.id, adminIdentity, note);
    } else if (confirmMode === "mark_failed") {
      result = subscriptionOperations.markFailed(
        user.id,
        adminIdentity,
        reason
      );
    } else if (confirmMode === "cancel") {
      result = subscriptionOperations.cancel(
        user.id,
        adminIdentity,
        reason,
        timing
      );
    } else if (confirmMode === "renew") {
      result = subscriptionOperations.renew(user.id, adminIdentity);
    } else {
      return;
    }

    if (!result.ok) {
      setErrorMessage(result.error ?? "Action could not be completed.");
      return;
    }
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Demo subscription state updated.");
  };

  const handleSaveBillingNote = () => {
    if (!selectedUser) return;
    const result = subscriptionOperations.addNote(
      selectedUser.id,
      adminIdentity,
      billingNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save note.");
      return;
    }
    setBillingNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal billing note saved.");
  };

  const currentCatalog = selectedUser
    ? getPlanCatalogItem(selectedUser.subscriptionPlan)
    : null;
  const nextCatalog = getPlanCatalogItem(newPlan);

  const confirmTitle =
    confirmMode === "change_plan"
      ? "Change demo plan"
      : confirmMode === "extend_trial"
        ? "Extend demo trial"
        : confirmMode === "activate"
          ? "Activate demo subscription"
          : confirmMode === "mark_paid"
            ? "Mark simulated payment as paid"
            : confirmMode === "mark_failed"
              ? "Mark simulated payment as failed"
              : confirmMode === "cancel"
                ? "Cancel demo subscription"
                : "Renew demo subscription";

  const confirmDescription =
    confirmMode === "change_plan"
      ? "Updates the shared demo subscription, customer plan display and credit allocation. This is a simulated admin action; no payment, invoice or billing provider operation occurs."
      : confirmMode === "extend_trial"
        ? "Extends the trial expiry in the shared demo state. Only eligible free trials can be extended."
        : confirmMode === "activate"
          ? "Activates the demo subscription without changing workspace suspension status. No payment is processed."
          : confirmMode === "mark_paid"
            ? "SIMULATED ONLY: updates the demo payment state to Paid and, where applicable, clears Past due. No money is received and no payment provider is contacted."
            : confirmMode === "mark_failed"
              ? "SIMULATED ONLY: records a failed demo payment and billing attention indicator. The workspace is not automatically suspended."
              : confirmMode === "cancel"
                ? "Cancels the demo subscription state and updates customer-facing information. Customer and workspace records are preserved; no refunds or fees are calculated."
                : "SIMULATED ONLY: advances the demo renewal date and sets the subscription to Active. No payment provider or invoice is involved.";

  return (
    <AdminShell
      title="Subscription & Billing Management"
      subtitle="Monitor customer plans, subscription lifecycle and simulated billing state."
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
                  Subscription &amp; Billing Management
                </h1>
                <AdminStatusPill tone="amber">
                  Simulated demo billing
                </AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Monitor customer plans, renewals, cancellations and payment
                attention · {summary.total} subscriptions
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                MRR, ARR and payment states are derived from demo records. No
                real payments, invoices or billing-provider operations occur.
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
                onChange={(event) =>
                  updateParams({ search: event.target.value })
                }
                placeholder="Search workspace, owner, email or ID"
                aria-label="Search subscriptions"
                className="w-64 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => setShowPlans((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">
                  inventory_2
                </span>
                {showPlans ? "Hide plans" : "Plan configuration"}
              </button>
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

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <AdminMetricCard
            label="Total Subscriptions"
            value={summary.total}
            filterHref="/super-admin/subscriptions"
            tone="indigo"
          />
          <AdminMetricCard
            label="Active Subscriptions"
            value={summary.active}
            filterHref="/super-admin/subscriptions?status=active"
            tone="green"
          />
          <AdminMetricCard
            label="Free Trials"
            value={summary.trial}
            filterHref="/super-admin/subscriptions?status=free_trial"
            tone="amber"
          />
          <AdminMetricCard
            label="Past Due"
            value={summary.pastDue}
            filterHref="/super-admin/subscriptions?status=past_due"
            tone="red"
          />
          <AdminMetricCard
            label="Cancelled"
            value={summary.cancelled}
            filterHref="/super-admin/subscriptions?status=cancelled"
            tone="slate"
          />
          <AdminMetricCard
            label="Expired"
            value={summary.expired}
            filterHref="/super-admin/subscriptions?status=expired"
            tone="slate"
          />
          <AdminMetricCard
            label="MRR (Simulated)"
            value={adminFormatMoney(summary.mrrUsd)}
            tone="green"
            hint="Demo paying subscriptions only"
          />
          <AdminMetricCard
            label="ARR (Simulated)"
            value={adminFormatMoney(summary.arrUsd)}
            tone="indigo"
            hint="MRR × 12 · not collected revenue"
          />
          <AdminMetricCard
            label="Failed Payments"
            value={summary.failedPayments}
            filterHref="/super-admin/subscriptions?payment=failed"
            tone="red"
          />
          <AdminMetricCard
            label="Upcoming Renewals (30d)"
            value={summary.upcomingRenewals}
            filterHref="/super-admin/subscriptions?renewal=30d"
            tone="amber"
          />
        </div>

        {showPlans ? (
          <AdminSection
            title="Plan configuration (read-only)"
            action={
              <AdminStatusPill tone="slate">Backend catalogue required</AdminStatusPill>
            }
          >
            <p className="mb-3 text-[11px] text-[#64748B]">
              Existing plan definitions are shown read-only. Editing plan
              pricing or entitlements requires a backend catalogue service and
              must not mutate live customer subscriptions from the frontend.
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              {PLATFORM_PLAN_CATALOG.map((plan) => (
                <div
                  key={plan.name}
                  className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#111827]">
                      {plan.name}
                    </p>
                    <span className="text-xs font-bold text-[#4F46E5]">
                      {adminFormatMoney(plan.priceUsd)}/mo
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-[#64748B]">
                    {plan.description}
                  </p>
                  <p className="mt-2 text-[10px] font-semibold text-[#475569]">
                    {plan.creditsPerMonth.toLocaleString("en-US")} credits/month ·{" "}
                    {
                      users.filter(
                        (user) =>
                          user.subscriptionPlan === plan.name &&
                          user.subscriptionStatus === "active"
                      ).length
                    }{" "}
                    active subscribers
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {plan.features.map((feature) => (
                      <span
                        key={feature}
                        className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[9px] text-[#475569]"
                      >
                        {feature}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </AdminSection>
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Subscription status
              </label>
              <select
                value={statusFilter}
                onChange={(event) =>
                  updateParams({ status: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All states</option>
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
                Billing interval
              </label>
              <select
                value={intervalFilter}
                onChange={(event) =>
                  updateParams({ interval: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All intervals</option>
                {INTERVALS.map((interval) => (
                  <option key={interval} value={interval}>
                    {adminFormatStatus(interval)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Payment status
              </label>
              <select
                value={paymentFilter}
                onChange={(event) =>
                  updateParams({ payment: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All payments</option>
                {PAYMENT_STATUSES.map((status) => (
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
                Renewal date
              </label>
              <select
                value={renewalFilter}
                onChange={(event) =>
                  updateParams({ renewal: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">Any renewal</option>
                <option value="30d">Next 30 days</option>
                <option value="90d">Next 90 days</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
            <div className="sm:col-span-2 xl:col-span-2">
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                value={sort}
                onChange={(event) => updateParams({ sort: event.target.value })}
                aria-label="Sort subscriptions"
                className={adminSelectClass}
              >
                <option value="customer_asc">Customer A–Z</option>
                <option value="customer_desc">Customer Z–A</option>
                <option value="amount_desc">Highest amount</option>
                <option value="amount_asc">Lowest amount</option>
                <option value="start_desc">Newest start</option>
                <option value="start_asc">Oldest start</option>
                <option value="renewal_asc">Nearest renewal</option>
                <option value="renewal_desc">Latest renewal</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
            <p className="text-[11px] text-[#64748B]">
              {filtered.length} of {users.length} subscriptions shown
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
          <table className="w-full min-w-[1450px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Customer / Workspace</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Plan</th>
                <th className="px-3 py-3">Interval</th>
                <th className="px-3 py-3">Amount</th>
                <th className="px-3 py-3">Subscription status</th>
                <th className="px-3 py-3">Start</th>
                <th className="px-3 py-3">Renewal</th>
                <th className="px-3 py-3">Trial expiry</th>
                <th className="px-3 py-3">Payment status</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((user) => (
                <tr key={user.subscriptionId} className="hover:bg-[#FAFAFF]">
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => openSubscription(user.subscriptionId)}
                      className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                    >
                      {user.business.name}
                    </button>
                    <p className="font-mono text-[10px] text-[#64748B]">
                      {user.subscriptionId}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-[#111827]">{user.name}</p>
                    <p className="text-[10px] text-[#64748B]">{user.email}</p>
                  </td>
                  <td className="px-3 py-3 font-semibold text-[#111827]">
                    {user.subscriptionPlan}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatStatus(user.billingInterval)}
                  </td>
                  <td className="px-3 py-3 font-semibold text-[#111827]">
                    {adminFormatMoney(
                      getSubscriptionAmountUsd(user),
                      user.currency
                    )}{" "}
                    <span className="text-[10px] font-normal text-[#64748B]">
                      {user.currency}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <AdminStatusPill
                      tone={subscriptionTone(user.subscriptionStatus)}
                    >
                      {adminFormatStatus(user.subscriptionStatus)}
                    </AdminStatusPill>
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatDate(user.subscriptionStartDate)}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatDate(user.renewalDate)}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatDate(user.trialExpiresAt)}
                  </td>
                  <td className="px-3 py-3">
                    <AdminStatusPill tone={paymentTone(user.paymentStatus)}>
                      {adminFormatStatus(user.paymentStatus)}
                    </AdminStatusPill>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <AdminActionButton
                        onClick={() => openSubscription(user.subscriptionId)}
                      >
                        View
                      </AdminActionButton>
                      <AdminActionButton
                        onClick={() => {
                          updateParams({ subscription: user.subscriptionId }, false);
                          openConfirm("change_plan", user);
                        }}
                      >
                        Change plan
                      </AdminActionButton>
                      {user.subscriptionStatus === "free_trial" &&
                      user.trialExpiresAt ? (
                        <AdminActionButton
                          onClick={() => {
                            updateParams({ subscription: user.subscriptionId }, false);
                            openConfirm("extend_trial", user);
                          }}
                        >
                          Extend trial
                        </AdminActionButton>
                      ) : null}
                      {["past_due", "cancelled", "expired"].includes(
                        user.subscriptionStatus
                      ) &&
                      user.subscriptionPlan !== "Trial" ? (
                        <AdminActionButton
                          tone="success"
                          onClick={() => {
                            updateParams({ subscription: user.subscriptionId }, false);
                            openConfirm("activate", user);
                          }}
                        >
                          Activate
                        </AdminActionButton>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <AdminEmptyState
              icon="credit_card"
              title="No subscriptions match these filters"
              description="Try clearing filters or searching a different workspace, owner or subscription ID."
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

      {/* Subscription detail drawer */}
      {selectedUser ? (
        <AdminDrawer
          title={selectedUser.business.name}
          subtitle={`${selectedUser.subscriptionId} · ${selectedUser.subscriptionPlan} · ${adminFormatStatus(
            selectedUser.subscriptionStatus
          )}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "billing_history", label: "Billing history" },
                  { key: "notes", label: "Billing notes" },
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
                onClick={() => openConfirm("change_plan")}
                className="rounded-lg border border-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:bg-[#EEF2FF] cursor-pointer"
              >
                Change plan
              </button>
              {selectedUser.subscriptionStatus === "free_trial" &&
              selectedUser.trialExpiresAt ? (
                <button
                  type="button"
                  onClick={() => openConfirm("extend_trial")}
                  className="rounded-lg border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B45309] hover:bg-amber-50 cursor-pointer"
                >
                  Extend trial
                </button>
              ) : null}
              {["past_due", "cancelled", "expired"].includes(
                selectedUser.subscriptionStatus
              ) && selectedUser.subscriptionPlan !== "Trial" ? (
                <button
                  type="button"
                  onClick={() => openConfirm("activate")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Activate
                </button>
              ) : null}
              <Link
                href={`/super-admin/workspaces?workspace=${selectedUser.workspaceId}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
              <Link
                href={`/super-admin/users?user=${selectedUser.id}`}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Customer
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
                <AdminStatusPill
                  tone={subscriptionTone(selectedUser.subscriptionStatus)}
                >
                  Subscription: {adminFormatStatus(selectedUser.subscriptionStatus)}
                </AdminStatusPill>
                <AdminStatusPill tone={paymentTone(selectedUser.paymentStatus)}>
                  Payment: {adminFormatStatus(selectedUser.paymentStatus)}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={
                    getWorkspaceStatus(selectedUser) === "active"
                      ? "green"
                      : getWorkspaceStatus(selectedUser) === "suspended"
                        ? "red"
                        : "indigo"
                  }
                >
                  Workspace: {adminFormatStatus(getWorkspaceStatus(selectedUser))}
                </AdminStatusPill>
              </div>

              <AdminSection title="Customer and workspace">
                <AdminDetailRow
                  label="Workspace name"
                  value={selectedUser.business.name}
                />
                <AdminDetailRow
                  label="Workspace ID"
                  value={selectedUser.workspaceId}
                />
                <AdminDetailRow label="Owner" value={selectedUser.name} />
                <AdminDetailRow label="Owner email" value={selectedUser.email} />
                <AdminDetailRow
                  label="Workspace status"
                  value={adminFormatStatus(getWorkspaceStatus(selectedUser))}
                />
              </AdminSection>

              <AdminSection title="Plan information">
                <AdminDetailRow
                  label="Plan name"
                  value={selectedUser.subscriptionPlan}
                />
                <AdminDetailRow
                  label="Plan description"
                  value={currentCatalog?.description}
                />
                <AdminDetailRow
                  label="Billing interval"
                  value={adminFormatStatus(selectedUser.billingInterval)}
                />
                <AdminDetailRow
                  label="Price"
                  value={`${adminFormatMoney(
                    getSubscriptionAmountUsd(selectedUser),
                    selectedUser.currency
                  )} / ${selectedUser.billingInterval}`}
                />
                <AdminDetailRow
                  label="Included credits"
                  value={`${currentCatalog?.creditsPerMonth.toLocaleString("en-US")} / month`}
                />
                <AdminDetailRow
                  label="Feature entitlements"
                  value={currentCatalog?.features.join(", ")}
                />
              </AdminSection>

              <AdminSection title="Subscription lifecycle">
                <AdminDetailRow
                  label="Start date"
                  value={adminFormatDate(selectedUser.subscriptionStartDate)}
                />
                <AdminDetailRow
                  label="Trial start"
                  value={adminFormatDate(selectedUser.trialStartDate)}
                />
                <AdminDetailRow
                  label="Trial expiry"
                  value={adminFormatDate(selectedUser.trialExpiresAt)}
                />
                <AdminDetailRow
                  label="Current status"
                  value={adminFormatStatus(selectedUser.subscriptionStatus)}
                />
                <AdminDetailRow
                  label="Renewal date"
                  value={adminFormatDate(selectedUser.renewalDate)}
                />
                <AdminDetailRow
                  label="Cancellation date"
                  value={adminFormatDate(selectedUser.cancellationDate)}
                />
              </AdminSection>

              <AdminSection title="Payment information">
                <AdminDetailRow
                  label="Simulated payment status"
                  value={adminFormatStatus(selectedUser.paymentStatus)}
                />
                <AdminDetailRow
                  label="Failed payment reason"
                  value={selectedUser.paymentFailureReason}
                />
                <AdminDetailRow
                  label="Invoice references / card details"
                  value={null}
                  unavailable="Not available — no billing provider connected"
                />
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <AdminActionButton
                    tone="success"
                    disabled={!["paid", "pending", "failed"].includes(
                      selectedUser.paymentStatus
                    )}
                    onClick={() => openConfirm("mark_paid")}
                    title="Simulated admin action only; no money is received"
                  >
                    Mark payment as paid (simulated)
                  </AdminActionButton>
                  <AdminActionButton
                    tone="danger"
                    disabled={selectedUser.subscriptionStatus === "free_trial"}
                    onClick={() => openConfirm("mark_failed")}
                    title="Record a simulated failed payment"
                  >
                    Mark payment as failed
                  </AdminActionButton>
                </div>
              </AdminSection>

              <AdminSection title="Usage and entitlements">
                <AdminDetailRow
                  label="Credits allocated"
                  value={selectedUser.creditsAllocated.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Credits consumed"
                  value={selectedUser.creditsConsumed.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Remaining credits"
                  value={selectedUser.creditsBalance.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Applicable plan limits"
                  value={`${currentCatalog?.creditsPerMonth.toLocaleString("en-US")} credits/month · ${currentCatalog?.features.join(", ")}`}
                />
              </AdminSection>

              <AdminSection
                title="Admin activity"
                action={
                  <button
                    type="button"
                    onClick={() => setDrawerTab("billing_history")}
                    className="text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                  >
                    View billing history
                  </button>
                }
              >
                {billingHistory(selectedUser)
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

              <AdminSection title="Lifecycle controls">
                <div className="flex flex-wrap gap-1.5">
                  <AdminActionButton
                    tone="success"
                    disabled={
                      !["active", "past_due", "cancelled", "expired"].includes(
                        selectedUser.subscriptionStatus
                      ) || selectedUser.subscriptionPlan === "Trial"
                    }
                    onClick={() => openConfirm("renew")}
                    title="Simulated renewal; advances the demo renewal date"
                  >
                    Renew subscription
                  </AdminActionButton>
                  <AdminActionButton
                    tone="danger"
                    disabled={["cancelled", "expired", "free_trial"].includes(
                      selectedUser.subscriptionStatus
                    )}
                    onClick={() => openConfirm("cancel")}
                  >
                    Cancel subscription
                  </AdminActionButton>
                  <AdminActionButton
                    onClick={() => {
                      setDrawerTab("notes");
                      setErrorMessage(null);
                    }}
                  >
                    Add internal billing note
                  </AdminActionButton>
                </div>
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "billing_history" ? (
            <AdminSection title="Billing history (chronological demo events)">
              <p className="mb-3 text-[11px] text-[#64748B]">
                Subscription lifecycle and simulated payment events only. No
                invoices, transaction references or payment card details are
                stored or fabricated in this frontend demo.
              </p>
              <div className="space-y-2">
                {billingHistory(selectedUser).map((event) => (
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
                      Actor: {event.actor}
                    </p>
                  </div>
                ))}
              </div>
            </AdminSection>
          ) : null}

          {drawerTab === "notes" ? (
            <>
              <AdminSection title="Add internal billing note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Internal notes stay in the Admin console and never appear in
                  the customer subscription or billing view.
                </p>
                <textarea
                  rows={3}
                  value={billingNote}
                  onChange={(event) => setBillingNote(event.target.value)}
                  aria-label="Internal billing note"
                  placeholder="Internal billing note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveBillingNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal billing notes (admin only)">
                {selectedUser.subscriptionNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal billing notes recorded yet.
                  </p>
                ) : (
                  selectedUser.subscriptionNotes.map((entry) => (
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
          confirmMode === "change_plan"
            ? "Change plan (demo)"
            : confirmMode === "extend_trial"
              ? "Extend trial"
              : confirmMode === "activate"
                ? "Activate subscription"
                : confirmMode === "mark_paid"
                  ? "Mark as paid (simulated)"
                  : confirmMode === "mark_failed"
                    ? "Mark as failed (simulated)"
                    : confirmMode === "cancel"
                      ? "Cancel subscription"
                      : "Renew subscription"
        }
        tone={
          confirmMode === "mark_failed" || confirmMode === "cancel"
            ? "danger"
            : "primary"
        }
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "change_plan" && selectedUser ? (
          <>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-[11px] space-y-1">
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">Current plan</span>
                <span className="font-bold">{selectedUser.subscriptionPlan}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">New plan</span>
                <span className="font-bold text-[#4F46E5]">{newPlan}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">Current price</span>
                <span className="font-semibold">
                  {adminFormatMoney(
                    getSubscriptionAmountUsd(selectedUser),
                    selectedUser.currency
                  )}{" "}
                  / {selectedUser.billingInterval}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">New price</span>
                <span className="font-semibold">
                  {adminFormatMoney(
                    getPlanCatalogItem(newPlan).priceUsd,
                    selectedUser.currency
                  )}{" "}
                  / {selectedUser.billingInterval}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">Billing interval</span>
                <span className="font-semibold">
                  {adminFormatStatus(selectedUser.billingInterval)}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-[#64748B]">Credit difference</span>
                <span className="font-semibold">
                  {currentCatalog?.creditsPerMonth.toLocaleString("en-US")} →{" "}
                  {nextCatalog.creditsPerMonth.toLocaleString("en-US")} credits/mo
                </span>
              </p>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                New plan *
              </label>
              <select
                value={newPlan}
                onChange={(event) =>
                  setNewPlan(event.target.value as PlatformPlanName)
                }
                className={adminSelectClass}
              >
                {PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {plan} · {adminFormatMoney(getPlanCatalogItem(plan).priceUsd)}
                    /mo
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional)
              </label>
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}

        {confirmMode === "extend_trial" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Extension days (1–365) *
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={days}
                onChange={(event) => setDays(event.target.value)}
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Reason *
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for extending the trial"
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}

        {confirmMode === "mark_paid" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}

        {confirmMode === "mark_failed" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Failed payment reason *
            </label>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Simulated failure reason"
              className={adminInputClass}
            />
          </div>
        ) : null}

        {confirmMode === "cancel" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Cancellation reason *
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for cancelling the demo subscription"
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Effective timing
              </label>
              <select
                value={timing}
                onChange={(event) =>
                  setTiming(event.target.value as "immediate" | "period_end")
                }
                className={adminSelectClass}
              >
                <option value="immediate">Immediate</option>
                <option value="period_end">End of current period</option>
              </select>
            </div>
          </>
        ) : null}

        {confirmMode === "activate" ? (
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
