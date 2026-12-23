"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import type {
  Contact,
  Lead,
  Organisation,
} from "@/lib/intelligence-types";
import type { Conversation } from "@/lib/conversation-types";
import {
  formatOpportunityValue,
  OPPORTUNITY_STAGE_STYLES,
  OPPORTUNITY_STATUS_STYLES,
  opportunityStageLabel,
  opportunityStatusLabel,
} from "@/lib/opportunity-display";
import {
  OPPORTUNITY_STAGE_OPTIONS,
  OPPORTUNITY_STATUS_OPTIONS,
  formatOpportunityLabel,
  type Opportunity,
  type OpportunityHistoryEvent,
  type OpportunityStage,
  type OpportunityStatus,
} from "@/lib/opportunity-types";
import {
  canCloseOpportunities,
  canManageOpportunities,
  canQualifyOpportunities,
  canReadConversations,
  canReadOpportunities,
} from "@/lib/permissions";
import OpportunityDetailPanel, {
  type OpportunityEditPayload,
} from "./OpportunityDetailPanel";

interface OpportunitiesManagerProps {
  focusOpportunityId?: string | null;
}

type Feedback = { kind: "success" | "error"; message: string } | null;
const LIMIT = 50;

function isActiveOpportunity(opportunity: Opportunity): boolean {
  return opportunity.status === "open" || opportunity.status === "qualified";
}

function existingIdFromError(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const details = error.details;
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const record = details as Record<string, unknown>;
    const direct = record.existing_id;
    if (typeof direct === "string" && direct) return direct;
    const nested = record.detail;
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const nestedId = (nested as Record<string, unknown>).existing_id;
      if (typeof nestedId === "string" && nestedId) return nestedId;
    }
  }
  const match = error.message.match(/\(([^()\s]{4,})\)/);
  return match?.[1] ?? null;
}

