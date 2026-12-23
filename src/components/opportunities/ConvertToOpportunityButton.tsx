"use client";

import { useId, useState } from "react";
import Link from "next/link";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import { opportunityStatusLabel } from "@/lib/opportunity-display";
import type { Opportunity } from "@/lib/opportunity-types";
import {
  canManageOpportunities,
  canQualifyOpportunities,
} from "@/lib/permissions";

interface ConvertToOpportunityButtonProps {
  defaultTitle: string;
  workspaceLeadId?: string | null;
  sourceConversationId?: string | null;
  organisationId?: string | null;
  contactId?: string | null;
  buttonLabel?: string;
  onOpportunityCreated?: (opportunity: Opportunity) => void;
}

function isActive(opportunity: Opportunity): boolean {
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

export default function ConvertToOpportunityButton({
  defaultTitle,
  workspaceLeadId,
  sourceConversationId,
  organisationId,
  contactId,
  buttonLabel = "Create Opportunity",
  onOpportunityCreated,
}: ConvertToOpportunityButtonProps) {
  const { api, workspace } = useWorkspace();
  const role = workspace?.role;
  const canManage = canManageOpportunities(role);
  const canQualify = canQualifyOpportunities(role);
  const titleId = useId();

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [confirmQualified, setConfirmQualified] = useState(false);
  const [qualificationReason, setQualificationReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingOppId, setExistingOppId] = useState<string | null>(null);
  const [createdOpp, setCreatedOpp] = useState<Opportunity | null>(null);

  if (!workspace || !canManage) {
    return null;
  }

  const handleOpen = () => {
    setTitle(defaultTitle);
    setDescription("");
    setConfirmQualified(false);
    setQualificationReason("");
    setError(null);
    setExistingOppId(null);
    setCreatedOpp(null);
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setExistingOppId(null);
    try {
      const opp = await api.post<Opportunity>(
        `/workspaces/${workspace.id}/opportunities`,
        {
          title: title.trim(),
          description: description.trim() || null,
          workspace_lead_id: workspaceLeadId ?? null,
          source_conversation_id: sourceConversationId ?? null,
          organisation_id: organisationId ?? null,
          contact_id: contactId ?? null,
          confirm_qualified: confirmQualified,
          qualification_reason: confirmQualified
            ? qualificationReason.trim()
            : null,
        }
      );
      setCreatedOpp(opp);
      onOpportunityCreated?.(opp);
    } catch (err) {
      setError(formatApiError(err, "Unable to create opportunity."));
      if (
        err instanceof ApiError &&
        (err.code === "opportunity_duplicate" || err.status === 409)
      ) {
        let found = existingIdFromError(err);
        if (!found) {
          try {
            const list = await api.get<Opportunity[]>(
              `/workspaces/${workspace.id}/opportunities?limit=200`
            );
            found =
              list.find(
                (item) =>
                  isActive(item) &&
                  ((sourceConversationId &&
                    item.source_conversation_id === sourceConversationId) ||
                    (workspaceLeadId &&
                      item.workspace_lead_id === workspaceLeadId))
              )?.id ?? null;
          } catch {
            found = null;
          }
        }
        setExistingOppId(found);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary-fixed/40 px-3 text-[11px] font-semibold text-on-primary-fixed-variant transition-colors hover:bg-primary-fixed"
      >
        <span
          className="material-symbols-outlined text-[16px]"
          aria-hidden="true"
        >
          track_changes
        </span>
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-on-surface/50 p-3 backdrop-blur-xs sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="max-h-[90vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <h3
                id={titleId}
                className="text-sm font-extrabold text-on-surface"
              >
                Convert to commercial opportunity
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close convert to opportunity dialog"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-outline hover:bg-surface-container-low hover:text-on-surface"
              >
                <span
                  className="material-symbols-outlined text-[18px]"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>

            {createdOpp ? (
              <div className="space-y-3 text-xs">
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900"
                >
                  <p className="font-bold">Opportunity created</p>
                  <p className="mt-1 break-words">
                    {createdOpp.title} - {opportunityStatusLabel(createdOpp.status)}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed">
                    The source relationship is preserved on the new
                    opportunity.
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="min-h-9 rounded-xl bg-surface-container px-3 text-xs font-semibold text-on-surface"
                  >
                    Close
                  </button>
                  <Link
                    href={`/opportunities?opportunity=${encodeURIComponent(
                      createdOpp.id
                    )}`}
                    className="inline-flex min-h-9 items-center rounded-xl bg-primary px-3.5 text-xs font-bold text-on-primary"
                  >
                    Open opportunity
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3 text-xs">
                {error ? (
                  <div
                    role="alert"
                    className="space-y-2 rounded-xl border border-error/25 bg-error-container/30 p-2.5 text-on-error-container"
                  >
                    <p>{error}</p>
                    {existingOppId ? (
                      <Link
                        href={`/opportunities?opportunity=${encodeURIComponent(
                          existingOppId
                        )}`}
                        onClick={() => setOpen(false)}
                        className="inline-flex font-bold underline"
                      >
                        Open existing opportunity -&gt;
                      </Link>
                    ) : null}
                  </div>
                ) : null}

                <p className="text-[11px] leading-relaxed text-on-surface-variant">
                  Creating an opportunity records the conversation, lead or
                  contact relationship. Active duplicates are blocked by the
                  existing API.
                </p>

                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                    Opportunity title *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="min-h-10 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-xs text-on-surface outline-hidden focus:border-primary"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                    Commercial notes (optional)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={5000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Why does this represent a genuine opportunity?"
                    className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low p-2.5 text-xs text-on-surface outline-hidden focus:border-primary"
                  />
                </label>

                {canQualify ? (
                  <div className="space-y-2 rounded-xl border border-outline-variant/25 bg-surface-container-low p-2.5">
                    <label className="flex items-center gap-2 font-semibold text-on-surface">
                      <input
                        type="checkbox"
                        checked={confirmQualified}
                        onChange={(e) =>
                          setConfirmQualified(e.target.checked)
                        }
                        className="rounded accent-primary"
                      />
                      <span>Confirm qualification immediately</span>
                    </label>
                    {confirmQualified ? (
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-outline">
                          Human qualification reason *
                        </span>
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={2000}
                          value={qualificationReason}
                          onChange={(e) =>
                            setQualificationReason(e.target.value)
                          }
                          placeholder="Evidence that this is a genuine opportunity"
                          className="min-h-9 w-full rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-2.5 text-xs text-on-surface outline-hidden focus:border-primary"
                        />
                      </label>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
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
            )}
          </div>
        </div>
      )}
    </>
  );
}
