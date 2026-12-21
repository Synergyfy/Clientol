from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import (
    MembershipStatus,
    UserStatus,
    WorkspaceRole,
    WorkspaceStatus,
)


class MeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    status: UserStatus
    created_at: datetime
    last_login_at: datetime | None


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    slug: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
        pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
    )

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Workspace name is required")
        return cleaned

    @field_validator("slug", mode="before")
    @classmethod
    def normalize_slug(cls, value: object) -> object:
        if value is None:
            return None
        if not isinstance(value, str):
            return value
        cleaned = value.strip().lower()
        return cleaned or None


class WorkspaceSummary(BaseModel):
    id: UUID
    name: str
    slug: str
    status: WorkspaceStatus
    role: WorkspaceRole
    created_at: datetime


class WorkspaceDetail(WorkspaceSummary):
    updated_at: datetime


class MemberResponse(BaseModel):
    user_id: UUID
    email: str
    display_name: str
    role: WorkspaceRole
    status: MembershipStatus
    created_at: datetime
