from datetime import datetime
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    field_validator,
    model_validator,
)

from app.models.enums import (
    ImapAuthMode,
    ImapFailureCategory,
    ImapSecurityMode,
    InboundMessageStatus,
    MailboxAccountStatus,
    MailboxConnectionStatus,
)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class MailboxAccountCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    sender_account_id: UUID | None = None
    imap_host: str = Field(min_length=1, max_length=255)
    imap_port: int = Field(ge=1, le=65535)
    security_mode: ImapSecurityMode = ImapSecurityMode.IMPLICIT_TLS
    auth_mode: ImapAuthMode = ImapAuthMode.PASSWORD
    username: str | None = Field(default=None, max_length=320)
    password: SecretStr | None = Field(default=None, min_length=1, max_length=1000)
    mailbox: str = Field(default="INBOX", min_length=1, max_length=255)

    @field_validator("name", "imap_host", "username", "mailbox")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean(value)


class MailboxAccountUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    sender_account_id: UUID | None = None
    imap_host: str | None = Field(default=None, min_length=1, max_length=255)
    imap_port: int | None = Field(default=None, ge=1, le=65535)
    security_mode: ImapSecurityMode | None = None
    auth_mode: ImapAuthMode | None = None
    username: str | None = Field(default=None, max_length=320)
    mailbox: str | None = Field(default=None, min_length=1, max_length=255)

    @field_validator("name", "imap_host", "username", "mailbox")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean(value)

    @model_validator(mode="after")
    def at_least_one_field(self) -> "MailboxAccountUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one mailbox field is required")
        return self


class MailboxCredentialsReplace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretStr = Field(min_length=1, max_length=1000)


class MailboxAccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    sender_account_id: UUID | None
    name: str
    imap_host: str
    imap_port: int
    security_mode: ImapSecurityMode
    auth_mode: ImapAuthMode
    username: str | None
    has_credentials: bool = False
    credential_key_id: str | None
    mailbox: str
    connection_status: MailboxConnectionStatus
    account_status: MailboxAccountStatus
    last_tested_at: datetime | None
    last_success_at: datetime | None
    last_failure_category: ImapFailureCategory | None
    last_failure_message: str | None
    last_retrieval_at: datetime | None
    last_retrieval_message_count: int
    last_retrieval_error_category: str | None
    last_retrieval_error_message: str | None
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime


class MailboxAccountTestResponse(BaseModel):
    success: bool
    category: ImapFailureCategory | None = None
    message: str
    tested_at: datetime
    account: MailboxAccountResponse


class InboundMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    mailbox_account_id: UUID
    uidvalidity: int
    uid: int
    message_id: str | None
    in_reply_to: str | None
    references: str | None
    from_email: str | None
    from_name: str | None
    to_emails: list[str]
    cc_emails: list[str]
    subject: str
    message_date: datetime | None
    body_text: str
    size_bytes: int | None
    processing_status: InboundMessageStatus
    parse_error_category: str | None
    parse_error_message: str | None
    contact_id: UUID | None
    sender_account_id: UUID | None
    retrieved_at: datetime


class InboundRetrievalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int | None = Field(default=None, ge=1, le=100)
    after_uid: int | None = Field(default=None, ge=1)
    uidvalidity: int | None = Field(default=None, ge=1)


class InboundRetrievalResponse(BaseModel):
    mailbox_account_id: UUID
    uidvalidity: int
    last_uid: int | None
    requested_limit: int
    retrieved_count: int
    stored_count: int
    skipped_count: int
    failed_count: int
    retrieved_at: datetime
    messages: list[InboundMessageResponse]
