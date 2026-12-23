"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import LeadDetailPanel from "@/components/leads/LeadDetailPanel";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  EMPTY_LEAD,
  LEAD_PRIORITY_OPTIONS,
  LEAD_STATUS_OPTIONS,
  type Contact,
  type Lead,
  type LeadInput,
  type LeadStatus,
  type Organisation,
  type QualificationStatus,
  emptyToNull,
} from "@/lib/intelligence-types";
import {
  LEAD_STAGE_STYLES,
  formatLeadDate,
  leadStageLabel,
  qualificationLabel,
  qualificationTone,
} from "@/lib/lead-display";
import { canManageLeads } from "@/lib/permissions";

interface LeadsManagerProps {
  leads: Lead[];
  organisations: Organisation[];
  contacts: Contact[];
  selectedLeadId: string | null;
  onSelectLead: (leadId: string | null) => void;
  onChange: (leads: Lead[]) => void;
  onSuccess: (message: string) => void;
}

type QualificationView = "all" | "needs_review" | "qualified" | "unqualified";

const QUALIFICATION_VIEWS: Array<{
  value: QualificationView;
  label: string;
}> = [
  { value: "all", label: "All leads" },
  { value: "needs_review", label: "Needs review" },
  { value: "qualified", label: "Qualified" },
  { value: "unqualified", label: "Unqualified" },
];

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

function isReviewStatus(status: QualificationStatus): boolean {
  return status === "unreviewed" || status === "needs_review";
}

