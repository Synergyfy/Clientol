"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import type {
  Contact,
  CurrentEmployment,
  Employment,
  Lead,
  ObservationSource,
  Organisation,
  SourceObservation,
} from "@/lib/intelligence-types";
import { canManageLeads, canReadSources } from "@/lib/permissions";

interface ContactDetailDrawerProps {
  contact: Contact;
  organisationId?: string;
  onClose: () => void;
  onLeadCreated?: (lead: Lead) => void;
  onMessage?: (message: string) => void;
}

const FIELD_LABELS: Record<string, string> = {
  full_name: "Full name",
  email: "Professional email",
  email_verification_status: "Email verification status",
  phone: "Phone number",
  profile_url: "Professional profile URL",
  title: "Contact title",
  job_title: "Job title",
  department: "Department",
  seniority: "Seniority",
  organisation_id: "Organisation association",
  employment_status: "Employment status",
  start_date: "Employment start date",
  end_date: "Employment end date",
};

function fieldLabel(value: string | null): string {
  if (!value) return "General record";
  return (
    FIELD_LABELS[value] ??
    value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function formatDateTime(value: string | null): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

function verificationClasses(status: Contact["email_verification_status"]): string {
  if (status === "verified") return "bg-secondary-container text-on-secondary-container";
  if (status === "risky" || status === "invalid") {
    return "bg-error-container/40 text-error";
  }
  return "bg-surface-container-high text-on-surface-variant";
}

function provenanceClasses(kind: ObservationSource["provenance_kind"]): string {
  if (kind === "manual") return "bg-surface-container-high text-on-surface-variant";
  if (kind === "customer_provided") {
    return "bg-secondary-container text-on-secondary-container";
  }
  if (kind === "external") {
    return "bg-primary-fixed/50 text-on-primary-fixed-variant";
  }
  return "bg-surface-container text-on-surface-variant";
}

function provenanceLabel(kind: ObservationSource["provenance_kind"]): string {
  if (kind === "manual") return "Manual entry";
  if (kind === "customer_provided") return "Customer-provided";
  if (kind === "external") return "External source";
  return "Other source";
}

function employmentLabel(status: Employment["employment_status"]): string {
  if (status === "current") return "Current";
  if (status === "former") return "Former";
  return "Unknown";
}

function ObservationList({
  title,
  observations,
  employmentById,
  organisationName,
}: {
  title: string;
  observations: SourceObservation[];
  employmentById: Map<string, Employment>;
  organisationName: (organisationId: string) => string;
}) {
  if (observations.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
          {title}
        </p>
        <span className="text-[10px] text-outline">
          {observations.length} observation{observations.length === 1 ? "" : "s"}
        </span>
      </div>
      <ul className="space-y-2">
        {observations.map((observation) => {
          const employment = observation.contact_organisation_id
            ? employmentById.get(observation.contact_organisation_id)
            : null;
          return (
            <li
              key={observation.id}
              className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-on-surface">
                    {fieldLabel(observation.field_name)}
                  </p>
                  <p className="mt-1 break-words text-xs text-on-surface">
                    {observation.field_value ?? "No value recorded"}
                  </p>
                  {employment && (
                    <p className="mt-1 text-[10px] text-on-surface-variant">
                      {organisationName(employment.organisation_id)}
                      {employment.job_title ? ` · ${employment.job_title}` : ""}
                    </p>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${provenanceClasses(
                    observation.data_source.provenance_kind
                  )}`}
                >
                  {provenanceLabel(observation.data_source.provenance_kind)}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-on-surface-variant">
                <span>{observation.data_source.name}</span>
                <span>
                  Type: {observation.data_source.source_type.replaceAll("_", " ")}
                </span>
                <span>Access: {observation.access_method.replaceAll("_", " ")}</span>
                <span>Retrieved: {formatDateTime(observation.retrieved_at)}</span>
                <span>
                  {observation.last_verified_at
                    ? `Last verified: ${formatDateTime(observation.last_verified_at)}`
                    : "Not independently verified"}
                </span>
                <span>Confidence: {observation.confidence}</span>
              </div>

              {(observation.source_record_id || observation.record_url) && (
                <p className="mt-1 break-all text-[10px] text-on-surface-variant">
                  {observation.record_url ? (
                    <a
                      href={observation.record_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary hover:underline"
                    >
                      {observation.source_record_id ?? observation.record_url}
                    </a>
                  ) : (
                    <>Source record: {observation.source_record_id}</>
                  )}
                </p>
              )}

              {observation.attribution && (
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  Attribution: {observation.attribution}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function ContactDetailDrawer({
  contact,
  organisationId,
  onClose,
  onLeadCreated,
  onMessage,
}: ContactDetailDrawerProps) {
  const { api, workspace } = useWorkspace();
  const [employments, setEmployments] = useState<Employment[]>([]);
  const [organisationNames, setOrganisationNames] = useState<
    Record<string, string>
  >({});
  const organisationCache = useRef<Map<string, Organisation | null>>(new Map());
  const [observations, setObservations] = useState<SourceObservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [observationsLoading, setObservationsLoading] = useState(true);
  const [observationsError, setObservationsError] = useState<string | null>(null);
  const [observationTotal, setObservationTotal] = useState(0);
  const [observationOffset, setObservationOffset] = useState(0);
  const observationLimit = 20;
  const [leadCreating, setLeadCreating] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [createdLead, setCreatedLead] = useState<Lead | null>(null);

  const load = useCallback(async () => {
    if (!workspace) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const employmentList = await api.get<Employment[]>(
        `/workspaces/${workspace.id}/contacts/${contact.id}/employments`
      );
      setEmployments(employmentList);

      const organisationIds = Array.from(
        new Set(employmentList.map((employment) => employment.organisation_id))
      );
      const missingIds = organisationIds.filter(
        (id) =>
          !organisationCache.current.has(id) &&
          contact.current_employment?.organisation_id !== id
      );
      const resolved = await Promise.all(
        missingIds.map(async (id) => {
          try {
            const organisation = await api.get<Organisation>(
              `/workspaces/${workspace.id}/organisations/${id}`
            );
            return [id, organisation] as const;
          } catch {
            return [id, null] as const;
          }
        })
      );
      for (const [id, organisation] of resolved) {
        organisationCache.current.set(id, organisation);
      }

      const names: Record<string, string> = {};
      for (const id of organisationIds) {
        const cached = organisationCache.current.get(id);
        if (cached) {
          names[id] = cached.name;
        } else if (contact.current_employment?.organisation_id === id) {
          names[id] = contact.current_employment.organisation_name;
        }
      }
      setOrganisationNames(names);
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load the contact record.")
      );
    } finally {
      setLoading(false);
    }
  }, [api, contact.current_employment, contact.id, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const loadObservations = useCallback(async () => {
    if (!workspace) {
      setObservationsLoading(false);
      return;
    }
    if (!canReadSources(workspace.role)) {
      setObservations([]);
      setObservationTotal(0);
      setObservationsLoading(false);
      return;
    }
    setObservationsLoading(true);
    setObservationsError(null);
    try {
      const response = await api.getWithMeta<SourceObservation[]>(
        `/workspaces/${workspace.id}/source-observations` +
          `?contact_id=${encodeURIComponent(contact.id)}` +
          `&include_employment=true&limit=${observationLimit}` +
          `&offset=${observationOffset}`
      );
      setObservations(response.data);
      const headerTotal = response.headers.get("X-Total-Count");
      const parsedTotal =
        headerTotal !== null ? Number(headerTotal) : response.data.length;
      setObservationTotal(
        Number.isFinite(parsedTotal) ? parsedTotal : response.data.length
      );
    } catch (observationError) {
      setObservations([]);
      setObservationTotal(0);
      setObservationsError(
        formatApiError(
          observationError,
          "Unable to load provenance evidence for this contact."
        )
      );
    } finally {
      setObservationsLoading(false);
    }
  }, [api, contact.id, observationLimit, observationOffset, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadObservations();
  }, [loadObservations]);

  const currentEmployment: CurrentEmployment | null = useMemo(() => {
    const current = employments.find(
      (employment) => employment.employment_status === "current"
    );
    if (!current) return contact.current_employment;
    return {
      organisation_id: current.organisation_id,
      organisation_name:
        organisationNames[current.organisation_id] ??
        contact.current_employment?.organisation_name ??
        "Organisation unavailable",
      job_title: current.job_title,
      department: current.department,
      seniority: current.seniority,
      employment_status: current.employment_status,
      start_date: current.start_date,
    };
  }, [contact.current_employment, employments, organisationNames]);

  const employmentById = useMemo(
    () => new Map(employments.map((employment) => [employment.id, employment])),
    [employments]
  );

  const organisationName = useCallback(
    (organisationId: string) => {
      const name = organisationNames[organisationId];
      if (name) return name;
      if (contact.current_employment?.organisation_id === organisationId) {
        return contact.current_employment.organisation_name;
      }
      return "Organisation unavailable";
    },
    [contact.current_employment, organisationNames]
  );

  const contactObservations = observations.filter(
    (observation) => observation.entity_type === "contact"
  );
  const employmentObservations = observations.filter(
    (observation) => observation.entity_type === "employment"
  );
  const observationPageCount = Math.max(
    1,
    Math.ceil(observationTotal / observationLimit)
  );
  const currentObservationPage =
    Math.floor(observationOffset / observationLimit) + 1;
  const hasMoreObservations =
    observationOffset + observations.length < observationTotal;
  const showingFrom =
    observationTotal === 0
      ? 0
      : Math.min(observationOffset + 1, observationTotal);
  const showingTo = Math.min(
    observationOffset + observations.length,
    observationTotal
  );

  const createLead = async () => {
    if (!workspace || leadCreating) return;
    setLeadCreating(true);
    setLeadError(null);
    try {
      const lead = await api.post<Lead>(`/workspaces/${workspace.id}/leads`, {
        contact_id: contact.id,
        organisation_id:
          currentEmployment?.organisation_id ?? organisationId ?? null,
        display_name: contact.full_name,
        source: "contact",
      });
      setCreatedLead(lead);
      onLeadCreated?.(lead);
      onMessage?.("Lead created. Open Leads to review it.");
    } catch (createError) {
      setLeadError(
        formatApiError(createError, "Unable to create a workspace lead.")
      );
    } finally {
      setLeadCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-on-surface/40 backdrop-blur-xs md:flex-row md:justify-end">
      <button
        type="button"
        aria-label="Close contact detail"
        className="absolute inset-0 cursor-default"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Contact details for ${contact.full_name}`}
        className="relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface-container-lowest shadow-2xl md:h-full md:max-h-full md:max-w-xl md:rounded-none"
      >
        <div className="flex items-center justify-between border-b border-outline-variant/20 p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Contact intelligence
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
            aria-label="Close"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div>
            <h3 className="text-base font-bold text-on-surface">{contact.full_name}</h3>
            <p className="mt-1 text-xs text-on-surface-variant">
              {currentEmployment
                ? `${currentEmployment.job_title ?? "Role not recorded"} · ${
                    currentEmployment.organisation_name
                  }`
                : "No current employment recorded"}
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
              {error}
            </div>
          )}

          <section className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
              Contact details
            </p>
            <div className="mt-2 space-y-1.5 text-xs text-on-surface">
              <p>
                <span className="text-on-surface-variant">Email: </span>
                {contact.email ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {contact.email}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${verificationClasses(
                        contact.email_verification_status
                      )}`}
                    >
                      {contact.email_verification_status}
                    </span>
                  </span>
                ) : (
                  "Not recorded"
                )}
              </p>
              <p>
                <span className="text-on-surface-variant">Phone: </span>
                {contact.phone ?? "Not recorded"}
              </p>
              <p>
                <span className="text-on-surface-variant">Location: </span>
                {[contact.city, contact.region, contact.country]
                  .filter(Boolean)
                  .join(", ") || "Not recorded"}
              </p>
              <p>
                <span className="text-on-surface-variant">Profile: </span>
                {contact.profile_url ? (
                  <a
                    href={contact.profile_url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-primary hover:underline"
                  >
                    {contact.profile_url}
                  </a>
                ) : (
                  "Not recorded"
                )}
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                Employment history
              </p>
              <span className="text-[10px] text-outline">
                {loading ? "Loading…" : `${employments.length} record(s)`}
              </span>
            </div>
            {!loading && employments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-4 text-xs text-on-surface-variant">
                No employment relationships recorded.
              </p>
            ) : (
              <ul className="space-y-2">
                {employments.map((employment) => (
                  <li
                    key={employment.id}
                    className={`rounded-xl border p-3 ${
                      employment.employment_status === "current"
                        ? "border-primary/25 bg-primary-fixed/20"
                        : "border-outline-variant/25 bg-surface-container-lowest"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-on-surface">
                          {organisationName(employment.organisation_id)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-on-surface-variant">
                          {[
                            employment.job_title,
                            employment.department,
                            employment.seniority,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "No role details"}
                        </p>
                      </div>
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                        {employmentLabel(employment.employment_status)}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-on-surface-variant">
                      {employment.start_date
                        ? `Started ${formatDate(employment.start_date)}`
                        : "Start date not recorded"}
                      {employment.end_date
                        ? ` · Ended ${formatDate(employment.end_date)}`
                        : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 border-t border-outline-variant/25 pt-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                Provenance evidence
              </p>
              <p className="mt-1 text-[10px] text-on-surface-variant">
                An observation records what was entered or retrieved. It does not by
                itself prove that a value is verified or still current.
              </p>
            </div>

            {!canReadSources(workspace?.role) ? (
              <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
                Your role does not include access to source evidence.
              </p>
            ) : observationsError ? (
              <div className="space-y-2">
                <p className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
                  {observationsError}
                </p>
                <button
                  type="button"
                  onClick={() => void loadObservations()}
                  className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant"
                >
                  Try again
                </button>
              </div>
            ) : observationsLoading ? (
              <p className="text-xs text-on-surface-variant">Loading evidence…</p>
            ) : observationTotal === 0 ? (
              <p className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-4 text-xs text-on-surface-variant">
                No provenance evidence has been recorded for this contact.
              </p>
            ) : (
              <>
                {observations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-4 text-xs text-on-surface-variant">
                    No observations on this page.
                  </p>
                ) : (
                  <>
                    <ObservationList
                      title="Contact evidence"
                      observations={contactObservations}
                      employmentById={employmentById}
                      organisationName={organisationName}
                    />
                    <ObservationList
                      title="Employment evidence"
                      observations={employmentObservations}
                      employmentById={employmentById}
                      organisationName={organisationName}
                    />
                  </>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2">
                  <p className="text-[10px] text-on-surface-variant">
                    Showing {showingFrom}–{showingTo} of {observationTotal} observation
                    {observationTotal === 1 ? "" : "s"}
                    {hasMoreObservations ? " · more evidence exists" : ""}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setObservationOffset(
                          Math.max(0, observationOffset - observationLimit)
                        )
                      }
                      disabled={observationOffset === 0 || observationsLoading}
                      className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-[10px] text-on-surface-variant">
                      Page {currentObservationPage} of {observationPageCount}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setObservationOffset(observationOffset + observationLimit)
                      }
                      disabled={!hasMoreObservations || observationsLoading}
                      className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="border-t border-outline-variant/25 pt-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
              Workspace lead
            </p>
            {createdLead ? (
              <div className="mt-2 rounded-xl border border-secondary/25 bg-secondary-container/30 p-3">
                <p className="text-xs font-semibold text-on-surface">
                  Lead created for {contact.full_name}.
                </p>
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  The lead is not automatically qualified or marked outreach-eligible.
                </p>
                <Link
                  href="/leads"
                  className="mt-2 inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
                >
                  Open Leads
                  <span className="material-symbols-outlined text-[15px]">
                    arrow_forward
                  </span>
                </Link>
              </div>
            ) : canManageLeads(workspace?.role) ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void createLead()}
                  disabled={leadCreating}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    person_add
                  </span>
                  {leadCreating ? "Creating…" : "Create workspace lead"}
                </button>
                <p className="text-[10px] text-on-surface-variant">
                  The API rejects an existing active lead for this contact.
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-on-surface-variant">
                Your role can view this contact but cannot create a workspace lead.
              </p>
            )}
            {leadError && (
              <p className="mt-2 rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
                {leadError}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
