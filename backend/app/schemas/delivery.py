from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    CampaignExecutionStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
)


class DeliverySettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    emergency_stop: bool
    max_per_sender_per_hour: int
    max_per_campaign_per_hour: int
    quiet_hours_start: int | None
    quiet_hours_end: int | None
    quiet_hours_timezone: str
    created_at: datetime
    updated_at: datetime


class DeliverySettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    emergency_stop: bool | None = None
    max_per_sender_per_hour: int | None = Field(default=None, ge=1, le=1000)
    max_per_campaign_per_hour: int | None = Field(default=None, ge=1, le=5000)
    quiet_hours_start: int | None = Field(default=None, ge=0, le=23)
    quiet_hours_end: int | None = Field(default=None, ge=0, le=23)
    quiet_hours_timezone: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def at_least_one_field(self) -> "DeliverySettingsUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one delivery setting is required")
        if self.quiet_hours_timezone is not None and not self.quiet_hours_timezone.strip():
            raise ValueError("Quiet-hours timezone cannot be blank")
        return self


class DeliveryAttemptResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    campaign_id: UUID
    campaign_execution_id: UUID
    campaign_recipient_id: UUID
    campaign_revision: int
    sender_account_id: UUID | None
    idempotency_key: str
    status: DeliveryAttemptStatus
    attempt_number: int
    started_at: datetime | None
    completed_at: datetime | None
    next_retry_at: datetime | None
    response_category: str | None
    smtp_message_id: str | None
    message_id_header: str | None
    failure_category: DeliveryFailureCategory | None
    failure_message: str | None
    created_at: datetime
    updated_at: datetime
    recipient_name: str | None = None
    recipient_email: str | None = None


class CampaignExecutionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    campaign_id: UUID
    campaign_revision: int
    sender_account_id: UUID | None
    status: CampaignExecutionStatus
    requested_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    paused_at: datetime | None
    cancelled_at: datetime | None
    actor_membership_id: UUID | None
    recipient_count: int
    pending_count: int
    accepted_count: int
    failed_count: int
    blocked_count: int
    uncertain_count: int
    failure_category: DeliveryFailureCategory | None
    failure_message: str | None
    created_at: datetime
    updated_at: datetime


class DeliveryProcessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int | None = Field(default=None, ge=1, le=100)


class DeliveryProcessResponse(CampaignExecutionResponse):
    processed_count: int = 0


class DeliveryRecoveryResponse(BaseModel):
    recovered_count: int
    message: str
