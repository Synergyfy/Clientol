from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    CampaignApprovalStatus,
    CampaignChannel,
    CampaignMessageFormat,
    CampaignMessageStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    EmailVerificationStatus,
)


class CampaignCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("name", "description")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("name")
    @classmethod
    def name_required(cls, value: str | None) -> str:
        if not value:
            raise ValueError("Campaign name is required")
        return value


class CampaignUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)

    @field_validator("name", "description")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def at_least_one_field(self) -> "CampaignUpdate":
        if self.name is None and self.description is None:
            raise ValueError("At least one campaign field is required")
        return self


class CampaignApprovalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    campaign_revision: int
    sender_account_id: UUID | None
    approver_membership_id: UUID | None
    status: CampaignApprovalStatus
    comment: str | None
    decided_at: datetime
    invalidated_at: datetime | None
    created_at: datetime


class CampaignResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    name: str
    description: str | None
    status: CampaignStatus
    channel: CampaignChannel
    revision: int
    sender_account_id: UUID | None
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    submitted_at: datetime | None
    approved_at: datetime | None
    paused_at: datetime | None
    cancelled_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class CampaignDetailResponse(CampaignResponse):
    recipient_count: int = 0
    approved_recipient_count: int = 0
    pending_recipient_count: int = 0
    excluded_recipient_count: int = 0
    message_draft_count: int = 0
    latest_approval: CampaignApprovalResponse | None = None


class CampaignSenderAssignment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sender_account_id: UUID


class RecipientCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contact_id: UUID
    workspace_lead_id: UUID | None = None


class RecipientReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "excluded"]
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def exclusion_reason_required(self) -> "RecipientReview":
        if self.status == "excluded" and not self.reason:
            raise ValueError("An exclusion reason is required")
        return self


class RecipientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    workspace_id: UUID
    contact_id: UUID
    workspace_lead_id: UUID | None
    email: str
    recipient_name: str
    organisation_name: str | None
    email_verification_status: EmailVerificationStatus
    consent_status: str
    status: CampaignRecipientStatus
    exclusion_reason: str | None
    follow_up_blocked: bool = False
    follow_up_block_reason: str | None = None
    follow_up_blocked_at: datetime | None = None
    last_reply_at: datetime | None = None
    eligibility_notes: list[str]
    added_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime


class RecipientEligibilityResponse(BaseModel):
    contact_id: UUID
    email: str | None
    email_verification_status: EmailVerificationStatus
    consent_status: str = "not_recorded"
    eligible: bool
    status: CampaignRecipientStatus
    reasons: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    suppressed: bool = False
    suppression_reason: str | None = None


class MessageDraftUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: str = Field(default="", max_length=500)
    body: str = Field(default="", max_length=50_000)
    body_format: CampaignMessageFormat = CampaignMessageFormat.PLAIN_TEXT
    status: CampaignMessageStatus = CampaignMessageStatus.DRAFT

    @field_validator("subject", "body")
    @classmethod
    def clean_content(cls, value: str) -> str:
        return value.strip()


class MessageDraftResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    campaign_id: UUID
    recipient_id: UUID
    workspace_id: UUID
    subject: str
    body: str
    body_format: CampaignMessageFormat
    status: CampaignMessageStatus
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime


class CampaignApprovalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class SuppressionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=320)
    reason: str = Field(min_length=1, max_length=300)
    contact_id: UUID | None = None

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A suppression reason is required")
        return cleaned


class SuppressionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    contact_id: UUID | None
    email: str
    normalized_email: str
    reason: str
    source: str
    created_by_membership_id: UUID | None
    created_at: datetime
