import re
import secrets
import unicodedata
import uuid

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    AuditEventType,
    MembershipStatus,
    UserStatus,
    WorkspaceRole,
    WorkspaceStatus,
)
from app.models.user import User
from app.models.workspace import Workspace, WorkspaceMembership
from app.services.audit import record_audit_event
from app.services.errors import MembershipConflict, WorkspaceSlugConflict

_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_MAX_SLUG_LENGTH = 100


def slugify(name: str) -> str:
    normalized = (
        unicodedata.normalize("NFKD", name)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    return (slug[:_MAX_SLUG_LENGTH].strip("-") or "workspace")


def validate_slug(slug: str) -> str:
    cleaned = slug.strip().lower()
    if not (1 <= len(cleaned) <= _MAX_SLUG_LENGTH):
        raise ValueError("Slug must be between 1 and 100 characters")
    if not _SLUG_PATTERN.fullmatch(cleaned):
        raise ValueError(
            "Slug may contain lowercase letters, numbers and single hyphens"
        )
    return cleaned


def _slug_exists(db: Session, slug: str) -> bool:
    return (
        db.scalar(select(Workspace.id).where(Workspace.slug == slug))
        is not None
    )


def _unique_slug(db: Session, base: str) -> str:
    candidate = validate_slug(base)
    if not _slug_exists(db, candidate):
        return candidate
    for counter in range(2, 52):
        suffix = f"-{counter}"
        candidate = f"{base[: _MAX_SLUG_LENGTH - len(suffix)]}{suffix}".strip("-")
        if not _slug_exists(db, candidate):
            return candidate
    suffix = f"-{secrets.token_hex(3)}"
    return f"{base[: _MAX_SLUG_LENGTH - len(suffix)]}{suffix}"


def create_workspace(
    db: Session,
    *,
    user: User,
    name: str,
    slug: str | None = None,
) -> tuple[Workspace, WorkspaceMembership]:
    """Create a workspace and its initial Owner membership atomically."""

    if user.status != UserStatus.ACTIVE:
        raise ValueError("An active user is required")

    cleaned_name = name.strip()
    if not cleaned_name:
        raise ValueError("Workspace name is required")

    if slug is not None:
        cleaned_slug = validate_slug(slug)
        if _slug_exists(db, cleaned_slug):
            raise WorkspaceSlugConflict("Workspace slug already exists")
    else:
        cleaned_slug = _unique_slug(db, slugify(cleaned_name))

    workspace = Workspace(
        name=cleaned_name[:200],
        slug=cleaned_slug,
        status=WorkspaceStatus.ACTIVE,
    )

    try:
        db.add(workspace)
        db.flush()

        membership = WorkspaceMembership(
            workspace_id=workspace.id,
            user_id=user.id,
            role=WorkspaceRole.OWNER,
            status=MembershipStatus.ACTIVE,
        )
        db.add(membership)
        db.flush()

        record_audit_event(
            db,
            AuditEventType.WORKSPACE_CREATED,
            actor_user_id=user.id,
            workspace_id=workspace.id,
            target_type="workspace",
            target_id=str(workspace.id),
            event_data={"slug": workspace.slug},
        )
        record_audit_event(
            db,
            AuditEventType.MEMBERSHIP_CREATED,
            actor_user_id=user.id,
            workspace_id=workspace.id,
            target_type="membership",
            target_id=str(membership.id),
            event_data={
                "role": membership.role.value,
                "status": membership.status.value,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise WorkspaceSlugConflict("Workspace slug already exists") from exc
    except Exception:
        db.rollback()
        raise

    db.refresh(workspace)
    db.refresh(membership)
    return workspace, membership


def add_membership(
    db: Session,
    *,
    workspace: Workspace,
    user: User,
    role: WorkspaceRole,
    status: MembershipStatus = MembershipStatus.ACTIVE,
    actor_user_id: uuid.UUID | None = None,
) -> WorkspaceMembership:
    """Internal membership primitive. Invitation workflows are not exposed yet."""

    membership = WorkspaceMembership(
        workspace_id=workspace.id,
        user_id=user.id,
        role=role,
        status=status,
    )
    db.add(membership)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.MEMBERSHIP_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace.id,
            target_type="membership",
            target_id=str(membership.id),
            event_data={"role": role.value, "status": status.value},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise MembershipConflict(
            "The user already has a membership in this workspace"
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(membership)
    return membership


def list_user_workspaces(
    db: Session,
    *,
    user_id: uuid.UUID,
) -> list[tuple[Workspace, WorkspaceRole]]:
    rows = db.execute(
        select(Workspace, WorkspaceMembership.role)
        .join(
            WorkspaceMembership,
            WorkspaceMembership.workspace_id == Workspace.id,
        )
        .where(
            WorkspaceMembership.user_id == user_id,
            WorkspaceMembership.status == MembershipStatus.ACTIVE,
            Workspace.status == WorkspaceStatus.ACTIVE,
        )
        .order_by(Workspace.created_at, Workspace.id)
    ).all()
    return [(workspace, role) for workspace, role in rows]


def get_workspace_access(
    db: Session,
    *,
    user_id: uuid.UUID,
    workspace_id: uuid.UUID,
) -> tuple[Workspace, WorkspaceMembership] | None:
    """Resolve workspace access from the authenticated user and membership.

    This is the canonical tenant-resolution query. A workspace ID supplied by a
    client is never trusted on its own.
    """

    row = db.execute(
        select(Workspace, WorkspaceMembership)
        .join(
            WorkspaceMembership,
            WorkspaceMembership.workspace_id == Workspace.id,
        )
        .where(
            Workspace.id == workspace_id,
            Workspace.status == WorkspaceStatus.ACTIVE,
            WorkspaceMembership.user_id == user_id,
            WorkspaceMembership.status == MembershipStatus.ACTIVE,
        )
    ).first()
    return (row[0], row[1]) if row is not None else None


def list_workspace_members(
    db: Session,
    *,
    workspace_id: uuid.UUID,
) -> list[tuple[WorkspaceMembership, User]]:
    rows = db.execute(
        select(WorkspaceMembership, User)
        .join(User, User.id == WorkspaceMembership.user_id)
        .where(WorkspaceMembership.workspace_id == workspace_id)
        .order_by(WorkspaceMembership.created_at, WorkspaceMembership.id)
    ).all()
    return [(membership, user) for membership, user in rows]


def change_membership_role(
    db: Session,
    *,
    membership: WorkspaceMembership,
    new_role: WorkspaceRole,
    actor_user_id: uuid.UUID,
) -> WorkspaceMembership:
    old_role = membership.role
    membership.role = new_role
    record_audit_event(
        db,
        AuditEventType.MEMBERSHIP_ROLE_CHANGED,
        actor_user_id=actor_user_id,
        workspace_id=membership.workspace_id,
        target_type="membership",
        target_id=str(membership.id),
        event_data={"old_role": old_role.value, "new_role": new_role.value},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(membership)
    return membership


def suspend_membership(
    db: Session,
    *,
    membership: WorkspaceMembership,
    actor_user_id: uuid.UUID,
) -> WorkspaceMembership:
    membership.status = MembershipStatus.SUSPENDED
    record_audit_event(
        db,
        AuditEventType.MEMBERSHIP_SUSPENDED,
        actor_user_id=actor_user_id,
        workspace_id=membership.workspace_id,
        target_type="membership",
        target_id=str(membership.id),
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(membership)
    return membership


def suspend_workspace(
    db: Session,
    *,
    workspace: Workspace,
    actor_user_id: uuid.UUID,
) -> Workspace:
    workspace.status = WorkspaceStatus.SUSPENDED
    record_audit_event(
        db,
        AuditEventType.WORKSPACE_SUSPENDED,
        actor_user_id=actor_user_id,
        workspace_id=workspace.id,
        target_type="workspace",
        target_id=str(workspace.id),
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(workspace)
    return workspace
