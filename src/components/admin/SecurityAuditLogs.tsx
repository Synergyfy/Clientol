"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminActionButton,
  AdminBarList,
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminEmptyState,
  AdminLineChart,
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
  PLATFORM_SECURITY_EVENT_CATEGORY_LABELS,
  PLATFORM_SECURITY_EVENT_REVIEW_LABELS,
  PLATFORM_SECURITY_EVENT_SEVERITY_LABELS,
  type PlatformSecurityEventCategory,
  type PlatformSecurityEventReviewStatus,
  type PlatformSecurityEventSeverity,
} from "@/lib/demo/platform-a6-data";
import { securityEventOperations } from "@/lib/demo/platform-a6-operations";
import { PLATFORM_SUPPORT_ADMINS } from "@/lib/demo/platform-a5-data";
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsBuckets,
  getAnalyticsRange,
  type AnalyticsRangeKey,
} from "@/lib/demo/platform-analytics";
import {
  AUDIT_ACTOR_TYPE_LABELS,
  AUDIT_CATEGORY_LABELS,
  AUDIT_SEVERITY_LABELS,
  auditEventsInRange,
  computeSecuritySummary,
  getSecurityEventAuditEntries,
  getSecurityEventRows,
  getSecurityOverviewData,
  getUnifiedAuditEvents,
  type AuditActorType,
  type AuditCategory,
  type AuditOutcome,
  type AuditSeverity,
  type SecurityEventRow,
  type UnifiedAuditEvent,
} from "@/lib/demo/platform-security";
import { timestampInRange } from "@/lib/demo/platform-usage";

const PAGE_SIZE = 8;

type TabKey = "overview" | "audit" | "auth" | "events" | "admin";
type ConfirmMode = "resolve_event" | null;

const auditSeverityTone = (severity: AuditSeverity) =>
  severity === "critical" || severity === "high"
    ? "red"
    : severity === "medium"
      ? "amber"
      : severity === "low"
        ? "indigo"
        : "slate";

const securitySeverityTone = (severity: PlatformSecurityEventSeverity) =>
  severity === "critical" || severity === "high"
    ? "red"
    : severity === "medium"
      ? "amber"
      : "slate";

const reviewTone = (status: PlatformSecurityEventReviewStatus) =>
  status === "resolved"
    ? "green"
    : status === "reviewed"
      ? "indigo"
      : "amber";

const outcomeTone = (outcome: AuditOutcome) =>
  outcome === "success" ? "green" : "red";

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

function auditCsvRows(events: UnifiedAuditEvent[]): string[][] {
  return [
    [
      "Event ID",
      "Timestamp",
      "Actor",
      "Actor Type",
      "Action",
      "Category",
      "Resource Type",
      "Resource ID",
      "Resource Label",
      "Customer",
      "Workspace",
      "Outcome",
      "Severity",
      "Source",
      "Detail",
      "Reason",
      "Note",
      "Immutable",
    ],
    ...events.map((event) => [
      event.id,
      event.timestamp,
      event.actor,
      event.actorType,
      event.action,
      event.category,
      event.resourceType,
      event.resourceId,
      event.resourceLabel,
      event.customerName ?? "",
      event.workspaceName ?? "",
      event.outcome,
      event.severity,
      event.sourceLabel,
      event.detail,
      event.reason ?? "",
      event.note ?? "",
      "Yes",
    ]),
  ];
}

