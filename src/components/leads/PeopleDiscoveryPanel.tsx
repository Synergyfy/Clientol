"use client";

import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import type {
  Contact,
  PeopleCompanyMatchCategory,
  PeopleDiscoveryCapabilities,
  PeopleDiscoveryResult,
  PeopleDiscoverySearchInput,
  PeopleDiscoverySearchResponse,
  PeopleLeadOutcome,
  PeopleSaveInput,
  PeopleSaveResponse,
  PeopleSaveResult,
} from "@/lib/intelligence-types";
import { canManageContacts, canManageLeads } from "@/lib/permissions";

interface PeopleDiscoveryPanelProps {
  organisationId: string;
  organisationName: string;
  onContactSaved?: (contact: Contact) => void;
  onSaveComplete?: (savedCount: number) => void;
}

interface SearchFilters {
  person_name: string;
  job_title: string;
  seniority: string;
}

const DEFAULT_FILTERS: SearchFilters = {
  person_name: "",
  job_title: "",
  seniority: "",
};

const SENIORITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Any seniority" },
  { value: "owner", label: "Owner" },
  { value: "cxo", label: "C-suite" },
  { value: "vp", label: "VP" },
  { value: "director", label: "Director" },
  { value: "partner", label: "Partner" },
  { value: "senior", label: "Senior" },
  { value: "manager", label: "Manager" },
  { value: "entry", label: "Entry" },
  { value: "training", label: "Training" },
  { value: "unpaid", label: "Unpaid" },
];

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";
const smallButtonClass =
  "h-7 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface-variant disabled:cursor-not-allowed disabled:opacity-40";

function locationLabel(person: PeopleDiscoveryResult): string {
  return (
    [person.city, person.region, person.country].filter(Boolean).join(", ") ||
    "Location not reported"
  );
}

function companyCategoryLabel(category: PeopleCompanyMatchCategory): string {
  if (category === "exact_domain") return "Exact domain match";
  if (category === "strong_name") return "Strong name match";
  if (category === "possible_name") return "Possible name match";
  return "Uncertain company match";
}

function companyMatchClasses(category: PeopleCompanyMatchCategory): string {
  if (category === "exact_domain" || category === "strong_name") {
    return "bg-secondary-container text-on-secondary-container";
  }
  if (category === "possible_name") {
    return "bg-surface-container-high text-on-surface-variant";
  }
  return "bg-error-container/40 text-error";
}

function errorHint(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code === "rate_limited") {
    return "This is a temporary provider rate limit. Wait briefly, then retry.";
  }
  if (
    error.code === "provider_authentication_error" ||
    error.code === "configuration_error" ||
    error.code === "provider_permission_error"
  ) {
    return "This requires a server-side provider configuration change, not a simple retry.";
  }
  if (
    error.code === "timeout" ||
    error.code === "provider_unavailable" ||
    error.code === "network_error"
  ) {
    return "The provider is temporarily unavailable. Retry shortly or rerun the search.";
  }
  if (error.code === "invalid_cursor" || error.code === "search_expired") {
    return "Rerun the search so a fresh signed search is created.";
  }
  if (
    error.code === "ambiguous_company_match" ||
    error.code === "company_match_required"
  ) {
    return "Refine the organisation identity, preferably by adding its website domain.";
  }
  if (
    error.code === "provider_request_rejected" ||
    error.code === "invalid_response"
  ) {
    return "The provider rejected or could not return this search. Review the filters and retry.";
  }
  if (error.code === "stale_search") {
    return "Rerun the search and reselect people from the current results.";
  }
  return null;
}

function humanField(fieldName: string): string {
  return fieldName.replaceAll("_", " ");
}

function outcomeClasses(outcome: PeopleSaveResult["outcome"]): string {
  if (outcome === "saved") {
    return "bg-secondary-container text-on-secondary-container";
  }
  if (outcome === "duplicate" || outcome === "blocked") {
    return "bg-error-container/40 text-error";
  }
  if (outcome === "failed") {
    return "bg-error-container/30 text-error";
  }
  if (outcome === "already_exists") {
    return "bg-surface-container-high text-on-surface-variant";
  }
  return "bg-primary-fixed/40 text-primary";
}

