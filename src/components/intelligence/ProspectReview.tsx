"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import AssessmentPanel from "@/components/assessment/AssessmentPanel";
import DiscoveryContactPanel from "@/components/discovery/DiscoveryContactPanel";
import DiscoveryUnlockDialog from "@/components/discovery/DiscoveryUnlockDialog";
import {
  useDiscoveryContactUnlock,
  useDiscoveryLeadConversion,
} from "@/components/discovery/useDiscoveryActions";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { fitLabel, fitTone } from "@/lib/assessment-types";
import { countryLabel } from "@/lib/countries";
import { leadDetailHref } from "@/lib/customer-routes";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import type {
  DiscoveryCompanyResult,
  DiscoverySearchResponse,
} from "@/lib/discovery-types";
import { resultKey } from "@/lib/discovery-types";
import { formatApiError } from "@/lib/display";
import { canManageLeads } from "@/lib/permissions";

function formatDate(value: string | null): string {
  if (!value) return "Not supplied";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}

function locationLabel(result: DiscoveryCompanyResult): string {
  return (
    [
      result.city,
      result.region,
      result.country ? countryLabel(result.country) : null,
    ]
      .filter(Boolean)
      .join(", ") || "Location not supplied"
  );
}

export default function ProspectReview() {
  const { api, workspace, isDemoMode } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();
  const searchParams = useSearchParams();
  const sourceId = searchParams.get("source_id")?.trim() ?? "";
  const sourceRecordId = searchParams.get("source_record_id")?.trim() ?? "";
  const companyName = (searchParams.get("company_name") ?? "").trim();
  const country = searchParams.get("country")?.trim() ?? "";
  const lei = searchParams.get("lei")?.trim() ?? "";
  const registrationNumber =
    searchParams.get("registration_number")?.trim() ?? "";
  const jurisdiction = searchParams.get("jurisdiction")?.trim() ?? "";

  const workspaceId = workspace?.id ?? null;
  const searchLei = !lei && sourceRecordId.length === 20 ? sourceRecordId : lei;
  const creditBalance = platformUser?.creditsBalance ?? null;
  const canAddLead = canManageLeads(workspace?.role);

  const [prospect, setProspect] = useState<DiscoveryCompanyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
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
    workspaceId,
    isDemoMode,
    creditBalance,
    onNotice: setNotice,
  });
  const {
    savingLeadKey,
    convertedLeads,
    alreadySavedKeys,
    leadError,
    saveLead,
  } = useDiscoveryLeadConversion({
    api,
    workspaceId,
    onNotice: setNotice,
  });

  const loadProspect = useCallback(async () => {
    if (!workspaceId || !sourceRecordId) {
      setProspect(null);
      setLoading(false);
      return;
    }
    const queryName = companyName.slice(0, 200);
    if (!queryName && !searchLei && !registrationNumber) {
      setProspect(null);
      setNotFound(true);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const response = await api.post<DiscoverySearchResponse>(
        `/workspaces/${workspaceId}/discovery/search`,
        {
          company_name: queryName.length >= 2 ? queryName : null,
          country: country || null,
          lei: searchLei || null,
          registration_number: registrationNumber || null,
          jurisdiction: jurisdiction || null,
          page: 1,
          page_size: 20,
          use_icp_context: false,
        }
      );
      const match =
        response.results.find(
          (item) =>
            item.source_record_id === sourceRecordId &&
            (!sourceId || item.source_id === sourceId)
        ) ?? null;
      if (!match) {
        setProspect(null);
        setNotFound(true);
        return;
      }
      setProspect(match);
      ingestUnlockedContacts([match]);
    } catch (loadError) {
      setProspect(null);
      setError(
        formatApiError(
          loadError,
          "Unable to load this prospect for review. Please try again."
        )
      );
    } finally {
      setLoading(false);
    }
  }, [
    api,
    companyName,
    country,
    ingestUnlockedContacts,
    jurisdiction,
    registrationNumber,
    searchLei,
    sourceId,
    sourceRecordId,
    workspaceId,
  ]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadProspect();
  }, [loadProspect]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const unlockedContact = useMemo(() => {
    if (!prospect) return null;
    return (
      prospect.unlocked_contact ??
      unlockedContacts[resultKey(prospect)] ??
      null
    );
  }, [prospect, unlockedContacts]);

  if (!workspace && !loading) {
    return (
      <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
        Select an active workspace before reviewing prospects.
      </div>
    );
  }

  if (!sourceRecordId) {
    return (
      <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-fixed text-on-primary-fixed-variant">
          <span className="material-symbols-outlined text-2xl">
            travel_explore
          </span>
        </div>
        <h1 className="mt-3 text-lg font-extrabold text-on-surface">
          Review a prospect
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-xs sm:text-sm leading-relaxed text-on-surface-variant">
          Choose a business in Find Clients and select{" "}
          <strong className="text-on-surface">Review prospect</strong> to
          inspect its available company information, match context and contact
          intelligence here.
        </p>
        <div className="mt-4 flex flex-col-reverse items-center justify-center gap-2 sm:flex-row">
          <Link
            href="/leads"
            className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface"
          >
            Open Leads
          </Link>
          <Link
            href="/people-discovery"
            className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
          >
            <span className="material-symbols-outlined text-[17px]">
              person_search
            </span>
            Find Clients
          </Link>
        </div>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
          <div className="h-64 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <section className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
        <p className="text-sm font-bold text-error">
          Unable to load this prospect
        </p>
        <p className="mt-1 text-xs text-on-surface-variant">{error}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadProspect()}
            className="min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
          >
            Try again
          </button>
          <Link
            href="/people-discovery"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
          >
            Back to Find Clients
          </Link>
        </div>
      </section>
    );
  }

  if (notFound || !prospect) {
    return (
      <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-8 text-center">
        <span className="material-symbols-outlined text-3xl text-outline">
          search_off
        </span>
        <h1 className="mt-2 text-base font-bold text-on-surface">
          Prospect details are not available
        </h1>
        <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-on-surface-variant">
          This prospect may have changed, or the review link may be incomplete.
          Return to Find Clients to search again.
        </p>
        <Link
          href="/people-discovery"
          className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
        >
          Back to Find Clients
        </Link>
      </section>
    );
  }

  const key = resultKey(prospect);
  const existingLeadId =
    prospect.existing_lead_id ?? convertedLeads[key] ?? null;
  const alreadySaved = Boolean(existingLeadId || alreadySavedKeys[key]);
  const identityRows: Array<{ label: string; value: string | null }> = [
    { label: "Registration number", value: prospect.registration_number },
    { label: "Registration authority", value: prospect.registration_authority },
    { label: "Jurisdiction", value: prospect.jurisdiction },
    { label: "Registration status", value: prospect.registration_status },
    { label: "Legal form", value: prospect.legal_form },
    { label: "LEI", value: prospect.lei },
    { label: "Entity status", value: prospect.legal_entity_status },
    { label: "Organisation status", value: prospect.organisation_status },
  ];
  const visibleIdentityRows = identityRows.filter((row) => row.value);

  return (
    <>
      {notice ? (
        <div className="fixed bottom-20 right-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg sm:left-auto">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="space-y-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/people-discovery"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[17px]">
              arrow_back
            </span>
            Back to Find Clients
          </Link>
          {alreadySaved ? (
            <span className="rounded-full bg-secondary-container px-2.5 py-1 text-[10px] font-bold text-on-secondary-container">
              Already in Leads
            </span>
          ) : null}
        </div>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
              Prospect review
            </p>
            {isDemoMode ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                Simulated demo prospect
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="break-words text-xl font-extrabold tracking-tight text-on-surface sm:text-2xl">
                  {prospect.legal_name}
                </h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${fitTone(
                    prospect.assessment.icp_fit
                  )}`}
                >
                  {fitLabel(prospect.assessment.icp_fit)}
                </span>
              </div>
              {prospect.trading_name &&
              prospect.trading_name !== prospect.legal_name ? (
                <p className="mt-0.5 text-xs text-on-surface-variant">
                  Trading as {prospect.trading_name}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-on-surface-variant">
                {locationLabel(prospect)}
                {prospect.industry ? ` - ${prospect.industry}` : ""}
                {prospect.business_category &&
                prospect.business_category !== prospect.industry
                  ? ` - ${prospect.business_category}`
                  : ""}
              </p>
              {prospect.source_context ? (
                <p className="mt-1 text-[10px] font-semibold text-primary">
                  {prospect.source_context}
                </p>
              ) : null}
            </div>
            {prospect.website_url ? (
              <a
                href={prospect.website_url}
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
          {prospect.description ? (
            <p className="mt-3 max-w-3xl text-xs leading-relaxed text-on-surface-variant sm:text-sm">
              {prospect.description}
            </p>
          ) : null}
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="space-y-4">
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h2 className="text-sm font-bold text-on-surface">
                Company information
              </h2>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Information returned by the discovery source for this business.
              </p>

              <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl bg-surface-container-low p-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-outline">
                    Location
                  </dt>
                  <dd className="mt-0.5 text-xs text-on-surface">
                    {locationLabel(prospect)}
                  </dd>
                  {prospect.address ? (
                    <dd className="mt-1 text-[11px] text-on-surface-variant">
                      {prospect.address}
                    </dd>
                  ) : null}
                </div>
                <div className="rounded-xl bg-surface-container-low p-3">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-outline">
                    Industry
                  </dt>
                  <dd className="mt-0.5 text-xs text-on-surface">
                    {prospect.industry || "Not supplied by the source"}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 rounded-xl border border-outline-variant/20 p-3">
                <h3 className="text-xs font-bold text-on-surface">
                  Registration &amp; identity
                </h3>
                {visibleIdentityRows.length > 0 ? (
                  <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-2">
                    {visibleIdentityRows.map((row) => (
                      <div key={row.label}>
                        <dt className="text-outline">{row.label}</dt>
                        <dd className="break-words font-semibold text-on-surface">
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="mt-2 text-[11px] text-on-surface-variant">
                    No registration details were supplied by the source.
                  </p>
                )}
              </div>

              <details className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                <summary className="cursor-pointer text-xs font-bold text-on-surface">
                  Source &amp; provenance
                </summary>
                <dl className="mt-2 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
                  <div>
                    <dt className="text-outline">Source</dt>
                    <dd className="font-semibold text-on-surface">
                      {prospect.source_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-outline">Source record</dt>
                    <dd className="break-all font-semibold text-on-surface">
                      {prospect.source_record_id}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-outline">Retrieved</dt>
                    <dd className="font-semibold text-on-surface">
                      {formatDate(prospect.retrieved_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-outline">Confidence</dt>
                    <dd className="font-semibold text-on-surface">
                      {prospect.confidence}
                    </dd>
                  </div>
                  {prospect.attribution ? (
                    <div className="sm:col-span-2">
                      <dt className="text-outline">Attribution</dt>
                      <dd className="font-semibold text-on-surface">
                        {prospect.attribution}
                      </dd>
                    </div>
                  ) : null}
                  {prospect.source_url ? (
                    <div className="sm:col-span-2">
                      <dt className="text-outline">Source link</dt>
                      <dd>
                        <a
                          href={prospect.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all font-semibold text-primary hover:underline"
                        >
                          Open source record
                        </a>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </details>
            </section>

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h2 className="text-sm font-bold text-on-surface">
                Match with your Ideal Clients
              </h2>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Review the supplied match context before deciding whether to
                pursue this business.
              </p>
              <div className="mt-3">
                <AssessmentPanel assessment={prospect.assessment} />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-outline">
                Match information is supplied by the discovery response. It is
                not a guarantee of fit, buying intent or qualification.
              </p>
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h2 className="text-sm font-bold text-on-surface">
                Contact intelligence
              </h2>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Preview contact availability separately from any unlocked
                decision-maker details.
              </p>
              <div className="mt-3">
                <DiscoveryContactPanel
                  result={prospect}
                  unlockedContact={unlockedContact}
                  isDemoMode={isDemoMode}
                  creditBalance={creditBalance}
                  unlockingKey={unlockingKey}
                  onRequestUnlock={openUnlock}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h2 className="text-sm font-bold text-on-surface">
                Next step
              </h2>
              {alreadySaved ? (
                <>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                    This business is saved as a workspace lead. Review its
                    qualification and stage in Leads.
                  </p>
                  <Link
                    href={leadDetailHref(existingLeadId)}
                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
                  >
                    View Lead
                    <span className="material-symbols-outlined text-[17px]">
                      arrow_forward
                    </span>
                  </Link>
                </>
              ) : (
                <>
                  <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                    Add this business to Leads when you are ready to review and
                    qualify it. Adding it does not start outreach.
                  </p>
                  {canAddLead ? (
                    <button
                      type="button"
                      onClick={() => void saveLead(prospect)}
                      disabled={savingLeadKey !== null}
                      className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        person_add
                      </span>
                      {savingLeadKey === key ? "Adding…" : "Add to Leads"}
                    </button>
                  ) : (
                    <p className="mt-3 rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
                      Your role can review this prospect but cannot add leads.
                    </p>
                  )}
                </>
              )}
              {leadError ? (
                <p
                  role="alert"
                  className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
                >
                  {leadError}
                </p>
              ) : null}
              <div className="mt-3 border-t border-outline-variant/20 pt-3">
                <Link
                  href="/people-discovery"
                  className="inline-flex min-h-10 items-center gap-1.5 text-[11px] font-bold text-primary hover:underline"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    arrow_back
                  </span>
                  Return to Find Clients
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>

      <DiscoveryUnlockDialog
        target={unlockTarget}
        error={unlockError}
        unlocking={unlockingKey !== null}
        creditBalance={creditBalance}
        onClose={closeUnlock}
        onConfirm={() => void confirmUnlock()}
      />
    </>
  );
}
