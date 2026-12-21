"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type {
  Contact,
  EmailVerificationStatus,
  Lead,
  Organisation,
  SourceObservation,
} from "@/lib/intelligence-types";
import type { Opportunity } from "@/lib/opportunity-types";
import { canManageContacts, canManageLeads } from "@/lib/permissions";

const VERIFICATION_STYLES: Record<EmailVerificationStatus, string> = {
  verified: "bg-emerald-100 text-emerald-800 border-emerald-200",
  risky: "bg-amber-100 text-amber-800 border-amber-200",
  unverified: "bg-slate-100 text-slate-700 border-slate-200",
  unknown: "bg-slate-100 text-slate-600 border-slate-200",
  invalid: "bg-rose-100 text-rose-800 border-rose-200",
};

function computeCompleteness(contact: Contact): {
  percent: number;
  populated: number;
  total: number;
} {
  const fields = [
    contact.full_name,
    contact.job_title,
    contact.department,
    contact.seniority,
    contact.email,
    contact.phone,
    contact.country,
    contact.city,
    contact.profile_url,
    contact.current_employment?.organisation_name,
  ];
  const populated = fields.filter((f) => Boolean(f && String(f).trim())).length;
  return {
    percent: Math.round((populated / fields.length) * 100),
    populated,
    total: fields.length,
  };
}

function decisionMakerRelevance(contact: Contact): {
  label: "High Relevance" | "Medium Relevance" | "Standard";
  badge: string;
} {
  const s = (contact.seniority ?? "").toLowerCase();
  if (s.includes("c-level") || s === "vp") {
    return {
      label: "High Relevance",
      badge: "bg-primary-fixed text-on-primary-fixed",
    };
  }
  if (s.includes("director") || s.includes("head")) {
    return {
      label: "Medium Relevance",
      badge: "bg-secondary-container/60 text-on-secondary-container",
    };
  }
  return {
    label: "Standard",
    badge: "bg-surface-container text-on-surface-variant",
  };
}