function outcomeLabel(outcome: PeopleSaveResult["outcome"]): string {
  if (outcome === "ready") return "Ready";
  if (outcome === "saved") return "Saved";
  if (outcome === "already_exists") return "Already saved";
  if (outcome === "duplicate") return "Possible duplicate";
  if (outcome === "blocked") return "Blocked";
  return "Failed";
}

function leadLabel(lead: PeopleLeadOutcome): string {
  if (lead.status === "created") return "Lead created";
  if (lead.status === "duplicate") return "Lead already exists";
  if (lead.status === "not_permitted") return "Lead not permitted";
  if (lead.status === "failed") return "Lead creation failed";
  return "No lead requested";
}

export default function PeopleDiscoveryPanel({
  organisationId,
  organisationName,
  onContactSaved,
  onSaveComplete,
}: PeopleDiscoveryPanelProps) {
  const { api, workspace } = useWorkspace();

  const [capabilities, setCapabilities] =
    useState<PeopleDiscoveryCapabilities | null>(null);
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(true);
  const [capabilitiesError, setCapabilitiesError] = useState<string | null>(null);

  const [draftFilters, setDraftFilters] = useState<SearchFilters>({
    ...DEFAULT_FILTERS,
  });
  const [appliedFilters, setAppliedFilters] = useState<SearchFilters>({
    ...DEFAULT_FILTERS,
  });
  const [response, setResponse] =
    useState<PeopleDiscoverySearchResponse | null>(null);
  const [results, setResults] = useState<PeopleDiscoveryResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [providerErrorHint, setProviderErrorHint] = useState<string | null>(
    null
  );
  const [staleNotice, setStaleNotice] = useState<string | null>(null);

  // Scroll tokens are opaque. Keep the visited cursors so Previous stays bound
  // to the same workspace, organisation and filters.
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [cursorIndex, setCursorIndex] = useState(0);
  const [searched, setSearched] = useState(false);

  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [review, setReview] = useState<PeopleSaveResponse | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [createLead, setCreateLead] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveResult, setSaveResult] = useState<PeopleSaveResponse | null>(null);
  const [viewingContactId, setViewingContactId] = useState<string | null>(null);

  const basePath = workspace
    ? `/workspaces/${workspace.id}/organisations/${organisationId}/people-discovery`
    : null;
  const canSaveContacts = canManageContacts(workspace?.role);
  const canCreateLeads = canManageLeads(workspace?.role);

  const loadCapabilities = useCallback(async () => {
    if (!basePath) {
      setCapabilitiesLoading(false);
      return;
    }
    setCapabilitiesLoading(true);
    setCapabilitiesError(null);
    try {
      const data = await api.get<PeopleDiscoveryCapabilities>(basePath);
      setCapabilities(data);
    } catch (error) {
      setCapabilities(null);
      setCapabilitiesError(
        formatApiError(
          error,
          "Unable to load people-discovery availability for this organisation."
        )
      );
    } finally {
      setCapabilitiesLoading(false);
    }
  }, [api, basePath]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCapabilities();
  }, [loadCapabilities]);

  const resetSaveState = useCallback(() => {
    setSelectedTokens([]);
    setReview(null);
    setReviewLoading(false);
    setReviewError(null);
    setCreateLead(false);
    setSaving(false);
    setSaveError(null);
    setSaveResult(null);
  }, []);

  const runSearch = useCallback(
    async (filters: SearchFilters, cursor: string | null) => {
      if (!basePath) return;
      setSearching(true);
      setSearchError(null);
      setProviderErrorHint(null);
      setStaleNotice(null);
      resetSaveState();
      const payload: PeopleDiscoverySearchInput = { page_size: 20 };
      if (filters.person_name.trim()) {
        payload.person_name = filters.person_name.trim();
      }
      if (filters.job_title.trim()) {
        payload.job_title = filters.job_title.trim();
      }
      if (filters.seniority) {
        payload.seniority = filters.seniority;
      }
      if (cursor) {
        payload.cursor = cursor;
      }
      try {
        const data = await api.post<PeopleDiscoverySearchResponse>(
          `${basePath}/search`,
          payload
        );
        setResponse(data);
        setResults(data.results);
        setAppliedFilters(filters);
        setSearched(true);
      } catch (error) {
        setResponse(null);
        setResults([]);
        setSearched(true);
        setSearchError(
          formatApiError(error, "The people search could not be completed.")
        );
        setProviderErrorHint(errorHint(error));
        if (
          error instanceof ApiError &&
          (error.code === "search_expired" || error.code === "stale_search")
        ) {
          resetSaveState();
          setStaleNotice(
            "This search has expired. Rerun the search to continue."
          );
        }
      } finally {
        setSearching(false);
      }
    },
    [api, basePath, resetSaveState]
  );

  const updateDraftFilter = <K extends keyof SearchFilters>(
    key: K,
    value: SearchFilters[K]
  ) => {
    setDraftFilters((current) => ({ ...current, [key]: value }));
    if (selectedTokens.length > 0 || review || saveResult) {
      resetSaveState();
      setStaleNotice(null);
      setProviderErrorHint(null);
    }
  };

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setCursors([null]);
    setCursorIndex(0);
    void runSearch({ ...draftFilters }, null);
  };

  const handleNext = () => {
    if (!response?.next_cursor) return;
    const nextIndex = cursorIndex + 1;
    const nextCursors = cursors.slice(0, nextIndex);
    nextCursors.push(response.next_cursor);
    setCursors(nextCursors);
    setCursorIndex(nextIndex);
    void runSearch(appliedFilters, response.next_cursor);
  };

  const handlePrevious = () => {
    if (cursorIndex === 0) return;
    const previousIndex = cursorIndex - 1;
    setCursorIndex(previousIndex);
    void runSearch(appliedFilters, cursors[previousIndex]);
  };

  const handleReset = () => {
    setDraftFilters({ ...DEFAULT_FILTERS });
    setAppliedFilters({ ...DEFAULT_FILTERS });
    setCursors([null]);
    setCursorIndex(0);
    setResponse(null);
    setResults([]);
    setSearchError(null);
    setProviderErrorHint(null);
    setStaleNotice(null);
    setSearched(false);
    resetSaveState();
  };

  const toggleToken = (token: string) => {
    setSaveResult(null);
    setReview(null);
    setReviewError(null);
    setSaveError(null);
    setSelectedTokens((current) =>
      current.includes(token)
        ? current.filter((item) => item !== token)
        : [...current, token]
    );
  };

  const pageTokens = results
    .filter((person) => person.company_match_category !== "uncertain")
    .map((person) => person.selection_token)
    .filter(Boolean);
  const allPageSelected =
    pageTokens.length > 0 &&
    pageTokens.every((token) => selectedTokens.includes(token));

  const toggleAllPage = () => {
    setSaveResult(null);
    setReview(null);
    setReviewError(null);
    setSaveError(null);
    if (allPageSelected) {
      setSelectedTokens((current) =>
        current.filter((token) => !pageTokens.includes(token))
      );
    } else {
      setSelectedTokens((current) => [
        ...new Set([...current, ...pageTokens]),
      ]);
    }
  };

  const handleReview = async () => {
    if (
      !basePath ||
      !response?.search_token ||
      selectedTokens.length === 0 ||
      reviewLoading
    ) {
      return;
    }
    setReviewLoading(true);
    setReviewError(null);
    setSaveError(null);
    setProviderErrorHint(null);
    setSaveResult(null);
    try {
      const payload: PeopleSaveInput = {
        search_token: response.search_token,
        selections: selectedTokens.map((token) => ({
          selection_token: token,
          create_lead: false,
        })),
      };
      const data = await api.post<PeopleSaveResponse>(
        `${basePath}/review`,
        payload
      );
      setReview(data);
    } catch (error) {
      setReview(null);
      setReviewError(
        formatApiError(error, "Unable to review the selected people.")
      );
      setProviderErrorHint(errorHint(error));
      if (
        error instanceof ApiError &&
        (error.code === "search_expired" || error.code === "stale_search")
      ) {
        resetSaveState();
        setStaleNotice(
          "This search has expired. Rerun the search and reselect people."
        );
      }
    } finally {
      setReviewLoading(false);
    }
  };

  const handleSave = async () => {
    if (
      !basePath ||
      !response?.search_token ||
      selectedTokens.length === 0 ||
      saving
    ) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    setProviderErrorHint(null);
    try {
      const payload: PeopleSaveInput = {
        search_token: response.search_token,
        selections: selectedTokens.map((token) => ({
          selection_token: token,
          create_lead: createLead,
        })),
      };
      const data = await api.post<PeopleSaveResponse>(
        `${basePath}/save`,
        payload
      );
      setSaveResult(data);
      setReview(data);
      setSelectedTokens([]);
      if (data.saved_count > 0) {
        onSaveComplete?.(data.saved_count);
      }
    } catch (error) {
      setSaveError(
        formatApiError(error, "The selected people could not be saved.")
      );
      setProviderErrorHint(errorHint(error));
      if (
        error instanceof ApiError &&
        (error.code === "search_expired" || error.code === "stale_search")
      ) {
        resetSaveState();
        setStaleNotice(
          "This search has expired. Rerun the search and reselect people."
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const openContact = async (contactId: string) => {
    if (!workspace || viewingContactId) return;
    setViewingContactId(contactId);
    setSaveError(null);
    try {
      const contact = await api.get<Contact>(
        `/workspaces/${workspace.id}/contacts/${contactId}`
      );
      onContactSaved?.(contact);
    } catch (error) {
      setSaveError(
        formatApiError(error, "Unable to load the saved contact.")
      );
    } finally {
      setViewingContactId(null);
    }
  };

  if (capabilitiesLoading) {
    return (
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
          <span className="material-symbols-outlined animate-spin text-[18px] text-primary">
            progress_activity
          </span>
          Checking people-discovery availability…
        </div>
      </section>
    );
  }

  if (capabilitiesError) {
    return (
      <section className="rounded-2xl border border-error/25 bg-error-container/20 p-5">
        <p className="text-sm font-bold text-error">
          People discovery is unavailable
        </p>
        <p className="mt-1 text-xs text-on-surface-variant">{capabilitiesError}</p>
        <button
          type="button"
          onClick={() => void loadCapabilities()}
          className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary"
        >
          Try again
        </button>
      </section>
    );
  }

  if (!capabilities) {
    return null;
  }

  const departmentUnsupported = capabilities.unsupported_filters.includes(
    "department"
  );
  const displayReview = saveResult ?? review;

  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">
            Find decision-makers
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-on-surface-variant">
            Search the approved external provider for people associated with{" "}
            {organisationName}. Review before saving; nothing is saved
            automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${companyMatchClasses(
              capabilities.company_match.category
            )}`}
          >
            {companyCategoryLabel(capabilities.company_match.category)}
          </span>
          <button
            type="button"
            onClick={() => void loadCapabilities()}
            className={smallButtonClass}
          >
            Refresh availability
          </button>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-on-surface-variant">
        Anchored to{" "}
        <strong className="text-on-surface">
          {capabilities.company_match.organisation_name || organisationName}
        </strong>
        : {capabilities.company_match.note}
      </p>

      {capabilities.company_match.requires_refinement && (
        <div className="mt-2 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
          <p className="text-xs font-semibold text-error">
            Company identity needs refinement
          </p>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            {capabilities.company_match.note}
          </p>
        </div>
      )}

      {staleNotice && (
        <div className="mt-2 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
          <p className="text-xs font-semibold text-error">{staleNotice}</p>
        </div>
      )}

      {!capabilities.available && (
        <div className="mt-3 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
          <p className="text-xs font-semibold text-error">
            External people discovery is not active
          </p>
          <p className="mt-1 text-[11px] text-on-surface-variant">
            {capabilities.message}
          </p>
          <p className="mt-1 text-[10px] text-on-surface-variant">
            An approved provider source, commercial-use clearance, server-side
            credentials and the feature flag are all required. Saving is also
            blocked unless the source permits the fields being stored.
          </p>
        </div>
      )}

      {capabilities.available && (
        <>
          <div className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-on-surface-variant">
              <span>
                Provider:{" "}
                <strong className="text-on-surface">{capabilities.source?.name}</strong>
              </span>
              <span>
                Licence:{" "}
                <strong className="text-on-surface">
                  {capabilities.source?.licence_status}
                </strong>
              </span>
              <span>
                Filters:{" "}
                <strong className="text-on-surface">
                  {capabilities.supported_filters.join(", ") || "none"}
                </strong>
              </span>
            </div>
            {departmentUnsupported && (
              <p className="mt-1 text-[10px] text-error">
                Department filtering is not supported by this provider and cannot
                be applied.
              </p>
            )}
            {!canSaveContacts && (
              <p className="mt-1 text-[10px] text-on-surface-variant">
                Your role can search this provider but cannot save contacts.
              </p>
            )}
          </div>

          <form
            onSubmit={handleSearch}
            className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelClass} htmlFor="people-filter-name">
                  Person name
                </label>
                <input
                  id="people-filter-name"
                  value={draftFilters.person_name}
                  onChange={(event) =>
                    updateDraftFilter("person_name", event.target.value)
                  }
                  className={inputClass}
                  placeholder="Optional full name"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="people-filter-title">
                  Job title
                </label>
                <input
                  id="people-filter-title"
                  value={draftFilters.job_title}
                  onChange={(event) =>
                    updateDraftFilter("job_title", event.target.value)
                  }
                  className={inputClass}
                  placeholder="e.g. VP Sales"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="people-filter-seniority">
                  Seniority
                </label>
                <select
                  id="people-filter-seniority"
                  value={draftFilters.seniority}
                  onChange={(event) =>
                    updateDraftFilter("seniority", event.target.value)
                  }
                  className={inputClass}
                >
                  {SENIORITY_OPTIONS.map((option) => (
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
                onClick={handleReset}
                className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={
                  searching || capabilities.company_match.requires_refinement
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[15px]">
                  person_search
                </span>
                {searching ? "Searching…" : "Search provider"}
              </button>
            </div>
            <p className="mt-2 text-[10px] text-on-surface-variant">
              Max {capabilities.max_page_size} results per page. All person
              fields are provider-reported; Clientol has not independently
              verified names, employers, titles or contact details.
            </p>
          </form>

          {searchError && (
            <div className="mt-3 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
              <p className="text-xs font-semibold text-error">Search failed</p>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                {searchError}
              </p>
              {providerErrorHint && (
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  {providerErrorHint}
                </p>
              )}
            </div>
          )}

          {searching && (
            <div className="mt-3 space-y-2">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-20 animate-pulse rounded-xl border border-outline-variant/20 bg-surface-container-low"
                />
              ))}
            </div>
          )}

          {!searching && searched && !searchError && results.length === 0 && (
            <div className="mt-3 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                person_off
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                No matching people
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                The provider returned no results for these filters and this
                company match.
              </p>
            </div>
          )}

          {!searching && !searchError && results.length > 0 && response && (
            <>
              {canSaveContacts && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2">
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-on-surface">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleAllPage}
                      disabled={pageTokens.length === 0}
                      aria-label="Select all people on this page"
                      className="h-3.5 w-3.5 rounded border-outline-variant/50 text-primary focus:ring-primary/20"
                    />
                    Select all on this page
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-on-surface-variant">
                      {selectedTokens.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleReview()}
                      disabled={
                        selectedTokens.length === 0 || reviewLoading || saving
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        fact_check
                      </span>
                      {reviewLoading ? "Reviewing…" : "Review selected"}
                    </button>
                  </div>
                </div>
              )}

              <ul className="mt-3 divide-y divide-outline-variant/20 overflow-hidden rounded-xl border border-outline-variant/25">
                {results.map((person) => {
                  const selected = selectedTokens.includes(
                    person.selection_token
                  );
                  return (
                    <li
                      key={person.source_record_id}
                      className="flex items-start gap-3 bg-surface-container-lowest px-4 py-3"
                    >
                      {canSaveContacts && (
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleToken(person.selection_token)}
                          disabled={
                            person.company_match_category === "uncertain"
                          }
                          aria-label={`Select ${person.full_name}`}
                          title={
                            person.company_match_category === "uncertain"
                              ? "Refine the company identity before saving this person."
                              : undefined
                          }
                          className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-outline-variant/50 text-primary focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-40"
                        />
                      )}
                      <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-xs font-bold text-on-surface">
                              {person.full_name}
                            </p>
                            {person.seniority && (
                              <span className="rounded-full bg-surface-container-high px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                                {person.seniority}
                              </span>
                            )}
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${companyMatchClasses(
                                person.company_match_category
                              )}`}
                            >
                              {companyCategoryLabel(
                                person.company_match_category
                              )}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                            Provider-reported:{" "}
                            {[
                              person.job_title,
                              person.provider_company_name,
                              person.department,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "role and employer not reported"}
                          </p>
                          {person.company_match_note && (
                            <p className="mt-0.5 text-[10px] text-on-surface-variant">
                              {person.company_match_note}
                            </p>
                          )}
                          <p className="mt-0.5 truncate text-[11px] text-on-surface-variant">
                            {locationLabel(person)}
                          </p>
                          <p className="mt-1 break-all text-[11px] text-on-surface">
                            {person.email ?? "No professional email reported"}
                          </p>
                          {person.email && (
                            <p className="text-[10px] text-on-surface-variant">
                              Email quality:{" "}
                              {person.provider_email_quality ??
                                "provider-reported"}
                              . Not independently verified by Clientol.
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                          {person.phone && (
                            <span className="text-[11px] text-on-surface">
                              {person.phone}
                            </span>
                          )}
                          {person.profile_url && (
                            <a
                              href={person.profile_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-primary hover:underline"
                            >
                              Professional profile
                            </a>
                          )}
                          <span className="text-[9px] text-outline">
                            Retrieved{" "}
                            {new Date(person.retrieved_at).toLocaleString()}
                          </span>
                          <span className="text-[9px] text-outline">
                            Provider record {person.source_record_id}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 pt-3">
                <div className="text-[10px] text-on-surface-variant">
                  <p>
                    Showing {results.length} provider result
                    {results.length === 1 ? "" : "s"}.
                    {typeof response.total === "number" &&
                      response.total > 0 &&
                      ` Provider reports ${response.total} matches.`}
                  </p>
                  <p className="mt-0.5">
                    Source: {response.attribution ?? response.source.name} ·
                    Retrieved{" "}
                    {new Date(response.retrieved_at).toLocaleString()}
                  </p>
                  {response.applied_filters.length > 0 && (
                    <p className="mt-0.5">
                      Applied filters: {response.applied_filters.join(", ")}
                    </p>
                  )}
                  {response.unavailable_fields.length > 0 && (
                    <p className="mt-0.5">
                      Not reported in this page:{" "}
                      {response.unavailable_fields.map(humanField).join(", ")}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevious}
                    disabled={cursorIndex === 0 || searching}
                    className={smallButtonClass}
                  >
                    Previous
                  </button>
                  <span className="text-[10px] text-on-surface-variant">
                    Page {cursorIndex + 1}
                  </span>
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={!response.has_more || searching}
                    className={smallButtonClass}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}

          {(reviewError || saveError) && (
            <div className="mt-3 rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
              <p className="text-xs font-semibold text-error">
                {saveError ? "Save failed" : "Review failed"}
              </p>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                {saveError ?? reviewError}
              </p>
              {providerErrorHint && (
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  {providerErrorHint}
                </p>
              )}
            </div>
          )}

          {displayReview && (
            <div className="mt-4 rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-on-surface">
                    Review before saving
                  </h3>
                  <p className="mt-0.5 text-[10px] text-on-surface-variant">
                    {saveResult
                      ? "Save results are shown below."
                      : "Duplicates and governance blocks are identified before any write."}
                  </p>
                </div>
                <span className="text-[10px] text-on-surface-variant">
                  {displayReview.requested_count} selected
                </span>
              </div>

              <ul className="mt-2 space-y-2">
                {displayReview.results.map((item, index) => (
                  <li
                    key={`${item.source_record_id ?? "selection"}-${index}`}
                    className="rounded-lg border border-outline-variant/25 bg-surface-container-lowest px-3 py-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold text-on-surface">
                          {item.full_name ?? "Unreadable selection"}
                        </p>
                        <p className="truncate text-[10px] text-on-surface-variant">
                          Provider-reported:{" "}
                          {[item.job_title, item.email]
                            .filter(Boolean)
                            .join(" · ") || "no additional fields"}
                        </p>
                        {item.company_match_category && (
                          <span
                            className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${companyMatchClasses(
                              item.company_match_category
                            )}`}
                          >
                            {companyCategoryLabel(
                              item.company_match_category
                            )}
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${outcomeClasses(
                          item.outcome
                        )}`}
                      >
                        {outcomeLabel(item.outcome)}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-on-surface-variant">
                      {item.message}
                    </p>

                    {item.duplicate_candidates.length > 0 && (
                      <div className="mt-2 space-y-1 rounded-lg bg-error-container/15 px-2 py-1.5">
                        <p className="text-[10px] font-semibold text-error">
                          Existing contact warning
                        </p>
                        {item.duplicate_candidates.map((candidate) => (
                          <div
                            key={candidate.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant"
                          >
                            <span>
                              {candidate.name} — {candidate.reason}
                            </span>
                            <button
                              type="button"
                              onClick={() => void openContact(candidate.id)}
                              disabled={viewingContactId === candidate.id}
                              className="text-[10px] font-semibold text-primary disabled:opacity-50"
                            >
                              {viewingContactId === candidate.id
                                ? "Opening…"
                                : "View existing contact"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {item.outcome === "saved" && item.contact_id && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void openContact(item.contact_id!)}
                          disabled={viewingContactId === item.contact_id}
                          className="rounded-lg border border-outline-variant/35 px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
                        >
                          {viewingContactId === item.contact_id
                            ? "Opening…"
                            : "View saved contact"}
                        </button>
                        {item.lead && item.lead.status !== "not_requested" && (
                          <span className="text-[10px] text-on-surface-variant">
                            {leadLabel(item.lead)}
                            {item.lead.status === "created" && (
                              <a
                                href="/leads"
                                className="ml-1 font-semibold text-primary hover:underline"
                              >
                                Open Leads
                              </a>
                            )}
                          </span>
                        )}
                      </div>
                    )}

                    {item.outcome === "already_exists" && item.contact_id && (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => void openContact(item.contact_id!)}
                          disabled={viewingContactId === item.contact_id}
                          className="rounded-lg border border-outline-variant/35 px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
                        >
                          {viewingContactId === item.contact_id
                            ? "Opening…"
                            : "View saved contact"}
                        </button>
                      </div>
                    )}

                    {item.lead?.message && item.lead.status !== "created" && (
                      <p className="mt-1 text-[10px] text-on-surface-variant">
                        {item.lead.message}
                      </p>
                    )}
                  </li>
                ))}
              </ul>

              {!saveResult && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 pt-3">
                  <label className="flex items-center gap-2 text-[10px] text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={createLead}
                      onChange={(event) => setCreateLead(event.target.checked)}
                      disabled={!canCreateLeads}
                      className="h-3.5 w-3.5 rounded border-outline-variant/50 text-primary focus:ring-primary/20"
                    />
                    Also create a workspace lead for each newly saved contact
                    {!canCreateLeads && " (not permitted for your role)"}
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={
                      displayReview.ready_count === 0 || saving || reviewLoading
                    }
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      person_add
                    </span>
                    {saving
                      ? "Saving…"
                      : `Save ${displayReview.ready_count} contact${
                          displayReview.ready_count === 1 ? "" : "s"
                        }`}
                  </button>
                </div>
              )}

              {saveResult && (
                <div className="mt-3 border-t border-outline-variant/20 pt-3">
                  <p className="text-[10px] text-on-surface-variant">
                    Saved {saveResult.saved_count} of{" "}
                    {saveResult.requested_count}. {saveResult.duplicate_count}{" "}
                    duplicate warning
                    {saveResult.duplicate_count === 1 ? "" : "s"},{" "}
                    {saveResult.blocked_count} blocked and{" "}
                    {saveResult.failed_count} failed. No lead is automatically
                    qualified or opted into outreach.
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
