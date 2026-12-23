import type { IcpAssessment } from "@/lib/assessment-types";
import type { Lead, Organisation } from "@/lib/intelligence-types";

export type SourceLicenceStatus =
  | "pending_review"
  | "approved"
  | "restricted"
  | "disabled";
export type SourceOperationalStatus = "active" | "disabled";

export interface DiscoverySourceState {
  source_id: string;
  name: string;
  connector_key: string;
  licence_status: SourceLicenceStatus;
  operational_status: SourceOperationalStatus;
  eligible: boolean;
  message: string;
  documentation_url: string | null;
  attribution: string | null;
  result_count: number;
  page: number;
  page_size: number;
  provider_total: number;
  has_more: boolean;
  error: string | null;
}

export interface DiscoveryDuplicateInfo {
  organisation_id: string;
  name: string;
  reason: string;
  match_basis: string[];
  confidence: string;
  existing_lead_id: string | null;
}

export interface DiscoveryContactDetails {
  full_name: string;
  job_title: string | null;
  email: string | null;
  phone: string | null;
}

export interface DiscoveryContactUnlockRequest {
  source_id: string;
  source_record_id: string;
}

export interface DiscoveryContactUnlockResponse {
  source_record_id: string;
  contact: DiscoveryContactDetails;
  cost: number;
  credits_remaining: number;
  credits_consumed: number;
  simulated: boolean;
}

export interface DiscoveryCompanyResult {
  source_id: string;
  source_name: string;
  source_record_id: string;
  legal_name: string;
  trading_name: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  address: string | null;
  jurisdiction: string | null;
  lei: string | null;
  registration_authority: string | null;
  registration_number: string | null;
  registration_status: string | null;
  legal_form: string | null;
  organisation_status: string | null;
  legal_entity_status: string | null;
  confidence: string;
  source_updated_at: string | null;
  retrieved_at: string;
  source_url: string | null;
  attribution: string | null;
  duplicates: DiscoveryDuplicateInfo[];
  duplicate: DiscoveryDuplicateInfo | null;
  existing_lead_id: string | null;
  assessment: IcpAssessment;
  /** Optional stored-library and preview fields where supported. */
  organisation_id?: string | null;
  record_origin?: "business_library" | "external_source";
  source_context?: string | null;
  freshness_status?: string | null;
  business_category?: string | null;
  missing_fields?: string[];
  industry?: string | null;
  description?: string | null;
  website_url?: string | null;
  contact_available?: boolean;
  contact_unlocked?: boolean;
  unlocked_contact?: DiscoveryContactDetails | null;
}

export interface DiscoverySearchResponse {
  results: DiscoveryCompanyResult[];
  sources: DiscoverySourceState[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  total_kind: "provider_sum";
  applied_filters: string[];
  supported_filters: string[];
  client_side_filters: string[];
  unsupported_filters: string[];
  icp_context_used: string[];
  retrieved_at: string;
  library_result_count?: number;
  external_result_count?: number;
  external_sources_queried?: string[];
  external_sources_skipped?: string[];
  search_scope?: "business_library" | "combined" | "external_sources";
}

export interface DiscoveryConvertRequest {
  source_id: string;
  source_record_id: string;
  organisation_id?: string | null;
  notes?: string | null;
}

export interface DiscoveryConversionResponse {
  lead: Lead;
  organisation: Organisation;
  created_organisation: boolean;
  source_observation_id: string;
  source_observation_ids: string[];
}

export function resultKey(result: DiscoveryCompanyResult): string {
  return `${result.source_id}:${result.source_record_id}`;
}

export function formatRetrievedAt(value: string): string {
  return new Date(value).toLocaleString();
}
