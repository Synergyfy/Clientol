import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.schemas.sender_accounts import (
    SenderAccountCreate,
    SenderAccountResponse,
    SenderAccountTestResponse,
    SenderAccountUpdate,
    SenderCredentialsReplace,
)
from app.services import sender_accounts
from app.services.errors import (
    SenderAccountEncryptionError,
    SenderAccountStateError,
    SenderAccountValidationError,
)

router = APIRouter(
    prefix="/workspaces/{workspace_id}/sender-accounts",
    tags=["sender-accounts"],
)


def _sender_error(exc: Exception) -> HTTPException:
    if isinstance(exc, SenderAccountStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "sender_account_state_conflict", "message": str(exc)},
        )
    if isinstance(exc, SenderAccountValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "sender_account_validation_error",
                "message": str(exc),
            },
        )
    if isinstance(exc, SenderAccountEncryptionError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "credential_encryption_unavailable",
                "message": (
                    "Credential encryption is not configured correctly. "
                    "Sender credentials cannot be stored or used."
                ),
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
            "code": "sender_account_conflict",
            "message": "The sender-account request conflicts with existing data.",
        },
    )


def _get_account_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    account_id: uuid.UUID,
):
    account = sender_accounts.get_sender_account(
        db,
        workspace_id=workspace_id,
        account_id=account_id,
    )
    if account is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sender account not found",
        )
    return account


@router.get(
    "",
    response_model=list[SenderAccountResponse],
    summary="List workspace SMTP sender accounts",
)
def read_sender_accounts(
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[SenderAccountResponse]:
    accounts = sender_accounts.list_sender_accounts(
        db,
        workspace_id=access.workspace.id,
        limit=limit,
        offset=offset,
    )
    total = sender_accounts.count_sender_accounts(
        db,
        workspace_id=access.workspace.id,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [sender_accounts.sender_account_response(account) for account in accounts]


@router.post(
    "",
    response_model=SenderAccountResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a workspace SMTP sender account",
)
def create_sender_account(
    payload: SenderAccountCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    try:
        account = sender_accounts.create_sender_account(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc
    return sender_accounts.sender_account_response(account)


@router.get(
    "/{account_id}",
    response_model=SenderAccountResponse,
    summary="Get sender-account metadata without credentials",
)
def read_sender_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_READ)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    return sender_accounts.sender_account_response(account)


@router.patch(
    "/{account_id}",
    response_model=SenderAccountResponse,
    summary="Update sender configuration and invalidate prior connection status",
)
def update_sender_account(
    account_id: uuid.UUID,
    payload: SenderAccountUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = sender_accounts.update_sender_account(
            db,
            account=account,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc
    return sender_accounts.sender_account_response(account)


@router.put(
    "/{account_id}/credentials",
    response_model=SenderAccountResponse,
    summary="Replace SMTP credentials without returning the secret",
)
def replace_credentials(
    account_id: uuid.UUID,
    payload: SenderCredentialsReplace,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = sender_accounts.replace_credentials(
            db,
            account=account,
            password=payload.password.get_secret_value(),
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc
    return sender_accounts.sender_account_response(account)


@router.post(
    "/{account_id}/test",
    response_model=SenderAccountTestResponse,
    summary="Test SMTP connectivity without sending a message",
)
def test_sender_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_TEST)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountTestResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        return sender_accounts.test_sender_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc


@router.post(
    "/{account_id}/suspend",
    response_model=SenderAccountResponse,
    summary="Suspend a sender account",
)
def suspend_sender_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = sender_accounts.suspend_sender_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc
    return sender_accounts.sender_account_response(account)


@router.post(
    "/{account_id}/reactivate",
    response_model=SenderAccountResponse,
    summary="Reactivate a suspended sender account without claiming connectivity",
)
def reactivate_sender_account(
    account_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.SENDER_ACCOUNTS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SenderAccountResponse:
    account = _get_account_or_404(
        db,
        workspace_id=access.workspace.id,
        account_id=account_id,
    )
    try:
        account = sender_accounts.reactivate_sender_account(
            db,
            account=account,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _sender_error(exc) from exc
    return sender_accounts.sender_account_response(account)
