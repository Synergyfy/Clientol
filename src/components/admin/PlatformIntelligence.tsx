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
  getSourceOperationalStatus,
  PLATFORM_SOURCE_CATEGORIES,
  PLATFORM_SOURCE_INTEGRATION_LABELS,
  PLATFORM_SOURCE_OPERATIONAL_LABELS,
  PLATFORM_SOURCE_TYPE_LABELS,
  type PlatformDataSourceRecord,
  type PlatformSourceCategory,
  type PlatformSourceIntegrationStatus,
  type PlatformSourceOperationalStatus,
} from "@/lib/demo/platform-a4-data";
import { sourceOperations } from "@/lib/demo/platform-a4-operations";
import {
  computeSourceSummary,
  getSourceActivity,
} from "@/lib/demo/platform-intelligence";
import type { SourceType } from "@/lib/intelligence-types";

const PAGE_SIZE = 6;
const INTEGRATION_STATUSES = Object.keys(
  PLATFORM_SOURCE_INTEGRATION_LABELS
) as PlatformSourceIntegrationStatus[];
const OPERATIONAL_STATUSES = Object.keys(
  PLATFORM_SOURCE_OPERATIONAL_LABELS
) as PlatformSourceOperationalStatus[];
const SOURCE_TYPES = Object.keys(PLATFORM_SOURCE_TYPE_LABELS) as SourceType[];
const SORT_OPTIONS = [
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "last_success_desc", label: "Last retrieval (newest)" },
  { value: "last_success_asc", label: "Last retrieval (oldest)" },
  { value: "records_desc", label: "Records retrieved (high → low)" },
  { value: "requests_desc", label: "Request volume (high → low)" },
  { value: "failed_desc", label: "Failed requests (high → low)" },
];

type DrawerTab = "overview" | "activity" | "notes";
type ConfirmMode = "disable" | "enable" | "edit" | "add" | null;

interface SourceConfigDraft {
  description: string;
  informationSupplied: string;
  coverageCountries: string;
  restrictions: string;
}

interface NewSourceDraft extends SourceConfigDraft {
  name: string;
  provider: string;
  category: PlatformSourceCategory;
  sourceType: SourceType;
}

const emptyNewSourceDraft: NewSourceDraft = {
  name: "",
  provider: "",
  category: "Business registries",
  sourceType: "official_api",
  description: "",
  informationSupplied: "",
  coverageCountries: "",
  restrictions: "",
};

const integrationTone = (status: PlatformSourceIntegrationStatus) =>
  status === "connected"
    ? "green"
    : status === "simulated"
      ? "indigo"
      : status === "configuration_required"
        ? "amber"
        : status === "error"
          ? "red"
          : "slate";

const operationalTone = (status: PlatformSourceOperationalStatus) =>
  status === "operational"
    ? "green"
    : status === "degraded"
      ? "amber"
      : status === "simulated"
        ? "indigo"
        : status === "unavailable" || status === "disabled"
          ? "red"
          : "slate";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function configDraftFor(source: PlatformDataSourceRecord): SourceConfigDraft {
  return {
    description: source.description,
    informationSupplied: source.informationSupplied.join(", "),
    coverageCountries: source.coverageCountries.join(", "),
    restrictions: source.restrictions.join(", "),
  };
}

