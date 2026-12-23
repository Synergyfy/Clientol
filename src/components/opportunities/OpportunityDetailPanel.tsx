"use client";

import Link from "next/link";
import { useState } from "react";

import {
  formatOpportunityDate,
  formatOpportunityValue,
  isOpportunityClosed,
  OPPORTUNITY_STAGE_STYLES,
  OPPORTUNITY_STATUS_STYLES,
  opportunityHistoryDetail,
  opportunityHistoryLabel,
  opportunityStageLabel,
  opportunityStatusLabel,
} from "@/lib/opportunity-display";
import {
  ACTIVE_OPPORTUNITY_STAGES,
  type Opportunity,
  type OpportunityHistoryEvent,
  type OpportunityStage,
} from "@/lib/opportunity-types";
import type {
  Contact,
  Lead,
  Organisation,
} from "@/lib/intelligence-types";
import type { Conversation } from "@/lib/conversation-types";

export interface OpportunityEditPayload {
  title: string;
  description: string | null;
  organisation_id: string | null;
  contact_id: string | null;
  estimated_value: string | null;
  currency: string | null;
}

interface OpportunityDetailPanelProps {
  opportunity: Opportunity;
  canManage: boolean;
  canQualify: boolean;
  canClose: boolean;
  organisations: Organisation[];
  contacts: Contact[];
  leads: Lead[];
  conversations: Conversation[];
  history: OpportunityHistoryEvent[];
  historyLoading: boolean;
  actionBusy: boolean;
  actionError: string | null;
  onBack: () => void;
  onEdit: (payload: OpportunityEditPayload) => Promise<boolean>;
  onStageChange: (stage: OpportunityStage) => Promise<boolean>;
  onQualify: (reason: string) => Promise<boolean>;
  onClose: (
    action: "won" | "lost" | "disqualify",
    reason: string
  ) => Promise<boolean>;
  onReopen: (reason: string, stage: OpportunityStage) => Promise<boolean>;
}

