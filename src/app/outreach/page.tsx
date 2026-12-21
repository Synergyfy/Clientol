"use client";

import { useCallback, useEffect, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import OutreachManager from "@/components/outreach/OutreachManager";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import type { Contact } from "@/lib/intelligence-types";
import type { Campaign } from "@/lib/outreach-types";

export default function OutreachPage() {
  const { api, workspace } = useWorkspace();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspace) return;
    setLoading(true);
    setError(null);
    try {
      const [campaignList, contactList] = await Promise.all([
        api.get<Campaign[]>(
          `/workspaces/${workspace.id}/campaigns?limit=200`
        ),
        api.get<Contact[]>(
          `/workspaces/${workspace.id}/contacts?limit=200`
        ),
      ]);
      setCampaigns(campaignList);
      setContacts(contactList);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setError(
          "Your role does not include outreach campaign access. Ask a workspace Owner or Admin."
        );
      } else {
        setError(
          formatError(loadError, "Unable to load outreach campaigns.")
        );
      }
    } finally {
      setLoading(false);
    }
  }, [api, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!workspace && loading) {
    return (
      <DashboardShell title="Outreach" subtitle="Campaign preparation and approval">
        <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
            progress_activity
          </span>
          <p className="mt-2 text-xs text-on-surface-variant">Loading workspace…</p>
        </div>
      </DashboardShell>
    );
  }

  if (!workspace) {
    return (
      <DashboardShell title="Outreach" subtitle="Campaign preparation and approval">
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before preparing outreach.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Outreach"
      subtitle="Campaign preparation, recipient eligibility and explicit approval"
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
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-on-surface">
                {workspace.name}
              </h1>
              <p className="mt-1 max-w-3xl text-xs text-on-surface-variant">
                Prepare recipients and message drafts, then submit for an
                explicit approval by a different authorised member. No email is
                sent, scheduled or automatically followed up in this phase.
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
            <p className="text-sm font-bold text-error">Unable to load outreach</p>
            <p className="mt-1 text-xs text-on-surface-variant">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && (
          <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
            <OutreachManager
              campaigns={campaigns}
              contacts={contacts}
              onRefresh={load}
              onSuccess={setNotice}
            />
          </section>
        )}
      </div>
    </DashboardShell>
  );
}

function formatError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message || fallback;
  }
  return error instanceof Error && error.message ? error.message : fallback;
}