export default function LeadsManager({
  leads,
  organisations,
  contacts,
  selectedLeadId,
  onSelectLead,
  onChange,
  onSuccess,
}: LeadsManagerProps) {
  const { api, workspace } = useWorkspace();
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<LeadStatus | "">("");
  const [qualificationView, setQualificationView] =
    useState<QualificationView>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<LeadInput>({ ...EMPTY_LEAD });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const canManage = canManageLeads(workspace?.role);

  const activeLeads = useMemo(
    () => leads.filter((lead) => !lead.archived_at),
    [leads]
  );

  const organisationById = useMemo(
    () => new Map(organisations.map((organisation) => [organisation.id, organisation])),
    [organisations]
  );
  const contactById = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts]
  );

  const searchTerm = search.trim().toLowerCase();
  const visibleLeads = useMemo(() => {
    return activeLeads.filter((lead) => {
      if (stageFilter && lead.status !== stageFilter) return false;
      if (
        qualificationView === "needs_review" &&
        !isReviewStatus(lead.qualification_status)
      ) {
        return false;
      }
      if (
        qualificationView === "qualified" &&
        lead.qualification_status !== "qualified"
      ) {
        return false;
      }
      if (
        qualificationView === "unqualified" &&
        lead.qualification_status !== "unqualified"
      ) {
        return false;
      }
      if (!searchTerm) return true;
      const organisation = lead.organisation_id
        ? organisationById.get(lead.organisation_id)
        : null;
      const contact = lead.contact_id ? contactById.get(lead.contact_id) : null;
      return [lead.display_name, organisation?.name, contact?.full_name]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(searchTerm));
    });
  }, [
    activeLeads,
    contactById,
    organisationById,
    qualificationView,
    searchTerm,
    stageFilter,
  ]);

  const selectedLead =
    leads.find((lead) => lead.id === selectedLeadId && !lead.archived_at) ??
    null;
  const selectedOrganisation = selectedLead?.organisation_id
    ? organisationById.get(selectedLead.organisation_id) ?? null
    : null;
  const selectedContact = selectedLead?.contact_id
    ? contactById.get(selectedLead.contact_id) ?? null
    : null;

  const needsReviewCount = activeLeads.filter((lead) =>
    isReviewStatus(lead.qualification_status)
  ).length;
  const qualifiedCount = activeLeads.filter(
    (lead) => lead.qualification_status === "qualified"
  ).length;
  const unqualifiedCount = activeLeads.filter(
    (lead) => lead.qualification_status === "unqualified"
  ).length;

  const hasFilters =
    Boolean(searchTerm) || Boolean(stageFilter) || qualificationView !== "all";

  const clearFilters = () => {
    setSearch("");
    setStageFilter("");
    setQualificationView("all");
  };

  const setCreateField = <K extends keyof LeadInput>(
    key: K,
    value: LeadInput[K]
  ) => setCreateForm((current) => ({ ...current, [key]: value }));

  const resetCreate = () => {
    setCreateForm({ ...EMPTY_LEAD });
    setCreateError(null);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || creating) return;
    if (
      !createForm.display_name.trim() &&
      !createForm.organisation_id &&
      !createForm.contact_id
    ) {
      setCreateError("Choose an organisation or contact, or enter a lead name.");
      return;
    }
    setCreating(true);
    setCreateError(null);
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
      setShowCreate(false);
      resetCreate();
      onSuccess("Lead created.");
      onSelectLead(created.id);
    } catch (saveError) {
      setCreateError(formatApiError(saveError, "Unable to create the lead."));
    } finally {
      setCreating(false);
    }
  };

  const updateLead = (updated: Lead) => {
    onChange(leads.map((lead) => (lead.id === updated.id ? updated : lead)));
  };

  const archiveSelectedLead = () => {
    if (!selectedLead) return;
    onChange(leads.filter((lead) => lead.id !== selectedLead.id));
    onSelectLead(null);
    onSuccess("Lead archived.");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-on-surface">Your saved prospects</h2>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              See who each prospect is, their contact details and whether they
              are ready for outreach.
            </p>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={() => {
                setShowCreate((current) => !current);
                setCreateError(null);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
            >
              <span className="material-symbols-outlined text-[16px]">
                {showCreate ? "close" : "add"}
              </span>
              {showCreate ? "Cancel" : "New lead"}
            </button>
          ) : null}
        </div>

        {!canManage ? (
          <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
            Read-only: your role can view leads but cannot create, edit or
            qualify them.
          </p>
        ) : null}

        <div>
          <label htmlFor="leads-search" className="sr-only">
            Search leads by business or contact name
          </label>
          <div className="relative">
            <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline">
              search
            </span>
            <input
              id="leads-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by business or contact name"
              className={`${inputClass} min-h-11 pl-9 text-sm sm:min-h-10`}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUALIFICATION_VIEWS.map((view) => {
            const count =
              view.value === "all"
                ? activeLeads.length
                : view.value === "needs_review"
                  ? needsReviewCount
                  : view.value === "qualified"
                    ? qualifiedCount
                    : unqualifiedCount;
            const active = qualificationView === view.value;
            return (
              <button
                key={view.value}
                type="button"
                aria-pressed={active}
                onClick={() => setQualificationView(view.value)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold ${
                  active
                    ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                    : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {view.label}
                <span className="text-[10px] opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="leads-stage-filter" className="text-[10px] font-bold uppercase tracking-wider text-outline">
            Stage
          </label>
          <select
            id="leads-stage-filter"
            value={stageFilter}
            onChange={(event) =>
              setStageFilter(event.target.value as LeadStatus | "")
            }
            className="min-h-10 rounded-lg border border-outline-variant/35 bg-surface-container-low px-2.5 text-[11px] text-on-surface"
          >
            <option value="">All stages</option>
            {LEAD_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-9 rounded-lg px-2 text-[11px] font-semibold text-primary hover:underline"
            >
              Clear filters
            </button>
          ) : null}
          <span className="ml-auto text-[10px] text-on-surface-variant">
            Showing {visibleLeads.length} of {activeLeads.length}
          </span>
        </div>
      </div>

      {canManage && showCreate ? (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <h3 className="text-sm font-bold text-on-surface">New lead</h3>
          <p className="mt-0.5 text-[11px] text-on-surface-variant">
            Create a private workspace lead. Existing active leads for the same
            organisation or contact are blocked.
          </p>
          {createError ? (
            <p
              role="alert"
              className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
            >
              {createError}
            </p>
          ) : null}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="lead-create-name">
                Lead name
              </label>
              <input
                id="lead-create-name"
                value={createForm.display_name}
                onChange={(event) =>
                  setCreateField("display_name", event.target.value)
                }
                className={inputClass}
                placeholder="Leave blank to use the organisation or contact name"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="lead-create-org">
                Organisation
              </label>
              <select
                id="lead-create-org"
                value={createForm.organisation_id}
                onChange={(event) =>
                  setCreateField("organisation_id", event.target.value)
                }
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
              <label className={labelClass} htmlFor="lead-create-contact">
                Contact
              </label>
              <select
                id="lead-create-contact"
                value={createForm.contact_id}
                onChange={(event) =>
                  setCreateField("contact_id", event.target.value)
                }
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
              <label className={labelClass} htmlFor="lead-create-stage">
                Stage
              </label>
              <select
                id="lead-create-stage"
                value={createForm.status}
                onChange={(event) =>
                  setCreateField("status", event.target.value as LeadStatus)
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
              <label className={labelClass} htmlFor="lead-create-priority">
                Priority
              </label>
              <select
                id="lead-create-priority"
                value={createForm.priority}
                onChange={(event) =>
                  setCreateField(
                    "priority",
                    event.target.value as LeadInput["priority"]
                  )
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
              <label className={labelClass} htmlFor="lead-create-source">
                Lead source
              </label>
              <input
                id="lead-create-source"
                value={createForm.source}
                onChange={(event) =>
                  setCreateField("source", event.target.value)
                }
                className={inputClass}
                placeholder="manual, referral, imported list…"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="lead-create-notes">
                Workspace notes
              </label>
              <textarea
                id="lead-create-notes"
                rows={2}
                value={createForm.notes}
                onChange={(event) =>
                  setCreateField("notes", event.target.value)
                }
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
                className="min-h-10 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-10 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
              >
                {creating ? "Saving…" : "Create lead"}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
        <div className={selectedLeadId ? "hidden lg:block" : ""}>
          {visibleLeads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                folder_shared
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                {activeLeads.length === 0
                  ? "No leads yet"
                  : "No leads match these filters"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-on-surface-variant">
                {activeLeads.length === 0
                  ? "Save a business from Find Clients or add one manually to start reviewing prospects."
                  : "Try a different search term or clear the filters to see all active leads."}
              </p>
              <div className="mt-4 flex flex-col-reverse items-center justify-center gap-2 sm:flex-row">
                {activeLeads.length === 0 ? (
                  <Link
                    href="/people-discovery"
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
                  >
                    Find Potential Clients
                  </Link>
                ) : null}
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {visibleLeads.map((lead) => {
                const organisation = lead.organisation_id
                  ? organisationById.get(lead.organisation_id)
                  : null;
                const contact = lead.contact_id
                  ? contactById.get(lead.contact_id)
                  : null;
                const primaryName = organisation?.name ?? lead.display_name;
                const secondaryName =
                  contact?.full_name ??
                  (organisation && lead.display_name !== organisation.name
                    ? lead.display_name
                    : null);
                const location = [
                  organisation?.city ?? contact?.city,
                  organisation?.country ?? contact?.country,
                ]
                  .filter(Boolean)
                  .join(", ");
                const selected = selectedLeadId === lead.id;
                const needsReview = isReviewStatus(lead.qualification_status);
                const notes = lead.notes?.trim() ?? "";
                return (
                  <li key={lead.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectLead(lead.id)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                        selected
                          ? "border-primary/40 bg-primary-fixed/20"
                          : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-bold text-on-surface">
                            {primaryName}
                          </p>
                          {secondaryName ? (
                            <p className="mt-0.5 break-words text-[11px] text-on-surface-variant">
                              {secondaryName}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${LEAD_STAGE_STYLES[lead.status]}`}
                        >
                          {leadStageLabel(lead.status)}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${qualificationTone(
                            lead.qualification_status
                          )}`}
                        >
                          {qualificationLabel(lead.qualification_status)}
                        </span>
                        {location ? (
                          <span className="text-[10px] text-on-surface-variant">
                            {location}
                          </span>
                        ) : null}
                      </div>

                      {notes ? (
                        <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-on-surface-variant">
                          {notes}
                        </p>
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant">
                        <span>
                          {needsReview
                            ? "Next step: review qualification"
                            : `Priority: ${lead.priority}`}
                          {lead.source ? ` · ${lead.source}` : ""}
                        </span>
                        <span>{formatLeadDate(lead.last_activity_at)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className={selectedLeadId ? "" : "hidden lg:block"}>
          {selectedLead ? (
            <LeadDetailPanel
              key={selectedLead.id}
              lead={selectedLead}
              organisation={selectedOrganisation}
              contact={selectedContact}
              canManage={canManage}
              onBack={() => onSelectLead(null)}
              onUpdated={(updated) => {
                updateLead(updated);
              }}
              onArchived={archiveSelectedLead}
              onSuccess={onSuccess}
            />
          ) : selectedLeadId ? (
            <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                search_off
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                Lead not found
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                This lead may have been archived, removed or belong to another
                workspace.
              </p>
              <button
                type="button"
                onClick={() => onSelectLead(null)}
                className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
              >
                Back to leads
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                touch_app
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                Select a lead
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                Open a lead card to review details, stage and qualification.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