export default function SecurityAuditLogs() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount, isDemoMode } = useWorkspace();
  const now = useAdminClientNow();

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [dialogNote, setDialogNote] = useState("");
  const [eventNote, setEventNote] = useState("");

  const rawTab = searchParams.get("tab") ?? "overview";
  const tab: TabKey = ["overview", "audit", "auth", "events", "admin"].includes(
    rawTab
  )
    ? (rawTab as TabKey)
    : "overview";
  const rawRange = searchParams.get("range") ?? "30d";
  const rangeKey: AnalyticsRangeKey = ANALYTICS_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as AnalyticsRangeKey)
    : "30d";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getAnalyticsRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );
  const buckets = useMemo(() => getAnalyticsBuckets(range), [range]);

  const search = searchParams.get("search") ?? "";
  const actorFilter = searchParams.get("actor") ?? "all";
  const actorTypeFilter = searchParams.get("actorType") ?? "all";
  const actionFilter = searchParams.get("action") ?? "all";
  const categoryFilter = searchParams.get("category") ?? "all";
  const resourceTypeFilter = searchParams.get("resourceType") ?? "all";
  const outcomeFilter = searchParams.get("outcome") ?? "all";
  const severityFilter = searchParams.get("severity") ?? "all";
  const auditSort = searchParams.get("auditSort") ?? "timestamp_desc";
  const adminActorFilter = searchParams.get("adminActor") ?? "all";
  const adminCategoryFilter = searchParams.get("adminCategory") ?? "all";
  const adminSort = searchParams.get("adminSort") ?? "timestamp_desc";
  const eventStatusFilter = searchParams.get("eventStatus") ?? "all";
  const eventCategoryFilter = searchParams.get("eventCategory") ?? "all";
  const eventSeverityFilter = searchParams.get("eventSeverity") ?? "all";
  const selectedEventId = searchParams.get("event");
  const selectedSecurityEventId = searchParams.get("securityEvent");

  const allAuditEvents = useMemo(
    () => getUnifiedAuditEvents(store),
    [store]
  );
  const rangeAuditEvents = useMemo(
    () => auditEventsInRange(allAuditEvents, range),
    [allAuditEvents, range]
  );
  const securityEventRows = useMemo(
    () => getSecurityEventRows(store),
    [store]
  );
  const rangeSecurityEvents = useMemo(
    () =>
      securityEventRows.filter((row) =>
        timestampInRange(row.event.timestamp, range.from, range.to)
      ),
    [range.from, range.to, securityEventRows]
  );
  const summary = useMemo(
    () => computeSecuritySummary(store, range),
    [range, store]
  );
  const overview = useMemo(
    () => getSecurityOverviewData(store, range, buckets),
    [buckets, range, store]
  );

  const selectedEvent =
    allAuditEvents.find((event) => event.id === selectedEventId) ?? null;
  const selectedSecurityEvent =
    securityEventRows.find((row) => row.event.id === selectedSecurityEventId) ??
    null;

  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "" || value === "all") params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) {
      params.delete("page");
      params.delete("adminPage");
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const switchTab = (nextTab: TabKey) => {
    const params = new URLSearchParams();
    if (nextTab !== "overview") params.set("tab", nextTab);
    if (rangeKey !== "30d") params.set("range", rangeKey);
    if (rangeKey === "custom") {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    const query = params.toString();
    setConfirmMode(null);
    setErrorMessage(null);
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openAuditEvent = (eventId: string) => {
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams(
      { event: eventId, securityEvent: null },
      false
    );
  };

  const openSecurityEvent = (eventId: string) => {
    setConfirmMode(null);
    setErrorMessage(null);
    setEventNote("");
    updateParams(
      { securityEvent: eventId, event: null },
      false
    );
  };

  const closeDrawer = () => {
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ event: null, securityEvent: null }, false);
  };

  const actorOptions = useMemo(
    () => [...new Set(rangeAuditEvents.map((event) => event.actor))].sort(),
    [rangeAuditEvents]
  );
  const actionOptions = useMemo(
    () => [...new Set(rangeAuditEvents.map((event) => event.action))].sort(),
    [rangeAuditEvents]
  );
  const resourceTypeOptions = useMemo(
    () =>
      [...new Set(rangeAuditEvents.map((event) => event.resourceType))].sort(),
    [rangeAuditEvents]
  );
  const categoryOptions = Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[];
  const adminActorOptions = useMemo(
    () =>
      [
        ...new Set(
          rangeAuditEvents
            .filter((event) => event.actorType === "platform_admin")
            .map((event) => event.actor)
        ),
      ].sort(),
    [rangeAuditEvents]
  );

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = rangeAuditEvents.filter((event) => {
      if (q) {
        const matches =
          event.id.toLowerCase().includes(q) ||
          event.actor.toLowerCase().includes(q) ||
          event.action.toLowerCase().includes(q) ||
          event.detail.toLowerCase().includes(q) ||
          event.resourceLabel.toLowerCase().includes(q) ||
          event.resourceId.toLowerCase().includes(q) ||
          (event.customerName ?? "").toLowerCase().includes(q) ||
          (event.workspaceName ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (actorFilter !== "all" && event.actor !== actorFilter) return false;
      if (actorTypeFilter !== "all" && event.actorType !== actorTypeFilter)
        return false;
      if (actionFilter !== "all" && event.action !== actionFilter) return false;
      if (categoryFilter !== "all" && event.category !== categoryFilter)
        return false;
      if (
        resourceTypeFilter !== "all" &&
        event.resourceType !== resourceTypeFilter
      )
        return false;
      if (outcomeFilter !== "all" && event.outcome !== outcomeFilter)
        return false;
      if (severityFilter !== "all" && event.severity !== severityFilter)
        return false;
      return true;
    });
    result.sort((a, b) =>
      auditSort === "timestamp_asc"
        ? a.timestamp.localeCompare(b.timestamp)
        : b.timestamp.localeCompare(a.timestamp)
    );
    return result;
  }, [
    actionFilter,
    actorFilter,
    actorTypeFilter,
    auditSort,
    categoryFilter,
    outcomeFilter,
    rangeAuditEvents,
    resourceTypeFilter,
    search,
    severityFilter,
  ]);

  const auditPageCount = Math.max(1, Math.ceil(filteredAudit.length / PAGE_SIZE));
  const requestedAuditPage = Number(searchParams.get("page") ?? "1");
  const auditPage = Math.min(
    Math.max(
      Number.isFinite(requestedAuditPage) ? requestedAuditPage : 1,
      1
    ),
    auditPageCount
  );
  const auditPageRows = filteredAudit.slice(
    (auditPage - 1) * PAGE_SIZE,
    auditPage * PAGE_SIZE
  );

  const filteredAdmin = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = rangeAuditEvents
      .filter((event) => event.actorType === "platform_admin")
      .filter((event) => {
        if (q) {
          const matches =
            event.actor.toLowerCase().includes(q) ||
            event.action.toLowerCase().includes(q) ||
            event.detail.toLowerCase().includes(q) ||
            event.resourceLabel.toLowerCase().includes(q) ||
            (event.customerName ?? "").toLowerCase().includes(q) ||
            (event.workspaceName ?? "").toLowerCase().includes(q);
          if (!matches) return false;
        }
        if (adminActorFilter !== "all" && event.actor !== adminActorFilter)
          return false;
        if (
          adminCategoryFilter !== "all" &&
          event.category !== adminCategoryFilter
        )
          return false;
        return true;
      });
    result.sort((a, b) =>
      adminSort === "timestamp_asc"
        ? a.timestamp.localeCompare(b.timestamp)
        : b.timestamp.localeCompare(a.timestamp)
    );
    return result;
  }, [
    adminActorFilter,
    adminCategoryFilter,
    adminSort,
    rangeAuditEvents,
    search,
  ]);

  const adminPageCount = Math.max(1, Math.ceil(filteredAdmin.length / PAGE_SIZE));
  const requestedAdminPage = Number(searchParams.get("adminPage") ?? "1");
  const adminPage = Math.min(
    Math.max(
      Number.isFinite(requestedAdminPage) ? requestedAdminPage : 1,
      1
    ),
    adminPageCount
  );
  const adminPageRows = filteredAdmin.slice(
    (adminPage - 1) * PAGE_SIZE,
    adminPage * PAGE_SIZE
  );

  const filteredSecurityEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rangeSecurityEvents.filter((row) => {
      if (q) {
        const matches =
          row.event.id.toLowerCase().includes(q) ||
          row.event.actor.toLowerCase().includes(q) ||
          row.event.resourceLabel.toLowerCase().includes(q) ||
          row.event.safeDescription.toLowerCase().includes(q) ||
          PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[row.event.category]
            .toLowerCase()
            .includes(q) ||
          (row.affectedUserName ?? "").toLowerCase().includes(q) ||
          (row.workspaceName ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (
        eventStatusFilter !== "all" &&
        row.event.reviewStatus !== eventStatusFilter
      )
        return false;
      if (
        eventCategoryFilter !== "all" &&
        row.event.category !== eventCategoryFilter
      )
        return false;
      if (
        eventSeverityFilter !== "all" &&
        row.event.severity !== eventSeverityFilter
      )
        return false;
      return true;
    });
  }, [
    eventCategoryFilter,
    eventSeverityFilter,
    eventStatusFilter,
    rangeSecurityEvents,
    search,
  ]);

  const accessEvents = useMemo(
    () =>
      rangeSecurityEvents.filter((row) =>
        [
          "unauthorised_route_access",
          "admin_access_denied",
          "authentication_failure",
          "session_security_event",
        ].includes(row.event.category)
      ),
    [rangeSecurityEvents]
  );

  const handleHeaderExport = () => {
    if (tab === "events" || tab === "auth") {
      const rows: string[][] = [
        [
          "Event ID",
          "Category",
          "Severity",
          "Review Status",
          "Actor",
          "Affected User",
          "Workspace",
          "Resource Label",
          "Timestamp",
          "Simulated",
          "Source",
          "Safe Description",
          "Reviewed At",
          "Reviewed By",
          "Resolved At",
          "Resolved By",
          "Internal Notes",
        ],
        ...(tab === "events"
          ? filteredSecurityEvents
          : accessEvents
        ).map((row) => [
          row.event.id,
          row.event.category,
          row.event.severity,
          row.event.reviewStatus,
          row.event.actor,
          row.affectedUserName ?? "",
          row.workspaceName ?? "",
          row.event.resourceLabel,
          row.event.timestamp,
          row.event.simulated ? "Yes (simulated demo event)" : "No",
          row.event.sourceLabel,
          row.event.safeDescription,
          row.event.reviewedAt ?? "",
          row.event.reviewedBy ?? "",
          row.event.resolvedAt ?? "",
          row.event.resolvedBy ?? "",
          row.event.notes.map((note) => note.body).join(" | "),
        ]),
      ];
      downloadCsv("clientol-demo-security-events.csv", rows);
      setToast(
        `Exported ${tab === "events" ? filteredSecurityEvents.length : accessEvents.length} simulated security event records to CSV.`
      );
      return;
    }
    if (tab === "admin") {
      downloadCsv("clientol-demo-admin-activity-audit.csv", auditCsvRows(filteredAdmin));
      setToast(
        `Exported ${filteredAdmin.length} filtered Admin activity audit records to CSV.`
      );
      return;
    }
    downloadCsv("clientol-demo-audit-logs.csv", auditCsvRows(filteredAudit));
    setToast(
      `Exported ${filteredAudit.length} filtered audit records to CSV.`
    );
  };

  const handleExportSelectedAuditEvent = (event: UnifiedAuditEvent) => {
    const rows: string[][] = [
      ["Audit event export (read-only historical record; Admin-only export)"],
      ["Event ID", event.id],
      ["Timestamp", event.timestamp],
      ["Actor", event.actor],
      ["Actor type", event.actorType],
      ["Action", event.action],
      ["Action label", event.actionLabel],
      ["Category", event.category],
      ["Resource type", event.resourceType],
      ["Resource ID", event.resourceId],
      ["Resource label", event.resourceLabel],
      ["Customer", event.customerName ?? ""],
      ["Workspace", event.workspaceName ?? ""],
      ["Workspace ID", event.workspaceId ?? ""],
      ["Outcome", event.outcome],
      ["Severity", event.severity],
      ["Source", event.sourceLabel],
      ["Detail", event.detail],
      ["Reason", event.reason ?? ""],
      ["Internal note", event.note ?? ""],
      ["Previous values", event.previousValues ?? "Not recorded in demo audit entry"],
      ["New values", event.newValues ?? "Not recorded in demo audit entry"],
      [],
      ["Metadata"],
      ["Field", "Value"],
      ...event.metadata.map((item) => [item.label, item.value]),
      [],
      ["Immutable", "Yes — audit records cannot be edited or deleted"],
    ];
    downloadCsv(`clientol-demo-audit-${event.id}.csv`, rows);
    setToast("Exported selected audit event details. Audit record was not modified.");
  };

  const handleExportSelectedSecurityEvent = (row: SecurityEventRow) => {
    const audit = getSecurityEventAuditEntries(store, row.event.id);
    const rows: string[][] = [
      ["Security event export (simulated demo event; Admin-only export)"],
      ["Event ID", row.event.id],
      ["Category", row.event.category],
      ["Severity", row.event.severity],
      ["Review status", row.event.reviewStatus],
      ["Timestamp", row.event.timestamp],
      ["Actor", row.event.actor],
      ["Affected user", row.affectedUserName ?? ""],
      ["Workspace", row.workspaceName ?? ""],
      ["Resource label", row.event.resourceLabel],
      ["Simulated", row.event.simulated ? "Yes" : "No"],
      ["Source", row.event.sourceLabel],
      ["Safe description", row.event.safeDescription],
      ["Reviewed at", row.event.reviewedAt ?? ""],
      ["Reviewed by", row.event.reviewedBy ?? ""],
      ["Resolved at", row.event.resolvedAt ?? ""],
      ["Resolved by", row.event.resolvedBy ?? ""],
      [],
      ["Internal notes (Admin-only)"],
      ["Author", "Created", "Note"],
      ...row.event.notes.map((note) => [
        note.author,
        note.createdAt,
        note.body,
      ]),
      [],
      ["Admin audit"],
      ["Timestamp", "Action", "Actor", "Detail", "Reason"],
      ...audit.map((entry) => [
        entry.timestamp,
        entry.action,
        entry.actor,
        entry.detail,
        entry.reason ?? "",
      ]),
    ];
    downloadCsv(
      `clientol-demo-security-event-${row.event.id}.csv`,
      rows
    );
    setToast("Exported selected simulated security event details.");
  };

  const handleMarkReviewed = (eventId: string) => {
    const result = securityEventOperations.markReviewed(
      eventId,
      demoAccount?.email ?? "elena.vance@clientol.io"
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to mark event reviewed.");
      return;
    }
    setErrorMessage(null);
    setToast(result.message ?? "Simulated security event marked reviewed.");
  };

  const handleSaveEventNote = () => {
    if (!selectedSecurityEvent) return;
    const result = securityEventOperations.addNote(
      selectedSecurityEvent.event.id,
      demoAccount?.email ?? "elena.vance@clientol.io",
      eventNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save event note.");
      return;
    }
    setEventNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal security event note saved.");
  };

  const handleConfirm = () => {
    if (!selectedSecurityEvent) return;
    const result = securityEventOperations.resolve(
      selectedSecurityEvent.event.id,
      demoAccount?.email ?? "elena.vance@clientol.io",
      dialogNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to resolve event.");
      return;
    }
    setConfirmMode(null);
    setDialogNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Simulated security event resolved.");
  };

  const selectedSecurityAudit = selectedSecurityEvent
    ? getSecurityEventAuditEntries(store, selectedSecurityEvent.event.id)
    : [];

  const overviewSearch = search.trim().toLowerCase();
  const recentAuditFiltered = overviewSearch
    ? overview.recentAudit.filter(
        (event) =>
          event.actor.toLowerCase().includes(overviewSearch) ||
          event.action.toLowerCase().includes(overviewSearch) ||
          event.detail.toLowerCase().includes(overviewSearch) ||
          event.resourceLabel.toLowerCase().includes(overviewSearch)
      )
    : overview.recentAudit;
  const recentSecurityFiltered = overviewSearch
    ? overview.recentSecurityEvents.filter(
        (row) =>
          row.event.id.toLowerCase().includes(overviewSearch) ||
          row.event.safeDescription.toLowerCase().includes(overviewSearch) ||
          (row.workspaceName ?? "").toLowerCase().includes(overviewSearch)
      )
    : overview.recentSecurityEvents;

  return (
    <AdminShell
      title="Security & Audit Logs"
      subtitle="Read-only administrative audit history, access information and simulated security event review."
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
                  Security &amp; Audit Logs
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Read-only administrative audit history, access information and
                clearly labelled simulated security events · {range.label}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Existing A1–A5 audit history is combined read-only from
                platformAdmin.auditLog and user audit history. No audit entry can
                be edited or deleted.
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
                  aria-label="Security audit date range"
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
                      aria-label="Security range from date"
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
                      aria-label="Security range to date"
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
                placeholder={
                  tab === "events"
                    ? "Search security event, category, actor or workspace"
                    : tab === "admin"
                      ? "Search Admin activity, actor, action or resource"
                      : "Search audit event, actor, action or resource"
                }
                aria-label="Search audit and security logs"
                className="w-64 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Security and audit demo state refreshed from shared store.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={handleHeaderExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo audit and security scope</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Audit records are read-only historical records combined from
              shared platformAdmin.auditLog (A4–A6) and user audit history
              (A1–A3). A6 actions append to the same shared audit log.
            </li>
            <li>
              No authentication/session telemetry, IP addresses, device
              fingerprints, geographic login locations, MFA status or real
              threat detection exists in this frontend demo. Authentication
              events are shown as Not tracked.
            </li>
            <li>
              Security events are clearly labelled simulated demo records derived
              from seeded demo alerts/account history. Marking reviewed or
              resolved does not remediate a real security issue.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <AdminMetricCard
            label="Total Audit Events"
            value={summary.totalAuditEvents}
            filterHref="/super-admin/security?tab=audit"
            tone="indigo"
            hint={`Audit records in ${range.label}`}
          />
          <AdminMetricCard
            label="Admin Actions"
            value={summary.adminActions}
            filterHref="/super-admin/security?tab=admin"
            tone="indigo"
            hint="Audit events with Platform Admin actor"
          />
          <AdminMetricCard
            label="User / Workspace Changes"
            value={summary.userWorkspaceChanges}
            filterHref="/super-admin/security?tab=audit"
            tone="indigo"
            hint="Account, access, billing, credit events"
          />
          <AdminMetricCard
            label="Authentication Events"
            value="Not tracked"
            tone="slate"
            hint="No authentication/session telemetry in demo model"
            title="No real authentication event store exists in this frontend demo; no login history is invented."
          />
          <AdminMetricCard
            label="Failed Access Attempts"
            value={summary.failedAccessAttempts}
            filterHref="/super-admin/security?tab=events"
            tone="amber"
            hint="Simulated security event; no real auth telemetry"
          />
          <AdminMetricCard
            label="Security Alerts"
            value={summary.securityAlerts}
            filterHref="/super-admin/security?tab=events"
            tone="amber"
            hint="Simulated demo security events in range"
          />
          <AdminMetricCard
            label="Unreviewed Security Events"
            value={summary.unreviewedSecurityEvents}
            filterHref="/super-admin/security?tab=events&eventStatus=unreviewed"
            tone="red"
            hint="Simulated events not yet reviewed"
          />
          <AdminMetricCard
            label="Sensitive Administrative Actions"
            value={summary.sensitiveAdministrativeActions}
            filterHref="/super-admin/security?tab=audit"
            tone="amber"
            hint="Publish/archive/disable/suspend/restrict/security actions"
          />
          <AdminMetricCard
            label="Successful Actions"
            value={summary.successfulActions}
            filterHref="/super-admin/security?tab=audit"
            tone="green"
            hint="Audit records with success outcome"
          />
          <AdminMetricCard
            label="Failed Actions"
            value={summary.failedActions}
            tone="slate"
            hint="No failed Admin audit actions recorded in demo model"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
          {(
            [
              { key: "overview", label: "Overview" },
              { key: "audit", label: `Audit Logs (${rangeAuditEvents.length})` },
              { key: "auth", label: "Authentication & Access" },
              {
                key: "events",
                label: `Security Events (${rangeSecurityEvents.length})`,
              },
              { key: "admin", label: `Admin Activity (${filteredAdmin.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => switchTab(item.key)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                tab === item.key
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
              }`}
            >
              {item.label}
            </button>
          ))}
          <p className="ml-auto text-[10px] text-[#94A3B8]">
            Audit records are read-only · no edit/delete actions exist
          </p>
        </div>

        {tab === "overview" ? (
          <>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Admin actions over time">
                <p className="mb-1 text-[10px] text-[#94A3B8]">
                  Platform Admin audit events per bucket; click a point to open
                  Admin Activity.
                </p>
                <AdminLineChart
                  points={overview.adminActivitySeries.map((point) => ({
                    ...point,
                    href: "/super-admin/security?tab=admin",
                  }))}
                  label="Admin actions over time"
                />
              </AdminSection>
              <AdminSection title="Activity by action category">
                {overview.categoryDistribution.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No audit activity in the selected period.
                  </p>
                ) : (
                  <AdminBarList items={overview.categoryDistribution} />
                )}
              </AdminSection>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Recent audit activity">
                {recentAuditFiltered.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No recent audit activity matches the current view.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentAuditFiltered.map((event) => (
                      <div
                        key={event.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {event.actionLabel}
                          </p>
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            {event.actor} ·{" "}
                            {adminFormatDateTime(event.timestamp)} ·{" "}
                            {event.resourceLabel}
                          </p>
                          <p className="mt-1 text-[10px] text-[#475569]">
                            {event.detail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openAuditEvent(event.id)}
                          className="rounded border border-[#E5E7EB] px-2 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Recent security events (simulated)">
                {recentSecurityFiltered.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No simulated security events in the selected period.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentSecurityFiltered.map((row) => (
                      <div
                        key={row.event.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[11px] font-bold text-[#111827]">
                              {
                                PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
                                  row.event.category
                                ]
                              }
                            </p>
                            <AdminStatusPill
                              tone={securitySeverityTone(row.event.severity)}
                            >
                              {
                                PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[
                                  row.event.severity
                                ]
                              }
                            </AdminStatusPill>
                            <AdminStatusPill
                              tone={reviewTone(row.event.reviewStatus)}
                            >
                              {
                                PLATFORM_SECURITY_EVENT_REVIEW_LABELS[
                                  row.event.reviewStatus
                                ]
                              }
                            </AdminStatusPill>
                          </div>
                          <p className="mt-1 text-[10px] text-[#64748B]">
                            {row.workspaceName ?? "No workspace"} ·{" "}
                            {adminFormatDateTime(row.event.timestamp)} ·{" "}
                            Simulated demo event
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openSecurityEvent(row.event.id)}
                          className="rounded border border-[#E5E7EB] px-2 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          View
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Unreviewed security alerts (simulated)">
                {overview.unreviewedAlerts.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No unreviewed simulated security events in range.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {overview.unreviewedAlerts.map((row) => (
                      <div
                        key={row.event.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div>
                          <p className="text-[11px] font-bold text-[#111827]">
                            {row.event.resourceLabel} ·{" "}
                            {
                              PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
                                row.event.category
                              ]
                            }
                          </p>
                          <p className="text-[10px] text-[#64748B]">
                            {row.event.safeDescription}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openSecurityEvent(row.event.id)}
                          className="rounded border border-[#E5E7EB] px-2 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          Review
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Sensitive administrative operations">
                {overview.sensitiveOperations.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No sensitive administrative operations in the selected
                    period.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {overview.sensitiveOperations.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {event.actionLabel} · {event.resourceLabel}
                          </p>
                          <AdminStatusPill tone={auditSeverityTone(event.severity)}>
                            {AUDIT_SEVERITY_LABELS[event.severity]}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {event.actor} ·{" "}
                          {adminFormatDateTime(event.timestamp)}
                        </p>
                        <button
                          type="button"
                          onClick={() => openAuditEvent(event.id)}
                          className="mt-1 text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          View event details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>
          </>
        ) : null}

        {tab === "audit" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Actor
                  </label>
                  <select
                    aria-label="Filter audit by actor"
                    value={actorFilter}
                    onChange={(event) =>
                      updateParams({ actor: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All actors</option>
                    {actorOptions.map((actor) => (
                      <option key={actor} value={actor}>
                        {actor}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Actor type
                  </label>
                  <select
                    aria-label="Filter audit by actor type"
                    value={actorTypeFilter}
                    onChange={(event) =>
                      updateParams({ actorType: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All actor types</option>
                    {(
                      Object.keys(AUDIT_ACTOR_TYPE_LABELS) as AuditActorType[]
                    ).map((type) => (
                      <option key={type} value={type}>
                        {AUDIT_ACTOR_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Action
                  </label>
                  <select
                    aria-label="Filter audit by action"
                    value={actionFilter}
                    onChange={(event) =>
                      updateParams({ action: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All actions</option>
                    {actionOptions.map((action) => (
                      <option key={action} value={action}>
                        {adminFormatStatus(action)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Category
                  </label>
                  <select
                    aria-label="Filter audit by category"
                    value={categoryFilter}
                    onChange={(event) =>
                      updateParams({ category: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All categories</option>
                    {categoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {AUDIT_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Resource type
                  </label>
                  <select
                    aria-label="Filter audit by resource type"
                    value={resourceTypeFilter}
                    onChange={(event) =>
                      updateParams({ resourceType: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All resource types</option>
                    {resourceTypeOptions.map((type) => (
                      <option key={type} value={type}>
                        {adminFormatStatus(type)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Outcome
                  </label>
                  <select
                    aria-label="Filter audit by outcome"
                    value={outcomeFilter}
                    onChange={(event) =>
                      updateParams({ outcome: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All outcomes</option>
                    <option value="success">Success</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Severity
                  </label>
                  <select
                    aria-label="Filter audit by severity"
                    value={severityFilter}
                    onChange={(event) =>
                      updateParams({ severity: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All severities</option>
                    {(
                      Object.keys(AUDIT_SEVERITY_LABELS) as AuditSeverity[]
                    ).map((severity) => (
                      <option key={severity} value={severity}>
                        {AUDIT_SEVERITY_LABELS[severity]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sort by
                  </label>
                  <select
                    aria-label="Sort audit logs"
                    value={auditSort}
                    onChange={(event) =>
                      updateParams({ auditSort: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="timestamp_desc">Newest first</option>
                    <option value="timestamp_asc">Oldest first</option>
                  </select>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
                <p className="text-[11px] text-[#64748B]">
                  {filteredAudit.length} of {rangeAuditEvents.length} audit
                  events shown · {range.label}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    router.replace(`${pathname}?tab=audit`, { scroll: false })
                  }
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1900px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Event ID</th>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Actor type</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Resource type</th>
                    <th className="px-3 py-3">Resource ID</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Outcome</th>
                    <th className="px-3 py-3">Severity</th>
                    <th className="px-3 py-3">Source</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {auditPageRows.map((event) => (
                    <tr key={event.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openAuditEvent(event.id)}
                          className="text-left font-mono text-[10px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {event.id}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(event.timestamp)}
                      </td>
                      <td className="px-3 py-3 text-[#111827]">
                        {event.actor}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {AUDIT_ACTOR_TYPE_LABELS[event.actorType]}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#111827]">
                        {event.actionLabel}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {AUDIT_CATEGORY_LABELS[event.category]}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatStatus(event.resourceType)}
                      </td>
                      <td className="px-3 py-3 font-mono text-[10px] text-[#64748B]">
                        {event.resourceId}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        {event.workspaceName ?? event.customerName ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={outcomeTone(event.outcome)}>
                          {adminFormatStatus(event.outcome)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={auditSeverityTone(event.severity)}
                        >
                          {AUDIT_SEVERITY_LABELS[event.severity]}
                        </AdminStatusPill>
                      </td>
                      <td className="max-w-[170px] px-3 py-3 text-[10px] text-[#64748B]">
                        {event.sourceLabel}
                      </td>
                      <td className="px-3 py-3">
                        <AdminActionButton
                          onClick={() => openAuditEvent(event.id)}
                        >
                          View
                        </AdminActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredAudit.length === 0 ? (
                <AdminEmptyState
                  icon="policy"
                  title="No audit events match these filters"
                  description="Try clearing filters or widening the date range."
                  onClear={() =>
                    router.replace(`${pathname}?tab=audit`, { scroll: false })
                  }
                />
              ) : null}
            </div>
            <AdminPagination
              page={auditPage}
              pageCount={auditPageCount}
              total={filteredAudit.length}
              pageSize={PAGE_SIZE}
              onPage={(next) => updateParams({ page: String(next) }, false)}
            />
          </>
        ) : null}

        {tab === "auth" ? (
          <>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Admin identity and access protection">
                <AdminDetailRow
                  label="Current demo Admin identity"
                  value={
                    demoAccount
                      ? `${demoAccount.displayName} · ${demoAccount.email}`
                      : "Not in demo Admin mode"
                  }
                />
                <AdminDetailRow
                  label="Product account category"
                  value="Platform Admin (internal Clientol staff)"
                />
                <AdminDetailRow
                  label="Demo mode active"
                  value={isDemoMode ? "Yes" : "No"}
                />
                <AdminDetailRow
                  label="Admin route protection"
                  value="src/proxy.ts requires super_admin demo cookie for /super-admin(.*); AdminShell also verifies super_admin gate"
                />
                <AdminDetailRow
                  label="Production access requirement"
                  value="Server-side Clerk session and platform-admin role verification required; frontend visibility is not security"
                />
                <p className="mt-2 text-[10px] text-[#94A3B8]">
                  Available internal Admin identities are limited to existing
                  demo Admin account records. No new product account categories
                  or roles are introduced.
                </p>
              </AdminSection>
              <AdminSection title="Available Admin identities">
                {PLATFORM_SUPPORT_ADMINS.map((admin) => (
                  <AdminDetailRow
                    key={admin.id}
                    label={admin.name}
                    value={admin.email}
                  />
                ))}
                <p className="mt-2 text-[10px] text-[#94A3B8]">
                  Customer Platform Users are not Admin identities and cannot
                  access these routes.
                </p>
              </AdminSection>
            </div>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Authentication and session telemetry">
                <AdminDetailRow
                  label="Authentication events"
                  value={null}
                  unavailable="Not tracked — no authentication event store in demo model"
                />
                <AdminDetailRow
                  label="Failed login attempts"
                  value={null}
                  unavailable="Not tracked — no login history exists in demo model"
                />
                <AdminDetailRow
                  label="MFA status"
                  value={null}
                  unavailable="Not tracked — managed by Clerk in production, not exposed here"
                />
                <AdminDetailRow
                  label="Session / device / IP / geolocation"
                  value={null}
                  unavailable="Not tracked — not collected or fabricated in demo model"
                />
                <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                  No IP addresses, device fingerprints, login histories or
                  session-revocation events are invented. Backend integration is
                  required for real authentication and session telemetry.
                </p>
              </AdminSection>
              <AdminSection title="Simulated access-related security events">
                {accessEvents.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No simulated access-related security events in the selected
                    period.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {accessEvents.map((row) => (
                      <div
                        key={row.event.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[11px] font-bold text-[#111827]">
                              {
                                PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
                                  row.event.category
                                ]
                              }
                            </p>
                            <AdminStatusPill
                              tone={securitySeverityTone(row.event.severity)}
                            >
                              {
                                PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[
                                  row.event.severity
                                ]
                              }
                            </AdminStatusPill>
                            <AdminStatusPill tone="indigo">
                              Simulated demo event
                            </AdminStatusPill>
                          </div>
                          <p className="mt-1 text-[10px] text-[#64748B]">
                            {row.event.actor} ·{" "}
                            {adminFormatDateTime(row.event.timestamp)} ·{" "}
                            {row.event.sourceLabel}
                          </p>
                          <p className="mt-1 text-[10px] text-[#475569]">
                            {row.event.safeDescription}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openSecurityEvent(row.event.id)}
                          className="rounded border border-[#E5E7EB] px-2 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          View Event
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>
          </>
        ) : null}

        {tab === "events" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Review status
                  </label>
                  <select
                    aria-label="Filter security events by review status"
                    value={eventStatusFilter}
                    onChange={(event) =>
                      updateParams({ eventStatus: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All review states</option>
                    {(
                      Object.keys(
                        PLATFORM_SECURITY_EVENT_REVIEW_LABELS
                      ) as PlatformSecurityEventReviewStatus[]
                    ).map((status) => (
                      <option key={status} value={status}>
                        {PLATFORM_SECURITY_EVENT_REVIEW_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Category
                  </label>
                  <select
                    aria-label="Filter security events by category"
                    value={eventCategoryFilter}
                    onChange={(event) =>
                      updateParams({ eventCategory: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All categories</option>
                    {(
                      Object.keys(
                        PLATFORM_SECURITY_EVENT_CATEGORY_LABELS
                      ) as PlatformSecurityEventCategory[]
                    ).map((category) => (
                      <option key={category} value={category}>
                        {PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Severity
                  </label>
                  <select
                    aria-label="Filter security events by severity"
                    value={eventSeverityFilter}
                    onChange={(event) =>
                      updateParams({ eventSeverity: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All severities</option>
                    {(
                      Object.keys(
                        PLATFORM_SECURITY_EVENT_SEVERITY_LABELS
                      ) as PlatformSecurityEventSeverity[]
                    ).map((severity) => (
                      <option key={severity} value={severity}>
                        {PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[severity]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?tab=events`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredSecurityEvents.length} of {rangeSecurityEvents.length}{" "}
                simulated demo security events shown · {range.label}. No real
                authentication or threat telemetry exists.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1650px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Event ID</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Severity</th>
                    <th className="px-3 py-3">Actor</th>
                    <th className="px-3 py-3">Affected user / workspace</th>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Safe description</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredSecurityEvents.map((row) => (
                    <tr key={row.event.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openSecurityEvent(row.event.id)}
                          className="text-left font-mono text-[11px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {row.event.id}
                        </button>
                        <p className="text-[10px] text-[#64748B]">
                          Simulated demo event
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {
                          PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
                            row.event.category
                          ]
                        }
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={securitySeverityTone(row.event.severity)}
                        >
                          {
                            PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[
                              row.event.severity
                            ]
                          }
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.event.actor}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        <p>{row.workspaceName ?? "No workspace linked"}</p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.affectedUserName ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.event.timestamp)}
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={reviewTone(row.event.reviewStatus)}>
                          {
                            PLATFORM_SECURITY_EVENT_REVIEW_LABELS[
                              row.event.reviewStatus
                            ]
                          }
                        </AdminStatusPill>
                      </td>
                      <td className="max-w-[300px] px-3 py-3 text-[10px] text-[#475569]">
                        {row.event.safeDescription}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <AdminActionButton
                            onClick={() => openSecurityEvent(row.event.id)}
                          >
                            View
                          </AdminActionButton>
                          {row.event.reviewStatus === "unreviewed" ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => handleMarkReviewed(row.event.id)}
                            >
                              Mark reviewed
                            </AdminActionButton>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredSecurityEvents.length === 0 ? (
                <AdminEmptyState
                  icon="shield"
                  title="No security events match these filters"
                  description="Try clearing filters or widening the date range."
                  onClear={() =>
                    router.replace(`${pathname}?tab=events`, { scroll: false })
                  }
                />
              ) : null}
            </div>
          </>
        ) : null}

        {tab === "admin" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Admin actor
                  </label>
                  <select
                    aria-label="Filter Admin activity by actor"
                    value={adminActorFilter}
                    onChange={(event) =>
                      updateParams({ adminActor: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All Admin actors</option>
                    {adminActorOptions.map((actor) => (
                      <option key={actor} value={actor}>
                        {actor}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Action category
                  </label>
                  <select
                    aria-label="Filter Admin activity by category"
                    value={adminCategoryFilter}
                    onChange={(event) =>
                      updateParams({ adminCategory: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All categories</option>
                    {categoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {AUDIT_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sort by
                  </label>
                  <select
                    aria-label="Sort Admin activity"
                    value={adminSort}
                    onChange={(event) =>
                      updateParams({ adminSort: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="timestamp_desc">Newest first</option>
                    <option value="timestamp_asc">Oldest first</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?tab=admin`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredAdmin.length} Admin activity audit records shown ·{" "}
                {range.label}. Reuses shared platformAdmin.auditLog plus A1–A3
                user audit history; no separate Admin audit dataset exists.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1600px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Admin actor</th>
                    <th className="px-3 py-3">Action</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">
                      Affected customer / workspace / resource
                    </th>
                    <th className="px-3 py-3">Reason / internal context</th>
                    <th className="px-3 py-3">Outcome</th>
                    <th className="px-3 py-3">Source</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {adminPageRows.map((event) => (
                    <tr key={event.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(event.timestamp)}
                      </td>
                      <td className="px-3 py-3 text-[#111827]">
                        {event.actor}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#111827]">
                        {event.actionLabel}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {AUDIT_CATEGORY_LABELS[event.category]}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        <p>
                          {event.workspaceName ?? event.customerName ?? "—"}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {adminFormatStatus(event.resourceType)} ·{" "}
                          {event.resourceLabel}
                        </p>
                      </td>
                      <td className="max-w-[280px] px-3 py-3 text-[10px] text-[#475569]">
                        {event.reason ?? event.detail}
                        {event.note ? (
                          <span className="block text-[#94A3B8]">
                            Note: {event.note}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={outcomeTone(event.outcome)}>
                          {adminFormatStatus(event.outcome)}
                        </AdminStatusPill>
                      </td>
                      <td className="max-w-[170px] px-3 py-3 text-[10px] text-[#64748B]">
                        {event.sourceLabel}
                      </td>
                      <td className="px-3 py-3">
                        <AdminActionButton
                          onClick={() => openAuditEvent(event.id)}
                        >
                          View
                        </AdminActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredAdmin.length === 0 ? (
                <AdminEmptyState
                  icon="admin_panel_settings"
                  title="No Admin activity matches these filters"
                  description="Try clearing filters or widening the date range. A1–A5 Admin actions appear here once performed."
                  onClear={() =>
                    router.replace(`${pathname}?tab=admin`, { scroll: false })
                  }
                />
              ) : null}
            </div>
            <AdminPagination
              page={adminPage}
              pageCount={adminPageCount}
              total={filteredAdmin.length}
              pageSize={PAGE_SIZE}
              onPage={(next) =>
                updateParams({ adminPage: String(next) }, false)
              }
            />
          </>
        ) : null}
      </div>

      {selectedEvent ? (
        <AdminDrawer
          title={selectedEvent.actionLabel}
          subtitle={`${selectedEvent.id} · ${selectedEvent.actor} · ${adminFormatDateTime(selectedEvent.timestamp)}`}
          onClose={closeDrawer}
          actions={
            <>
              <button
                type="button"
                onClick={() => handleExportSelectedAuditEvent(selectedEvent)}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export event
              </button>
              {selectedEvent.href ? (
                <Link
                  href={selectedEvent.href}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  Open related resource
                </Link>
              ) : null}
            </>
          }
        >
          <div className="flex flex-wrap gap-1.5">
            <AdminStatusPill tone={outcomeTone(selectedEvent.outcome)}>
              Outcome: {adminFormatStatus(selectedEvent.outcome)}
            </AdminStatusPill>
            <AdminStatusPill tone={auditSeverityTone(selectedEvent.severity)}>
              Severity: {AUDIT_SEVERITY_LABELS[selectedEvent.severity]}
            </AdminStatusPill>
            <AdminStatusPill tone="slate">
              Read-only historical record
            </AdminStatusPill>
          </div>

          <AdminSection title="Audit event details">
            <AdminDetailRow label="Event ID" value={selectedEvent.id} />
            <AdminDetailRow
              label="Timestamp"
              value={adminFormatDateTime(selectedEvent.timestamp)}
            />
            <AdminDetailRow label="Actor identity" value={selectedEvent.actor} />
            <AdminDetailRow
              label="Actor type"
              value={AUDIT_ACTOR_TYPE_LABELS[selectedEvent.actorType]}
            />
            <AdminDetailRow label="Action" value={selectedEvent.actionLabel} />
            <AdminDetailRow
              label="Category"
              value={AUDIT_CATEGORY_LABELS[selectedEvent.category]}
            />
            <AdminDetailRow
              label="Resource type"
              value={adminFormatStatus(selectedEvent.resourceType)}
            />
            <AdminDetailRow label="Resource ID" value={selectedEvent.resourceId} />
            <AdminDetailRow
              label="Resource label"
              value={selectedEvent.resourceLabel}
            />
            <AdminDetailRow
              label="Related customer"
              value={selectedEvent.customerName}
            />
            <AdminDetailRow
              label="Related workspace"
              value={selectedEvent.workspaceName}
            />
            <AdminDetailRow
              label="Outcome"
              value={adminFormatStatus(selectedEvent.outcome)}
            />
            <AdminDetailRow
              label="Severity"
              value={AUDIT_SEVERITY_LABELS[selectedEvent.severity]}
            />
            <AdminDetailRow
              label="Source / environment"
              value={`${selectedEvent.sourceLabel} · frontend demo shared state`}
            />
            <AdminDetailRow
              label="Detail"
              value={selectedEvent.detail}
            />
            <AdminDetailRow
              label="Reason supplied by Admin"
              value={selectedEvent.reason}
              unavailable="No reason recorded"
            />
            <AdminDetailRow
              label="Internal context / note"
              value={selectedEvent.note}
              unavailable="No internal note recorded"
            />
            <AdminDetailRow
              label="Previous values"
              value={selectedEvent.previousValues}
              unavailable="Not recorded in demo audit entry"
            />
            <AdminDetailRow
              label="New values"
              value={selectedEvent.newValues}
              unavailable="Not recorded in demo audit entry"
            />
          </AdminSection>

          <AdminSection title="Metadata">
            {selectedEvent.metadata.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No additional metadata recorded.
              </p>
            ) : (
              selectedEvent.metadata.map((item) => (
                <AdminDetailRow
                  key={item.label}
                  label={item.label}
                  value={item.value}
                />
              ))
            )}
            <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
              Audit records are immutable historical records. No edit or delete
              action exists; no passwords, tokens or secrets are stored in this
              audit entry.
            </p>
          </AdminSection>
        </AdminDrawer>
      ) : null}

      {!selectedEvent && selectedSecurityEvent ? (
        <AdminDrawer
          title={
            PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
              selectedSecurityEvent.event.category
            ]
          }
          subtitle={`${selectedSecurityEvent.event.id} · ${selectedSecurityEvent.event.resourceLabel} · ${PLATFORM_SECURITY_EVENT_REVIEW_LABELS[selectedSecurityEvent.event.reviewStatus]}`}
          onClose={closeDrawer}
          actions={
            <>
              {selectedSecurityEvent.event.reviewStatus === "unreviewed" ? (
                <button
                  type="button"
                  onClick={() =>
                    handleMarkReviewed(selectedSecurityEvent.event.id)
                  }
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Mark reviewed
                </button>
              ) : null}
              {selectedSecurityEvent.event.reviewStatus !== "resolved" ? (
                <button
                  type="button"
                  onClick={() => {
                    setDialogNote("");
                    setErrorMessage(null);
                    setConfirmMode("resolve_event");
                  }}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Resolve / close review
                </button>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  handleExportSelectedSecurityEvent(selectedSecurityEvent)
                }
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export event
              </button>
              {selectedSecurityEvent.customerHref ? (
                <Link
                  href={selectedSecurityEvent.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View User
                </Link>
              ) : null}
              {selectedSecurityEvent.workspaceHref ? (
                <Link
                  href={selectedSecurityEvent.workspaceHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Workspace
                </Link>
              ) : null}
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
          <div className="flex flex-wrap gap-1.5">
            <AdminStatusPill
              tone={securitySeverityTone(selectedSecurityEvent.event.severity)}
            >
              Severity:{" "}
              {
                PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[
                  selectedSecurityEvent.event.severity
                ]
              }
            </AdminStatusPill>
            <AdminStatusPill
              tone={reviewTone(selectedSecurityEvent.event.reviewStatus)}
            >
              Review:{" "}
              {
                PLATFORM_SECURITY_EVENT_REVIEW_LABELS[
                  selectedSecurityEvent.event.reviewStatus
                ]
              }
            </AdminStatusPill>
            <AdminStatusPill tone="indigo">
              Simulated demo security event
            </AdminStatusPill>
          </div>

          <AdminSection title="Security event details">
            <AdminDetailRow
              label="Event ID"
              value={selectedSecurityEvent.event.id}
            />
            <AdminDetailRow
              label="Category"
              value={
                PLATFORM_SECURITY_EVENT_CATEGORY_LABELS[
                  selectedSecurityEvent.event.category
                ]
              }
            />
            <AdminDetailRow
              label="Severity"
              value={
                PLATFORM_SECURITY_EVENT_SEVERITY_LABELS[
                  selectedSecurityEvent.event.severity
                ]
              }
            />
            <AdminDetailRow
              label="Actor"
              value={selectedSecurityEvent.event.actor}
            />
            <AdminDetailRow
              label="Affected user"
              value={selectedSecurityEvent.affectedUserName}
            />
            <AdminDetailRow
              label="Affected workspace"
              value={selectedSecurityEvent.workspaceName}
            />
            <AdminDetailRow
              label="Resource label"
              value={selectedSecurityEvent.event.resourceLabel}
            />
            <AdminDetailRow
              label="Timestamp"
              value={adminFormatDateTime(selectedSecurityEvent.event.timestamp)}
            />
            <AdminDetailRow
              label="Review status"
              value={
                PLATFORM_SECURITY_EVENT_REVIEW_LABELS[
                  selectedSecurityEvent.event.reviewStatus
                ]
              }
            />
            <AdminDetailRow
              label="Safe description"
              value={selectedSecurityEvent.event.safeDescription}
            />
            <AdminDetailRow
              label="Source"
              value={selectedSecurityEvent.event.sourceLabel}
            />
            <AdminDetailRow
              label="Reviewed at"
              value={
                selectedSecurityEvent.event.reviewedAt
                  ? adminFormatDateTime(selectedSecurityEvent.event.reviewedAt)
                  : null
              }
            />
            <AdminDetailRow
              label="Reviewed by"
              value={selectedSecurityEvent.event.reviewedBy}
            />
            <AdminDetailRow
              label="Resolved at"
              value={
                selectedSecurityEvent.event.resolvedAt
                  ? adminFormatDateTime(selectedSecurityEvent.event.resolvedAt)
                  : null
              }
            />
            <AdminDetailRow
              label="Resolved by"
              value={selectedSecurityEvent.event.resolvedBy}
            />
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
              Simulated demo security event. Reviewing or resolving changes demo
              review state only and does not remediate a real security
              vulnerability or change authentication systems.
            </p>
          </AdminSection>

          <AdminSection title="Internal security event notes (Admin-only)">
            <textarea
              rows={3}
              value={eventNote}
              onChange={(event) => setEventNote(event.target.value)}
              placeholder="Internal security review note"
              aria-label="Internal security event note"
              className={adminInputClass}
            />
            <button
              type="button"
              onClick={handleSaveEventNote}
              className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
            >
              Save note
            </button>
            <div className="mt-3">
              {selectedSecurityEvent.event.notes.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No internal notes recorded for this event.
                </p>
              ) : (
                selectedSecurityEvent.event.notes.map((entry) => (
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
            </div>
          </AdminSection>

          <AdminSection title="Admin audit (Admin-only, read-only)">
            {selectedSecurityAudit.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No Admin audit entries recorded for this event yet.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedSecurityAudit.map((entry) => (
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
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode === "resolve_event" && selectedSecurityEvent)}
        title="Resolve simulated security event"
        description="Marks the simulated demo security event resolved in review state. This does not remediate or verify any real security issue or authentication system."
        confirmLabel="Resolve review"
        tone="primary"
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
            Internal note (optional, Admin-only)
          </label>
          <textarea
            rows={2}
            value={dialogNote}
            onChange={(event) => setDialogNote(event.target.value)}
            className={adminInputClass}
          />
        </div>
        {errorMessage && confirmMode ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}
