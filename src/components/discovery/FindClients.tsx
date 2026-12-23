"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import DiscoveryContactPanel from "@/components/discovery/DiscoveryContactPanel";
import DiscoveryUnlockDialog from "@/components/discovery/DiscoveryUnlockDialog";
import {
  useDiscoveryContactUnlock,
  useDiscoveryLeadConversion,
} from "@/components/discovery/useDiscoveryActions";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { fitLabel, fitTone } from "@/lib/assessment-types";
import type { ICP, Service } from "@/lib/business-types";
import { hasIdealClientsPreferences } from "@/lib/business-completion";
import { countryLabel } from "@/lib/countries";
import { leadDetailHref, prospectReviewHref } from "@/lib/customer-routes";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import type { DiscoverySearchResponse } from "@/lib/discovery-types";
import { resultKey } from "@/lib/discovery-types";
import { formatApiError } from "@/lib/display";

const inputClass =
  "min-h-11 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 sm:min-h-10";

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function formatDateSafe(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export default function FindClients() {
  const { api, workspace, isDemoMode } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();

  const [icp, setIcp] = useState<ICP | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState<string | null>(null);

  const [keyword, setKeyword] = useState("");
  const [selectedCountry, setSelectedCountry] = useState("");
  const [matchIdealClients, setMatchIdealClients] = useState(true);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [lei, setLei] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [entityStatus, setEntityStatus] = useState("");
  const [registrationStatus, setRegistrationStatus] = useState("");

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [response, setResponse] = useState<DiscoverySearchResponse | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const {
    unlockedContacts,
    ingestUnlockedContacts,
    unlockTarget,
    unlockingKey,
    unlockError,
    openUnlock,
    closeUnlock,
    confirmUnlock,
  } = useDiscoveryContactUnlock({
    api,
    workspaceId: workspace?.id ?? null,
    isDemoMode,
    creditBalance: platformUser?.creditsBalance ?? null,
    onNotice: setNotice,
  });
  const {
    savingLeadKey,
    convertedLeads,
    alreadySavedKeys,
    leadError,
    clearLeadError,
    saveLead,
  } = useDiscoveryLeadConversion({
    api,
    workspaceId: workspace?.id ?? null,
    onNotice: setNotice,
  });

  const loadContext = useCallback(async () => {
    if (!workspace) {
      setContextLoading(false);
      return;
    }
    setContextLoading(true);
    setContextError(null);
    const [icpResult, servicesResult] = await Promise.allSettled([
      api.get<ICP>(`/workspaces/${workspace.id}/icp`),
      api.get<Service[]>(`/workspaces/${workspace.id}/services`),
    ]);
    if (icpResult.status === "fulfilled") {
      setIcp(icpResult.value ?? null);
    } else if (isNotFound(icpResult.reason)) {
      setIcp(null);
    } else {
      setContextError(formatApiError(icpResult.reason, "Unable to load Ideal Clients."));
    }
    if (servicesResult.status === "fulfilled") {
      setServices(servicesResult.value ?? []);
    } else {
      setServices([]);
    }
    setContextLoading(false);
  }, [api, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const hasIcp = hasIdealClientsPreferences(icp);
  const targetCountries = useMemo(
    () => (icp?.target_countries ?? []).map((code) => code.toUpperCase()),
    [icp]
  );
  const activeServices = useMemo(
    () => services.filter((service) => service.is_active),
    [services]
  );
  const creditBalance = platformUser?.creditsBalance ?? null;

  const runSearch = async (pageNumber: number) => {
    if (!workspace || searching || !hasIcp) return;
    const keywordTrim = keyword.trim();
    const regTrim = registrationNumber.trim();
    const leiTrim = lei.trim().toUpperCase();
    const jurisdictionTrim = jurisdiction.trim().toUpperCase();

    if (!isDemoMode) {
      if (
        !keywordTrim &&
        !regTrim &&
        !leiTrim &&
        !selectedCountry &&
        !matchIdealClients
      ) {
        setSearchError(
          "Enter a keyword or business name, choose a country, or turn on Match my Ideal Clients to use your saved preferences."
        );
        return;
      }
    }
    if (
      isDemoMode &&
      !matchIdealClients &&
      !keywordTrim &&
      !selectedCountry &&
      !regTrim &&
      !leiTrim &&
      !jurisdictionTrim &&
      !entityStatus &&
      !registrationStatus
    ) {
      setSearchError(
        "Enter a search term, choose a country, or turn on “Match my Ideal Clients” to use your saved preferences."
      );
      return;
    }

    const effectiveCountry =
      selectedCountry ||
      (!isDemoMode && matchIdealClients && targetCountries.length === 1
        ? targetCountries[0]
        : "");

    setSearching(true);
    setSearchError(null);
    clearLeadError();
    try {
      const result = await api.post<DiscoverySearchResponse>(
        `/workspaces/${workspace.id}/discovery/search`,
        {
          company_name: keywordTrim || null,
          country: effectiveCountry || null,
          lei: leiTrim || null,
          registration_number: regTrim || null,
          jurisdiction: jurisdictionTrim || null,
          entity_status: entityStatus || null,
          registration_status: registrationStatus || null,
          page: pageNumber,
          page_size: 10,
          use_icp_context: matchIdealClients,
        }
      );
      setResponse(result);
      ingestUnlockedContacts(result.results);
    } catch (error) {
      setResponse(null);
      setSearchError(
        formatApiError(error, "Discovery could not be completed. Please try again.")
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void runSearch(1);
  };

  const handleClearSearch = () => {
    setKeyword("");
    setSelectedCountry("");
    setMatchIdealClients(true);
    setRegistrationNumber("");
    setLei("");
    setJurisdiction("");
    setEntityStatus("");
    setRegistrationStatus("");
    setSearchError(null);
    clearLeadError();
    setAdvancedOpen(false);
  };

  const results = response?.results ?? [];
  const alreadySavedOnPage = results.filter((item) => {
    const key = resultKey(item);
    return Boolean(
      item.existing_lead_id || convertedLeads[key] || alreadySavedKeys[key]
    );
  }).length;

  return (
    <DashboardShell
      title="Find Clients"
      subtitle="Discover businesses that match your ideal clients"
    >
      {notice ? (
        <div className="fixed bottom-20 right-4 left-4 sm:left-auto z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="space-y-4 sm:space-y-5 pb-4">
        {contextLoading ? (
          <div className="space-y-3">
            <div className="h-32 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
            <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
          </div>
        ) : null}

        {!contextLoading && contextError ? (
          <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
            <p className="text-sm font-bold text-error">
              Unable to load your Ideal Clients
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">{contextError}</p>
            <button
              type="button"
              onClick={() => void loadContext()}
              className="mt-3 min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
            >
              Try again
            </button>
          </div>
        ) : null}

        {!contextLoading && !contextError && !workspace ? (
          <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
            Select an active workspace before finding clients.
          </div>
        ) : null}

        {!contextLoading && !contextError && workspace && !hasIcp ? (
          <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 sm:p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-fixed text-on-primary-fixed-variant">
              <span className="material-symbols-outlined text-2xl">
                track_changes
              </span>
            </div>
            <h1 className="mt-3 text-lg font-extrabold text-on-surface">
              Set up Ideal Clients first
            </h1>
            <p className="mx-auto mt-2 max-w-lg text-xs sm:text-sm leading-relaxed text-on-surface-variant">
              Ideal Clients tells Clientol which industries, countries and
              business types are a good fit for what you sell. Without those
              preferences, discovery results would be too broad to be useful.
            </p>
            <div className="mt-4 flex flex-col-reverse items-center justify-center gap-2 sm:flex-row">
              <Link
                href="/business"
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface"
              >
                Business Profile &amp; Services
              </Link>
              <Link
                href="/business?tab=icp"
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
              >
                Set up Ideal Clients
                <span className="material-symbols-outlined text-[17px]">
                  arrow_forward
                </span>
              </Link>
            </div>
          </div>
        ) : null}

        {!contextLoading && !contextError && workspace && hasIcp && icp ? (
          <>
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
                      Find clients
                    </p>
                    {isDemoMode ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        Simulated demo discovery
                      </span>
                    ) : null}
                  </div>
                  <h1 className="mt-1 text-lg sm:text-xl font-extrabold text-on-surface tracking-tight">
                    Find Clients
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm leading-relaxed text-on-surface-variant">
                    Discover businesses that match the clients you want to work
                    with.
                  </p>
                </div>
                <Link
                  href="/business?tab=icp"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    tune
                  </span>
                  Edit Ideal Clients
                </Link>
              </div>

              <div className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-on-surface">
                    Active Ideal Clients: {icp.name}
                  </p>
                  {icp.is_primary ? (
                    <span className="rounded-full bg-secondary-fixed px-2 py-0.5 text-[10px] font-bold text-on-secondary-fixed">
                      Primary
                    </span>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {icp.target_industries.slice(0, 4).map((industry) => (
                    <span
                      key={industry}
                      className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant"
                    >
                      {industry}
                    </span>
                  ))}
                  {targetCountries.slice(0, 4).map((code) => (
                    <span
                      key={code}
                      className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant"
                    >
                      {countryLabel(code)}
                    </span>
                  ))}
                  {icp.company_size_ranges.slice(0, 2).map((size) => (
                    <span
                      key={size}
                      className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant"
                    >
                      {size} people
                    </span>
                  ))}
                </div>
                {activeServices.length > 0 ? (
                  <p className="mt-2 text-[10px] leading-relaxed text-on-surface-variant">
                    Using your saved services:{" "}
                    {activeServices.map((service) => service.name).join(", ")}
                  </p>
                ) : (
                  <p className="mt-2 text-[10px] text-on-surface-variant">
                    No active services are saved yet.{" "}
                    <Link
                      href="/business?tab=services"
                      className="font-bold text-primary hover:underline"
                    >
                      Add services
                    </Link>{" "}
                    so Clientol understands what you offer.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <form onSubmit={handleSearchSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="find-clients-keyword"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Business name or keyword
                  </label>
                  <div className="relative">
                    <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline">
                      search
                    </span>
                    <input
                      id="find-clients-keyword"
                      value={keyword}
                      onChange={(event) => setKeyword(event.target.value)}
                      placeholder="e.g. payments, logistics or a company name"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-outline">
                    {isDemoMode
                      ? "Simulated demo search also matches industry and description keywords."
                      : "Clientol searches its stored business database first by name, keyword, industry, category or description. Approved sources are only added when stored results are not sufficient."}
                  </p>
                </div>

                {targetCountries.length > 0 ? (
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-on-surface">
                      Target country
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {isDemoMode ? (
                        <button
                          type="button"
                          onClick={() => setSelectedCountry("")}
                          className={`min-h-10 rounded-full border px-3 text-[11px] font-semibold ${
                            selectedCountry === ""
                              ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                              : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant"
                          }`}
                        >
                          All target countries
                        </button>
                      ) : null}
                      {targetCountries.map((code) => {
                        const active =
                          selectedCountry === code ||
                          (!isDemoMode &&
                            !selectedCountry &&
                            targetCountries.length === 1 &&
                            code === targetCountries[0]);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setSelectedCountry(code)}
                            className={`min-h-10 rounded-full border px-3 text-[11px] font-semibold ${
                              active
                                ? "border-primary bg-primary-fixed text-on-primary-fixed-variant"
                                : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant"
                            }`}
                          >
                            {countryLabel(code)}
                          </button>
                        );
                      })}
                    </div>
                    {!isDemoMode && targetCountries.length > 1 ? (
                      <p className="mt-1 text-[10px] text-outline">
                        All saved target countries are searched. Select one country to narrow the search.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <input
                    type="checkbox"
                    checked={matchIdealClients}
                    onChange={(event) =>
                      setMatchIdealClients(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    <span className="block text-xs font-bold text-on-surface">
                      Match my Ideal Clients preferences
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-on-surface-variant">
                      {isDemoMode
                        ? "Simulated demo search filters seeded businesses using your saved industries, countries, company sizes and business types."
                        : "Matches stored businesses using the target countries, industries, regions, company sizes and business types saved in your Ideal Clients. Only available attributes are used."}
                    </span>
                  </span>
                </label>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="submit"
                    disabled={searching}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-bold text-on-primary hover:bg-primary-container disabled:cursor-default disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {searching ? "progress_activity" : "search"}
                    </span>
                    {searching ? "Finding clients…" : "Find Potential Clients"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((open) => !open)}
                    aria-expanded={advancedOpen}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface"
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      tune
                    </span>
                    {advancedOpen ? "Hide filters" : "More filters"}
                  </button>
                </div>

                {advancedOpen ? (
                  <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3.5">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="find-clients-registration"
                          className="mb-1.5 block text-xs font-bold text-on-surface"
                        >
                          Registration number
                        </label>
                        <input
                          id="find-clients-registration"
                          value={registrationNumber}
                          onChange={(event) =>
                            setRegistrationNumber(event.target.value)
                          }
                          placeholder="e.g. 14382790"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="find-clients-lei"
                          className="mb-1.5 block text-xs font-bold text-on-surface"
                        >
                          LEI
                        </label>
                        <input
                          id="find-clients-lei"
                          maxLength={20}
                          value={lei}
                          onChange={(event) =>
                            setLei(event.target.value.toUpperCase())
                          }
                          placeholder="20-character LEI"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="find-clients-jurisdiction"
                          className="mb-1.5 block text-xs font-bold text-on-surface"
                        >
                          Registered jurisdiction
                        </label>
                        <input
                          id="find-clients-jurisdiction"
                          maxLength={10}
                          value={jurisdiction}
                          onChange={(event) =>
                            setJurisdiction(event.target.value.toUpperCase())
                          }
                          placeholder="e.g. GB or US-CA"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="find-clients-entity-status"
                          className="mb-1.5 block text-xs font-bold text-on-surface"
                        >
                          Business status
                        </label>
                        <select
                          id="find-clients-entity-status"
                          value={entityStatus}
                          onChange={(event) =>
                            setEntityStatus(event.target.value)
                          }
                          className={`${inputClass} cursor-pointer`}
                        >
                          <option value="">Any status</option>
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="find-clients-registration-status"
                          className="mb-1.5 block text-xs font-bold text-on-surface"
                        >
                          Registration status
                        </label>
                        <select
                          id="find-clients-registration-status"
                          value={registrationStatus}
                          onChange={(event) =>
                            setRegistrationStatus(event.target.value)
                          }
                          className={`${inputClass} cursor-pointer`}
                        >
                          <option value="">Any status</option>
                          <option value="issued">Issued</option>
                          <option value="lapsed">Lapsed</option>
                          <option value="retired">Retired</option>
                          <option value="annulled">Annulled</option>
                        </select>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 pt-3">
                      <p className="text-[10px] leading-relaxed text-outline">
                        {isDemoMode
                          ? "Demo filters simulate the supported discovery fields. No live provider call is made."
                          : "Supported by the approved source: business name, country, registration number, LEI, jurisdiction, entity and registration status."}
                      </p>
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="min-h-10 rounded-lg border border-outline-variant/30 px-3 text-[11px] font-bold text-on-surface-variant hover:bg-surface-container"
                      >
                        Clear search
                      </button>
                    </div>
                  </div>
                ) : null}
              </form>
            </section>

            {searching ? (
              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center">
                <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
                  progress_activity
                </span>
                <p className="mt-2 text-sm font-bold text-on-surface">
                  Finding potential clients...
                </p>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  Checking Clientol&apos;s business database first. Approved
                  live sources are only used if more results are needed.
                </p>
              </section>
            ) : null}

            {searchError ? (
              <section className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
                <p className="text-sm font-bold text-error">
                  Discovery could not be completed
                </p>
                <p className="mt-1 text-xs text-on-surface-variant">
                  {searchError}
                </p>
                <button
                  type="button"
                  onClick={() => void runSearch(1)}
                  className="mt-3 min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                >
                  Try again
                </button>
              </section>
            ) : null}

            {leadError ? (
              <p
                role="alert"
                className="rounded-xl border border-error/20 bg-error-container/20 px-3.5 py-2.5 text-xs text-error"
              >
                {leadError}
              </p>
            ) : null}

            {!searching && !searchError && !response ? (
              <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-5 text-center">
                <span className="material-symbols-outlined text-2xl text-primary">
                  travel_explore
                </span>
                <p className="mt-1.5 text-sm font-bold text-on-surface">
                  Ready to discover
                </p>
                <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-on-surface-variant">
                  Your Ideal Clients preferences are ready. Press{" "}
                  <strong className="text-on-surface">Find Potential Clients</strong>{" "}
                  to search for businesses that match what you offer.
                </p>
              </section>
            ) : null}

            {!searching && !searchError && response ? (
              <>
                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-on-surface">
                          {response.total === 0
                            ? "No potential clients found"
                            : `${response.total.toLocaleString("en-US")} potential client${
                                response.total === 1 ? "" : "s"
                              } found`}
                        </h2>
                        {isDemoMode ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                            Simulated demo results
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] text-on-surface-variant">
                        Showing {results.length} on this page ·{" "}
                        {alreadySavedOnPage} saved to My Leads
                      </p>
                      <p className="mt-1 text-[10px] text-outline">
                        Retrieved {formatDateSafe(response.retrieved_at)}
                        {(() => {
                          const externalQueried = response.external_sources_queried ?? [];
                          const attribution =
                            externalQueried.length > 0
                              ? response.sources.find((source) =>
                                  externalQueried.includes(source.source_id)
                                )?.attribution
                              : response.search_scope === undefined
                                ? response.sources[0]?.attribution
                                : null;
                          return attribution ? ` - ${attribution}` : "";
                        })()}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-on-surface-variant">
                        {response.search_scope === "combined" ||
                        ((response.external_sources_queried?.length ?? 0) > 0 &&
                          (response.library_result_count ?? 0) > 0)
                          ? "Results combine Clientol's business database with additional information from an approved source."
                          : (response.library_result_count ?? 0) > 0
                            ? "Found in Clientol's business database. No additional live search was needed."
                            : (response.external_sources_queried?.length ?? 0) > 0
                              ? "Additional information retrieved from an approved source."
                              : "No matching records were found in Clientol's business database or available approved sources."}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runSearch(response.page)}
                      disabled={searching}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        refresh
                      </span>
                      Search again
                    </button>
                  </div>
                </section>

                {results.length === 0 ? (
                  <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
                    <span className="material-symbols-outlined text-3xl text-outline">
                      search_off
                    </span>
                    <p className="mt-2 text-sm font-bold text-on-surface">
                      No matching businesses found
                    </p>
                    <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-on-surface-variant">
                      This is not an error. Try a broader keyword, choose a
                      different country, or review your Ideal Clients
                      preferences to widen the search.
                    </p>
                    <div className="mt-4 flex flex-col-reverse items-center justify-center gap-2 sm:flex-row">
                      <Link
                        href="/business?tab=icp"
                        className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface"
                      >
                        Review Ideal Clients
                      </Link>
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
                      >
                        Clear search
                      </button>
                    </div>
                  </section>
                ) : (
                  <div className="space-y-3">
                    {results.map((result) => {
                      const key = resultKey(result);
                      const existingLeadId =
                        result.existing_lead_id ?? convertedLeads[key] ?? null;
                      const alreadySaved = Boolean(
                        existingLeadId || alreadySavedKeys[key]
                      );
                      const unlockedContact =
                        result.unlocked_contact ?? unlockedContacts[key] ?? null;
                      const matchedCriteria = result.assessment.criteria
                        .filter((criterion) => criterion.status === "match")
                        .slice(0, 3);
                      return (
                        <article
                          key={key}
                          className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm sm:text-base font-bold text-on-surface break-words">
                                  {result.legal_name}
                                </h3>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${fitTone(
                                    result.assessment.icp_fit
                                  )}`}
                                >
                                  {fitLabel(result.assessment.icp_fit)}
                                </span>
                                {alreadySaved ? (
                                  <span className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold text-on-secondary-container">
                                    Saved to My Leads
                                  </span>
                                ) : null}
                              </div>
                              {result.trading_name &&
                              result.trading_name !== result.legal_name ? (
                                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                                  Trading as {result.trading_name}
                                </p>
                              ) : null}
                              <p className="mt-1 text-[11px] text-on-surface-variant">
                                {[result.city, result.region, result.country]
                                  .filter(Boolean)
                                  .join(", ") || "Location not supplied"}
                                {[result.industry, result.business_category]
                                  .filter(Boolean)
                                  .filter((value, index, all) => all.indexOf(value) === index)
                                  .join(" - ") || ""}
                              </p>
                                {result.source_context ? (
                                  <p className="mt-1 text-[10px] font-semibold text-primary">
                                    {result.source_context}
                                  </p>
                                ) : null}
                            </div>
                            {result.website_url ? (
                              <a
                                href={result.website_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-primary hover:bg-surface-container"
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  open_in_new
                                </span>
                                Website
                              </a>
                            ) : null}
                          </div>

                          {result.description ? (
                            <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
                              {result.description}
                            </p>
                          ) : null}

                          <div className="mt-3 rounded-xl bg-surface-container-low p-3">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                              Why this matches
                            </p>
                            <p className="mt-1 text-[11px] font-semibold text-on-surface">
                              {result.assessment.summary}
                            </p>
                            {matchedCriteria.length > 0 ? (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {matchedCriteria.map((criterion) => (
                                  <span
                                    key={criterion.key}
                                    className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-semibold text-on-secondary-container"
                                  >
                                    {criterion.label} match
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            <p className="mt-1.5 text-[10px] text-outline">
                              Based on your saved Ideal Clients and the available
                              record. A match is not a guarantee of fit or buying
                              intent.
                            </p>
                          </div>

                          <div className="mt-3">
                            <DiscoveryContactPanel
                              result={result}
                              unlockedContact={unlockedContact}
                              isDemoMode={isDemoMode}
                              creditBalance={creditBalance}
                              unlockingKey={unlockingKey}
                              onRequestUnlock={openUnlock}
                            />
                          </div>

                          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                            <div className="flex flex-col-reverse gap-2 sm:flex-row">
                              <Link
                                href={prospectReviewHref(result)}
                                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary-fixed/30 px-3.5 text-[11px] font-bold text-primary hover:bg-primary-fixed"
                              >
                                <span className="material-symbols-outlined text-[16px]">
                                  visibility
                                </span>
                                Review prospect
                              </Link>
                              {alreadySaved ? (
                                <Link
                                  href={leadDetailHref(existingLeadId)}
                                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/30 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                                >
                                  View in My Leads
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void saveLead(result)}
                                  disabled={savingLeadKey !== null}
                                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
                                >
                                  <span className="material-symbols-outlined text-[16px]">
                                    person_add
                                  </span>
                                  {savingLeadKey === key
                                    ? "Saving…"
                                    : "Save to My Leads"}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {(response.page > 1 || response.has_more) ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3">
                    <button
                      type="button"
                      onClick={() => void runSearch(response.page - 1)}
                      disabled={response.page <= 1 || searching}
                      className="min-h-10 rounded-lg border border-outline-variant/35 px-3 text-[11px] font-bold text-on-surface disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-[10px] text-on-surface-variant">
                      Page {response.page} · {response.page_size} per page
                    </span>
                    <button
                      type="button"
                      onClick={() => void runSearch(response.page + 1)}
                      disabled={!response.has_more || searching}
                      className="min-h-10 rounded-lg border border-outline-variant/35 px-3 text-[11px] font-bold text-on-surface disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </div>

      <DiscoveryUnlockDialog
        target={unlockTarget}
        error={unlockError}
        unlocking={unlockingKey !== null}
        creditBalance={creditBalance}
        onClose={closeUnlock}
        onConfirm={() => void confirmUnlock()}
      />
    </DashboardShell>
  );
}
