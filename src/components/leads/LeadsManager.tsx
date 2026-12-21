"use client";

import { useCallback, useEffect, useState } from "react";

import AssessmentPanel from "@/components/assessment/AssessmentPanel";
import ReadinessBaselineCard from "@/components/leads/ReadinessBaselineCard";
import ConvertToOpportunityButton from "@/components/opportunities/ConvertToOpportunityButton";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type {
  AssessmentCriterion,
  IcpAssessment,
  LeadAssessmentResponse,
} from "@/lib/assessment-types";
import { formatApiError } from "@/lib/display";
import { canManageLeads } from "@/lib/permissions";
import {
  EMPTY_LEAD,
  LEAD_PRIORITY_OPTIONS,
  LEAD_STATUS_OPTIONS,
  QUALIFICATION_METHOD_OPTIONS,
  QUALIFICATION_STATUS_OPTIONS,
  type Contact,
  type DuplicateCandidate,
  type Lead,
  type LeadInput,
  type LeadQualificationInput,
  type LeadStatus,
  type Organisation,
  type OrganisationDuplicateReview,
  emptyToNull,
  qualificationToInput,
  splitCriteria,
} from "@/lib/intelligence-types";

interface LeadsManagerProps {
  leads: Lead[];
  organisations: Organisation[];
  contacts: Contact[];
  focusLeadId?: string | null;
  onChange: (leads: Lead[]) => void;
  onSuccess: (message: string) => void;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

const STATUS_STYLES: Record<LeadStatus, string> = {
  new: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  researching: "bg-surface-container-high text-on-surface-variant",
  qualified: "bg-secondary-container text-on-secondary-container",
  unqualified: "bg-error-container/40 text-error",
  contacted: "bg-tertiary-container/40 text-on-tertiary-container",
  engaged: "bg-secondary-fixed/50 text-on-secondary-fixed-variant",
  converted: "bg-secondary text-on-secondary",
  archived: "bg-surface-container-high text-on-surface-variant",
};

function statusLabel(status: LeadStatus): string {
  return LEAD_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

function recordLabel(
  lead: Lead,
  organisations: Organisation[],
  contacts: Contact[]
): string {
  const parts: string[] = [];
  const organisation = organisations.find((item) => item.id === lead.organisation_id);
  const contact = contacts.find((item) => item.id === lead.contact_id);
  if (organisation) parts.push(organisation.name);
  if (contact) parts.push(contact.full_name);
  return parts.join(" · ");
}

export default function LeadsManager({
  leads,
  organisations,
  contacts,
  focusLeadId,
  onChange,
  onSuccess,
}: LeadsManagerProps) {
  const { api, workspace } = useWorkspace();
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<LeadInput>({ ...EMPTY_LEAD });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(leads[0]?.id ?? null);
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "">("");
  const [consumedFocusLeadId, setConsumedFocusLeadId] = useState<string | null>(
    null
  );
  const canManage = canManageLeads(workspace?.role);

  useEffect(() => {
    if (
      focusLeadId &&
      focusLeadId !== consumedFocusLeadId &&
      leads.some((candidate) => candidate.id === focusLeadId)
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedId(focusLeadId);
      setStatusFilter("");
      setConsumedFocusLeadId(focusLeadId);
      return;
    }
    if (leads.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !leads.some((candidate) => candidate.id === selectedId)) {
      setSelectedId(leads[0].id);
    }
  }, [consumedFocusLeadId, focusLeadId, leads, selectedId]);

  const set = <K extends keyof LeadInput>(key: K, value: LeadInput[K]) =>
    setCreateForm((current) => ({ ...current, [key]: value }));

  const resetCreate = () => {
    setCreateForm({ ...EMPTY_LEAD });
    setError(null);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;
    if (
      !createForm.display_name.trim() &&
      !createForm.organisation_id &&
      !createForm.contact_id
    ) {
      setError("Choose an organisation or contact, or enter a lead name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await api.post<Lead>(
        `/workspaces/${workspace.id}/leads`,
        {
          display_name: emptyToNull(createForm.display_name),
          organisation_id: emptyToNull(createForm.organisation_id),
          contact_id: emptyToNull(createForm.contact_id),
          source: emptyToNull(createForm.source),
          status: createForm.status,
          priority: createForm.priority,
          notes: emptyToNull(createForm.notes),
        }
      );
      onChange([created, ...leads]);
      setSelectedId(created.id);
      setShowCreate(false);
      resetCreate();
      onSuccess("Lead created.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to create the lead."));
    } finally {
      setSaving(false);
    }
  };

  const updateLead = (updated: Lead) => {
    onChange(leads.map((lead) => (lead.id === updated.id ? updated : lead)));
  };

  const removeLead = (leadId: string) => {
    onChange(leads.filter((lead) => lead.id !== leadId));
    if (selectedId === leadId) {
      setSelectedId(null);
    }
  };

  const visibleLeads = statusFilter
    ? leads.filter((lead) => lead.status === statusFilter)
    : leads;
  const selected = leads.find((lead) => lead.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Workspace leads</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Private to this workspace. Qualification is recorded separately from
            outreach eligibility.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter leads by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as LeadStatus | "")
            }
            className="h-8 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-2 text-[11px] text-on-surface"
          >
            <option value="">All statuses</option>
            {LEAD_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setShowCreate((current) => !current);
                setError(null);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary hover:bg-primary/90"
            >
              <span className="material-symbols-outlined text-[15px]">
                {showCreate ? "close" : "add"}
              </span>
              {showCreate ? "Cancel" : "New lead"}
            </button>
          )}
        </div>
      </div>

      {!canManage && (
        <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
          Read-only: your role can view leads but cannot create, edit or qualify them.
        </p>
      )}

      {error && (
        <div className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
          {error}
        </div>
      )}

      {canManage && showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="lead-name">
                Lead name
              </label>
              <input
                id="lead-name"
                value={createForm.display_name}
                onChange={(event) => set("display_name", event.target.value)}
                className={inputClass}
                placeholder="Leave blank to use the organisation or contact name"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-org">
                Organisation
              </label>
              <select
                id="lead-org"
                value={createForm.organisation_id}
                onChange={(event) => set("organisation_id", event.target.value)}
                className={inputClass}
              >
                <option value="">No organisation</option>
                {organisations.map((organisation) => (
                  <option key={organisation.id} value={organisation.id}>
                    {organisation.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-contact">
                Contact
              </label>
              <select
                id="lead-contact"
                value={createForm.contact_id}
                onChange={(event) => set("contact_id", event.target.value)}
                className={inputClass}
              >
                <option value="">No contact</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-status">
                Status
              </label>
              <select
                id="lead-status"
                value={createForm.status}
                onChange={(event) =>
                  set("status", event.target.value as LeadInput["status"])
                }
                className={inputClass}
              >
                {LEAD_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-priority">
                Priority
              </label>
              <select
                id="lead-priority"
                value={createForm.priority}
                onChange={(event) =>
                  set("priority", event.target.value as LeadInput["priority"])
                }
                className={inputClass}
              >
                {LEAD_PRIORITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="lead-source">
                Lead source
              </label>
              <input
                id="lead-source"
                value={createForm.source}
                onChange={(event) => set("source", event.target.value)}
                className={inputClass}
                placeholder="manual, referral, imported list…"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="lead-notes">
                Workspace notes
              </label>
              <textarea
                id="lead-notes"
                rows={2}
                value={createForm.notes}
                onChange={(event) => set("notes", event.target.value)}
                className={inputClass}
                placeholder="Private to this workspace."
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p className="text-[10px] text-on-surface-variant">
              Creating a lead does not grant permission to contact the person.
            </p>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreate(false);
                  resetCreate();
                }}
                className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
              >
                {saving ? "Saving…" : "Create lead"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4">
        <div>
          {visibleLeads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                folder_shared
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                No leads in this view
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                Create a lead from an organisation or contact to begin.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {visibleLeads.map((lead) => {
                const linked = recordLabel(lead, organisations, contacts);
                return (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(lead.id)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        selectedId === lead.id
                          ? "border-primary/40 bg-primary-fixed/20"
                          : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-on-surface">
                            {lead.display_name}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                            {linked || lead.source || "No linked record"}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLES[lead.status]}`}
                        >
                          {statusLabel(lead.status)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-on-surface-variant">
                        <span className="rounded bg-surface-container px-1.5 py-0.5 font-semibold uppercase">
                          {lead.priority}
                        </span>
                        <span>Qualification: {lead.qualification_status}</span>
                        {lead.qualified_at && (
                          <span>
                            {new Date(lead.qualified_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          {selected ? (
            <LeadDetail
              key={selected.id}
              lead={selected}
              organisations={organisations}
              contacts={contacts}
              canManage={canManage}
              onUpdated={(updated) => {
                updateLead(updated);
                onSuccess("Lead updated.");
              }}
              onArchived={() => {
                removeLead(selected.id);
                onSuccess("Lead archived.");
              }}
            />
          ) : (
            <div className="h-full rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                touch_app
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                Select a lead
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                View status, notes and qualification information.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface LeadDetailProps {
  lead: Lead;
  organisations: Organisation[];
  contacts: Contact[];
  canManage: boolean;
  onUpdated: (lead: Lead) => void;
  onArchived: () => void;
}

function LeadDetail({
  lead,
  organisations,
  contacts,
  canManage,
  onUpdated,
  onArchived,
}: LeadDetailProps) {
  const { api, workspace } = useWorkspace();
  const [detail, setDetail] = useState({
    status: lead.status,
    priority: lead.priority,
    source: lead.source ?? "",
    notes: lead.notes ?? "",
  });
  const [qualification, setQualification] = useState<LeadQualificationInput>(
    qualificationToInput(lead)
  );
  const [saving, setSaving] = useState(false);
  const [qualifying, setQualifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<IcpAssessment | null>(null);
  const [assessmentLoading, setAssessmentLoading] = useState(true);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);
  const [duplicateCandidates, setDuplicateCandidates] = useState<
    DuplicateCandidate[]
  >([]);
  const [duplicatesLoading, setDuplicatesLoading] = useState(false);
  const [duplicatesError, setDuplicatesError] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const linked = recordLabel(lead, organisations, contacts);

  const loadAssessment = useCallback(async () => {
    if (!workspace) return;
    setAssessmentLoading(true);
    setAssessmentError(null);
    try {
      const result = await api.get<LeadAssessmentResponse>(
        `/workspaces/${workspace.id}/leads/${lead.id}/assessment`
      );
      setAssessment(result?.assessment ?? null);
    } catch (loadError) {
      setAssessmentError(
        formatApiError(loadError, "Unable to load the ICP assessment.")
      );
    } finally {
      setAssessmentLoading(false);
    }
  }, [api, workspace, lead.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAssessment();
  }, [loadAssessment]);

  const loadDuplicates = useCallback(async () => {
    if (!workspace || !lead.organisation_id) {
      setDuplicateCandidates([]);
      return;
    }
    setDuplicatesLoading(true);
    setDuplicatesError(null);
    try {
      const result = await api.get<OrganisationDuplicateReview>(
        `/workspaces/${workspace.id}/organisations/${lead.organisation_id}/duplicate-candidates`
      );
      setDuplicateCandidates(
        Array.isArray(result?.candidates) ? result.candidates : []
      );
    } catch (loadError) {
      setDuplicatesError(
        formatApiError(loadError, "Unable to load duplicate candidates.")
      );
    } finally {
      setDuplicatesLoading(false);
    }
  }, [api, workspace, lead.organisation_id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDuplicates();
  }, [loadDuplicates]);

  const copyAssessmentCriteria = (criteria: AssessmentCriterion[]) => {
    const format = (items: AssessmentCriterion[]) =>
      items
        .map(
          (criterion) =>
            `${criterion.label}: ${criterion.observed ?? criterion.expected ?? criterion.status}`
        )
        .join("\n");
    setQualification((current) => ({
      ...current,
      matched_criteria: format(
        criteria.filter((criterion) => criterion.status === "match")
      ),
      unknown_criteria: format(
        criteria.filter((criterion) => criterion.status === "unknown")
      ),
      mismatched_criteria: format(
        criteria.filter((criterion) => criterion.status === "mismatch")
      ),
    }));
  };

  const linkToOrganisation = async (candidate: DuplicateCandidate) => {
    if (!workspace || linkingId) return;
    setLinkingId(candidate.organisation_id);
    setError(null);
    try {
      const updated = await api.patch<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}`,
        { organisation_id: candidate.organisation_id }
      );
      onUpdated(updated);
      await loadAssessment();
    } catch (linkError) {
      setError(
        formatApiError(linkError, "Unable to link the lead to that organisation.")
      );
    } finally {
      setLinkingId(null);
    }
  };

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.patch<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}`,
        {
          status: detail.status,
          priority: detail.priority,
          source: emptyToNull(detail.source),
          notes: emptyToNull(detail.notes),
        }
      );
      onUpdated(updated);
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to update the lead."));
    } finally {
      setSaving(false);
    }
  };

  const saveQualification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || qualifying) return;
    setQualifying(true);
    setError(null);
    try {
      const updated = await api.post<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}/qualify`,
        {
          qualification_status: qualification.qualification_status,
          qualification_method: qualification.qualification_method,
          qualification_reason: emptyToNull(qualification.qualification_reason),
          qualification_notes: emptyToNull(qualification.qualification_notes),
          matched_criteria: splitCriteria(qualification.matched_criteria),
          unknown_criteria: splitCriteria(qualification.unknown_criteria),
          mismatched_criteria: splitCriteria(qualification.mismatched_criteria),
        }
      );
      onUpdated(updated);
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save qualification."));
    } finally {
      setQualifying(false);
    }
  };

  const archive = async () => {
    if (!workspace) return;
    setError(null);
    try {
      await api.patch<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}`,
        { archived: true }
      );
      onArchived();
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to archive the lead."));
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-4">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-on-surface">{lead.display_name}</h3>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STATUS_STYLES[lead.status]}`}
          >
            {statusLabel(lead.status)}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-on-surface-variant">
          {linked || "No linked organisation or contact"}
        </p>
        {!canManage && (
          <p className="mt-2 rounded-lg border border-outline-variant/25 bg-surface-container-low px-2.5 py-2 text-[10px] text-on-surface-variant">
            Read-only: your role can view this lead but cannot edit or qualify it.
          </p>
        )}
        {lead.qualification_reason && (
          <p className="mt-2 rounded-lg bg-surface-container-low px-2.5 py-2 text-[11px] text-on-surface-variant">
            {lead.qualification_reason}
          </p>
        )}
        <div className="mt-3">
          <ConvertToOpportunityButton
            defaultTitle={lead.display_name}
            workspaceLeadId={lead.id}
            organisationId={lead.organisation_id}
            contactId={lead.contact_id}
            buttonLabel="Convert Lead to Opportunity"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
          {error}
        </div>
      )}

      {assessmentLoading && (
        <p className="text-[10px] text-on-surface-variant">
          Loading automated ICP assessment…
        </p>
      )}
      {assessmentError && (
        <p className="text-[10px] text-error">{assessmentError}</p>
      )}
      {assessment && (
        <AssessmentPanel
          assessment={assessment}
          onCopyCriteria={copyAssessmentCriteria}
        />
      )}

      <ReadinessBaselineCard leadId={lead.id} />

      {lead.organisation_id && (
        <section className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold text-on-surface">
                Duplicate review
              </p>
              <p className="text-[10px] text-on-surface-variant">
                Read-only inspection. Nothing is merged automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDuplicates()}
              className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant"
            >
              Check again
            </button>
          </div>
          {duplicatesLoading ? (
            <p className="mt-2 text-[10px] text-on-surface-variant">
              Checking possible duplicates…
            </p>
          ) : duplicatesError ? (
            <p className="mt-2 text-[10px] text-error">{duplicatesError}</p>
          ) : duplicateCandidates.length === 0 ? (
            <p className="mt-2 text-[10px] text-on-surface-variant">
              No other visible organisation matches this record.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {duplicateCandidates.map((candidate) => (
                <li
                  key={candidate.organisation_id}
                  className="rounded-lg border border-outline-variant/20 bg-surface-container-lowest p-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold text-on-surface">
                        {candidate.name}
                      </p>
                      <p className="text-[10px] text-on-surface-variant">
                        {[candidate.city, candidate.country]
                          .filter(Boolean)
                          .join(" · ") || "No location"}
                        {" · "}
                        {candidate.reason}
                      </p>
                      <p className="text-[9px] text-on-surface-variant">
                        {candidate.confidence} confidence
                        {candidate.existing_lead_id
                          ? " · already has a workspace lead"
                          : ""}
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => void linkToOrganisation(candidate)}
                        disabled={linkingId === candidate.organisation_id}
                        className="h-7 rounded-lg border border-primary/30 bg-primary-fixed/30 px-2.5 text-[10px] font-semibold text-primary disabled:opacity-50"
                      >
                        {linkingId === candidate.organisation_id
                          ? "Linking…"
                          : "Link lead here"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <fieldset
        disabled={!canManage}
        className="m-0 min-w-0 space-y-3 border-0 p-0"
      >
      <form onSubmit={saveDetails} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass} htmlFor="detail-status">
              Status
            </label>
            <select
              id="detail-status"
              value={detail.status}
              onChange={(event) =>
                setDetail((current) => ({
                  ...current,
                  status: event.target.value as LeadStatus,
                }))
              }
              className={inputClass}
            >
              {LEAD_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="detail-priority">
              Priority
            </label>
            <select
              id="detail-priority"
              value={detail.priority}
              onChange={(event) =>
                setDetail((current) => ({
                  ...current,
                  priority: event.target.value as Lead["priority"],
                }))
              }
              className={inputClass}
            >
              {LEAD_PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="detail-source">
            Source
          </label>
          <input
            id="detail-source"
            value={detail.source}
            onChange={(event) =>
              setDetail((current) => ({ ...current, source: event.target.value }))
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="detail-notes">
            Workspace notes
          </label>
          <textarea
            id="detail-notes"
            rows={3}
            value={detail.notes}
            onChange={(event) =>
              setDetail((current) => ({ ...current, notes: event.target.value }))
            }
            className={inputClass}
            placeholder="Private to this workspace."
          />
        </div>
        <div className="flex justify-between gap-2">
          <button
            type="button"
            onClick={() => void archive()}
            className="h-8 rounded-lg border border-error/30 px-3 text-[11px] font-semibold text-error hover:bg-error-container/20"
          >
            Archive lead
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save details"}
          </button>
        </div>
      </form>

      <form
        onSubmit={saveQualification}
        className="space-y-3 border-t border-outline-variant/25 pt-3"
      >
        <div>
          <p className="text-[11px] font-bold text-on-surface">Qualification</p>
          <p className="text-[10px] text-on-surface-variant">
            An explicit decision is required. Qualification does not grant outreach
            permission.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelClass} htmlFor="qualification-status">
              Decision
            </label>
            <select
              id="qualification-status"
              value={qualification.qualification_status}
              onChange={(event) =>
                setQualification((current) => ({
                  ...current,
                  qualification_status: event.target
                    .value as LeadQualificationInput["qualification_status"],
                }))
              }
              className={inputClass}
            >
              {QUALIFICATION_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="qualification-method">
              Method
            </label>
            <select
              id="qualification-method"
              value={qualification.qualification_method}
              onChange={(event) =>
                setQualification((current) => ({
                  ...current,
                  qualification_method: event.target
                    .value as LeadQualificationInput["qualification_method"],
                }))
              }
              className={inputClass}
            >
              {QUALIFICATION_METHOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="qualification-reason">
            Reason
          </label>
          <textarea
            id="qualification-reason"
            rows={2}
            value={qualification.qualification_reason}
            onChange={(event) =>
              setQualification((current) => ({
                ...current,
                qualification_reason: event.target.value,
              }))
            }
            className={inputClass}
            placeholder="Why this decision was made."
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="qualification-notes">
            Qualification notes
          </label>
          <textarea
            id="qualification-notes"
            rows={2}
            value={qualification.qualification_notes}
            onChange={(event) =>
              setQualification((current) => ({
                ...current,
                qualification_notes: event.target.value,
              }))
            }
            className={inputClass}
            placeholder="Manual verification notes, open questions or follow-up required."
          />
        </div>
        <div className="space-y-2">
          <div>
            <label className={labelClass} htmlFor="qualification-matched">
              Matched criteria (one per line)
            </label>
            <textarea
              id="qualification-matched"
              rows={2}
              value={qualification.matched_criteria}
              onChange={(event) =>
                setQualification((current) => ({
                  ...current,
                  matched_criteria: event.target.value,
                }))
              }
              className={inputClass}
              placeholder="Industry: B2B SaaS"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="qualification-unknown">
              Unknown criteria
            </label>
            <textarea
              id="qualification-unknown"
              rows={2}
              value={qualification.unknown_criteria}
              onChange={(event) =>
                setQualification((current) => ({
                  ...current,
                  unknown_criteria: event.target.value,
                }))
              }
              className={inputClass}
              placeholder="Current revenue"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="qualification-mismatched">
              Mismatched criteria
            </label>
            <textarea
              id="qualification-mismatched"
              rows={2}
              value={qualification.mismatched_criteria}
              onChange={(event) =>
                setQualification((current) => ({
                  ...current,
                  mismatched_criteria: event.target.value,
                }))
              }
              className={inputClass}
              placeholder="Country outside target market"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-on-surface-variant">
            {lead.qualified_at
              ? `Last qualified ${new Date(lead.qualified_at).toLocaleString()}`
              : "Not yet qualified"}
          </span>
          <button
            type="submit"
            disabled={qualifying}
            className="h-8 rounded-lg bg-secondary px-3 text-[11px] font-semibold text-on-secondary disabled:opacity-60"
          >
            {qualifying ? "Saving…" : "Save qualification"}
          </button>
        </div>
      </form>
      </fieldset>
    </div>
  );
}
