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

export default function BusinessProfileForm({
  profile,
  onSaved,
  onSuccess,
}: BusinessProfileFormProps) {
  const { api, workspace } = useWorkspace();
  const [form, setForm] = useState<BusinessProfileInput>(
    profile ? profileToInput(profile) : { ...EMPTY_PROFILE }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof BusinessProfileInput>(
    key: K,
    value: BusinessProfileInput[K]
  ) => setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

    setSaving(true);
    setError(null);
    const payload = {
      display_name: form.display_name.trim(),
      trading_name: emptyToNull(form.trading_name),
      business_type: form.business_type,
      description: emptyToNull(form.description),
      website_url: emptyToNull(form.website_url),
      primary_country: form.primary_country.trim().toUpperCase(),
      operating_timezone: form.operating_timezone.trim(),
      primary_email: emptyToNull(form.primary_email),
      logo_url: emptyToNull(form.logo_url),
    };

    try {
      const saved = await api.put<BusinessProfile>(
        `/workspaces/${workspace.id}/business-profile`,
        payload
      );
      onSaved(saved);
      onSuccess("Business profile saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save the business profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-on-surface">Business identity</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Tell Clientol what you sell and who you are. No company registration
              is required.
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="business-display-name" className="block text-xs font-bold text-on-surface mb-1.5">
              Display / business name <span className="text-error">*</span>
            </label>
            <input
              id="business-display-name"
              required
              maxLength={200}
              value={form.display_name}
              onChange={(event) => set("display_name", event.target.value)}
              placeholder="e.g. Northstar Advisory"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="business-trading-name" className="block text-xs font-bold text-on-surface mb-1.5">
              Trading name <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="business-trading-name"
              maxLength={200}
              value={form.trading_name}
              onChange={(event) => set("trading_name", event.target.value)}
              placeholder="e.g. Northstar"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="business-type" className="block text-xs font-bold text-on-surface mb-1.5">
              Business type <span className="text-error">*</span>
            </label>
            <select
              id="business-type"
              value={form.business_type}
              onChange={(event) =>
                set("business_type", event.target.value as BusinessProfileInput["business_type"])
              }
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            >
              {BUSINESS_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="business-country" className="block text-xs font-bold text-on-surface mb-1.5">
              Primary country <span className="text-error">*</span>
            </label>
            <input
              id="business-country"
              required
              maxLength={2}
              list="business-country-suggestions"
              value={form.primary_country}
              onChange={(event) => set("primary_country", event.target.value.toUpperCase())}
              placeholder="US"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm uppercase text-on-surface outline-hidden focus:border-primary"
            />
            <datalist id="business-country-suggestions">
              {COUNTRY_CODE_SUGGESTIONS.map((code) => (
                <option key={code} value={code} />
              ))}
            </datalist>
            <p className="text-[10px] text-outline mt-1">ISO 3166-1 alpha-2 code.</p>
          </div>

          <div>
            <label htmlFor="business-timezone" className="block text-xs font-bold text-on-surface mb-1.5">
              Operating timezone <span className="text-error">*</span>
            </label>
            <input
              id="business-timezone"
              required
              list="business-timezone-suggestions"
              value={form.operating_timezone}
              onChange={(event) => set("operating_timezone", event.target.value)}
              placeholder="UTC"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
            <datalist id="business-timezone-suggestions">
              {TIMEZONE_SUGGESTIONS.map((timezone) => (
                <option key={timezone} value={timezone} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="business-email" className="block text-xs font-bold text-on-surface mb-1.5">
              Primary business email <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="business-email"
              type="email"
              maxLength={320}
              value={form.primary_email}
              onChange={(event) => set("primary_email", event.target.value)}
              placeholder="hello@yourbusiness.com"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="business-website" className="block text-xs font-bold text-on-surface mb-1.5">
              Website <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="business-website"
              maxLength={500}
              value={form.website_url}
              onChange={(event) => set("website_url", event.target.value)}
              placeholder="yourbusiness.com"
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="business-logo" className="block text-xs font-bold text-on-surface mb-1.5">
              Logo URL <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="business-logo"
              maxLength={500}
              value={form.logo_url}
              onChange={(event) => set("logo_url", event.target.value)}
              placeholder="https://..."
              className="h-10 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary"
            />
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="business-description" className="block text-xs font-bold text-on-surface mb-1.5">
            Short description <span className="font-normal text-outline">(optional)</span>
          </label>
          <textarea
            id="business-description"
            rows={3}
            maxLength={2000}
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
            placeholder="What you do, who you help and the outcomes you deliver."
            className="w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 py-2 text-sm text-on-surface outline-hidden focus:border-primary resize-y"
          />
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error" role="alert">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || !form.display_name.trim()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-xs font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[16px]">save</span>
          {saving ? "Saving…" : "Save business profile"}
        </button>
      </div>
    </form>
  );
}
