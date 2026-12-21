import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.mailbox_accounts import (
    InboundMessageResponse,
    InboundRetrievalRequest,
    InboundRetrievalResponse,
    MailboxAccountCreate,
    MailboxAccountResponse,
    MailboxAccountTestResponse,
    MailboxAccountUpdate,
    MailboxCredentialsReplace,
)
from app.services import mailbox_accounts
from app.services.errors import (
    InboundRetrievalError,
    MailboxAccountEncryptionError,
    MailboxAccountStateError,
    MailboxAccountValidationError,
)

router = APIRouter(
    prefix="/workspaces/{workspace_id}",
    tags=["mailbox-accounts"],
)


def _mailbox_error(exc: Exception) -> HTTPException:
    if isinstance(exc, MailboxAccountStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "mailbox_account_state_conflict", "message": str(exc)},
        )
    if isinstance(exc, MailboxAccountValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "mailbox_account_validation_error",
                "message": str(exc),
            },
        )
    if isinstance(exc, MailboxAccountEncryptionError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "credential_encryption_unavailable",
                "message": (
                    "Credential encryption is not configured correctly. "
                    "Mailbox credentials cannot be stored or used."
                ),
            },
        )
    if isinstance(exc, InboundRetrievalError):
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "inbound_retrieval_failed",
                "message": str(exc),
                "details": {
                    "category": (
                        exc.category.value if exc.category is not None else None
                    )
                },
            },
        )
    if isinstance(exc, ValueError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "validation_error", "message": str(exc)},
        )
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "mailbox_account_conflict",
            "message": "The mailbox request conflicts with existing data.",
        },
    )


def _get_account_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    account_id: uuid.UUID,
):
    account = mailbox_accounts.get_mailbox_account(
        db,
        workspace_id=workspace_id,
        account_id=account_id,
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mailbox account not found",
        )
    return account


@router.get(
    "/mailbox-accounts",
    response_model=list[MailboxAccountResponse],
    summary="List workspace IMAP mailbox accounts",
)
def read_mailbox_accounts(
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[MailboxAccountResponse]:
    accounts = mailbox_accounts.list_mailbox_accounts(
        db,
        workspace_id=access.workspace.id,
        limit=limit,
        offset=offset,
    )
    total = mailbox_accounts.count_mailbox_accounts(
        db,
        workspace_id=access.workspace.id,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        mailbox_accounts.mailbox_account_response(account)
        for account in accounts
    ]


@router.post(
    "/mailbox-accounts",
    response_model=MailboxAccountResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace IMAP mailbox account",
)
def create_mailbox_account(
    payload: MailboxAccountCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    try:
        account = mailbox_accounts.create_mailbox_account(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc
    return mailbox_accounts.mailbox_account_response(account)


@router.get(
    "/mailbox-accounts/{account_id}",
    response_model=MailboxAccountResponse,
    summary="Get mailbox-account metadata without credentials",
)
def read_mailbox_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_READ)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    return mailbox_accounts.mailbox_account_response(account)


@router.patch(
    "/mailbox-accounts/{account_id}",
    response_model=MailboxAccountResponse,
    summary="Update mailbox configuration and invalidate connection status",
)
def update_mailbox_account(
    account_id: uuid.UUID,
    payload: MailboxAccountUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = mailbox_accounts.update_mailbox_account(
            db,
            account=account,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc
    return mailbox_accounts.mailbox_account_response(account)


@router.put(
    "/mailbox-accounts/{account_id}/credentials",
    response_model=MailboxAccountResponse,
    summary="Replace mailbox credentials without returning the secret",
)
def replace_mailbox_credentials(
    account_id: uuid.UUID,
    payload: MailboxCredentialsReplace,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = mailbox_accounts.replace_credentials(
            db,
            account=account,
            password=payload.password.get_secret_value(),
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc
    return mailbox_accounts.mailbox_account_response(account)


@router.post(
    "/mailbox-accounts/{account_id}/test",
    response_model=MailboxAccountTestResponse,
    summary="Test IMAP connectivity with read-only mailbox selection",
)
def test_mailbox_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_TEST)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountTestResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        return mailbox_accounts.test_mailbox_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc


@router.post(
    "/mailbox-accounts/{account_id}/suspend",
    response_model=MailboxAccountResponse,
    summary="Suspend a mailbox account",
)
def suspend_mailbox_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = mailbox_accounts.suspend_mailbox_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc
    return mailbox_accounts.mailbox_account_response(account)


@router.post(
    "/mailbox-accounts/{account_id}/reactivate",
    response_model=MailboxAccountResponse,
    summary="Reactivate a suspended mailbox account",
)
def reactivate_mailbox_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.MAILBOX_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MailboxAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = mailbox_accounts.reactivate_mailbox_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc
    return mailbox_accounts.mailbox_account_response(account)


@router.post(
    "/mailbox-accounts/{account_id}/retrieve",
    response_model=InboundRetrievalResponse,
    summary="Perform bounded, read-only IMAP message retrieval",
)
def retrieve_mailbox_messages(
    account_id: uuid.UUID,
    payload: InboundRetrievalRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.INBOUND_MESSAGES_RETRIEVE)
    ),
    db: Session = Depends(get_db),
) -> InboundRetrievalResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        return mailbox_accounts.retrieve_messages(
            db,
            account=account,
            request=payload,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _mailbox_error(exc) from exc


@router.get(
    "/inbound-messages",
    response_model=list[InboundMessageResponse],
    summary="List retrieved inbound messages",
)
def read_inbound_messages(
    response: Response,
    mailbox_account_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.INBOUND_MESSAGES_READ)
    ),
    db: Session = Depends(get_db),
) -> list[InboundMessageResponse]:
    if mailbox_account_id is not None:
        _get_account_or_404(
            db,
            workspace_id=access.workspace.id,
            account_id=mailbox_account_id,
        )
    messages = mailbox_accounts.list_inbound_messages(
        db,
        workspace_id=access.workspace.id,
        mailbox_account_id=mailbox_account_id,
        limit=limit,
        offset=offset,
    )
    total = mailbox_accounts.count_inbound_messages(
        db,
        workspace_id=access.workspace.id,
        mailbox_account_id=mailbox_account_id,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        InboundMessageResponse.model_validate(message) for message in messages
    ]


@router.get(
    "/inbound-messages/{message_id}",
    response_model=InboundMessageResponse,
    summary="Get one retrieved inbound message",
)
def read_inbound_message(
    message_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.INBOUND_MESSAGES_READ)
    ),
    db: Session = Depends(get_db),
) -> InboundMessageResponse:
    message = mailbox_accounts.get_inbound_message(
        db,
        workspace_id=access.workspace.id,
        message_id=message_id,
    )
    if message is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inbound message not found",
        )
    return InboundMessageResponse.model_validate(message)
