import type {
  BusinessDataSource,
  BusinessRecord,
  BusinessSourceSyncRun,
  ImportBatch,
} from "@/lib/business-library-types";

export const IMPORTABLE_FIELDS: { key: string; label: string; required?: boolean }[] = [
  { key: "business_name", label: "Business name", required: true },
  { key: "website_url", label: "Website URL" },
  { key: "business_email", label: "Business email" },
  { key: "phone", label: "Phone" },
  { key: "country", label: "Country (ISO alpha-2)" },
  { key: "region", label: "Region / state" },
  { key: "city", label: "City" },
  { key: "address", label: "Address" },
  { key: "industry", label: "Industry" },
  { key: "business_category", label: "Business category" },
  { key: "description", label: "Description" },
  { key: "registration_number", label: "Registration number" },
  { key: "registration_jurisdiction", label: "Registration jurisdiction" },
  { key: "lei", label: "LEI (20 characters)" },
  { key: "business_status", label: "Business status" },
  { key: "source_name", label: "Source name" },
  { key: "source_record_id", label: "Source record ID" },
  { key: "source_url", label: "Source URL" },
  { key: "source_collected_at", label: "Source collected date" },
];

export const SOURCE_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "official_api", label: "Official API" },
  { value: "licensed_provider", label: "Licensed commercial provider" },
  { value: "approved_public_directory", label: "Approved public directory (licence required)" },
  { value: "customer_integration", label: "Approved partner integration" },
  { value: "customer_import", label: "Manual / file upload" },
  { value: "manual", label: "Manual research (permitted sources only)" },
  { value: "other", label: "Other approved source" },
];

export const LICENCE_STATUS_OPTIONS = [
  { value: "pending_review", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "restricted", label: "Restricted" },
  { value: "disabled", label: "Disabled" },
];
export const SYNC_FREQUENCY_OPTIONS = [
  { value: "manual", label: "Manual only" },
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
];

export const RECORD_STATUS_OPTIONS = [
  "new",
  "active",
  "needs_review",
  "possible_duplicate",
  "excluded",
  "invalid",
];

export const QUALITY_STATUS_OPTIONS = [
  "unverified",
  "incomplete",
  "verified",
  "needs_review",
  "invalid",
];

export const FRESHNESS_STATUS_OPTIONS = ["fresh", "stale", "unknown"];

export function statusTone(
  status: string | null | undefined
): "green" | "amber" | "red" | "indigo" | "slate" {
  const value = (status ?? "").toLowerCase();
  if (
    ["approved", "completed", "active", "verified", "fresh", "succeeded", "success"].includes(value)
  ) {
    return "green";
  }
  if (
    ["needs_review", "possible_duplicate", "pending_review", "paused", "stale", "queued", "validated", "importing", "validating"].includes(value)
  ) {
    return "amber";
  }
  if (["failed", "rejected", "excluded", "invalid", "expired", "withdrawn", "unavailable", "restricted", "disabled"].includes(value)) {
    return "red";
  }
  if (["new", "uploaded", "manual"].includes(value)) return "indigo";
  return "slate";
}

export function formatBytes(value: number | null | undefined): string {
  if (!value) return "0 B";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function sourceGovernanceWarning(source: BusinessDataSource): string | null {
  if (source.licence_status !== "approved") {
    return "Licence is not approved. Records from this source cannot be used for prospecting until review is complete.";
  }
  if (!source.commercial_use_allowed) {
    return "Commercial use is not permitted. Records stay non-prospecting and sync cannot be enabled.";
  }
  if (source.sync_enabled && !source.connector_key) {
    return "Synchronisation is enabled in configuration, but no approved connector is mapped. Manual file import remains available.";
  }
  return null;
}

export function recordLocation(record: BusinessRecord): string {
  return [record.city, record.region, record.country].filter(Boolean).join(", ") || "Location not supplied";
}

export function importProgress(batch: ImportBatch): number {
  if (batch.status === "completed") return 100;
  if (!batch.total_rows) return batch.status === "validated" ? 100 : 0;
  return Math.min(100, Math.round((batch.processed_rows / batch.total_rows) * 100));
}

export function syncTone(
  run: BusinessSourceSyncRun
): "green" | "amber" | "red" | "indigo" | "slate" {
  return statusTone(run.status);
}

