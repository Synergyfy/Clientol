import type { DiscoveryCompanyResult } from "./discovery-types";

export function prospectReviewHref(result: DiscoveryCompanyResult): string {
  const params = new URLSearchParams();
  params.set("source_id", result.source_id);
  params.set("source_record_id", result.source_record_id);
  params.set("company_name", result.legal_name);
  if (result.country) params.set("country", result.country);
  if (result.lei) params.set("lei", result.lei);
  if (result.registration_number) {
    params.set("registration_number", result.registration_number);
  }
  if (result.jurisdiction) params.set("jurisdiction", result.jurisdiction);
  return `/contact-intelligence?${params.toString()}`;
}

export function leadDetailHref(leadId: string | null | undefined): string {
  if (!leadId) return "/leads";
  return `/leads?lead=${encodeURIComponent(leadId)}`;
}
