import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import WorkspaceAccess, require_workspace_permission
from app.auth.permissions import Permission
from app.db.session import get_db
from app.models.enums import CampaignStatus
from app.models.outreach import ContactSuppression
from app.schemas.followup import (
    FollowUpProgressResponse,
    FollowUpSequenceResponse,
    FollowUpSequenceUpdate,
)
from app.schemas.outreach import (
    CampaignApprovalRequest,
    CampaignApprovalResponse,
    CampaignCreate,
    CampaignDetailResponse,
    CampaignResponse,
    CampaignSenderAssignment,
    CampaignUpdate,
    MessageDraftResponse,
    MessageDraftUpsert,
    RecipientCreate,
    RecipientEligibilityResponse,
    RecipientResponse,
    RecipientReview,
    SuppressionCreate,
    SuppressionResponse,
)
from app.services import followups, outreach
from app.services.errors import (
    CampaignRecipientConflict,
    CampaignStateError,
    CampaignValidationError,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["outreach"])


def _campaign_error(exc: Exception) -> HTTPException:
    if isinstance(exc, CampaignStateError):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "campaign_state_conflict", "message": str(exc)},
        )
    if isinstance(exc, CampaignValidationError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": "campaign_validation_error", "message": str(exc)},
        )
    if isinstance(exc, CampaignRecipientConflict):
        return HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "campaign_recipient_conflict",
                "message": str(exc),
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
            "code": "campaign_conflict",
            "message": "The campaign request conflicts with existing data.",
        },
    )


def _get_campaign_or_404(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    campaign_id: uuid.UUID,
):
    campaign = outreach.get_campaign(
        db,
        workspace_id=workspace_id,
        campaign_id=campaign_id,
    )
    if campaign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campaign not found",
        )
    return campaign


def _get_recipient_or_404(
    db: Session,
    *,
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
):
    recipient = outreach.get_campaign_recipient(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    if recipient is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campaign recipient not found",
        )
    return recipient


