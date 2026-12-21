from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth.dependencies import (
    AuthenticatedPrincipal,
    WorkspaceAccess,
    get_current_principal,
    require_workspace_permission,
)
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import WorkspaceRole
from app.models.workspace import Workspace
from app.schemas.workspace import (
    MemberResponse,
    WorkspaceCreate,
    WorkspaceDetail,
    WorkspaceSummary,
)
from app.services.errors import WorkspaceSlugConflict
from app.services.workspace import (
    create_workspace,
    list_user_workspaces,
    list_workspace_members,
)

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


def _summary(workspace: Workspace, role: WorkspaceRole) -> WorkspaceSummary:
    return WorkspaceSummary(
        id=workspace.id,
        name=workspace.name,
        slug=workspace.slug,
        status=workspace.status,
        role=role,
        created_at=workspace.created_at,
    )


def _detail(workspace: Workspace, role: WorkspaceRole) -> WorkspaceDetail:
    return WorkspaceDetail(
        id=workspace.id,
        name=workspace.name,
        slug=workspace.slug,
        status=workspace.status,
        role=role,
        created_at=workspace.created_at,
        updated_at=workspace.updated_at,
    )


@router.get(
    "",
    response_model=list[WorkspaceSummary],
    summary="List accessible workspaces",
    description="Returns only workspaces with an active membership for the user.",
)
def list_workspaces(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[WorkspaceSummary]:
    rows = list_user_workspaces(db, user_id=principal.user.id)
    return [_summary(workspace, role) for workspace, role in rows]


@router.post(
    "",
    response_model=WorkspaceDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace",
    description="Creates a workspace and its initial Owner membership atomically.",
)
def create_new_workspace(
    payload: WorkspaceCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> WorkspaceDetail:
    try:
        workspace, membership = create_workspace(
            db,
            user=principal.user,
            name=payload.name,
            slug=payload.slug,
        )
    except WorkspaceSlugConflict as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace slug already exists",
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    return _detail(workspace, membership.role)


@router.get(
    "/{workspace_id}",
    response_model=WorkspaceDetail,
    summary="Get workspace",
)
def get_workspace(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.WORKSPACE_READ)
    ),
) -> WorkspaceDetail:
    return _detail(access.workspace, access.membership.role)


@router.get(
    "/{workspace_id}/members",
    response_model=list[MemberResponse],
    summary="List workspace members",
    description="Requires the members:read permission.",
)
def get_workspace_members(
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MEMBERS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[MemberResponse]:
    rows = list_workspace_members(db, workspace_id=access.workspace.id)
    return [
        MemberResponse(
            user_id=user.id,
            email=user.email,
            display_name=user.display_name,
            role=membership.role,
            status=membership.status,
            created_at=membership.created_at,
        )
        for membership, user in rows
    ]
