"use client";

import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  BUSINESS_TYPE_OPTIONS,
  COUNTRY_CODE_SUGGESTIONS,
  EMPTY_PROFILE,
  TIMEZONE_SUGGESTIONS,
  type BusinessProfile,
  type BusinessProfileInput,
  emptyToNull,
  profileToInput,
} from "@/lib/business-types";
import { formatApiError } from "@/lib/display";

interface BusinessProfileFormProps {
  profile: BusinessProfile | null;
  onSaved: (profile: BusinessProfile) => void;
  onSuccess: (message: string) => void;
}

const fieldClass =
  "h-11 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 sm:h-10";

function normalizeUrlInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return hasScheme ? trimmed : `https://${trimmed}`;
  } catch {
    return null;
  }
}

function validateProfileForm(form: BusinessProfileInput): string | null {
  if (!form.display_name.trim()) return "Business display name is required.";
  if (form.display_name.trim().length > 200) {
    return "Business display name must be 200 characters or fewer.";
  }
  if (!form.business_type) return "Select a business type.";
  const country = form.primary_country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) {
    return "Primary country must be a two-letter country code (for example GB or US).";
  }
  if (!form.operating_timezone.trim()) {
    return "Operating timezone is required.";
  }
  if (
    form.primary_email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.primary_email.trim())
  ) {
    return "Enter a valid business email address or leave it blank.";
  }
  if (form.website_url.trim() && !normalizeUrlInput(form.website_url)) {
    return "Website must be a valid http(s) address or domain.";
  }
  if (form.logo_url.trim() && !normalizeUrlInput(form.logo_url)) {
    return "Logo URL must be a valid http(s) address or domain.";
  }
  return null;
}

