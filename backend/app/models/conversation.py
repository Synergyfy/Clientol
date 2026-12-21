import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    ARRAY,
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    ConversationAssociationStatus,
    ConversationMessageAssociationStatus,
    ConversationMessageDirection,
    ConversationStatus,
    ReplyClassificationCategory,
    ReplyClassificationSource,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.delivery import DeliveryAttempt
    from app.models.intelligence import Contact, Organisation
    from app.models.mailbox import InboundMessage, MailboxAccount
    from app.models.outreach import CampaignRecipient, OutreachCampaign
    from app.models.workspace import Workspace, WorkspaceMembership


class Conversation(Base):
    """Workspace-scoped grouping of inbound and outbound email evidence.

    Message content is not duplicated here. Conversation rows hold only the
    associations and workflow state needed to present existing evidence.
    """

    __tablename__ = "conversations"
    __table_args__ = (
        Index(
            "ix_conversations_workspace_status_last_message",
            "workspace_id",
            "status",
            "last_message_at",
        ),
        Index("ix_conversations_workspace_contact", "workspace_id", "contact_id"),
        Index("ix_conversations_workspace_campaign", "workspace_id", "campaign_id"),
        Index("ix_conversations_workspace_review", "workspace_id", "needs_review"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="SET NULL"),
        nullable=True,
    )
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="SET NULL"),
        nullable=True,
    )
    campaign_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("outreach_campaigns.id", ondelete="SET NULL"),
        nullable=True,
    )
    campaign_recipient_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_recipients.id", ondelete="SET NULL"),
        nullable=True,
    )
    mailbox_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("mailbox_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    subject: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    participants: Mapped[list[str]] = mapped_column(
        ARRAY(String(320)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    status: Mapped[ConversationStatus] = mapped_column(
        Enum(
            ConversationStatus,
            name="conversation_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ConversationStatus.OPEN,
        server_default=ConversationStatus.OPEN.value,
    )
    association_status: Mapped[ConversationAssociationStatus] = mapped_column(
        Enum(
            ConversationAssociationStatus,
            name="conversation_association_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ConversationAssociationStatus.UNMATCHED,
        server_default=ConversationAssociationStatus.UNMATCHED.value,
    )
    needs_review: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=func.false(),
    )
    association_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_message_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_inbound_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_outbound_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    workspace: Mapped["Workspace"] = relationship()
    contact: Mapped["Contact | None"] = relationship()
    organisation: Mapped["Organisation | None"] = relationship()
    campaign: Mapped["OutreachCampaign | None"] = relationship()
    campaign_recipient: Mapped["CampaignRecipient | None"] = relationship()
    mailbox_account: Mapped["MailboxAccount | None"] = relationship()
    messages: Mapped[list["ConversationMessage"]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class ConversationMessage(Base):
    """A non-duplicating link between a conversation and source evidence."""

    __tablename__ = "conversation_messages"
    __table_args__ = (
        UniqueConstraint(
            "inbound_message_id",
            name="uq_conversation_messages_inbound_message_id",
        ),
        UniqueConstraint(
            "delivery_attempt_id",
            name="uq_conversation_messages_delivery_attempt_id",
        ),
        Index(
            "ix_conversation_messages_conversation_occurred",
            "conversation_id",
            "occurred_at",
        ),
        Index(
            "ix_conversation_messages_workspace_direction",
            "workspace_id",
            "direction",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
    )
    direction: Mapped[ConversationMessageDirection] = mapped_column(
        Enum(
            ConversationMessageDirection,
            name="conversation_message_direction",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=10,
        ),
        nullable=False,
    )
    inbound_message_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("inbound_messages.id", ondelete="SET NULL"),
        nullable=True,
    )
    delivery_attempt_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("delivery_attempts.id", ondelete="SET NULL"),
        nullable=True,
    )
    message_id_header: Mapped[str | None] = mapped_column(String(500), nullable=True)
    original_message_id: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    association_status: Mapped[ConversationMessageAssociationStatus] = mapped_column(
        Enum(
            ConversationMessageAssociationStatus,
            name="conversation_message_association_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ConversationMessageAssociationStatus.LINKED,
        server_default=ConversationMessageAssociationStatus.LINKED.value,
    )
    notes: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    conversation: Mapped["Conversation"] = relationship(back_populates="messages")
    inbound_message: Mapped["InboundMessage | None"] = relationship()
    delivery_attempt: Mapped["DeliveryAttempt | None"] = relationship()


class ReplyClassification(Base):
    """A reviewable, evidence-backed classification of a conversation reply."""

    __tablename__ = "reply_classifications"
    __table_args__ = (
        UniqueConstraint(
            "conversation_id",
            "inbound_message_id",
            name="uq_reply_classifications_conversation_message",
        ),
        Index(
            "ix_reply_classifications_workspace_conversation",
            "workspace_id",
            "conversation_id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
    )
    inbound_message_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("inbound_messages.id", ondelete="SET NULL"),
        nullable=True,
    )
    category: Mapped[ReplyClassificationCategory] = mapped_column(
        Enum(
            ReplyClassificationCategory,
            name="reply_classification_category",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
    )
    source: Mapped[ReplyClassificationSource] = mapped_column(
        Enum(
            ReplyClassificationSource,
            name="reply_classification_source",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ReplyClassificationSource.MANUAL,
        server_default=ReplyClassificationSource.MANUAL.value,
    )
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewer_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    classified_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    conversation: Mapped["Conversation"] = relationship()
    inbound_message: Mapped["InboundMessage | None"] = relationship()
    reviewer_membership: Mapped["WorkspaceMembership | None"] = relationship()
