"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import ContactCreateForm from "@/components/leads/ContactCreateForm";
import ContactDetailDrawer from "@/components/leads/ContactDetailDrawer";
import PeopleDiscoveryPanel from "@/components/leads/PeopleDiscoveryPanel";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import type {
  Contact,
  EmailVerificationStatus,
  EmploymentStatus,
  Organisation,
} from "@/lib/intelligence-types";
import { EMAIL_VERIFICATION_OPTIONS } from "@/lib/intelligence-types";
import { canManageContacts } from "@/lib/permissions";

interface OrganisationDetailProps {
  organisationId: string;
}

interface ContactFilters {
  search: string;
  title: string;
  department: string;
  seniority: string;
  employmentStatus: EmploymentStatus;
  hasEmail: "" | "true" | "false";
  emailVerificationStatus: "" | EmailVerificationStatus;
}

const DEFAULT_FILTERS: ContactFilters = {
  search: "",
  title: "",
  department: "",
  seniority: "",
  employmentStatus: "current",
  hasEmail: "",
  emailVerificationStatus: "",
};

const EMPLOYMENT_STATUS_OPTIONS: Array<{
  value: EmploymentStatus;
  label: string;
}> = [
  { value: "current", label: "Current" },
  { value: "former", label: "Former" },
  { value: "unknown", label: "Unknown" },
];

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

function verificationClasses(status: EmailVerificationStatus): string {
  if (status === "verified") return "bg-secondary-container text-on-secondary-container";
  if (status === "risky" || status === "invalid") {
    return "bg-error-container/40 text-error";
  }
  return "bg-surface-container-high text-on-surface-variant";
}

function detailValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not recorded";
  return String(value);
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

