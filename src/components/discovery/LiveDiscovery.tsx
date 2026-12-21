"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import AssessmentPanel from "@/components/assessment/AssessmentPanel";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import type { ICP } from "@/lib/business-types";
import {
  COUNTRY_CODES,
  countryLabel,
  countryOptionLabel,
} from "@/lib/countries";
import {
  type DiscoverySearchResponse,
  type DiscoverySourceState,
  formatRetrievedAt,
  resultKey,
} from "@/lib/discovery-types";
import { formatApiError } from "@/lib/display";

interface LiveDiscoveryProps {
  onViewDemo: () => void;
}

interface SearchInput {
  companyName: string;
  country: string;
  lei: string;
  registrationNumber: string;
  jurisdiction: string;
  entityStatus: "" | "active" | "inactive";
  registrationStatus: "" | "issued" | "lapsed" | "retired" | "annulled";
  useIcpContext: boolean;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";

function licenceBadge(source: DiscoverySourceState): string {
  if (source.eligible) {
    return "bg-secondary-container text-on-secondary-container";
  }
  if (source.licence_status === "approved") {
    return "bg-error-container/40 text-error";
  }
  return "bg-surface-container-high text-on-surface-variant";
}

export default function LiveDiscovery({ onViewDemo }: LiveDiscoveryProps) {
  const { api, workspace } = useWorkspace();
  const [sources, setSources] = useState<DiscoverySourceState[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [input, setInput] = useState<SearchInput>({
    companyName: "",
    country: "",
    lei: "",
    registrationNumber: "",
    jurisdiction: "",
    entityStatus: "",
    registrationStatus: "",
    useIcpContext: false,
  });
  const [lastInput, setLastInput] = useState<SearchInput>(input);
  const [icpCountries, setIcpCountries] = useState<string[]>([]);
  const [icpLoading, setIcpLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [response, setResponse] = useState<DiscoverySearchResponse | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [converting, setConverting] = useState(false);
  const [conversionNotice, setConversionNotice] = useState<string | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [convertedLeads, setConvertedLeads] = useState<Record<string, string>>({});

  const loadSources = useCallback(async () => {
    if (!workspace) return;
    setSourcesLoading(true);
    setSourcesError(null);
    try {
      const list = await api.get<DiscoverySourceState[]>(
        `/workspaces/${workspace.id}/discovery/sources`
      );
      setSources(list);
    } catch (error) {
      setSourcesError(
        formatApiError(error, "Unable to load discovery sources.")
      );
    } finally {
      setSourcesLoading(false);
    }
  }, [api, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSources();
  }, [loadSources]);

  useEffect(() => {
    if (!workspace) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIcpLoading(true);
    api
      .get<ICP>(`/workspaces/${workspace.id}/icp`)
      .then((icp) => {
        if (!cancelled) setIcpCountries(icp.target_countries ?? []);
      })
      .catch((error) => {
        if (cancelled) return;
        if (!(error instanceof ApiError && error.status === 404)) {
          setIcpCountries([]);
        }
      })
      .finally(() => {
        if (!cancelled) setIcpLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, workspace]);

  useEffect(() => {
    if (!conversionNotice) return;
    const timer = window.setTimeout(() => setConversionNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [conversionNotice]);

  const eligibleSources = useMemo(
    () => sources.filter((source) => source.eligible),
    [sources]
  );

  const runSearch = async (pageNumber: number, query: SearchInput) => {
    if (!workspace || searching) return;
    setSearching(true);
    setSearchError(null);
    setConversionError(null);
    setConversionNotice(null);
    try {
      const result = await api.post<DiscoverySearchResponse>(
        `/workspaces/${workspace.id}/discovery/search`,
        {
          company_name: query.companyName.trim() || null,
          country: query.country || null,
          lei: query.lei.trim() || null,
          registration_number: query.registrationNumber.trim() || null,
          jurisdiction: query.jurisdiction.trim() || null,
          entity_status: query.entityStatus || null,
          registration_status: query.registrationStatus || null,
          page: pageNumber,
          page_size: 20,
          use_icp_context: query.useIcpContext,
        }
      );
      setResponse(result);
      setSelected([]);
      if (result.sources.length > 0) {
        setSources(result.sources);
      }
    } catch (error) {
      setSearchError(
        formatApiError(error, "Discovery search could not be completed.")
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !input.companyName.trim() &&
      !input.lei.trim() &&
      !input.registrationNumber.trim()
    ) {
      setSearchError(
        "Enter a company name, LEI or registration number to search approved sources."
      );
      return;
    }
    setLastInput(input);
    void runSearch(1, input);
  };

  const applyIcpCountry = (code: string) => {
    setInput((current) => ({
      ...current,
      country: code,
      useIcpContext: true,
    }));
  };

  const toggleSelected = (key: string) => {
    setSelected((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  };

  const convertSelected = async () => {
    if (!workspace || !response || converting || selected.length === 0) return;
    setConverting(true);
    setConversionError(null);
    setConversionNotice(null);
    const selectedResults = response.results.filter((result) =>
      selected.includes(resultKey(result))
    );
    let succeeded = 0;
    const failures: string[] = [];

    for (const result of selectedResults) {
      try {
        const converted = await api.post<{
          lead: { id: string };
          created_organisation: boolean;
        }>(`/workspaces/${workspace.id}/discovery/convert`, {
          source_id: result.source_id,
          source_record_id: result.source_record_id,
          organisation_id: result.duplicate?.organisation_id ?? null,
        });
        succeeded += 1;
        setConvertedLeads((current) => ({
          ...current,
          [resultKey(result)]: converted.lead.id,
        }));
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : "Conversion failed.";
        failures.push(`${result.legal_name}: ${message}`);
      }
    }

    setSelected([]);
    setConverting(false);
    if (succeeded > 0) {
      setConversionNotice(
        `${succeeded} lead${succeeded === 1 ? "" : "s"} created.`
      );
    }
    if (failures.length > 0) {
      setConversionError(failures.join(" "));
    }
  };

  const handlePage = (pageNumber: number) => {
    void runSearch(pageNumber, lastInput);
  };

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
        Select an active workspace before searching approved sources.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {conversionNotice && (
        <div className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          {conversionNotice}
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-on-surface">
              Approved-source discovery
            </h1>
            <span className="rounded-full border border-secondary/25 bg-secondary-container px-2 py-0.5 text-[10px] font-semibold text-on-secondary-container">
              Live data
            </span>
          </div>
          <p className="mt-1 max-w-3xl text-xs text-on-surface-variant">
            Company records are retrieved only from approved sources with documented
            commercial-use permissions. Results are not contacts and do not grant
            outreach permission.
          </p>
        </div>
        <button
          type="button"
          onClick={onViewDemo}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
        >
          <span className="material-symbols-outlined text-[15px]">science</span>
          View demo dataset
        </button>
      </div>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <form onSubmit={handleSearch} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(160px,230px)_auto] sm:items-end">
            <div>
              <label
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant"
                htmlFor="discovery-company"
              >
                Company name
              </label>
              <input
                id="discovery-company"
                value={input.companyName}
                onChange={(event) =>
                  setInput((current) => ({
                    ...current,
                    companyName: event.target.value,
                  }))
                }
                className={inputClass}
                placeholder="e.g. Acme Holdings"
              />
            </div>
            <div>
              <label
                className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant"
                htmlFor="discovery-country"
              >
                Legal-address country
              </label>
              <select
                id="discovery-country"
                value={input.country}
                onChange={(event) =>
                  setInput((current) => ({
                    ...current,
                    country: event.target.value,
                    useIcpContext: false,
                  }))
                }
                className={inputClass}
              >
                <option value="">Any country</option>
                {COUNTRY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {countryOptionLabel(code)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-[11px] font-semibold text-on-primary hover:bg-primary/90 disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[16px]">
                {searching ? "progress_activity" : "search"}
              </span>
              {searching ? "Searching…" : "Search"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[10px] text-on-surface-variant">
            <span className="font-semibold">ICP target countries:</span>
            {icpLoading ? (
              <span>Loading ICP…</span>
            ) : icpCountries.length > 0 ? (
              icpCountries.map((code) => {
                const active = input.useIcpContext && input.country === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => applyIcpCountry(code)}
                    className={`rounded-full border px-2.5 py-1 font-semibold ${
                      active
                        ? "border-primary/30 bg-primary-fixed/40 text-primary"
                        : "border-outline-variant/30 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                    }`}
                  >
                    {countryLabel(code)} ({code})
                  </button>
                );
              })
            ) : (
              <span>No target countries configured in the primary ICP.</span>
            )}
            {icpCountries.length > 0 && (
              <span>
                Select one to make the ICP country explicit. You can override it
                with the country selector above.
              </span>
            )}
          </div>

          <details className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2">
            <summary className="cursor-pointer text-[10px] font-bold text-on-surface">
              Advanced identity filters
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="discovery-lei">
                  LEI
                </label>
                <input
                  id="discovery-lei"
                  maxLength={20}
                  value={input.lei}
                  onChange={(event) =>
                    setInput((current) => ({
                      ...current,
                      lei: event.target.value.toUpperCase(),
                    }))
                  }
                  className={inputClass}
                  placeholder="20-character LEI"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="discovery-registration">
                  Registration number
                </label>
                <input
                  id="discovery-registration"
                  value={input.registrationNumber}
                  onChange={(event) =>
                    setInput((current) => ({
                      ...current,
                      registrationNumber: event.target.value,
                    }))
                  }
                  className={inputClass}
                  placeholder="e.g. 00445790"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="discovery-jurisdiction">
                  Registered jurisdiction
                </label>
                <input
                  id="discovery-jurisdiction"
                  maxLength={10}
                  value={input.jurisdiction}
                  onChange={(event) =>
                    setInput((current) => ({
                      ...current,
                      jurisdiction: event.target.value.toUpperCase(),
                    }))
                  }
                  className={inputClass}
                  placeholder="GB or US-CA"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="discovery-entity-status">
                  Entity status
                </label>
                <select
                  id="discovery-entity-status"
                  value={input.entityStatus}
                  onChange={(event) =>
                    setInput((current) => ({
                      ...current,
                      entityStatus: event.target.value as SearchInput["entityStatus"],
                    }))
                  }
                  className={inputClass}
                >
                  <option value="">Any status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant" htmlFor="discovery-registration-status">
                  Registration status
                </label>
                <select
                  id="discovery-registration-status"
                  value={input.registrationStatus}
                  onChange={(event) =>
                    setInput((current) => ({
                      ...current,
                      registrationStatus: event.target.value as SearchInput["registrationStatus"],
                    }))
                  }
                  className={inputClass}
                >
                  <option value="">Any status</option>
                  <option value="issued">Issued</option>
                  <option value="lapsed">Lapsed</option>
                  <option value="retired">Retired</option>
                  <option value="annulled">Annulled</option>
                </select>
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-2 text-[10px] text-on-surface-variant">
            <span className="font-semibold">Supported GLEIF filters:</span>
            {(response?.supported_filters ?? [
              "company_name",
              "country",
              "lei",
              "registration_number",
              "jurisdiction",
              "entity_status",
              "registration_status",
            ]).map((filter) => (
              <span
                key={filter}
                className="rounded-full bg-surface-container px-2 py-0.5 font-semibold"
              >
                {filter.replaceAll("_", " ")}
              </span>
            ))}
            <span className="rounded bg-surface-container px-1.5 py-0.5">
              Region, city, domain, industry, size, revenue and contacts are not
              supported GLEIF search filters.
            </span>
          </div>
          <p className="text-[10px] text-on-surface-variant">
            Country is the legal-address country, not proof of operational
            location. Registered jurisdiction is not proof of operational
            location either.
          </p>
          {response?.icp_context_used.length ? (
            <p className="text-[10px] text-on-surface-variant">
              ICP context: {response.icp_context_used.join(", ")}
            </p>
          ) : null}
        </form>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-on-surface">Source status</h2>
          <button
            type="button"
            onClick={() => void loadSources()}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-outline-variant/30 px-2.5 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[14px]">refresh</span>
            Refresh
          </button>
        </div>
        {sourcesLoading ? (
          <p className="mt-2 text-xs text-on-surface-variant">Loading sources…</p>
        ) : sourcesError ? (
          <p className="mt-2 text-xs text-error">{sourcesError}</p>
        ) : sources.length === 0 ? (
          <p className="mt-2 text-xs text-on-surface-variant">
            No connector-backed sources are registered.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
            {sources.map((source) => (
              <div
                key={source.source_id}
                className="rounded-lg border border-outline-variant/25 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-on-surface">{source.name}</p>
                    <p className="text-[10px] text-on-surface-variant">
                      {source.connector_key} · {source.licence_status.replaceAll("_", " ")}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${licenceBadge(source)}`}
                  >
                    {source.eligible ? "Eligible" : "Blocked"}
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] text-on-surface-variant">
                  {source.message}
                </p>
                {source.error && (
                  <p className="mt-1 text-[10px] text-error">{source.error}</p>
                )}
                {source.attribution && (
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    {source.attribution}
                  </p>
                )}
                {source.eligible && source.provider_total > 0 && (
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Page {source.page} · {source.page_size} per page ·{" "}
                    {source.provider_total.toLocaleString()} provider matches
                    {source.has_more ? " · more available" : ""}
                  </p>
                )}
                {source.documentation_url && (
                  <a
                    href={source.documentation_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-[10px] font-semibold text-primary"
                  >
                    Source documentation
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
        {!sourcesLoading && sources.length > 0 && eligibleSources.length === 0 && (
          <p className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-[11px] text-error">
            No source is currently eligible. Pending, restricted or disabled sources
            cannot execute discovery.
          </p>
        )}
      </section>

      {searchError && (
        <div className="rounded-xl border border-error/20 bg-error-container/20 p-4 text-xs text-error">
          {searchError}
        </div>
      )}

      {conversionError && (
        <div className="rounded-xl border border-error/20 bg-error-container/20 p-4 text-xs text-error">
          {conversionError}
        </div>
      )}

      {searching && (
        <div className="rounded-2xl border border-outline-variant/20 bg-surface-container-lowest p-8 text-center">
          <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
            progress_activity
          </span>
          <p className="mt-2 text-xs text-on-surface-variant">
            Searching approved sources…
          </p>
        </div>
      )}

      {!searching && response && (
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-on-surface">
                {response.results.length === 0
                  ? "No company results"
                  : `${response.results.length} company result${response.results.length === 1 ? "" : "s"}`}
              </h2>
              <p className="mt-0.5 text-[10px] text-on-surface-variant">
                Retrieved {formatRetrievedAt(response.retrieved_at)} ·{" "}
                {response.applied_filters.join(", ")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void convertSelected()}
              disabled={selected.length === 0 || converting}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[15px]">
                person_add
              </span>
              {converting
                ? "Adding…"
                : `Add selected to Leads${selected.length ? ` (${selected.length})` : ""}`}
            </button>
          </div>

          {response.results.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-low p-8 text-center">
              <span className="material-symbols-outlined text-2xl text-on-surface-variant">
                domain_disabled
              </span>
              <p className="mt-2 text-sm font-semibold text-on-surface">
                No matching companies
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                Try a different legal name or remove the country filter. The approved
                source does not support industry-only discovery.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {response.results.map((result) => {
                const key = resultKey(result);
                const leadId = result.existing_lead_id ?? convertedLeads[key];
                return (
                  <li
                    key={key}
                    className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3"
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${result.legal_name}`}
                        checked={selected.includes(key)}
                        disabled={Boolean(leadId)}
                        onChange={() => toggleSelected(key)}
                        className="mt-1 h-3.5 w-3.5 rounded border-outline-variant text-primary disabled:opacity-40"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-on-surface">
                              {result.legal_name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-on-surface-variant">
                              {[
                                result.city,
                                result.region,
                                result.country,
                                result.jurisdiction,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "Location not supplied"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {result.duplicate && (
                              <span className="rounded-full bg-tertiary-container/40 px-2 py-0.5 text-[10px] font-bold text-on-tertiary-container">
                                Possible duplicate
                              </span>
                            )}
                            {leadId && (
                              <Link
                                href="/leads"
                                className="rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold text-on-secondary-container"
                              >
                                Existing lead
                              </Link>
                            )}
                            <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                              {result.registration_status ?? "registration unknown"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[10px] text-on-surface-variant sm:grid-cols-2">
                          <span>
                            <strong className="text-on-surface">LEI:</strong>{" "}
                            {result.lei ?? result.source_record_id}
                          </span>
                          <span>
                            <strong className="text-on-surface">Registration:</strong>{" "}
                            {result.registration_number ?? "Not supplied"}
                          </span>
                          <span>
                            <strong className="text-on-surface">
                              Registration authority:
                            </strong>{" "}
                            {result.registration_authority ?? "Not supplied"}
                          </span>
                          <span>
                            <strong className="text-on-surface">Legal form:</strong>{" "}
                            {result.legal_form ?? "Not supplied"}
                          </span>
                          <span>
                            <strong className="text-on-surface">Entity status:</strong>{" "}
                            {result.organisation_status ?? "Not supplied"}
                            {result.legal_entity_status
                              ? ` · normalized: ${result.legal_entity_status}`
                              : ""}
                          </span>
                          <span>
                            <strong className="text-on-surface">
                              Registration status:
                            </strong>{" "}
                            {result.registration_status ?? "Not supplied"}
                          </span>
                          <span className="sm:col-span-2">
                            <strong className="text-on-surface">Address:</strong>{" "}
                            {result.address ?? "Not supplied"}
                          </span>
                        </div>

                        {result.duplicate && (
                          <p className="mt-2 rounded-lg bg-tertiary-container/20 px-2.5 py-1.5 text-[10px] text-on-tertiary-container">
                            Matches an existing organisation:{" "}
                            <strong>{result.duplicate.name}</strong> ·{" "}
                            {result.duplicate.reason}. Adding this result links the lead
                            to the existing organisation.
                            {result.duplicates.length > 1
                              ? ` ${result.duplicates.length} possible duplicates were found.`
                              : ""}
                          </p>
                        )}
                        {leadId && (
                          <p className="mt-2 text-[10px] text-on-surface-variant">
                            This organisation already has an active workspace lead.
                          </p>
                        )}

                        <div className="mt-2">
                          <AssessmentPanel
                            assessment={result.assessment}
                            compact
                          />
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 pt-2 text-[10px] text-on-surface-variant">
                          <span>
                            {result.source_name} · {result.confidence} confidence ·{" "}
                            {formatRetrievedAt(result.retrieved_at)}
                          </span>
                          {result.source_url && (
                            <a
                              href={result.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-primary"
                            >
                              Source record
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {(response.page > 1 || response.has_more) && (
            <div className="mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handlePage(response.page - 1)}
                disabled={response.page <= 1 || searching}
                className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-[10px] text-on-surface-variant">
                Page {response.page} · {response.page_size} per page ·{" "}
                {response.total.toLocaleString()} provider matches (not a unique
                company count)
              </span>
              <button
                type="button"
                onClick={() => handlePage(response.page + 1)}
                disabled={!response.has_more || searching}
                className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}

          <div className="mt-4 rounded-lg border border-outline-variant/25 bg-surface-container-low p-3 text-[10px] text-on-surface-variant">
            <strong className="text-on-surface">Provenance:</strong>{" "}
            {response.sources
              .filter((source) => source.result_count > 0)
              .map((source) => `${source.name} · ${source.attribution ?? "attribution unavailable"}`)
              .join(" | ") || "No source returned results."}
            <br />
            <strong className="text-on-surface">Not available:</strong>{" "}
            {response.unsupported_filters.join(", ")}. Approved sources currently
            provide company/legal-entity records only, not professional contacts.
          </div>
        </section>
      )}

      {!searching && !response && (
        <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined text-3xl text-on-surface-variant">
            travel_explore
          </span>
          <p className="mt-2 text-sm font-semibold text-on-surface">
            Search approved company sources
          </p>
          <p className="mx-auto mt-1 max-w-lg text-xs text-on-surface-variant">
            Results come from registered sources that passed licence and commercial-use
            review. Pending and disabled sources are never queried.
          </p>
        </section>
      )}
    </div>
  );
}
