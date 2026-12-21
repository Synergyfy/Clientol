export type BusinessType =
  | "independent_professional"
  | "freelancer"
  | "consultant"
  | "agency"
  | "sme"
  | "enterprise"
  | "other";

export type DeliveryModel = "remote" | "on_site" | "hybrid" | "not_specified";
export type EngagementType =
  | "project"
  | "retainer"
  | "hourly"
  | "contract"
  | "product_subscription"
  | "other";

export interface BusinessProfile {
  id: string;
  workspace_id: string;
  display_name: string;
  trading_name: string | null;
  business_type: BusinessType;
  description: string | null;
  website_url: string | null;
  primary_country: string;
  operating_timezone: string;
  primary_email: string | null;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessProfileInput {
  display_name: string;
  trading_name: string;
  business_type: BusinessType;
  description: string;
  website_url: string;
  primary_country: string;
  operating_timezone: string;
  primary_email: string;
  logo_url: string;
}

export interface Service {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  categories: string[];
  delivery_model: DeliveryModel;
  coverage_regions: string[];
  engagement_type: EngagementType;
  min_price: number | null;
  max_price: number | null;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ServiceInput {
  name: string;
  description: string;
  categories: string[];
  delivery_model: DeliveryModel;
  coverage_regions: string[];
  engagement_type: EngagementType;
  min_price: string;
  max_price: string;
  currency: string;
  is_active: boolean;
}

export interface ICP {
  id: string;
  workspace_id: string;
  name: string;
  is_primary: boolean;
  target_industries: string[];
  target_countries: string[];
  target_regions: string[];
  company_size_ranges: string[];
  company_types: string[];
  target_revenue_min: number | null;
  target_revenue_max: number | null;
  target_revenue_currency: string;
  target_job_titles: string[];
  target_departments: string[];
  target_seniority_levels: string[];
  buyer_characteristics: string[];
  intent_signals: string[];
  preferred_engagement_types: string[];
  min_customer_budget: number | null;
  max_customer_budget: number | null;
  budget_currency: string;
  project_preferences: string | null;
  excluded_industries: string[];
  excluded_countries: string[];
  excluded_regions: string[];
  excluded_company_types: string[];
  excluded_company_size_ranges: string[];
  other_exclusions: string[];
  desired_qualified_prospects: number | null;
  desired_new_opportunities: number | null;
  preferred_acquisition_markets: string[];
  acquisition_preferences: string[];
  schema_version: number;
  created_at: string;
  updated_at: string;
}

export interface ICPInput {
  name: string;
  target_industries: string[];
  target_countries: string[];
  target_regions: string[];
  company_size_ranges: string[];
  company_types: string[];
  target_revenue_min: string;
  target_revenue_max: string;
  target_revenue_currency: string;
  target_job_titles: string[];
  target_departments: string[];
  target_seniority_levels: string[];
  buyer_characteristics: string[];
  intent_signals: string[];
  preferred_engagement_types: string[];
  min_customer_budget: string;
  max_customer_budget: string;
  budget_currency: string;
  project_preferences: string;
  excluded_industries: string[];
  excluded_countries: string[];
  excluded_regions: string[];
  excluded_company_types: string[];
  excluded_company_size_ranges: string[];
  other_exclusions: string[];
  desired_qualified_prospects: string;
  desired_new_opportunities: string;
  preferred_acquisition_markets: string[];
  acquisition_preferences: string[];
}

export const BUSINESS_TYPE_OPTIONS: Array<{
  value: BusinessType;
  label: string;
}> = [
  { value: "independent_professional", label: "Independent professional" },
  { value: "freelancer", label: "Freelancer" },
  { value: "consultant", label: "Consultant" },
  { value: "agency", label: "Agency" },
  { value: "sme", label: "Small or medium-sized business" },
  { value: "enterprise", label: "Enterprise" },
  { value: "other", label: "Other" },
];

export const DELIVERY_MODEL_OPTIONS: Array<{
  value: DeliveryModel;
  label: string;
}> = [
  { value: "remote", label: "Remote" },
  { value: "on_site", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "not_specified", label: "Not specified" },
];

export const ENGAGEMENT_TYPE_OPTIONS: Array<{
  value: EngagementType;
  label: string;
}> = [
  { value: "project", label: "Project-based" },
  { value: "retainer", label: "Retainer" },
  { value: "hourly", label: "Hourly" },
  { value: "contract", label: "Contract" },
  { value: "product_subscription", label: "Product / subscription" },
  { value: "other", label: "Other" },
];

export const COMPANY_SIZE_OPTIONS = [
  "1-10",
  "11-50",
  "51-100",
  "101-500",
  "501-1000",
  "1000+",
];

export const SENIORITY_OPTIONS = [
  { value: "c_level", label: "C-level" },
  { value: "vp", label: "VP" },
  { value: "director", label: "Director" },
  { value: "manager", label: "Manager" },
  { value: "founder", label: "Founder" },
  { value: "other", label: "Other" },
];

export const INTENT_SIGNAL_OPTIONS = [
  { value: "expansion", label: "Business expansion" },
  { value: "new_projects", label: "New projects" },
  { value: "hiring", label: "Hiring / recruitment" },
  { value: "technology_adoption", label: "Technology adoption or migration" },
  { value: "operational_challenges", label: "Operational challenges" },
  { value: "other", label: "Other" },
];

export const COMPANY_TYPE_OPTIONS = [
  "Startup",
  "SME",
  "Enterprise",
  "Agency",
  "Nonprofit",
  "Other",
];

export const CURRENCY_OPTIONS = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "NGN",
  "ZAR",
  "AED",
  "INR",
  "SGD",
];

export const COUNTRY_CODE_SUGGESTIONS = [
  "US",
  "GB",
  "CA",
  "DE",
  "FR",
  "NL",
  "IE",
  "ES",
  "IT",
  "SE",
  "CH",
  "AE",
  "SA",
  "ZA",
  "NG",
  "KE",
  "IN",
  "SG",
  "AU",
  "NZ",
];

export const TIMEZONE_SUGGESTIONS = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/Amsterdam",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Kolkata",
  "Africa/Lagos",
  "Africa/Johannesburg",
  "Australia/Sydney",
];

