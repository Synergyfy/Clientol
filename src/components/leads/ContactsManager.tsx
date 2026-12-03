"use client";

import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  EMPTY_CONTACT,
  EMAIL_VERIFICATION_OPTIONS,
  type Contact,
  type ContactInput,
  type EmploymentStatus,
  type Organisation,
  emptyToNull,
} from "@/lib/intelligence-types";

interface ContactsManagerProps {
  contacts: Contact[];
  organisations: Organisation[];
  onChange: (contacts: Contact[]) => void;
  onSuccess: (message: string) => void;
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass = "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

export default function ContactsManager({
  contacts,
  organisations,
  onChange,
  onSuccess,
}: ContactsManagerProps) {
  const { api, workspace } = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ContactInput>({ ...EMPTY_CONTACT });
  const [organisationId, setOrganisationId] = useState("");
  const [employmentStatus, setEmploymentStatus] =
    useState<EmploymentStatus>("current");
  const [employmentTitle, setEmploymentTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ContactInput>(key: K, value: ContactInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    setForm({ ...EMPTY_CONTACT });
    setOrganisationId("");
    setEmploymentStatus("current");
    setEmploymentTitle("");
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await api.post<Contact>(
        `/workspaces/${workspace.id}/contacts`,
        {
          first_name: emptyToNull(form.first_name),
          last_name: emptyToNull(form.last_name),
          email: emptyToNull(form.email),
          title: emptyToNull(form.title),
          department: emptyToNull(form.department),
          seniority: emptyToNull(form.seniority),
          country: emptyToNull(form.country),
          city: emptyToNull(form.city),
          profile_url: emptyToNull(form.profile_url),
          email_verification_status: form.email_verification_status,
        }
      );
      onChange([created, ...contacts]);
      onSuccess("Contact added.");

      if (organisationId) {
        try {
          await api.post(
            `/workspaces/${workspace.id}/contacts/${created.id}/employments`,
            {
              organisation_id: organisationId,
              employment_status: employmentStatus,
              job_title: emptyToNull(employmentTitle),
            }
          );
          onSuccess("Contact and employment relationship added.");
        } catch (employmentError) {
          setError(
            formatApiError(
              employmentError,
              "The contact was saved, but the employment relationship could not be added."
            )
          );
        }
      }

      setShowForm(false);
      reset();
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to add the contact."));
    } finally {
      setSaving(false);
    }
  };

  const archive = async (contact: Contact) => {
    if (!workspace) return;
    setError(null);
    try {
      await api.patch<Contact>(
        `/workspaces/${workspace.id}/contacts/${contact.id}`,
        { archived: true }
      );
      onChange(contacts.filter((item) => item.id !== contact.id));
      onSuccess("Contact archived.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to archive the contact."));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Contacts</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Professional decision-makers. Email verification is shown explicitly and is
            never assumed from format alone.
          </p>
        </div>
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
          {showForm ? "Cancel" : "Add contact"}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="contact-first">
                First name
              </label>
              <input
                id="contact-first"
                value={form.first_name}
                onChange={(event) => set("first_name", event.target.value)}
                className={inputClass}
                placeholder="Jane"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-last">
                Last name
              </label>
              <input
                id="contact-last"
                value={form.last_name}
                onChange={(event) => set("last_name", event.target.value)}
                className={inputClass}
                placeholder="Doe"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-email">
                Professional email
              </label>
              <input
                id="contact-email"
                type="email"
                value={form.email}
                onChange={(event) => set("email", event.target.value)}
                className={inputClass}
                placeholder="jane@example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-verification">
                Email verification
              </label>
              <select
                id="contact-verification"
                value={form.email_verification_status}
                onChange={(event) =>
                  set(
                    "email_verification_status",
                    event.target.value as ContactInput["email_verification_status"]
                  )
                }
                className={inputClass}
              >
                {EMAIL_VERIFICATION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-title">
                Job title
              </label>
              <input
                id="contact-title"
                value={form.title}
                onChange={(event) => set("title", event.target.value)}
                className={inputClass}
                placeholder="VP Sales"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-department">
                Department
              </label>
              <input
                id="contact-department"
                value={form.department}
                onChange={(event) => set("department", event.target.value)}
                className={inputClass}
                placeholder="Sales"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-seniority">
                Seniority
              </label>
              <input
                id="contact-seniority"
                value={form.seniority}
                onChange={(event) => set("seniority", event.target.value)}
                className={inputClass}
                placeholder="VP"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-profile">
                Profile URL
              </label>
              <input
                id="contact-profile"
                value={form.profile_url}
                onChange={(event) => set("profile_url", event.target.value)}
                className={inputClass}
                placeholder="https://www.linkedin.com/in/jane-doe"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-country">
                Country code
              </label>
              <input
                id="contact-country"
                maxLength={2}
                value={form.country}
                onChange={(event) => set("country", event.target.value)}
                className={inputClass}
                placeholder="GB"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-city">
                City
              </label>
              <input
                id="contact-city"
                value={form.city}
                onChange={(event) => set("city", event.target.value)}
                className={inputClass}
                placeholder="London"
              />
            </div>
            <div className="sm:col-span-2 border-t border-outline-variant/25 pt-3">
              <p className="text-[11px] font-bold text-on-surface">
                Current employment (optional)
              </p>
              <p className="text-[10px] text-on-surface-variant">
                Link this contact to one of your workspace organisations.
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="contact-org">
                Organisation
              </label>
              <select
                id="contact-org"
                value={organisationId}
                onChange={(event) => setOrganisationId(event.target.value)}
                className={inputClass}
              >
                <option value="">No employment link</option>
                {organisations.map((organisation) => (
                  <option key={organisation.id} value={organisation.id}>
                    {organisation.name}
                  </option>
                ))}
              </select>
            </div>
            {organisationId && (
              <>
                <div>
                  <label className={labelClass} htmlFor="contact-employment-status">
                    Employment status
                  </label>
                  <select
                    id="contact-employment-status"
                    value={employmentStatus}
                    onChange={(event) =>
                      setEmploymentStatus(event.target.value as EmploymentStatus)
                    }
                    className={inputClass}
                  >
                    <option value="current">Current</option>
                    <option value="former">Former</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="contact-employment-title">
                    Employment job title
                  </label>
                  <input
                    id="contact-employment-title"
                    value={employmentTitle}
                    onChange={(event) => setEmploymentTitle(event.target.value)}
                    className={inputClass}
                    placeholder="VP Sales"
                  />
                </div>
              </>
            )}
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
              {saving ? "Saving…" : "Save contact"}
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-8 text-center">
          <span className="material-symbols-outlined text-2xl text-on-surface-variant">
            person
          </span>
          <p className="mt-2 text-sm font-semibold text-on-surface">No contacts yet</p>
          <p className="mt-1 text-xs text-on-surface-variant">
            Add a decision-maker before creating contact-based leads.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-outline-variant/20 overflow-hidden rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
          {contacts.map((contact) => (
            <li
              key={contact.id}
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-on-surface">
                  {contact.full_name}
                </p>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  {[contact.title, contact.department, contact.city, contact.country]
                    .filter(Boolean)
                    .join(" · ") || "No additional details"}
                </p>
                {contact.email && (
                  <p className="mt-0.5 truncate text-[11px] text-primary">
                    {contact.email} · {contact.email_verification_status}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void archive(contact)}
                className="rounded-lg border border-outline-variant/35 px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant hover:bg-surface-container"
              >
                Archive
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
