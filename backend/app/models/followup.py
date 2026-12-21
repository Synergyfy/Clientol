import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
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
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    CampaignMessageFormat,
    FollowUpProgressionStatus,
    FollowUpRunStatus,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.outreach import CampaignRecipient, OutreachCampaign
    from app.models.workspace import WorkspaceMembership


class CampaignFollowUpStep(Base):
    """One ordered, delayed step in a campaign's finite follow-up sequence.

    Steps belong to a campaign revision. Changing them is a material campaign
    change and invalidates any current approval.
    """

    __tablename__ = "campaign_follow_up_steps"
    __table_args__ = (
        UniqueConstraint(
            "campaign_id",
            "position",
            name="uq_campaign_follow_up_steps_campaign_position",
        ),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint("delay_seconds >= 1", name="delay_positive"),
        Index(
            "ix_campaign_follow_up_steps_workspace_campaign",
            "workspace_id",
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
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    delay_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    subject_template: Mapped[str] = mapped_column(String(500), nullable=False)
    body_template: Mapped[str] = mapped_column(Text, nullable=False)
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

    campaign: Mapped["OutreachCampaign"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    updated_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[updated_by_membership_id]
    )


class CampaignFollowUpProgression(Base):
    """Durable per-recipient progression through a finite sequence."""

    __tablename__ = "campaign_follow_up_progressions"
    __table_args__ = (
        UniqueConstraint(
            "campaign_execution_id",
            "campaign_recipient_id",
            name="uq_campaign_follow_up_progressions_execution_recipient",
        ),
        Index(
            "ix_campaign_follow_up_progressions_workspace_campaign",
            "workspace_id",
            "campaign_id",
        ),
        Index(
            "ix_campaign_follow_up_progressions_workspace_status",
            "workspace_id",
            "status",
        ),
        Index(
            "ix_campaign_follow_up_progressions_recipient",
            "campaign_recipient_id",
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
    campaign_execution_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_executions.id", ondelete="CASCADE"),
        nullable=False,
    )
    campaign_recipient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_recipients.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[FollowUpProgressionStatus] = mapped_column(
        Enum(
            FollowUpProgressionStatus,
            name="follow_up_progression_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=FollowUpProgressionStatus.PENDING,
        server_default=FollowUpProgressionStatus.PENDING.value,
    )
    next_step_position: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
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

    recipient: Mapped["CampaignRecipient"] = relationship()
    runs: Mapped[list["CampaignFollowUpRun"]] = relationship(
        back_populates="progression",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class CampaignFollowUpRun(Base):
    """One durable follow-up step execution for a recipient.

    A run exists only when the preceding step (or the initial campaign message)
    has been accepted. It is paired with exactly one DeliveryAttempt row so all
    SMTP and retry semantics remain shared with the existing delivery engine.
    """

    __tablename__ = "campaign_follow_up_runs"
    __table_args__ = (
        UniqueConstraint(
            "progression_id",
            "step_position",
            name="uq_campaign_follow_up_runs_progression_position",
        ),
        UniqueConstraint(
            "campaign_execution_id",
            "campaign_recipient_id",
            "step_position",
            name="uq_campaign_follow_up_runs_execution_recipient_position",
        ),
        CheckConstraint("step_position >= 1", name="step_position_positive"),
        Index(
            "ix_campaign_follow_up_runs_workspace_campaign",
            "workspace_id",
            "campaign_id",
        ),
        Index(
            "ix_campaign_follow_up_runs_status_due",
            "status",
            "due_at",
        ),
        Index(
            "ix_campaign_follow_up_runs_execution_status",
            "campaign_execution_id",
            "status",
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
    campaign_execution_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_executions.id", ondelete="CASCADE"),
        nullable=False,
    )
    campaign_recipient_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_recipients.id", ondelete="CASCADE"),
        nullable=False,
    )
    progression_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_follow_up_progressions.id", ondelete="CASCADE"),
        nullable=False,
    )
    sequence_step_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_follow_up_steps.id", ondelete="RESTRICT"),
        nullable=False,
    )
    step_position: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[FollowUpRunStatus] = mapped_column(
        Enum(
            FollowUpRunStatus,
            name="follow_up_run_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=FollowUpRunStatus.SCHEDULED,
        server_default=FollowUpRunStatus.SCHEDULED.value,
    )
    scheduled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    due_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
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

    progression: Mapped["CampaignFollowUpProgression"] = relationship(
        back_populates="runs"
    )
    step: Mapped["CampaignFollowUpStep"] = relationship()
    recipient: Mapped["CampaignRecipient"] = relationship()
