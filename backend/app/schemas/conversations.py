from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import (
    ConversationAssociationStatus,
    ConversationMessageAssociationStatus,
    ConversationMessageDirection,
    ConversationStatus,
    DeliveryAttemptStatus,
    ReplyClassificationCategory,
    ReplyClassificationSource,
)


class ConversationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    contact_id: UUID | None
    organisation_id: UUID | None
    campaign_id: UUID | None
    campaign_recipient_id: UUID | None
    mailbox_account_id: UUID | None
    subject: str
    participants: list[str]
    status: ConversationStatus
    association_status: ConversationAssociationStatus
    needs_review: bool
    association_notes: str | None
    last_message_at: datetime | None
    last_inbound_at: datetime | None
    last_outbound_at: datetime | None
    created_at: datetime
    updated_at: datetime
    contact_name: str | None = None
    campaign_name: str | None = None
    organisation_name: str | None = None
    primary_participant: str | None = None


class ConversationMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    conversation_id: UUID
    direction: ConversationMessageDirection
    inbound_message_id: UUID | None
    delivery_attempt_id: UUID | None
    message_id_header: str | None
    original_message_id: str | None
    occurred_at: datetime
    association_status: ConversationMessageAssociationStatus
    notes: str | None
    created_at: datetime

    subject: str | None = None
    body_text: str | None = None
    from_email: str | None = None
    from_name: str | None = None
    to_emails: list[str] = Field(default_factory=list)
    cc_emails: list[str] = Field(default_factory=list)
    timestamp: datetime | None = None
    source_status: str | None = None
    content_unavailable: bool = False

    delivery_status: DeliveryAttemptStatus | None = None
    delivery_failure_category: str | None = None
    delivery_failure_message: str | None = None
    delivery_evidence: str | None = None
    delivery_label: str | None = None
    campaign_id: UUID | None = None
    campaign_recipient_id: UUID | None = None
    smtp_message_id: str | None = None


class ReplyClassificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    conversation_id: UUID
    inbound_message_id: UUID | None
    category: ReplyClassificationCategory
    source: ReplyClassificationSource
    confidence: float | None
    notes: str | None
    reviewer_membership_id: UUID | None
    classified_at: datetime
    created_at: datetime
    updated_at: datetime


class AuditEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID | None
    event_type: str
    actor_user_id: UUID | None
    target_type: str | None
    target_id: str | None
    event_data: dict[str, Any] | None
    created_at: datetime


class ConversationStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ConversationStatus


class ConversationReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    note: str | None = Field(default=None, max_length=1000)


class ConversationAssociationResolveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contact_id: UUID | None = None
    campaign_id: UUID | None = None
    campaign_recipient_id: UUID | None = None
    note: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def at_least_one_association_field(self) -> "ConversationAssociationResolveRequest":
        fields = {"contact_id", "campaign_id", "campaign_recipient_id"}
        if not fields.intersection(self.model_fields_set):
            raise ValueError(
                "At least one of contact_id, campaign_id or campaign_recipient_id is required"
            )
        return self


class ReplyClassificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ReplyClassificationCategory
    inbound_message_id: UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)


class NoContactRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notes: str | None = Field(default=None, max_length=1000)
