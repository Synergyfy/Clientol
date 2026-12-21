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
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    SenderAccountStatus,
    SenderConnectionStatus,
    SenderIdentityStatus,
    SmtpAuthMode,
    SmtpFailureCategory,
    SmtpSecurityMode,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.workspace import Workspace, WorkspaceMembership


class SenderAccount(Base):
    """Workspace-scoped SMTP sender configuration.

    The encrypted credential envelope is stored here, but the encryption key is
    supplied only through application configuration. This model does not prove
    ownership of the From address or domain.
    """

    __tablename__ = "sender_accounts"
    __table_args__ = (
        CheckConstraint("smtp_port >= 1 AND smtp_port <= 65535", name="port_range"),
        CheckConstraint("name <> ''", name="name_not_empty"),
        CheckConstraint("smtp_host <> ''", name="host_not_empty"),
        CheckConstraint("from_email <> ''", name="from_email_not_empty"),
        Index(
            "ix_sender_accounts_workspace_connection",
            "workspace_id",
            "connection_status",
        ),
        Index(
            "ix_sender_accounts_workspace_account",
            "workspace_id",
            "account_status",
        ),
        Index(
            "ix_sender_accounts_workspace_created",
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
    smtp_host: Mapped[str] = mapped_column(String(255), nullable=False)
    smtp_port: Mapped[int] = mapped_column(Integer, nullable=False)
    security_mode: Mapped[SmtpSecurityMode] = mapped_column(
        Enum(
            SmtpSecurityMode,
            name="smtp_security_mode",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=SmtpSecurityMode.STARTTLS,
    )
    auth_mode: Mapped[SmtpAuthMode] = mapped_column(
        Enum(
            SmtpAuthMode,
            name="smtp_auth_mode",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=SmtpAuthMode.PASSWORD,
    )
    username: Mapped[str | None] = mapped_column(String(320), nullable=True)
    encrypted_credentials: Mapped[str | None] = mapped_column(Text, nullable=True)
    credential_key_id: Mapped[str | None] = mapped_column(
        String(32),
        nullable=True,
    )
    from_email: Mapped[str] = mapped_column(String(320), nullable=False)
    from_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    reply_to_email: Mapped[str | None] = mapped_column(
        String(320),
        nullable=True,
    )
    connection_status: Mapped[SenderConnectionStatus] = mapped_column(
        Enum(
            SenderConnectionStatus,
            name="sender_connection_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=SenderConnectionStatus.PENDING_CONFIGURATION,
        server_default=SenderConnectionStatus.PENDING_CONFIGURATION.value,
    )
    account_status: Mapped[SenderAccountStatus] = mapped_column(
        Enum(
            SenderAccountStatus,
            name="sender_account_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=SenderAccountStatus.ACTIVE,
        server_default=SenderAccountStatus.ACTIVE.value,
    )
    identity_status: Mapped[SenderIdentityStatus] = mapped_column(
        Enum(
            SenderIdentityStatus,
            name="sender_identity_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=SenderIdentityStatus.NOT_VERIFIED,
        server_default=SenderIdentityStatus.NOT_VERIFIED.value,
    )
    last_tested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_success_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_failure_category: Mapped[SmtpFailureCategory | None] = mapped_column(
        Enum(
            SmtpFailureCategory,
            name="smtp_failure_category",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=40,
        ),
        nullable=True,
    )
    last_failure_message: Mapped[str | None] = mapped_column(
        String(300),
        nullable=True,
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

    workspace: Mapped["Workspace"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    updated_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[updated_by_membership_id]
    )
