export type SourceTypeValue =
  | "official_api"
  | "licensed_provider"
  | "approved_public_directory"
  | "customer_integration"
  | "customer_import"
  | "manual"
  | "other";

export type LicenceStatusValue = "approved" | "pending_review" | "restricted" | "disabled";
export type SyncFrequencyValue = "manual" | "hourly" | "daily" | "weekly";

export interface ImportRowResult {
  id: string;
  row_number: number;
  status: string;
  message: string | null;
  business_name: string | null;
  source_record_id: string | null;
  organisation_id: string | null;
  normalized_data: Record<string, unknown>;
  created_at: string;
}

export interface ImportBatch {
  id: string;
  source_id: string | null;
  source_name: string | null;
  dataset_name: string;
  original_filename: string;
  file_format: "csv" | "xlsx";
  file_size_bytes: number | null;
  checksum_sha256: string | null;
  status: string;
  column_mapping: Record<string, string>;
  detected_columns: string[];
  preview_data: {
    columns?: string[];
    sample_rows?: Record<string, unknown>[];
    suggested_mapping?: Record<string, string>;
  } & Record<string, unknown>;
  validation_summary: {
    total_rows?: number;
    valid_rows?: number;
    new_preview?: number;
    updated_preview?: number;
    duplicate_preview?: number;
    needs_review_preview?: number;
    invalid_rows?: number;
    rejected_rows?: number;
    warning_count?: number;
    source_prospecting_allowed?: boolean;
    sample_errors?: { row: number; message: string }[];
    sample_preview?: {
      row: number;
      status: string;
      business_name: string | null;
      country: string | null;
      city: string | null;
      industry: string | null;
      warnings: string[];
    }[];
  };
  options: Record<string, unknown>;
  total_rows: number;
  processed_rows: number;
  new_count: number;
  updated_count: number;
  duplicate_count: number;
  rejected_count: number;
  needs_review_count: number;
  invalid_count: number;
  error_summary: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ImportBatchDetail extends ImportBatch {
  row_results: ImportRowResult[];
}

export interface BusinessProvenance {
  id: string;
  source_id: string | null;
  import_batch_id: string | null;
  source_name: string | null;
  source_record_id: string | null;
  source_url: string | null;
  collected_at: string | null;
  last_seen_at: string | null;
  contribution_type: string;
  contributed_fields: Record<string, unknown>;
  licence_snapshot: Record<string, unknown>;
  prospecting_allowed: boolean;
  created_at: string;
}

export interface BusinessRecord {
  id: string;
  business_name: string;
  trading_name: string | null;
  website_url: string | null;
  business_email: string | null;
  phone: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  address: string | null;
  industry: string | null;
  business_category: string | null;
  description: string | null;
  registration_number: string | null;
  registration_jurisdiction: string | null;
  lei: string | null;
  business_status: string | null;
  source_id: string | null;
  source_name: string | null;
  source_record_id: string | null;
  source_url: string | null;
  created_from_batch_id: string | null;
  source_collected_at: string | null;
  last_synced_at: string | null;
  freshness_status: string;
  quality_status: string;
  record_status: string;
  is_prospecting_allowed: boolean;
  exclusion_reason: string | null;
  retention_until: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessRecordDetail extends BusinessRecord {
  provenance: BusinessProvenance[];
}

export interface BusinessDataSource {
  id: string;
  name: string;
  provider: string | null;
  source_type: string;
  source_website: string | null;
  collection_method: string;
  licence_status: string;
  commercial_use_allowed: boolean;
  permitted_use: string | null;
  restrictions: string | null;
  allowed_categories: string[];
  sync_frequency: string;
  sync_enabled: boolean;
  sync_status: string;
  last_successful_sync_at: string | null;
  next_scheduled_sync_at: string | null;
  last_attempt_at: string | null;
  last_error: string | null;
  responsible_admin_email: string | null;
  licence_reference: string | null;
  attribution_requirements: string | null;
  retention_requirements: string | null;
  rate_limit_notes: string | null;
  description: string | null;
  connector_key: string | null;
  record_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface BusinessSourceSyncRun {
  id: string;
  source_id: string;
  trigger: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  records_seen: number;
  records_new: number;
  records_updated: number;
  records_rejected: number;
  error_summary: string | null;
  created_at: string;
}

export interface BusinessLibrarySummary {
  total_records: number;
  import_records: number;
  integration_records: number;
  updated_recently: number;
  needs_review: number;
  failed_imports: number;
  last_successful_update: string | null;
  total_import_batches: number;
  active_sources: number;
}

export interface BusinessRecordFilters {
  search?: string;
  country?: string;
  city?: string;
  region?: string;
  industry?: string;
  business_category?: string;
  business_status?: string;
  source_id?: string;
  freshness_status?: string;
  quality_status?: string;
  record_status?: string;
  import_batch_id?: string;
  limit?: number;
  offset?: number;
}



export interface ProspectSearchLog {
  id: string;
  workspace_id: string;
  workspace_name: string | null;
  actor_user_id: string | null;
  request_filters: Record<string, unknown>;
  library_result_count: number;
  external_result_count: number;
  returned_count: number;
  total_results: number;
  external_sources: { source_id?: string; name?: string; result_count?: number; error?: string | null }[];
  source_failures: { source_id?: string; name?: string; error?: string }[];
  search_duration_ms: number;
  searched_at: string;
}

export interface ProspectSearchActivity {
  total_searches_30d: number;
  searches_24h: number;
  average_duration_ms: number | null;
  library_result_total_30d: number;
  external_result_total_30d: number;
  recent: ProspectSearchLog[];
}
