"use client";

import { useState } from "react";
import Link from "next/link";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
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
}

export default function ConvertToOpportunityButton({
  defaultTitle,
  workspaceLeadId,
  sourceConversationId,
  organisationId,
  contactId,
  buttonLabel = "Create Opportunity",
}: ConvertToOpportunityButtonProps) {
  const { api, workspace } = useWorkspace();
  const role = workspace?.role;
  const canManage = canManageOpportunities(role);
  const canQualify = canQualifyOpportunities(role);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [description, setDescription] = useState("");
  const [confirmQualified, setConfirmQualified] = useState(false);
  const [qualificationReason, setQualificationReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOpp, setCreatedOpp] = useState<Opportunity | null>(null);

  if (!workspace || !canManage) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setError(null);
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
    } catch (err) {
      setError(formatApiError(err, "Unable to create opportunity."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTitle(defaultTitle);
          setCreatedOpp(null);
          setError(null);
          setOpen(true);
        }}
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary-fixed/40 px-3 text-[11px] font-semibold text-on-primary-fixed-variant hover:bg-primary-fixed transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[15px]">
          track_changes
        </span>
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl border border-outline-variant/25 p-5 shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-on-surface">
                Convert to Commercial Opportunity
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-outline hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>

            {createdOpp ? (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                  Opportunity <strong>{createdOpp.title}</strong> created (
                  {createdOpp.status}).
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="h-8 px-3 rounded-lg bg-surface-container text-xs font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                  <Link
                    href="/opportunities"
                    className="h-8 px-3.5 rounded-lg bg-primary text-on-primary text-xs font-bold inline-flex items-center"
                  >
                    View in Opportunities →
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3 text-xs">
                {error && (
                  <div className="p-2.5 rounded-lg bg-error-container/50 text-on-error-container">
                    {error}
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                    Opportunity Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden focus:border-primary"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase text-outline block mb-1">
                    Commercial Notes
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Why does this represent a genuine opportunity?"
                    className="w-full p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs outline-hidden"
                  />
                </div>

                {canQualify && (
                  <div className="p-2.5 rounded-lg bg-surface-container-low space-y-2">
                    <label className="flex items-center gap-2 font-semibold text-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmQualified}
                        onChange={(e) => setConfirmQualified(e.target.checked)}
                        className="rounded accent-primary"
                      />
                      <span>Confirm qualification immediately</span>
                    </label>
                    {confirmQualified && (
                      <input
                        type="text"
                        required
                        value={qualificationReason}
                        onChange={(e) =>
                          setQualificationReason(e.target.value)
                        }
                        placeholder="Human qualification reason..."
                        className="w-full h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs outline-hidden"
                      />
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="h-8 px-3 rounded-lg bg-surface-container text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-8 px-4 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? "Creating..." : "Create Opportunity"}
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
