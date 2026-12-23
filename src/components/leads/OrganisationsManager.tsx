"use client";

import Link from "next/link";
import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import { canManageOrganisations } from "@/lib/permissions";
import {
  COMPANY_SIZE_OPTIONS,
  EMPTY_ORGANISATION,
  ORGANISATION_TYPE_OPTIONS,
  type Organisation,
  type OrganisationInput,
  emptyToNull,
  parseOptionalInt,
} from "@/lib/intelligence-types";

interface OrganisationsManagerProps {
  organisations: Organisation[];
  onChange: (organisations: Organisation[]) => void;
  onSuccess: (message: string) => void;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

export default function OrganisationsManager({
  organisations,
  onChange,
  onSuccess,
}: OrganisationsManagerProps) {
  const { api, workspace } = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<OrganisationInput>({ ...EMPTY_ORGANISATION });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = canManageOrganisations(workspace?.role);

  const set = <K extends keyof OrganisationInput>(
    key: K,
    value: OrganisationInput[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    setForm({ ...EMPTY_ORGANISATION });
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await api.post<Organisation>(
        `/workspaces/${workspace.id}/organisations`,
        {
          name: form.name.trim(),
          website_url: emptyToNull(form.website_url),
          industry: emptyToNull(form.industry),
          country: emptyToNull(form.country),
          city: emptyToNull(form.city),
          company_size_range: emptyToNull(form.company_size_range),
          organisation_type: form.organisation_type || null,
          employee_count: parseOptionalInt(form.employee_count),
          email: emptyToNull(form.email),
          linkedin_url: emptyToNull(form.linkedin_url),
          description: emptyToNull(form.description),
        }
      );
      onChange([created, ...organisations]);
      onSuccess("Organisation added.");
      setShowForm(false);
      reset();
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to add the organisation."));
    } finally {
      setSaving(false);
    }
  };

  const archive = async (organisation: Organisation) => {
    if (!workspace) return;
    setError(null);
    try {
      const updated = await api.patch<Organisation>(
        `/workspaces/${workspace.id}/organisations/${organisation.id}`,
        { archived: true }
      );
      onChange(organisations.filter((item) => item.id !== updated.id));
      onSuccess("Organisation archived.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to archive the organisation."));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Organisations</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Workspace-owned company records used by leads. Records are never merged
            automatically.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setShowForm((current) => !current);
              setError(null);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary hover:bg-primary/90"
          >
            <span className="material-symbols-outlined text-[15px]">
              {showForm ? "close" : "add"}
            </span>
            {showForm ? "Cancel" : "Add organisation"}
          </button>
        )}
      </div>

      {!canManage && (
        <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
          Read-only: your role can view organisations but cannot create or archive them.
        </p>
      )}

      {error && (
        <div className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
          {error}
        </div>
      )}

      {canManage && showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="org-name">
                Name *
              </label>
              <input
                id="org-name"
                required
                value={form.name}
                onChange={(event) => set("name", event.target.value)}
                className={inputClass}
                placeholder="Harbor & Pine Restaurant Group"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-website">
                Website
              </label>
              <input
                id="org-website"
                value={form.website_url}
                onChange={(event) => set("website_url", event.target.value)}
                className={inputClass}
                placeholder="harborpine.example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-industry">
                Industry
              </label>
              <input
                id="org-industry"
                value={form.industry}
                onChange={(event) => set("industry", event.target.value)}
                className={inputClass}
                placeholder="Professional services"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-country">
                Country code
              </label>
              <input
                id="org-country"
                maxLength={2}
                value={form.country}
                onChange={(event) => set("country", event.target.value)}
                className={inputClass}
                placeholder="GB"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-city">
                City
              </label>
              <input
                id="org-city"
                value={form.city}
                onChange={(event) => set("city", event.target.value)}
                className={inputClass}
                placeholder="London"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-size">
                Company size
              </label>
              <select
                id="org-size"
                value={form.company_size_range}
                onChange={(event) => set("company_size_range", event.target.value)}
                className={inputClass}
              >
                <option value="">Not known</option>
                {COMPANY_SIZE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="org-type">
                Organisation type
              </label>
              <select
                id="org-type"
                value={form.organisation_type}
                onChange={(event) =>
                  set("organisation_type", event.target.value as OrganisationInput["organisation_type"])
                }
                className={inputClass}
              >
                <option value="">Not known</option>
                {ORGANISATION_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="org-employees">
                Employee count
              </label>
              <input
                id="org-employees"
                inputMode="numeric"
                value={form.employee_count}
                onChange={(event) => set("employee_count", event.target.value)}
                className={inputClass}
                placeholder="24"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="org-email">
                Business email
              </label>
              <input
                id="org-email"
                type="email"
                value={form.email}
                onChange={(event) => set("email", event.target.value)}
                className={inputClass}
                placeholder="hello@example.com"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="org-linkedin">
                Company profile URL
              </label>
              <input
                id="org-linkedin"
                value={form.linkedin_url}
                onChange={(event) => set("linkedin_url", event.target.value)}
                className={inputClass}
                placeholder="https://www.linkedin.com/company/example"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="org-description">
                Description
              </label>
              <textarea
                id="org-description"
                rows={2}
                value={form.description}
                onChange={(event) => set("description", event.target.value)}
                className={inputClass}
                placeholder="What this organisation does."
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                reset();
              }}
              className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save organisation"}
            </button>
          </div>
        </form>
      )}

      {organisations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
          <span className="material-symbols-outlined text-2xl text-on-surface-variant">
            domain
          </span>
          <p className="mt-2 text-sm font-semibold text-on-surface">
            No organisations yet
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            Add a company before creating organisation-based leads.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-outline-variant/20 overflow-hidden rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
          {organisations.map((organisation) => (
            <li
              key={organisation.id}
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-on-surface">
                  {organisation.name}
                </p>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  {[
                    organisation.industry,
                    organisation.city,
                    organisation.country,
                    organisation.company_size_range,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No additional details"}
                </p>
                {organisation.website_url && (
                  <p className="mt-0.5 truncate text-[11px] text-primary">
                    {organisation.website_url}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {organisation.email && (
                  <span className="text-[11px] text-on-surface-variant">
                    {organisation.email}
                  </span>
                )}
                <Link
                  href={`/leads/organisations/${organisation.id}`}
                  className="rounded-lg border border-primary/25 bg-primary-fixed/30 px-2.5 py-1 text-[10px] font-semibold text-primary hover:bg-primary-fixed/50"
                >
                  View company
                </Link>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => void archive(organisation)}
                    className="rounded-lg border border-outline-variant/35 px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container"
                  >
                    Archive
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
