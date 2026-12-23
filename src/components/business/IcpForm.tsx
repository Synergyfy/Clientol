"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import CountryMultiSelect from "@/components/ui/CountryMultiSelect";
import MultiSelectChips from "@/components/ui/MultiSelectChips";
import TagInput from "@/components/ui/TagInput";
import {
  COMPANY_SIZE_OPTIONS,
  COMPANY_TYPE_OPTIONS,
  CURRENCY_OPTIONS,
  EMPTY_ICP,
  ENGAGEMENT_TYPE_OPTIONS,
  INTENT_SIGNAL_OPTIONS,
  SENIORITY_OPTIONS,
  type ICP,
  type ICPInput,
  type Service,
  emptyToNull,
  icpToInput,
} from "@/lib/business-types";
import { countryLabel } from "@/lib/countries";
import { formatApiError } from "@/lib/display";

interface IcpFormProps {
  icp: ICP | null;
  services: Service[];
  onSaved: (icp: ICP) => void;
  onSuccess: (message: string) => void;
}

const INDUSTRY_SUGGESTIONS = [
  "Hospitality",
  "Retail & E-commerce",
  "Health & Wellness",
  "Food & Beverage",
  "Professional Services",
  "Real Estate",
  "Beauty & Skincare",
  "Technology",
];

const SIZE_LABELS: Record<string, string> = {
  "1-10": "1–10 people",
  "11-50": "11–50 people",
  "51-100": "51–100 people",
  "101-500": "101–500 people",
  "501-1000": "501–1,000 people",
  "1000+": "1,000+ people",
};

const fieldClass =
  "min-h-11 w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 sm:min-h-10";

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

function validateIcpForm(form: ICPInput): string | null {
  const hasTargeting =
    form.target_industries.length > 0 ||
    form.target_countries.length > 0 ||
    form.target_regions.length > 0 ||
    form.company_size_ranges.length > 0 ||
    form.company_types.length > 0 ||
    form.target_job_titles.length > 0;
  if (!hasTargeting) {
    return "Add at least one structured preference, such as a target industry, country, company size, business type or job title. The description adds context but does not replace structured preferences.";
  }
  try {
    const revMin = optionalNumber(form.target_revenue_min, "Minimum target revenue");
    const revMax = optionalNumber(form.target_revenue_max, "Maximum target revenue");
    if (revMin !== null && revMax !== null && revMax < revMin) {
      return "Maximum target revenue must be greater than or equal to minimum target revenue.";
    }
    const budgetMin = optionalNumber(form.min_customer_budget, "Minimum customer budget");
    const budgetMax = optionalNumber(form.max_customer_budget, "Maximum customer budget");
    if (budgetMin !== null && budgetMax !== null && budgetMax < budgetMin) {
      return "Maximum customer budget must be greater than or equal to minimum customer budget.";
    }
    optionalInteger(form.desired_qualified_prospects, "Desired qualified prospects");
    optionalInteger(form.desired_new_opportunities, "Desired new opportunities");
  } catch (error) {
    return error instanceof Error ? error.message : "Check the numeric fields.";
  }
  return null;
}

