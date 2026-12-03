import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    LeadPriority,
    LeadStatus,
    QualificationMethod,
    QualificationStatus,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.icp import ICPProfile
    from app.models.intelligence import Contact, Organisation
    from app.models.workspace import Workspace, WorkspaceMembership


class WorkspaceLead(Base):
    """A workspace's acquisition relationship with an organisation or contact.

    Global intelligence records never become leads automatically. Every lead is
    workspace-scoped and holds the workspace's private notes, assignment,
    status and qualification decisions.
    """

    __tablename__ = "workspace_leads"
    __table_args__ = (
        CheckConstraint(
            "display_name <> ''",
            name="display_name_not_empty",
        ),
        Index("ix_workspace_leads_workspace_status", "workspace_id", "status"),
        Index(
            "ix_workspace_leads_workspace_created",
            "workspace_id",
            "created_at",
        ),
        Index(
            "ix_workspace_leads_workspace_assigned",
            "workspace_id",
            "assigned_member_id",
        ),
        Index("ix_workspace_leads_organisation_id", "organisation_id"),
        Index("ix_workspace_leads_contact_id", "contact_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    workspace_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspaces.id", ondelete="RESTRICT"),
        nullable=False,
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
    display_name: Mapped[str] = mapped_column(String(300), nullable=False)
    source: Mapped[str | None] = mapped_column(String(100), nullable=True)
    status: Mapped[LeadStatus] = mapped_column(
        Enum(
            LeadStatus,
            name="lead_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=LeadStatus.NEW,
        server_default=LeadStatus.NEW.value,
    )
    priority: Mapped[LeadPriority] = mapped_column(
        Enum(
            LeadPriority,
            name="lead_priority",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=LeadPriority.MEDIUM,
        server_default=LeadPriority.MEDIUM.value,
    )
    assigned_member_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("workspace_memberships.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    qualification_status: Mapped[QualificationStatus] = mapped_column(
        Enum(
            QualificationStatus,
            name="qualification_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=QualificationStatus.UNREVIEWED,
        server_default=QualificationStatus.UNREVIEWED.value,
    )
    qualification_method: Mapped[QualificationMethod | None] = mapped_column(
        Enum(
            QualificationMethod,
            name="qualification_method",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=True,
    )
    qualification_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    qualification_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    qualified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    icp_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("icp_profiles.id", ondelete="SET NULL"),
        nullable=True,
    )
    matched_criteria: Mapped[list[str]] = mapped_column(
        ARRAY(String(300)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    unknown_criteria: Mapped[list[str]] = mapped_column(
        ARRAY(String(300)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    mismatched_criteria: Mapped[list[str]] = mapped_column(
        ARRAY(String(300)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )

    last_activity_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    archived_at: Mapped[datetime | None] = mapped_column(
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

    workspace: Mapped["Workspace"] = relationship(back_populates="leads")
    organisation: Mapped["Organisation | None"] = relationship(
        back_populates="leads"
    )
    contact: Mapped["Contact | None"] = relationship(back_populates="leads")
    assigned_member: Mapped["WorkspaceMembership | None"] = relationship()
    icp: Mapped["ICPProfile | None"] = relationship()


# Runtime imports at the bottom to avoid circular import problems.
from app.models.icp import ICPProfile  # noqa: E402,F401
from app.models.intelligence import Contact, Organisation  # noqa: E402,F401
from app.models.workspace import Workspace, WorkspaceMembership  # noqa: E402,F401
