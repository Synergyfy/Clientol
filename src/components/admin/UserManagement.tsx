"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import AdminShell from "@/components/admin/AdminShell";
import {
  AdminConfirmDialog,
  AdminStatusPill,
  AdminToast,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/AdminUI";
import { useDemoStore, updatePlatformAdminState } from "@/lib/demo/demo-api";
import {
  PLATFORM_PLAN_PRICES_USD,
  PLATFORM_USAGE_LABELS,
  type PlatformAccountStatus,
  type PlatformSubscriptionStatus,
  type PlatformUsageMetric,
  type PlatformUserRecord,
} from "@/lib/demo/platform-admin-data";

const PAGE_SIZE = 8;

type DrawerMode =
  | "view"
  | "edit"
  | "suspend"
  | "reactivate"
  | "restrict"
  | "credits"
  | "notify"
  | "note";
type ConfirmMode = "suspend" | "reactivate" | "restrict" | "credits" | "notify" | null;

const ACCOUNT_STATUSES: PlatformAccountStatus[] = [
  "active",
  "suspended",
  "pending_verification",
  "restricted",
];
const SUBSCRIPTION_STATUSES: PlatformSubscriptionStatus[] = [
  "free_trial",
  "active",
  "past_due",
  "cancelled",
  "expired",
];
const PLANS = ["Starter", "Growth", "Scale", "Trial"] as const;

const accountTone = (status: PlatformAccountStatus) =>
  status === "active"
    ? "green"
    : status === "suspended"
      ? "red"
      : status === "restricted"
        ? "indigo"
        : "amber";

const subscriptionTone = (status: PlatformSubscriptionStatus) =>
  status === "active"
    ? "green"
    : status === "free_trial"
      ? "amber"
      : status === "past_due"
        ? "red"
        : "slate";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const formatStatus = (status: string) =>
  status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());

const lastActivityOf = (user: PlatformUserRecord) =>
  user.activity[0]?.timestamp ?? user.registrationDate;