export const EMPTY_PROFILE: BusinessProfileInput = {
  display_name: "",
  trading_name: "",
  business_type: "independent_professional",
  description: "",
  website_url: "",
  primary_country: "US",
  operating_timezone: "UTC",
  primary_email: "",
  logo_url: "",
};

export const EMPTY_SERVICE: ServiceInput = {
  name: "",
  description: "",
  categories: [],
  delivery_model: "remote",
  coverage_regions: [],
  engagement_type: "project",
  min_price: "",
  max_price: "",
  currency: "USD",
  is_active: true,
};

export const EMPTY_ICP: ICPInput = {
  name: "Primary ICP",
  target_industries: [],
  target_countries: [],
  target_regions: [],
  company_size_ranges: [],
  company_types: [],
  target_revenue_min: "",
  target_revenue_max: "",
  target_revenue_currency: "USD",
  target_job_titles: [],
  target_departments: [],
  target_seniority_levels: [],
  buyer_characteristics: [],
  intent_signals: [],
  preferred_engagement_types: [],
  min_customer_budget: "",
  max_customer_budget: "",
  budget_currency: "USD",
  project_preferences: "",
  excluded_industries: [],
  excluded_countries: [],
  excluded_regions: [],
  excluded_company_types: [],
  excluded_company_size_ranges: [],
  other_exclusions: [],
  desired_qualified_prospects: "",
  desired_new_opportunities: "",
  preferred_acquisition_markets: [],
  acquisition_preferences: [],
};

export function profileToInput(profile: BusinessProfile): BusinessProfileInput {
  return {
    display_name: profile.display_name,
    trading_name: profile.trading_name ?? "",
    business_type: profile.business_type,
    description: profile.description ?? "",
    website_url: profile.website_url ?? "",
    primary_country: profile.primary_country,
    operating_timezone: profile.operating_timezone,
    primary_email: profile.primary_email ?? "",
    logo_url: profile.logo_url ?? "",
  };
}

export function serviceToInput(service: Service): ServiceInput {
  return {
    name: service.name,
    description: service.description ?? "",
    categories: service.categories,
    delivery_model: service.delivery_model,
    coverage_regions: service.coverage_regions,
    engagement_type: service.engagement_type,
    min_price: service.min_price?.toString() ?? "",
    max_price: service.max_price?.toString() ?? "",
    currency: service.currency,
    is_active: service.is_active,
  };
}

export function icpToInput(icp: ICP): ICPInput {
  return {
    name: icp.name,
    target_industries: icp.target_industries,
    target_countries: icp.target_countries,
    target_regions: icp.target_regions,
    company_size_ranges: icp.company_size_ranges,
    company_types: icp.company_types,
    target_revenue_min: icp.target_revenue_min?.toString() ?? "",
    target_revenue_max: icp.target_revenue_max?.toString() ?? "",
    target_revenue_currency: icp.target_revenue_currency,
    target_job_titles: icp.target_job_titles,
    target_departments: icp.target_departments,
    target_seniority_levels: icp.target_seniority_levels,
    buyer_characteristics: icp.buyer_characteristics,
    intent_signals: icp.intent_signals,
    preferred_engagement_types: icp.preferred_engagement_types,
    min_customer_budget: icp.min_customer_budget?.toString() ?? "",
    max_customer_budget: icp.max_customer_budget?.toString() ?? "",
    budget_currency: icp.budget_currency,
    project_preferences: icp.project_preferences ?? "",
    excluded_industries: icp.excluded_industries,
    excluded_countries: icp.excluded_countries,
    excluded_regions: icp.excluded_regions,
    excluded_company_types: icp.excluded_company_types,
    excluded_company_size_ranges: icp.excluded_company_size_ranges,
    other_exclusions: icp.other_exclusions,
    desired_qualified_prospects: icp.desired_qualified_prospects?.toString() ?? "",
    desired_new_opportunities: icp.desired_new_opportunities?.toString() ?? "",
    preferred_acquisition_markets: icp.preferred_acquisition_markets,
    acquisition_preferences: icp.acquisition_preferences,
  };
}

export function emptyToNull(value: string): string | null {
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

export function priceToNumber(value: string): number | null {
  const cleaned = value.trim();
  return cleaned ? Number(cleaned) : null;
}
