export type OrganisationType =
  | "startup"
  | "sme"
  | "enterprise"
  | "agency"
  | "nonprofit"
  | "other";

export type EmploymentStatus = "current" | "former" | "unknown";
export type EmailVerificationStatus =
  | "unknown"
  | "unverified"
  | "verified"
  | "risky"
  | "invalid";
export type LeadStatus =
  | "new"
  | "researching"
  | "qualified"
  | "unqualified"
  | "contacted"
  | "engaged"
  | "converted"
  | "archived";
export type LeadPriority = "low" | "medium" | "high";
export type QualificationStatus =
  | "unreviewed"
  | "qualified"
  | "unqualified"
  | "needs_review";
export type QualificationMethod = "manual" | "rule_based" | "ai_assisted";

export interface Organisation {
  id: string;
  name: string;
  trading_name: string | null;
  website_url: string | null;
  normalized_domain: string | null;
  description: string | null;
  industry: string | null;
  sub_industry: string | null;
  organisation_type: OrganisationType | null;
  country: string | null;
  region: string | null;
  city: string | null;
  address: string | null;
  company_size_range: string | null;
  employee_count: number | null;
  revenue_range: string | null;
  phone: string | null;
  email: string | null;
  linkedin_url: string | null;
  lei: string | null;
  registration_authority: string | null;
  registration_number: string | null;
  registration_jurisdiction: string | null;
  registration_status: string | null;
  legal_form: string | null;
  organisation_status: string | null;
  legal_entity_status: "active" | "inactive" | "unknown" | null;
  first_observed_at: string | null;
  last_observed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrganisationInput {
  name: string;
  website_url: string;
  industry: string;
  country: string;
  city: string;
  company_size_range: string;
  organisation_type: OrganisationType | "";
  employee_count: string;
  email: string;
  linkedin_url: string;
  description: string;
}

export interface CurrentEmployment {
  organisation_id: string;
  organisation_name: string;
  job_title: string | null;
  department: string | null;
  seniority: string | null;
  employment_status: EmploymentStatus;
  start_date: string | null;
}

export interface Contact {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string;
  normalized_name: string;
  title: string | null;
  job_title: string | null;
  department: string | null;
  seniority: string | null;
  email: string | null;
  email_verification_status: EmailVerificationStatus;
  phone: string | null;
  profile_url: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  professional_status: string | null;
  current_employment: CurrentEmployment | null;
  first_observed_at: string | null;
  last_observed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactInput {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  title: string;
  department: string;
  seniority: string;
  country: string;
  city: string;
  profile_url: string;
  email_verification_status: EmailVerificationStatus;
}

export interface Employment {
  id: string;
  contact_id: string;
  organisation_id: string;
  job_title: string | null;
  department: string | null;
  seniority: string | null;
  employment_status: EmploymentStatus;
  start_date: string | null;
  end_date: string | null;
  first_observed_at: string | null;
  last_observed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SourceType =
  | "official_api"
  | "licensed_provider"
  | "approved_public_directory"
  | "customer_integration"
  | "customer_import"
  | "manual"
  | "other";

export type SourceAccessMethod =
  | "api"
  | "file_import"
  | "manual"
  | "integration"
  | "other";

export type ProvenanceKind =
  | "manual"
  | "customer_provided"
  | "external"
  | "other";

export interface ObservationSource {
  id: string;
  name: string;
  source_type: SourceType;
  provenance_kind: ProvenanceKind;
}

export interface SourceObservation {
  id: string;
  data_source_id: string;
  data_source: ObservationSource;
  entity_type: "organisation" | "contact" | "employment";
  organisation_id: string | null;
  contact_id: string | null;
  contact_organisation_id: string | null;
  source_record_id: string | null;
  record_url: string | null;
  access_method: SourceAccessMethod;
  retrieved_at: string;
  last_verified_at: string | null;
  confidence: "high" | "medium" | "low" | "unknown";
  field_name: string | null;
  field_value: string | null;
  attribution: string | null;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  organisation_id: string | null;
  contact_id: string | null;
  display_name: string;
  source: string | null;
  status: LeadStatus;
  priority: LeadPriority;
  assigned_member_id: string | null;
  notes: string | null;
  qualification_status: QualificationStatus;
  qualification_method: QualificationMethod | null;
  qualification_reason: string | null;
  qualification_notes: string | null;
  qualified_at: string | null;
  icp_id: string | null;
  matched_criteria: string[];
  unknown_criteria: string[];
  mismatched_criteria: string[];
  last_activity_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadInput {
  display_name: string;
  organisation_id: string;
  contact_id: string;
  source: string;
  status: LeadStatus;
  priority: LeadPriority;
  notes: string;
}

export interface LeadQualificationInput {
  qualification_status: QualificationStatus;
  qualification_method: QualificationMethod;
  qualification_reason: string;
  qualification_notes: string;
  matched_criteria: string;
  unknown_criteria: string;
  mismatched_criteria: string;
}

export interface DuplicateCandidate {
  organisation_id: string;
  name: string;
  country: string | null;
  city: string | null;
  registration_number: string | null;
  registration_jurisdiction: string | null;
  website_url: string | null;
  match_basis: string[];
  confidence: string;
  reason: string;
  existing_lead_id: string | null;
}

export interface OrganisationDuplicateReview {
  organisation_id: string;
  name: string;
  candidates: DuplicateCandidate[];
}

export interface PeopleDiscoverySourceInfo {
  id: string;
  name: string;
  connector_key: string;
  status: "active" | "disabled";
  licence_status: "pending_review" | "approved" | "restricted" | "disabled";
  commercial_use_allowed: boolean;
  permitted_fields: string[];
  attribution: string | null;
  documentation_url: string | null;
}

export type PeopleCompanyMatchCategory =
  | "exact_domain"
  | "strong_name"
  | "possible_name"
  | "uncertain";

export interface PeopleCompanyMatch {
  basis: "domain" | "legal_name" | "unavailable";
  category: PeopleCompanyMatchCategory;
  confidence: "high" | "medium" | "low" | "unknown";
  note: string;
  organisation_name: string;
  ambiguous: boolean;
  requires_refinement: boolean;
}

export interface PeopleDiscoveryCapabilities {
  enabled: boolean;
  available: boolean;
  message: string;
  source: PeopleDiscoverySourceInfo | null;
  supported_filters: string[];
  unsupported_filters: string[];
  max_page_size: number;
  company_match: PeopleCompanyMatch;
}

export interface PeopleDiscoveryResult {
  source_record_id: string;
  full_name: string;
  first_name: string | null;
  last_name: string | null;
  job_title: string | null;
  department: string | null;
  seniority: string | null;
  employment_status: string;
  provider_company_id: string | null;
  provider_company_name: string | null;
  company_domain: string | null;
  company_lei: string | null;
  company_match_confidence: "high" | "medium" | "low" | "unknown" | string;
  company_match_category: PeopleCompanyMatchCategory;
  company_match_note: string | null;
  email: string | null;
  provider_email_quality: string | null;
  email_verification_status: string | null;
  phone: string | null;
  profile_url: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  source_url: string | null;
  source_updated_at: string | null;
  retrieved_at: string;
  confidence: string;
  attribution: string | null;
  selection_token: string;
}

export interface PeopleDiscoverySearchResponse {
  results: PeopleDiscoveryResult[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  next_cursor: string | null;
  search_token: string;
  supported_filters: string[];
  unsupported_filters: string[];
  provider_reported_fields: string[];
  unavailable_fields: string[];
  applied_filters: string[];
  company_match: PeopleCompanyMatch;
  source: PeopleDiscoverySourceInfo;
  retrieved_at: string;
  attribution: string | null;
}

export interface PeopleDiscoverySearchInput {
  person_name?: string;
  job_title?: string;
  seniority?: string;
  cursor?: string;
  page_size?: number;
}

export type PeopleSaveOutcome =
  | "ready"
  | "saved"
  | "already_exists"
  | "duplicate"
  | "blocked"
  | "failed";

export interface PeopleDuplicateCandidate {
  id: string;
  name: string;
  reason: string;
}

export interface PeopleLeadOutcome {
  status:
    | "not_requested"
    | "created"
    | "duplicate"
    | "not_permitted"
    | "failed";
  lead_id: string | null;
  message: string | null;
}

export interface PeopleSaveResult {
  source_record_id: string | null;
  full_name: string | null;
  job_title: string | null;
  email: string | null;
  company_match_confidence: string | null;
  company_match_category: PeopleCompanyMatchCategory | null;
  outcome: PeopleSaveOutcome;
  message: string;
  contact_id: string | null;
  employment_id: string | null;
  duplicate_candidates: PeopleDuplicateCandidate[];
  lead: PeopleLeadOutcome | null;
}

export interface PeopleSaveResponse {
  results: PeopleSaveResult[];
  requested_count: number;
  ready_count: number;
  saved_count: number;
  already_exists_count: number;
  duplicate_count: number;
  blocked_count: number;
  failed_count: number;
  source: PeopleDiscoverySourceInfo | null;
}

export interface PeopleSaveSelection {
  selection_token: string;
  create_lead: boolean;
}

export interface PeopleSaveInput {
  search_token: string;
  selections: PeopleSaveSelection[];
}

export const EMPTY_ORGANISATION: OrganisationInput = {
  name: "",
  website_url: "",
  industry: "",
  country: "",
  city: "",
  company_size_range: "",
  organisation_type: "",
  employee_count: "",
  email: "",
  linkedin_url: "",
  description: "",
};

export const EMPTY_CONTACT: ContactInput = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  title: "",
  department: "",
  seniority: "",
  country: "",
  city: "",
  profile_url: "",
  email_verification_status: "unknown",
};

export const EMPTY_LEAD: LeadInput = {
  display_name: "",
  organisation_id: "",
  contact_id: "",
  source: "manual",
  status: "new",
  priority: "medium",
  notes: "",
};

export const EMPTY_QUALIFICATION: LeadQualificationInput = {
  qualification_status: "needs_review",
  qualification_method: "manual",
  qualification_reason: "",
  qualification_notes: "",
  matched_criteria: "",
  unknown_criteria: "",
  mismatched_criteria: "",
};

export const COMPANY_SIZE_OPTIONS = [
  "1-10",
  "11-50",
  "51-100",
  "101-500",
  "501-1000",
  "1000+",
] as const;

export const ORGANISATION_TYPE_OPTIONS: Array<{
  value: OrganisationType;
  label: string;
}> = [
  { value: "startup", label: "Startup" },
  { value: "sme", label: "SME" },
  { value: "enterprise", label: "Enterprise" },
  { value: "agency", label: "Agency" },
  { value: "nonprofit", label: "Non-profit" },
  { value: "other", label: "Other" },
];

export const LEAD_STATUS_OPTIONS: Array<{ value: LeadStatus; label: string }> = [
  { value: "new", label: "New" },
  { value: "researching", label: "Researching" },
  { value: "qualified", label: "Qualified" },
  { value: "unqualified", label: "Unqualified" },
  { value: "contacted", label: "Contacted" },
  { value: "engaged", label: "Engaged" },
  { value: "converted", label: "Converted" },
  { value: "archived", label: "Archived" },
];

export const LEAD_PRIORITY_OPTIONS: Array<{
  value: LeadPriority;
  label: string;
}> = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const QUALIFICATION_STATUS_OPTIONS: Array<{
  value: QualificationStatus;
  label: string;
}> = [
  { value: "unreviewed", label: "Unreviewed" },
  { value: "needs_review", label: "Needs review" },
  { value: "qualified", label: "Qualified" },
  { value: "unqualified", label: "Unqualified" },
];

export const QUALIFICATION_METHOD_OPTIONS: Array<{
  value: QualificationMethod;
  label: string;
}> = [
  { value: "manual", label: "Manual" },
  { value: "rule_based", label: "Rule-based" },
];

export const EMAIL_VERIFICATION_OPTIONS: Array<{
  value: EmailVerificationStatus;
  label: string;
}> = [
  { value: "unknown", label: "Unknown" },
  { value: "unverified", label: "Unverified" },
  { value: "verified", label: "Verified" },
  { value: "risky", label: "Risky" },
  { value: "invalid", label: "Invalid" },
];

export function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function parseOptionalInt(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error("Employee count must be a non-negative whole number.");
  }
  return parsed;
}

export function splitCriteria(value: string): string[] {
  return value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function qualificationToInput(
  lead: Lead
): LeadQualificationInput {
  return {
    qualification_status: lead.qualification_status,
    qualification_method: lead.qualification_method ?? "manual",
    qualification_reason: lead.qualification_reason ?? "",
    qualification_notes: lead.qualification_notes ?? "",
    matched_criteria: lead.matched_criteria.join("\n"),
    unknown_criteria: lead.unknown_criteria.join("\n"),
    mismatched_criteria: lead.mismatched_criteria.join("\n"),
  };
}
