"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@clerk/nextjs";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminActionButton,
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminEmptyState,
  AdminMetricCard,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError, createApiClient } from "@/lib/api";
import {
  FRESHNESS_STATUS_OPTIONS,
  IMPORTABLE_FIELDS,
  LICENCE_STATUS_OPTIONS,
  QUALITY_STATUS_OPTIONS,
  RECORD_STATUS_OPTIONS,
  SOURCE_TYPE_OPTIONS,
  SYNC_FREQUENCY_OPTIONS,
  formatBytes,
  importProgress,
  recordLocation,
  sourceGovernanceWarning,
  statusTone,
} from "@/lib/business-library";
import type {
  BusinessDataSource,
  BusinessLibrarySummary,
  BusinessRecord,
  BusinessRecordDetail,
  BusinessSourceSyncRun,
  ImportBatch,
  ImportBatchDetail,
  ProspectSearchActivity,
} from "@/lib/business-library-types";
import { formatApiError } from "@/lib/display";

const BASE = "/admin/business-data-library";

const TABS = [
  { key: "overview", label: "Overview", icon: "monitoring" },
  { key: "records", label: "Records", icon: "table_rows" },
  { key: "imports", label: "Upload & Import", icon: "upload_file" },
  { key: "sources", label: "Approved Sources", icon: "verified_user" },
  { key: "sync", label: "Sync History", icon: "sync" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

interface FilterDraft {
  search: string;
  country: string;
  city: string;
  region: string;
  industry: string;
  business_category: string;
  business_status: string;
  source_id: string;
  freshness_status: string;
  quality_status: string;
  record_status: string;
  import_batch_id: string;
}

const emptyFilters: FilterDraft = {
  search: "",
  country: "",
  city: "",
  region: "",
  industry: "",
  business_category: "",
  business_status: "",
  source_id: "",
  freshness_status: "",
  quality_status: "",
  record_status: "",
  import_batch_id: "",
};

interface SourceDraft {
  name: string;
  provider: string;
  source_type: string;
  source_website: string;
  collection_method: string;
  licence_status: string;
  commercial_use_allowed: boolean;
  permitted_use: string;
  restrictions: string;
  allowed_categories: string;
  sync_frequency: string;
  sync_enabled: boolean;
  responsible_admin_email: string;
  licence_reference: string;
  attribution_requirements: string;
  retention_requirements: string;
  rate_limit_notes: string;
  description: string;
  connector_key: string;
}

const emptySourceDraft: SourceDraft = {
  name: "",
  provider: "",
  source_type: "manual",
  source_website: "",
  collection_method: "file_import",
  licence_status: "pending_review",
  commercial_use_allowed: false,
  permitted_use: "",
  restrictions: "",
  allowed_categories: "",
  sync_frequency: "manual",
  sync_enabled: false,
  responsible_admin_email: "",
  licence_reference: "",
  attribution_requirements: "",
  retention_requirements: "",
  rate_limit_notes: "",
  description: "",
  connector_key: "",
};

interface RecordDraft {
  business_name: string;
  trading_name: string;
  website_url: string;
  business_email: string;
  phone: string;
  country: string;
  region: string;
  city: string;
  address: string;
  industry: string;
  business_category: string;
  description: string;
  registration_number: string;
  registration_jurisdiction: string;
  lei: string;
  business_status: string;
  quality_status: string;
  record_status: string;
  is_prospecting_allowed: boolean;
  exclusion_reason: string;
}

function queryString(values: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      params.set(key, String(value).trim());
    }
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

function recordToDraft(record: BusinessRecordDetail): RecordDraft {
  return {
    business_name: record.business_name ?? "",
    trading_name: record.trading_name ?? "",
    website_url: record.website_url ?? "",
    business_email: record.business_email ?? "",
    phone: record.phone ?? "",
    country: record.country ?? "",
    region: record.region ?? "",
    city: record.city ?? "",
    address: record.address ?? "",
    industry: record.industry ?? "",
    business_category: record.business_category ?? "",
    description: record.description ?? "",
    registration_number: record.registration_number ?? "",
    registration_jurisdiction: record.registration_jurisdiction ?? "",
    lei: record.lei ?? "",
    business_status: record.business_status ?? "",
    quality_status: record.quality_status ?? "unverified",
    record_status: record.record_status ?? "active",
    is_prospecting_allowed: record.is_prospecting_allowed,
    exclusion_reason: record.exclusion_reason ?? "",
  };
}

function sourceToDraft(source: BusinessDataSource): SourceDraft {
  return {
    name: source.name,
    provider: source.provider ?? "",
    source_type: source.source_type,
    source_website: source.source_website ?? "",
    collection_method: source.collection_method,
    licence_status: source.licence_status,
    commercial_use_allowed: source.commercial_use_allowed,
    permitted_use: source.permitted_use ?? "",
    restrictions: source.restrictions ?? "",
    allowed_categories: source.allowed_categories.join(", "),
    sync_frequency: source.sync_frequency,
    sync_enabled: source.sync_enabled,
    responsible_admin_email: source.responsible_admin_email ?? "",
    licence_reference: source.licence_reference ?? "",
    attribution_requirements: source.attribution_requirements ?? "",
    retention_requirements: source.retention_requirements ?? "",
    rate_limit_notes: source.rate_limit_notes ?? "",
    description: source.description ?? "",
    connector_key: source.connector_key ?? "",
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export default function BusinessDataLibrary() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const { isDemoMode } = useWorkspace();
  const api = useMemo(() => createApiClient(getToken), [getToken]);

  const [tab, setTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [summary, setSummary] = useState<BusinessLibrarySummary | null>(null);
  const [imports, setImports] = useState<ImportBatch[]>([]);
  const [sources, setSources] = useState<BusinessDataSource[]>([]);
  const [syncRuns, setSyncRuns] = useState<BusinessSourceSyncRun[]>([]);
  const [searchActivity, setSearchActivity] = useState<ProspectSearchActivity | null>(null);
  const [records, setRecords] = useState<BusinessRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);

  const [filterDraft, setFilterDraft] = useState<FilterDraft>(emptyFilters);
  const [filters, setFilters] = useState<FilterDraft>(emptyFilters);
  const [recordOffset, setRecordOffset] = useState(0);
  const pageSize = 25;

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [recordDetail, setRecordDetail] = useState<BusinessRecordDetail | null>(null);
  const [recordDraft, setRecordDraft] = useState<RecordDraft | null>(null);
  const [recordBusy, setRecordBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<
    | null
    | {
        kind: "exclude" | "delete" | "reactivate";
        title: string;
        description: string;
        confirmLabel: string;
      }
  >(null);
  const [recordReason, setRecordReason] = useState("");

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [batchDetail, setBatchDetail] = useState<ImportBatchDetail | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [mappingDraft, setMappingDraft] = useState<Record<string, string>>({});
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDatasetName, setUploadDatasetName] = useState("");
  const [uploadSourceId, setUploadSourceId] = useState("");

  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [sourceDraft, setSourceDraft] = useState<SourceDraft>(emptySourceDraft);
  const [sourceBusy, setSourceBusy] = useState(false);

  const handleFailure = useCallback((error: unknown, fallback: string) => {
    if (error instanceof ApiError && error.status === 403) {
      setAccessDenied(true);
      setErrorMessage(
        "Platform administrator access required. Add the verified signed-in email to PLATFORM_ADMIN_EMAILS on the backend."
      );
      return;
    }
    setErrorMessage(formatApiError(error, fallback));
  }, []);

  const loadRecords = useCallback(
    async (offset = recordOffset) => {
      if (!isLoaded || !isSignedIn) return;
      const query = queryString({
        ...filters,
        limit: pageSize,
        offset,
      });
      try {
        const response = await api.getWithMeta<BusinessRecord[]>(`${BASE}/records${query}`);
        setRecords(response.data ?? []);
        const totalHeader = response.headers.get("X-Total-Count");
        setRecordsTotal(totalHeader ? Number(totalHeader) : (response.data ?? []).length);
        setAccessDenied(false);
      } catch (error) {
        handleFailure(error, "Unable to load business records.");
      }
    },
    [api, filters, handleFailure, isLoaded, isSignedIn, recordOffset]
  );

  const loadReferenceData = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const [summaryResult, importsResult, sourcesResult, syncResult, searchResult] =
        await Promise.allSettled([
          api.get<BusinessLibrarySummary>(`${BASE}/summary`),
          api.get<ImportBatch[]>(`${BASE}/imports?limit=50`),
          api.get<BusinessDataSource[]>(`${BASE}/sources`),
          api.get<BusinessSourceSyncRun[]>(`${BASE}/sync-runs?limit=50`),
          api.get<ProspectSearchActivity>(`${BASE}/search-activity?limit=8`),
        ]);
      const all = [summaryResult, importsResult, sourcesResult, syncResult, searchResult];
      const rejected = all.find(
        (result): result is PromiseRejectedResult => result.status === "rejected"
      );
      if (rejected) {
        handleFailure(rejected.reason, "Unable to load Business Data Library.");
      } else {
        setAccessDenied(false);
      }
      if (summaryResult.status === "fulfilled") setSummary(summaryResult.value);
      if (importsResult.status === "fulfilled") setImports(importsResult.value ?? []);
      if (sourcesResult.status === "fulfilled") setSources(sourcesResult.value ?? []);
      if (syncResult.status === "fulfilled") setSyncRuns(syncResult.value ?? []);
      if (searchResult.status === "fulfilled") setSearchActivity(searchResult.value);
      await loadRecords(recordOffset);
    } finally {
      setLoading(false);
    }
  }, [api, handleFailure, isLoaded, isSignedIn, loadRecords, recordOffset]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadReferenceData();
  }, [loadReferenceData]);

  const openRecord = useCallback(
    async (organisationId: string) => {
      setSelectedRecordId(organisationId);
      setRecordDetail(null);
      setRecordDraft(null);
      setRecordReason("");
      try {
        const detail = await api.get<BusinessRecordDetail>(`${BASE}/records/${organisationId}`);
        setRecordDetail(detail);
        setRecordDraft(recordToDraft(detail));
      } catch (error) {
        handleFailure(error, "Unable to load record detail.");
      }
    },
    [api, handleFailure]
  );

  const refreshRecord = useCallback(async () => {
    if (!selectedRecordId) return;
    const detail = await api.get<BusinessRecordDetail>(
      `${BASE}/records/${selectedRecordId}`
    );
    setRecordDetail(detail);
    setRecordDraft(recordToDraft(detail));
    await loadRecords();
  }, [api, loadRecords, selectedRecordId]);

  const saveRecord = async () => {
    if (!selectedRecordId || !recordDraft) return;
    setRecordBusy(true);
    try {
      const payload = {
        business_name: recordDraft.business_name.trim() || null,
        trading_name: nullable(recordDraft.trading_name),
        website_url: nullable(recordDraft.website_url),
        business_email: nullable(recordDraft.business_email),
        phone: nullable(recordDraft.phone),
        country: nullable(recordDraft.country),
        region: nullable(recordDraft.region),
        city: nullable(recordDraft.city),
        address: nullable(recordDraft.address),
        industry: nullable(recordDraft.industry),
        business_category: nullable(recordDraft.business_category),
        description: nullable(recordDraft.description),
        registration_number: nullable(recordDraft.registration_number),
        registration_jurisdiction: nullable(recordDraft.registration_jurisdiction),
        lei: nullable(recordDraft.lei),
        business_status: nullable(recordDraft.business_status),
        quality_status: recordDraft.quality_status,
        record_status: recordDraft.record_status,
        is_prospecting_allowed: recordDraft.is_prospecting_allowed,
        exclusion_reason: nullable(recordDraft.exclusion_reason),
      };
      const detail = await api.patch<BusinessRecordDetail>(
        `${BASE}/records/${selectedRecordId}`,
        payload
      );
      setRecordDetail(detail);
      setRecordDraft(recordToDraft(detail));
      setToast("Record corrections saved with an audit event.");
      await Promise.all([loadRecords(), refreshSummaryOnly()]);
    } catch (error) {
      handleFailure(error, "Unable to save record corrections.");
    } finally {
      setRecordBusy(false);
    }
  };

  const refreshSummaryOnly = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const next = await api.get<BusinessLibrarySummary>(`${BASE}/summary`);
      setSummary(next);
    } catch (error) {
      handleFailure(error, "Unable to refresh summary.");
    }
  }, [api, handleFailure, isLoaded, isSignedIn]);

  const executeRecordAction = async () => {
    if (!confirmState || !selectedRecordId) return;
    setRecordBusy(true);
    const reasonQuery = queryString({ reason: recordReason });
    try {
      if (confirmState.kind === "exclude") {
        await api.post<BusinessRecordDetail>(
          `${BASE}/records/${selectedRecordId}/exclude${reasonQuery}`
        );
        setToast("Record excluded from customer prospecting.");
      } else if (confirmState.kind === "reactivate") {
        await api.post<BusinessRecordDetail>(
          `${BASE}/records/${selectedRecordId}/reactivate`
        );
        setToast("Record reactivated. Prospecting follows the source licence rules.");
      } else {
        await api.delete<BusinessRecordDetail>(
          `${BASE}/records/${selectedRecordId}${reasonQuery}`
        );
        setToast("Record soft-deleted and excluded from prospecting.");
      }
      setConfirmState(null);
      setRecordReason("");
      await Promise.all([refreshRecord(), loadRecords(), refreshSummaryOnly()]);
    } catch (error) {
      handleFailure(error, "Unable to update record status.");
    } finally {
      setRecordBusy(false);
    }
  };

  const openBatch = useCallback(
    async (batchId: string) => {
      setSelectedBatchId(batchId);
      setBatchBusy(true);
      try {
        const detail = await api.get<ImportBatchDetail>(`${BASE}/imports/${batchId}`);
        setBatchDetail(detail);
        setMappingDraft(
          Object.keys(detail.column_mapping ?? {}).length > 0
            ? detail.column_mapping
            : (detail.preview_data?.suggested_mapping ?? {})
        );
      } catch (error) {
        handleFailure(error, "Unable to load import batch.");
      } finally {
        setBatchBusy(false);
      }
    },
    [api, handleFailure]
  );

  useEffect(() => {
    if (!selectedBatchId || !batchDetail) return;
    if (batchDetail.status !== "importing" && batchDetail.status !== "validating") return;
    const timer = window.setTimeout(() => {
      void openBatch(selectedBatchId);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [batchDetail, openBatch, selectedBatchId]);

  const uploadImport = async () => {
    if (!uploadFile) {
      setErrorMessage("Choose a .csv or .xlsx file to upload.");
      return;
    }
    if (!uploadDatasetName.trim()) {
      setErrorMessage("Enter a dataset name.");
      return;
    }
    setBatchBusy(true);
    setErrorMessage(null);
    try {
      const query = queryString({
        dataset_name: uploadDatasetName,
        filename: uploadFile.name,
        source_id: uploadSourceId || undefined,
      });
      const batch = await api.postRaw<ImportBatch>(
        `${BASE}/imports/upload${query}`,
        uploadFile,
        uploadFile.type || "application/octet-stream"
      );
      setToast(`Uploaded ${batch.original_filename} to persistent import storage.`);
      setUploadFile(null);
      setUploadDatasetName("");
      setImports((current) => [batch, ...current.filter((item) => item.id !== batch.id)]);
      await openBatch(batch.id);
      await refreshSummaryOnly();
      setTab("imports");
    } catch (error) {
      handleFailure(error, "Upload failed.");
    } finally {
      setBatchBusy(false);
    }
  };

  const saveMapping = async () => {
    if (!selectedBatchId) return;
    setBatchBusy(true);
    try {
      const cleaned = Object.fromEntries(
        Object.entries(mappingDraft).filter(([, value]) => Boolean(value))
      );
      await api.put<ImportBatch>(`${BASE}/imports/${selectedBatchId}/mapping`, {
        source_id: batchDetail?.source_id ?? (uploadSourceId || null),
        dataset_name: batchDetail?.dataset_name,
        column_mapping: cleaned,
        options: batchDetail?.options ?? {},
      });
      setToast("Column mapping saved.");
      await openBatch(selectedBatchId);
    } catch (error) {
      handleFailure(error, "Unable to save column mapping.");
    } finally {
      setBatchBusy(false);
    }
  };

  const runBatchAction = async (action: "validate" | "confirm" | "retry") => {
    if (!selectedBatchId) return;
    setBatchBusy(true);
    try {
      const batch = await api.post<ImportBatch>(
        `${BASE}/imports/${selectedBatchId}/${action}`
      );
      setToast(
        action === "validate"
          ? "Validation complete. Review import preview before confirming."
          : action === "confirm"
            ? batch.status === "failed"
              ? batch.error_summary ?? "Import confirmed, but background queue failed."
              : "Import confirmed and queued for background processing."
            : batch.status === "failed"
              ? batch.error_summary ?? "Retry could not be queued."
              : "Retry queued for background processing."
      );
      await openBatch(selectedBatchId);
      await Promise.all([loadRecords(), refreshReferenceOnly()]);
    } catch (error) {
      handleFailure(error, "Import action failed.");
    } finally {
      setBatchBusy(false);
    }
  };

  const refreshReferenceOnly = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const [summaryNext, importsNext, syncNext] = await Promise.all([
        api.get<BusinessLibrarySummary>(`${BASE}/summary`),
        api.get<ImportBatch[]>(`${BASE}/imports?limit=50`),
        api.get<BusinessSourceSyncRun[]>(`${BASE}/sync-runs?limit=50`),
      ]);
      setSummary(summaryNext);
      setImports(importsNext ?? []);
      setSyncRuns(syncNext ?? []);
    } catch (error) {
      handleFailure(error, "Unable to refresh library data.");
    }
  }, [api, handleFailure, isLoaded, isSignedIn]);

  const submitSource = async () => {
    if (!sourceDraft.name.trim()) {
      setErrorMessage("Source name is required.");
      return;
    }
    setSourceBusy(true);
    setErrorMessage(null);
    try {
      const payload = {
        name: sourceDraft.name.trim(),
        provider: nullable(sourceDraft.provider),
        source_type: sourceDraft.source_type,
        source_website: nullable(sourceDraft.source_website),
        collection_method: sourceDraft.collection_method,
        licence_status: sourceDraft.licence_status,
        commercial_use_allowed: sourceDraft.commercial_use_allowed,
        permitted_use: nullable(sourceDraft.permitted_use),
        restrictions: nullable(sourceDraft.restrictions),
        allowed_categories: sourceDraft.allowed_categories
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        sync_frequency: sourceDraft.sync_frequency,
        sync_enabled: sourceDraft.sync_enabled,
        responsible_admin_email: nullable(sourceDraft.responsible_admin_email),
        licence_reference: nullable(sourceDraft.licence_reference),
        attribution_requirements: nullable(sourceDraft.attribution_requirements),
        retention_requirements: nullable(sourceDraft.retention_requirements),
        rate_limit_notes: nullable(sourceDraft.rate_limit_notes),
        description: nullable(sourceDraft.description),
        connector_key: nullable(sourceDraft.connector_key),
      };
      if (editingSourceId) {
        await api.patch<BusinessDataSource>(`${BASE}/sources/${editingSourceId}`, payload);
        setToast("Approved-source governance updated.");
      } else {
        await api.post<BusinessDataSource>(`${BASE}/sources`, payload);
        setToast("Approved source configured.");
      }
      setEditingSourceId(null);
      setSourceDraft(emptySourceDraft);
      await refreshReferenceOnly();
    } catch (error) {
      handleFailure(error, "Unable to save source configuration.");
    } finally {
      setSourceBusy(false);
    }
  };

  const sourceAction = async (source: BusinessDataSource, action: "pause" | "resume" | "sync") => {
    setSourceBusy(true);
    try {
      if (action === "pause" || action === "resume") {
        await api.post<BusinessDataSource>(`${BASE}/sources/${source.id}/${action}`);
        setToast(action === "pause" ? "Source sync paused." : "Source sync resumed.");
      } else {
        const run = await api.post<BusinessSourceSyncRun>(`${BASE}/sources/${source.id}/sync`);
        setToast(
          run.error_summary ??
            `Sync run recorded with status ${adminFormatStatus(run.status)}.`
        );
      }
      await refreshReferenceOnly();
    } catch (error) {
      handleFailure(error, "Unable to complete source action.");
    } finally {
      setSourceBusy(false);
    }
  };

  const startEditSource = (source: BusinessDataSource) => {
    setEditingSourceId(source.id);
    setSourceDraft(sourceToDraft(source));
    setTab("sources");
  };

  const applyFilters = () => {
    setRecordOffset(0);
    setFilters(filterDraft);
    setTab("records");
  };

  const clearFilters = () => {
    setRecordOffset(0);
    setFilterDraft(emptyFilters);
    setFilters(emptyFilters);
  };

  const page = Math.floor(recordOffset / pageSize) + 1;
  const pageCount = Math.max(1, Math.ceil(recordsTotal / pageSize));
  const canQueryBackend = isLoaded && isSignedIn && !accessDenied;
  const activeSourceName = useMemo(() => {
    const map = new Map(sources.map((source) => [source.id, source.name]));
    return (id: string | null) => (id ? (map.get(id) ?? "Unknown source") : "Unassigned");
  }, [sources]);

  return (
    <AdminShell
      title="Business Data Library"
      subtitle="Central Admin business records, imports, provenance and approved-source governance"
      allowAuthenticatedBackend
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#111827]">Business Data Library</h2>
              <AdminStatusPill tone={canQueryBackend ? "indigo" : "slate"}>
                {isDemoMode && !isSignedIn ? "Backend auth required" : "Persistent backend"}
              </AdminStatusPill>
            </div>
            <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-[#64748B]">
              Central records are stored in PostgreSQL with source provenance, licence snapshots,
              retention and exclusion controls. Imports are processed from private backend
              storage by Celery workers. Similar names are never auto-merged; reliable
              identifiers drive matching and uncertain rows go to manual review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/super-admin/data-sources"
              className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40"
            >
              Legacy demo Platform Intelligence
            </Link>
            <button
              type="button"
              disabled={!canQueryBackend || loading}
              onClick={() => void loadReferenceData()}
              className="rounded-lg border border-[#4F46E5] bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              {loading ? "Refreshing..." : "Refresh library"}
            </button>
          </div>
        </div>

        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}
        {errorMessage ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#B91C1C]">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold hover:bg-white/60 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {!isLoaded ? (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center text-xs font-semibold text-[#64748B]">
            Checking administrator session...
          </div>
        ) : !isSignedIn || accessDenied ? (
          <div className="rounded-2xl border border-amber-200 bg-white p-6 sm:p-8">
            <div className="mx-auto max-w-2xl text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
              </div>
              <h3 className="mt-3 text-base font-bold text-[#111827]">
                Persistent Admin API requires a verified platform administrator
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#64748B]">
                {isDemoMode && !isSignedIn
                  ? "The surrounding Admin console is in simulated demo mode. This module intentionally does not simulate uploads, validation, deduplication or sync results. Sign in with Clerk as an administrator whose verified email is listed in PLATFORM_ADMIN_EMAILS."
                  : errorMessage ??
                    "Your Clerk session is valid, but the backend rejected platform-admin access. Ask the operator to add your verified email to PLATFORM_ADMIN_EMAILS."}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Link
                  href="/admin/login"
                  className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-bold text-white hover:bg-[#4338CA]"
                >
                  Admin Login
                </Link>
              </div>
              <div className="mt-5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4 text-left text-[11px] leading-relaxed text-[#475569]">
                <p className="font-bold text-[#111827]">Backend configuration required</p>
                <p className="mt-1">
                  Enable Clerk verification on the backend, list one or more verified admin
                  emails in <code>PLATFORM_ADMIN_EMAILS</code>, and configure PostgreSQL,
                  Redis and a Celery worker. The Admin API fails closed when the allowlist
                  is empty.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E5E7EB] bg-white p-1.5">
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                    tab === item.key
                      ? "bg-[#4F46E5] text-white"
                      : "text-[#475569] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>

            {tab === "overview" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <AdminMetricCard
                    label="Central records"
                    value={(summary?.total_records ?? 0).toLocaleString()}
                    tone="indigo"
                    hint={`${summary?.import_records ?? 0} created from imports`}
                  />
                  <AdminMetricCard
                    label="Needs review"
                    value={(summary?.needs_review ?? 0).toLocaleString()}
                    tone={(summary?.needs_review ?? 0) > 0 ? "amber" : "green"}
                    hint="Possible duplicates and review warnings"
                  />
                  <AdminMetricCard
                    label="Import batches"
                    value={(summary?.total_import_batches ?? 0).toLocaleString()}
                    tone={(summary?.failed_imports ?? 0) > 0 ? "red" : "indigo"}
                    hint={`${summary?.failed_imports ?? 0} failed`}
                  />
                  <AdminMetricCard
                    label="Active sources"
                    value={(summary?.active_sources ?? 0).toLocaleString()}
                    tone="green"
                    hint={`${sources.filter((source) => source.licence_status === "approved" && source.commercial_use_allowed).length} approved for commercial use`}
                  />
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <AdminSection title="Library readiness">
                    <div className="space-y-2">
                      <AdminDetailRow
                        label="Updated in last 30 days"
                        value={(summary?.updated_recently ?? 0).toLocaleString()}
                        unavailable="0"
                      />
                      <AdminDetailRow
                        label="Integration / connector records"
                        value={(summary?.integration_records ?? 0).toLocaleString()}
                        unavailable="0"
                      />
                      <AdminDetailRow
                        label="Last successful update"
                        value={adminFormatDateTime(summary?.last_successful_update)}
                      />
                      <AdminDetailRow
                        label="Upload size limit"
                        value="50 MB per file (server config)"
                      />
                      <AdminDetailRow
                        label="Accepted formats"
                        value="CSV (UTF-8) and Excel .xlsx"
                      />
                    </div>
                  </AdminSection>
                  <AdminSection title="Governance rules enforced">
                    <ul className="space-y-2 text-[11px] leading-relaxed text-[#475569]">
                      <li className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                        <strong className="text-[#111827]">Provenance is retained.</strong> Each
                        contribution records source, batch, collection time, contributed fields
                        and a licence snapshot.
                      </li>
                      <li className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                        <strong className="text-[#111827]">No implicit directory redistribution.</strong>{" "}
                        Synchronisation can only be enabled for an approved source with
                        commercial use permitted. Sources without a configured connector record
                        an honest unavailable run instead of simulated success.
                      </li>
                      <li className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                        <strong className="text-[#111827]">No name-only auto-merge.</strong> Strong
                        matches use source record IDs, LEI, registration number plus
                        jurisdiction, or website domain. Same normalised name and location is
                        stored separately as possible duplicate for manual review.
                      </li>
                    </ul>
                  </AdminSection>
                </div>
                <AdminSection title="Customer discovery searches (Admin monitoring)">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Searches (30d)</p>
                      <p className="mt-1 text-base font-bold text-[#111827]">
                        {(searchActivity?.total_searches_30d ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Last 24h</p>
                      <p className="mt-1 text-base font-bold text-[#111827]">
                        {(searchActivity?.searches_24h ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Avg duration</p>
                      <p className="mt-1 text-base font-bold text-[#111827]">
                        {searchActivity?.average_duration_ms != null
                          ? `${Math.round(searchActivity.average_duration_ms)} ms`
                          : "Not available"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">Library matches</p>
                      <p className="mt-1 text-base font-bold text-[#111827]">
                        {(searchActivity?.library_result_total_30d ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                      <p className="text-[9px] font-bold uppercase text-[#64748B]">External matches</p>
                      <p className="mt-1 text-base font-bold text-[#111827]">
                        {(searchActivity?.external_result_total_30d ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  {(searchActivity?.recent ?? []).length === 0 ? (
                    <p className="mt-3 text-[11px] text-[#64748B]">
                      No customer discovery searches recorded yet. Each search
                      stores workspace-scoped filters, library/external counts,
                      duration and source failures for monitoring.
                    </p>
                  ) : (
                    <div className="mt-3 max-h-52 overflow-auto rounded-lg border border-[#E5E7EB]">
                      <table className="w-full min-w-[720px] text-left text-[10px]">
                        <thead className="sticky top-0 bg-[#F8FAFC] text-[#64748B]">
                          <tr>
                            <th className="px-2 py-1.5">When</th>
                            <th className="px-2 py-1.5">Workspace</th>
                            <th className="px-2 py-1.5">Filters</th>
                            <th className="px-2 py-1.5">Library / external / returned</th>
                            <th className="px-2 py-1.5">Duration</th>
                            <th className="px-2 py-1.5">Failures</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(searchActivity?.recent ?? []).map((entry) => (
                            <tr key={entry.id} className="border-t border-[#F1F5F9]">
                              <td className="px-2 py-1.5 text-[#64748B]">
                                {adminFormatDateTime(entry.searched_at)}
                              </td>
                              <td className="px-2 py-1.5 font-semibold text-[#111827]">
                                {entry.workspace_name ?? entry.workspace_id}
                              </td>
                              <td className="max-w-[260px] truncate px-2 py-1.5 text-[#475569]">
                                {Object.entries(entry.request_filters)
                                  .filter(([, value]) => value !== null && value !== "" && value !== true)
                                  .map(([key, value]) => `${key}=${String(value)}`)
                                  .join("; ") || "Saved preferences"}
                              </td>
                              <td className="px-2 py-1.5 text-[#475569]">
                                {entry.library_result_count} / {entry.external_result_count} /{" "}
                                {entry.returned_count}
                              </td>
                              <td className="px-2 py-1.5 text-[#475569]">
                                {entry.search_duration_ms} ms
                              </td>
                              <td className="px-2 py-1.5 text-[#B91C1C]">
                                {entry.source_failures.map((failure) => failure.error).join("; ") || "None"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </AdminSection>
              </div>
            ) : null}

            {tab === "records" ? (
              <div className="space-y-4">
                <AdminSection
                  title="Search & filters"
                  action={
                    <div className="flex gap-1.5">
                      <AdminActionButton onClick={clearFilters}>Clear</AdminActionButton>
                      <AdminActionButton tone="primary" onClick={applyFilters}>
                        Apply filters
                      </AdminActionButton>
                    </div>
                  }
                >
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      className={adminInputClass}
                      placeholder="Search name, domain, email, city..."
                      value={filterDraft.search}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, search: event.target.value }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="Country (e.g. GB)"
                      maxLength={2}
                      value={filterDraft.country}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, country: event.target.value }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="City"
                      value={filterDraft.city}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, city: event.target.value }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="Region / state"
                      value={filterDraft.region}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, region: event.target.value }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="Industry"
                      value={filterDraft.industry}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, industry: event.target.value }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="Business category"
                      value={filterDraft.business_category}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          business_category: event.target.value,
                        }))
                      }
                    />
                    <input
                      className={adminInputClass}
                      placeholder="Business status (e.g. ACTIVE)"
                      value={filterDraft.business_status}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          business_status: event.target.value,
                        }))
                      }
                    />
                    <select
                      className={adminSelectClass}
                      value={filterDraft.source_id}
                      onChange={(event) =>
                        setFilterDraft((current) => ({ ...current, source_id: event.target.value }))
                      }
                    >
                      <option value="">All sources</option>
                      {sources.map((source) => (
                        <option key={source.id} value={source.id}>
                          {source.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className={adminSelectClass}
                      value={filterDraft.freshness_status}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          freshness_status: event.target.value,
                        }))
                      }
                    >
                      <option value="">Any freshness</option>
                      {FRESHNESS_STATUS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {adminFormatStatus(value)}
                        </option>
                      ))}
                    </select>
                    <select
                      className={adminSelectClass}
                      value={filterDraft.quality_status}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          quality_status: event.target.value,
                        }))
                      }
                    >
                      <option value="">Any quality</option>
                      {QUALITY_STATUS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {adminFormatStatus(value)}
                        </option>
                      ))}
                    </select>
                    <select
                      className={adminSelectClass}
                      value={filterDraft.record_status}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          record_status: event.target.value,
                        }))
                      }
                    >
                      <option value="">Any record status</option>
                      {RECORD_STATUS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {adminFormatStatus(value)}
                        </option>
                      ))}
                    </select>
                    <select
                      className={adminSelectClass}
                      value={filterDraft.import_batch_id}
                      onChange={(event) =>
                        setFilterDraft((current) => ({
                          ...current,
                          import_batch_id: event.target.value,
                        }))
                      }
                    >
                      <option value="">Any import batch</option>
                      {imports.map((batch) => (
                        <option key={batch.id} value={batch.id}>
                          {batch.dataset_name} ({batch.original_filename})
                        </option>
                      ))}
                    </select>
                  </div>
                </AdminSection>

                <AdminSection
                  title={`Central records (${recordsTotal.toLocaleString()})`}
                  action={
                    <AdminActionButton onClick={() => void loadRecords(recordOffset)}>
                      Refresh
                    </AdminActionButton>
                  }
                >
                  {records.length === 0 ? (
                    <AdminEmptyState
                      icon="database"
                      title="No business records match"
                      description="Upload a CSV or XLSX dataset in Upload & Import, or clear filters."
                      onClear={clearFilters}
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[900px] text-left text-[11px]">
                        <thead className="border-b border-[#E5E7EB] text-[10px] uppercase tracking-wider text-[#64748B]">
                          <tr>
                            <th className="py-2 pr-3">Business</th>
                            <th className="py-2 pr-3">Location</th>
                            <th className="py-2 pr-3">Industry / category</th>
                            <th className="py-2 pr-3">Source</th>
                            <th className="py-2 pr-3">Quality</th>
                            <th className="py-2 pr-3">Freshness</th>
                            <th className="py-2 pr-3">Status</th>
                            <th className="py-2 pr-3">Prospecting</th>
                          </tr>
                        </thead>
                        <tbody>
                          {records.map((record) => (
                            <tr
                              key={record.id}
                              onClick={() => void openRecord(record.id)}
                              className="cursor-pointer border-b border-[#F1F5F9] hover:bg-[#F8FAFC]"
                            >
                              <td className="py-2.5 pr-3">
                                <p className="font-bold text-[#111827]">{record.business_name}</p>
                                <p className="text-[10px] text-[#94A3B8]">
                                  {record.website_url ?? record.business_email ?? record.id}
                                </p>
                              </td>
                              <td className="py-2.5 pr-3 text-[#475569]">
                                {recordLocation(record)}
                              </td>
                              <td className="py-2.5 pr-3 text-[#475569]">
                                {[record.industry, record.business_category]
                                  .filter(Boolean)
                                  .join(" / ") || "Not supplied"}
                              </td>
                              <td className="py-2.5 pr-3 text-[#475569]">
                                {record.source_name ?? activeSourceName(record.source_id)}
                              </td>
                              <td className="py-2.5 pr-3">
                                <AdminStatusPill tone={statusTone(record.quality_status)}>
                                  {adminFormatStatus(record.quality_status)}
                                </AdminStatusPill>
                              </td>
                              <td className="py-2.5 pr-3">
                                <AdminStatusPill tone={statusTone(record.freshness_status)}>
                                  {adminFormatStatus(record.freshness_status)}
                                </AdminStatusPill>
                              </td>
                              <td className="py-2.5 pr-3">
                                <AdminStatusPill tone={statusTone(record.record_status)}>
                                  {adminFormatStatus(record.record_status)}
                                </AdminStatusPill>
                              </td>
                              <td className="py-2.5 pr-3">
                                <AdminStatusPill
                                  tone={record.is_prospecting_allowed ? "green" : "slate"}
                                >
                                  {record.is_prospecting_allowed ? "Allowed" : "Blocked"}
                                </AdminStatusPill>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-[11px] text-[#64748B]">
                      Showing {recordsTotal ? recordOffset + 1 : 0}-
                      {Math.min(recordOffset + pageSize, recordsTotal)} of {recordsTotal}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => {
                          const next = Math.max(0, recordOffset - pageSize);
                          setRecordOffset(next);
                          void loadRecords(next);
                        }}
                        className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <span className="text-[11px] font-semibold text-[#475569]">
                        Page {page} of {pageCount}
                      </span>
                      <button
                        type="button"
                        disabled={page >= pageCount}
                        onClick={() => {
                          const next = recordOffset + pageSize;
                          setRecordOffset(next);
                          void loadRecords(next);
                        }}
                        className="rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </AdminSection>
              </div>
            ) : null}

            {tab === "imports" ? (
              <div className="space-y-4">
                <AdminSection title="Upload dataset">
                  <div className="grid gap-3 lg:grid-cols-4 lg:items-end">
                    <label className="block lg:col-span-2">
                      <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        Dataset name
                      </span>
                      <input
                        className={adminInputClass}
                        value={uploadDatasetName}
                        onChange={(event) => setUploadDatasetName(event.target.value)}
                        placeholder="e.g. UK design studios - licensed export 2026-12"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        Governing source
                      </span>
                      <select
                        className={adminSelectClass}
                        value={uploadSourceId}
                        onChange={(event) => setUploadSourceId(event.target.value)}
                      >
                        <option value="">Select approved/configured source</option>
                        {sources.map((source) => (
                          <option key={source.id} value={source.id}>
                            {source.name} ({adminFormatStatus(source.licence_status)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        CSV or XLSX file
                      </span>
                      <input
                        type="file"
                        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                        className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-[11px] text-[#111827]"
                      />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-[#64748B]">
                      Files are stored privately on the backend; upload alone never creates
                      records. Map columns, validate, review preview and confirm to queue processing.
                    </p>
                    <button
                      type="button"
                      disabled={batchBusy}
                      onClick={() => void uploadImport()}
                      className="rounded-lg bg-[#4F46E5] px-4 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] disabled:opacity-40 cursor-pointer"
                    >
                      {batchBusy ? "Working..." : "Upload for preview"}
                    </button>
                  </div>
                </AdminSection>

                <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
                  <AdminSection title="Import batches">
                    {imports.length === 0 ? (
                      <AdminEmptyState
                        icon="upload_file"
                        title="No imports yet"
                        description="Upload a CSV or XLSX file to start a persistent import batch."
                      />
                    ) : (
                      <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                        {imports.map((batch) => (
                          <button
                            key={batch.id}
                            type="button"
                            onClick={() => void openBatch(batch.id)}
                            className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                              selectedBatchId === batch.id
                                ? "border-[#4F46E5] bg-indigo-50/50"
                                : "border-[#E5E7EB] hover:bg-[#F8FAFC]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#111827]">
                                  {batch.dataset_name}
                                </p>
                                <p className="truncate text-[10px] text-[#64748B]">
                                  {batch.original_filename} - {formatBytes(batch.file_size_bytes)}
                                </p>
                              </div>
                              <AdminStatusPill tone={statusTone(batch.status)}>
                                {adminFormatStatus(batch.status)}
                              </AdminStatusPill>
                            </div>
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E5E7EB]">
                              <div
                                className="h-full rounded-full bg-[#4F46E5]"
                                style={{ width: `${importProgress(batch)}%` }}
                              />
                            </div>
                            <p className="mt-1.5 text-[10px] text-[#64748B]">
                              {batch.total_rows} rows - {batch.new_count} new,{" "}
                              {batch.updated_count} updated, {batch.duplicate_count} review
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </AdminSection>

                  <div className="space-y-4">
                    {!batchDetail ? (
                      <AdminSection title="Import workspace">
                        <AdminEmptyState
                          icon="table_view"
                          title="Select an import batch"
                          description="Open a batch to preview columns, map fields, validate and confirm processing."
                        />
                      </AdminSection>
                    ) : (
                      <>
                        <AdminSection
                          title={`Batch: ${batchDetail.dataset_name}`}
                          action={
                            <div className="flex flex-wrap gap-1.5">
                              <AdminActionButton onClick={() => void openBatch(batchDetail.id)}>
                                Refresh
                              </AdminActionButton>
                              <AdminActionButton
                                tone="primary"
                                disabled={batchBusy || !["uploaded", "validated"].includes(batchDetail.status)}
                                onClick={() => void saveMapping()}
                              >
                                Save mapping
                              </AdminActionButton>
                              <AdminActionButton
                                tone="primary"
                                disabled={batchBusy || batchDetail.status !== "uploaded"}
                                onClick={() => void runBatchAction("validate")}
                              >
                                Validate
                              </AdminActionButton>
                              <AdminActionButton
                                tone="success"
                                disabled={batchBusy || batchDetail.status !== "validated"}
                                onClick={() => void runBatchAction("confirm")}
                              >
                                Confirm & process
                              </AdminActionButton>
                              <AdminActionButton
                                tone="danger"
                                disabled={batchBusy || batchDetail.status !== "failed"}
                                onClick={() => void runBatchAction("retry")}
                              >
                                Retry failed
                              </AdminActionButton>
                            </div>
                          }
                        >
                          <div className="grid gap-3 md:grid-cols-2">
                            <div>
                              <AdminDetailRow label="Status" value={adminFormatStatus(batchDetail.status)} />
                              <AdminDetailRow
                                label="File"
                                value={`${batchDetail.original_filename} (${batchDetail.file_format.toUpperCase()}, ${formatBytes(batchDetail.file_size_bytes)})`}
                              />
                              <AdminDetailRow
                                label="Governing source"
                                value={activeSourceName(batchDetail.source_id)}
                              />
                              <AdminDetailRow
                                label="SHA-256"
                                value={batchDetail.checksum_sha256 ?? "Not available"}
                              />
                              <AdminDetailRow
                                label="Created"
                                value={adminFormatDateTime(batchDetail.created_at)}
                              />
                              <AdminDetailRow
                                label="Completed"
                                value={adminFormatDateTime(batchDetail.completed_at)}
                              />
                            </div>
                            <div>
                              <AdminDetailRow label="Total rows" value={batchDetail.total_rows} unavailable="0" />
                              <AdminDetailRow
                                label="Processed rows"
                                value={batchDetail.processed_rows}
                                unavailable="0"
                              />
                              <AdminDetailRow
                                label="New / updated"
                                value={`${batchDetail.new_count} / ${batchDetail.updated_count}`}
                                unavailable="0"
                              />
                              <AdminDetailRow
                                label="Needs review / rejected"
                                value={`${batchDetail.needs_review_count} / ${batchDetail.rejected_count}`}
                                unavailable="0"
                              />
                              <AdminDetailRow
                                label="Invalid rows"
                                value={batchDetail.invalid_count}
                                unavailable="0"
                              />
                            </div>
                          </div>
                          {batchDetail.error_summary ? (
                            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[11px] text-[#B91C1C]">
                              {batchDetail.error_summary}
                            </div>
                          ) : null}
                          {batchDetail.status === "importing" ? (
                            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-[11px] text-indigo-800">
                              Background worker is processing this batch. This view refreshes automatically every 4 seconds.
                            </div>
                          ) : null}
                        </AdminSection>

                        <div className="grid gap-4 lg:grid-cols-2">
                          <AdminSection title="File preview">
                            <p className="mb-2 text-[10px] text-[#64748B]">
                              Detected columns: {batchDetail.detected_columns.join(", ") || "None"}
                            </p>
                            <div className="max-h-64 overflow-auto rounded-lg border border-[#E5E7EB]">
                              <table className="w-full min-w-[600px] text-left text-[10px]">
                                <thead className="sticky top-0 bg-[#F8FAFC] text-[#64748B]">
                                  <tr>
                                    {batchDetail.detected_columns.map((column) => (
                                      <th key={column} className="border-b border-[#E5E7EB] px-2 py-1.5 font-bold">
                                        {column}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {(batchDetail.preview_data?.sample_rows ?? []).map((row, index) => (
                                    <tr key={index} className="border-b border-[#F1F5F9]">
                                      {batchDetail.detected_columns.map((column) => (
                                        <td key={column} className="px-2 py-1.5 text-[#475569]">
                                          {String(row[column] ?? "")}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </AdminSection>

                          <AdminSection title="Column mapping">
                            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                              {IMPORTABLE_FIELDS.map((field) => (
                                <div key={field.key} className="grid grid-cols-[150px_1fr] items-center gap-2">
                                  <label className="text-[10px] font-semibold text-[#475569]">
                                    {field.label}
                                    {field.required ? <span className="text-red-600"> *</span> : null}
                                  </label>
                                  <select
                                    className={adminSelectClass}
                                    value={mappingDraft[field.key] ?? ""}
                                    onChange={(event) =>
                                      setMappingDraft((current) => ({
                                        ...current,
                                        [field.key]: event.target.value,
                                      }))
                                    }
                                  >
                                    <option value="">Not mapped</option>
                                    {batchDetail.detected_columns.map((column) => (
                                      <option key={column} value={column}>
                                        {column}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ))}
                            </div>
                          </AdminSection>
                        </div>

                        {Object.keys(batchDetail.validation_summary ?? {}).length > 0 ? (
                          <AdminSection title="Validation & import preview">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                              {[
                                ["Total", batchDetail.validation_summary.total_rows ?? 0],
                                ["Valid", batchDetail.validation_summary.valid_rows ?? 0],
                                ["New", batchDetail.validation_summary.new_preview ?? 0],
                                ["Updated", batchDetail.validation_summary.updated_preview ?? 0],
                                ["Review", batchDetail.validation_summary.needs_review_preview ?? 0],
                                ["Rejected", batchDetail.validation_summary.rejected_rows ?? 0],
                                ["Warnings", batchDetail.validation_summary.warning_count ?? 0],
                              ].map(([label, value]) => (
                                <div key={String(label)} className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5">
                                  <p className="text-[9px] font-bold uppercase text-[#64748B]">{label}</p>
                                  <p className="mt-1 text-base font-bold text-[#111827]">{value}</p>
                                </div>
                              ))}
                            </div>
                            {batchDetail.validation_summary.source_prospecting_allowed === false ? (
                              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                                This source is not approved for commercial prospecting. Imported records remain blocked for customer prospecting.
                              </p>
                            ) : null}
                            <div className="mt-3 grid gap-3 lg:grid-cols-2">
                              <div>
                                <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">
                                  Row preview
                                </p>
                                <div className="max-h-48 overflow-auto rounded-lg border border-[#E5E7EB]">
                                  {(batchDetail.validation_summary.sample_preview ?? []).map((row) => (
                                    <div key={row.row} className="border-b border-[#F1F5F9] p-2 text-[10px] last:border-0">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-[#111827]">
                                          Row {row.row}: {row.business_name ?? "Unnamed"}
                                        </span>
                                        <AdminStatusPill tone={statusTone(row.status)}>
                                          {adminFormatStatus(row.status)}
                                        </AdminStatusPill>
                                      </div>
                                      <p className="mt-0.5 text-[#64748B]">
                                        {[row.city, row.country, row.industry].filter(Boolean).join(", ") || "No location/industry"}
                                      </p>
                                      {row.warnings.length > 0 ? (
                                        <p className="mt-0.5 text-amber-700">{row.warnings.join(" ")}</p>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">
                                  Errors & warnings
                                </p>
                                <div className="max-h-48 overflow-auto rounded-lg border border-[#E5E7EB]">
                                  {(batchDetail.validation_summary.sample_errors ?? []).length === 0 ? (
                                    <p className="p-3 text-[11px] text-emerald-700">
                                      No blocking errors or warnings in this validation pass.
                                    </p>
                                  ) : (
                                    (batchDetail.validation_summary.sample_errors ?? []).map((item, index) => (
                                      <p key={`${item.row}-${index}`} className="border-b border-[#F1F5F9] p-2 text-[10px] text-[#B91C1C] last:border-0">
                                        Row {item.row}: {item.message}
                                      </p>
                                    ))
                                  )}
                                </div>
                              </div>
                            </div>
                          </AdminSection>
                        ) : null}

                        {batchDetail.row_results.length > 0 ? (
                          <AdminSection title="Final row report">
                            <div className="max-h-72 overflow-auto rounded-lg border border-[#E5E7EB]">
                              <table className="w-full min-w-[720px] text-left text-[10px]">
                                <thead className="sticky top-0 bg-[#F8FAFC] text-[#64748B]">
                                  <tr>
                                    <th className="px-2 py-1.5">Row</th>
                                    <th className="px-2 py-1.5">Business</th>
                                    <th className="px-2 py-1.5">Outcome</th>
                                    <th className="px-2 py-1.5">Message</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {batchDetail.row_results.map((row) => (
                                    <tr key={row.id} className="border-t border-[#F1F5F9]">
                                      <td className="px-2 py-1.5 text-[#64748B]">{row.row_number}</td>
                                      <td className="px-2 py-1.5 font-semibold text-[#111827]">
                                        {row.business_name ?? "Unnamed"}
                                      </td>
                                      <td className="px-2 py-1.5">
                                        <AdminStatusPill tone={statusTone(row.status)}>
                                          {adminFormatStatus(row.status)}
                                        </AdminStatusPill>
                                      </td>
                                      <td className="px-2 py-1.5 text-[#475569]">{row.message ?? ""}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </AdminSection>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : null}

            {tab === "sources" ? (
              <div className="space-y-4">
                <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
                  <AdminSection
                    title={editingSourceId ? "Edit approved source" : "Configure approved source"}
                    action={
                      editingSourceId ? (
                        <AdminActionButton
                          onClick={() => {
                            setEditingSourceId(null);
                            setSourceDraft(emptySourceDraft);
                          }}
                        >
                          Cancel edit
                        </AdminActionButton>
                      ) : undefined
                    }
                  >
                    <div className="space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Source name *
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.name}
                            onChange={(event) =>
                              setSourceDraft((current) => ({ ...current, name: event.target.value }))
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Provider
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.provider}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                provider: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Source type
                          </span>
                          <select
                            className={adminSelectClass}
                            value={sourceDraft.source_type}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                source_type: event.target.value,
                              }))
                            }
                          >
                            {SOURCE_TYPE_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Licence status
                          </span>
                          <select
                            className={adminSelectClass}
                            value={sourceDraft.licence_status}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                licence_status: event.target.value,
                              }))
                            }
                          >
                            {LICENCE_STATUS_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Collection method
                          </span>
                          <select
                            className={adminSelectClass}
                            value={sourceDraft.collection_method}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                collection_method: event.target.value,
                              }))
                            }
                          >
                            <option value="file_import">File import</option>
                            <option value="api">API connector</option>
                            <option value="integration">Approved integration</option>
                            <option value="manual">Manual</option>
                          </select>
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Source website / documentation
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.source_website}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                source_website: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Licence reference
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.licence_reference}
                            placeholder="Contract, licence URL or CC0 reference"
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                licence_reference: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Permitted use
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.permitted_use}
                            placeholder="e.g. Internal B2B prospecting, no redistribution"
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                permitted_use: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Restrictions
                          </span>
                          <textarea
                            className={`${adminInputClass} min-h-16`}
                            value={sourceDraft.restrictions}
                            placeholder="Required suppression, attribution and redistribution limits"
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                restrictions: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Allowed categories (comma-separated)
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.allowed_categories}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                allowed_categories: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Sync frequency
                          </span>
                          <select
                            className={adminSelectClass}
                            value={sourceDraft.sync_frequency}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                sync_frequency: event.target.value,
                              }))
                            }
                          >
                            {SYNC_FREQUENCY_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Approved connector key
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.connector_key}
                            placeholder="Only if an approved connector exists"
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                connector_key: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Responsible admin email
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.responsible_admin_email}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                responsible_admin_email: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Attribution requirements
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.attribution_requirements}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                attribution_requirements: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                            Retention requirements
                          </span>
                          <input
                            className={adminInputClass}
                            value={sourceDraft.retention_requirements}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                retention_requirements: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] p-2.5 text-[11px] font-semibold text-[#475569]">
                          <input
                            type="checkbox"
                            checked={sourceDraft.commercial_use_allowed}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                commercial_use_allowed: event.target.checked,
                              }))
                            }
                          />
                          Commercial use allowed
                        </label>
                        <label className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] p-2.5 text-[11px] font-semibold text-[#475569]">
                          <input
                            type="checkbox"
                            checked={sourceDraft.sync_enabled}
                            onChange={(event) =>
                              setSourceDraft((current) => ({
                                ...current,
                                sync_enabled: event.target.checked,
                              }))
                            }
                          />
                          Enable scheduled sync
                        </label>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[10px] leading-relaxed text-amber-900">
                        Do not register an unlicensed directory for redistribution. Enabling sync
                        requires approved licence status and commercial-use permission. This build
                        has no unrestricted scraper and no Yelp/directory redistribution connector.
                      </div>
                      <button
                        type="button"
                        disabled={sourceBusy}
                        onClick={() => void submitSource()}
                        className="w-full rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-bold text-white hover:bg-[#4338CA] disabled:opacity-40 cursor-pointer"
                      >
                        {sourceBusy
                          ? "Saving..."
                          : editingSourceId
                            ? "Save source governance"
                            : "Create approved source"}
                      </button>
                    </div>
                  </AdminSection>

                  <AdminSection
                    title={`Configured sources (${sources.length})`}
                    action={
                      <AdminActionButton onClick={() => void refreshReferenceOnly()}>
                        Refresh
                      </AdminActionButton>
                    }
                  >
                    {sources.length === 0 ? (
                      <AdminEmptyState
                        icon="verified_user"
                        title="No approved sources configured"
                        description="Configure the licence, permitted use and retention rules before importing data."
                      />
                    ) : (
                      <div className="space-y-3">
                        {sources.map((source) => {
                          const warning = sourceGovernanceWarning(source);
                          return (
                            <article
                              key={source.id}
                              className="rounded-xl border border-[#E5E7EB] p-3.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#111827]">{source.name}</p>
                                  <p className="text-[10px] text-[#64748B]">
                                    {source.provider || "No provider"} - {source.source_type} -{" "}
                                    {source.record_count} record(s)
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <AdminStatusPill tone={statusTone(source.licence_status)}>
                                    Licence: {adminFormatStatus(source.licence_status)}
                                  </AdminStatusPill>
                                  <AdminStatusPill
                                    tone={source.commercial_use_allowed ? "green" : "amber"}
                                  >
                                    {source.commercial_use_allowed
                                      ? "Commercial use allowed"
                                      : "No commercial use"}
                                  </AdminStatusPill>
                                  <AdminStatusPill tone={statusTone(source.sync_status)}>
                                    Sync: {adminFormatStatus(source.sync_status)}
                                  </AdminStatusPill>
                                </div>
                              </div>
                              {warning ? (
                                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10px] text-amber-900">
                                  {warning}
                                </p>
                              ) : null}
                              <div className="mt-2 grid gap-x-4 gap-y-1 text-[10px] text-[#475569] sm:grid-cols-2">
                                <p>
                                  <strong>Permitted use:</strong>{" "}
                                  {source.permitted_use || "Not documented"}
                                </p>
                                <p>
                                  <strong>Restrictions:</strong>{" "}
                                  {source.restrictions || "Not documented"}
                                </p>
                                <p>
                                  <strong>Sync:</strong> {source.sync_frequency} /{" "}
                                  {source.sync_enabled ? "enabled" : "disabled"}
                                </p>
                                <p>
                                  <strong>Next scheduled:</strong>{" "}
                                  {adminFormatDateTime(source.next_scheduled_sync_at)}
                                </p>
                                <p>
                                  <strong>Last success:</strong>{" "}
                                  {adminFormatDateTime(source.last_successful_sync_at)}
                                </p>
                                <p>
                                  <strong>Connector:</strong>{" "}
                                  {source.connector_key || "Not mapped"}
                                </p>
                              </div>
                              {source.last_error ? (
                                <p className="mt-2 text-[10px] text-[#B91C1C]">
                                  Last error: {source.last_error}
                                </p>
                              ) : null}
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                <AdminActionButton onClick={() => startEditSource(source)}>
                                  Edit governance
                                </AdminActionButton>
                                <AdminActionButton
                                  disabled={sourceBusy}
                                  onClick={() => void sourceAction(source, "sync")}
                                >
                                  Run manual sync
                                </AdminActionButton>
                                {source.sync_enabled ? (
                                  <AdminActionButton
                                    disabled={sourceBusy}
                                    onClick={() => void sourceAction(source, "pause")}
                                  >
                                    Pause sync
                                  </AdminActionButton>
                                ) : (
                                  <AdminActionButton
                                    disabled={sourceBusy}
                                    onClick={() => void sourceAction(source, "resume")}
                                  >
                                    Resume sync
                                  </AdminActionButton>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </AdminSection>
                </div>
              </div>
            ) : null}

            {tab === "sync" ? (
              <AdminSection
                title={`Sync history (${syncRuns.length})`}
                action={
                  <AdminActionButton onClick={() => void refreshReferenceOnly()}>
                    Refresh
                  </AdminActionButton>
                }
              >
                <p className="mb-3 text-[11px] leading-relaxed text-[#64748B]">
                  Manual and scheduled sync attempts are recorded here with trigger, outcome,
                  counts and errors. A run that reports unavailable means no approved connector
                  is mapped for that source; nothing is simulated as a successful sync.
                </p>
                {syncRuns.length === 0 ? (
                  <AdminEmptyState
                    icon="sync"
                    title="No sync runs recorded"
                    description="Run a manual sync from Approved Sources or configure a schedule."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-[11px]">
                      <thead className="border-b border-[#E5E7EB] text-[10px] uppercase text-[#64748B]">
                        <tr>
                          <th className="py-2 pr-3">Started</th>
                          <th className="py-2 pr-3">Source</th>
                          <th className="py-2 pr-3">Trigger</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 pr-3">Seen / new / updated / rejected</th>
                          <th className="py-2 pr-3">Error / summary</th>
                        </tr>
                      </thead>
                      <tbody>
                        {syncRuns.map((run) => (
                          <tr key={run.id} className="border-b border-[#F1F5F9]">
                            <td className="py-2 pr-3 text-[#475569]">
                              {adminFormatDateTime(run.started_at ?? run.created_at)}
                            </td>
                            <td className="py-2 pr-3 font-semibold text-[#111827]">
                              {activeSourceName(run.source_id)}
                            </td>
                            <td className="py-2 pr-3 text-[#475569]">
                              {adminFormatStatus(run.trigger)}
                            </td>
                            <td className="py-2 pr-3">
                              <AdminStatusPill tone={statusTone(run.status)}>
                                {adminFormatStatus(run.status)}
                              </AdminStatusPill>
                            </td>
                            <td className="py-2 pr-3 text-[#475569]">
                              {run.records_seen} / {run.records_new} / {run.records_updated} /{" "}
                              {run.records_rejected}
                            </td>
                            <td className="py-2 pr-3 text-[#64748B]">
                              {run.error_summary ?? "Completed"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminSection>
            ) : null}
          </>
        )}
      </div>

      {recordDetail && recordDraft ? (
        <AdminDrawer
          title={recordDetail.business_name}
          subtitle={`${recordLocation(recordDetail)} - ${activeSourceName(recordDetail.source_id)}`}
          onClose={() => {
            setSelectedRecordId(null);
            setRecordDetail(null);
            setRecordDraft(null);
          }}
          actions={
            <>
              <AdminActionButton
                disabled={recordBusy}
                onClick={() => void refreshRecord()}
              >
                Refresh
              </AdminActionButton>
              <AdminActionButton
                tone="primary"
                disabled={recordBusy}
                onClick={() => void saveRecord()}
              >
                Save corrections
              </AdminActionButton>
              {recordDetail.record_status === "excluded" ? (
                <AdminActionButton
                  tone="success"
                  disabled={recordBusy}
                  onClick={() =>
                    setConfirmState({
                      kind: "reactivate",
                      title: "Reactivate record?",
                      description:
                        "The record becomes active again. Customer prospecting is still governed by the source licence and commercial-use permission.",
                      confirmLabel: "Reactivate",
                    })
                  }
                >
                  Reactivate
                </AdminActionButton>
              ) : (
                <AdminActionButton
                  tone="danger"
                  disabled={recordBusy}
                  onClick={() =>
                    setConfirmState({
                      kind: "exclude",
                      title: "Exclude record?",
                      description:
                        "The record stays in the library but is blocked from customer prospecting and marked excluded.",
                      confirmLabel: "Exclude",
                    })
                  }
                >
                  Exclude
                </AdminActionButton>
              )}
              <AdminActionButton
                tone="danger"
                disabled={recordBusy}
                onClick={() =>
                  setConfirmState({
                    kind: "delete",
                    title: "Remove from library?",
                    description:
                      "This performs a controlled soft delete and archive of the business record. Audit history and provenance remain.",
                    confirmLabel: "Soft delete",
                  })
                }
              >
                Soft delete
              </AdminActionButton>
            </>
          }
        >
          <AdminSection title="Record fields & corrections">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["business_name", "Business name"],
                ["trading_name", "Trading name"],
                ["website_url", "Website URL"],
                ["business_email", "Business email"],
                ["phone", "Phone"],
                ["country", "Country (ISO alpha-2)"],
                ["region", "Region / state"],
                ["city", "City"],
                ["address", "Address"],
                ["industry", "Industry"],
                ["business_category", "Business category"],
                ["business_status", "Business status"],
                ["registration_number", "Registration number"],
                ["registration_jurisdiction", "Registration jurisdiction"],
                ["lei", "LEI"],
              ].map(([key, label]) => (
                <label key={key} className="block">
                  <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    {label}
                  </span>
                  <input
                    className={adminInputClass}
                    value={recordDraft[key as keyof RecordDraft] as string}
                    onChange={(event) =>
                      setRecordDraft((current) =>
                        current ? { ...current, [key]: event.target.value } : current
                      )
                    }
                  />
                </label>
              ))}
            </div>
            <label className="mt-2 block">
              <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Description
              </span>
              <textarea
                className={`${adminInputClass} min-h-20`}
                value={recordDraft.description}
                onChange={(event) =>
                  setRecordDraft((current) =>
                    current ? { ...current, description: event.target.value } : current
                  )
                }
              />
            </label>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Quality status
                </span>
                <select
                  className={adminSelectClass}
                  value={recordDraft.quality_status}
                  onChange={(event) =>
                    setRecordDraft((current) =>
                      current ? { ...current, quality_status: event.target.value } : current
                    )
                  }
                >
                  {QUALITY_STATUS_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {adminFormatStatus(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Record status
                </span>
                <select
                  className={adminSelectClass}
                  value={recordDraft.record_status}
                  onChange={(event) =>
                    setRecordDraft((current) =>
                      current ? { ...current, record_status: event.target.value } : current
                    )
                  }
                >
                  {RECORD_STATUS_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {adminFormatStatus(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Exclusion reason
                </span>
                <input
                  className={adminInputClass}
                  value={recordDraft.exclusion_reason}
                  onChange={(event) =>
                    setRecordDraft((current) =>
                      current ? { ...current, exclusion_reason: event.target.value } : current
                    )
                  }
                />
              </label>
            </div>
            <label className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-2.5 text-[11px] font-semibold text-[#475569]">
              <input
                type="checkbox"
                checked={recordDraft.is_prospecting_allowed}
                onChange={(event) =>
                  setRecordDraft((current) =>
                    current
                      ? { ...current, is_prospecting_allowed: event.target.checked }
                      : current
                  )
                }
              />
              Allow customer prospecting (still requires approved source and active record)
            </label>
          </AdminSection>

          <AdminSection title="Status & freshness">
            <AdminDetailRow label="Record status" value={adminFormatStatus(recordDetail.record_status)} />
            <AdminDetailRow label="Quality status" value={adminFormatStatus(recordDetail.quality_status)} />
            <AdminDetailRow label="Freshness" value={adminFormatStatus(recordDetail.freshness_status)} />
            <AdminDetailRow
              label="Prospecting"
              value={recordDetail.is_prospecting_allowed ? "Allowed" : "Blocked"}
            />
            <AdminDetailRow
              label="Source collected"
              value={adminFormatDateTime(recordDetail.source_collected_at)}
            />
            <AdminDetailRow
              label="Last synced"
              value={adminFormatDateTime(recordDetail.last_synced_at)}
            />
            <AdminDetailRow
              label="Retention until"
              value={adminFormatDateTime(recordDetail.retention_until)}
            />
            <AdminDetailRow
              label="Source record ID"
              value={recordDetail.source_record_id}
            />
            <AdminDetailRow
              label="Import batch"
              value={recordDetail.created_from_batch_id}
            />
          </AdminSection>

          <AdminSection title={`Provenance (${recordDetail.provenance.length})`}>
            {recordDetail.provenance.length === 0 ? (
              <p className="text-[11px] text-[#64748B]">No provenance contributions recorded.</p>
            ) : (
              <div className="space-y-2">
                {recordDetail.provenance.map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#E5E7EB] p-3 text-[10px] text-[#475569]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#111827]">
                        {item.source_name ?? "Unassigned source"}
                      </span>
                      <AdminStatusPill tone={item.prospecting_allowed ? "green" : "amber"}>
                        {adminFormatStatus(item.contribution_type)} -{" "}
                        {item.prospecting_allowed ? "Prospecting allowed" : "Prospecting blocked"}
                      </AdminStatusPill>
                    </div>
                    <p className="mt-1">
                      Collected: {adminFormatDateTime(item.collected_at)} - Last seen:{" "}
                      {adminFormatDateTime(item.last_seen_at)}
                    </p>
                    <p className="mt-1">
                      Record ID: {item.source_record_id ?? "Not supplied"} - Source URL:{" "}
                      {item.source_url ?? "Not supplied"}
                    </p>
                    <p className="mt-1">
                      Licence snapshot: {JSON.stringify(item.licence_snapshot)}
                    </p>
                    <p className="mt-1">
                      Contributed fields: {Object.keys(item.contributed_fields ?? {}).join(", ") || "None"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </AdminSection>
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel ?? "Confirm"}
        tone={confirmState?.kind === "reactivate" ? "primary" : "danger"}
        confirmDisabled={recordBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void executeRecordAction()}
      >
        {confirmState?.kind !== "reactivate" ? (
          <input
            className={adminInputClass}
            value={recordReason}
            onChange={(event) => setRecordReason(event.target.value)}
            placeholder="Reason recorded in the audit log"
          />
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}


