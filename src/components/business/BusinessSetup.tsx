"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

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

type Tab = "profile" | "services" | "icp";

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "profile", label: "Business profile", icon: "badge" },
  { id: "services", label: "Services", icon: "sell" },
  { id: "icp", label: "Ideal customer profile", icon: "track_changes" },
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
        profileResult.status === "fulfilled" ? profileResult.value : null
      );
      setServices(
        servicesResult.status === "fulfilled" ? servicesResult.value : []
      );
      setIcp(icpResult.status === "fulfilled" ? icpResult.value : null);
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

  if (!workspace && loading) {
    return (
      <DashboardShell title="Business Setup" subtitle="Profile, services and ICP">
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
      <DashboardShell title="Business Setup" subtitle="Profile, services and ICP">
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before configuring business setup.
        </div>
      </DashboardShell>
    );
  }

  const completed = [
    profile !== null,
    services.some((service) => service.is_active),
    icp !== null,
  ];
  const completedCount = completed.filter(Boolean).length;
  const completionPercent = Math.round((completedCount / 3) * 100);

  return (
    <DashboardShell
      title="Business Setup"
      subtitle="Your business profile, services and ideal customer profile"
    >
      {notice && (
        <div className="fixed bottom-20 right-4 z-50 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg flex items-center gap-2">
          <span className="material-symbols-outlined text-secondary text-[16px]">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-5">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-on-surface tracking-tight">
                  {workspace.name}
                </h1>
                <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                  {completionPercent}% complete
                </span>
              </div>
              <p className="text-xs text-on-surface-variant mt-1">
                This information will guide future prospect discovery, qualification
                and outreach. It is saved to this workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[15px]">refresh</span>
              Refresh
            </button>
          </div>

          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${completionPercent}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {TABS.map((tab, index) => {
              const done = completed[index];
              const isActive = activeTab === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={tabHref(tab.id)}
                  scroll={false}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isActive
                      ? "border-primary/30 bg-primary-fixed/30"
                      : "border-outline-variant/25 bg-surface-container-low hover:bg-surface-container"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-secondary text-on-secondary"
                        : "bg-surface-container-highest text-on-surface-variant"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      {done ? "check" : tab.icon}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-bold text-on-surface truncate">
                      {tab.label}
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
              className="mt-3 h-8 rounded-lg bg-primary px-3 text-[11px] font-bold text-on-primary"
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
