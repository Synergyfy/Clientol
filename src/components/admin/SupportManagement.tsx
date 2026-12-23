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
  PLATFORM_SUPPORT_ADMINS,
  PLATFORM_SUPPORT_CATEGORY_LABELS,
  PLATFORM_SUPPORT_PRIORITY_LABELS,
  PLATFORM_SUPPORT_STATUS_LABELS,
  type PlatformSupportPriority,
  type PlatformSupportStatus,
} from "@/lib/demo/platform-a5-data";
import { supportOperations } from "@/lib/demo/platform-a5-operations";
import {
  computeSupportSummary,
  formatResolutionTime,
  getSupportAuditEntries,
  getSupportRange,
  priorityRank,
  SUPPORT_CATEGORY_OPTIONS,
  SUPPORT_PRIORITY_OPTIONS,
  SUPPORT_RANGE_OPTIONS,
  SUPPORT_SORT_OPTIONS,
  SUPPORT_STATUS_OPTIONS,
  ticketsInRange,
  type SupportRangeKey,
} from "@/lib/demo/platform-support";

const PAGE_SIZE = 6;

type DrawerTab = "overview" | "conversation" | "notes" | "activity";
type ConfirmMode =
  | "assign"
  | "priority"
  | "status"
  | "resolve"
  | "reopen"
  | "close"
  | null;

const statusTone = (status: PlatformSupportStatus) =>
  status === "new"
    ? "indigo"
    : status === "open"
      ? "amber"
      : status === "in_progress"
        ? "indigo"
        : status === "waiting_customer"
          ? "amber"
          : status === "resolved"
            ? "green"
            : "slate";

