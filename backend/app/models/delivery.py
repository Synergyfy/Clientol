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
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    CampaignExecutionStatus,
    DeliveryAttemptStatus,
    DeliveryFailureCategory,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.outreach import CampaignRecipient, OutreachCampaign
    from app.models.sender_account import SenderAccount
    from app.models.workspace import Workspace, WorkspaceMembership


class CampaignExecution(Base):
    __tablename__ = "campaign_executions"
    __table_args__ = (
        UniqueConstraint("campaign_id", name="uq_campaign_executions_campaign_id"),
        CheckConstraint("campaign_revision >= 1", name="revision_positive"),
        Index(
            "ix_campaign_executions_workspace_status",
            "workspace_id",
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
    campaign_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[CampaignExecutionStatus] = mapped_column(
        Enum(
            CampaignExecutionStatus,
            name="campaign_execution_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=CampaignExecutionStatus.ACTIVE,
        server_default=CampaignExecutionStatus.ACTIVE.value,
    )
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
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
    actor_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    recipient_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    pending_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    accepted_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    failed_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    blocked_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    uncertain_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    failure_category: Mapped[DeliveryFailureCategory | None] = mapped_column(
        Enum(
            DeliveryFailureCategory,
            name="delivery_failure_category",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=True,
    )
    failure_message: Mapped[str | None] = mapped_column(String(300), nullable=True)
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
    sender_account: Mapped["SenderAccount | None"] = relationship()
    actor_membership: Mapped["WorkspaceMembership | None"] = relationship()
    attempts: Mapped[list["DeliveryAttempt"]] = relationship(
        back_populates="execution",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DeliveryAttempt(Base):
    __tablename__ = "delivery_attempts"
    __table_args__ = (
        UniqueConstraint(
            "idempotency_key",
            name="uq_delivery_attempts_idempotency_key",
        ),
        UniqueConstraint(
            "follow_up_run_id",
            name="uq_delivery_attempts_follow_up_run_id",
        ),
        CheckConstraint("attempt_number >= 0", name="attempt_number_nonnegative"),
        Index(
            "ix_delivery_attempts_due",
            "status",
            "next_retry_at",
        ),
        Index(
            "ix_delivery_attempts_workspace_status",
            "workspace_id",
            "status",
        ),
        Index(
            "ix_delivery_attempts_execution_status",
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
    campaign_revision: Mapped[int] = mapped_column(Integer, nullable=False)
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    follow_up_run_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("campaign_follow_up_runs.id", ondelete="SET NULL"),
        nullable=True,
    )
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[DeliveryAttemptStatus] = mapped_column(
        Enum(
            DeliveryAttemptStatus,
            name="delivery_attempt_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=DeliveryAttemptStatus.PENDING,
        server_default=DeliveryAttemptStatus.PENDING.value,
    )
    attempt_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    next_retry_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    response_category: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )
    smtp_message_id: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )
    message_id_header: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )
    failure_category: Mapped[DeliveryFailureCategory | None] = mapped_column(
        Enum(
            DeliveryFailureCategory,
            name="delivery_failure_category",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=True,
    )
    failure_message: Mapped[str | None] = mapped_column(String(300), nullable=True)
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

    execution: Mapped["CampaignExecution"] = relationship(back_populates="attempts")
    campaign: Mapped["OutreachCampaign"] = relationship()
    recipient: Mapped["CampaignRecipient"] = relationship()
    sender_account: Mapped["SenderAccount | None"] = relationship()


class WorkspaceDeliverySettings(Base):
    __tablename__ = "workspace_delivery_settings"
    __table_args__ = (
        UniqueConstraint(
            "workspace_id",
            name="uq_workspace_delivery_settings_workspace_id",
        ),
        CheckConstraint(
            "max_per_sender_per_hour > 0",
            name="sender_limit_positive",
        ),
        CheckConstraint(
            "max_per_campaign_per_hour > 0",
            name="campaign_limit_positive",
        ),
        CheckConstraint(
            "quiet_hours_start IS NULL OR (quiet_hours_start >= 0 AND quiet_hours_start <= 23)",
            name="quiet_hours_start_range",
        ),
        CheckConstraint(
            "quiet_hours_end IS NULL OR (quiet_hours_end >= 0 AND quiet_hours_end <= 23)",
            name="quiet_hours_end_range",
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
    emergency_stop: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    max_per_sender_per_hour: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=50,
        server_default=text("50"),
    )
    max_per_campaign_per_hour: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=100,
        server_default=text("100"),
    )
    quiet_hours_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quiet_hours_end: Mapped[int | None] = mapped_column(Integer, nullable=True)
    quiet_hours_timezone: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="UTC",
        server_default="UTC",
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