export default function OrganisationDetail({
  organisationId,
}: OrganisationDetailProps) {
  const { api, workspace } = useWorkspace();
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [organisationLoading, setOrganisationLoading] = useState(true);
  const [organisationError, setOrganisationError] = useState<string | null>(null);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);
  const limit = 20;

  const [draftFilters, setDraftFilters] = useState<ContactFilters>({
    ...DEFAULT_FILTERS,
  });
  const [appliedFilters, setAppliedFilters] = useState<ContactFilters>({
    ...DEFAULT_FILTERS,
  });
  const [showCreate, setShowCreate] = useState(false);
  const [showPeopleDiscovery, setShowPeopleDiscovery] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const canCreateContact = canManageContacts(workspace?.role);

  const loadOrganisation = useCallback(async () => {
    if (!workspace) {
      setOrganisationLoading(false);
      return;
    }
    setOrganisationLoading(true);
    setOrganisationError(null);
    try {
      const record = await api.get<Organisation>(
        `/workspaces/${workspace.id}/organisations/${organisationId}`
      );
      setOrganisation(record);
    } catch (loadError) {
      setOrganisation(null);
      setOrganisationError(
        formatApiError(loadError, "Unable to load the organisation.")
      );
    } finally {
      setOrganisationLoading(false);
    }
  }, [api, organisationId, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOrganisation();
  }, [loadOrganisation]);

  const loadContacts = useCallback(async () => {
    if (!workspace) {
      setContactsLoading(false);
      return;
    }
    setContactsLoading(true);
    setContactsError(null);
    try {
      const params = new URLSearchParams();
      params.set("organisation_id", organisationId);
      params.set("limit", String(limit));
      params.set("offset", String(offset));
      if (appliedFilters.search.trim()) {
        params.set("search", appliedFilters.search.trim());
      }
      if (appliedFilters.title.trim()) {
        params.set("title", appliedFilters.title.trim());
      }
      if (appliedFilters.department.trim()) {
        params.set("department", appliedFilters.department.trim());
      }
      if (appliedFilters.seniority.trim()) {
        params.set("seniority", appliedFilters.seniority.trim());
      }
      if (appliedFilters.employmentStatus) {
        params.set("employment_status", appliedFilters.employmentStatus);
      }
      if (appliedFilters.hasEmail) {
        params.set("has_email", appliedFilters.hasEmail);
      }
      if (appliedFilters.emailVerificationStatus) {
        params.set(
          "email_verification_status",
          appliedFilters.emailVerificationStatus
        );
      }

      const response = await api.getWithMeta<Contact[]>(
        `/workspaces/${workspace.id}/contacts?${params.toString()}`
      );
      setContacts(response.data);
      const headerTotal = response.headers.get("X-Total-Count");
      const parsedTotal =
        headerTotal !== null ? Number(headerTotal) : response.data.length;
      setTotal(
        Number.isFinite(parsedTotal) ? parsedTotal : response.data.length
      );
    } catch (loadError) {
      setContacts([]);
      setTotal(0);
      setContactsError(
        formatApiError(loadError, "Unable to load contacts for this organisation.")
      );
    } finally {
      setContactsLoading(false);
    }
  }, [api, appliedFilters, limit, offset, organisationId, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadContacts();
  }, [loadContacts, refreshToken]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setDraftFilter = <K extends keyof ContactFilters>(
    key: K,
    value: ContactFilters[K]
  ) => setDraftFilters((current) => ({ ...current, [key]: value }));

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    setOffset(0);
    setAppliedFilters({ ...draftFilters });
  };

  const resetFilters = () => {
    setDraftFilters({ ...DEFAULT_FILTERS });
    setAppliedFilters({ ...DEFAULT_FILTERS });
    setOffset(0);
  };

  const handleContactCreated = (contact: Contact, warning?: string) => {
    setShowCreate(false);
    setOffset(0);
    setRefreshToken((current) => current + 1);
    if (warning) {
      setSelectedContact(null);
      setActionError(warning);
      setNotice(null);
    } else {
      setSelectedContact(contact);
      setActionError(null);
      setNotice("Contact added and linked to the organisation.");
    }
  };

  const handleLeadCreated = () => {
    setActionError(null);
    setNotice("Lead created. It is available in the Leads experience.");
  };

  const handlePeopleContactSaved = useCallback((contact: Contact) => {
    setActionError(null);
    setSelectedContact(contact);
    setNotice("Contact saved from approved people discovery.");
  }, []);

  const handlePeopleSaveComplete = useCallback((savedCount: number) => {
    setActionError(null);
    setOffset(0);
    setRefreshToken((current) => current + 1);
    setNotice(
      savedCount === 1
        ? "1 contact saved from people discovery."
        : `${savedCount} contacts saved from people discovery.`
    );
  }, []);

  const pageCount = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;
  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + contacts.length, total);

  const legalIdentityRows = useMemo<Array<[string, string | null]>>(
    () =>
      organisation
        ? ([
            ["LEI", organisation.lei],
            ["Registration authority", organisation.registration_authority],
            ["Registration number", organisation.registration_number],
            ["Jurisdiction", organisation.registration_jurisdiction],
            ["Legal form", organisation.legal_form],
            ["Registration status", organisation.registration_status],
            ["Legal entity status", organisation.legal_entity_status],
            ["Raw entity status", organisation.organisation_status],
          ] as Array<[string, string | null]>).filter(([, value]) =>
            Boolean(value)
          )
        : [],
    [organisation]
  );

  const locationRows = useMemo<Array<[string, string | null]>>(
    () =>
      organisation
        ? ([
            ["Country", organisation.country],
            ["Region", organisation.region],
            ["City", organisation.city],
            ["Address", organisation.address],
          ] as Array<[string, string | null]>).filter(([, value]) =>
            Boolean(value)
          )
        : [],
    [organisation]
  );

  if (!workspace && organisationLoading) {
    return (
      <DashboardShell title="Organisation" subtitle="Company profile and contacts">
        <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
            progress_activity
          </span>
          <p className="mt-2 text-xs text-on-surface-variant">
            Loading workspace…
          </p>
        </div>
      </DashboardShell>
    );
  }

  if (!workspace) {
    return (
      <DashboardShell title="Organisation" subtitle="Company profile and contacts">
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before viewing an organisation.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title={organisation?.name ?? "Organisation"}
      subtitle="Company profile, contacts and workspace leads"
    >
      {notice && (
        <div className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/leads"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[15px]">
              arrow_back
            </span>
            Lead Management
          </Link>
          <button
            type="button"
            onClick={() => {
              void loadOrganisation();
              setRefreshToken((current) => current + 1);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            Refresh
          </button>
        </div>

        {organisationLoading && (
          <div className="h-40 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        )}

        {!organisationLoading && organisationError && (
          <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
            <p className="text-sm font-bold text-error">
              Unable to load organisation
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">
              {organisationError}
            </p>
            <button
              type="button"
              onClick={() => void loadOrganisation()}
              className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary"
            >
              Try again
            </button>
          </div>
        )}

        {!organisationLoading && organisation && (
          <>
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-extrabold tracking-tight text-on-surface">
                      {organisation.name}
                    </h1>
                    {organisation.legal_entity_status && (
                      <span className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-secondary-container">
                        {organisation.legal_entity_status}
                      </span>
                    )}
                    {organisation.registration_status && (
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">
                        {organisation.registration_status}
                      </span>
                    )}
                  </div>
                  {organisation.trading_name && (
                    <p className="mt-1 text-xs text-on-surface-variant">
                      Trading as {organisation.trading_name}
                    </p>
                  )}
                  {organisation.website_url && (
                    <a
                      href={organisation.website_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block text-xs text-primary hover:underline"
                    >
                      {organisation.website_url}
                    </a>
                  )}
                  <p className="mt-2 max-w-3xl text-xs leading-relaxed text-on-surface-variant">
                    {organisation.description ??
                      "No company description has been recorded."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPeopleDiscovery((current) => !current)}
                    title="Search the approved external people provider for this organisation."
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      person_search
                    </span>
                    {showPeopleDiscovery
                      ? "Hide decision-maker search"
                      : "Find decision-makers"}
                  </button>
                  {canCreateContact && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreate((current) => !current);
                        setActionError(null);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary hover:bg-primary/90"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {showCreate ? "close" : "person_add"}
                      </span>
                      {showCreate ? "Cancel" : "Add contact"}
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Legal identity
                  </p>
                  {legalIdentityRows.length === 0 ? (
                    <p className="mt-2 text-xs text-on-surface-variant">
                      No legal identity details are recorded.
                    </p>
                  ) : (
                    <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
                      {legalIdentityRows.map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-[10px] uppercase tracking-wider text-outline">
                            {label}
                          </dt>
                          <dd className="mt-0.5 break-words text-on-surface">
                            {detailValue(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>

                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Location and business details
                  </p>
                  <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
                    {locationRows.map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-[10px] uppercase tracking-wider text-outline">
                          {label}
                        </dt>
                        <dd className="mt-0.5 break-words text-on-surface">
                          {detailValue(value)}
                        </dd>
                      </div>
                    ))}
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Industry
                      </dt>
                      <dd className="mt-0.5 text-on-surface">
                        {detailValue(organisation.industry)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Company size
                      </dt>
                      <dd className="mt-0.5 text-on-surface">
                        {detailValue(
                          organisation.company_size_range ??
                            organisation.employee_count
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Employee count
                      </dt>
                      <dd className="mt-0.5 text-on-surface">
                        {detailValue(organisation.employee_count)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Organisation type
                      </dt>
                      <dd className="mt-0.5 capitalize text-on-surface">
                        {detailValue(organisation.organisation_type)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Revenue range
                      </dt>
                      <dd className="mt-0.5 text-on-surface">
                        {detailValue(organisation.revenue_range)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Business email
                      </dt>
                      <dd className="mt-0.5 break-all text-on-surface">
                        {detailValue(organisation.email)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase tracking-wider text-outline">
                        Business phone
                      </dt>
                      <dd className="mt-0.5 text-on-surface">
                        {detailValue(organisation.phone)}
                      </dd>
                    </div>
                  </dl>
                  {organisation.linkedin_url && (
                    <a
                      href={organisation.linkedin_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block break-all text-[11px] text-primary hover:underline"
                    >
                      {organisation.linkedin_url}
                    </a>
                  )}
                </div>
              </div>
            </section>

            {showPeopleDiscovery && (
              <PeopleDiscoveryPanel
                organisationId={organisation.id}
                organisationName={organisation.name}
                onContactSaved={handlePeopleContactSaved}
                onSaveComplete={handlePeopleSaveComplete}
              />
            )}

            {showCreate && canCreateContact && (
              <ContactCreateForm
                organisationId={organisation.id}
                organisationName={organisation.name}
                onCreated={handleContactCreated}
                onCancel={() => setShowCreate(false)}
              />
            )}

            {actionError && (
              <div className="rounded-xl border border-error/25 bg-error-container/20 px-4 py-3 text-xs text-error">
                {actionError}
              </div>
            )}

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">
                    Contacts at this organisation
                  </h2>
                  <p className="mt-0.5 text-xs text-on-surface-variant">
                    Filtered server-side using employment relationships. Page results
                    are not the full matching set.
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-on-surface-variant">
                    {total} matching contact{total === 1 ? "" : "s"}
                  </p>
                  {!canCreateContact && (
                    <p className="text-[10px] text-outline">
                      Read-only contact access
                    </p>
                  )}
                </div>
              </div>

              <form
                onSubmit={applyFilters}
                className="mt-4 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="lg:col-span-2">
                    <label className={labelClass} htmlFor="contact-filter-search">
                      Name or email
                    </label>
                    <input
                      id="contact-filter-search"
                      value={draftFilters.search}
                      onChange={(event) =>
                        setDraftFilter("search", event.target.value)
                      }
                      className={inputClass}
                      placeholder="Search people…"
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="contact-filter-title">
                      Job title
                    </label>
                    <input
                      id="contact-filter-title"
                      value={draftFilters.title}
                      onChange={(event) =>
                        setDraftFilter("title", event.target.value)
                      }
                      className={inputClass}
                      placeholder="VP Sales"
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="contact-filter-department">
                      Department
                    </label>
                    <input
                      id="contact-filter-department"
                      value={draftFilters.department}
                      onChange={(event) =>
                        setDraftFilter("department", event.target.value)
                      }
                      className={inputClass}
                      placeholder="Sales"
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="contact-filter-seniority">
                      Seniority
                    </label>
                    <input
                      id="contact-filter-seniority"
                      value={draftFilters.seniority}
                      onChange={(event) =>
                        setDraftFilter("seniority", event.target.value)
                      }
                      className={inputClass}
                      placeholder="VP"
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="contact-filter-status">
                      Employment status
                    </label>
                    <select
                      id="contact-filter-status"
                      value={draftFilters.employmentStatus}
                      onChange={(event) =>
                        setDraftFilter(
                          "employmentStatus",
                          event.target.value as EmploymentStatus
                        )
                      }
                      className={inputClass}
                    >
                      {EMPLOYMENT_STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="contact-filter-email">
                      Email availability
                    </label>
                    <select
                      id="contact-filter-email"
                      value={draftFilters.hasEmail}
                      onChange={(event) =>
                        setDraftFilter(
                          "hasEmail",
                          event.target.value as ContactFilters["hasEmail"]
                        )
                      }
                      className={inputClass}
                    >
                      <option value="">Any</option>
                      <option value="true">Has email</option>
                      <option value="false">No email</option>
                    </select>
                  </div>
                  <div>
                    <label
                      className={labelClass}
                      htmlFor="contact-filter-verification"
                    >
                      Email verification
                    </label>
                    <select
                      id="contact-filter-verification"
                      value={draftFilters.emailVerificationStatus}
                      onChange={(event) =>
                        setDraftFilter(
                          "emailVerificationStatus",
                          event.target.value as ContactFilters["emailVerificationStatus"]
                        )
                      }
                      className={inputClass}
                    >
                      <option value="">Any</option>
                      {EMAIL_VERIFICATION_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      filter_alt
                    </span>
                    Apply filters
                  </button>
                </div>
              </form>

              {contactsLoading && (
                <div className="mt-3 space-y-2">
                  {[1, 2, 3].map((item) => (
                    <div
                      key={item}
                      className="h-20 animate-pulse rounded-xl border border-outline-variant/20 bg-surface-container-low"
                    />
                  ))}
                </div>
              )}

              {!contactsLoading && contactsError && (
                <div className="mt-3 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
                  <p className="text-xs font-semibold text-error">
                    Unable to load contacts
                  </p>
                  <p className="mt-1 text-[11px] text-on-surface-variant">
                    {contactsError}
                  </p>
                  <button
                    type="button"
                    onClick={() => setRefreshToken((current) => current + 1)}
                    className="mt-2 rounded-lg bg-primary px-2.5 py-1 text-[10px] font-semibold text-on-primary"
                  >
                    Try again
                  </button>
                </div>
              )}

              {!contactsLoading && !contactsError && contacts.length === 0 && (
                <div className="mt-3 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
                  <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                    group
                  </span>
                  <p className="mt-2 text-sm font-semibold text-on-surface">
                    No matching contacts
                  </p>
                  <p className="mt-1 text-xs text-on-surface-variant">
                    Adjust the filters or add a contact manually.
                  </p>
                </div>
              )}

              {!contactsLoading && !contactsError && contacts.length > 0 && (
                <ul className="mt-3 divide-y divide-outline-variant/20 overflow-hidden rounded-xl border border-outline-variant/25">
                  {contacts.map((contact) => {
                    const current = contact.current_employment;
                    const roleLine = current
                      ? [current.job_title, current.organisation_name]
                          .filter(Boolean)
                          .join(" · ") || "Current employment recorded"
                      : appliedFilters.employmentStatus === "former"
                        ? `Former employment at ${organisation.name}`
                        : appliedFilters.employmentStatus === "unknown"
                          ? `Employment status unknown at ${organisation.name}`
                          : [contact.title, contact.department]
                              .filter(Boolean)
                              .join(" · ") ||
                            "No current employment recorded";
                    return (
                      <li
                        key={contact.id}
                        className="flex flex-wrap items-start justify-between gap-3 bg-surface-container-lowest px-4 py-3"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedContact(contact)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-xs font-bold text-on-surface">
                              {contact.full_name}
                            </p>
                            {contact.email && (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${verificationClasses(
                                  contact.email_verification_status
                                )}`}
                              >
                                {contact.email_verification_status}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                            {roleLine}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                            {contact.email ?? "No email recorded"}
                            {" · "}
                            {[contact.city, contact.region, contact.country]
                              .filter(Boolean)
                              .join(", ") || "Location not recorded"}
                          </p>
                          {current?.start_date && (
                            <p className="mt-0.5 text-[10px] text-outline">
                              Current role since {formatDate(current.start_date)}
                            </p>
                          )}
                        </button>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedContact(contact)}
                            className="rounded-lg border border-outline-variant/35 px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container"
                          >
                            Evidence
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 pt-3">
                <p className="text-[10px] text-on-surface-variant">
                  Showing {showingFrom}–{showingTo} of {total} matching contact
                  {total === 1 ? "" : "s"}. This is not the whole matching set.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOffset(Math.max(0, offset - limit))}
                    disabled={offset === 0 || contactsLoading}
                    className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-[10px] text-on-surface-variant">
                    Page {currentPage} of {pageCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOffset(offset + limit)}
                    disabled={offset + limit >= total || contactsLoading}
                    className="h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </div>

      {selectedContact && (
        <ContactDetailDrawer
          key={selectedContact.id}
          contact={selectedContact}
          organisationId={organisation?.id}
          onClose={() => setSelectedContact(null)}
          onLeadCreated={handleLeadCreated}
          onMessage={setNotice}
        />
      )}
    </DashboardShell>
  );
}
