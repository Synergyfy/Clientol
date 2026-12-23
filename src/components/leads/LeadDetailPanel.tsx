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
import {
  LEAD_PRIORITY_OPTIONS,
  LEAD_STATUS_OPTIONS,
  QUALIFICATION_METHOD_OPTIONS,
  QUALIFICATION_STATUS_OPTIONS,
  emptyToNull,
  qualificationToInput,
  splitCriteria,
  type Contact,
  type DuplicateCandidate,
  type Lead,
  type LeadQualificationInput,
  type LeadStatus,
  type Organisation,
  type OrganisationDuplicateReview,
} from "@/lib/intelligence-types";
import {
  LEAD_STAGE_STYLES,
  formatLeadDate,
  leadStageLabel,
  qualificationLabel,
  qualificationTone,
} from "@/lib/lead-display";

interface LeadDetailPanelProps {
  lead: Lead;
  organisation: Organisation | null;
  contact: Contact | null;
  canManage: boolean;
  onBack: () => void;
  onUpdated: (lead: Lead) => void;
  onArchived: () => void;
  onSuccess: (message: string) => void;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

export default function LeadDetailPanel({
  lead,
  organisation,
  contact,
  canManage,
  onBack,
  onUpdated,
  onArchived,
  onSuccess,
}: LeadDetailPanelProps) {
  const { api, workspace } = useWorkspace();
  const [details, setDetails] = useState({
    status: lead.status,
    priority: lead.priority,
    source: lead.source ?? "",
    notes: lead.notes ?? "",
  });
  const [qualification, setQualification] = useState<LeadQualificationInput>(
    qualificationToInput(lead)
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [savingQualification, setSavingQualification] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [assessment, setAssessment] = useState<IcpAssessment | null>(null);
  const [assessmentLoading, setAssessmentLoading] = useState(true);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);

  const [duplicateCandidates, setDuplicateCandidates] = useState<
    DuplicateCandidate[]
  >([]);
  const [duplicatesLoading, setDuplicatesLoading] = useState(false);
  const [duplicatesError, setDuplicatesError] = useState<string | null>(null);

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
  }, [api, lead.id, workspace]);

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
  }, [api, lead.organisation_id, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDuplicates();
  }, [loadDuplicates]);

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || savingDetails) return;
    setSavingDetails(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.patch<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}`,
        {
          status: details.status,
          priority: details.priority,
          source: emptyToNull(details.source),
          notes: emptyToNull(details.notes),
        }
      );
      onUpdated(updated);
      setFeedback("Lead details saved.");
      onSuccess("Lead details saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to update the lead."));
    } finally {
      setSavingDetails(false);
    }
  };

  const saveQualification = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || savingQualification) return;
    setSavingQualification(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.post<Lead>(
        `/workspaces/${workspace.id}/leads/${lead.id}/qualify`,
        {
          qualification_status: qualification.qualification_status,
          qualification_method: qualification.qualification_method,
          qualification_reason: emptyToNull(qualification.qualification_reason),
          qualification_notes: emptyToNull(qualification.qualification_notes),
          icp_id: lead.icp_id,
          matched_criteria: splitCriteria(qualification.matched_criteria),
          unknown_criteria: splitCriteria(qualification.unknown_criteria),
          mismatched_criteria: splitCriteria(qualification.mismatched_criteria),
        }
      );
      onUpdated(updated);
      setFeedback("Qualification saved.");
      onSuccess("Qualification saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save qualification."));
    } finally {
      setSavingQualification(false);
    }
  };

  const archiveLead = async () => {
    if (!workspace || archiving) return;
    setArchiving(true);
    setError(null);
    try {
      await api.patch<Lead>(`/workspaces/${workspace.id}/leads/${lead.id}`, {
        archived: true,
      });
      onArchived();
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to archive the lead."));
    } finally {
      setArchiving(false);
    }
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
      setFeedback("Lead linked to the selected organisation.");
      onSuccess("Lead linked.");
      await loadAssessment();
      await loadDuplicates();
    } catch (linkError) {
      setError(
        formatApiError(linkError, "Unable to link the lead to that organisation.")
      );
    } finally {
      setLinkingId(null);
    }
  };

  const copyAssessmentCriteria = (criteria: AssessmentCriterion[]) => {
    const format = (items: AssessmentCriterion[]) =>
      items
        .map(
          (criterion) =>
            `${criterion.label}: ${
              criterion.observed ?? criterion.expected ?? criterion.status
            }`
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

  const location = [
    organisation?.city,
    organisation?.region,
    organisation?.country,
  ]
    .filter(Boolean)
    .join(", ");
  const contactName = contact?.full_name ?? null;
  const guidance =
    lead.qualification_status === "unreviewed" ||
    lead.qualification_status === "needs_review"
      ? "Review the available information and record a qualification decision below."
      : lead.qualification_status === "qualified"
        ? "Qualification is recorded. Keep the stage and notes up to date as you manage this lead."
        : "This lead is marked unqualified. Update the decision if new information changes it.";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface"
        >
          <span className="material-symbols-outlined text-[17px]">
            arrow_back
          </span>
          Back to leads
        </button>
      </div>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words text-base font-extrabold text-on-surface">
                {organisation?.name ?? lead.display_name}
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${LEAD_STAGE_STYLES[lead.status]}`}
              >
                {leadStageLabel(lead.status)}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${qualificationTone(
                  lead.qualification_status
                )}`}
              >
                {qualificationLabel(lead.qualification_status)}
              </span>
            </div>
            {organisation &&
            lead.display_name &&
            lead.display_name !== organisation.name ? (
              <p className="mt-0.5 break-words text-xs text-on-surface-variant">
                {lead.display_name}
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">
              {contactName ? (
                <span>
                  Contact:{" "}
                  <strong className="font-semibold text-on-surface">
                    {contactName}
                  </strong>
                  {contact?.job_title ? ` · ${contact.job_title}` : ""}
                </span>
              ) : (
                <span>No contact linked</span>
              )}
              {location ? <span>{location}</span> : null}
              {lead.source ? <span>Source: {lead.source}</span> : null}
            </div>
            {contact?.email ? (
              <p className="mt-1 break-all text-[11px] text-primary">
                {contact.email}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
            Next step guidance
          </p>
          <p className="mt-1 text-xs leading-relaxed text-on-surface">
            {guidance}
          </p>
          <p className="mt-1 text-[10px] text-outline">
            Guidance is derived from the current qualification status; it is not
            a saved task.
          </p>
        </div>

        {!canManage ? (
          <p className="mt-3 rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
            Read-only: your role can view this lead but cannot edit or qualify
            it.
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error"
          >
            {error}
          </p>
        ) : null}
        {feedback ? (
          <p
            role="status"
            className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
          >
            {feedback}
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <fieldset disabled={!canManage} className="m-0 min-w-0 border-0 p-0">
          <form onSubmit={saveDetails} className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                Stage &amp; details
              </h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Update the lead stage, priority, source or private workspace
                notes.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="lead-detail-stage">
                  Stage
                </label>
                <select
                  id="lead-detail-stage"
                  value={details.status}
                  onChange={(event) =>
                    setDetails((current) => ({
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
                <label className={labelClass} htmlFor="lead-detail-priority">
                  Priority
                </label>
                <select
                  id="lead-detail-priority"
                  value={details.priority}
                  onChange={(event) =>
                    setDetails((current) => ({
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
              <label className={labelClass} htmlFor="lead-detail-source">
                Source
              </label>
              <input
                id="lead-detail-source"
                value={details.source}
                onChange={(event) =>
                  setDetails((current) => ({
                    ...current,
                    source: event.target.value,
                  }))
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-detail-notes">
                Workspace notes
              </label>
              <textarea
                id="lead-detail-notes"
                rows={3}
                value={details.notes}
                onChange={(event) =>
                  setDetails((current) => ({
                    ...current,
                    notes: event.target.value,
                  }))
                }
                className={inputClass}
                placeholder="Private to this workspace."
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingDetails}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-xs font-bold text-on-primary disabled:opacity-60"
              >
                {savingDetails ? "Saving…" : "Save details"}
              </button>
            </div>
          </form>
        </fieldset>
      </section>

      <section
        id="lead-qualification"
        className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5"
      >
        <fieldset disabled={!canManage} className="m-0 min-w-0 border-0 p-0">
          <form onSubmit={saveQualification} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-on-surface">
                  Qualification
                </h3>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  Record an explicit qualification decision. Qualification does
                  not grant outreach permission.
                </p>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${qualificationTone(
                  lead.qualification_status
                )}`}
              >
                {qualificationLabel(lead.qualification_status)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="lead-qualification-decision">
                  Decision
                </label>
                <select
                  id="lead-qualification-decision"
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
                <label className={labelClass} htmlFor="lead-qualification-method">
                  Method
                </label>
                <select
                  id="lead-qualification-method"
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
              <label className={labelClass} htmlFor="lead-qualification-reason">
                Reason
              </label>
              <textarea
                id="lead-qualification-reason"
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
              <label className={labelClass} htmlFor="lead-qualification-notes">
                Qualification notes
              </label>
              <textarea
                id="lead-qualification-notes"
                rows={2}
                value={qualification.qualification_notes}
                onChange={(event) =>
                  setQualification((current) => ({
                    ...current,
                    qualification_notes: event.target.value,
                  }))
                }
                className={inputClass}
                placeholder="Open questions or follow-up required."
              />
            </div>

            <details className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <summary className="cursor-pointer text-xs font-bold text-on-surface">
                Criteria details (optional)
              </summary>
              <div className="mt-2 space-y-3">
                <div>
                  <label
                    className={labelClass}
                    htmlFor="lead-qualification-matched"
                  >
                    Matched criteria (one per line)
                  </label>
                  <textarea
                    id="lead-qualification-matched"
                    rows={2}
                    value={qualification.matched_criteria}
                    onChange={(event) =>
                      setQualification((current) => ({
                        ...current,
                        matched_criteria: event.target.value,
                      }))
                    }
                    className={inputClass}
                    placeholder="Industry: Hospitality"
                  />
                </div>
                <div>
                  <label
                    className={labelClass}
                    htmlFor="lead-qualification-unknown"
                  >
                    Unknown criteria
                  </label>
                  <textarea
                    id="lead-qualification-unknown"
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
                  <label
                    className={labelClass}
                    htmlFor="lead-qualification-mismatched"
                  >
                    Mismatched criteria
                  </label>
                  <textarea
                    id="lead-qualification-mismatched"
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
            </details>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-on-surface-variant">
                {lead.qualified_at
                  ? `Last decision recorded ${formatLeadDate(lead.qualified_at)}`
                  : "Not yet reviewed"}
              </span>
              <button
                type="submit"
                disabled={savingQualification}
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-secondary px-4 text-xs font-bold text-on-secondary disabled:opacity-60"
              >
                {savingQualification ? "Saving…" : "Save qualification"}
              </button>
            </div>
          </form>
        </fieldset>
      </section>

      <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-on-surface">
          Assessment &amp; readiness signals
        </summary>
        <div className="mt-3 space-y-3">
          {assessmentLoading ? (
            <p className="text-[11px] text-on-surface-variant">
              Loading automated ICP assessment…
            </p>
          ) : null}
          {assessmentError ? (
            <p className="text-[11px] text-error">{assessmentError}</p>
          ) : null}
          {!assessmentLoading && !assessmentError && assessment ? (
            <AssessmentPanel
              assessment={assessment}
              onCopyCriteria={copyAssessmentCriteria}
            />
          ) : null}
          {!assessmentLoading && !assessmentError && !assessment ? (
            <p className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
              No automated ICP assessment is available for this lead yet.
            </p>
          ) : null}
          <ReadinessBaselineCard leadId={lead.id} />
        </div>
      </details>

      <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-on-surface">
          More actions
        </summary>
        <div className="mt-3 space-y-4">
          <div>
            <p className="text-xs font-bold text-on-surface">
              Convert to opportunity
            </p>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Create a commercial opportunity from this lead when it is ready
              for pipeline tracking.
            </p>
            <div className="mt-2">
              <ConvertToOpportunityButton
                defaultTitle={lead.display_name}
                workspaceLeadId={lead.id}
                organisationId={lead.organisation_id}
                contactId={lead.contact_id}
                buttonLabel="Convert Lead to Opportunity"
              />
            </div>
          </div>

          {lead.organisation_id ? (
            <div className="border-t border-outline-variant/20 pt-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-on-surface">
                    Duplicate review
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    Read-only inspection. Nothing is merged automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadDuplicates()}
                  className="min-h-9 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant"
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
                <ul className="mt-2 space-y-2">
                  {duplicateCandidates.map((candidate) => (
                    <li
                      key={candidate.organisation_id}
                      className="rounded-lg border border-outline-variant/20 bg-surface-container-low p-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold text-on-surface">
                            {candidate.name}
                          </p>
                          <p className="text-[10px] text-on-surface-variant">
                            {[candidate.city, candidate.country]
                              .filter(Boolean)
                              .join(", ") || "No location"}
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
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => void linkToOrganisation(candidate)}
                            disabled={linkingId === candidate.organisation_id}
                            className="min-h-9 rounded-lg border border-primary/30 bg-primary-fixed/30 px-2.5 text-[10px] font-semibold text-primary disabled:opacity-50"
                          >
                            {linkingId === candidate.organisation_id
                              ? "Linking…"
                              : "Link lead here"}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {canManage ? (
            <div className="border-t border-outline-variant/20 pt-3">
              <p className="text-xs font-bold text-error">Archive lead</p>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Archives remove the lead from active lists without deleting its
                record.
              </p>
              {confirmArchive ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void archiveLead()}
                    disabled={archiving}
                    className="min-h-10 rounded-lg border border-error/30 bg-error-container/30 px-3 text-[11px] font-bold text-error disabled:opacity-50"
                  >
                    {archiving ? "Archiving…" : "Confirm archive"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmArchive(false)}
                    disabled={archiving}
                    className="min-h-10 rounded-lg border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmArchive(true)}
                  className="mt-2 min-h-10 rounded-lg border border-error/30 px-3 text-[11px] font-bold text-error hover:bg-error-container/20"
                >
                  Archive lead
                </button>
              )}
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}
