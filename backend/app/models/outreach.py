import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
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
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    CampaignApprovalStatus,
    CampaignChannel,
    CampaignMessageFormat,
    CampaignMessageStatus,
    CampaignRecipientStatus,
    CampaignStatus,
    EmailVerificationStatus,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.intelligence import Contact
    from app.models.lead import WorkspaceLead
    from app.models.sender_account import SenderAccount
    from app.models.workspace import Workspace, WorkspaceMembership


class OutreachCampaign(Base):
    """A workspace-owned outreach preparation record.

    This batch stores preparation and approval state only. It does not represent
    a sending worker, SMTP configuration or delivery execution.
    """

    __tablename__ = "outreach_campaigns"
    __table_args__ = (
        CheckConstraint("name <> ''", name="name_not_empty"),
        CheckConstraint("revision >= 1", name="revision_positive"),
        Index(
            "ix_outreach_campaigns_workspace_status",
            "workspace_id",
            "status",
        ),
        Index(
            "ix_outreach_campaigns_workspace_created",
            "workspace_id",
            "created_at",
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
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[CampaignStatus] = mapped_column(
        Enum(
            CampaignStatus,
            name="campaign_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=CampaignStatus.DRAFT,
        server_default=CampaignStatus.DRAFT.value,
    )
    channel: Mapped[CampaignChannel] = mapped_column(
        Enum(
            CampaignChannel,
            name="campaign_channel",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=CampaignChannel.EMAIL,
        server_default=CampaignChannel.EMAIL.value,
    )
    revision: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    paused_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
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
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    updated_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[updated_by_membership_id]
    )
    sender_account: Mapped["SenderAccount | None"] = relationship()
    recipients: Mapped[list["CampaignRecipient"]] = relationship(
        back_populates="campaign",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    message_drafts: Mapped[list["CampaignMessageDraft"]] = relationship(
        back_populates="campaign",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    approvals: Mapped[list["CampaignApproval"]] = relationship(
        back_populates="campaign",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class CampaignRecipient(Base):
    __tablename__ = "campaign_recipients"
    __table_args__ = (
        CheckConstraint(
            "normalized_email <> ''",
            name="normalized_email_not_empty",
        ),
        UniqueConstraint(
            "campaign_id",
            "normalized_email",
            name="uq_campaign_recipients_campaign_email",
        ),
        UniqueConstraint(
            "campaign_id",
            "contact_id",
            name="uq_campaign_recipients_campaign_contact",
        ),
        Index(
            "ix_campaign_recipients_campaign_status",
            "campaign_id",
            "status",
        ),
        Index(
            "ix_campaign_recipients_workspace_status",
            "workspace_id",
            "status",
        ),
        Index("ix_campaign_recipients_contact_id", "contact_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("outreach_campaigns.id", ondelete="CASCADE"),
        nullable=False,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
    )
    contact_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    workspace_lead_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_leads.id", ondelete="SET NULL"),
        nullable=True,
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    normalized_email: Mapped[str] = mapped_column(String(320), nullable=False)
    recipient_name: Mapped[str] = mapped_column(String(300), nullable=False)
    organisation_name: Mapped[str | None] = mapped_column(
        String(300),
        nullable=True,
    )
    email_verification_status: Mapped[EmailVerificationStatus] = mapped_column(
        Enum(
            EmailVerificationStatus,
            name="email_verification_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=EmailVerificationStatus.UNKNOWN,
        server_default=EmailVerificationStatus.UNKNOWN.value,
    )
    consent_status: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="not_recorded",
        server_default="not_recorded",
    )
    status: Mapped[CampaignRecipientStatus] = mapped_column(
        Enum(
            CampaignRecipientStatus,
            name="campaign_recipient_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=CampaignRecipientStatus.PENDING_REVIEW,
        server_default=CampaignRecipientStatus.PENDING_REVIEW.value,
    )
    exclusion_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    follow_up_blocked: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    follow_up_block_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    follow_up_blocked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_reply_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    eligibility_notes: Mapped[list[str]] = mapped_column(
        ARRAY(String(300)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    added_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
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

    campaign: Mapped["OutreachCampaign"] = relationship(back_populates="recipients")
    contact: Mapped["Contact"] = relationship()
    workspace_lead: Mapped["WorkspaceLead | None"] = relationship()
    added_by_membership: Mapped["WorkspaceMembership | None"] = relationship()
    message_draft: Mapped["CampaignMessageDraft | None"] = relationship(
        back_populates="recipient",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class CampaignMessageDraft(Base):
    __tablename__ = "campaign_message_drafts"
    __table_args__ = (
        UniqueConstraint(
            "recipient_id",
            name="uq_campaign_message_drafts_recipient_id",
        ),
        Index(
            "ix_campaign_message_drafts_campaign_id",
            "campaign_id",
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
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("outreach_campaigns.id", ondelete="CASCADE"),
        nullable=False,
    )
    recipient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_recipients.id", ondelete="CASCADE"),
        nullable=False,
    )
    subject: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    body_format: Mapped[CampaignMessageFormat] = mapped_column(
        Enum(
            CampaignMessageFormat,
            name="campaign_message_format",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=CampaignMessageFormat.PLAIN_TEXT,
        server_default=CampaignMessageFormat.PLAIN_TEXT.value,
    )
    status: Mapped[CampaignMessageStatus] = mapped_column(
        Enum(
            CampaignMessageStatus,
            name="campaign_message_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=CampaignMessageStatus.DRAFT,
        server_default=CampaignMessageStatus.DRAFT.value,
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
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

    campaign: Mapped["OutreachCampaign"] = relationship(
        back_populates="message_drafts"
    )
    recipient: Mapped["CampaignRecipient"] = relationship(
        back_populates="message_draft"
    )
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    updated_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[updated_by_membership_id]
    )


class CampaignApproval(Base):
    __tablename__ = "campaign_approvals"
    __table_args__ = (
        CheckConstraint(
            "campaign_revision >= 1",
            name="campaign_revision_positive",
        ),
        Index(
            "ix_campaign_approvals_campaign_created",
            "campaign_id",
            "created_at",
        ),
        Index(
            "ix_campaign_approvals_campaign_revision",
            "campaign_id",
            "campaign_revision",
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
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("outreach_campaigns.id", ondelete="CASCADE"),
        nullable=False,
    )
    campaign_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    approver_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[CampaignApprovalStatus] = mapped_column(
        Enum(
            CampaignApprovalStatus,
            name="campaign_approval_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
    )
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    invalidated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    campaign: Mapped["OutreachCampaign"] = relationship(back_populates="approvals")
    approver_membership: Mapped["WorkspaceMembership | None"] = relationship()
    sender_account: Mapped["SenderAccount | None"] = relationship()


class ContactSuppression(Base):
    __tablename__ = "contact_suppressions"
    __table_args__ = (
        CheckConstraint(
            "normalized_email <> ''",
            name="normalized_email_not_empty",
        ),
        UniqueConstraint(
            "workspace_id",
            "normalized_email",
            name="uq_contact_suppressions_workspace_email",
        ),
        Index(
            "ix_contact_suppressions_workspace_created",
            "workspace_id",
            "created_at",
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
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="SET NULL"),
        nullable=True,
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    normalized_email: Mapped[str] = mapped_column(String(320), nullable=False)
    reason: Mapped[str] = mapped_column(String(300), nullable=False)
    source: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        default="manual",
        server_default="manual",
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    contact: Mapped["Contact | None"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship()
