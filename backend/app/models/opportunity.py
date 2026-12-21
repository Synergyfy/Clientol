import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import OpportunityStage, OpportunityStatus, enum_values

if TYPE_CHECKING:
    from app.models.conversation import Conversation
    from app.models.intelligence import Contact, Organisation
    from app.models.lead import WorkspaceLead
    from app.models.workspace import Workspace, WorkspaceMembership


class Opportunity(Base):
    """A workspace-scoped, human-confirmed commercial opportunity.

    Opportunities track genuine commercial progression from a workspace lead
    and/or conversation. Automated outreach, SMTP acceptance or AI reply
    classification must never create a qualified opportunity without human
    confirmation.
    """

    __tablename__ = "opportunities"
    __table_args__ = (
        CheckConstraint("title <> ''", name="title_not_empty"),
        CheckConstraint(
            "estimated_value IS NULL OR estimated_value >= 0",
            name="estimated_value_nonnegative",
        ),
        CheckConstraint(
            "currency IS NULL OR char_length(currency) = 3",
            name="currency_three_letters",
        ),
        CheckConstraint(
            "NOT (won_at IS NOT NULL AND lost_at IS NOT NULL)",
            name="no_contradictory_win_loss",
        ),
        CheckConstraint(
            "status <> 'won' OR (won_at IS NOT NULL AND closed_at IS NOT NULL AND stage = 'closed')",
            name="won_requires_timestamps_and_closed_stage",
        ),
        CheckConstraint(
            "status <> 'lost' OR (lost_at IS NOT NULL AND closed_at IS NOT NULL AND stage = 'closed')",
            name="lost_requires_timestamps_and_closed_stage",
        ),
        CheckConstraint(
            "status <> 'disqualified' OR (closed_at IS NOT NULL AND stage = 'closed')",
            name="disqualified_requires_closed_at_and_stage",
        ),
        Index("ix_opportunities_workspace_status", "workspace_id", "status"),
        Index("ix_opportunities_workspace_stage", "workspace_id", "stage"),
        Index("ix_opportunities_workspace_created", "workspace_id", "created_at"),
        Index("ix_opportunities_lead", "workspace_lead_id"),
        Index("ix_opportunities_org", "organisation_id"),
        Index("ix_opportunities_contact", "contact_id"),
        Index(
            "uq_opportunities_active_conversation",
            "workspace_id",
            "source_conversation_id",
            unique=True,
            postgresql_where=text(
                "source_conversation_id IS NOT NULL AND status IN ('open', 'qualified')"
            ),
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
    workspace_lead_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_leads.id", ondelete="RESTRICT"),
        nullable=True,
    )
    organisation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("organisations.id", ondelete="RESTRICT"),
        nullable=True,
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="RESTRICT"),
        nullable=True,
    )
    source_conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="SET NULL"),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    qualification_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    outcome_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    estimated_value: Mapped[Decimal | None] = mapped_column(
        Numeric(16, 2),
        nullable=True,
    )
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)

    status: Mapped[OpportunityStatus] = mapped_column(
        Enum(
            OpportunityStatus,
            name="opportunity_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=OpportunityStatus.OPEN,
        server_default=OpportunityStatus.OPEN.value,
    )
    stage: Mapped[OpportunityStage] = mapped_column(
        Enum(
            OpportunityStage,
            name="opportunity_stage",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=OpportunityStage.DISCOVERY,
        server_default=OpportunityStage.DISCOVERY.value,
    )

    owner_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    confirmed_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    closed_by_membership_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )

    qualified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    won_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    lost_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    closed_at: Mapped[datetime | None] = mapped_column(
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
    workspace_lead: Mapped["WorkspaceLead | None"] = relationship()
    organisation: Mapped["Organisation | None"] = relationship()
    contact: Mapped["Contact | None"] = relationship()
    source_conversation: Mapped["Conversation | None"] = relationship()
    owner_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[owner_membership_id]
    )
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    confirmed_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[confirmed_by_membership_id]
    )
    closed_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[closed_by_membership_id]
    )