const priorityTone = (priority: PlatformSupportPriority) =>
  priority === "urgent"
    ? "red"
    : priority === "high"
      ? "amber"
      : priority === "normal"
        ? "indigo"
        : "slate";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function SupportManagement() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [assignDraft, setAssignDraft] = useState<string>("");
  const [priorityDraft, setPriorityDraft] =
    useState<PlatformSupportPriority>("normal");
  const [statusDraft, setStatusDraft] = useState<PlatformSupportStatus>("open");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [replyText, setReplyText] = useState("");
  const [internalNote, setInternalNote] = useState("");

  const tickets = store.platformAdmin.supportRequests;

  const rawRange = searchParams.get("range") ?? "30d";
  const rangeKey: SupportRangeKey = SUPPORT_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as SupportRangeKey)
    : "30d";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getSupportRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );

  const search = searchParams.get("search") ?? "";
  const statusFilter = searchParams.get("status") ?? "all";
  const priorityFilter = searchParams.get("priority") ?? "all";
  const categoryFilter = searchParams.get("category") ?? "all";
  const assigneeFilter = searchParams.get("assignee") ?? "all";
  const sort = searchParams.get("sort") ?? "newest";
  const selectedTicketId = searchParams.get("ticket");
  const selectedTicket = tickets.find(
    (ticket) => ticket.id === selectedTicketId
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

  const openTicket = (ticketId: string, tab: DrawerTab = "overview") => {
    const target = tickets.find((ticket) => ticket.id === ticketId);
    if (!target) return;
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setReplyText("");
    setInternalNote("");
    setReason("");
    setNote("");
    updateParams({ ticket: ticketId }, false);
  };

  const closeDrawer = () => {
    setDrawerTab("overview");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ ticket: null }, false);
  };

  const rangeTickets = useMemo(
    () => ticketsInRange(tickets, range),
    [range, tickets]
  );
  const summary = useMemo(
    () => computeSupportSummary(rangeTickets),
    [rangeTickets]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = rangeTickets.filter((ticket) => {
      if (q) {
        const matches =
          ticket.id.toLowerCase().includes(q) ||
          ticket.subject.toLowerCase().includes(q) ||
          ticket.customerName.toLowerCase().includes(q) ||
          ticket.customerEmail.toLowerCase().includes(q) ||
          ticket.workspaceName.toLowerCase().includes(q) ||
          ticket.workspaceId.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (statusFilter !== "all" && ticket.status !== statusFilter)
        return false;
      if (priorityFilter !== "all" && ticket.priority !== priorityFilter)
        return false;
      if (categoryFilter !== "all" && ticket.category !== categoryFilter)
        return false;
      if (assigneeFilter === "unassigned") {
        if (ticket.assignedAdminId !== null) return false;
      } else if (
        assigneeFilter !== "all" &&
        ticket.assignedAdminId !== assigneeFilter
      ) {
        return false;
      }
      return true;
    });

    result.sort((a, b) => {
      if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sort === "priority") {
        const rankDiff = priorityRank(a.priority) - priorityRank(b.priority);
        if (rankDiff !== 0) return rankDiff;
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sort === "updated") return b.updatedAt.localeCompare(a.updatedAt);
      return b.createdAt.localeCompare(a.createdAt);
    });
    return result;
  }, [
    assigneeFilter,
    categoryFilter,
    priorityFilter,
    rangeTickets,
    search,
    sort,
    statusFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const page = Math.min(
    Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1),
    pageCount
  );
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExportTickets = () => {
    const rows: string[][] = [
      [
        "Ticket ID",
        "Subject",
        "Customer",
        "Customer Email",
        "Workspace",
        "Workspace ID",
        "Category",
        "Priority",
        "Status",
        "Assigned Admin",
        "Created",
        "Last Updated",
        "Last Response",
        "Resolved",
        "Closed",
      ],
      ...filtered.map((ticket) => [
        ticket.id,
        ticket.subject,
        ticket.customerName,
        ticket.customerEmail,
        ticket.workspaceName,
        ticket.workspaceId,
        PLATFORM_SUPPORT_CATEGORY_LABELS[ticket.category],
        PLATFORM_SUPPORT_PRIORITY_LABELS[ticket.priority],
        PLATFORM_SUPPORT_STATUS_LABELS[ticket.status],
        ticket.assignedAdminName ?? "Unassigned",
        ticket.createdAt,
        ticket.updatedAt,
        ticket.lastResponseAt ?? "",
        ticket.resolvedAt ?? "",
        ticket.closedAt ?? "",
      ]),
    ];
    downloadCsv("clientol-demo-support-tickets.csv", rows);
    setToast(
      `Exported ${filtered.length} filtered demo support tickets to CSV (internal notes excluded).`
    );
  };

  const handleExportTicket = () => {
    if (!selectedTicket) return;
    const ticket = selectedTicket;
    const audit = getSupportAuditEntries(store, ticket.id);
    const rows: string[][] = [
      ["Support ticket export (demo; customer-visible conversation; internal notes excluded)"],
      ["Ticket ID", ticket.id],
      ["Subject", ticket.subject],
      ["Customer", ticket.customerName],
      ["Customer Email", ticket.customerEmail],
      ["Workspace", `${ticket.workspaceName} (${ticket.workspaceId})`],
      ["Category", PLATFORM_SUPPORT_CATEGORY_LABELS[ticket.category]],
      ["Priority", PLATFORM_SUPPORT_PRIORITY_LABELS[ticket.priority]],
      ["Status", PLATFORM_SUPPORT_STATUS_LABELS[ticket.status]],
      ["Assigned Admin", ticket.assignedAdminName ?? "Unassigned"],
      ["Created", ticket.createdAt],
      ["Last Updated", ticket.updatedAt],
      ["Resolved", ticket.resolvedAt ?? ""],
      ["Closed", ticket.closedAt ?? ""],
      [],
      ["Customer-visible conversation"],
      ["Timestamp", "Author Type", "Author", "Message"],
      ...ticket.messages.map((message) => [
        message.createdAt,
        message.authorType,
        message.authorName,
        message.body,
      ]),
      [],
      ["Activity history"],
      ["Timestamp", "Type", "Actor", "Detail"],
      ...ticket.activity.map((event) => [
        event.timestamp,
        event.type,
        event.actor,
        event.detail,
      ]),
      [],
      ["Admin audit (excluding internal notes)"],
      ["Timestamp", "Action", "Actor", "Detail", "Reason"],
      ...audit.map((entry) => [
        entry.timestamp,
        entry.action,
        entry.actor,
        entry.detail,
        entry.reason ?? "",
      ]),
    ];
    downloadCsv(`clientol-demo-support-${ticket.id}.csv`, rows);
    setToast(
      "Exported customer-visible ticket details and conversation. Internal notes were excluded."
    );
  };

  const openConfirm = (mode: Exclude<ConfirmMode, null>) => {
    if (!selectedTicket) return;
    setErrorMessage(null);
    setReason("");
    setNote("");
    if (mode === "assign") {
      setAssignDraft(selectedTicket.assignedAdminId ?? "");
    } else if (mode === "priority") {
      setPriorityDraft(selectedTicket.priority);
    } else if (mode === "status") {
      setStatusDraft(selectedTicket.status);
    }
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    if (!selectedTicket) return;
    let result;
    if (confirmMode === "assign") {
      result = supportOperations.assign(
        selectedTicket.id,
        adminIdentity,
        assignDraft || null
      );
    } else if (confirmMode === "priority") {
      result = supportOperations.changePriority(
        selectedTicket.id,
        adminIdentity,
        priorityDraft
      );
    } else if (confirmMode === "status") {
      result = supportOperations.changeStatus(
        selectedTicket.id,
        adminIdentity,
        statusDraft
      );
    } else if (confirmMode === "resolve") {
      result = supportOperations.resolve(
        selectedTicket.id,
        adminIdentity,
        note
      );
    } else if (confirmMode === "reopen") {
      result = supportOperations.reopen(
        selectedTicket.id,
        adminIdentity,
        reason
      );
    } else if (confirmMode === "close") {
      result = supportOperations.close(
        selectedTicket.id,
        adminIdentity,
        note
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
    setToast(result.message ?? "Support ticket updated.");
  };

  const handleReply = () => {
    if (!selectedTicket) return;
    const result = supportOperations.reply(
      selectedTicket.id,
      adminIdentity,
      replyText
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save reply.");
      return;
    }
    setReplyText("");
    setErrorMessage(null);
    setToast(result.message ?? "Reply saved.");
  };

  const handleSaveInternalNote = () => {
    if (!selectedTicket) return;
    const result = supportOperations.addInternalNote(
      selectedTicket.id,
      adminIdentity,
      internalNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save internal note.");
      return;
    }
    setInternalNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal note saved.");
  };

  const selectedUser = selectedTicket
    ? store.platformAdmin.users.find(
        (user) => user.id === selectedTicket.platformUserId
      )
    : null;
  const selectedAudit = selectedTicket
    ? getSupportAuditEntries(store, selectedTicket.id)
    : [];
  const assignmentHistory = selectedTicket
    ? selectedTicket.activity.filter((event) => event.type === "assigned")
    : [];

  const confirmTitle =
    confirmMode === "assign"
      ? "Assign support ticket"
      : confirmMode === "priority"
        ? "Change ticket priority"
        : confirmMode === "status"
          ? "Change ticket status"
          : confirmMode === "resolve"
            ? "Resolve support ticket"
            : confirmMode === "reopen"
              ? "Reopen support ticket"
              : "Close support ticket";

  const confirmDescription =
    confirmMode === "assign"
      ? "Updates the Admin assignment in shared demo state and records assignment history. No external notification is sent."
      : confirmMode === "priority"
        ? "Updates the ticket priority in shared demo state and records the change."
        : confirmMode === "status"
          ? "Updates the ticket status in shared demo state and records the transition. Customer-visible status reflects the change in the demo help view."
          : confirmMode === "resolve"
            ? "Marks the ticket resolved with a resolved timestamp. Conversation and history are preserved; customer-visible status reflects the change."
            : confirmMode === "reopen"
              ? "Reopens a resolved or closed ticket to Open and records the transition. Conversation and history are preserved."
              : "Closes the ticket and records a closed timestamp. Conversation and history are preserved.";

  return (
    <AdminShell
      title="Support & Customer Requests"
      subtitle="Internal support workspace for customer requests, conversations and assignment."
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
                  Support &amp; Customer Requests
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Review, assign, prioritise and respond to customer support
                requests · {tickets.length} shared demo tickets
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Replies are saved to shared demo state and appear in the
                customer Help &amp; Support view where available. No real email
                or external notification is sent.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo state refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Date range
                </label>
                <select
                  aria-label="Support request date range"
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
                  {SUPPORT_RANGE_OPTIONS.map((option) => (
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
                      aria-label="Support range from date"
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
                      aria-label="Support range to date"
                      value={to}
                      onChange={(event) =>
                        updateParams({ to: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                </>
              ) : null}
              <input
                value={search}
                onChange={(event) =>
                  updateParams({ search: event.target.value })
                }
                placeholder="Search ticket, subject, customer or workspace"
                aria-label="Search support requests"
                className="w-64 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Support demo state refreshed from shared store.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={handleExportTickets}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo support scope</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Tickets and customer-visible replies use shared demo state.
              Customer Help &amp; Support writes new demo requests to the same
              records; Admin replies and status changes appear there.
            </li>
            <li>
              Internal notes are Admin-only and are never shown in customer
              conversation or customer-visible ticket exports.
            </li>
            <li>
              No real email, external notification or SLA/due-date automation
              exists. Overdue is shown as Not tracked; average resolution time
              is calculated only from existing ticket timestamps.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <AdminMetricCard
            label="Total Support Requests"
            value={summary.total}
            filterHref="/super-admin/support"
            tone="indigo"
            hint={`Created in ${range.label}`}
          />
          <AdminMetricCard
            label="Open Requests"
            value={summary.open}
            filterHref="/super-admin/support?status=open"
            tone="amber"
            hint="Status open"
          />
          <AdminMetricCard
            label="New Requests"
            value={summary.new}
            filterHref="/super-admin/support?status=new"
            tone="indigo"
            hint="Status new"
          />
          <AdminMetricCard
            label="In Progress"
            value={summary.inProgress}
            filterHref="/super-admin/support?status=in_progress"
            tone="indigo"
            hint="Status in progress"
          />
          <AdminMetricCard
            label="Waiting for Customer"
            value={summary.waitingCustomer}
            filterHref="/super-admin/support?status=waiting_customer"
            tone="amber"
            hint="Status waiting for customer"
          />
          <AdminMetricCard
            label="Resolved"
            value={summary.resolved}
            filterHref="/super-admin/support?status=resolved"
            tone="green"
            hint="Status resolved"
          />
          <AdminMetricCard
            label="Closed"
            value={summary.closed}
            filterHref="/super-admin/support?status=closed"
            tone="slate"
            hint="Status closed"
          />
          <AdminMetricCard
            label="High-Priority Requests"
            value={summary.highPriority}
            filterHref="/super-admin/support?priority=urgent"
            tone="red"
            hint="High or urgent priority"
          />
          <AdminMetricCard
            label="Unassigned Requests"
            value={summary.unassigned}
            filterHref="/super-admin/support?assignee=unassigned"
            tone="amber"
            hint="No Admin assignee"
          />
          <AdminMetricCard
            label="Overdue Requests"
            value="Not tracked"
            tone="slate"
            hint="No SLA/due-date model in demo data"
            title="No SLA or due-date rules exist in the demo support model; no overdue values are invented."
          />
          <AdminMetricCard
            label="Average Resolution Time"
            value={formatResolutionTime(summary.averageResolutionHours)}
            tone="green"
            hint="Calculated from resolved ticket timestamps"
          />
          <AdminMetricCard
            label="Assigned to Me"
            value={
              rangeTickets.filter(
                (ticket) =>
                  ticket.assignedAdminId ===
                  PLATFORM_SUPPORT_ADMINS.find(
                    (admin) => admin.email === adminIdentity
                  )?.id
              ).length
            }
            filterHref="/super-admin/support?assignee=admin-elena-vance"
            tone="indigo"
            hint="Assigned to current demo Admin"
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Status
              </label>
              <select
                aria-label="Filter support tickets by status"
                value={statusFilter}
                onChange={(event) =>
                  updateParams({ status: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All statuses</option>
                {SUPPORT_STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {PLATFORM_SUPPORT_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Priority
              </label>
              <select
                aria-label="Filter support tickets by priority"
                value={priorityFilter}
                onChange={(event) =>
                  updateParams({ priority: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All priorities</option>
                {SUPPORT_PRIORITY_OPTIONS.map((priority) => (
                  <option key={priority} value={priority}>
                    {PLATFORM_SUPPORT_PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Category
              </label>
              <select
                aria-label="Filter support tickets by category"
                value={categoryFilter}
                onChange={(event) =>
                  updateParams({ category: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All categories</option>
                {SUPPORT_CATEGORY_OPTIONS.map((category) => (
                  <option key={category} value={category}>
                    {PLATFORM_SUPPORT_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Assigned Admin
              </label>
              <select
                aria-label="Filter support tickets by assigned admin"
                value={assigneeFilter}
                onChange={(event) =>
                  updateParams({ assignee: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All assignees</option>
                <option value="unassigned">Unassigned</option>
                {PLATFORM_SUPPORT_ADMINS.map((admin) => (
                  <option key={admin.id} value={admin.id}>
                    {admin.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                aria-label="Sort support tickets"
                value={sort}
                onChange={(event) => updateParams({ sort: event.target.value })}
                className={adminSelectClass}
              >
                {SUPPORT_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => router.replace(pathname, { scroll: false })}
                className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
            {filtered.length} of {tickets.length} demo support tickets shown ·{" "}
            {range.label}
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
          <table className="w-full min-w-[1900px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Ticket</th>
                <th className="px-3 py-3">Subject</th>
                <th className="px-3 py-3">Customer</th>
                <th className="px-3 py-3">Workspace</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Priority</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Assigned Admin</th>
                <th className="px-3 py-3">Created</th>
                <th className="px-3 py-3">Last updated</th>
                <th className="px-3 py-3">Last response</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((ticket) => (
                <tr key={ticket.id} className="hover:bg-[#FAFAFF]">
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => openTicket(ticket.id)}
                      className="text-left font-mono text-[11px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                    >
                      {ticket.id}
                    </button>
                  </td>
                  <td className="max-w-[240px] px-3 py-3">
                    <button
                      type="button"
                      onClick={() => openTicket(ticket.id)}
                      className="text-left font-semibold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                    >
                      {ticket.subject}
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium text-[#111827]">
                      {ticket.customerName}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      {ticket.customerEmail}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-[#111827]">{ticket.workspaceName}</p>
                    <p className="font-mono text-[10px] text-[#64748B]">
                      {ticket.workspaceId}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {PLATFORM_SUPPORT_CATEGORY_LABELS[ticket.category]}
                  </td>
                  <td className="px-3 py-3">
                    <AdminStatusPill tone={priorityTone(ticket.priority)}>
                      {PLATFORM_SUPPORT_PRIORITY_LABELS[ticket.priority]}
                    </AdminStatusPill>
                  </td>
                  <td className="px-3 py-3">
                    <AdminStatusPill tone={statusTone(ticket.status)}>
                      {PLATFORM_SUPPORT_STATUS_LABELS[ticket.status]}
                    </AdminStatusPill>
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {ticket.assignedAdminName ?? (
                      <span className="text-[#B45309]">Unassigned</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatDateTime(ticket.createdAt)}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {adminFormatDateTime(ticket.updatedAt)}
                  </td>
                  <td className="px-3 py-3 text-[#475569]">
                    {ticket.lastResponseAt
                      ? adminFormatDateTime(ticket.lastResponseAt)
                      : "No response yet"}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <AdminActionButton onClick={() => openTicket(ticket.id)}>
                        View
                      </AdminActionButton>
                      <AdminActionButton
                        onClick={() => openTicket(ticket.id, "conversation")}
                      >
                        Reply
                      </AdminActionButton>
                      <AdminActionButton
                        onClick={() => openTicket(ticket.id, "notes")}
                      >
                        Note
                      </AdminActionButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <AdminEmptyState
              icon="support_agent"
              title="No support requests match these filters"
              description="Try clearing filters, widening the date range or searching a different ticket, subject, customer or workspace."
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

      {selectedTicket ? (
        <AdminDrawer
          title={selectedTicket.subject}
          subtitle={`${selectedTicket.id} · ${selectedTicket.customerName} · ${PLATFORM_SUPPORT_STATUS_LABELS[selectedTicket.status]}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "conversation", label: "Conversation" },
                  { key: "notes", label: "Internal notes" },
                  { key: "activity", label: "Activity" },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDrawerTab(tabItem.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    drawerTab === tabItem.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => openConfirm("assign")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Assign
              </button>
              <button
                type="button"
                onClick={() => openConfirm("priority")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Priority
              </button>
              <button
                type="button"
                onClick={() => openConfirm("status")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Status
              </button>
              {!["resolved", "closed"].includes(selectedTicket.status) ? (
                <button
                  type="button"
                  onClick={() => openConfirm("resolve")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Resolve
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openConfirm("reopen")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Reopen
                </button>
              )}
              {selectedTicket.status !== "closed" ? (
                <button
                  type="button"
                  onClick={() => openConfirm("close")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Close
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleExportTicket}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export ticket
              </button>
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
                <AdminStatusPill tone={statusTone(selectedTicket.status)}>
                  Status: {PLATFORM_SUPPORT_STATUS_LABELS[selectedTicket.status]}
                </AdminStatusPill>
                <AdminStatusPill tone={priorityTone(selectedTicket.priority)}>
                  Priority:{" "}
                  {PLATFORM_SUPPORT_PRIORITY_LABELS[selectedTicket.priority]}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  {PLATFORM_SUPPORT_CATEGORY_LABELS[selectedTicket.category]}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={selectedTicket.assignedAdminId ? "indigo" : "amber"}
                >
                  {selectedTicket.assignedAdminName ?? "Unassigned"}
                </AdminStatusPill>
              </div>

              <AdminSection title="Ticket overview">
                <AdminDetailRow label="Ticket ID" value={selectedTicket.id} />
                <AdminDetailRow
                  label="Subject"
                  value={selectedTicket.subject}
                />
                <AdminDetailRow
                  label="Customer"
                  value={selectedTicket.customerName}
                />
                <AdminDetailRow
                  label="Customer email"
                  value={selectedTicket.customerEmail}
                />
                <AdminDetailRow
                  label="Workspace"
                  value={`${selectedTicket.workspaceName} · ${selectedTicket.workspaceId}`}
                />
                <AdminDetailRow
                  label="Category"
                  value={PLATFORM_SUPPORT_CATEGORY_LABELS[selectedTicket.category]}
                />
                <AdminDetailRow
                  label="Priority"
                  value={PLATFORM_SUPPORT_PRIORITY_LABELS[selectedTicket.priority]}
                />
                <AdminDetailRow
                  label="Status"
                  value={PLATFORM_SUPPORT_STATUS_LABELS[selectedTicket.status]}
                />
                <AdminDetailRow
                  label="Created"
                  value={adminFormatDateTime(selectedTicket.createdAt)}
                />
                <AdminDetailRow
                  label="Last updated"
                  value={adminFormatDateTime(selectedTicket.updatedAt)}
                />
                <AdminDetailRow
                  label="Last response"
                  value={
                    selectedTicket.lastResponseAt
                      ? adminFormatDateTime(selectedTicket.lastResponseAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Resolved"
                  value={
                    selectedTicket.resolvedAt
                      ? adminFormatDateTime(selectedTicket.resolvedAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Closed"
                  value={
                    selectedTicket.closedAt
                      ? adminFormatDateTime(selectedTicket.closedAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Reopened"
                  value={
                    selectedTicket.reopenedAt
                      ? adminFormatDateTime(selectedTicket.reopenedAt)
                      : null
                  }
                />
              </AdminSection>

              <AdminSection title="Assignment">
                <AdminDetailRow
                  label="Assigned Admin"
                  value={selectedTicket.assignedAdminName}
                  unavailable="Unassigned"
                />
                {assignmentHistory.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#94A3B8]">
                    No assignment history recorded yet.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1">
                    {assignmentHistory.map((event) => (
                      <p key={event.id} className="text-[10px] text-[#64748B]">
                        {adminFormatDateTime(event.timestamp)} · {event.actor} ·{" "}
                        {event.detail}
                      </p>
                    ))}
                  </div>
                )}
              </AdminSection>

              <AdminSection title="Related records">
                <div className="flex flex-wrap gap-1.5">
                  <Link
                    href={`/super-admin/users?user=${selectedTicket.platformUserId}`}
                    className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                  >
                    Customer profile
                  </Link>
                  <Link
                    href={`/super-admin/workspaces?workspace=${selectedTicket.workspaceId}`}
                    className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                  >
                    Workspace
                  </Link>
                  {selectedUser ? (
                    <Link
                      href={`/super-admin/subscriptions?subscription=${selectedUser.subscriptionId}`}
                      className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                    >
                      Subscription
                    </Link>
                  ) : null}
                  {selectedTicket.relatedCampaignId ? (
                    <Link
                      href={`/super-admin/outreach?view=campaigns&campaign=${selectedTicket.relatedCampaignId}`}
                      className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                    >
                      Related campaign
                    </Link>
                  ) : null}
                  {selectedTicket.relatedWorkflowId ? (
                    <Link
                      href={`/super-admin/automation?tab=workflows&workflow=${selectedTicket.relatedWorkflowId}`}
                      className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                    >
                      Related workflow
                    </Link>
                  ) : null}
                </div>
                <p className="mt-2 text-[10px] text-[#94A3B8]">
                  Only related records linked to this ticket are shown. No
                  unrelated private customer information is exposed.
                </p>
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "conversation" ? (
            <>
              <AdminSection title="Customer-visible conversation">
                <p className="mb-3 text-[11px] text-[#64748B]">
                  Customer messages and Admin replies only. Internal notes are
                  stored separately and never appear here. Attachments are not
                  supported by the demo support model.
                </p>
                {selectedTicket.messages.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No customer-visible messages recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedTicket.messages.map((message) => (
                      <div
                        key={message.id}
                        className={`rounded-lg border p-3 ${
                          message.authorType === "admin"
                            ? "border-indigo-100 bg-indigo-50/60"
                            : "border-[#F1F5F9] bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <AdminStatusPill
                              tone={
                                message.authorType === "admin"
                                  ? "indigo"
                                  : "slate"
                              }
                            >
                              {message.authorType === "admin"
                                ? "Admin reply"
                                : "Customer message"}
                            </AdminStatusPill>
                            <p className="text-[11px] font-bold text-[#111827]">
                              {message.authorName}
                            </p>
                          </div>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(message.createdAt)}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-[#475569]">
                          {message.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Reply to customer (demo)">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Saves a customer-visible reply to shared demo state and shows
                  it in the customer Help &amp; Support view where available. No
                  real email or external notification is sent.
                </p>
                <textarea
                  rows={4}
                  value={replyText}
                  onChange={(event) => setReplyText(event.target.value)}
                  placeholder="Write a customer-visible reply..."
                  aria-label="Customer-visible support reply"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleReply}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Send reply (demo)
                </button>
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "notes" ? (
            <>
              <AdminSection title="Add internal note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in shared demo state and never
                  appear in customer conversation, customer support views or
                  customer-visible ticket exports.
                </p>
                <textarea
                  rows={3}
                  value={internalNote}
                  onChange={(event) => setInternalNote(event.target.value)}
                  placeholder="Internal support note"
                  aria-label="Internal support note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveInternalNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save internal note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (Admin-only)">
                {selectedTicket.internalNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal notes recorded for this ticket.
                  </p>
                ) : (
                  selectedTicket.internalNotes.map((entry) => (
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

          {drawerTab === "activity" ? (
            <>
              <AdminSection title="Ticket activity history">
                {selectedTicket.activity.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No activity recorded for this ticket yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedTicket.activity.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {adminFormatStatus(event.type)}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(event.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {event.detail}
                        </p>
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Actor: {event.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Admin audit (Admin-only)">
                {selectedAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin audit entries recorded for this ticket yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <p className="text-[11px] font-bold text-[#111827]">
                          {adminFormatStatus(entry.action)} ·{" "}
                          {adminFormatDateTime(entry.timestamp)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Actor: {entry.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </>
          ) : null}
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode && selectedTicket)}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmMode === "assign"
            ? "Save assignment"
            : confirmMode === "priority"
              ? "Change priority"
              : confirmMode === "status"
                ? "Change status"
                : confirmMode === "resolve"
                  ? "Resolve ticket"
                  : confirmMode === "reopen"
                    ? "Reopen ticket"
                    : "Close ticket"
        }
        tone={
          confirmMode === "close" || confirmMode === "resolve"
            ? "primary"
            : "primary"
        }
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "assign" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Assigned Admin
            </label>
            <select
              value={assignDraft}
              onChange={(event) => setAssignDraft(event.target.value)}
              className={adminSelectClass}
            >
              <option value="">Unassigned</option>
              {PLATFORM_SUPPORT_ADMINS.map((admin) => (
                <option key={admin.id} value={admin.id}>
                  {admin.name} · {admin.email}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] text-[#94A3B8]">
              Only existing internal Admin accounts in the demo model are
              selectable.
            </p>
          </div>
        ) : null}
        {confirmMode === "priority" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Priority
            </label>
            <select
              value={priorityDraft}
              onChange={(event) =>
                setPriorityDraft(event.target.value as PlatformSupportPriority)
              }
              className={adminSelectClass}
            >
              {SUPPORT_PRIORITY_OPTIONS.map((priority) => (
                <option key={priority} value={priority}>
                  {PLATFORM_SUPPORT_PRIORITY_LABELS[priority]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {confirmMode === "status" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Status
            </label>
            <select
              value={statusDraft}
              onChange={(event) =>
                setStatusDraft(event.target.value as PlatformSupportStatus)
              }
              className={adminSelectClass}
            >
              {SUPPORT_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {PLATFORM_SUPPORT_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {confirmMode === "resolve" || confirmMode === "close" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional, Admin-only)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {confirmMode === "reopen" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Reopen reason (optional)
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
