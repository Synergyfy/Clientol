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
    SenderAccountStatus,
    SenderConnectionStatus,
    SenderIdentityStatus,
    SmtpAuthMode,
    SmtpFailureCategory,
    SmtpSecurityMode,
)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class SenderAccountCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    smtp_host: str = Field(min_length=1, max_length=255)
    smtp_port: int = Field(ge=1, le=65535)
    security_mode: SmtpSecurityMode = SmtpSecurityMode.STARTTLS
    auth_mode: SmtpAuthMode = SmtpAuthMode.PASSWORD
    username: str | None = Field(default=None, max_length=320)
    password: SecretStr | None = Field(default=None, min_length=1, max_length=1000)
    from_email: str = Field(min_length=3, max_length=320)
    from_name: str | None = Field(default=None, max_length=200)
    reply_to_email: str | None = Field(default=None, max_length=320)

    @field_validator("name", "smtp_host", "username", "from_name")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("from_email", "reply_to_email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _clean(value)


class SenderAccountUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    smtp_host: str | None = Field(default=None, min_length=1, max_length=255)
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    security_mode: SmtpSecurityMode | None = None
    auth_mode: SmtpAuthMode | None = None
    username: str | None = Field(default=None, max_length=320)
    from_email: str | None = Field(default=None, min_length=3, max_length=320)
    from_name: str | None = Field(default=None, max_length=200)
    reply_to_email: str | None = Field(default=None, max_length=320)

    @field_validator("name", "smtp_host", "username", "from_name")
    @classmethod
    def clean_text(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("from_email", "reply_to_email")
    @classmethod
    def clean_email(cls, value: str | None) -> str | None:
        return _clean(value)

    @model_validator(mode="after")
    def at_least_one_field(self) -> "SenderAccountUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one sender account field is required")
        return self


class SenderCredentialsReplace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretStr = Field(min_length=1, max_length=1000)


class SenderAccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    name: str
    smtp_host: str
    smtp_port: int
    security_mode: SmtpSecurityMode
    auth_mode: SmtpAuthMode
    username: str | None
    has_credentials: bool = False
    credential_key_id: str | None
    from_email: str
    from_name: str | None
    reply_to_email: str | None
    connection_status: SenderConnectionStatus
    account_status: SenderAccountStatus
    identity_status: SenderIdentityStatus
    last_tested_at: datetime | None
    last_success_at: datetime | None
    last_failure_category: SmtpFailureCategory | None
    last_failure_message: str | None
    created_by_membership_id: UUID | None
    updated_by_membership_id: UUID | None
    created_at: datetime
    updated_at: datetime


class SenderAccountTestResponse(BaseModel):
    success: bool
    category: SmtpFailureCategory | None = None
    message: str
    tested_at: datetime
    account: SenderAccountResponse