export default function BusinessProfileForm({
  profile,
  onSaved,
  onSuccess,
}: BusinessProfileFormProps) {
  const { api, workspace } = useWorkspace();
  const initialInput = profile ? profileToInput(profile) : { ...EMPTY_PROFILE };
  const [baseline, setBaseline] = useState<BusinessProfileInput>(initialInput);
  const [form, setForm] = useState<BusinessProfileInput>(initialInput);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);

  const set = <K extends keyof BusinessProfileInput>(
    key: K,
    value: BusinessProfileInput[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const handleCancel = () => {
    setForm(baseline);
    setError(null);
    onSuccess("Unsaved business profile changes discarded.");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

    const validationError = validateProfileForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError(null);
    const payload = {
      display_name: form.display_name.trim(),
      trading_name: emptyToNull(form.trading_name),
      business_type: form.business_type,
      description: emptyToNull(form.description),
      website_url: normalizeUrlInput(form.website_url),
      primary_country: form.primary_country.trim().toUpperCase(),
      operating_timezone: form.operating_timezone.trim(),
      primary_email: emptyToNull(form.primary_email),
      logo_url: normalizeUrlInput(form.logo_url),
    };

    try {
      const saved = await api.put<BusinessProfile>(
        `/workspaces/${workspace.id}/business-profile`,
        payload
      );
      const savedInput = profileToInput(saved);
      setForm(savedInput);
      setBaseline(savedInput);
      onSaved(saved);
      onSuccess("Business profile saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save the business profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-on-surface">
              Business profile
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Tell Clientol what you sell and who you help. No company
              registration is required.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
              profile
                ? "bg-secondary-fixed text-on-secondary-fixed"
                : "bg-surface-container text-on-surface-variant"
            }`}
          >
            {profile ? "Saved" : "Not configured"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="business-display-name"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Display / business name <span className="text-error">*</span>
              <span className="rounded bg-primary-fixed px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-primary-fixed-variant">
                Required
              </span>
            </label>
            <input
              id="business-display-name"
              required
              maxLength={200}
              value={form.display_name}
              onChange={(event) => set("display_name", event.target.value)}
              placeholder="e.g. Maya Chen Design"
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="business-type"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Business type <span className="text-error">*</span>
              <span className="rounded bg-primary-fixed px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-primary-fixed-variant">
                Required
              </span>
            </label>
            <select
              id="business-type"
              value={form.business_type}
              onChange={(event) =>
                set(
                  "business_type",
                  event.target.value as BusinessProfileInput["business_type"]
                )
              }
              className={fieldClass}
            >
              {BUSINESS_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="business-country"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Primary country <span className="text-error">*</span>
              <span className="rounded bg-primary-fixed px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-primary-fixed-variant">
                Required
              </span>
            </label>
            <input
              id="business-country"
              required
              maxLength={2}
              list="business-country-suggestions"
              value={form.primary_country}
              onChange={(event) =>
                set("primary_country", event.target.value.toUpperCase())
              }
              placeholder="GB"
              className={`${fieldClass} uppercase`}
            />
            <datalist id="business-country-suggestions">
              {COUNTRY_CODE_SUGGESTIONS.map((code) => (
                <option key={code} value={code} />
              ))}
            </datalist>
            <p className="text-[10px] text-outline mt-1">
              Two-letter ISO country code (for example GB or US).
            </p>
          </div>

          <div>
            <label
              htmlFor="business-timezone"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Operating timezone <span className="text-error">*</span>
              <span className="rounded bg-primary-fixed px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-primary-fixed-variant">
                Required
              </span>
            </label>
            <input
              id="business-timezone"
              required
              list="business-timezone-suggestions"
              value={form.operating_timezone}
              onChange={(event) => set("operating_timezone", event.target.value)}
              placeholder="Europe/London"
              className={fieldClass}
            />
            <datalist id="business-timezone-suggestions">
              {TIMEZONE_SUGGESTIONS.map((timezone) => (
                <option key={timezone} value={timezone} />
              ))}
            </datalist>
            <p className="text-[10px] text-outline mt-1">
              Use an IANA timezone name (for example Europe/London).
            </p>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="business-description"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Short description
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                Recommended
              </span>
            </label>
            <textarea
              id="business-description"
              rows={3}
              maxLength={2000}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              placeholder="What you do, who you help and the outcomes you deliver."
              className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 resize-y"
            />
            <p className="text-[10px] text-outline mt-1">
              Helps Clientol understand your offer and write relevant outreach.
            </p>
          </div>

          <div>
            <label
              htmlFor="business-website"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Website
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                Recommended
              </span>
            </label>
            <input
              id="business-website"
              maxLength={500}
              value={form.website_url}
              onChange={(event) => set("website_url", event.target.value)}
              placeholder="yourbusiness.com"
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="business-email"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Business contact email
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                Recommended
              </span>
            </label>
            <input
              id="business-email"
              type="email"
              maxLength={320}
              value={form.primary_email}
              onChange={(event) => set("primary_email", event.target.value)}
              placeholder="hello@yourbusiness.com"
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="business-trading-name"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Trading name
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                Optional
              </span>
            </label>
            <input
              id="business-trading-name"
              maxLength={200}
              value={form.trading_name}
              onChange={(event) => set("trading_name", event.target.value)}
              placeholder="e.g. Maya Chen Design"
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="business-logo"
              className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold text-on-surface"
            >
              Logo URL
              <span className="rounded bg-surface-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                Optional
              </span>
            </label>
            <input
              id="business-logo"
              maxLength={500}
              value={form.logo_url}
              onChange={(event) => set("logo_url", event.target.value)}
              placeholder="https://..."
              className={fieldClass}
            />
            <p className="text-[10px] text-outline mt-1">
              Optional external image URL. File upload is not supported yet.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <p
          className="rounded-xl border border-error/20 bg-error-container/20 px-3.5 py-2.5 text-xs text-error"
          role="alert"
        >
          {error}
        </p>
      )}

      <div className="sticky bottom-20 lg:bottom-4 z-20 rounded-xl border border-outline-variant/25 bg-surface-container-lowest/95 backdrop-blur p-2.5 shadow-lg">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-on-surface-variant px-1">
            {dirty
              ? "You have unsaved business profile changes."
              : profile
                ? "Business profile is saved."
                : "Complete the required fields to save your profile."}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleCancel}
              disabled={!dirty || saving}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface hover:bg-surface-container disabled:cursor-default disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !dirty}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-bold text-on-primary transition-colors hover:bg-primary-container disabled:cursor-default disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[17px]">save</span>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
