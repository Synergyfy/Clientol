"use client";

import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import MultiSelectChips from "@/components/ui/MultiSelectChips";
import TagInput from "@/components/ui/TagInput";
import {
  COMPANY_SIZE_OPTIONS,
  COMPANY_TYPE_OPTIONS,
  COUNTRY_CODE_SUGGESTIONS,
  CURRENCY_OPTIONS,
  EMPTY_ICP,
  ENGAGEMENT_TYPE_OPTIONS,
  INTENT_SIGNAL_OPTIONS,
  SENIORITY_OPTIONS,
  type ICP,
  type ICPInput,
  emptyToNull,
  icpToInput,
} from "@/lib/business-types";
import { formatApiError } from "@/lib/display";

interface IcpFormProps {
  icp: ICP | null;
  onSaved: (icp: ICP) => void;
  onSuccess: (message: string) => void;
}

function optionalNumber(value: string, field: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${field} must be a non-negative number.`);
  }
  return parsed;
}

function optionalInteger(value: string, field: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${field} must be a non-negative whole number.`);
  }
  return parsed;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-on-surface">{title}</h2>
        <p className="text-xs text-on-surface-variant mt-0.5">{description}</p>
      </div>
      {children}
    </section>
  );
}

export default function IcpForm({ icp, onSaved, onSuccess }: IcpFormProps) {
  const { api, workspace } = useWorkspace();
  const [form, setForm] = useState<ICPInput>(icp ? icpToInput(icp) : { ...EMPTY_ICP });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ICPInput>(key: K, value: ICPInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim() || "Primary ICP",
        target_industries: form.target_industries,
        target_countries: form.target_countries.map((code) => code.toUpperCase()),
        target_regions: form.target_regions,
        company_size_ranges: form.company_size_ranges,
        company_types: form.company_types,
        target_revenue_min: optionalNumber(form.target_revenue_min, "Target revenue minimum"),
        target_revenue_max: optionalNumber(form.target_revenue_max, "Target revenue maximum"),
        target_revenue_currency: form.target_revenue_currency.toUpperCase(),
        target_job_titles: form.target_job_titles,
        target_departments: form.target_departments,
        target_seniority_levels: form.target_seniority_levels,
        buyer_characteristics: form.buyer_characteristics,
        intent_signals: form.intent_signals,
        preferred_engagement_types: form.preferred_engagement_types,
        min_customer_budget: optionalNumber(form.min_customer_budget, "Minimum customer budget"),
        max_customer_budget: optionalNumber(form.max_customer_budget, "Maximum customer budget"),
        budget_currency: form.budget_currency.toUpperCase(),
        project_preferences: emptyToNull(form.project_preferences),
        excluded_industries: form.excluded_industries,
        excluded_countries: form.excluded_countries.map((code) => code.toUpperCase()),
        excluded_regions: form.excluded_regions,
        excluded_company_types: form.excluded_company_types,
        excluded_company_size_ranges: form.excluded_company_size_ranges,
        other_exclusions: form.other_exclusions,
        desired_qualified_prospects: optionalInteger(
          form.desired_qualified_prospects,
          "Desired qualified prospects"
        ),
        desired_new_opportunities: optionalInteger(
          form.desired_new_opportunities,
          "Desired new opportunities"
        ),
        preferred_acquisition_markets: form.preferred_acquisition_markets,
        acquisition_preferences: form.acquisition_preferences,
      };

      const saved = await api.put<ICP>(
        `/workspaces/${workspace.id}/icp`,
        payload
      );
      onSaved(saved);
      onSuccess("Ideal customer profile saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save the ideal customer profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Primary ideal customer profile</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Define the accounts and buyers you want Clientol to prioritise.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
            icp
              ? "bg-secondary-fixed text-on-secondary-fixed"
              : "bg-surface-container text-on-surface-variant"
          }`}
        >
          {icp ? "Saved" : "Not configured"}
        </span>
      </div>

      <Section
        title="Target organisations"
        description="Company-level characteristics that indicate a good fit."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="icp-industries" className="block text-xs font-bold text-on-surface mb-1">
              Target industries
            </label>
            <TagInput
              id="icp-industries"
              value={form.target_industries}
              onChange={(value) => set("target_industries", value)}
              placeholder="e.g. B2B SaaS, Fintech"
            />
          </div>
          <div>
            <label htmlFor="icp-countries" className="block text-xs font-bold text-on-surface mb-1">
              Target countries
            </label>
            <TagInput
              id="icp-countries"
              value={form.target_countries}
              onChange={(value) => set("target_countries", value)}
              placeholder="ISO codes, e.g. GB, US"
              suggestions={COUNTRY_CODE_SUGGESTIONS}
              uppercase
            />
          </div>
          <div>
            <label htmlFor="icp-regions" className="block text-xs font-bold text-on-surface mb-1">
              Target regions
            </label>
            <TagInput
              id="icp-regions"
              value={form.target_regions}
              onChange={(value) => set("target_regions", value)}
              placeholder="e.g. Europe, North America"
            />
          </div>
          <div>
            <label htmlFor="icp-company-types" className="block text-xs font-bold text-on-surface mb-1">
              Company types
            </label>
            <TagInput
              id="icp-company-types"
              value={form.company_types}
              onChange={(value) => set("company_types", value)}
              placeholder="e.g. Startup, SME"
              suggestions={COMPANY_TYPE_OPTIONS}
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-bold text-on-surface mb-1.5">Company size ranges</span>
          <MultiSelectChips
            options={COMPANY_SIZE_OPTIONS.map((value) => ({ value, label: value }))}
            value={form.company_size_ranges}
            onChange={(value) => set("company_size_ranges", value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="icp-revenue-min" className="block text-xs font-bold text-on-surface mb-1">
              Target revenue min <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-revenue-min"
              type="number"
              min="0"
              value={form.target_revenue_min}
              onChange={(event) => set("target_revenue_min", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="icp-revenue-max" className="block text-xs font-bold text-on-surface mb-1">
              Target revenue max <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-revenue-max"
              type="number"
              min="0"
              value={form.target_revenue_max}
              onChange={(event) => set("target_revenue_max", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="icp-revenue-currency" className="block text-xs font-bold text-on-surface mb-1">
              Revenue currency
            </label>
            <select
              id="icp-revenue-currency"
              value={form.target_revenue_currency}
              onChange={(event) => set("target_revenue_currency", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            >
              {CURRENCY_OPTIONS.map((currency) => (
                <option key={currency} value={currency}>{currency}</option>
              ))}
            </select>
          </div>
        </div>
      </Section>

      <Section
        title="Decision-makers"
        description="The people inside target accounts who influence or own the purchase."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="icp-titles" className="block text-xs font-bold text-on-surface mb-1">
              Target job titles
            </label>
            <TagInput
              id="icp-titles"
              value={form.target_job_titles}
              onChange={(value) => set("target_job_titles", value)}
              placeholder="e.g. VP Sales, Head of RevOps"
            />
          </div>
          <div>
            <label htmlFor="icp-departments" className="block text-xs font-bold text-on-surface mb-1">
              Target departments
            </label>
            <TagInput
              id="icp-departments"
              value={form.target_departments}
              onChange={(value) => set("target_departments", value)}
              placeholder="e.g. Sales, Marketing"
            />
          </div>
        </div>
        <div>
          <span className="block text-xs font-bold text-on-surface mb-1.5">Seniority levels</span>
          <MultiSelectChips
            options={SENIORITY_OPTIONS}
            value={form.target_seniority_levels}
            onChange={(value) => set("target_seniority_levels", value)}
          />
        </div>
        <div>
          <label htmlFor="icp-characteristics" className="block text-xs font-bold text-on-surface mb-1">
            Other buyer characteristics
          </label>
          <TagInput
            id="icp-characteristics"
            value={form.buyer_characteristics}
            onChange={(value) => set("buyer_characteristics", value)}
            placeholder="e.g. Recently hired a sales leader"
          />
        </div>
      </Section>

      <Section
        title="Buying-intent signals"
        description="Indicators of potential demand, not proof of intent to purchase."
      >
        <div>
          <label htmlFor="icp-signals" className="block text-xs font-bold text-on-surface mb-1">
            Signals to watch
          </label>
          <TagInput
            id="icp-signals"
            value={form.intent_signals}
            onChange={(value) => set("intent_signals", value)}
            placeholder="Add a signal"
            suggestions={INTENT_SIGNAL_OPTIONS.map((option) => option.value)}
          />
          <div className="mt-2">
            <MultiSelectChips
              options={INTENT_SIGNAL_OPTIONS}
              value={form.intent_signals}
              onChange={(value) => set("intent_signals", value)}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Commercial preferences"
        description="Engagement shapes and budget ranges that fit your business."
      >
        <div>
          <span className="block text-xs font-bold text-on-surface mb-1.5">Preferred engagement types</span>
          <MultiSelectChips
            options={ENGAGEMENT_TYPE_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            value={form.preferred_engagement_types}
            onChange={(value) => set("preferred_engagement_types", value)}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="icp-budget-min" className="block text-xs font-bold text-on-surface mb-1">
              Customer budget min <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-budget-min"
              type="number"
              min="0"
              value={form.min_customer_budget}
              onChange={(event) => set("min_customer_budget", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="icp-budget-max" className="block text-xs font-bold text-on-surface mb-1">
              Customer budget max <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-budget-max"
              type="number"
              min="0"
              value={form.max_customer_budget}
              onChange={(event) => set("max_customer_budget", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="icp-budget-currency" className="block text-xs font-bold text-on-surface mb-1">
              Budget currency
            </label>
            <select
              id="icp-budget-currency"
              value={form.budget_currency}
              onChange={(event) => set("budget_currency", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            >
              {CURRENCY_OPTIONS.map((currency) => (
                <option key={currency} value={currency}>{currency}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="icp-project-preferences" className="block text-xs font-bold text-on-surface mb-1">
            Project or contract preferences <span className="font-normal text-outline">(optional)</span>
          </label>
          <textarea
            id="icp-project-preferences"
            rows={2}
            maxLength={1000}
            value={form.project_preferences}
            onChange={(event) => set("project_preferences", event.target.value)}
            className="w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 py-2 text-xs outline-hidden focus:border-primary resize-y"
          />
        </div>
      </Section>

      <Section
        title="Exclusions"
        description="Accounts or buyers to keep out of future prospect searches."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="icp-excluded-industries" className="block text-xs font-bold text-on-surface mb-1">
              Excluded industries
            </label>
            <TagInput
              id="icp-excluded-industries"
              value={form.excluded_industries}
              onChange={(value) => set("excluded_industries", value)}
              placeholder="e.g. Gambling"
            />
          </div>
          <div>
            <label htmlFor="icp-excluded-countries" className="block text-xs font-bold text-on-surface mb-1">
              Excluded countries
            </label>
            <TagInput
              id="icp-excluded-countries"
              value={form.excluded_countries}
              onChange={(value) => set("excluded_countries", value)}
              placeholder="ISO codes"
              suggestions={COUNTRY_CODE_SUGGESTIONS}
              uppercase
            />
          </div>
          <div>
            <label htmlFor="icp-excluded-regions" className="block text-xs font-bold text-on-surface mb-1">
              Excluded regions
            </label>
            <TagInput
              id="icp-excluded-regions"
              value={form.excluded_regions}
              onChange={(value) => set("excluded_regions", value)}
              placeholder="e.g. MENA"
            />
          </div>
          <div>
            <label htmlFor="icp-excluded-types" className="block text-xs font-bold text-on-surface mb-1">
              Excluded company types
            </label>
            <TagInput
              id="icp-excluded-types"
              value={form.excluded_company_types}
              onChange={(value) => set("excluded_company_types", value)}
              placeholder="e.g. Recruiter"
              suggestions={COMPANY_TYPE_OPTIONS}
            />
          </div>
        </div>
        <div>
          <span className="block text-xs font-bold text-on-surface mb-1.5">Excluded company sizes</span>
          <MultiSelectChips
            options={COMPANY_SIZE_OPTIONS.map((value) => ({ value, label: value }))}
            value={form.excluded_company_size_ranges}
            onChange={(value) => set("excluded_company_size_ranges", value)}
          />
        </div>
        <div>
          <label htmlFor="icp-other-exclusions" className="block text-xs font-bold text-on-surface mb-1">
            Other exclusion criteria
          </label>
          <TagInput
            id="icp-other-exclusions"
            value={form.other_exclusions}
            onChange={(value) => set("other_exclusions", value)}
            placeholder="Add another exclusion"
          />
        </div>
      </Section>

      <Section
        title="Acquisition goals"
        description="Simple targets to guide future discovery and prioritisation."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="icp-qualified" className="block text-xs font-bold text-on-surface mb-1">
              Desired qualified prospects <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-qualified"
              type="number"
              min="0"
              step="1"
              value={form.desired_qualified_prospects}
              onChange={(event) => set("desired_qualified_prospects", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
          <div>
            <label htmlFor="icp-opportunities" className="block text-xs font-bold text-on-surface mb-1">
              Desired new opportunities <span className="font-normal text-outline">(optional)</span>
            </label>
            <input
              id="icp-opportunities"
              type="number"
              min="0"
              step="1"
              value={form.desired_new_opportunities}
              onChange={(event) => set("desired_new_opportunities", event.target.value)}
              className="h-9 w-full rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-xs outline-hidden focus:border-primary"
            />
          </div>
        </div>
        <div>
          <label htmlFor="icp-markets" className="block text-xs font-bold text-on-surface mb-1">
            Preferred acquisition markets
          </label>
          <TagInput
            id="icp-markets"
            value={form.preferred_acquisition_markets}
            onChange={(value) => set("preferred_acquisition_markets", value)}
            placeholder="e.g. United Kingdom, United States"
          />
        </div>
        <div>
          <label htmlFor="icp-preferences" className="block text-xs font-bold text-on-surface mb-1">
            Other acquisition preferences
          </label>
          <TagInput
            id="icp-preferences"
            value={form.acquisition_preferences}
            onChange={(value) => set("acquisition_preferences", value)}
            placeholder="e.g. Founder-led sales teams"
          />
        </div>
      </Section>

      {error && (
        <p className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error" role="alert">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-xs font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[16px]">save</span>
          {saving ? "Saving…" : "Save ideal customer profile"}
        </button>
      </div>
    </form>
  );
}