export default function OpportunitiesManager({
  focusOpportunityId,
}: OpportunitiesManagerProps = {}) {
  const {
    api,
    workspace: activeWorkspace,
    isLoading: workspaceLoading,
  } = useWorkspace();
  const router = useRouter();
  const searchParams = useSearchParams();
  const createTitleId = useId();

  const role = activeWorkspace?.role;
  const canRead = canReadOpportunities(role);
  const canManage = canManageOpportunities(role);
  const canQualify = canQualifyOpportunities(role);
  const canClose = canCloseOpportunities(role);
  const canReadConv = canReadConversations(role);
  const queryFocusId =
    focusOpportunityId ?? searchParams.get("opportunity") ?? null;

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [total, setTotal] = useState(0);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OpportunityStatus | "">("");
  const [stageFilter, setStageFilter] = useState<OpportunityStage | "">("");
  const [offset, setOffset] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(
    queryFocusId
  );
  const [detailFallback, setDetailFallback] = useState<Opportunity | null>(
    null
  );
  const [detailFallbackState, setDetailFallbackState] = useState<
    "idle" | "loading" | "error"
  >("idle");

  const [history, setHistory] = useState<OpportunityHistoryEvent[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newLeadId, setNewLeadId] = useState("");
  const [newOrgId, setNewOrgId] = useState("");
  const [newContactId, setNewContactId] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newCurrency, setNewCurrency] = useState("USD");
  const [newConfirmQualified, setNewConfirmQualified] = useState(false);
  const [newQualificationReason, setNewQualificationReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createExistingId, setCreateExistingId] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (queryFocusId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedId(queryFocusId);
    }
  }, [queryFocusId]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!createOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        setCreateOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [createOpen, submitting]);

  const loadData = useCallback(async () => {
    if (!activeWorkspace || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const base = `/workspaces/${activeWorkspace.id}`;
      const params = new URLSearchParams({
        limit: String(LIMIT),
        offset: String(offset),
      });
      if (statusFilter) params.set("status", statusFilter);
      if (stageFilter) params.set("stage", stageFilter);
      if (search) params.set("search", search);

      const results = await Promise.allSettled([
        api.getWithMeta<Opportunity[]>(
          `${base}/opportunities?${params.toString()}`
        ),
        api.get<Lead[]>(`${base}/leads?limit=200`),
        api.get<Organisation[]>(`${base}/organisations?limit=200`),
        api.get<Contact[]>(`${base}/contacts?limit=200`),
        canReadConv
          ? api.get<Conversation[]>(`${base}/conversations?limit=200`)
          : Promise.resolve([] as Conversation[]),
      ]);
      const listResult = results[0];
      if (listResult.status === "rejected") throw listResult.reason;

      const listResponse = listResult.value;
      setOpportunities(listResponse.data);
      const headerTotal = listResponse.headers.get("X-Total-Count");
      setTotal(
        headerTotal !== null ? Number(headerTotal) : listResponse.data.length
      );
      setLeads(results[1].status === "fulfilled" ? results[1].value : []);
      setOrganisations(
        results[2].status === "fulfilled" ? results[2].value : []
      );
      setContacts(results[3].status === "fulfilled" ? results[3].value : []);
      setConversations(
        results[4].status === "fulfilled" ? results[4].value : []
      );
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setError(
          "You do not have permission to view workspace opportunities."
        );
      } else {
        setError(formatApiError(loadError, "Unable to load opportunities."));
      }
    } finally {
      setLoading(false);
    }
  }, [
    activeWorkspace,
    api,
    canRead,
    canReadConv,
    offset,
    search,
    stageFilter,
    statusFilter,
  ]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const selectedOpp = selectedId
    ? opportunities.find((item) => item.id === selectedId) ??
      (detailFallback?.id === selectedId ? detailFallback : null)
    : null;
  const selectedOppId = selectedOpp?.id ?? null;

  useEffect(() => {
    if (!selectedId || !activeWorkspace || !canRead) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDetailFallback(null);
      setDetailFallbackState("idle");
      return;
    }
    if (opportunities.some((item) => item.id === selectedId)) {
      setDetailFallback(null);
      setDetailFallbackState("idle");
      return;
    }
    let cancelled = false;
    setDetailFallback(null);
    setDetailFallbackState("loading");
    void api
      .get<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${encodeURIComponent(
          selectedId
        )}`
      )
      .then((opportunity) => {
        if (cancelled) return;
        setDetailFallback(opportunity);
        setDetailFallbackState("idle");
      })
      .catch(() => {
        if (cancelled) return;
        setDetailFallbackState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace, api, canRead, opportunities, selectedId]);

  const loadHistory = useCallback(
    async (opportunityId: string) => {
      if (!activeWorkspace || !canRead) return;
      setHistoryLoading(true);
      try {
        const events = await api.get<OpportunityHistoryEvent[]>(
          `/workspaces/${activeWorkspace.id}/opportunities/${encodeURIComponent(
            opportunityId
          )}/history`
        );
        setHistory(events);
      } catch {
        setHistory([]);
      } finally {
        setHistoryLoading(false);
      }
    },
    [activeWorkspace, api, canRead]
  );

  useEffect(() => {
    if (!selectedOppId || !activeWorkspace || !canRead) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHistory([]);
      setHistoryLoading(false);
      return;
    }
    setHistory([]);
    void loadHistory(selectedOppId);
  }, [activeWorkspace, canRead, loadHistory, selectedOppId]);

  const selectOpportunity = (opportunityId: string | null) => {
    setSelectedId(opportunityId);
    setActionError(null);
    const params = new URLSearchParams(searchParams.toString());
    if (opportunityId) params.set("opportunity", opportunityId);
    else params.delete("opportunity");
    const query = params.toString();
    router.replace(query ? `/opportunities?${query}` : "/opportunities", {
      scroll: false,
    });
  };

  const replaceOpportunity = (updated: Opportunity) => {
    setOpportunities((previous) =>
      previous.some((item) => item.id === updated.id)
        ? previous.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...previous]
    );
    setDetailFallback((previous) =>
      previous?.id === updated.id ? updated : previous
    );
    void loadHistory(updated.id);
  };

  const runAction = async (
    suffix: string,
    body: Record<string, unknown>,
    success: string
  ): Promise<boolean> => {
    if (!activeWorkspace || !selectedOpp) return false;
    setActionBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${encodeURIComponent(
          selectedOpp.id
        )}/${suffix}`,
        body
      );
      replaceOpportunity(updated);
      setFeedback({ kind: "success", message: success });
      return true;
    } catch (actionFailure) {
      setActionError(
        formatApiError(actionFailure, "The opportunity action failed.")
      );
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleEdit = async (
    payload: OpportunityEditPayload
  ): Promise<boolean> => {
    if (!activeWorkspace || !selectedOpp) return false;
    setActionBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await api.patch<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${encodeURIComponent(
          selectedOpp.id
        )}`,
        payload
      );
      replaceOpportunity(updated);
      setFeedback({ kind: "success", message: "Opportunity details updated." });
      return true;
    } catch (editFailure) {
      setActionError(
        formatApiError(editFailure, "Unable to update opportunity details.")
      );
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const resetCreateForm = () => {
    setNewTitle("");
    setNewDescription("");
    setNewLeadId("");
    setNewOrgId("");
    setNewContactId("");
    setNewValue("");
    setNewCurrency("USD");
    setNewConfirmQualified(false);
    setNewQualificationReason("");
    setCreateError(null);
    setCreateExistingId(null);
  };

  const openCreateDialog = () => {
    resetCreateForm();
    setCreateOpen(true);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeWorkspace || submitting) return;
    const title = newTitle.trim();
    if (!title) {
      setCreateError("Opportunity title is required.");
      return;
    }
    if (!newLeadId && !newOrgId && !newContactId) {
      setCreateError(
        "Link a lead, organisation or contact. To create from a conversation, open that conversation and use Convert to opportunity."
      );
      return;
    }
    if (newConfirmQualified && newQualificationReason.trim().length < 3) {
      setCreateError(
        "Enter a qualification reason of at least 3 characters."
      );
      return;
    }
    const value = newValue.trim();
    let currency: string | null = null;
    if (value) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setCreateError("Estimated value must be a non-negative number.");
        return;
      }
      currency = newCurrency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        setCreateError("Currency must be a 3-letter code when value is set.");
        return;
      }
    }
    setSubmitting(true);
    setCreateError(null);
    setCreateExistingId(null);
    try {
      const created = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities`,
        {
          title,
          description: newDescription.trim() || null,
          workspace_lead_id: newLeadId || null,
          organisation_id: newOrgId || null,
          contact_id: newContactId || null,
          estimated_value: value || null,
          currency,
          confirm_qualified: newConfirmQualified,
          qualification_reason: newConfirmQualified
            ? newQualificationReason.trim()
            : null,
        }
      );
      setOpportunities((previous) => [created, ...previous]);
      setTotal((previous) => previous + 1);
      setCreateOpen(false);
      resetCreateForm();
      selectOpportunity(created.id);
      setFeedback({ kind: "success", message: "Opportunity created." });
    } catch (createFailure) {
      const message = formatApiError(
        createFailure,
        "Unable to create opportunity."
      );
      setCreateError(message);
      if (
        createFailure instanceof ApiError &&
        (createFailure.code === "opportunity_duplicate" ||
          createFailure.status === 409)
      ) {
        let found = existingIdFromError(createFailure);
        if (!found) {
          try {
            const list = await api.get<Opportunity[]>(
              `/workspaces/${activeWorkspace.id}/opportunities?limit=200`
            );
            found =
              list.find(
                (item) =>
                  isActiveOpportunity(item) &&
                  ((newLeadId && item.workspace_lead_id === newLeadId) ||
                    (newOrgId && item.organisation_id === newOrgId) ||
                    (newContactId && item.contact_id === newContactId))
              )?.id ?? null;
          } catch {
            found = null;
          }
        }
        setCreateExistingId(found);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setStatusFilter("");
    setStageFilter("");
    setOffset(0);
  };

  const hasFilters = Boolean(search || statusFilter || stageFilter);
  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + opportunities.length, total);
  const page = Math.floor(offset / LIMIT) + 1;
  const pageCount = Math.max(1, Math.ceil(total / LIMIT));

  if (workspaceLoading) {
    return (
      <div className="space-y-3">
        <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-56 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-xs text-on-surface-variant">
        Select or create a workspace to manage opportunities.
      </div>
    );
  }

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-error/25 bg-error-container/30 p-5 text-xs text-on-error-container">
        Your role ({formatOpportunityLabel(role ?? "viewer")}) does not have
        permission to view opportunities.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-3 right-3 z-50 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-sm ${
            feedback.kind === "success"
              ? "bg-inverse-surface text-inverse-on-surface"
              : "bg-error-container text-on-error-container"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <section
        className={`rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 ${
          selectedId ? "hidden lg:block" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
              Opportunities
            </p>
            <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
              Track qualified interest and outcomes
            </h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
              Human-confirmed opportunities with recorded values, progression
              stages and win, loss or disqualification evidence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50"
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  loading ? "animate-spin" : ""
                }`}
                aria-hidden="true"
              >
                refresh
              </span>
              Refresh
            </button>
            {canManage ? (
              <button
                type="button"
                onClick={openCreateDialog}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary hover:bg-primary-container"
              >
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  add
                </span>
                New opportunity
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Search
            <div className="relative mt-1">
              <span
                className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[17px] text-outline"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                maxLength={200}
                placeholder="Search opportunity titles"
                className="min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest pl-9 pr-3 text-xs text-on-surface outline-hidden focus:border-primary"
              />
            </div>
          </label>
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Status
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as OpportunityStatus | ""
                );
                setOffset(0);
              }}
              className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
            >
              <option value="">All statuses</option>
              {OPPORTUNITY_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Stage
            <select
              value={stageFilter}
              onChange={(event) => {
                setStageFilter(event.target.value as OpportunityStage | "");
                setOffset(0);
              }}
              className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
            >
              <option value="">All stages</option>
              {OPPORTUNITY_STAGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-10 w-full rounded-xl border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-low sm:w-auto"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
          >
            Retry
          </button>
        </section>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <section
          aria-label="Opportunity list"
          className={`min-w-0 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3 sm:p-4 ${
            selectedId ? "hidden lg:block" : ""
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-extrabold text-on-surface">
                Opportunities
              </h2>
              <p className="text-[10px] text-on-surface-variant">
                {total} in this view
              </p>
            </div>
            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
              Page {page} / {pageCount}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2" aria-label="Loading opportunities">
              {[0, 1, 2].map((value) => (
                <div
                  key={value}
                  className="h-28 animate-pulse rounded-2xl bg-surface-container-low"
                />
              ))}
            </div>
          ) : opportunities.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-low/50 p-6 text-center">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                track_changes
              </span>
              <p className="mt-2 text-xs font-bold text-on-surface">
                {hasFilters
                  ? "No opportunities match"
                  : "No opportunities yet"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                {hasFilters
                  ? "Try clearing the search, status or stage filter."
                  : "Create an opportunity from a qualified lead or conversation, or add one here."}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-9 rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-3 text-[11px] font-semibold text-on-surface"
                  >
                    Clear filters
                  </button>
                ) : canManage ? (
                  <button
                    type="button"
                    onClick={openCreateDialog}
                    className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
                  >
                    New opportunity
                  </button>
                ) : null}
                {!hasFilters ? (
                  <Link
                    href="/conversations"
                    className="inline-flex min-h-9 items-center rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-3 text-[11px] font-semibold text-on-surface"
                  >
                    Review conversations
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {opportunities.map((opportunity) => {
                const selected = selectedId === opportunity.id;
                const organisation = organisations.find(
                  (item) => item.id === opportunity.organisation_id
                );
                const contact = contacts.find(
                  (item) => item.id === opportunity.contact_id
                );
                const valueLabel = formatOpportunityValue(opportunity);
                return (
                  <button
                    key={opportunity.id}
                    type="button"
                    onClick={() => selectOpportunity(opportunity.id)}
                    aria-current={selected ? "true" : undefined}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                      selected
                        ? "border-primary/45 bg-primary-fixed/25"
                        : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 min-w-0 break-words text-xs font-bold leading-snug text-on-surface">
                        {opportunity.title}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${OPPORTUNITY_STATUS_STYLES[opportunity.status]}`}
                      >
                        {opportunityStatusLabel(opportunity.status)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-on-surface-variant">
                      {[organisation?.name, contact?.full_name]
                        .filter(Boolean)
                        .join(" | ") || "No linked organisation or contact"}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${OPPORTUNITY_STAGE_STYLES[opportunity.stage]}`}
                      >
                        {opportunityStageLabel(opportunity.stage)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          valueLabel
                            ? "bg-surface-container text-on-surface"
                            : "bg-surface-container text-on-surface-variant"
                        }`}
                      >
                        {valueLabel ?? "No value recorded"}
                      </span>
                    </div>
                    {(opportunity.source_conversation_id ||
                      opportunity.workspace_lead_id) ? (
                      <p className="mt-2 text-[10px] font-semibold text-on-surface-variant">
                        {opportunity.source_conversation_id
                          ? "From conversation"
                          : "From lead"}
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 px-1 pt-3 text-[10px] text-on-surface-variant">
            <span>
              Showing {showingFrom}-{showingTo} of {total}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset(Math.max(0, offset - LIMIT))}
                className="min-h-8 rounded-lg border border-outline-variant/30 px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                {page} / {pageCount}
              </span>
              <button
                type="button"
                disabled={offset + LIMIT >= total || loading}
                onClick={() => setOffset(offset + LIMIT)}
                className="min-h-8 rounded-lg border border-outline-variant/30 px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <section
          aria-label="Opportunity detail"
          className={`min-w-0 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 ${
            selectedId ? "" : "hidden lg:block"
          }`}
        >
          {!selectedId ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-low/40 p-8 text-center">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                track_changes
              </span>
              <p className="mt-2 text-sm font-bold text-on-surface">
                Select an opportunity
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-on-surface-variant">
                Inspect recorded value, source relationships, qualification
                evidence and progression actions.
              </p>
            </div>
          ) : selectedOpp ? (
            <OpportunityDetailPanel
              key={selectedOpp.id}
              opportunity={selectedOpp}
              canManage={canManage}
              canQualify={canQualify}
              canClose={canClose}
              organisations={organisations}
              contacts={contacts}
              leads={leads}
              conversations={conversations}
              history={history}
              historyLoading={historyLoading}
              actionBusy={actionBusy}
              actionError={actionError}
              onBack={() => selectOpportunity(null)}
              onEdit={handleEdit}
              onStageChange={(stage) =>
                runAction(
                  "stage",
                  { stage },
                  `Stage updated to ${opportunityStageLabel(stage)}.`
                )
              }
              onQualify={(reason) =>
                runAction(
                  "qualify",
                  { qualification_reason: reason },
                  "Opportunity qualification confirmed."
                )
              }
              onClose={(action, reason) =>
                runAction(
                  action,
                  { outcome_reason: reason },
                  action === "won"
                    ? "Opportunity marked won."
                    : action === "lost"
                      ? "Opportunity marked lost."
                      : "Opportunity disqualified."
                )
              }
              onReopen={(reason, stage) =>
                runAction(
                  "reopen",
                  { reason, stage },
                  "Opportunity reopened."
                )
              }
            />
          ) : detailFallbackState === "error" ? (
            <div
              role="alert"
              className="rounded-2xl border border-error/25 bg-error-container/20 p-5 text-xs text-on-error-container"
            >
              <p className="font-bold">Opportunity could not be loaded</p>
              <p className="mt-1 leading-relaxed">
                This opportunity may have been removed or the link may be
                invalid.
              </p>
              <button
                type="button"
                onClick={() => selectOpportunity(null)}
                className="mt-3 min-h-9 rounded-xl bg-primary px-3 text-[11px] font-semibold text-on-primary"
              >
                Back to opportunities
              </button>
            </div>
          ) : (
            <div className="space-y-3" aria-label="Loading opportunity detail">
              <div className="h-20 animate-pulse rounded-2xl bg-surface-container-low" />
              <div className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
              <div className="h-24 animate-pulse rounded-2xl bg-surface-container-low" />
            </div>
          )}
        </section>
      </div>

      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-on-surface/50 p-3 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleCreate}
            role="dialog"
            aria-modal="true"
            aria-labelledby={createTitleId}
            className="max-h-[90vh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id={createTitleId}
                  className="text-sm font-extrabold text-on-surface"
                >
                  Create commercial opportunity
                </h3>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  Link at least one lead, organisation or contact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                disabled={submitting}
                aria-label="Close create opportunity dialog"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-outline hover:bg-surface-container-low hover:text-on-surface disabled:opacity-50"
              >
                <span
                  className="material-symbols-outlined text-[18px]"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>

            {createError ? (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-error/25 bg-error-container/30 p-2.5 text-[11px] text-on-error-container"
              >
                <p>{createError}</p>
                {createExistingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateOpen(false);
                      resetCreateForm();
                      selectOpportunity(createExistingId);
                    }}
                    className="font-bold underline"
                  >
                    Open existing opportunity -&gt;
                  </button>
                ) : null}
              </div>
            ) : null}

            <label className="block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                Opportunity title *
              </span>
              <input
                type="text"
                required
                maxLength={300}
                value={newTitle}
                disabled={submitting}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder="e.g. Q2 RevOps advisory sprint"
                className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-xs text-on-surface outline-hidden focus:border-primary"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                  Workspace lead
                </span>
                <select
                  value={newLeadId}
                  disabled={submitting}
                  onChange={(event) => setNewLeadId(event.target.value)}
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-2.5 text-xs text-on-surface"
                >
                  <option value="">None</option>
                  {leads.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.display_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                  Organisation
                </span>
                <select
                  value={newOrgId}
                  disabled={submitting}
                  onChange={(event) => setNewOrgId(event.target.value)}
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-2.5 text-xs text-on-surface"
                >
                  <option value="">None</option>
                  {organisations.map((organisation) => (
                    <option key={organisation.id} value={organisation.id}>
                      {organisation.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block sm:col-span-1">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                  Contact
                </span>
                <select
                  value={newContactId}
                  disabled={submitting}
                  onChange={(event) => setNewContactId(event.target.value)}
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-2.5 text-xs text-on-surface"
                >
                  <option value="">None</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.full_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                  Estimated value
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newValue}
                  disabled={submitting}
                  onChange={(event) => setNewValue(event.target.value)}
                  placeholder="Not set"
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-xs text-on-surface outline-hidden focus:border-primary"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                  Currency
                </span>
                <input
                  type="text"
                  maxLength={3}
                  value={newCurrency}
                  disabled={submitting || !newValue.trim()}
                  onChange={(event) =>
                    setNewCurrency(event.target.value.toUpperCase())
                  }
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-xs text-on-surface outline-hidden focus:border-primary disabled:opacity-50"
                />
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                Commercial context (optional)
              </span>
              <textarea
                rows={2}
                maxLength={5000}
                value={newDescription}
                disabled={submitting}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="Scope, buyer need or timeline"
                className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low p-2.5 text-xs text-on-surface outline-hidden focus:border-primary"
              />
            </label>

            {canQualify ? (
              <div className="space-y-2 rounded-xl border border-outline-variant/25 bg-surface-container-low p-2.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-on-surface">
                  <input
                    type="checkbox"
                    checked={newConfirmQualified}
                    disabled={submitting}
                    onChange={(event) =>
                      setNewConfirmQualified(event.target.checked)
                    }
                    className="rounded accent-primary"
                  />
                  <span>Confirm as qualified now</span>
                </label>
                {newConfirmQualified ? (
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                      Qualification reason *
                    </span>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={2000}
                      value={newQualificationReason}
                      disabled={submitting}
                      onChange={(event) =>
                        setNewQualificationReason(event.target.value)
                      }
                      placeholder="Human evidence for qualification"
                      className="min-h-9 w-full rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-2.5 text-xs text-on-surface outline-hidden focus:border-primary"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                disabled={submitting}
                className="min-h-9 rounded-xl bg-surface-container px-3 text-xs font-semibold text-on-surface disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-9 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create opportunity"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
