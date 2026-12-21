from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

CriterionStatus = Literal["match", "mismatch", "unknown", "unsupported"]
IcpFit = Literal[
    "not_configured",
    "mismatch",
    "limited_match",
    "insufficient_evidence",
]
EvidenceCompleteness = Literal[
    "sufficient",
    "partial",
    "insufficient",
    "unknown",
]
IdentityConfidence = Literal["high", "medium", "low", "unknown"]
SourceFreshness = Literal["current", "aging", "stale", "unknown"]
BuyingIntent = Literal["unknown"]
Recommendation = Literal[
    "configure_icp",
    "review_duplicate",
    "review_mismatch",
    "verify_identity",
    "verify_operational_location",
    "collect_more_evidence",
    "already_lead",
]


class AssessmentEvidence(BaseModel):
    source_name: str | None = None
    source_record_id: str | None = None
    source_url: str | None = None
    retrieved_at: datetime | None = None
    source_updated_at: datetime | None = None
    confidence: str = "unknown"
    basis: str | None = None


class AssessmentCriterion(BaseModel):
    key: str
    label: str
    expected: str | None = None
    observed: str | None = None
    status: CriterionStatus
    evidence: AssessmentEvidence | None = None
    evidence_backed: bool = False
    explanation: str


class IcpAssessment(BaseModel):
    icp_id: UUID | None = None
    icp_name: str | None = None
    criteria: list[AssessmentCriterion] = Field(default_factory=list)
    matched_count: int = 0
    mismatched_count: int = 0
    unknown_count: int = 0
    unsupported_count: int = 0
    icp_fit: IcpFit
    identity_confidence: IdentityConfidence
    identity_basis: str
    evidence_completeness: EvidenceCompleteness
    evidence_basis: str
    source_freshness: SourceFreshness
    source_freshness_basis: str
    buying_intent: BuyingIntent = "unknown"
    buying_intent_reason: str
    recommendation: Recommendation
    recommendation_reason: str
    summary: str
    assessed_at: datetime


class LeadAssessmentResponse(BaseModel):
    lead_id: UUID
    icp_id: UUID | None = None
    icp_name: str | None = None
    assessment: IcpAssessment
