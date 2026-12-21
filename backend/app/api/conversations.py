import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import (
    ConversationAssociationStatus,
    ConversationStatus,
)
from app.schemas.conversations import (
    AuditEventResponse,
    ConversationAssociationResolveRequest,
    ConversationMessageResponse,
    ConversationResponse,
    ConversationReviewRequest,
    ConversationStatusUpdate,
    NoContactRequest,
    ReplyClassificationRequest,
    ReplyClassificationResponse,
)
from app.services import conversations
from app.services.errors import (
    ConversationStateError,
    ConversationValidationError,
)

router = APIRouter(
    prefix="/workspaces/{workspace_id}",
    tags=["conversations"],
)


def _conversation_error(exc: Exception) -> HTTPException:
    if isinstance(exc, ConversationStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "conversation_state_conflict",
                "message": str(exc),
            },
        )
    if isinstance(exc, ConversationValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "conversation_validation_error",
                "message": str(exc),
            },
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "conversation_conflict",
            "message": "The conversation request conflicts with existing data.",
        },
    )


def _get_conversation_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
):
    conversation = conversations.get_conversation(
        db,
        workspace_id=workspace_id,
        conversation_id=conversation_id,
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )
    return conversation


@router.get(
    "/conversations",
    response_model=list[ConversationResponse],
    summary="List workspace conversations",
)
def read_conversations(
    response: Response,
    status_filter: ConversationStatus | None = Query(
        default=None,
        alias="status",
    ),
    association_status: ConversationAssociationStatus | None = None,
    contact_id: uuid.UUID | None = None,
    campaign_id: uuid.UUID | None = None,
    organisation_id: uuid.UUID | None = None,
    needs_review: bool | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ConversationResponse]:
    items = conversations.list_conversations(
        db,
        workspace_id=access.workspace.id,
        status=status_filter,
        association_status=association_status,
        contact_id=contact_id,
        campaign_id=campaign_id,
        organisation_id=organisation_id,
        needs_review=needs_review,
        limit=limit,
        offset=offset,
    )
    total = conversations.count_conversations(
        db,
        workspace_id=access.workspace.id,
        status=status_filter,
        association_status=association_status,
        contact_id=contact_id,
        campaign_id=campaign_id,
        organisation_id=organisation_id,
        needs_review=needs_review,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [conversations.conversation_response(item) for item in items]


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationResponse,
    summary="Get a workspace conversation",
)
def read_conversation(
    conversation_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    return conversations.conversation_response(conversation)


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=list[ConversationMessageResponse],
    summary="List evidence links in a conversation",
)
def read_conversation_messages(
    conversation_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=200, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ConversationMessageResponse]:
    _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    messages = conversations.list_messages(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
        limit=limit,
        offset=offset,
    )
    total = conversations.count_messages(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [conversations.message_response(item) for item in messages]


@router.get(
    "/conversations/{conversation_id}/classifications",
    response_model=list[ReplyClassificationResponse],
    summary="List reply classifications for a conversation",
)
def read_conversation_classifications(
    conversation_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[ReplyClassificationResponse]:
    _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    items = conversations.list_classifications(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
        limit=limit,
        offset=offset,
    )
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return items


@router.get(
    "/conversations/{conversation_id}/audit",
    response_model=list[AuditEventResponse],
    summary="List audit events for a conversation",
)
def read_conversation_audit(
    conversation_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[AuditEventResponse]:
    _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    items = conversations.list_conversation_audit(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
        limit=limit,
        offset=offset,
    )
    total = conversations.count_conversation_audit(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return items


@router.patch(
    "/conversations/{conversation_id}/status",
    response_model=ConversationResponse,
    summary="Update conversation workflow status",
)
def update_conversation_status(
    conversation_id: uuid.UUID,
    payload: ConversationStatusUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    try:
        conversation = conversations.update_status(
            db,
            conversation=conversation,
            status=payload.status,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _conversation_error(exc) from exc
    return conversations.conversation_response(conversation)


@router.post(
    "/conversations/{conversation_id}/review",
    response_model=ConversationResponse,
    summary="Mark a conversation association for human review",
)
def mark_conversation_review(
    conversation_id: uuid.UUID,
    payload: ConversationReviewRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    try:
        conversation = conversations.mark_review(
            db,
            conversation=conversation,
            note=payload.note,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _conversation_error(exc) from exc
    return conversations.conversation_response(conversation)


@router.post(
    "/conversations/{conversation_id}/resolve-association",
    response_model=ConversationResponse,
    summary="Resolve an ambiguous or unmatched conversation association",
)
def resolve_conversation_association(
    conversation_id: uuid.UUID,
    payload: ConversationAssociationResolveRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    try:
        conversation = conversations.resolve_association(
            db,
            conversation=conversation,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _conversation_error(exc) from exc
    return conversations.conversation_response(conversation)


@router.post(
    "/conversations/{conversation_id}/classifications",
    response_model=ReplyClassificationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Record or correct a manual reply classification",
)
def record_conversation_classification(
    conversation_id: uuid.UUID,
    payload: ReplyClassificationRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ReplyClassificationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    try:
        classification = conversations.record_classification(
            db,
            conversation=conversation,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _conversation_error(exc) from exc
    return classification


@router.post(
    "/conversations/{conversation_id}/no-contact",
    response_model=ConversationResponse,
    summary="Record a no-contact decision and stop follow-up",
)
def record_conversation_no_contact(
    conversation_id: uuid.UUID,
    payload: NoContactRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CONVERSATIONS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    conversation = _get_conversation_or_404(
        db,
        workspace_id=access.workspace.id,
        conversation_id=conversation_id,
    )
    try:
        conversation = conversations.record_no_contact(
            db,
            conversation=conversation,
            notes=payload.notes,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _conversation_error(exc) from exc
    return conversations.conversation_response(conversation)