export default function OpportunityDetailPanel({
  opportunity,
  canManage,
  canQualify,
  canClose,
  organisations,
  contacts,
  leads,
  conversations,
  history,
  historyLoading,
  actionBusy,
  actionError,
  onBack,
  onEdit,
  onStageChange,
  onQualify,
  onClose,
  onReopen,
}: OpportunityDetailPanelProps) {
  const closed = isOpportunityClosed(opportunity.status);
  const valueLabel = formatOpportunityValue(opportunity);
  const organisation =
    organisations.find((item) => item.id === opportunity.organisation_id) ??
    null;
  const contact =
    contacts.find((item) => item.id === opportunity.contact_id) ?? null;
  const lead =
    leads.find((item) => item.id === opportunity.workspace_lead_id) ?? null;
  const conversation =
    conversations.find(
      (item) => item.id === opportunity.source_conversation_id
    ) ?? null;

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(opportunity.title);
  const [editDescription, setEditDescription] = useState(
    opportunity.description ?? ""
  );
  const [editOrgId, setEditOrgId] = useState(opportunity.organisation_id ?? "");
  const [editContactId, setEditContactId] = useState(
    opportunity.contact_id ?? ""
  );
  const [editValue, setEditValue] = useState(opportunity.estimated_value ?? "");
  const [editCurrency, setEditCurrency] = useState(opportunity.currency ?? "USD");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [qualifyReason, setQualifyReason] = useState("");
  const [qualifyError, setQualifyError] = useState<string | null>(null);
  const [qualifying, setQualifying] = useState(false);

  const [outcomeReason, setOutcomeReason] = useState("");
  const [outcomeError, setOutcomeError] = useState<string | null>(null);
  const [closingAction, setClosingAction] = useState<
    "won" | "lost" | "disqualify" | null
  >(null);

  const [reopenReason, setReopenReason] = useState("");
  const [reopenStage, setReopenStage] =
    useState<OpportunityStage>("needs_assessment");
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);

  const startEditing = () => {
    setEditTitle(opportunity.title);
    setEditDescription(opportunity.description ?? "");
    setEditOrgId(opportunity.organisation_id ?? "");
    setEditContactId(opportunity.contact_id ?? "");
    setEditValue(opportunity.estimated_value ?? "");
    setEditCurrency(opportunity.currency ?? "USD");
    setEditError(null);
    setEditing(true);
  };

  const handleSaveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingEdit || actionBusy) return;
    const title = editTitle.trim();
    if (!title) {
      setEditError("Opportunity title is required.");
      return;
    }
    const value = editValue.trim();
    let currency: string | null = null;
    if (value) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setEditError("Estimated value must be a non-negative number.");
        return;
      }
      currency = editCurrency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        setEditError("Currency must be a 3-letter code when value is set.");
        return;
      }
    }
    setEditError(null);
    setSavingEdit(true);
    const ok = await onEdit({
      title,
      description: editDescription.trim() || null,
      organisation_id: editOrgId || null,
      contact_id: editContactId || null,
      estimated_value: value || null,
      currency,
    });
    setSavingEdit(false);
    if (ok) setEditing(false);
  };

  const handleQualifySubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (qualifying || actionBusy) return;
    const reason = qualifyReason.trim();
    if (reason.length < 3) {
      setQualifyError("Enter a qualification reason of at least 3 characters.");
      return;
    }
    setQualifyError(null);
    setQualifying(true);
    const ok = await onQualify(reason);
    setQualifying(false);
    if (ok) setQualifyReason("");
  };

  const handleCloseAction = async (action: "won" | "lost" | "disqualify") => {
    if (closingAction || actionBusy) return;
    const reason = outcomeReason.trim();
    if (reason.length < 3) {
      setOutcomeError("Enter an outcome reason of at least 3 characters.");
      return;
    }
    setOutcomeError(null);
    setClosingAction(action);
    const ok = await onClose(action, reason);
    setClosingAction(null);
    if (ok) setOutcomeReason("");
  };

  const handleReopenSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (reopening || actionBusy) return;
    const reason = reopenReason.trim();
    if (reason.length < 3) {
      setReopenError("Enter a reopen reason of at least 3 characters.");
      return;
    }
    if (reopenStage === "closed") {
      setReopenError("Select an active stage before reopening.");
      return;
    }
    setReopenError(null);
    setReopening(true);
    const ok = await onReopen(reason, reopenStage);
    setReopening(false);
    if (ok) setReopenReason("");
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface lg:hidden"
      >
        <span
          className="material-symbols-outlined text-[16px]"
          aria-hidden="true"
        >
          arrow_back
        </span>
        All opportunities
      </button>

      <header className="space-y-2 border-b border-outline-variant/20 pb-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${OPPORTUNITY_STATUS_STYLES[opportunity.status]}`}
          >
            {opportunityStatusLabel(opportunity.status)}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${OPPORTUNITY_STAGE_STYLES[opportunity.stage]}`}
          >
            Stage: {opportunityStageLabel(opportunity.stage)}
          </span>
        </div>
        <h2 className="break-words text-base font-extrabold leading-snug text-on-surface sm:text-lg">
          {opportunity.title}
        </h2>
        {opportunity.description ? (
          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-on-surface-variant">
            {opportunity.description}
          </p>
        ) : (
          <p className="text-[11px] italic text-on-surface-variant">
            No commercial context recorded.
          </p>
        )}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Estimated value
            </p>
            <p className="mt-1 text-sm font-extrabold text-on-surface">
              {valueLabel ?? "Not recorded"}
            </p>
            <p className="mt-0.5 text-[10px] text-on-surface-variant">
              Recorded workspace value only - no forecast or probability.
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Created
            </p>
            <p className="mt-1 text-xs font-bold text-on-surface">
              {formatOpportunityDate(opportunity.created_at)}
            </p>
            <p className="mt-0.5 text-[10px] text-on-surface-variant">
              Last updated {formatOpportunityDate(opportunity.updated_at)}
            </p>
          </div>
        </div>
      </header>

      {actionError ? (
        <p
          role="alert"
          className="rounded-xl border border-error/25 bg-error-container/25 px-3 py-2.5 text-[11px] font-semibold text-on-error-container"
        >
          {actionError}
        </p>
      ) : null}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            Source and relationships
          </h3>
          {canManage && !closed ? (
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : startEditing())}
              disabled={actionBusy}
              className="min-h-8 rounded-lg border border-outline-variant/35 bg-surface-container-low px-2.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              {editing ? "Close editor" : "Edit details"}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Organisation and contact
            </p>
            <p className="mt-1 break-words text-xs font-bold text-on-surface">
              {organisation?.name ?? "No organisation"}
            </p>
            <p className="mt-0.5 break-words text-[11px] text-on-surface-variant">
              {contact?.full_name ?? "No contact"}
            </p>
            <p className="mt-1 text-[10px] text-on-surface-variant">
              {opportunity.organisation_id || opportunity.contact_id
                ? "Linked workspace record"
                : "No linked organisation or contact"}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Sources
            </p>
            {opportunity.workspace_lead_id ? (
              <Link
                href={`/leads?lead=${encodeURIComponent(
                  opportunity.workspace_lead_id
                )}`}
                className="mt-1 block break-words text-xs font-bold text-primary hover:underline"
              >
                {lead?.display_name ?? "Open source lead"} -&gt;
              </Link>
            ) : (
              <p className="mt-1 text-[11px] text-on-surface-variant">
                No workspace lead linked
              </p>
            )}
            {opportunity.source_conversation_id ? (
              <Link
                href={`/conversations/${encodeURIComponent(
                  opportunity.source_conversation_id
                )}`}
                className="mt-1.5 block break-words text-xs font-bold text-primary hover:underline"
              >
                {conversation?.subject ?? "Open source conversation"} -&gt;
              </Link>
            ) : (
              <p className="mt-1.5 text-[11px] text-on-surface-variant">
                No source conversation linked
              </p>
            )}
          </div>
        </div>
      </section>

      {editing ? (
        <form
          onSubmit={handleSaveEdit}
          className="space-y-3 rounded-2xl border border-primary/25 bg-primary-fixed/15 p-3.5 sm:p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-primary">
              Edit opportunity details
            </h3>
            <span className="text-[10px] text-on-surface-variant">
              Source relations are not editable
            </span>
          </div>
          {editError ? (
            <p
              role="alert"
              className="rounded-lg border border-error/25 bg-error-container/25 px-3 py-2 text-[11px] font-semibold text-on-error-container"
            >
              {editError}
            </p>
          ) : null}
          <label className="block text-[11px] font-semibold text-on-surface-variant">
            Title *
            <input
              type="text"
              required
              maxLength={300}
              value={editTitle}
              disabled={savingEdit}
              onChange={(event) => setEditTitle(event.target.value)}
              className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
            />
          </label>
          <label className="block text-[11px] font-semibold text-on-surface-variant">
            Commercial context
            <textarea
              rows={3}
              maxLength={5000}
              value={editDescription}
              disabled={savingEdit}
              onChange={(event) => setEditDescription(event.target.value)}
              className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-2.5 text-xs text-on-surface"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[11px] font-semibold text-on-surface-variant">
              Organisation
              <select
                value={editOrgId}
                disabled={savingEdit}
                onChange={(event) => setEditOrgId(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface"
              >
                <option value="">No organisation</option>
                {organisations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-semibold text-on-surface-variant">
              Contact
              <select
                value={editContactId}
                disabled={savingEdit}
                onChange={(event) => setEditContactId(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface"
              >
                <option value="">No contact</option>
                {contacts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.full_name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-[11px] font-semibold text-on-surface-variant sm:col-span-2">
              Estimated value
              <input
                type="number"
                min="0"
                step="0.01"
                value={editValue}
                disabled={savingEdit}
                onChange={(event) => setEditValue(event.target.value)}
                placeholder="No value recorded"
                className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
              />
            </label>
            <label className="block text-[11px] font-semibold text-on-surface-variant">
              Currency
              <input
                type="text"
                maxLength={3}
                value={editCurrency}
                disabled={savingEdit || !editValue.trim()}
                onChange={(event) =>
                  setEditCurrency(event.target.value.toUpperCase())
                }
                className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface disabled:opacity-50"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={savingEdit || actionBusy}
              className="inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary disabled:opacity-50"
            >
              {savingEdit ? "Saving..." : "Save details"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={savingEdit}
              className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : closed && canManage ? (
        <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
          Closed opportunities cannot be edited directly. Reopen the
          opportunity first.
        </p>
      ) : null}

      {!closed && canManage ? (
        <section className="space-y-2.5 rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5 sm:p-4">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
              Progression stage
            </h3>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Choose the stage that reflects your recorded commercial work.
              Moving to Closed happens through an outcome action.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ACTIVE_OPPORTUNITY_STAGES.map((stage) => {
              const active = opportunity.stage === stage.value;
              return (
                <button
                  key={stage.value}
                  type="button"
                  disabled={actionBusy || active}
                  aria-pressed={active}
                  onClick={() => void onStageChange(stage.value)}
                  className={`min-h-9 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant/30 bg-surface-container-lowest text-on-surface hover:bg-surface-container disabled:opacity-60"
                  }`}
                >
                  {stage.label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {opportunity.qualification_reason ? (
        <section className="rounded-2xl border border-secondary/25 bg-secondary-fixed/25 p-3.5 text-xs">
          <p className="text-[10px] font-bold uppercase tracking-wide text-on-secondary-fixed-variant">
            Human qualification evidence
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-on-surface">
            {opportunity.qualification_reason}
          </p>
          <p className="mt-1 text-[10px] text-on-surface-variant">
            Confirmed: {formatOpportunityDate(opportunity.qualified_at)}
          </p>
        </section>
      ) : null}

      {opportunity.status === "open" && canQualify ? (
        <form
          onSubmit={handleQualifySubmit}
          className="space-y-2.5 rounded-2xl border border-primary/25 bg-primary-fixed/25 p-3.5 sm:p-4"
        >
          <div>
            <h3 className="text-xs font-bold text-on-surface">
              Human qualification confirmation
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Confirm this is a genuine commercial opportunity and record the
              evidence. Qualification is never inferred automatically.
            </p>
          </div>
          {qualifyError ? (
            <p
              role="alert"
              className="text-[11px] font-semibold text-error"
            >
              {qualifyError}
            </p>
          ) : null}
          <textarea
            rows={2}
            required
            minLength={3}
            maxLength={2000}
            value={qualifyReason}
            disabled={qualifying}
            onChange={(event) => setQualifyReason(event.target.value)}
            placeholder="Record why this prospect is a genuine commercial opportunity"
            className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-lowest p-2.5 text-xs text-on-surface outline-hidden focus:border-primary"
          />
          <button
            type="submit"
            disabled={qualifying || actionBusy}
            className="inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary disabled:opacity-50"
          >
            {qualifying ? "Confirming..." : "Confirm qualified opportunity"}
          </button>
        </form>
      ) : null}

      {!closed && canClose ? (
        <section className="space-y-2.5 rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5 sm:p-4">
          <div>
            <h3 className="text-xs font-bold text-on-surface">
              Record commercial outcome
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Outcome reason is required. The selected status and Closed stage
              are recorded with the current time.
            </p>
          </div>
          {outcomeError ? (
            <p
              role="alert"
              className="text-[11px] font-semibold text-error"
            >
              {outcomeError}
            </p>
          ) : null}
          <input
            type="text"
            minLength={3}
            maxLength={2000}
            value={outcomeReason}
            disabled={Boolean(closingAction) || actionBusy}
            onChange={(event) => setOutcomeReason(event.target.value)}
            placeholder="Outcome reason (required)"
            className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-lowest px-3 text-xs text-on-surface outline-hidden focus:border-primary"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(closingAction) || actionBusy}
              onClick={() => void handleCloseAction("won")}
              className="inline-flex min-h-9 items-center justify-center rounded-xl bg-emerald-700 px-3 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              {closingAction === "won" ? "Saving..." : "Mark won"}
            </button>
            <button
              type="button"
              disabled={Boolean(closingAction) || actionBusy}
              onClick={() => void handleCloseAction("lost")}
              className="inline-flex min-h-9 items-center justify-center rounded-xl bg-error px-3 text-[11px] font-semibold text-on-error disabled:opacity-50"
            >
              {closingAction === "lost" ? "Saving..." : "Mark lost"}
            </button>
            <button
              type="button"
              disabled={Boolean(closingAction) || actionBusy}
              onClick={() => void handleCloseAction("disqualify")}
              className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-high px-3 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              {closingAction === "disqualify"
                ? "Saving..."
                : "Disqualify"}
            </button>
          </div>
        </section>
      ) : null}

      {closed ? (
        <section className="space-y-2.5 rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5 text-xs sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-on-surface">
              Closed outcome: {opportunityStatusLabel(opportunity.status)}
            </span>
            <span className="text-[11px] text-on-surface-variant">
              Closed: {formatOpportunityDate(opportunity.closed_at)}
            </span>
          </div>
          {opportunity.outcome_reason ? (
            <p className="whitespace-pre-wrap break-words leading-relaxed text-on-surface-variant">
              {opportunity.outcome_reason}
            </p>
          ) : (
            <p className="text-[11px] italic text-on-surface-variant">
              No outcome reason recorded.
            </p>
          )}
          {opportunity.won_at ? (
            <p className="text-[11px] text-on-surface-variant">
              Won at {formatOpportunityDate(opportunity.won_at)}
            </p>
          ) : null}
          {opportunity.lost_at ? (
            <p className="text-[11px] text-on-surface-variant">
              Lost at {formatOpportunityDate(opportunity.lost_at)}
            </p>
          ) : null}

          {canClose ? (
            <form onSubmit={handleReopenSubmit} className="space-y-2 pt-2">
              {reopenError ? (
                <p
                  role="alert"
                  className="text-[11px] font-semibold text-error"
                >
                  {reopenError}
                </p>
              ) : null}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={2000}
                  value={reopenReason}
                  disabled={reopening || actionBusy}
                  onChange={(event) => setReopenReason(event.target.value)}
                  placeholder="Reason to reopen (required)"
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-lowest px-3 text-xs text-on-surface outline-hidden focus:border-primary"
                />
                <select
                  value={reopenStage}
                  disabled={reopening || actionBusy}
                  aria-label="Stage after reopening"
                  onChange={(event) =>
                    setReopenStage(event.target.value as OpportunityStage)
                  }
                  className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-lowest px-2.5 text-xs text-on-surface"
                >
                  {ACTIVE_OPPORTUNITY_STAGES.map((stage) => (
                    <option key={stage.value} value={stage.value}>
                      Reopen in {stage.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={reopening || actionBusy}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary disabled:opacity-50"
              >
                {reopening ? "Reopening..." : "Reopen opportunity"}
              </button>
            </form>
          ) : null}
        </section>
      ) : null}

      {!canManage && !canClose && !canQualify ? (
        <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
          Your role has read-only opportunity access.
        </p>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
          Lifecycle history
        </h3>
        {historyLoading ? (
          <div className="space-y-1.5" aria-label="Loading opportunity history">
            <div className="h-12 animate-pulse rounded-xl bg-surface-container-low" />
            <div className="h-12 animate-pulse rounded-xl bg-surface-container-low" />
          </div>
        ) : history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low/40 p-4 text-[11px] text-on-surface-variant">
            No audit events recorded for this opportunity.
          </p>
        ) : (
          <ol className="space-y-2">
            {history.map((event) => {
              const detail = opportunityHistoryDetail(event);
              return (
                <li
                  key={event.id}
                  className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-on-surface">
                      {opportunityHistoryLabel(event.event_type)}
                    </span>
                    <span className="text-[10px] text-on-surface-variant">
                      {formatOpportunityDate(event.created_at)}
                    </span>
                  </div>
                  {detail ? (
                    <p className="mt-0.5 break-words text-[11px] text-on-surface-variant">
                      {detail}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
