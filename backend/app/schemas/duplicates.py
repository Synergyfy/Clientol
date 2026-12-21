from uuid import UUID

from pydantic import BaseModel, Field


class DuplicateCandidateResponse(BaseModel):
    organisation_id: UUID
    name: str
    country: str | None = None
    city: str | None = None
    registration_number: str | None = None
    registration_jurisdiction: str | None = None
    website_url: str | None = None
    match_basis: list[str] = Field(default_factory=list)
    confidence: str
    reason: str
    existing_lead_id: UUID | None = None


class OrganisationDuplicateReviewResponse(BaseModel):
    organisation_id: UUID
    name: str
    candidates: list[DuplicateCandidateResponse] = Field(default_factory=list)