function SummaryChips({ items, max = 6 }: { items: string[]; max?: number }) {
  if (items.length === 0) return null;
  const shown = items.slice(0, max);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((item) => (
        <span
          key={item}
          className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant"
        >
          {item}
        </span>
      ))}
      {items.length > max ? (
        <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-outline">
          +{items.length - max} more
        </span>
      ) : null}
    </div>
  );
}

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-sm sm:text-base font-bold text-on-surface">{title}</h2>
        {description ? (
          <p className="mt-0.5 text-xs text-on-surface-variant leading-relaxed">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export default function IcpForm({ icp, services, onSaved, onSuccess }: IcpFormProps) {
  const { api, workspace } = useWorkspace();
  const initialInput = icp
    ? icpToInput(icp)
    : { ...EMPTY_ICP, name: "Ideal Clients" };
  const [baseline, setBaseline] = useState<ICPInput>(initialInput);
  const [form, setForm] = useState<ICPInput>(initialInput);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeServices = useMemo(
    () => services.filter((service) => service.is_active),
    [services]
  );
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);

  const set = <K extends keyof ICPInput>(key: K, value: ICPInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleCancel = () => {
    setForm(baseline);
    setError(null);
    onSuccess("Unsaved Ideal Clients changes discarded.");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || saving) return;

    const validationError = validateIcpForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim() || "Ideal Clients",
        target_industries: form.target_industries,
        target_countries: form.target_countries.map((code) => code.toUpperCase()),
        target_regions: form.target_regions,
        company_size_ranges: form.company_size_ranges,
        company_types: form.company_types,
        target_revenue_min: optionalNumber(
          form.target_revenue_min,
          "Target revenue minimum"
        ),
        target_revenue_max: optionalNumber(
          form.target_revenue_max,
          "Target revenue maximum"
        ),
        target_revenue_currency: form.target_revenue_currency.toUpperCase(),
        target_job_titles: form.target_job_titles,
        target_departments: form.target_departments,
        target_seniority_levels: form.target_seniority_levels,
        buyer_characteristics: form.buyer_characteristics,
        intent_signals: form.intent_signals,
        preferred_engagement_types: form.preferred_engagement_types,
        min_customer_budget: optionalNumber(
          form.min_customer_budget,
          "Minimum customer budget"
        ),
        max_customer_budget: optionalNumber(
          form.max_customer_budget,
          "Maximum customer budget"
        ),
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

      const saved = await api.put<ICP>(`/workspaces/${workspace.id}/icp`, payload);
      const savedInput = icpToInput(saved);
      setForm(savedInput);
      setBaseline(savedInput);
      onSaved(saved);
      onSuccess("Ideal Clients saved.");
    } catch (saveError) {
      setError(formatApiError(saveError, "Unable to save Ideal Clients."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
              Ideal Clients
            </p>
            <h2 className="mt-0.5 text-base sm:text-lg font-extrabold text-on-surface">
              Tell Clientol what your ideal customers look like
            </h2>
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
        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-on-surface-variant">
          Tell Clientol what your ideal customers look like so we can find
          businesses that are more likely to need your services. These
          preferences help improve prospect discovery and can be changed at any
          time.
        </p>
        {icp ? (
          <p className="mt-2 text-[10px] text-outline">
            Active profile: <strong className="text-on-surface-variant">{icp.name}</strong>
            {icp.is_primary ? " · Primary profile" : ""}
          </p>
        ) : null}
      </section>

      {icp ? (
        <section className="rounded-2xl border border-primary/25 bg-primary-fixed/25 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                Saved summary
              </p>
              <h2 className="mt-0.5 text-sm sm:text-base font-bold text-on-surface">
                What Clientol will use for discovery
              </h2>
              <div className="mt-2 space-y-1.5">
                <SummaryChips items={icp.target_industries} />
                <SummaryChips
                  items={icp.target_countries.map((code) => countryLabel(code))}
                />
                <SummaryChips
                  items={icp.company_size_ranges.map(
                    (size) => SIZE_LABELS[size] ?? size
                  )}
                />
                <SummaryChips items={icp.company_types} />
                {icp.project_preferences ? (
                  <p className="text-[11px] leading-relaxed text-on-surface-variant">
                    “{icp.project_preferences}”
                  </p>
                ) : null}
              </div>
            </div>
            <Link
              href="/people-discovery"
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary hover:bg-primary-container sm:w-auto"
            >
              Find businesses that match your ideal clients
              <span className="material-symbols-outlined text-[17px]">
                arrow_forward
              </span>
            </Link>
          </div>
        </section>
      ) : null}

      <FormSection
        title="What do you offer?"
        description="Clientol uses your saved Business Profile and services as context. You do not need to re-enter them here."
      >
        {activeServices.length > 0 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {activeServices.map((service) => (
                <span
                  key={service.id}
                  className="rounded-full border border-outline-variant/25 bg-surface-container-low px-3 py-1 text-[11px] font-semibold text-on-surface"
                >
                  {service.name}
                </span>
              ))}
            </div>
            <Link
              href="/business?tab=services"
              className="inline-flex text-[11px] font-bold text-primary hover:underline"
            >
              Manage services
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-low p-4">
            <p className="text-xs font-bold text-on-surface">
              Add your services first
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
              Tell Clientol what you sell in Business Profile &amp; Services so
              your Ideal Clients preferences have the right context.
            </p>
            <Link
              href="/business?tab=services"
              className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
            >
              Add services
            </Link>
          </div>
        )}
      </FormSection>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
        <FormSection
          title="Which businesses need what you offer?"
          description="Choose the kinds of businesses that are a good fit. You can add more than one."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="icp-industries"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Target industries
              </label>
              <TagInput
                id="icp-industries"
                value={form.target_industries}
                onChange={(value) => set("target_industries", value)}
                placeholder="e.g. Hospitality, Retail & E-commerce"
                suggestions={INDUSTRY_SUGGESTIONS}
              />
              <p className="mt-1 text-[10px] text-outline">
                What industries do your best clients work in?
              </p>
            </div>
            <div>
              <label
                htmlFor="icp-company-types"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Business types
              </label>
              <TagInput
                id="icp-company-types"
                value={form.company_types}
                onChange={(value) => set("company_types", value)}
                placeholder="e.g. Startup, SME"
                suggestions={COMPANY_TYPE_OPTIONS}
              />
              <p className="mt-1 text-[10px] text-outline">
                For example startups, SMEs, agencies or enterprises.
              </p>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-bold text-on-surface">
              How many people work at a good-fit business?
            </span>
            <MultiSelectChips
              options={COMPANY_SIZE_OPTIONS.map((value) => ({
                value,
                label: SIZE_LABELS[value] ?? value,
              }))}
              value={form.company_size_ranges}
              onChange={(value) => set("company_size_ranges", value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="icp-characteristics"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                What are good-fit businesses like?
              </label>
              <TagInput
                id="icp-characteristics"
                value={form.buyer_characteristics}
                onChange={(value) => set("buyer_characteristics", value)}
                placeholder="e.g. Expanding outbound team, Multi-region"
              />
              <p className="mt-1 text-[10px] text-outline">
                Add a few characteristics that make a business a strong fit.
              </p>
            </div>
            <div>
              <label
                htmlFor="icp-preferences"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Relevant keywords or preferences
              </label>
              <TagInput
                id="icp-preferences"
                value={form.acquisition_preferences}
                onChange={(value) => set("acquisition_preferences", value)}
                placeholder="e.g. Verified business email, Growing sales team"
              />
              <p className="mt-1 text-[10px] text-outline">
                Optional words that describe a good opportunity.
              </p>
            </div>
          </div>
        </FormSection>

        <FormSection
          title="Where are they?"
          description="Choose the countries or regions you want to target. Country selection works with search or a two-letter code."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="icp-countries"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Target countries
              </label>
              <CountryMultiSelect
                id="icp-countries"
                value={form.target_countries}
                onChange={(value) => set("target_countries", value)}
                placeholder="Search countries, e.g. United Kingdom or GB"
              />
            </div>
            <div>
              <label
                htmlFor="icp-regions"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Target regions
              </label>
              <TagInput
                id="icp-regions"
                value={form.target_regions}
                onChange={(value) => set("target_regions", value)}
                placeholder="e.g. Europe, DACH, North America"
              />
              <label
                htmlFor="icp-markets"
                className="mb-1.5 mt-4 block text-xs font-bold text-on-surface"
              >
                Preferred acquisition markets
              </label>
              <TagInput
                id="icp-markets"
                value={form.preferred_acquisition_markets}
                onChange={(value) => set("preferred_acquisition_markets", value)}
                placeholder="e.g. United Kingdom, Germany"
              />
            </div>
          </div>
        </FormSection>

        <FormSection
          title="Describe your ideal client"
          description="Use one or two plain sentences. This adds context but does not replace the structured preferences above."
        >
          <div>
            <label
              htmlFor="icp-project-preferences"
              className="mb-1.5 block text-xs font-bold text-on-surface"
            >
              Ideal customer description
            </label>
            <textarea
              id="icp-project-preferences"
              rows={3}
              maxLength={1000}
              value={form.project_preferences}
              onChange={(event) => set("project_preferences", event.target.value)}
              placeholder="Example: We provide software development services to growing logistics companies in the UK and Europe."
              className="w-full rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 py-2.5 text-sm text-on-surface outline-hidden focus:border-primary focus:ring-2 focus:ring-primary/10 resize-y"
            />
            <p className="mt-1 text-[10px] text-outline">
              This is supplementary context only; structured preferences guide
              discovery.
            </p>
          </div>
        </FormSection>

        <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-on-surface">
            More preferences (optional)
          </summary>
          <div className="mt-4 space-y-5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                Decision-makers
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="icp-titles"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Target job titles
                  </label>
                  <TagInput
                    id="icp-titles"
                    value={form.target_job_titles}
                    onChange={(value) => set("target_job_titles", value)}
                    placeholder="e.g. Founder, Marketing Director"
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-departments"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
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
              <div className="mt-3">
                <span className="mb-1.5 block text-xs font-bold text-on-surface">
                  Seniority levels
                </span>
                <MultiSelectChips
                  options={SENIORITY_OPTIONS}
                  value={form.target_seniority_levels}
                  onChange={(value) => set("target_seniority_levels", value)}
                />
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                Buying signals
              </h3>
              <div className="mt-3">
                <label
                  htmlFor="icp-signals"
                  className="mb-1.5 block text-xs font-bold text-on-surface"
                >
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
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                Commercial preferences
              </h3>
              <div className="mt-3">
                <span className="mb-1.5 block text-xs font-bold text-on-surface">
                  Preferred engagement types
                </span>
                <MultiSelectChips
                  options={ENGAGEMENT_TYPE_OPTIONS.map((option) => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  value={form.preferred_engagement_types}
                  onChange={(value) => set("preferred_engagement_types", value)}
                />
              </div>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="icp-revenue-min"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Target revenue min
                  </label>
                  <input
                    id="icp-revenue-min"
                    type="number"
                    min="0"
                    value={form.target_revenue_min}
                    onChange={(event) =>
                      set("target_revenue_min", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-revenue-max"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Target revenue max
                  </label>
                  <input
                    id="icp-revenue-max"
                    type="number"
                    min="0"
                    value={form.target_revenue_max}
                    onChange={(event) =>
                      set("target_revenue_max", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-revenue-currency"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Revenue currency
                  </label>
                  <select
                    id="icp-revenue-currency"
                    value={form.target_revenue_currency}
                    onChange={(event) =>
                      set("target_revenue_currency", event.target.value)
                    }
                    className={fieldClass}
                  >
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="icp-budget-min"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Customer budget min
                  </label>
                  <input
                    id="icp-budget-min"
                    type="number"
                    min="0"
                    value={form.min_customer_budget}
                    onChange={(event) =>
                      set("min_customer_budget", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-budget-max"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Customer budget max
                  </label>
                  <input
                    id="icp-budget-max"
                    type="number"
                    min="0"
                    value={form.max_customer_budget}
                    onChange={(event) =>
                      set("max_customer_budget", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-budget-currency"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Budget currency
                  </label>
                  <select
                    id="icp-budget-currency"
                    value={form.budget_currency}
                    onChange={(event) =>
                      set("budget_currency", event.target.value)
                    }
                    className={fieldClass}
                  >
                    {CURRENCY_OPTIONS.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-outline">
                Goals and profile name
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="icp-qualified"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Desired qualified prospects
                  </label>
                  <input
                    id="icp-qualified"
                    type="number"
                    min="0"
                    step="1"
                    value={form.desired_qualified_prospects}
                    onChange={(event) =>
                      set("desired_qualified_prospects", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-opportunities"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Desired new opportunities
                  </label>
                  <input
                    id="icp-opportunities"
                    type="number"
                    min="0"
                    step="1"
                    value={form.desired_new_opportunities}
                    onChange={(event) =>
                      set("desired_new_opportunities", event.target.value)
                    }
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="icp-name"
                    className="mb-1.5 block text-xs font-bold text-on-surface"
                  >
                    Profile name
                  </label>
                  <input
                    id="icp-name"
                    value={form.name}
                    onChange={(event) => set("name", event.target.value)}
                    maxLength={200}
                    className={fieldClass}
                  />
                </div>
              </div>
            </div>
          </div>
        </details>

        <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-on-surface">
            Who to avoid (optional)
          </summary>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="icp-excluded-industries"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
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
              <label
                htmlFor="icp-excluded-countries"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Excluded countries
              </label>
              <CountryMultiSelect
                id="icp-excluded-countries"
                value={form.excluded_countries}
                onChange={(value) => set("excluded_countries", value)}
                placeholder="Search countries to exclude"
              />
            </div>
            <div>
              <label
                htmlFor="icp-excluded-regions"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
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
              <label
                htmlFor="icp-excluded-types"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Excluded business types
              </label>
              <TagInput
                id="icp-excluded-types"
                value={form.excluded_company_types}
                onChange={(value) => set("excluded_company_types", value)}
                placeholder="e.g. Nonprofit"
                suggestions={COMPANY_TYPE_OPTIONS}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-bold text-on-surface">
                Excluded company sizes
              </span>
              <MultiSelectChips
                options={COMPANY_SIZE_OPTIONS.map((value) => ({
                  value,
                  label: SIZE_LABELS[value] ?? value,
                }))}
                value={form.excluded_company_size_ranges}
                onChange={(value) => set("excluded_company_size_ranges", value)}
              />
            </div>
            <div>
              <label
                htmlFor="icp-other-exclusions"
                className="mb-1.5 block text-xs font-bold text-on-surface"
              >
                Other exclusions
              </label>
              <TagInput
                id="icp-other-exclusions"
                value={form.other_exclusions}
                onChange={(value) => set("other_exclusions", value)}
                placeholder="Add another exclusion"
              />
            </div>
          </div>
        </details>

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
            <p className="px-1 text-[11px] text-on-surface-variant">
              {dirty
                ? "You have unsaved Ideal Clients changes."
                : icp
                  ? "Ideal Clients preferences are saved."
                  : "Add at least one preference to save."}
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
                {saving ? "Saving…" : "Save Ideal Clients"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
