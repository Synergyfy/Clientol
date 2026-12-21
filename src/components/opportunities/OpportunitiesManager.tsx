"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import {
  ACTIVE_OPPORTUNITY_STAGES,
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
  canReadOpportunities,
} from "@/lib/permissions";

const STATUS_STYLES: Record<OpportunityStatus, string> = {
  open: "bg-primary-fixed/50 text-on-primary-fixed-variant",
  qualified: "bg-secondary-fixed text-on-secondary-fixed-variant",
  won: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  lost: "bg-error-container text-on-error-container",
  disqualified: "bg-surface-container-high text-on-surface-variant",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

interface OpportunitiesManagerProps {
  focusOpportunityId?: string | null;
}

export default function OpportunitiesManager({
  focusOpportunityId,
}: OpportunitiesManagerProps) {
  const { api, workspace: activeWorkspace, isLoading: workspaceLoading } = useWorkspace();
  const role = activeWorkspace?.role;
  const canRead = canReadOpportunities(role);
  const canManage = canManageOpportunities(role);
  const canQualify = canQualifyOpportunities(role);
  const canClose = canCloseOpportunities(role);

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("");
  const [stageFilter, setStageFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(
    focusOpportunityId ?? null
  );
  const [history, setHistory] = useState<OpportunityHistoryEvent[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Create modal state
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

  // Action inputs
  const [qualifyReason, setQualifyReason] = useState("");
  const [outcomeReason, setOutcomeReason] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    if (!activeWorkspace || !canRead) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (stageFilter) params.set("stage", stageFilter);
    if (search.trim()) params.set("search", search.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";

    Promise.all([
      api.get<Opportunity[]>(
        `/workspaces/${activeWorkspace.id}/opportunities${qs}`
      ),
      api
        .get<Lead[]>(`/workspaces/${activeWorkspace.id}/leads?limit=100`)
        .catch(() => [] as Lead[]),
      api
        .get<Organisation[]>(
          `/workspaces/${activeWorkspace.id}/organisations?limit=100`
        )
        .catch(() => [] as Organisation[]),
      api
        .get<Contact[]>(`/workspaces/${activeWorkspace.id}/contacts?limit=100`)
        .catch(() => [] as Contact[]),
    ])
      .then(([oppList, leadList, orgList, contactList]) => {
        if (cancelled) return;
        setOpportunities(oppList);
        setLeads(leadList);
        setOrganisations(orgList);
        setContacts(contactList);
        setSelectedId((prev) => prev ?? (oppList[0]?.id ?? null));
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setError("You do not have permission to view workspace opportunities.");
        } else {
          setError(formatApiError(err, "Unable to load opportunities."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeWorkspace, api, canRead, search, stageFilter, statusFilter]);

  const selectedOpp =
    opportunities.find((item) => item.id === selectedId) ?? null;

  const loadHistory = useCallback(
    async (opportunityId: string) => {
      if (!activeWorkspace || !canRead) return;
      setHistoryLoading(true);
      try {
        const events = await api.get<OpportunityHistoryEvent[]>(
          `/workspaces/${activeWorkspace.id}/opportunities/${opportunityId}/history`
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
    if (!activeWorkspace || !canRead || !selectedOpp) return;
    let cancelled = false;
    api
      .get<OpportunityHistoryEvent[]>(
        `/workspaces/${activeWorkspace.id}/opportunities/${selectedOpp.id}/history`
      )
      .then((events) => {
        if (!cancelled) setHistory(events);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace, api, canRead, selectedOpp]);

  const replaceOpportunity = (updated: Opportunity) => {
    setOpportunities((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    void loadHistory(updated.id);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !newTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities`,
        {
          title: newTitle.trim(),
          description: newDescription.trim() || null,
          workspace_lead_id: newLeadId || null,
          organisation_id: newOrgId || null,
          contact_id: newContactId || null,
          estimated_value: newValue.trim() ? newValue.trim() : null,
          currency: newValue.trim() ? newCurrency.trim().toUpperCase() : null,
          confirm_qualified: newConfirmQualified,
          qualification_reason: newConfirmQualified
            ? newQualificationReason.trim()
            : null,
        }
      );
      setOpportunities((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setCreateOpen(false);
      setNewTitle("");
      setNewDescription("");
      setNewLeadId("");
      setNewOrgId("");
      setNewContactId("");
      setNewValue("");
      setNewConfirmQualified(false);
      setNewQualificationReason("");
      showToast("Opportunity created.");
    } catch (err) {
      setError(formatApiError(err, "Failed to create opportunity."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStageChange = async (nextStage: OpportunityStage) => {
    if (!activeWorkspace || !selectedOpp) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${selectedOpp.id}/stage`,
        { stage: nextStage }
      );
      replaceOpportunity(updated);
      showToast(`Stage updated to ${formatOpportunityLabel(nextStage)}.`);
    } catch (err) {
      setError(formatApiError(err, "Failed to update stage."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleQualify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !selectedOpp || !qualifyReason.trim()) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${selectedOpp.id}/qualify`,
        { qualification_reason: qualifyReason.trim() }
      );
      replaceOpportunity(updated);
      setQualifyReason("");
      showToast("Opportunity qualification confirmed.");
    } catch (err) {
      setError(formatApiError(err, "Failed to confirm qualification."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleCloseAction = async (action: "won" | "lost" | "disqualify") => {
    if (!activeWorkspace || !selectedOpp) return;
    if (outcomeReason.trim().length < 3) {
      setError("Please enter an outcome reason (at least 3 characters).");
      return;
    }
    setActionBusy(true);
    setError(null);
    try {
      const updated = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${selectedOpp.id}/${action}`,
        { outcome_reason: outcomeReason.trim() }
      );
      replaceOpportunity(updated);
      setOutcomeReason("");
      showToast(`Opportunity marked as ${action}.`);
    } catch (err) {
      setError(formatApiError(err, "Failed to close opportunity."));
    } finally {
      setActionBusy(false);
    }
  };

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !selectedOpp || reopenReason.trim().length < 3) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await api.post<Opportunity>(
        `/workspaces/${activeWorkspace.id}/opportunities/${selectedOpp.id}/reopen`,
        {
          reason: reopenReason.trim(),
          stage: "needs_assessment",
        }
      );
      replaceOpportunity(updated);
      setReopenReason("");
      showToast("Opportunity reopened.");
    } catch (err) {
      setError(formatApiError(err, "Failed to reopen opportunity."));
    } finally {
      setActionBusy(false);
    }
  };

  if (workspaceLoading) {
    return (
      <div className="p-6 text-xs text-on-surface-variant">
        Loading workspace...
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <div className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-xs text-on-surface-variant">
        Select or create a workspace to manage opportunities.
      </div>
    );
  }

  if (!canRead) {
    return (
      <div className="rounded-xl border border-error/25 bg-error-container/40 p-6 text-xs text-on-error-container">
        Your role ({formatOpportunityLabel(role ?? "viewer")}) does not have permission to view opportunities.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {toast && (
        <div className="rounded-xl bg-inverse-surface text-inverse-on-surface px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-md">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-primary-fixed-dim hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-error/30 bg-error-container/50 px-4 py-2.5 text-xs text-on-error-container flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="font-bold underline cursor-pointer"
          >
            Close
          </button>
        </div>
      )}

      {/* Header + Filters */}
      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-on-surface">
            Commercial Opportunities
          </h1>
          <p className="text-xs text-on-surface-variant">
            Human-confirmed qualified opportunities and win/loss progression.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search opportunities..."
            className="h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface outline-hidden focus:border-primary"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface outline-hidden"
          >
            <option value="">All Statuses</option>
            {OPPORTUNITY_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter by stage"
            className="h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface outline-hidden"
          >
            <option value="">All Stages</option>
            {OPPORTUNITY_STAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="h-9 px-3.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>New Opportunity</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: List + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 rounded-xl bg-surface-container-lowest border border-outline-variant/25 overflow-hidden">
          {loading ? (
            <div className="p-6 text-xs text-on-surface-variant">
              Loading opportunities...
            </div>
          ) : opportunities.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <span className="material-symbols-outlined text-3xl text-outline">
                track_changes
              </span>
              <p className="text-sm font-bold text-on-surface">
                No opportunities yet
              </p>
              <p className="text-xs text-on-surface-variant">
                Create an opportunity from a qualified lead, a conversation, or using the button above.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/15">
              {opportunities.map((opp) => {
                const org = organisations.find(
                  (o) => o.id === opp.organisation_id
                );
                const contact = contacts.find((c) => c.id === opp.contact_id);
                const active = opp.id === selectedId;
                return (
                  <button
                    key={opp.id}
                    type="button"
                    onClick={() => setSelectedId(opp.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      active
                        ? "bg-primary-fixed/30"
                        : "hover:bg-surface-container-low/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-on-surface">
                        {opp.title}
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          STATUS_STYLES[opp.status]
                        }`}
                      >
                        {formatOpportunityLabel(opp.status)}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 truncate">
                      {[org?.name, contact?.full_name]
                        .filter(Boolean)
                        .join(" · ") || "No linked org/contact"}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-outline mt-1.5">
                      <span>Stage: {formatOpportunityLabel(opp.stage)}</span>
                      {opp.estimated_value && opp.currency ? (
                        <span className="font-semibold text-on-surface">
                          {opp.currency} {Number(opp.estimated_value).toLocaleString()}
                        </span>
                      ) : (
                        <span>Value not set</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7 rounded-xl bg-surface-container-lowest border border-outline-variant/25 p-5 space-y-5">
          {!selectedOpp ? (
            <div className="py-12 text-center text-xs text-on-surface-variant">
              Select an opportunity to inspect details, confirm qualification, or record commercial outcomes.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant/15 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-on-surface">
                      {selectedOpp.title}
                    </h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        STATUS_STYLES[selectedOpp.status]
                      }`}
                    >
                      {formatOpportunityLabel(selectedOpp.status)}
                    </span>
                  </div>
                  {selectedOpp.description && (
                    <p className="text-xs text-on-surface-variant mt-1">
                      {selectedOpp.description}
                    </p>
                  )}
                </div>

                {selectedOpp.estimated_value && selectedOpp.currency && (
                  <div className="px-3 py-1.5 rounded-lg bg-surface-container-low text-right">
                    <span className="text-[10px] text-outline block uppercase font-bold">
                      Estimated Value
                    </span>
                    <span className="text-sm font-bold text-on-surface">
                      {selectedOpp.currency}{" "}
                      {Number(selectedOpp.estimated_value).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {/* Associations */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-surface-container-low space-y-1">
                  <span className="text-[10px] font-bold uppercase text-outline block">
                    Organisation &amp; Contact
                  </span>
                  <p className="font-semibold text-on-surface">
                    {organisations.find(
                      (o) => o.id === selectedOpp.organisation_id
                    )?.name ?? "No organisation"}
                  </p>
                  <p className="text-on-surface-variant">
                    {contacts.find((c) => c.id === selectedOpp.contact_id)
                      ?.full_name ?? "No contact"}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-surface-container-low space-y-1">
                  <span className="text-[10px] font-bold uppercase text-outline block">
                    Source Provenance
                  </span>
                  {selectedOpp.workspace_lead_id ? (
                    <Link
                      href="/leads"
                      className="text-primary font-semibold hover:underline block"
                    >
                      Linked Workspace Lead →
                    </Link>
                  ) : (
                    <p className="text-on-surface-variant">No source lead</p>
                  )}
                  {selectedOpp.source_conversation_id ? (
                    <Link
                      href={`/conversations/${selectedOpp.source_conversation_id}`}
                      className="text-primary font-semibold hover:underline block"
                    >
                      Source Conversation →
                    </Link>
                  ) : (
                    <p className="text-on-surface-variant">No source conversation</p>
                  )}
                </div>
              </div>

              {/* Stage Control */}
              {selectedOpp.status !== "won" &&
                selectedOpp.status !== "lost" &&
                selectedOpp.status !== "disqualified" &&
                canManage && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-outline block">
                      Progression Stage
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ACTIVE_OPPORTUNITY_STAGES.map((st) => (
                        <button
                          key={st.value}
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleStageChange(st.value)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                            selectedOpp.stage === st.value
                              ? "bg-primary text-on-primary border-primary"
                              : "bg-surface-container-low text-on-surface border-outline-variant/25 hover:bg-surface-container"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* Human Qualification Confirmation */}
              {selectedOpp.status === "open" && canQualify && (
                <form
                  onSubmit={handleQualify}
                  className="p-3.5 rounded-xl bg-primary-fixed/30 border border-primary/20 space-y-2.5"
                >
                  <p className="text-xs font-bold text-on-surface">
                    Human Qualification Confirmation
                  </p>
                  <textarea
                    rows={2}
                    required
                    value={qualifyReason}
                    onChange={(e) => setQualifyReason(e.target.value)}
                    placeholder="Record why this prospect is a genuine commercial opportunity..."
                    className="w-full rounded-lg border border-outline-variant/30 bg-surface-container-lowest p-2.5 text-xs outline-hidden focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="h-8 px-3.5 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Confirm Qualified Opportunity
                  </button>
                </form>
              )}

              {selectedOpp.qualification_reason && (
                <div className="p-3 rounded-lg bg-surface-container-low text-xs space-y-1">
                  <span className="text-[10px] font-bold uppercase text-outline block">
                    Qualification Evidence
                  </span>
                  <p className="text-on-surface">
                    {selectedOpp.qualification_reason}
                  </p>
                  <p className="text-[10px] text-outline">
                    Confirmed: {formatDate(selectedOpp.qualified_at)}
                  </p>
                </div>
              )}

              {/* Won / Lost / Disqualify Controls */}
              {(selectedOpp.status === "open" ||
                selectedOpp.status === "qualified") &&
                canClose && (
                  <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2.5">
                    <p className="text-xs font-bold text-on-surface">
                      Record Commercial Outcome
                    </p>
                    <input
                      type="text"
                      value={outcomeReason}
                      onChange={(e) => setOutcomeReason(e.target.value)}
                      placeholder="Outcome reason (required to mark Won, Lost, or Disqualified)..."
                      className="w-full h-9 px-3 rounded-lg border border-outline-variant/30 bg-surface-container-lowest text-xs outline-hidden focus:border-primary"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleCloseAction("won")}
                        className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        Mark Won
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleCloseAction("lost")}
                        className="h-8 px-3 rounded-lg bg-error text-on-error text-xs font-semibold cursor-pointer"
                      >
                        Mark Lost
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleCloseAction("disqualify")}
                        className="h-8 px-3 rounded-lg bg-surface-container-high text-on-surface text-xs font-semibold cursor-pointer"
                      >
                        Disqualify
                      </button>
                    </div>
                  </div>
                )}

              {/* Closed Outcome Summary + Reopen */}
              {(selectedOpp.status === "won" ||
                selectedOpp.status === "lost" ||
                selectedOpp.status === "disqualified") && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-on-surface">
                      Closed Outcome: {formatOpportunityLabel(selectedOpp.status)}
                    </span>
                    <span className="text-[11px] text-outline">
                      Closed: {formatDate(selectedOpp.closed_at)}
                    </span>
                  </div>
                  {selectedOpp.outcome_reason && (
                    <p className="text-on-surface-variant">
                      {selectedOpp.outcome_reason}
                    </p>
                  )}

                  {canClose && (
                    <form onSubmit={handleReopen} className="flex gap-2 pt-2">
                      <input
                        type="text"
                        required
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Reason to reopen..."
                        className="flex-1 h-8 px-2.5 rounded-lg border border-outline-variant/30 bg-surface-container-lowest text-xs outline-hidden"
                      />
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="h-8 px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                      >
                        Reopen
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Lifecycle Audit History */}
              <div className="space-y-2 pt-2 border-t border-outline-variant/15">
                <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                  Lifecycle Audit History
                </h3>
                {historyLoading ? (
                  <p className="text-xs text-on-surface-variant">
                    Loading history...
                  </p>
                ) : history.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    No audit events recorded.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {history.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2.5 rounded-lg bg-surface-container-low text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-on-surface">
                          {formatOpportunityLabel(ev.event_type)}
                        </span>
                        <span className="text-[10px] text-outline">
                          {formatDate(ev.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Opportunity Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-xs">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg bg-surface-container-lowest rounded-2xl border border-outline-variant/25 p-5 shadow-2xl space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-on-surface">
                Create Commercial Opportunity
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-outline hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                Opportunity Title *
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. FinScale Q2 RevOps Advisory"
                className="w-full h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                  Workspace Lead
                </label>
                <select
                  value={newLeadId}
                  onChange={(e) => setNewLeadId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                >
                  <option value="">None</option>
                  {leads.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.display_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                  Organisation
                </label>
                <select
                  value={newOrgId}
                  onChange={(e) => setNewOrgId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                >
                  <option value="">Inherit / None</option>
                  {organisations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                  Contact
                </label>
                <select
                  value={newContactId}
                  onChange={(e) => setNewContactId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                >
                  <option value="">Inherit / None</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                  Estimated Value
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  placeholder="25000"
                  className="w-full h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                  Currency
                </label>
                <input
                  type="text"
                  maxLength={3}
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                Commercial Context
              </label>
              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Scope, buyer need, or timeline..."
                className="w-full p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
              />
            </div>

            {canQualify && (
              <div className="p-3 rounded-xl bg-surface-container-low space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newConfirmQualified}
                    onChange={(e) => setNewConfirmQualified(e.target.checked)}
                    className="rounded accent-primary"
                  />
                  <span>Confirm as Qualified Opportunity now</span>
                </label>
                {newConfirmQualified && (
                  <input
                    type="text"
                    required
                    value={newQualificationReason}
                    onChange={(e) => setNewQualificationReason(e.target.value)}
                    placeholder="Why is this a genuine qualified opportunity?"
                    className="w-full h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs outline-hidden"
                  />
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-9 px-4 rounded-lg bg-surface-container text-xs font-semibold text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Creating..." : "Create Opportunity"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
