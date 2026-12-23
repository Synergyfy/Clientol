"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import BusinessProfileForm from "@/components/business/BusinessProfileForm";
import IcpForm from "@/components/business/IcpForm";
import ServicesManager from "@/components/business/ServicesManager";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { ApiError } from "@/lib/api";
import {
  type BusinessProfile,
  type ICP,
  type Service,
} from "@/lib/business-types";
import { getBusinessProfileCompletion } from "@/lib/business-completion";

type Tab = "profile" | "services" | "icp";

const TABS: Array<{ id: Tab; label: string; shortLabel: string; icon: string }> = [
  { id: "profile", label: "Business profile", shortLabel: "Profile", icon: "badge" },
  { id: "services", label: "Services & offerings", shortLabel: "Services", icon: "sell" },
  {
    id: "icp",
    label: "Ideal Clients",
    shortLabel: "Ideal Clients",
    icon: "track_changes",
  },
];

function parseTab(value: string | null): Tab {
  return value === "services" || value === "icp" ? value : "profile";
}

function tabHref(tab: Tab): string {
  return tab === "profile" ? "/business" : `/business?tab=${tab}`;
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export default function BusinessSetup() {
  const searchParams = useSearchParams();
  const activeTab = parseTab(searchParams.get("tab"));
  const { api, workspace } = useWorkspace();
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [icp, setIcp] = useState<ICP | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspace) return;
    setLoading(true);
    setError(null);

    const [profileResult, servicesResult, icpResult] = await Promise.allSettled([
      api.get<BusinessProfile>(`/workspaces/${workspace.id}/business-profile`),
      api.get<Service[]>(`/workspaces/${workspace.id}/services`),
      api.get<ICP>(`/workspaces/${workspace.id}/icp`),
    ]);

    const failures = [profileResult, servicesResult, icpResult].filter(
      (result) =>
        result.status === "rejected" && !isNotFound(result.reason)
    );

    if (failures.length > 0) {
      const first = failures[0] as PromiseRejectedResult;
      setError(
        first.reason instanceof ApiError
          ? first.reason.message
          : "Unable to load business setup data."
      );
    } else {
      setProfile(
        profileResult.status === "fulfilled" ? profileResult.value ?? null : null
      );
      setServices(
        servicesResult.status === "fulfilled" ? servicesResult.value ?? [] : []
      );
      setIcp(icpResult.status === "fulfilled" ? icpResult.value ?? null : null);
    }

    setLoading(false);
  }, [api, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const completion = useMemo(
    () => getBusinessProfileCompletion(profile, services),
    [profile, services]
  );
  const requiredPercent = Math.round(
    (completion.required.completed / completion.required.total) * 100
  );

  if (!workspace && loading) {
    return (
      <DashboardShell
        title="Business Profile & Services"
        subtitle="Tell Clientol what you sell and who you help"
      >
        <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined text-2xl text-primary animate-spin inline-block">
            progress_activity
          </span>
          <p className="text-xs text-on-surface-variant mt-2">Loading workspace…</p>
        </div>
      </DashboardShell>
    );
  }

  if (!workspace) {
    return (
      <DashboardShell
        title="Business Profile & Services"
        subtitle="Tell Clientol what you sell and who you help"
      >
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before configuring business setup.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Business Profile & Services"
      subtitle="Tell Clientol what you sell and who you help"
    >
      {notice && (
        <div className="fixed bottom-20 right-4 left-4 sm:left-auto z-50 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-secondary text-[16px]">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-4 sm:space-y-5 pb-4">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
                Business setup
              </p>
              <h1 className="mt-1 text-lg sm:text-xl font-extrabold text-on-surface tracking-tight">
                {workspace.name}
              </h1>
              <p className="mt-1 text-xs text-on-surface-variant leading-relaxed">
                Tell Clientol what you sell, where you operate and the services you
                offer. This helps guide prospect discovery, qualification and
                outreach.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[15px]">refresh</span>
              Refresh
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full ${
                    completion.requiredComplete
                      ? "bg-emerald-600 text-white"
                      : "bg-primary text-on-primary"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {completion.requiredComplete ? "check" : "edit"}
                  </span>
                </span>
                <p className="text-xs font-bold text-on-surface">
                  {completion.requiredComplete
                    ? "Required information complete"
                    : "Complete the required information"}
                </p>
              </div>
              <span className="text-[11px] font-bold text-on-surface-variant">
                {completion.required.completed}/{completion.required.total} required
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
              <div
                className={`h-full rounded-full transition-all ${
                  completion.requiredComplete ? "bg-emerald-600" : "bg-primary"
                }`}
                style={{ width: `${requiredPercent}%` }}
              />
            </div>
            {completion.required.missing.length > 0 ? (
              <p className="mt-2 text-[11px] leading-relaxed text-amber-800">
                Missing required information:{" "}
                {completion.required.missing.join(", ")}.
              </p>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-on-surface-variant">
                Required information is saved. Recommended details below are
                helpful but optional; you do not need to fill optional fields to
                finish.
              </p>
            )}

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Required
                </p>
                <p className="mt-0.5 text-xs font-bold text-on-surface">
                  {completion.required.completed}/{completion.required.total} complete
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Needed to use the business profile.
                </p>
              </div>
              <div className="rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Recommended
                </p>
                <p className="mt-0.5 text-xs font-bold text-on-surface">
                  {completion.recommended.completed}/{completion.recommended.total} added
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  {completion.recommended.missing.length > 0
                    ? `Helpful: ${completion.recommended.missing.join(", ")}.`
                    : "Description, website, contact and an active service are present."}
                </p>
              </div>
              <div className="rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Optional
                </p>
                <p className="mt-0.5 text-xs font-bold text-on-surface">
                  {completion.optional.completed}/{completion.optional.total} added
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Leave blank if not needed.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {TABS.map((tab) => {
              const done =
                tab.id === "profile"
                  ? completion.requiredComplete
                  : tab.id === "services"
                    ? completion.activeServicesCount > 0
                    : icp !== null;
              const isActive = activeTab === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={tabHref(tab.id)}
                  scroll={false}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    isActive
                      ? "border-primary/30 bg-primary-fixed/30"
                      : "border-outline-variant/25 bg-surface-container-low hover:bg-surface-container"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-emerald-600 text-white"
                        : "bg-surface-container-highest text-on-surface-variant"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {done ? "check" : tab.icon}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-bold text-on-surface truncate">
                      <span className="sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                    </span>
                    <span className="block text-[10px] text-on-surface-variant">
                      {done ? "Saved" : "Needs setup"}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {completion.requiredComplete &&
        completion.activeServicesCount > 0 &&
        icp !== null ? (
          <section className="rounded-2xl border border-primary/25 bg-primary-fixed/25 p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Next step
              </p>
              <h2 className="mt-0.5 text-sm sm:text-base font-bold text-on-surface">
                Find potential clients
              </h2>
              <p className="mt-0.5 text-xs text-on-surface-variant">
                Your business profile, services and Ideal Clients are ready.
                Search for businesses that match what you offer.
              </p>
            </div>
            <Link
              href="/people-discovery"
              className="inline-flex min-h-11 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-container"
            >
              Find Potential Clients
              <span className="material-symbols-outlined text-[17px]">
                arrow_forward
              </span>
            </Link>
          </section>
        ) : completion.requiredComplete && activeTab !== "icp" ? (
          <section className="rounded-2xl border border-primary/25 bg-primary-fixed/25 p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Next step
              </p>
              <h2 className="mt-0.5 text-sm sm:text-base font-bold text-on-surface">
                {icp ? "Review your Ideal Clients" : "Set up your Ideal Clients"}
              </h2>
              <p className="mt-0.5 text-xs text-on-surface-variant">
                {completion.activeServicesCount === 0
                  ? "Add at least one active service so Clientol understands what you offer."
                  : icp
                    ? "Review your saved Ideal Clients before finding potential clients."
                    : "Your business profile is ready. Describe the clients you want to reach so Clientol can focus discovery."}
              </p>
            </div>
            <Link
              href={
                completion.activeServicesCount === 0
                  ? "/business?tab=services"
                  : "/business?tab=icp"
              }
              className="inline-flex min-h-11 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-container"
            >
              {completion.activeServicesCount === 0
                ? "Add services"
                : icp
                  ? "Review Ideal Clients"
                  : "Set up Ideal Clients"}
              <span className="material-symbols-outlined text-[17px]">
                arrow_forward
              </span>
            </Link>
          </section>
        ) : null}

        {loading && (
          <div className="space-y-2">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-20 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
            <p className="text-sm font-bold text-error">Unable to load business setup</p>
            <p className="text-xs text-on-surface-variant mt-1">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 h-9 rounded-lg bg-primary px-3 text-[11px] font-bold text-on-primary"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            {activeTab === "profile" && (
              <BusinessProfileForm
                key={`${workspace.id}-${profile?.id ?? "new"}`}
                profile={profile}
                onSaved={setProfile}
                onSuccess={setNotice}
              />
            )}
            {activeTab === "services" && (
              <ServicesManager
                key={workspace.id}
                services={services}
                onChange={setServices}
                onSuccess={setNotice}
              />
            )}
            {activeTab === "icp" && (
              <IcpForm
                key={`${workspace.id}-${icp?.id ?? "new"}`}
                icp={icp}
                services={services}
                onSaved={setIcp}
                onSuccess={setNotice}
              />
            )}
          </>
        )}
      </div>
    </DashboardShell>
  );
}
