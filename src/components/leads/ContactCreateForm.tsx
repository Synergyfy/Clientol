"use client";

import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  EMAIL_VERIFICATION_OPTIONS,
  type Contact,
  type EmailVerificationStatus,
  type EmploymentStatus,
  emptyToNull,
} from "@/lib/intelligence-types";

interface ContactCreateFormProps {
  organisationId: string;
  organisationName: string;
  onCreated: (contact: Contact, warning?: string) => void;
  onCancel: () => void;
}

interface ContactFormState {
  firstName: string;
  lastName: string;
  email: string;
  emailVerificationStatus: EmailVerificationStatus;
  phone: string;
  profileUrl: string;
  country: string;
  city: string;
  jobTitle: string;
  department: string;
  seniority: string;
  employmentStatus: EmploymentStatus;
  startDate: string;
  endDate: string;
}

const EMPTY_FORM: ContactFormState = {
  firstName: "",
  lastName: "",
  email: "",
  emailVerificationStatus: "unknown",
  phone: "",
  profileUrl: "",
  country: "",
  city: "",
  jobTitle: "",
  department: "",
  seniority: "",
  employmentStatus: "current",
  startDate: "",
  endDate: "",
};

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

export default function ContactCreateForm({
  organisationId,
  organisationName,
  onCreated,
  onCancel,
}: ContactCreateFormProps) {
  const { api, workspace } = useWorkspace();
  const [form, setForm] = useState<ContactFormState>({ ...EMPTY_FORM });
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ContactFormState>(
    key: K,
    value: ContactFormState[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    setForm({ ...EMPTY_FORM });
    setReviewing(false);
    setError(null);
  };

  const review = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!form.firstName.trim() && !form.lastName.trim()) {
      setError("Enter a first name, last name, or both.");
      return;
    }
    if (
      form.startDate &&
      form.endDate &&
      form.endDate < form.startDate
    ) {
      setError("Employment end date cannot be before the start date.");
      return;
    }
    setReviewing(true);
  };

  const save = async () => {
    if (!workspace || saving) return;
    setSaving(true);
    setError(null);
    try {
      const contact = await api.post<Contact>(
        `/workspaces/${workspace.id}/contacts`,
        {
          first_name: emptyToNull(form.firstName),
          last_name: emptyToNull(form.lastName),
          email: emptyToNull(form.email),
          phone: emptyToNull(form.phone),
          profile_url: emptyToNull(form.profileUrl),
          country: emptyToNull(form.country),
          city: emptyToNull(form.city),
          email_verification_status: form.emailVerificationStatus,
        }
      );

      let warning: string | undefined;
      try {
        await api.post(
          `/workspaces/${workspace.id}/contacts/${contact.id}/employments`,
          {
            organisation_id: organisationId,
            job_title: emptyToNull(form.jobTitle),
            department: emptyToNull(form.department),
            seniority: emptyToNull(form.seniority),
            employment_status: form.employmentStatus,
            start_date: emptyToNull(form.startDate),
            end_date: emptyToNull(form.endDate),
          }
        );
      } catch (employmentError) {
        warning = formatApiError(
          employmentError,
          "The contact was saved, but the employment link could not be created."
        );
      }

      reset();
      onCreated(contact, warning);
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to add the contact."));
      setReviewing(false);
    } finally {
      setSaving(false);
    }
  };

  const displayName =
    [form.firstName.trim(), form.lastName.trim()].filter(Boolean).join(" ") ||
    "Unnamed contact";

  return (
    <div className="rounded-xl border border-primary/20 bg-primary-fixed/10 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-on-surface">
            {reviewing ? "Review contact" : "Add contact"}
          </h3>
          <p className="mt-0.5 text-[11px] text-on-surface-variant">
            {reviewing
              ? "Confirm the contact and employment details before saving."
              : `Create a workspace contact linked to ${organisationName}.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            reset();
            onCancel();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
          aria-label="Close add contact form"
        >
          <span className="material-symbols-outlined text-[16px]">close</span>
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-error/25 bg-error-container/20 px-3 py-2 text-xs text-error">
          {error}
        </p>
      )}

      {reviewing ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-3 text-xs sm:grid-cols-2">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Name
              </p>
              <p className="mt-0.5 font-semibold text-on-surface">{displayName}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Email
              </p>
              <p className="mt-0.5 text-on-surface">
                {form.email.trim() || "Not provided"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Phone
              </p>
              <p className="mt-0.5 text-on-surface">
                {form.phone.trim() || "Not provided"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Location
              </p>
              <p className="mt-0.5 text-on-surface">
                {[form.city, form.country].filter(Boolean).join(", ") ||
                  "Not provided"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Organisation
              </p>
              <p className="mt-0.5 text-on-surface">{organisationName}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Role
              </p>
              <p className="mt-0.5 text-on-surface">
                {[form.jobTitle, form.department, form.seniority]
                  .filter((value) => value.trim())
                  .join(" · ") || "No role details"}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Employment
              </p>
              <p className="mt-0.5 capitalize text-on-surface">
                {form.employmentStatus}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                Dates
              </p>
              <p className="mt-0.5 text-on-surface">
                {[form.startDate, form.endDate].filter(Boolean).join(" → ") ||
                  "Not recorded"}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-on-surface-variant">
            Saving creates a workspace-owned contact and employment record. It does not
            create a lead automatically.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewing(false)}
              className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save contact"}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={review} className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="new-contact-first">
                First name
              </label>
              <input
                id="new-contact-first"
                value={form.firstName}
                onChange={(event) => set("firstName", event.target.value)}
                className={inputClass}
                placeholder="Jane"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-last">
                Last name
              </label>
              <input
                id="new-contact-last"
                value={form.lastName}
                onChange={(event) => set("lastName", event.target.value)}
                className={inputClass}
                placeholder="Doe"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-email">
                Professional email
              </label>
              <input
                id="new-contact-email"
                type="email"
                value={form.email}
                onChange={(event) => set("email", event.target.value)}
                className={inputClass}
                placeholder="jane@example.com"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-verification">
                Email verification
              </label>
              <select
                id="new-contact-verification"
                value={form.emailVerificationStatus}
                onChange={(event) =>
                  set(
                    "emailVerificationStatus",
                    event.target.value as EmailVerificationStatus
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
              <label className={labelClass} htmlFor="new-contact-phone">
                Phone
              </label>
              <input
                id="new-contact-phone"
                value={form.phone}
                onChange={(event) => set("phone", event.target.value)}
                className={inputClass}
                placeholder="+44 20 0000 0000"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-profile">
                Profile URL
              </label>
              <input
                id="new-contact-profile"
                value={form.profileUrl}
                onChange={(event) => set("profileUrl", event.target.value)}
                className={inputClass}
                placeholder="https://www.linkedin.com/in/jane-doe"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-country">
                Country code
              </label>
              <input
                id="new-contact-country"
                maxLength={2}
                value={form.country}
                onChange={(event) => set("country", event.target.value)}
                className={inputClass}
                placeholder="GB"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-city">
                City
              </label>
              <input
                id="new-contact-city"
                value={form.city}
                onChange={(event) => set("city", event.target.value)}
                className={inputClass}
                placeholder="London"
              />
            </div>
          </div>

          <div className="border-t border-outline-variant/25 pt-3">
            <p className="text-[11px] font-bold text-on-surface">
              Employment at {organisationName}
            </p>
            <p className="mt-0.5 text-[10px] text-on-surface-variant">
              Role details are stored on the employment relationship, which is the
              canonical current-role source for contact search.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="new-contact-job-title">
                Job title
              </label>
              <input
                id="new-contact-job-title"
                value={form.jobTitle}
                onChange={(event) => set("jobTitle", event.target.value)}
                className={inputClass}
                placeholder="VP Sales"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-department">
                Department
              </label>
              <input
                id="new-contact-department"
                value={form.department}
                onChange={(event) => set("department", event.target.value)}
                className={inputClass}
                placeholder="Sales"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-seniority">
                Seniority
              </label>
              <input
                id="new-contact-seniority"
                value={form.seniority}
                onChange={(event) => set("seniority", event.target.value)}
                className={inputClass}
                placeholder="VP"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-status">
                Employment status
              </label>
              <select
                id="new-contact-status"
                value={form.employmentStatus}
                onChange={(event) =>
                  set("employmentStatus", event.target.value as EmploymentStatus)
                }
                className={inputClass}
              >
                <option value="current">Current</option>
                <option value="former">Former</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-start">
                Start date
              </label>
              <input
                id="new-contact-start"
                type="date"
                value={form.startDate}
                onChange={(event) => set("startDate", event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="new-contact-end">
                End date
              </label>
              <input
                id="new-contact-end"
                type="date"
                value={form.endDate}
                onChange={(event) => set("endDate", event.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                reset();
                onCancel();
              }}
              className="h-8 rounded-lg border border-outline-variant/40 px-3 text-[11px] font-semibold text-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
            >
              Review contact
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
