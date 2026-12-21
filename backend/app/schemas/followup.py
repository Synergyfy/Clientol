from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import (
    CampaignMessageFormat,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    FollowUpProgressionStatus,
    FollowUpRunStatus,
)


class FollowUpStepUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    position: int | None = Field(default=None, ge=1)
    delay_seconds: int = Field(ge=1, le=31_536_000)
    subject_template: str = Field(min_length=1, max_length=500)
    body_template: str = Field(min_length=1, max_length=50_000)
    body_format: CampaignMessageFormat = CampaignMessageFormat.PLAIN_TEXT

    @field_validator("subject_template", "body_template")
    @classmethod
    def clean_template(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Follow-up templates cannot be blank")
        return cleaned


class FollowUpSequenceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    steps: list[FollowUpStepUpsert] = Field(
        default_factory=list,
        max_length=10,
    )


class FollowUpStepResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    campaign_id: UUID
    position: int
    delay_seconds: int
    subject_template: str
    body_template: str
    body_format: CampaignMessageFormat
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime


class FollowUpSequenceResponse(BaseModel):
    campaign_id: UUID
    revision: int
    max_steps: int
    min_delay_seconds: int
    max_delay_seconds: int
    steps: list[FollowUpStepResponse] = Field(default_factory=list)


class FollowUpRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    campaign_id: UUID
    campaign_execution_id: UUID
    campaign_recipient_id: UUID
    progression_id: UUID
    sequence_step_id: UUID
    step_position: int
    status: FollowUpRunStatus
    scheduled_at: datetime
    due_at: datetime
    completed_at: datetime | None
    reason: str | None
    delivery_attempt_id: UUID | None = None
    delivery_attempt_status: DeliveryAttemptStatus | None = None
    failure_category: DeliveryFailureCategory | None = None
    failure_message: str | None = None


class FollowUpProgressResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    campaign_id: UUID
    campaign_execution_id: UUID
    campaign_recipient_id: UUID
    recipient_name: str | None = None
    recipient_email: str | None = None
    status: FollowUpProgressionStatus
    next_step_position: int | None
    reason: str | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    runs: list[FollowUpRunResponse] = Field(default_factory=list)
