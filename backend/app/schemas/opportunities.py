import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import OpportunityStage, OpportunityStatus


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class OpportunityCreate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=5000)
    workspace_lead_id: uuid.UUID | None = None
    organisation_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    source_conversation_id: uuid.UUID | None = None
    estimated_value: Decimal | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    stage: OpportunityStage = OpportunityStage.DISCOVERY
    owner_membership_id: uuid.UUID | None = None
    confirm_qualified: bool = False
    qualification_reason: str | None = Field(default=None, max_length=2000)
    allow_duplicate: bool = False

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Opportunity title cannot be blank")
        return stripped

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("Currency must be a 3-letter ISO code")
        return cleaned

    @field_validator("description", "qualification_reason")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class OpportunityUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=5000)
    organisation_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    estimated_value: Decimal | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    owner_membership_id: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Opportunity title cannot be blank")
        return stripped

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("Currency must be a 3-letter ISO code")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class OpportunityStageChange(BaseModel):
    stage: OpportunityStage
    reason: str | None = Field(default=None, max_length=2000)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class OpportunityQualifyRequest(BaseModel):
    qualification_reason: str = Field(min_length=3, max_length=2000)

    @field_validator("qualification_reason")
    @classmethod
    def validate_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Qualification reason is required")
        return stripped


class OpportunityCloseRequest(BaseModel):
    outcome_reason: str = Field(min_length=3, max_length=2000)

    @field_validator("outcome_reason")
    @classmethod
    def validate_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Outcome reason is required")
        return stripped


class OpportunityReopenRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=2000)
    stage: OpportunityStage = OpportunityStage.NEEDS_ASSESSMENT

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 3:
            raise ValueError("Reopen reason is required")
        return stripped


class OpportunityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_lead_id: uuid.UUID | None
    organisation_id: uuid.UUID | None
    contact_id: uuid.UUID | None
    source_conversation_id: uuid.UUID | None
    title: str
    description: str | None
    qualification_reason: str | None
    outcome_reason: str | None
    estimated_value: Decimal | None
    currency: str | None
    status: OpportunityStatus
    stage: OpportunityStage
    owner_membership_id: uuid.UUID | None
    created_by_membership_id: uuid.UUID | None
    confirmed_by_membership_id: uuid.UUID | None
    closed_by_membership_id: uuid.UUID | None
    qualified_at: datetime | None
    won_at: datetime | None
    lost_at: datetime | None
    closed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class OpportunityHistoryEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    workspace_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    event_type: str
    target_type: str | None
    target_id: str | None
    event_data: dict[str, Any] | None
    created_at: datetime