@router.get(
    "/campaigns",
    response_model=list[CampaignResponse],
    summary="List workspace outreach campaigns",
)
def read_campaigns(
    response: Response,
    campaign_status: CampaignStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[CampaignResponse]:
    campaigns = outreach.list_campaigns(
        db,
        workspace_id=access.workspace.id,
        status=campaign_status,
        search=search,
        limit=limit,
        offset=offset,
    )
    total = outreach.count_campaigns(
        db,
        workspace_id=access.workspace.id,
        status=campaign_status,
        search=search,
    )
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [CampaignResponse.model_validate(campaign) for campaign in campaigns]


@router.post(
    "/campaigns",
    response_model=CampaignDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a draft outreach campaign",
)
def create_campaign(
    payload: CampaignCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    try:
        campaign = outreach.create_campaign(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.get(
    "/campaigns/{campaign_id}",
    response_model=CampaignDetailResponse,
    summary="Get an outreach campaign",
)
def read_campaign(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    return outreach.campaign_detail(db, campaign=campaign)


@router.patch(
    "/campaigns/{campaign_id}",
    response_model=CampaignDetailResponse,
    summary="Update draft campaign details",
)
def update_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.update_campaign(
            db,
            campaign=campaign,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.put(
    "/campaigns/{campaign_id}/sender-account",
    response_model=CampaignDetailResponse,
    summary="Assign an active, connected SMTP sender account",
)
def assign_campaign_sender_account(
    campaign_id: uuid.UUID,
    payload: CampaignSenderAssignment,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.assign_sender_account(
            db,
            campaign=campaign,
            sender_account_id=payload.sender_account_id,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.get(
    "/campaigns/{campaign_id}/recipients",
    response_model=list[RecipientResponse],
    summary="List campaign recipients",
)
def read_recipients(
    campaign_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[RecipientResponse]:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    recipients = outreach.list_recipients(
        db,
        campaign_id=campaign.id,
        limit=limit,
        offset=offset,
    )
    total = outreach.count_recipients(db, campaign_id=campaign.id)
    response.headers["X-Total-Count"] = str(total)
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        RecipientResponse.model_validate(recipient) for recipient in recipients
    ]


@router.post(
    "/campaigns/{campaign_id}/recipients",
    response_model=RecipientResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a workspace contact as a campaign recipient",
)
def add_recipient(
    campaign_id: uuid.UUID,
    payload: RecipientCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> RecipientResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        recipient = outreach.add_recipient(
            db,
            campaign=campaign,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return RecipientResponse.model_validate(recipient)


@router.get(
    "/campaigns/{campaign_id}/recipients/{recipient_id}/eligibility",
    response_model=RecipientEligibilityResponse,
    summary="Evaluate a recipient's current outreach eligibility",
)
def read_recipient_eligibility(
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> RecipientEligibilityResponse:
    _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    recipient = _get_recipient_or_404(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    return outreach.recipient_eligibility_response(
        db,
        workspace_id=access.workspace.id,
        recipient=recipient,
    )


@router.post(
    "/campaigns/{campaign_id}/recipients/{recipient_id}/review",
    response_model=RecipientResponse,
    summary="Approve or exclude a pending campaign recipient",
)
def review_recipient(
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
    payload: RecipientReview,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> RecipientResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    recipient = _get_recipient_or_404(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    try:
        recipient = outreach.review_recipient(
            db,
            campaign=campaign,
            recipient=recipient,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return RecipientResponse.model_validate(recipient)


@router.delete(
    "/campaigns/{campaign_id}/recipients/{recipient_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a campaign recipient before approval",
)
def remove_recipient(
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> Response:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    recipient = _get_recipient_or_404(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    try:
        outreach.remove_recipient(
            db,
            campaign=campaign,
            recipient=recipient,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/campaigns/{campaign_id}/recipients/{recipient_id}/message-draft",
    response_model=MessageDraftResponse,
    summary="Get a campaign recipient's message draft",
)
def read_message_draft(
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> MessageDraftResponse:
    _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    _get_recipient_or_404(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    draft = outreach.get_message_draft(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    if draft is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message draft not found",
        )
    return MessageDraftResponse.model_validate(draft)


@router.put(
    "/campaigns/{campaign_id}/recipients/{recipient_id}/message-draft",
    response_model=MessageDraftResponse,
    summary="Create or update a campaign recipient's message draft",
)
def upsert_message_draft(
    campaign_id: uuid.UUID,
    recipient_id: uuid.UUID,
    payload: MessageDraftUpsert,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> MessageDraftResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    recipient = _get_recipient_or_404(
        db,
        campaign_id=campaign_id,
        recipient_id=recipient_id,
    )
    try:
        draft = outreach.upsert_message_draft(
            db,
            campaign=campaign,
            recipient=recipient,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return MessageDraftResponse.model_validate(draft)


@router.get(
    "/campaigns/{campaign_id}/follow-up-sequence",
    response_model=FollowUpSequenceResponse,
    summary="Read the campaign's finite follow-up sequence",
)
def read_follow_up_sequence(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> FollowUpSequenceResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    return followups.sequence_response(db, campaign=campaign)


@router.put(
    "/campaigns/{campaign_id}/follow-up-sequence",
    response_model=FollowUpSequenceResponse,
    summary="Replace the campaign's finite follow-up sequence",
)
def update_follow_up_sequence(
    campaign_id: uuid.UUID,
    payload: FollowUpSequenceUpdate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> FollowUpSequenceResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        followups.update_sequence(
            db,
            campaign=campaign,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    db.refresh(campaign)
    return followups.sequence_response(db, campaign=campaign)


@router.get(
    "/campaigns/{campaign_id}/follow-up-progress",
    response_model=list[FollowUpProgressResponse],
    summary="Read per-recipient follow-up progression and step outcomes",
)
def read_follow_up_progress(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[FollowUpProgressResponse]:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    return followups.progress_responses(
        db,
        workspace_id=campaign.workspace_id,
        campaign_id=campaign.id,
    )


@router.post(
    "/campaigns/{campaign_id}/submit-review",
    response_model=CampaignDetailResponse,
    summary="Submit a prepared campaign for review",
)
def submit_campaign(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.submit_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.post(
    "/campaigns/{campaign_id}/approve",
    response_model=CampaignDetailResponse,
    summary="Approve a campaign revision",
)
def approve_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignApprovalRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.approve_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            comment=payload.comment,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.post(
    "/campaigns/{campaign_id}/reject",
    response_model=CampaignDetailResponse,
    summary="Reject a campaign revision and return it to draft",
)
def reject_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignApprovalRequest,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_APPROVE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.reject_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
            comment=payload.comment,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.post(
    "/campaigns/{campaign_id}/pause",
    response_model=CampaignDetailResponse,
    summary="Pause an active campaign",
)
def pause_campaign(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.pause_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.post(
    "/campaigns/{campaign_id}/cancel",
    response_model=CampaignDetailResponse,
    summary="Cancel a campaign",
)
def cancel_campaign(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> CampaignDetailResponse:
    campaign = _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    try:
        campaign = outreach.cancel_campaign(
            db,
            campaign=campaign,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return outreach.campaign_detail(db, campaign=campaign)


@router.get(
    "/campaigns/{campaign_id}/approvals",
    response_model=list[CampaignApprovalResponse],
    summary="List campaign approval history",
)
def read_approvals(
    campaign_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[CampaignApprovalResponse]:
    _get_campaign_or_404(
        db,
        workspace_id=access.workspace.id,
        campaign_id=campaign_id,
    )
    return [
        CampaignApprovalResponse.model_validate(approval)
        for approval in outreach.list_approvals(
            db,
            campaign_id=campaign_id,
        )
    ]


@router.get(
    "/outreach-suppressions",
    response_model=list[SuppressionResponse],
    summary="List workspace email suppressions",
)
def read_suppressions(
    response: Response,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_READ)
    ),
    db: Session = Depends(get_db),
) -> list[SuppressionResponse]:
    suppressions = outreach.list_suppressions(
        db,
        workspace_id=access.workspace.id,
        limit=limit,
        offset=offset,
    )
    response.headers["X-Limit"] = str(limit)
    response.headers["X-Offset"] = str(offset)
    return [
        SuppressionResponse.model_validate(suppression)
        for suppression in suppressions
    ]


@router.post(
    "/outreach-suppressions",
    response_model=SuppressionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Suppress an email address in this workspace",
)
def create_suppression(
    payload: SuppressionCreate,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> SuppressionResponse:
    try:
        suppression = outreach.create_suppression(
            db,
            workspace_id=access.workspace.id,
            payload=payload,
            actor_user_id=access.membership.user_id,
            actor_membership_id=access.membership.id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return SuppressionResponse.model_validate(suppression)


@router.delete(
    "/outreach-suppressions/{suppression_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an email suppression",
)
def delete_suppression(
    suppression_id: uuid.UUID,
    access: WorkspaceAccess = Depends(
        require_workspace_permission(Permission.CAMPAIGNS_MANAGE)
    ),
    db: Session = Depends(get_db),
) -> Response:
    suppression = db.scalar(
        select(ContactSuppression).where(
            ContactSuppression.id == suppression_id,
            ContactSuppression.workspace_id == access.workspace.id,
        )
    )
    if suppression is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Suppression not found",
        )
    try:
        outreach.delete_suppression(
            db,
            suppression=suppression,
            actor_user_id=access.membership.user_id,
        )
    except Exception as exc:
        raise _campaign_error(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