function freshnessLabel(
  source: PlatformDataSourceRecord,
  nowMs: number
): string {
  if (!source.lastSuccessAt) return "Not available — no successful retrieval recorded";
  const days = Math.max(
    0,
    Math.floor((nowMs - new Date(source.lastSuccessAt).getTime()) / (24 * 60 * 60 * 1000))
  );
  return `${days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} ago`} (demo timestamp; not live)`;
}

export default function PlatformIntelligence() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const sources = store.platformAdmin.dataSources;
  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [editDraft, setEditDraft] = useState<SourceConfigDraft>({
    description: "",
    informationSupplied: "",
    coverageCountries: "",
    restrictions: "",
  });
  const [newSourceDraft, setNewSourceDraft] =
    useState<NewSourceDraft>(emptyNewSourceDraft);
  const [internalNote, setInternalNote] = useState("");

  const search = searchParams.get("search") ?? "";
  const categoryFilter = searchParams.get("category") ?? "all";
  const integrationFilter = searchParams.get("integration") ?? "all";
  const statusFilter = searchParams.get("status") ?? "all";
  const typeFilter = searchParams.get("type") ?? "all";
  const sort = searchParams.get("sort") ?? "name_asc";
  const selectedSourceId = searchParams.get("source");
  const selectedSource = sources.find((source) => source.id === selectedSourceId);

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

  const openSource = (sourceId: string, tab: DrawerTab = "overview") => {
    const target = sources.find((source) => source.id === sourceId);
    if (!target) return;
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setReason("");
    setNote("");
    setInternalNote("");
    updateParams({ source: sourceId }, false);
  };

  const closeDrawer = () => {
    setDrawerTab("overview");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ source: null }, false);
  };

  const openEdit = (source: PlatformDataSourceRecord) => {
    setEditDraft(configDraftFor(source));
    setErrorMessage(null);
    setConfirmMode("edit");
  };

  const openToggle = (
    source: PlatformDataSourceRecord,
    mode: "enable" | "disable"
  ) => {
    setReason("");
    setNote("");
    setErrorMessage(null);
    setConfirmMode(mode);
  };

  const openAdd = () => {
    setNewSourceDraft(emptyNewSourceDraft);
    setErrorMessage(null);
    setConfirmMode("add");
  };

  const summary = useMemo(() => computeSourceSummary(sources), [sources]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = sources.filter((source) => {
      if (q) {
        const matches =
          source.name.toLowerCase().includes(q) ||
          source.provider.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (categoryFilter !== "all" && source.category !== categoryFilter)
        return false;
      if (
        integrationFilter !== "all" &&
        source.integrationStatus !== integrationFilter
      )
        return false;
      if (
        statusFilter !== "all" &&
        getSourceOperationalStatus(source) !== statusFilter
      )
        return false;
      if (typeFilter !== "all" && source.sourceType !== typeFilter)
        return false;
      return true;
    });

    result.sort((a, b) => {
      const aSuccess = a.lastSuccessAt ? new Date(a.lastSuccessAt).getTime() : 0;
      const bSuccess = b.lastSuccessAt ? new Date(b.lastSuccessAt).getTime() : 0;
      if (sort === "name_desc") return b.name.localeCompare(a.name);
      if (sort === "last_success_desc") return bSuccess - aSuccess;
      if (sort === "last_success_asc") return aSuccess - bSuccess;
      if (sort === "records_desc")
        return b.recordsRetrieved - a.recordsRetrieved;
      if (sort === "requests_desc") return b.requestCount - a.requestCount;
      if (sort === "failed_desc") return b.failedRequests - a.failedRequests;
      return a.name.localeCompare(b.name);
    });
    return result;
  }, [
    categoryFilter,
    integrationFilter,
    search,
    sort,
    sources,
    statusFilter,
    typeFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const page = Math.min(
    Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1),
    pageCount
  );
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const exportSources = (
    rows: PlatformDataSourceRecord[],
    filename: string,
    message: string
  ) => {
    const header = [
      "Source ID",
      "Source Name",
      "Provider",
      "Category",
      "Source Type",
      "Information Supplied",
      "Integration Status",
      "Operational Status",
      "Enabled",
      "Records Retrieved",
      "Request Count",
      "Failed Requests",
      "Last Successful Retrieval",
      "Last Error",
      "Last Updated",
      "Coverage",
      "Provenance",
      "Confidence",
      "Capabilities",
      "Authentication State",
      "Quality Warnings",
      "Restrictions",
    ];
    const rowsCsv = rows.map((source) => [
      source.id,
      source.name,
      source.provider,
      source.category,
      PLATFORM_SOURCE_TYPE_LABELS[source.sourceType],
      source.informationSupplied.join("; "),
      PLATFORM_SOURCE_INTEGRATION_LABELS[source.integrationStatus],
      PLATFORM_SOURCE_OPERATIONAL_LABELS[getSourceOperationalStatus(source)],
      source.enabled ? "Yes" : "No",
      String(source.recordsRetrieved),
      String(source.requestCount),
      String(source.failedRequests),
      source.lastSuccessAt ?? "Not available",
      source.lastError ?? "",
      source.lastUpdatedAt,
      source.coverageCountries.join("; "),
      source.provenanceKind,
      source.confidence,
      source.capabilities.join("; "),
      source.authenticationState,
      source.qualityWarnings.join("; "),
      source.restrictions.join("; "),
    ]);
    const csv = [header, ...rowsCsv]
      .map((row) => row.map((cell) => csvCell(cell)).join(","))
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
    setToast(message);
  };

  const handleExport = () => {
    exportSources(
      filtered,
      "clientol-demo-data-sources.csv",
      `Exported ${filtered.length} filtered demo source records to CSV.`
    );
  };

  const handleConfirm = () => {
    if (confirmMode === "add") {
      const result = sourceOperations.create(adminIdentity, newSourceDraft);
      if (!result.ok) {
        setErrorMessage(result.error ?? "Unable to add demo source.");
        return;
      }
      setConfirmMode(null);
      setErrorMessage(null);
      setToast(result.message ?? "Demo source configuration added.");
      return;
    }
    if (!selectedSource) return;
    if (confirmMode === "edit") {
      const result = sourceOperations.updateConfig(
        selectedSource.id,
        adminIdentity,
        editDraft
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? "Unable to save source configuration.");
        return;
      }
      setConfirmMode(null);
      setErrorMessage(null);
      setToast(result.message ?? "Source configuration saved.");
      return;
    }
    if (confirmMode === "disable") {
      const result = sourceOperations.disable(
        selectedSource.id,
        adminIdentity,
        reason,
        note
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? "Unable to disable source.");
        return;
      }
      setConfirmMode(null);
      setErrorMessage(null);
      setToast(result.message ?? "Demo source disabled.");
      return;
    }
    if (confirmMode === "enable") {
      const result = sourceOperations.enable(
        selectedSource.id,
        adminIdentity,
        note
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? "Unable to enable source.");
        return;
      }
      setConfirmMode(null);
      setErrorMessage(null);
      setToast(result.message ?? "Demo source enabled.");
    }
  };

  const handleRefreshSource = () => {
    if (!selectedSource) return;
    const result = sourceOperations.refreshStatus(
      selectedSource.id,
      adminIdentity
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to refresh demo source status.");
      return;
    }
    setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
    setErrorMessage(null);
    setToast(result.message ?? "Demo source status refreshed.");
  };

  const handleSaveNote = () => {
    if (!selectedSource) return;
    const result = sourceOperations.addNote(
      selectedSource.id,
      adminIdentity,
      internalNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save source note.");
      return;
    }
    setInternalNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal source note saved.");
  };

  const selectedActivity = selectedSource
    ? getSourceActivity(selectedSource)
    : [];
  const selectedAudit = selectedSource
    ? store.platformAdmin.auditLog
        .filter(
          (entry) =>
            entry.kind === "source" && entry.targetId === selectedSource.id
        )
        .slice()
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    : [];

  return (
    <AdminShell
      title="Platform Intelligence"
      subtitle="External data sources, provider governance and operational status."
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
                  Platform Intelligence
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Central visibility and demo configuration for external data
                sources, prospect intelligence providers and customer-supplied
                sources · {summary.total} source records
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                No live provider connections, credentials or network health
                checks exist in this frontend demo. Healthy seeded feeds are
                labelled Simulated, never Operational.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo state refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={search}
                onChange={(event) =>
                  updateParams({ search: event.target.value })
                }
                placeholder="Search source name or provider"
                aria-label="Search data sources"
                className="w-60 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Shared demo source state refreshed.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Source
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

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo provider and governance notice</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              This frontend demo has no live provider connections. Simulated
              sources use seeded observations or legacy demo status; Not
              connected sources are documented in backend discovery docs but
              have no live connection here.
            </li>
            <li>
              Contact discovery is not email verification and does not grant
              permission to send outreach. Source retrieval does not imply data
              accuracy, compliance certification or provider agreements.
            </li>
            <li>
              Disabling a source changes demo configuration only. Customer
              discovery does not currently implement source-level selection, so
              existing workflows and historical provenance remain unchanged.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <AdminMetricCard
            label="Total Data Sources"
            value={summary.total}
            filterHref="/super-admin/data-sources"
            tone="indigo"
            hint="Demo source directory records"
          />
          <AdminMetricCard
            label="Operational Sources"
            value={summary.operational}
            filterHref="/super-admin/data-sources?status=operational"
            tone="green"
            hint="No live providers connected in demo"
          />
          <AdminMetricCard
            label="Degraded Sources"
            value={summary.degraded}
            filterHref="/super-admin/data-sources?status=degraded"
            tone="amber"
            hint="Simulated degradation / warnings"
          />
          <AdminMetricCard
            label="Unavailable Sources"
            value={summary.unavailable}
            filterHref="/super-admin/data-sources?status=unavailable"
            tone="red"
            hint="No unavailable demo records"
          />
          <AdminMetricCard
            label="Not Connected Sources"
            value={summary.notConnected}
            filterHref="/super-admin/data-sources?status=not_connected"
            tone="slate"
            hint="Documented / pending, not connected"
          />
          <AdminMetricCard
            label="Simulated Sources"
            value={summary.simulated}
            filterHref="/super-admin/data-sources?status=simulated"
            tone="indigo"
            hint="Seeded demo feeds / customer-provided"
          />
          <AdminMetricCard
            label="Disabled Sources"
            value={summary.disabled}
            filterHref="/super-admin/data-sources?status=disabled"
            tone="red"
            hint="Disabled via Admin demo configuration"
          />
          <AdminMetricCard
            label="Total Records Retrieved"
            value={summary.recordsRetrieved.toLocaleString("en-US")}
            tone="indigo"
            hint="Seeded demo retrieval counters"
          />
          <AdminMetricCard
            label="Failed Source Requests"
            value={summary.failedRequests.toLocaleString("en-US")}
            tone="red"
            hint="Simulated demo failure counters"
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Category
              </label>
              <select
                aria-label="Filter sources by category"
                value={categoryFilter}
                onChange={(event) =>
                  updateParams({ category: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All categories</option>
                {PLATFORM_SOURCE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Integration status
              </label>
              <select
                aria-label="Filter sources by integration status"
                value={integrationFilter}
                onChange={(event) =>
                  updateParams({ integration: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All integration statuses</option>
                {INTEGRATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {PLATFORM_SOURCE_INTEGRATION_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Operational status
              </label>
              <select
                aria-label="Filter sources by operational status"
                value={statusFilter}
                onChange={(event) =>
                  updateParams({ status: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All operational statuses</option>
                {OPERATIONAL_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {PLATFORM_SOURCE_OPERATIONAL_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Source type
              </label>
              <select
                aria-label="Filter sources by source type"
                value={typeFilter}
                onChange={(event) =>
                  updateParams({ type: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All source types</option>
                {SOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {PLATFORM_SOURCE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                aria-label="Sort data sources"
                value={sort}
                onChange={(event) =>
                  updateParams({ sort: event.target.value })
                }
                className={adminSelectClass}
              >
                {SORT_OPTIONS.map((option) => (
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
          <div className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
            {filtered.length} of {sources.length} sources shown
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
          <table className="w-full min-w-[1750px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Source / provider</th>
                <th className="px-3 py-3">Category / type</th>
                <th className="px-3 py-3">Information supplied</th>
                <th className="px-3 py-3">Integration status</th>
                <th className="px-3 py-3">Operational status</th>
                <th className="px-3 py-3">Last successful retrieval</th>
                <th className="px-3 py-3">Last error</th>
                <th className="px-3 py-3">Records</th>
                <th className="px-3 py-3">Requests / failed</th>
                <th className="px-3 py-3">Last updated</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((source) => {
                const operationalStatus = getSourceOperationalStatus(source);
                return (
                  <tr key={source.id} className="hover:bg-[#FAFAFF]">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openSource(source.id)}
                        className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {source.name}
                      </button>
                      <p className="text-[10px] text-[#64748B]">
                        {source.provider}
                      </p>
                      <p className="font-mono text-[10px] text-[#94A3B8]">
                        {source.id}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#111827]">
                        {source.category}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {PLATFORM_SOURCE_TYPE_LABELS[source.sourceType]}
                      </p>
                    </td>
                    <td className="max-w-[230px] px-3 py-3 text-[11px] text-[#475569]">
                      {source.informationSupplied.join(", ")}
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill
                        tone={integrationTone(source.integrationStatus)}
                      >
                        {PLATFORM_SOURCE_INTEGRATION_LABELS[source.integrationStatus]}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill tone={operationalTone(operationalStatus)}>
                        {PLATFORM_SOURCE_OPERATIONAL_LABELS[operationalStatus]}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {source.lastSuccessAt
                        ? adminFormatDateTime(source.lastSuccessAt)
                        : "Not available"}
                    </td>
                    <td className="max-w-[200px] px-3 py-3 text-[11px] text-[#B91C1C]">
                      {source.lastError ?? (
                        <span className="text-[#94A3B8]">None recorded</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {source.recordsRetrieved.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {source.requestCount.toLocaleString("en-US")} /{" "}
                      {source.failedRequests.toLocaleString("en-US")}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {adminFormatDateTime(source.lastUpdatedAt)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <AdminActionButton onClick={() => openSource(source.id)}>
                          View
                        </AdminActionButton>
                        <AdminActionButton
                          onClick={() => {
                            openSource(source.id);
                            openEdit(source);
                          }}
                        >
                          Edit
                        </AdminActionButton>
                        {source.enabled ? (
                          <AdminActionButton
                            tone="danger"
                            onClick={() => {
                              openSource(source.id);
                              openToggle(source, "disable");
                            }}
                            title="Disable demo source configuration"
                          >
                            Disable
                          </AdminActionButton>
                        ) : (
                          <AdminActionButton
                            tone="success"
                            onClick={() => {
                              openSource(source.id);
                              openToggle(source, "enable");
                            }}
                            title="Enable demo source configuration"
                          >
                            Enable
                          </AdminActionButton>
                        )}
                        <AdminActionButton
                          onClick={() => openSource(source.id, "notes")}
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
              icon="database"
              title="No sources match these filters"
              description="Try clearing filters or searching a different source name or provider."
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

      {selectedSource ? (
        <AdminDrawer
          title={selectedSource.name}
          subtitle={`${selectedSource.provider} · ${selectedSource.category} · ${PLATFORM_SOURCE_OPERATIONAL_LABELS[getSourceOperationalStatus(selectedSource)]}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "activity", label: "Activity" },
                  { key: "notes", label: "Internal notes" },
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
                onClick={handleRefreshSource}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Refresh status
              </button>
              {selectedSource.enabled ? (
                <button
                  type="button"
                  onClick={() => openToggle(selectedSource, "disable")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Disable
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openToggle(selectedSource, "enable")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Enable
                </button>
              )}
              <button
                type="button"
                onClick={() => openEdit(selectedSource)}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Edit configuration
              </button>
              {selectedSource.recordsHref ? (
                <Link
                  href={selectedSource.recordsHref}
                  title="Opens the existing protected discovery/contact view; no dedicated Admin source-records view exists in demo."
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View source records
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setDrawerTab("notes");
                  setErrorMessage(null);
                }}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Add internal note
              </button>
              <button
                type="button"
                onClick={() =>
                  exportSources(
                    [selectedSource],
                    `clientol-demo-source-${selectedSource.id}.csv`,
                    "Exported selected demo source information to CSV."
                  )
                }
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export source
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
                <AdminStatusPill
                  tone={operationalTone(getSourceOperationalStatus(selectedSource))}
                >
                  Operational:{" "}
                  {PLATFORM_SOURCE_OPERATIONAL_LABELS[getSourceOperationalStatus(selectedSource)]}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={integrationTone(selectedSource.integrationStatus)}
                >
                  Integration:{" "}
                  {PLATFORM_SOURCE_INTEGRATION_LABELS[selectedSource.integrationStatus]}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  {PLATFORM_SOURCE_TYPE_LABELS[selectedSource.sourceType]}
                </AdminStatusPill>
                <AdminStatusPill tone={selectedSource.enabled ? "green" : "red"}>
                  {selectedSource.enabled ? "Enabled" : "Disabled"}
                </AdminStatusPill>
              </div>

              <AdminSection title="Source overview">
                <AdminDetailRow label="Source name" value={selectedSource.name} />
                <AdminDetailRow label="Provider" value={selectedSource.provider} />
                <AdminDetailRow label="Category" value={selectedSource.category} />
                <AdminDetailRow
                  label="Description"
                  value={selectedSource.description}
                />
                <AdminDetailRow
                  label="Source type"
                  value={PLATFORM_SOURCE_TYPE_LABELS[selectedSource.sourceType]}
                />
                <AdminDetailRow
                  label="Current status"
                  value={`${PLATFORM_SOURCE_OPERATIONAL_LABELS[getSourceOperationalStatus(selectedSource)]} · ${PLATFORM_SOURCE_INTEGRATION_LABELS[selectedSource.integrationStatus]}`}
                />
              </AdminSection>

              <AdminSection title="Integration information">
                <AdminDetailRow
                  label="Connection state"
                  value={PLATFORM_SOURCE_INTEGRATION_LABELS[selectedSource.integrationStatus]}
                />
                <AdminDetailRow
                  label="Authentication / configuration state"
                  value={selectedSource.authenticationState}
                />
                <AdminDetailRow
                  label="Configured capabilities"
                  value={
                    selectedSource.capabilities.length
                      ? selectedSource.capabilities.join(", ")
                      : null
                  }
                />
                <AdminDetailRow
                  label="Last connection check"
                  value={null}
                  unavailable="Not tracked — no live network health check in demo"
                />
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                  No API keys, secrets, access tokens or private credentials are
                  stored or displayed in demo state.
                </p>
              </AdminSection>

              <AdminSection title="Data information">
                <AdminDetailRow
                  label="Data types supplied"
                  value={selectedSource.informationSupplied.join(", ")}
                />
                <AdminDetailRow
                  label="Coverage"
                  value={
                    selectedSource.coverageCountries.length
                      ? selectedSource.coverageCountries.join(", ")
                      : null
                  }
                />
                <AdminDetailRow
                  label="Records retrieved"
                  value={selectedSource.recordsRetrieved.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Request count / failed"
                  value={`${selectedSource.requestCount.toLocaleString("en-US")} / ${selectedSource.failedRequests.toLocaleString("en-US")}`}
                />
                <AdminDetailRow
                  label="Last retrieval"
                  value={
                    selectedSource.lastSuccessAt
                      ? adminFormatDateTime(selectedSource.lastSuccessAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Data freshness"
                  value={freshnessLabel(selectedSource, now)}
                />
                <AdminDetailRow
                  label="Last updated"
                  value={adminFormatDateTime(selectedSource.lastUpdatedAt)}
                />
              </AdminSection>

              <AdminSection title="Quality and governance">
                <AdminDetailRow
                  label="Provenance"
                  value={adminFormatStatus(selectedSource.provenanceKind)}
                />
                <AdminDetailRow
                  label="Verification / confidence"
                  value={adminFormatStatus(selectedSource.confidence)}
                />
                <AdminDetailRow
                  label="Duplicate indicators"
                  value={
                    selectedSource.duplicateIndicators.length
                      ? selectedSource.duplicateIndicators.join(", ")
                      : null
                  }
                  unavailable="None recorded in demo data"
                />
                <AdminDetailRow
                  label="Quality warnings"
                  value={
                    selectedSource.qualityWarnings.length
                      ? selectedSource.qualityWarnings.join(" · ")
                      : null
                  }
                />
                <AdminDetailRow
                  label="Restrictions / usage rules"
                  value={
                    selectedSource.restrictions.length
                      ? selectedSource.restrictions.join(" · ")
                      : null
                  }
                />
                <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                  Retrieval does not imply accuracy. Contact discovery is not
                  email verification and does not grant permission to send
                  outreach. No compliance certifications or provider agreements
                  are fabricated in this demo.
                </p>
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
                {selectedActivity.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No demo source activity recorded yet.
                  </p>
                ) : (
                  selectedActivity.slice(0, 3).map((event) => (
                    <div
                      key={event.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <p className="text-[11px] font-semibold text-[#111827]">
                        {event.summary}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {adminFormatDateTime(event.timestamp)} ·{" "}
                        {adminFormatStatus(event.type)} ·{" "}
                        {adminFormatStatus(event.status)}
                      </p>
                    </div>
                  ))
                )}
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "activity" ? (
            <>
              <AdminSection title="Activity and errors">
                <p className="mb-3 text-[11px] text-[#64748B]">
                  Simulated demo retrieval, error and Admin configuration
                  history. No live provider requests or network health checks
                  exist in this frontend build.
                </p>
                {selectedActivity.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No activity recorded for this demo source.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedActivity.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[11px] font-bold text-[#111827]">
                              {event.summary}
                            </p>
                            <AdminStatusPill
                              tone={
                                event.status === "success"
                                  ? "green"
                                  : event.status === "failed"
                                    ? "red"
                                    : "slate"
                              }
                            >
                              {adminFormatStatus(event.status)}
                            </AdminStatusPill>
                          </div>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(event.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          Type: {adminFormatStatus(event.type)}
                          {event.actor ? ` · Actor: ${event.actor}` : ""}
                        </p>
                        {event.safeError ? (
                          <p className="mt-1 text-[10px] text-[#B91C1C]">
                            Safe error: {event.safeError}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Admin audit history (Admin-only)">
                {selectedAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin audit entries recorded for this source yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {adminFormatStatus(entry.action)}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        {entry.note ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Internal note: {entry.note}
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

          {drawerTab === "notes" ? (
            <>
              <AdminSection title="Add internal source note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in the shared demo state and never
                  appear in the customer application or directory export.
                </p>
                <textarea
                  rows={3}
                  value={internalNote}
                  onChange={(event) => setInternalNote(event.target.value)}
                  placeholder="Internal source operational note"
                  aria-label="Internal source note"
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
              <AdminSection title="Internal notes (Admin-only)">
                {selectedSource.notes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal source notes recorded yet.
                  </p>
                ) : (
                  selectedSource.notes.map((entry) => (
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
        open={Boolean(confirmMode && (confirmMode === "add" || selectedSource))}
        title={
          confirmMode === "add"
            ? "Add demo source configuration"
            : confirmMode === "edit"
              ? "Edit source configuration (demo)"
              : confirmMode === "disable"
                ? "Disable demo source"
                : "Enable demo source"
        }
        description={
          confirmMode === "add"
            ? "Creates a demo directory record with integration and operational status Not connected. No real provider integration, credentials or agreement is established."
            : confirmMode === "edit"
              ? "Update non-secret demo configuration fields only. Credentials, secrets and live integration state are not editable."
              : confirmMode === "disable"
                ? "Disables this demo source configuration. Historical observations and provenance are preserved. Customer discovery does not currently perform source-level selection, so no customer workflow is changed; no live provider connection is touched."
                : "Marks this demo source enabled and eligible again for demo source selection where supported. No real provider connection, credential or network health check is established."
        }
        confirmLabel={
          confirmMode === "add"
            ? "Add demo source"
            : confirmMode === "edit"
              ? "Save configuration"
              : confirmMode === "disable"
                ? "Disable source"
                : "Enable source"
        }
        tone={confirmMode === "disable" ? "danger" : "primary"}
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "add" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Source name *
              </label>
              <input
                value={newSourceDraft.name}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    name: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Provider *
              </label>
              <input
                value={newSourceDraft.provider}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    provider: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Category *
                </label>
                <select
                  value={newSourceDraft.category}
                  onChange={(event) =>
                    setNewSourceDraft({
                      ...newSourceDraft,
                      category: event.target.value as PlatformSourceCategory,
                    })
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_SOURCE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Source type *
                </label>
                <select
                  value={newSourceDraft.sourceType}
                  onChange={(event) =>
                    setNewSourceDraft({
                      ...newSourceDraft,
                      sourceType: event.target.value as SourceType,
                    })
                  }
                  className={adminSelectClass}
                >
                  {SOURCE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {PLATFORM_SOURCE_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Description *
              </label>
              <textarea
                rows={2}
                value={newSourceDraft.description}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    description: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Information supplied * (comma separated)
              </label>
              <input
                value={newSourceDraft.informationSupplied}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    informationSupplied: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Coverage (comma separated)
              </label>
              <input
                value={newSourceDraft.coverageCountries}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    coverageCountries: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Restrictions / usage rules (comma separated)
              </label>
              <input
                value={newSourceDraft.restrictions}
                onChange={(event) =>
                  setNewSourceDraft({
                    ...newSourceDraft,
                    restrictions: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}

        {confirmMode === "edit" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Description *
              </label>
              <textarea
                rows={3}
                value={editDraft.description}
                onChange={(event) =>
                  setEditDraft({ ...editDraft, description: event.target.value })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Information supplied * (comma separated)
              </label>
              <input
                value={editDraft.informationSupplied}
                onChange={(event) =>
                  setEditDraft({
                    ...editDraft,
                    informationSupplied: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Coverage (comma separated)
              </label>
              <input
                value={editDraft.coverageCountries}
                onChange={(event) =>
                  setEditDraft({
                    ...editDraft,
                    coverageCountries: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Restrictions / usage rules (comma separated)
              </label>
              <input
                value={editDraft.restrictions}
                onChange={(event) =>
                  setEditDraft({
                    ...editDraft,
                    restrictions: event.target.value,
                  })
                }
                className={adminInputClass}
              />
            </div>
            <p className="text-[10px] text-[#94A3B8]">
              Provider, source type, integration status and credentials are not
              editable in this demo.
            </p>
          </>
        ) : null}

        {confirmMode === "disable" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Disable reason *
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for disabling this demo source"
                className={adminInputClass}
              />
            </div>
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
          </>
        ) : null}

        {confirmMode === "enable" ? (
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

        {errorMessage && confirmMode ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}