function daysAgoTimestamp(days: number): number {
  return Date.now() - days * 24 * 60 * 60 * 1000;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] py-2 last:border-0">
      <span className="text-[11px] font-medium text-[#64748B]">{label}</span>
      <span className="max-w-[60%] text-right text-[11px] font-semibold text-[#111827]">
        {value || "Not available in demo data"}
      </span>
    </div>
  );
}

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function UserManagement() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();

  const users = store.platformAdmin.users;
  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("view");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [restrictMode, setRestrictMode] = useState<"apply" | "remove">("apply");
  const [creditType, setCreditType] = useState<"add" | "remove">("add");
  const [creditAmount, setCreditAmount] = useState("");
  const [notificationSubject, setNotificationSubject] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [editDraft, setEditDraft] = useState({
    name: "",
    businessName: "",
    businessType: "",
    services: "",
    targetCountries: "",
    targetIndustries: "",
  });

  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";

  const statusFilter = searchParams.get("status") ?? "all";
  const subscriptionFilter = searchParams.get("subscription") ?? "all";
  const planFilter = searchParams.get("plan") ?? "all";
  const countryFilter = searchParams.get("country") ?? "all";
  const registeredFilter =
    searchParams.get("registered") ??
    (searchParams.get("period") === "recent" ? "30d" : "all");
  const lastActivityFilter = searchParams.get("lastActivity") ?? "all";
  const sort = searchParams.get("sort") ?? "registered_desc";
  const search = searchParams.get("search") ?? "";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const selectedUserId = searchParams.get("user");
  const selectedUser = users.find((user) => user.id === selectedUserId);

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

  const prepareEditDraft = (user: PlatformUserRecord) => {
    setEditDraft({
      name: user.name,
      businessName: user.business.name,
      businessType: user.business.type,
      services: user.business.services.join(", "),
      targetCountries: user.business.targetCountries.join(", "),
      targetIndustries: user.business.targetIndustries.join(", "),
    });
  };

  const openUser = (userId: string, mode: DrawerMode = "view") => {
    const target = users.find((candidate) => candidate.id === userId);
    if (target && mode === "edit") prepareEditDraft(target);
    setDrawerMode(mode);
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ user: userId }, false);
  };

  const closeDrawer = () => {
    setDrawerMode("view");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ user: null }, false);
  };

  const summary = useMemo(
    () => ({
      total: users.length,
      active: users.filter((user) => user.accountStatus === "active").length,
      trial: users.filter((user) => user.subscriptionStatus === "free_trial").length,
      paying: users.filter(
        (user) =>
          user.subscriptionStatus === "active" && user.subscriptionPlan !== "Trial"
      ).length,
      suspended: users.filter((user) => user.accountStatus === "suspended").length,
      recent: users.filter(
        (user) => new Date(user.registrationDate).getTime() >= daysAgoTimestamp(30)
      ).length,
    }),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = users.filter((user) => {
      if (q) {
        const matches =
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q) ||
          user.id.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (statusFilter !== "all" && user.accountStatus !== statusFilter) return false;
      if (planFilter !== "all" && user.subscriptionPlan !== planFilter) return false;
      if (subscriptionFilter === "paid") {
        if (
          user.subscriptionStatus !== "active" ||
          user.subscriptionPlan === "Trial"
        )
          return false;
      } else if (
        subscriptionFilter !== "all" &&
        user.subscriptionStatus !== subscriptionFilter
      ) {
        return false;
      }
      if (countryFilter !== "all" && user.country !== countryFilter) return false;
      if (registeredFilter === "30d" || registeredFilter === "recent") {
        if (new Date(user.registrationDate).getTime() < daysAgoTimestamp(30)) return false;
      } else if (registeredFilter === "90d") {
        if (new Date(user.registrationDate).getTime() < daysAgoTimestamp(90)) return false;
      } else if (registeredFilter === "custom") {
        const registered = new Date(user.registrationDate).getTime();
        if (from) {
          const start = new Date(`${from}T00:00:00`).getTime();
          if (!Number.isNaN(start) && registered < start) return false;
        }
        if (to) {
          const end = new Date(`${to}T23:59:59.999`).getTime();
          if (!Number.isNaN(end) && registered > end) return false;
        }
      }
      if (lastActivityFilter !== "all") {
        const days = lastActivityFilter === "7d" ? 7 : lastActivityFilter === "30d" ? 30 : 90;
        if (new Date(lastActivityOf(user)).getTime() < daysAgoTimestamp(days)) return false;
      }
      return true;
    });

    result.sort((a, b) => {
      if (sort === "name_asc") return a.name.localeCompare(b.name);
      if (sort === "name_desc") return b.name.localeCompare(a.name);
      if (sort === "credits_desc") return b.creditsBalance - a.creditsBalance;
      if (sort === "last_activity_desc")
        return lastActivityOf(b).localeCompare(lastActivityOf(a));
      if (sort === "registered_asc")
        return a.registrationDate.localeCompare(b.registrationDate);
      return b.registrationDate.localeCompare(a.registrationDate);
    });
    return result;
  }, [
    countryFilter,
    from,
    lastActivityFilter,
    planFilter,
    registeredFilter,
    search,
    sort,
    statusFilter,
    subscriptionFilter,
    to,
    users,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const page = Math.min(Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1), pageCount);
  const pageUsers = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const countries = useMemo(
    () => [...new Set(users.map((user) => user.country))].sort(),
    [users]
  );

  const handleExport = () => {
    const header = [
      "User ID",
      "Name",
      "Email",
      "Country",
      "Account Type",
      "Registration Date",
      "Plan",
      "Subscription Status",
      "Account Status",
      "Credit Balance",
      "Last Activity",
    ];
    const rows = filtered.map((user) => [
      user.id,
      user.name,
      user.email,
      user.countryName,
      user.accountType,
      user.registrationDate,
      user.subscriptionPlan,
      user.subscriptionStatus,
      user.accountStatus,
      String(user.creditsBalance),
      lastActivityOf(user),
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "clientol-demo-users.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setToast(`Exported ${filtered.length} demo users to CSV.`);
  };

  const mutateUser = (userId: string, mutate: (user: PlatformUserRecord) => void) => {
    updatePlatformAdminState((state) => {
      const user = state.users.find((candidate) => candidate.id === userId);
      if (user) mutate(user);
    });
  };

  const recordAudit = (user: PlatformUserRecord, action: string, detail?: string) => {
    const timestamp = new Date().toISOString();
    user.auditEvents.unshift({
      id: `${user.id}-audit-${Date.now()}`,
      timestamp,
      kind: "account",
      status: action,
      reason: detail,
      actor: adminIdentity,
    });
    user.activity.unshift({
      id: `${user.id}-activity-${Date.now()}`,
      timestamp,
      description: `Admin action: ${formatStatus(action)}`,
      resource: user.business.name,
      status: "Recorded",
      href: `/super-admin/users?user=${user.id}`,
    });
  };

  const openConfirm = (
    mode: Exclude<ConfirmMode, null>,
    target: PlatformUserRecord | undefined = selectedUser
  ) => {
    setErrorMessage(null);
    setReason(target?.restriction?.active ? target.restriction.reason : "");
    setNote("");
    setCreditAmount("");
    setCreditType("add");
    setRestrictMode(target?.restriction?.active ? "remove" : "apply");
    setNotificationSubject("");
    setNotificationMessage("");
    setDrawerMode("view");
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    if (!selectedUser) return;
    const user = selectedUser;
    const now = new Date().toISOString();

    if (confirmMode === "suspend") {
      if (!reason.trim()) {
        setErrorMessage("A suspension reason is required.");
        return;
      }
      mutateUser(user.id, (target) => {
        target.accountStatus = "suspended";
        target.statusHistory.unshift({
          id: `${target.id}-status-${Date.now()}`,
          timestamp: now,
          kind: "account",
          status: "suspended",
          reason: reason.trim(),
          note: note.trim() || undefined,
          actor: adminIdentity,
        });
        recordAudit(target, "suspended", reason.trim());
      });
      setToast(`${user.name} is suspended in the demo customer experience.`);
    }

    if (confirmMode === "reactivate") {
      mutateUser(user.id, (target) => {
        target.accountStatus = target.restriction?.active ? "restricted" : "active";
        target.statusHistory.unshift({
          id: `${target.id}-status-${Date.now()}`,
          timestamp: now,
          kind: "account",
          status: target.accountStatus,
          reason: "Account reactivated by administrator",
          actor: adminIdentity,
        });
        recordAudit(target, "reactivated", "Suspension removed");
      });
      setToast(`${user.name} is reactivated in the demo customer experience.`);
    }

    if (confirmMode === "restrict") {
      if (!reason.trim()) {
        setErrorMessage("A restriction reason is required.");
        return;
      }
      mutateUser(user.id, (target) => {
        const applying = restrictMode === "apply";
        target.restriction = {
          active: applying,
          reason: reason.trim(),
          appliedAt: applying ? now : target.restriction?.appliedAt ?? null,
          removedAt: applying ? null : now,
        };
        if (applying && target.accountStatus !== "suspended")
          target.accountStatus = "restricted";
        if (!applying && target.accountStatus === "restricted")
          target.accountStatus = "active";
        target.statusHistory.unshift({
          id: `${target.id}-restriction-${Date.now()}`,
          timestamp: now,
          kind: "restriction",
          status: applying ? "restricted" : "active",
          reason: reason.trim(),
          actor: adminIdentity,
        });
        recordAudit(target, applying ? "restriction_applied" : "restriction_removed", reason.trim());
      });
      setToast(
        restrictMode === "apply"
          ? `Restriction applied to ${user.name}. Campaign and automation changes are paused in demo.`
          : `Restriction removed from ${user.name}.`
      );
    }

    if (confirmMode === "credits") {
      const amount = Number(creditAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        setErrorMessage("Enter a positive whole credit amount.");
        return;
      }
      if (!Number.isInteger(amount)) {
        setErrorMessage("Credit amounts must be whole numbers.");
        return;
      }
      if (creditType === "remove" && amount > user.creditsBalance) {
        setErrorMessage("Cannot remove more credits than the current demo balance.");
        return;
      }
      if (!reason.trim()) {
        setErrorMessage("A credit adjustment reason is required.");
        return;
      }
      const delta = creditType === "add" ? amount : -amount;
      mutateUser(user.id, (target) => {
        target.creditsBalance += delta;
        target.creditEvents.unshift({
          id: `${target.id}-credit-adjust-${Date.now()}`,
          timestamp: now,
          type: "adjustment",
          amount: delta,
          reason: reason.trim(),
        });
        recordAudit(target, "credits_adjusted", `${delta > 0 ? "+" : ""}${delta} credits · ${reason.trim()}`);
      });
      setToast(`Demo credit balance updated by ${delta > 0 ? "+" : ""}${delta} credits.`);
    }

    if (confirmMode === "notify") {
      if (!notificationSubject.trim() || !notificationMessage.trim()) {
        setErrorMessage("A subject and message are required.");
        return;
      }
      mutateUser(user.id, (target) => {
        target.notifications.unshift({
          id: `${target.id}-notification-${Date.now()}`,
          createdAt: now,
          subject: notificationSubject.trim(),
          message: notificationMessage.trim(),
          source: "admin",
          read: false,
        });
        recordAudit(target, "notification_prepared", notificationSubject.trim());
      });
      setToast("Demo notification added to the simulated customer notification area.");
    }

    setConfirmMode(null);
    setDrawerMode("view");
  };

  const handleSaveEdit = () => {
    if (!selectedUser) return;
    if (!editDraft.name.trim() || !editDraft.businessName.trim()) {
      setErrorMessage("Name and business name are required.");
      return;
    }
    mutateUser(selectedUser.id, (target) => {
      target.name = editDraft.name.trim();
      target.business.name = editDraft.businessName.trim();
      target.business.type = editDraft.businessType.trim();
      target.business.services = splitList(editDraft.services);
      target.business.targetCountries = splitList(editDraft.targetCountries);
      target.business.targetIndustries = splitList(editDraft.targetIndustries);
      recordAudit(target, "profile_edited", "Permitted profile fields updated in demo");
    });
    setErrorMessage(null);
    setDrawerMode("view");
    setToast("Profile changes saved in demo state.");
  };

  const handleSaveNote = () => {
    if (!selectedUser) return;
    if (!adminNote.trim()) {
      setErrorMessage("An internal note cannot be empty.");
      return;
    }
    mutateUser(selectedUser.id, (target) => {
      target.adminNotes.unshift({
        id: `${target.id}-note-${Date.now()}`,
        createdAt: new Date().toISOString(),
        author: adminIdentity,
        body: adminNote.trim(),
      });
      recordAudit(target, "admin_note_added", "Internal note added");
    });
    setAdminNote("");
    setErrorMessage(null);
    setDrawerMode("view");
    setToast("Internal admin note saved. It is not visible in the customer app.");
  };

  const confirmTitle =
    confirmMode === "suspend"
      ? "Suspend demo account"
      : confirmMode === "reactivate"
        ? "Reactivate demo account"
        : confirmMode === "restrict"
          ? restrictMode === "apply"
            ? "Apply account restriction"
            : "Remove account restriction"
          : confirmMode === "credits"
            ? "Adjust demo credits"
            : "Prepare demo notification";

  const confirmDescription =
    confirmMode === "suspend"
      ? "The demo customer account will lose normal access until reactivated. Existing records remain intact."
      : confirmMode === "reactivate"
        ? "Normal demo customer access will be restored. Suspension history remains recorded."
        : confirmMode === "restrict"
          ? "A restriction pauses campaign and automation changes but is not a full suspension."
          : confirmMode === "credits"
            ? "This changes only the isolated demo credit balance and records an audit event."
            : "This adds a simulated notification to the customer demo area. No real email is sent.";

  return (
    <AdminShell
      title="User Management"
      subtitle="Manage Clientol customer accounts."
    >
      <div className="space-y-5">
        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">User Management</h1>
                <AdminStatusPill tone="indigo">Demo accounts</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Manage Clientol customer accounts · {summary.total} total users
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Account creation requires backend provisioning, so no Add User form is shown in this frontend demo.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={search}
                onChange={(event) => {
                  updateParams({ search: event.target.value });
                }}
                placeholder="Search name, email or user ID"
                aria-label="Search users"
                className="w-60 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <span
                title="Account creation requires backend provisioning. No fake production accounts are created in this demo."
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#94A3B8] cursor-not-allowed"
                aria-disabled="true"
              >
                <span className="material-symbols-outlined text-base">person_add</span>
                Add User unavailable
              </span>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export Users
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {[
            { label: "Total users", value: summary.total, href: "/super-admin/users", tone: "indigo" as const },
            { label: "Active users", value: summary.active, href: "/super-admin/users?status=active", tone: "green" as const },
            { label: "Trial users", value: summary.trial, href: "/super-admin/users?subscription=trial", tone: "amber" as const },
            { label: "Paying users", value: summary.paying, href: "/super-admin/users?subscription=paid", tone: "green" as const },
            { label: "Suspended users", value: summary.suspended, href: "/super-admin/users?status=suspended", tone: "red" as const },
            { label: "Recently registered", value: summary.recent, href: "/super-admin/users?period=recent", tone: "indigo" as const },
          ].map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="rounded-xl border border-[#E5E7EB] bg-white p-3 transition-colors hover:border-[#4F46E5]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">{item.label}</p>
                <span className={`h-1.5 w-1.5 rounded-full ${
                  item.tone === "green" ? "bg-emerald-500" : item.tone === "red" ? "bg-red-500" : item.tone === "amber" ? "bg-amber-500" : "bg-indigo-500"
                }`} />
              </div>
              <p className="mt-2 text-xl font-bold text-[#111827]">{item.value}</p>
            </Link>
          ))}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Account status</label>
              <select
                value={statusFilter}
                onChange={(event) => updateParams({ status: event.target.value })}
                className={adminSelectClass}
              >
                <option value="all">All statuses</option>
                {ACCOUNT_STATUSES.map((status) => (
                  <option key={status} value={status}>{formatStatus(status)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Subscription plan</label>
              <select
                value={planFilter}
                onChange={(event) => updateParams({ plan: event.target.value })}
                className={adminSelectClass}
              >
                <option value="all">All plans</option>
                {PLANS.map((plan) => (
                  <option key={plan} value={plan}>{plan}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Subscription status</label>
              <select
                value={subscriptionFilter}
                onChange={(event) => updateParams({ subscription: event.target.value })}
                className={adminSelectClass}
              >
                <option value="all">All subscription states</option>
                <option value="paid">Paid / active</option>
                {SUBSCRIPTION_STATUSES.map((status) => (
                  <option key={status} value={status}>{formatStatus(status)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Country</label>
              <select
                value={countryFilter}
                onChange={(event) => updateParams({ country: event.target.value })}
                className={adminSelectClass}
              >
                <option value="all">All countries</option>
                {countries.map((country) => (
                  <option key={country} value={country}>{country}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Registration date</label>
              <select
                value={registeredFilter}
                onChange={(event) => updateParams({ registered: event.target.value, period: null })}
                className={adminSelectClass}
              >
                <option value="all">Any time</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="custom">Custom range</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">Last activity</label>
              <select
                value={lastActivityFilter}
                onChange={(event) => updateParams({ lastActivity: event.target.value })}
                className={adminSelectClass}
              >
                <option value="all">Any activity</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
              </select>
            </div>
            {registeredFilter === "custom" ? (
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">From</label>
                  <input
                    type="date"
                    value={from}
                    onChange={(event) => updateParams({ from: event.target.value }, false)}
                    className={adminInputClass}
                  />
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">To</label>
                  <input
                    type="date"
                    value={to}
                    onChange={(event) => updateParams({ to: event.target.value }, false)}
                    className={adminInputClass}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
            <p className="text-[11px] text-[#64748B]">
              Showing {filtered.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} users
            </p>
            <div className="flex items-center gap-2">
              <select
                value={sort}
                onChange={(event) => updateParams({ sort: event.target.value })}
                aria-label="Sort users"
                className={`${adminSelectClass} w-auto`}
              >
                <option value="registered_desc">Newest registration</option>
                <option value="registered_asc">Oldest registration</option>
                <option value="name_asc">Name A–Z</option>
                <option value="name_desc">Name Z–A</option>
                <option value="credits_desc">Highest credits</option>
                <option value="last_activity_desc">Most recent activity</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  router.replace(pathname, { scroll: false });
                }}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
          <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">User identity</th>
                <th className="px-3 py-3">Country</th>
                <th className="px-3 py-3">Account type</th>
                <th className="px-3 py-3">Registered</th>
                <th className="px-3 py-3">Plan</th>
                <th className="px-3 py-3">Subscription</th>
                <th className="px-3 py-3">Account status</th>
                <th className="px-3 py-3">Credits</th>
                <th className="px-3 py-3">Last activity</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageUsers.map((user) => (
                <tr key={user.id} className="hover:bg-[#FAFAFF]">
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => openUser(user.id)}
                      className="flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${user.avatarTone}`}>
                        {user.initials}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-bold text-[#111827] hover:text-[#4F46E5]">{user.name}</span>
                        <span className="block text-[10px] text-[#64748B]">{user.email}</span>
                      </span>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-[#475569]">{user.countryName}</td>
                  <td className="px-3 py-3 text-[#475569]">{user.accountType}</td>
                  <td className="px-3 py-3 text-[#475569]">{formatDate(user.registrationDate)}</td>
                  <td className="px-3 py-3 font-semibold text-[#111827]">{user.subscriptionPlan}</td>
                  <td className="px-3 py-3">
                    <AdminStatusPill tone={subscriptionTone(user.subscriptionStatus)}>
                      {formatStatus(user.subscriptionStatus)}
                    </AdminStatusPill>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <AdminStatusPill tone={accountTone(user.accountStatus)}>
                        {formatStatus(user.accountStatus)}
                      </AdminStatusPill>
                      {user.restriction?.active ? (
                        <AdminStatusPill tone="indigo">Restricted action</AdminStatusPill>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-semibold text-[#111827]">
                    {user.creditsBalance.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">{formatDateTime(lastActivityOf(user))}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => openUser(user.id)}
                        className="rounded border border-[#E5E7EB] px-1.5 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => openUser(user.id, "edit")}
                        className="rounded border border-[#E5E7EB] px-1.5 py-1 text-[10px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                      >
                        Edit
                      </button>
                      {user.accountStatus === "suspended" ? (
                        <button
                          type="button"
                          onClick={() => {
                            openConfirm("reactivate", user);
                            updateParams({ user: user.id }, false);
                          }}
                          className="rounded border border-emerald-200 px-1.5 py-1 text-[10px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                        >
                          Reactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            openConfirm("suspend", user);
                            updateParams({ user: user.id }, false);
                          }}
                          className="rounded border border-red-200 px-1.5 py-1 text-[10px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <span className="material-symbols-outlined text-3xl text-[#94A3B8]">person_search</span>
              <p className="text-sm font-bold text-[#111827]">No users match these filters</p>
              <p className="text-[11px] text-[#64748B]">Try clearing filters or searching a different user ID.</p>
              <button
                type="button"
                onClick={() => router.replace(pathname, { scroll: false })}
                className="mt-1 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </div>

        {filtered.length > PAGE_SIZE ? (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => updateParams({ page: String(page - 1) }, false)}
              disabled={page <= 1}
              className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <p className="text-[11px] font-semibold text-[#475569]">
              Page {page} of {pageCount}
            </p>
            <button
              type="button"
              onClick={() => updateParams({ page: String(page + 1) }, false)}
              disabled={page >= pageCount}
              className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        ) : null}
      </div>

      {/* User detail drawer */}
      {selectedUser ? (
        <div className="fixed inset-0 z-[70]">
          <button
            type="button"
            aria-label="Close user detail"
            onClick={closeDrawer}
            className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px] cursor-default"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`User detail for ${selectedUser.name}`}
            className="absolute right-0 top-0 flex h-full w-full max-w-2xl flex-col border-l border-[#E5E7EB] bg-[#F8FAFC] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] bg-white px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${selectedUser.avatarTone}`}>
                  {selectedUser.initials}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold text-[#111827]">{selectedUser.name}</h2>
                  <p className="truncate text-[11px] text-[#64748B]">{selectedUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close drawer"
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <div className="border-b border-[#E5E7EB] bg-white px-5 py-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "View", mode: "view" as DrawerMode },
                  { label: "Edit", mode: "edit" as DrawerMode },
                  {
                    label: selectedUser.accountStatus === "suspended" ? "Reactivate" : "Suspend",
                    mode: (selectedUser.accountStatus === "suspended" ? "reactivate" : "suspend") as DrawerMode,
                  },
                  {
                    label: selectedUser.restriction?.active ? "Remove restriction" : "Restrict",
                    mode: "restrict" as DrawerMode,
                  },
                  { label: "Credits", mode: "credits" as DrawerMode },
                  { label: "Notify", mode: "notify" as DrawerMode },
                  { label: "Internal note", mode: "note" as DrawerMode },
                ].map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      if (["suspend", "reactivate", "restrict", "credits", "notify"].includes(action.mode)) {
                        openConfirm(action.mode as Exclude<ConfirmMode, null>);
                      } else {
                        setConfirmMode(null);
                        setDrawerMode(action.mode);
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold cursor-pointer ${
                      drawerMode === action.mode || confirmMode === action.mode
                        ? "border-[#4F46E5] bg-indigo-50 text-[#4338CA]"
                        : "border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                    }`}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-5">
              {errorMessage ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#B91C1C]">
                  {errorMessage}
                </div>
              ) : null}

              {drawerMode === "edit" ? (
                <Section title="Edit permitted profile fields">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Full name
                      <input
                        value={editDraft.name}
                        onChange={(event) => setEditDraft({ ...editDraft, name: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Business name
                      <input
                        value={editDraft.businessName}
                        onChange={(event) => setEditDraft({ ...editDraft, businessName: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Business type
                      <input
                        value={editDraft.businessType}
                        onChange={(event) => setEditDraft({ ...editDraft, businessType: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Services (comma separated)
                      <input
                        value={editDraft.services}
                        onChange={(event) => setEditDraft({ ...editDraft, services: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Target countries
                      <input
                        value={editDraft.targetCountries}
                        onChange={(event) => setEditDraft({ ...editDraft, targetCountries: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                    <label className="text-[10px] font-bold uppercase text-[#64748B]">
                      Target industries
                      <input
                        value={editDraft.targetIndustries}
                        onChange={(event) => setEditDraft({ ...editDraft, targetIndustries: event.target.value })}
                        className={`${adminInputClass} mt-1`}
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-[10px] text-[#94A3B8]">
                    Identity fields such as email, user ID and authentication provider are not editable here.
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                    >
                      Save changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerMode("view")}
                      className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </Section>
              ) : null}

              {drawerMode === "note" ? (
                <Section title="Add internal admin note">
                  <textarea
                    value={adminNote}
                    onChange={(event) => setAdminNote(event.target.value)}
                    rows={4}
                    placeholder="Internal note for Clientol administrators only"
                    className={adminInputClass}
                  />
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveNote}
                      className="rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                    >
                      Save internal note
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerMode("view")}
                      className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </Section>
              ) : null}

              {drawerMode === "view" ? (
                <>
                  <Section title="Account information">
                    <DetailRow label="Full name" value={selectedUser.name} />
                    <DetailRow label="Email" value={selectedUser.email} />
                    <DetailRow
                      label="Email verification"
                      value={selectedUser.emailVerified ? "Verified" : "Pending verification"}
                    />
                    <DetailRow label="Country" value={selectedUser.countryName} />
                    <DetailRow label="User ID" value={selectedUser.id} />
                    <DetailRow label="Registration date" value={formatDateTime(selectedUser.registrationDate)} />
                    <DetailRow label="Account status" value={formatStatus(selectedUser.accountStatus)} />
                    <DetailRow label="Last activity" value={formatDateTime(lastActivityOf(selectedUser))} />
                    <DetailRow label="Authentication provider" value={selectedUser.authProvider} />
                  </Section>

                  <Section title="Business information">
                    <DetailRow label="Business name" value={selectedUser.business.name} />
                    <DetailRow label="Business type" value={selectedUser.business.type} />
                    <DetailRow label="Services" value={selectedUser.business.services.join(", ")} />
                    <DetailRow label="Target countries" value={selectedUser.business.targetCountries.join(", ")} />
                    <DetailRow label="Target industries" value={selectedUser.business.targetIndustries.join(", ")} />
                    <DetailRow label="Profile completion" value={`${selectedUser.business.completion}%`} />
                  </Section>

                  <Section
                    title="Subscription information"
                    action={
                      <Link
                        href="/super-admin/subscriptions"
                        className="text-[10px] font-bold text-[#4F46E5] hover:underline"
                      >
                        Open billing →
                      </Link>
                    }
                  >
                    <DetailRow label="Current plan" value={selectedUser.subscriptionPlan} />
                    <DetailRow label="Subscription status" value={formatStatus(selectedUser.subscriptionStatus)} />
                    <DetailRow label="Start date" value={formatDate(selectedUser.subscriptionStartDate)} />
                    <DetailRow
                      label="Renewal date"
                      value={selectedUser.renewalDate ? formatDate(selectedUser.renewalDate) : ""}
                    />
                    <DetailRow
                      label="Trial expiration"
                      value={selectedUser.trialExpiresAt ? formatDate(selectedUser.trialExpiresAt) : ""}
                    />
                    <div className="mt-3">
                      <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">Payment history</p>
                      {selectedUser.paymentHistory.length ? (
                        <div className="divide-y divide-[#F1F5F9] rounded-lg border border-[#E5E7EB]">
                          {selectedUser.paymentHistory.map((event) => (
                            <div key={event.id} className="flex items-center justify-between gap-2 px-3 py-2">
                              <div>
                                <p className="text-[11px] font-semibold text-[#111827]">{event.description}</p>
                                <p className="text-[10px] text-[#64748B]">{formatDateTime(event.timestamp)}</p>
                              </div>
                              <AdminStatusPill tone={event.status === "paid" ? "green" : event.status === "failed" ? "red" : "slate"}>
                                {event.status} · ${event.amountUsd}
                              </AdminStatusPill>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#94A3B8]">No payment history in demo data.</p>
                      )}
                    </div>
                    <p className="mt-2 text-[10px] text-[#94A3B8]">
                      Outstanding billing issues: {selectedUser.subscriptionStatus === "past_due" ? "Payment retry required (demo)" : "None recorded in demo data"}
                    </p>
                  </Section>

                  <Section title="Credit and usage">
                    <DetailRow label="Current credit balance" value={selectedUser.creditsBalance.toLocaleString("en-US")} />
                    <DetailRow label="Credits allocated" value={selectedUser.creditsAllocated.toLocaleString("en-US")} />
                    <DetailRow label="Credits consumed" value={selectedUser.creditsConsumed.toLocaleString("en-US")} />
                    <DetailRow label="Applicable usage limit" value={`${selectedUser.creditLimit.toLocaleString("en-US")} credits`} />
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {(Object.keys(PLATFORM_USAGE_LABELS) as PlatformUsageMetric[]).map((metric) => (
                        <div key={metric} className="rounded-lg bg-white px-2.5 py-2">
                          <p className="text-[10px] text-[#64748B]">{PLATFORM_USAGE_LABELS[metric]}</p>
                          <p className="text-xs font-bold text-[#111827]">
                            {selectedUser.usage[metric].toLocaleString("en-US")}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-3">
                      <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">Recent usage events</p>
                      <div className="space-y-1">
                        {selectedUser.usageEvents
                          .slice()
                          .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                          .slice(0, 4)
                          .map((event) => (
                            <div key={event.id} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[10px]">
                              <span className="text-[#475569]">
                                {PLATFORM_USAGE_LABELS[event.metric]} · {formatDateTime(event.timestamp)}
                              </span>
                              <span className="font-bold text-[#111827]">+{event.amount}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  </Section>

                  <Section title="Platform activity">
                    <div className="space-y-1">
                      {selectedUser.activity
                        .slice()
                        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                        .map((event) => (
                          <div key={event.id} className="rounded-lg bg-white px-3 py-2">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[11px] font-semibold text-[#111827]">{event.description}</p>
                              <span className="shrink-0 text-[10px] text-[#94A3B8]">{formatDateTime(event.timestamp)}</span>
                            </div>
                            <p className="mt-0.5 text-[10px] text-[#64748B]">{event.resource} · {event.status}</p>
                          </div>
                        ))}
                    </div>
                  </Section>

                  <Section title="Support and admin history">
                    <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">Support requests</p>
                    {selectedUser.supportTickets.length ? (
                      <div className="space-y-1">
                        {selectedUser.supportTickets.map((ticket) => (
                          <div key={ticket.id} className="rounded-lg bg-white px-3 py-2 text-[11px]">
                            <p className="font-semibold text-[#111827]">{ticket.id} · {ticket.subject}</p>
                            <p className="text-[10px] text-[#64748B]">
                              {formatStatus(ticket.status)} · {formatDate(ticket.createdAt)}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#94A3B8]">No support requests in demo data.</p>
                    )}

                    <p className="mb-1 mt-3 text-[10px] font-bold uppercase text-[#64748B]">Status and restriction changes</p>
                    <div className="space-y-1">
                      {selectedUser.statusHistory
                        .slice()
                        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                        .slice(0, 6)
                        .map((event) => (
                          <div key={event.id} className="rounded-lg bg-white px-3 py-2 text-[10px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#111827]">{formatStatus(event.status)}</span>
                              <span className="text-[#94A3B8]">{formatDateTime(event.timestamp)}</span>
                            </div>
                            <p className="text-[#64748B]">
                              {formatStatus(event.kind)} · {event.reason ?? "No reason recorded"} · {event.actor}
                            </p>
                          </div>
                        ))}
                    </div>

                    <p className="mb-1 mt-3 text-[10px] font-bold uppercase text-[#64748B]">Internal notes</p>
                    {selectedUser.adminNotes.length ? (
                      <div className="space-y-1">
                        {selectedUser.adminNotes.map((item) => (
                          <div key={item.id} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px]">
                            <p className="font-bold text-[#92400E]">Internal only · {item.author}</p>
                            <p className="text-[#92400E]">{item.body}</p>
                            <p className="text-[#B45309]">{formatDateTime(item.createdAt)}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#94A3B8]">No internal admin notes.</p>
                    )}

                    <p className="mb-1 mt-3 text-[10px] font-bold uppercase text-[#64748B]">Admin activity history</p>
                    <div className="space-y-1">
                      {selectedUser.auditEvents
                        .slice()
                        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                        .slice(0, 8)
                        .map((event) => (
                          <div key={event.id} className="rounded-lg bg-white px-3 py-2 text-[10px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#111827]">{formatStatus(event.status)}</span>
                              <span className="text-[#94A3B8]">{formatDateTime(event.timestamp)}</span>
                            </div>
                            <p className="text-[#64748B]">{event.actor}{event.reason ? ` · ${event.reason}` : ""}</p>
                          </div>
                        ))}
                    </div>
                  </Section>
                </>
              ) : null}

              {drawerMode !== "view" && drawerMode !== "edit" && drawerMode !== "note" ? (
                <Section title="Current subscription snapshot">
                  <DetailRow label="Plan" value={selectedUser.subscriptionPlan} />
                  <DetailRow label="Status" value={formatStatus(selectedUser.subscriptionStatus)} />
                  <DetailRow label="MRR contribution" value={`$${PLATFORM_PLAN_PRICES_USD[selectedUser.subscriptionPlan]}`} />
                  <p className="mt-2 text-[10px] text-[#94A3B8]">
                    Subscription changes are not implemented in this batch.
                  </p>
                </Section>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}

      <AdminConfirmDialog
        open={confirmMode !== null}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmMode === "suspend"
            ? "Suspend account"
            : confirmMode === "reactivate"
              ? "Reactivate account"
              : confirmMode === "restrict"
                ? restrictMode === "apply"
                  ? "Apply restriction"
                  : "Remove restriction"
                : confirmMode === "credits"
                  ? "Apply adjustment"
                  : "Add demo notification"
        }
        tone={confirmMode === "suspend" || (confirmMode === "restrict" && restrictMode === "apply") ? "danger" : "primary"}
        confirmDisabled={
          (confirmMode === "suspend" ||
            confirmMode === "restrict" ||
            confirmMode === "credits") && !reason.trim()
        }
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "suspend" ? (
          <>
            <Field label="Suspension reason *">
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className={adminInputClass}
                placeholder="e.g. Repeated failed payments"
              />
            </Field>
            <Field label="Internal note (optional)">
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                className={adminInputClass}
                placeholder="Visible to administrators only"
              />
            </Field>
          </>
        ) : null}
        {confirmMode === "restrict" ? (
          <>
            <Field label="Restriction action">
              <select
                value={restrictMode}
                onChange={(event) => setRestrictMode(event.target.value as "apply" | "remove")}
                className={adminSelectClass}
              >
                <option value="apply">Apply campaign/automation restriction</option>
                <option value="remove">Remove restriction</option>
              </select>
            </Field>
            <Field label="Reason *">
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className={adminInputClass}
                placeholder="e.g. Sender domain warmup review"
              />
            </Field>
          </>
        ) : null}
        {confirmMode === "credits" ? (
          <>
            <Field label="Adjustment type">
              <select
                value={creditType}
                onChange={(event) => setCreditType(event.target.value as "add" | "remove")}
                className={adminSelectClass}
              >
                <option value="add">Add credits</option>
                <option value="remove">Remove credits</option>
              </select>
            </Field>
            <Field label={`Amount * (current balance ${selectedUser?.creditsBalance ?? 0})`}>
              <input
                type="number"
                min="1"
                step="1"
                value={creditAmount}
                onChange={(event) => setCreditAmount(event.target.value)}
                className={adminInputClass}
                placeholder="e.g. 500"
              />
            </Field>
            <Field label="Reason *">
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className={adminInputClass}
                placeholder="e.g. Promotional adjustment"
              />
            </Field>
          </>
        ) : null}
        {confirmMode === "notify" ? (
          <>
            <Field label="Subject *">
              <input
                value={notificationSubject}
                onChange={(event) => setNotificationSubject(event.target.value)}
                className={adminInputClass}
                placeholder="Notification subject"
              />
            </Field>
            <Field label="Message *">
              <textarea
                value={notificationMessage}
                onChange={(event) => setNotificationMessage(event.target.value)}
                rows={3}
                className={adminInputClass}
                placeholder="Message shown in the simulated customer notification area"
              />
            </Field>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
              <p className="text-[10px] font-bold uppercase text-[#64748B]">Preview</p>
              <p className="mt-1 text-[11px] font-bold text-[#111827]">
                {notificationSubject || "Notification subject"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                {notificationMessage || "Your message preview appears here."}
              </p>
              <p className="mt-1 text-[10px] text-[#94A3B8]">Demo only — no real email or push notification is sent.</p>
            </div>
          </>
        ) : null}
        {confirmMode === "reactivate" ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-[#15803D]">
            The suspension will be removed. Previous data and suspension history remain available.
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[10px] font-bold uppercase text-[#64748B]">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

