export type AssessmentCriterionStatus =
  | "match"
  | "mismatch"
  | "unknown"
  | "unsupported";
export type IcpFit =
  | "not_configured"
  | "mismatch"
  | "limited_match"
  | "insufficient_evidence";
export type EvidenceCompleteness =
  | "sufficient"
  | "partial"
  | "insufficient"
  | "unknown";
export type IdentityConfidence = "high" | "medium" | "low" | "unknown";
export type SourceFreshness = "current" | "aging" | "stale" | "unknown";
export type AssessmentRecommendation =
  | "configure_icp"
  | "review_duplicate"
  | "review_mismatch"
  | "verify_identity"
  | "verify_operational_location"
  | "collect_more_evidence"
  | "already_lead";

export interface AssessmentEvidence {
  source_name: string | null;
  source_record_id: string | null;
  source_url: string | null;
  retrieved_at: string | null;
  source_updated_at: string | null;
  confidence: string;
  basis: string | null;
}

export interface AssessmentCriterion {
  key: string;
  label: string;
  expected: string | null;
  observed: string | null;
  status: AssessmentCriterionStatus;
  evidence: AssessmentEvidence | null;
  evidence_backed: boolean;
  explanation: string;
}

export interface IcpAssessment {
  icp_id: string | null;
  icp_name: string | null;
  criteria: AssessmentCriterion[];
  matched_count: number;
  mismatched_count: number;
  unknown_count: number;
  unsupported_count: number;
  icp_fit: IcpFit;
  identity_confidence: IdentityConfidence;
  identity_basis: string;
  evidence_completeness: EvidenceCompleteness;
  evidence_basis: string;
  source_freshness: SourceFreshness;
  source_freshness_basis: string;
  buying_intent: "unknown";
  buying_intent_reason: string;
  recommendation: AssessmentRecommendation;
  recommendation_reason: string;
  summary: string;
  assessed_at: string;
}

export interface LeadAssessmentResponse {
  lead_id: string;
  icp_id: string | null;
  icp_name: string | null;
  assessment: IcpAssessment;
}

export function fitLabel(fit: IcpFit): string {
  switch (fit) {
    case "limited_match":
      return "Limited match";
    case "mismatch":
      return "Mismatch";
    case "insufficient_evidence":
      return "Insufficient evidence";
    case "not_configured":
      return "ICP not configured";
  }
}

export function fitTone(fit: IcpFit): string {
  switch (fit) {
    case "limited_match":
      return "bg-secondary-container text-on-secondary-container";
    case "mismatch":
      return "bg-error-container/40 text-error";
    case "insufficient_evidence":
      return "bg-surface-container-high text-on-surface-variant";
    case "not_configured":
      return "bg-tertiary-container/40 text-on-tertiary-container";
  }
}

export function criterionTone(status: AssessmentCriterionStatus): string {
  switch (status) {
    case "match":
      return "bg-secondary-container text-on-secondary-container";
    case "mismatch":
      return "bg-error-container/40 text-error";
    case "unknown":
      return "bg-tertiary-container/40 text-on-tertiary-container";
    case "unsupported":
      return "bg-surface-container-high text-on-surface-variant";
  }
}

export function recommendationLabel(
  recommendation: AssessmentRecommendation
): string {
  switch (recommendation) {
    case "configure_icp":
      return "Configure a primary ICP";
    case "review_duplicate":
      return "Review possible duplicate";
    case "review_mismatch":
      return "Review the mismatch before pursuing";
    case "verify_identity":
      return "Verify legal-entity identity";
    case "verify_operational_location":
      return "Verify operational location and size";
    case "collect_more_evidence":
      return "Collect more evidence";
    case "already_lead":
      return "Existing workspace lead";
  }
}
