"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import DashboardShell from "@/components/dashboard/DashboardShell";
import ContactsManager from "@/components/leads/ContactsManager";
import LeadsManager from "@/components/leads/LeadsManager";
import OrganisationsManager from "@/components/leads/OrganisationsManager";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";

type Tab = "leads" | "organisations" | "contacts";

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "leads", label: "Leads", icon: "folder_shared" },
  { id: "organisations", label: "Organisations", icon: "domain" },
  { id: "contacts", label: "Contacts", icon: "person" },
];

export default function LeadManagement() {
  const { api, workspace } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const requestedTab = searchParams.get("tab");
  const activeTab: Tab =
    requestedTab === "organisations" || requestedTab === "contacts"
      ? requestedTab
      : "leads";
  const selectedLeadId =
    activeTab === "leads" ? searchParams.get("lead") : null;

  const [leads, setLeads] = useState<Lead[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const updateQuery = useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(changes).forEach(([key, value]) => {
        if (value === null || value === "") params.delete(key);
        else params.set(key, value);
      });
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const selectTab = (tab: Tab) => {
    updateQuery({ tab: tab === "leads" ? null : tab, lead: null });
  };

  const selectLead = (leadId: string | null) => {
    updateQuery({ tab: null, lead: leadId });
  };

  const load = useCallback(async () => {
    if (!workspace) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [leadList, organisationList, contactList] = await Promise.all([
        api.get<Lead[]>(`/workspaces/${workspace.id}/leads?limit=200`),
        api.get<Organisation[]>(
          `/workspaces/${workspace.id}/organisations?limit=200`
        ),
        api.get<Contact[]>(`/workspaces/${workspace.id}/contacts?limit=200`),
      ]);
      setLeads(leadList);
      setOrganisations(organisationList);
      setContacts(contactList);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setError(
          "Your role does not include access to workspace leads. Ask a workspace Owner or Admin for access."
        );
      } else {
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : "Unable to load lead management data."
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
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!workspace && loading) {
    return (
      <DashboardShell
        title="Leads"
        subtitle="Review, qualify and manage your saved leads"
      >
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
      <DashboardShell
        title="Leads"
        subtitle="Review, qualify and manage your saved leads"
      >
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before managing leads.
        </div>
      </DashboardShell>
    );
  }

  const counts: Record<Tab, number> = {
    leads: leads.filter((lead) => !lead.archived_at).length,
    organisations: organisations.length,
    contacts: contacts.length,
  };

  return (
    <DashboardShell
      title="Leads"
      subtitle="Review, qualify and manage your saved leads"
    >
      {notice ? (
        <div className="fixed bottom-20 right-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg sm:left-auto">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="space-y-4 pb-4">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-on-surface">
                {workspace.name}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                Leads, notes and qualification decisions are private to this
                workspace. Shared organisation and contact records remain
                available for reference.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[16px]">
                refresh
              </span>
              Refresh
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab === tab.id}
                onClick={() => selectTab(tab.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-[11px] font-semibold transition-colors ${
                  activeTab === tab.id
                    ? "border-primary/30 bg-primary-fixed/30 text-on-surface"
                    : "border-outline-variant/25 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {tab.icon}
                </span>
                {tab.label}
                <span className="rounded-full bg-surface-container px-1.5 py-0.5 text-[10px]">
                  {counts[tab.id]}
                </span>
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest"
              />
            ))}
          </div>
        ) : null}

        {!loading && error ? (
          <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
            <p className="text-sm font-bold text-error">
              Unable to load lead management
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
            >
              Try again
            </button>
          </div>
        ) : null}

        {!loading && !error ? (
          <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
            {activeTab === "leads" ? (
              <LeadsManager
                leads={leads}
                organisations={organisations}
                contacts={contacts}
                selectedLeadId={selectedLeadId}
                onSelectLead={selectLead}
                onChange={setLeads}
                onSuccess={setNotice}
              />
            ) : null}
            {activeTab === "organisations" ? (
              <OrganisationsManager
                organisations={organisations}
                onChange={setOrganisations}
                onSuccess={setNotice}
              />
            ) : null}
            {activeTab === "contacts" ? (
              <ContactsManager
                contacts={contacts}
                organisations={organisations}
                onChange={setContacts}
                onSuccess={setNotice}
                onLeadCreated={(lead) => {
                  setLeads((current) => [
                    lead,
                    ...current.filter((item) => item.id !== lead.id),
                  ]);
                  selectLead(lead.id);
                  void load();
                }}
              />
            ) : null}
          </section>
        ) : null}
      </div>
    </DashboardShell>
  );
}
