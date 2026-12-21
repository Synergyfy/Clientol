import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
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
    ImapAuthMode,
    ImapFailureCategory,
    ImapSecurityMode,
    InboundMessageStatus,
    MailboxAccountStatus,
    MailboxConnectionStatus,
    enum_values,
)

if TYPE_CHECKING:
    from app.models.conversation import Conversation
    from app.models.intelligence import Contact
    from app.models.sender_account import SenderAccount
    from app.models.workspace import Workspace, WorkspaceMembership


class MailboxAccount(Base):
    """Workspace-scoped inbound IMAP mailbox configuration."""

    __tablename__ = "mailbox_accounts"
    __table_args__ = (
        CheckConstraint("imap_port >= 1 AND imap_port <= 65535", name="port_range"),
        CheckConstraint("name <> ''", name="name_not_empty"),
        CheckConstraint("imap_host <> ''", name="host_not_empty"),
        CheckConstraint("mailbox <> ''", name="mailbox_not_empty"),
        Index(
            "ix_mailbox_accounts_workspace_connection",
            "workspace_id",
            "connection_status",
        ),
        Index(
            "ix_mailbox_accounts_workspace_account",
            "workspace_id",
            "account_status",
        ),
        Index(
            "ix_mailbox_accounts_workspace_created",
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
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    imap_host: Mapped[str] = mapped_column(String(255), nullable=False)
    imap_port: Mapped[int] = mapped_column(Integer, nullable=False)
    security_mode: Mapped[ImapSecurityMode] = mapped_column(
        Enum(
            ImapSecurityMode,
            name="imap_security_mode",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ImapSecurityMode.IMPLICIT_TLS,
    )
    auth_mode: Mapped[ImapAuthMode] = mapped_column(
        Enum(
            ImapAuthMode,
            name="imap_auth_mode",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=ImapAuthMode.PASSWORD,
    )
    username: Mapped[str | None] = mapped_column(String(320), nullable=True)
    encrypted_credentials: Mapped[str | None] = mapped_column(Text, nullable=True)
    credential_key_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    mailbox: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="INBOX",
        server_default="INBOX",
    )
    connection_status: Mapped[MailboxConnectionStatus] = mapped_column(
        Enum(
            MailboxConnectionStatus,
            name="mailbox_connection_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=30,
        ),
        nullable=False,
        default=MailboxConnectionStatus.PENDING_CONFIGURATION,
        server_default=MailboxConnectionStatus.PENDING_CONFIGURATION.value,
    )
    account_status: Mapped[MailboxAccountStatus] = mapped_column(
        Enum(
            MailboxAccountStatus,
            name="mailbox_account_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=MailboxAccountStatus.ACTIVE,
        server_default=MailboxAccountStatus.ACTIVE.value,
    )
    last_tested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_success_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_failure_category: Mapped[ImapFailureCategory | None] = mapped_column(
        Enum(
            ImapFailureCategory,
            name="imap_failure_category",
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
    last_retrieval_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_retrieval_message_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default=text("0"),
    )
    last_retrieval_error_category: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )
    last_retrieval_error_message: Mapped[str | None] = mapped_column(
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
    sender_account: Mapped["SenderAccount | None"] = relationship()
    created_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[created_by_membership_id]
    )
    updated_by_membership: Mapped["WorkspaceMembership | None"] = relationship(
        foreign_keys=[updated_by_membership_id]
    )
    messages: Mapped[list["InboundMessage"]] = relationship(
        back_populates="mailbox_account",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class InboundMessage(Base):
    """A bounded, read-only IMAP message snapshot.

    No attachment bodies or raw protocol transcripts are stored.
    """

    __tablename__ = "inbound_messages"
    __table_args__ = (
        CheckConstraint("uidvalidity > 0", name="uidvalidity_positive"),
        CheckConstraint("uid > 0", name="uid_positive"),
        UniqueConstraint(
            "mailbox_account_id",
            "uidvalidity",
            "uid",
            name="uq_inbound_messages_mailbox_uid",
        ),
        Index(
            "ix_inbound_messages_workspace_retrieved",
            "workspace_id",
            "retrieved_at",
        ),
        Index(
            "ix_inbound_messages_mailbox_uid",
            "mailbox_account_id",
            "uidvalidity",
            "uid",
        ),
        Index("ix_inbound_messages_message_id", "message_id"),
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
    mailbox_account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("mailbox_accounts.id", ondelete="CASCADE"),
        nullable=False,
    )
    uidvalidity: Mapped[int] = mapped_column(Integer, nullable=False)
    uid: Mapped[int] = mapped_column(BigInteger, nullable=False)
    message_id: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    in_reply_to: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    references: Mapped[str | None] = mapped_column(Text, nullable=True)
    from_email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    from_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    to_emails: Mapped[list[str]] = mapped_column(
        ARRAY(String(320)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    cc_emails: Mapped[list[str]] = mapped_column(
        ARRAY(String(320)),
        nullable=False,
        default=list,
        server_default=text("'{}'::varchar[]"),
    )
    subject: Mapped[str] = mapped_column(
        String(1000),
        nullable=False,
        default="",
        server_default="",
    )
    message_date: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    body_text: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="",
        server_default="",
    )
    size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    processing_status: Mapped[InboundMessageStatus] = mapped_column(
        Enum(
            InboundMessageStatus,
            name="inbound_message_status",
            native_enum=False,
            create_constraint=True,
            values_callable=enum_values,
            length=20,
        ),
        nullable=False,
        default=InboundMessageStatus.RECEIVED,
        server_default=InboundMessageStatus.RECEIVED.value,
    )
    parse_error_category: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )
    parse_error_message: Mapped[str | None] = mapped_column(
        String(300),
        nullable=True,
    )
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("contacts.id", ondelete="SET NULL"),
        nullable=True,
    )
    sender_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("sender_accounts.id", ondelete="SET NULL"),
        nullable=True,
    )
    conversation_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    mailbox_account: Mapped["MailboxAccount"] = relationship(
        back_populates="messages"
    )
    contact: Mapped["Contact | None"] = relationship()
    sender_account: Mapped["SenderAccount | None"] = relationship()
    conversation: Mapped["Conversation | None"] = relationship()