export default function ContactIntelligencePage() {
  const { api, workspace, isDemoMode } = useWorkspace();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [observations, setObservations] = useState<SourceObservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [verificationFilter, setVerificationFilter] = useState<string>("all");
  const [seniorityFilter, setSeniorityFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");

  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editJobTitle, setEditJobTitle] = useState("");
  const [editDepartment, setEditDepartment] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editVerification, setEditVerification] =
    useState<EmailVerificationStatus>("unverified");
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!workspace) return;
    let active = true;
    Promise.all([
      api.get<Contact[]>(`/workspaces/${workspace.id}/contacts?limit=200`),
      api.get<Organisation[]>(`/workspaces/${workspace.id}/organisations?limit=200`),
      api.get<Lead[]>(`/workspaces/${workspace.id}/leads?limit=200`),
      api.get<Opportunity[]>(`/workspaces/${workspace.id}/opportunities?limit=200`),
    ])
      .then(([cList, oList, lList, oppList]) => {
        if (!active) return;
        setContacts(cList);
        setOrganisations(oList);
        setLeads(lList);
        setOpportunities(oppList);
        setSelectedContactId((prev) => prev ?? cList[0]?.id ?? null);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load contacts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, workspace]);

  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === selectedContactId) ?? null,
    [contacts, selectedContactId]
  );

  useEffect(() => {
    if (!workspace || !selectedContactId) {
      return;
    }
    let active = true;
    api
      .get<SourceObservation[]>(
        `/workspaces/${workspace.id}/contacts/${selectedContactId}/observations`
      )
      .then((res) => {
        if (active) setObservations(res);
      })
      .catch(() => {
        if (active) setObservations([]);
      });
    return () => {
      active = false;
    };
  }, [api, selectedContactId, workspace]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      if (c.country) set.add(c.country);
    }
    return Array.from(set).sort();
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (
        verificationFilter !== "all" &&
        c.email_verification_status !== verificationFilter
      ) {
        return false;
      }
      if (
        seniorityFilter !== "all" &&
        (c.seniority ?? "").toLowerCase() !== seniorityFilter.toLowerCase()
      ) {
        return false;
      }
      if (countryFilter !== "all" && c.country !== countryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.job_title ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.current_employment?.organisation_name ?? "").toLowerCase().includes(q) ||
        (c.city ?? "").toLowerCase().includes(q)
      );
    });
  }, [contacts, countryFilter, search, seniorityFilter, verificationFilter]);

  const startEdit = (contact: Contact) => {
    setEditJobTitle(contact.job_title ?? "");
    setEditDepartment(contact.department ?? "");
    setEditPhone(contact.phone ?? "");
    setEditVerification(contact.email_verification_status);
    setEditing(true);
    setActionMessage(null);
  };

  const handleSaveEdit = async () => {
    if (!workspace || !selectedContact) return;
    setSubmitting(true);
    setActionMessage(null);
    try {
      const updated = await api.patch<Contact>(
        `/workspaces/${workspace.id}/contacts/${selectedContact.id}`,
        {
          title: editJobTitle.trim() || null,
          job_title: editJobTitle.trim() || null,
          department: editDepartment.trim() || null,
          phone: editPhone.trim() || null,
          email_verification_status: editVerification,
        }
      );
      setContacts((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      setEditing(false);
      setActionMessage("Contact details updated in workspace state.");
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to update contact."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToLeads = async (contact: Contact) => {
    if (!workspace) return;
    setSubmitting(true);
    setActionMessage(null);
    try {
      const orgId = contact.current_employment?.organisation_id ?? null;
      const orgName = contact.current_employment?.organisation_name;
      const created = await api.post<Lead>(
        `/workspaces/${workspace.id}/leads`,
        {
          display_name: orgName
            ? `${orgName} — ${contact.full_name}`
            : contact.full_name,
          organisation_id: orgId,
          contact_id: contact.id,
          source: "Contact Intelligence",
          status: "new",
          priority: "medium",
          notes: `Added from Contact Intelligence (${contact.job_title ?? "Decision Maker"}).`,
        }
      );
      setLeads((prev) => [created, ...prev]);
      setActionMessage(`Added ${contact.full_name} to Lead Management.`);
    } catch (err) {
      setActionMessage(
        err instanceof Error ? err.message : "Unable to create lead."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const contactOrg = useMemo(() => {
    if (!selectedContact?.current_employment?.organisation_id) return null;
    return (
      organisations.find(
        (o) => o.id === selectedContact.current_employment?.organisation_id
      ) ?? null
    );
  }, [organisations, selectedContact]);

  const contactLeads = useMemo(() => {
    if (!selectedContact) return [];
    return leads.filter((l) => l.contact_id === selectedContact.id);
  }, [leads, selectedContact]);

  const contactOpportunities = useMemo(() => {
    if (!selectedContact) return [];
    return opportunities.filter((o) => o.contact_id === selectedContact.id);
  }, [opportunities, selectedContact]);

  const canEdit = canManageContacts(workspace?.role);
  const canCreateLead = canManageLeads(workspace?.role);

  return (
    <DashboardShell
      title="Contact Intelligence"
      subtitle="Decision-Maker Profiles, Source Provenance & Outreach Eligibility"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {isDemoMode && (
          <div className="rounded-xl border border-primary/20 bg-primary-fixed/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-on-surface">
              <strong>Fictional Demo Data:</strong> Contacts, verification statuses, and provenance records below are seeded for demonstration. Verified email status does not automatically grant outreach consent.
            </span>
          </div>
        )}

        {/* Search & Filters */}
        <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, job title, email, company, or city..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-outline-variant/40 bg-surface text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <select
            aria-label="Filter by verification status"
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            className="h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs text-on-surface"
          >
            <option value="all">All Verification</option>
            <option value="verified">Verified</option>
            <option value="risky">Risky</option>
            <option value="unverified">Unverified</option>
            <option value="unknown">Unknown</option>
          </select>

          <select
            aria-label="Filter by seniority"
            value={seniorityFilter}
            onChange={(e) => setSeniorityFilter(e.target.value)}
            className="h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs text-on-surface"
          >
            <option value="all">All Seniority</option>
            <option value="C-Level">C-Level</option>
            <option value="VP">VP</option>
            <option value="Director">Director</option>
          </select>

          <select
            aria-label="Filter by country"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs text-on-surface"
          >
            <option value="all">All Countries</option>
            {countries.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="rounded-xl border border-error/30 bg-error-container/30 p-4 text-xs text-error">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Contact Table */}
          <div className="lg:col-span-7 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest overflow-hidden">
            <div className="px-4 py-3 border-b border-outline-variant/20 flex items-center justify-between">
              <h2 className="text-sm font-bold text-on-surface">
                Contacts ({filteredContacts.length})
              </h2>
              <span className="text-[11px] text-on-surface-variant">
                Select a contact to inspect provenance & eligibility
              </span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-on-surface-variant">
                Loading contact intelligence...
              </div>
            ) : filteredContacts.length === 0 ? (
              <div className="p-8 text-center text-xs text-on-surface-variant">
                No contacts match the current filters.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/15">
                {filteredContacts.map((contact) => {
                  const isSelected = contact.id === selectedContactId;
                  const relevance = decisionMakerRelevance(contact);
                  const completeness = computeCompleteness(contact);
                  return (
                    <button
                      key={contact.id}
                      type="button"
                      onClick={() => {
                        setSelectedContactId(contact.id);
                        setEditing(false);
                        setActionMessage(null);
                      }}
                      className={`w-full text-left p-4 transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        isSelected
                          ? "bg-primary-fixed/35"
                          : "hover:bg-surface-container-low/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-on-surface">
                            {contact.full_name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              VERIFICATION_STYLES[contact.email_verification_status]
                            }`}
                          >
                            {contact.email_verification_status}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${relevance.badge}`}
                          >
                            {relevance.label}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                          {contact.job_title ?? "Role unspecified"} ·{" "}
                          {contact.current_employment?.organisation_name ??
                            "Organisation unlinked"}
                        </p>
                        <p className="text-[11px] text-outline mt-1 truncate">
                          {contact.email ?? "No email"} ·{" "}
                          {[contact.city, contact.country]
                            .filter(Boolean)
                            .join(", ") || "Location unknown"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-bold text-on-surface">
                          {completeness.percent}%
                        </span>
                        <p className="text-[10px] text-outline">Completeness</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail Panel */}
          <div className="lg:col-span-5 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-5">
            {!selectedContact ? (
              <p className="text-xs text-on-surface-variant text-center py-8">
                Select a contact to view intelligence details.
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-on-surface">
                      {selectedContact.full_name}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {selectedContact.job_title ?? "Role unspecified"}
                      {selectedContact.department
                        ? ` · ${selectedContact.department}`
                        : ""}
                    </p>
                    <p className="text-[11px] text-outline mt-0.5">
                      {[selectedContact.city, selectedContact.country]
                        .filter(Boolean)
                        .join(", ") || "Location unknown"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canEdit && !editing && (
                      <button
                        type="button"
                        onClick={() => startEdit(selectedContact)}
                        className="px-2.5 py-1.5 rounded-lg border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container-low cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                    {canCreateLead && (
                      <button
                        type="button"
                        disabled={submitting || contactLeads.length > 0}
                        onClick={() => void handleAddToLeads(selectedContact)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {contactLeads.length > 0 ? "In Leads" : "Add to Leads"}
                      </button>
                    )}
                  </div>
                </div>

                {actionMessage && (
                  <div className="rounded-xl bg-primary-fixed/40 border border-primary/20 px-3 py-2 text-xs text-on-surface">
                    {actionMessage}
                  </div>
                )}

                {editing ? (
                  <div className="rounded-xl border border-outline-variant/30 bg-surface p-3.5 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="text-[11px] font-medium text-on-surface-variant">
                        Job Title
                        <input
                          value={editJobTitle}
                          onChange={(e) => setEditJobTitle(e.target.value)}
                          className="mt-1 w-full h-8 rounded-lg border border-outline-variant/40 bg-white px-2.5 text-xs text-on-surface"
                        />
                      </label>
                      <label className="text-[11px] font-medium text-on-surface-variant">
                        Department
                        <input
                          value={editDepartment}
                          onChange={(e) => setEditDepartment(e.target.value)}
                          className="mt-1 w-full h-8 rounded-lg border border-outline-variant/40 bg-white px-2.5 text-xs text-on-surface"
                        />
                      </label>
                      <label className="text-[11px] font-medium text-on-surface-variant">
                        Phone
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          className="mt-1 w-full h-8 rounded-lg border border-outline-variant/40 bg-white px-2.5 text-xs text-on-surface"
                        />
                      </label>
                      <label className="text-[11px] font-medium text-on-surface-variant">
                        Email Verification
                        <select
                          value={editVerification}
                          onChange={(e) =>
                            setEditVerification(
                              e.target.value as EmailVerificationStatus
                            )
                          }
                          className="mt-1 w-full h-8 rounded-lg border border-outline-variant/40 bg-white px-2 text-xs text-on-surface"
                        >
                          <option value="verified">Verified</option>
                          <option value="risky">Risky</option>
                          <option value="unverified">Unverified</option>
                          <option value="unknown">Unknown</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="px-3 py-1.5 rounded-lg border border-outline-variant/40 text-xs font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleSaveEdit()}
                        className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                      >
                        Save Changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-surface p-3 border border-outline-variant/20">
                      <p className="text-[10px] uppercase font-semibold text-outline">
                        Business Email
                      </p>
                      <p className="font-medium text-on-surface mt-0.5 break-all">
                        {selectedContact.email ?? "Unavailable"}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-1">
                        Verification:{" "}
                        <strong className="capitalize">
                          {selectedContact.email_verification_status}
                        </strong>
                      </p>
                    </div>
                    <div className="rounded-xl bg-surface p-3 border border-outline-variant/20">
                      <p className="text-[10px] uppercase font-semibold text-outline">
                        Direct Phone & Profile
                      </p>
                      <p className="font-medium text-on-surface mt-0.5">
                        {selectedContact.phone ?? "Not observed"}
                      </p>
                      {selectedContact.profile_url && (
                        <span className="text-[11px] text-primary block mt-1 truncate">
                          {selectedContact.profile_url}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Associated Organisation */}
                <div className="rounded-xl border border-outline-variant/25 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                      Associated Organisation
                    </span>
                    <Link
                      href="/leads?tab=organisations"
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      Open Organisations
                    </Link>
                  </div>
                  {contactOrg ? (
                    <>
                      <p className="text-xs font-semibold text-on-surface">
                        {contactOrg.name}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {contactOrg.industry ?? "Industry N/A"} ·{" "}
                        {contactOrg.company_size_range ?? "Size N/A"} ·{" "}
                        {[contactOrg.city, contactOrg.country]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-on-surface-variant">
                      {selectedContact.current_employment?.organisation_name ??
                        "No organisation linked"}
                    </p>
                  )}
                </div>

                {/* Source & Provenance */}
                <div className="rounded-xl border border-outline-variant/25 p-3.5 space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-outline block">
                    Source & Provenance ({observations.length})
                  </span>
                  {observations.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">
                      Observed via workspace directory ({selectedContact.first_observed_at?.slice(0, 10) ?? "recent"}).
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {observations.map((obs) => (
                        <li
                          key={obs.id}
                          className="text-xs bg-surface rounded-lg p-2 border border-outline-variant/15"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-on-surface">
                              {obs.data_source.name}
                            </span>
                            <span className="text-[10px] uppercase font-semibold text-primary">
                              {obs.confidence} confidence
                            </span>
                          </div>
                          <p className="text-[11px] text-on-surface-variant mt-0.5">
                            {obs.field_name}: {obs.field_value} · Retrieved{" "}
                            {obs.retrieved_at.slice(0, 10)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Associated Leads & Opportunities */}
                <div className="rounded-xl border border-outline-variant/25 p-3.5 space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-outline block">
                    Leads & Opportunities
                  </span>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Link
                      href="/leads"
                      className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium hover:bg-surface-container-high"
                    >
                      Leads: {contactLeads.length}
                    </Link>
                    <Link
                      href="/opportunities"
                      className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface font-medium hover:bg-surface-container-high"
                    >
                      Opportunities: {contactOpportunities.length}
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
