import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.audit import AuditEvent
from app.models.conversation import Conversation
from app.models.enums import (
    AuditEventType,
    MembershipStatus,
    OpportunityStage,
    OpportunityStatus,
)
from app.models.intelligence import Contact, Organisation
from app.models.lead import WorkspaceLead
from app.models.opportunity import Opportunity
from app.models.workspace import WorkspaceMembership
from app.schemas.opportunities import (
    OpportunityCloseRequest,
    OpportunityCreate,
    OpportunityQualifyRequest,
    OpportunityReopenRequest,
    OpportunityStageChange,
    OpportunityUpdate,
)
from app.services.audit import record_audit_event
from app.services.errors import (
    OpportunityDuplicateError,
    OpportunityStateError,
    OpportunityValidationError,
)
from app.services.intelligence import get_contact, get_organisation

_TERMINAL_STATUSES = frozenset(
    {
        OpportunityStatus.WON,
        OpportunityStatus.LOST,
        OpportunityStatus.DISQUALIFIED,
    }
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _active_membership(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    membership_id: uuid.UUID,
) -> WorkspaceMembership | None:
    return db.scalar(
        select(WorkspaceMembership).where(
            WorkspaceMembership.id == membership_id,
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.status == MembershipStatus.ACTIVE,
        )
    )


def _validate_references(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    workspace_lead_id: uuid.UUID | None,
    source_conversation_id: uuid.UUID | None,
    organisation_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
    owner_membership_id: uuid.UUID | None,
) -> tuple[
    WorkspaceLead | None,
    Conversation | None,
    Organisation | None,
    Contact | None,
]:
    lead: WorkspaceLead | None = None
    conversation: Conversation | None = None
    organisation: Organisation | None = None
    contact: Contact | None = None

    if workspace_lead_id is not None:
        lead = db.scalar(
            select(WorkspaceLead).where(
                WorkspaceLead.id == workspace_lead_id,
                WorkspaceLead.workspace_id == workspace_id,
            )
        )
        if lead is None:
            raise OpportunityValidationError("Workspace lead not found")
        if lead.archived_at is not None:
            raise OpportunityValidationError("Cannot attach an archived lead")

    if source_conversation_id is not None:
        conversation = db.scalar(
            select(Conversation).where(
                Conversation.id == source_conversation_id,
                Conversation.workspace_id == workspace_id,
            )
        )
        if conversation is None:
            raise OpportunityValidationError("Source conversation not found")

    resolved_org_id = organisation_id
    resolved_contact_id = contact_id

    if resolved_org_id is None and lead is not None:
        resolved_org_id = lead.organisation_id
    if resolved_org_id is None and conversation is not None:
        resolved_org_id = conversation.organisation_id

    if resolved_contact_id is None and lead is not None:
        resolved_contact_id = lead.contact_id
    if resolved_contact_id is None and conversation is not None:
        resolved_contact_id = conversation.contact_id

    if resolved_org_id is not None:
        organisation = get_organisation(
            db,
            workspace_id=workspace_id,
            organisation_id=resolved_org_id,
        )
        if organisation is None:
            raise OpportunityValidationError("Organisation not found")
        if organisation.archived_at is not None:
            raise OpportunityValidationError("Cannot attach an archived organisation")

    if resolved_contact_id is not None:
        contact = get_contact(
            db,
            workspace_id=workspace_id,
            contact_id=resolved_contact_id,
        )
        if contact is None:
            raise OpportunityValidationError("Contact not found")
        if contact.archived_at is not None:
            raise OpportunityValidationError("Cannot attach an archived contact")

    if owner_membership_id is not None:
        if (
            _active_membership(
                db,
                workspace_id=workspace_id,
                membership_id=owner_membership_id,
            )
            is None
        ):
            raise OpportunityValidationError(
                "Owner is not an active member of this workspace"
            )

    return lead, conversation, organisation, contact


def get_opportunity(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity_id: uuid.UUID,
) -> Opportunity | None:
    return db.scalar(
        select(Opportunity).where(
            Opportunity.id == opportunity_id,
            Opportunity.workspace_id == workspace_id,
        )
    )


def list_opportunities(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: OpportunityStatus | None = None,
    stage: OpportunityStage | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Opportunity]:
    query = select(Opportunity).where(Opportunity.workspace_id == workspace_id)
    if status is not None:
        query = query.where(Opportunity.status == status)
    if stage is not None:
        query = query.where(Opportunity.stage == stage)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(Opportunity.title.ilike(term))
    return list(
        db.scalars(
            query.order_by(Opportunity.created_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def count_opportunities(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: OpportunityStatus | None = None,
    stage: OpportunityStage | None = None,
    search: str | None = None,
) -> int:
    query = select(func.count()).select_from(Opportunity).where(
        Opportunity.workspace_id == workspace_id
    )
    if status is not None:
        query = query.where(Opportunity.status == status)
    if stage is not None:
        query = query.where(Opportunity.stage == stage)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(Opportunity.title.ilike(term))
    return int(db.scalar(query) or 0)


def create_opportunity(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: OpportunityCreate,
    actor_membership: WorkspaceMembership,
    can_qualify: bool = False,
) -> Opportunity:
    if (
        payload.workspace_lead_id is None
        and payload.source_conversation_id is None
        and payload.organisation_id is None
        and payload.contact_id is None
    ):
        raise OpportunityValidationError(
            "An opportunity must reference at least a lead, conversation, organisation, or contact."
        )

    if payload.stage == OpportunityStage.CLOSED:
        raise OpportunityValidationError(
            "New opportunities cannot be created directly in the closed stage."
        )

    if payload.estimated_value is not None and not payload.currency:
        raise OpportunityValidationError(
            "Currency is required when estimated value is provided."
        )

    if payload.confirm_qualified:
        if not can_qualify:
            raise OpportunityValidationError(
                "You do not have permission to confirm opportunity qualification."
            )
        if not payload.qualification_reason or len(payload.qualification_reason.strip()) < 3:
            raise OpportunityValidationError(
                "A qualification reason is required to confirm qualification."
            )

    lead, conversation, organisation, contact = _validate_references(
        db,
        workspace_id=workspace_id,
        workspace_lead_id=payload.workspace_lead_id,
        source_conversation_id=payload.source_conversation_id,
        organisation_id=payload.organisation_id,
        contact_id=payload.contact_id,
        owner_membership_id=payload.owner_membership_id,
    )

    # Prevent accidental duplicate active opportunities from repeated actions
    if conversation is not None:
        existing_conv_opp = db.scalar(
            select(Opportunity).where(
                Opportunity.workspace_id == workspace_id,
                Opportunity.source_conversation_id == conversation.id,
                Opportunity.status.in_([OpportunityStatus.OPEN, OpportunityStatus.QUALIFIED]),
            )
        )
        if existing_conv_opp is not None:
            raise OpportunityDuplicateError(
                "An active opportunity already exists for this conversation.",
                existing_id=str(existing_conv_opp.id),
            )

    if lead is not None and not payload.allow_duplicate:
        existing_lead_opp = db.scalar(
            select(Opportunity).where(
                Opportunity.workspace_id == workspace_id,
                Opportunity.workspace_lead_id == lead.id,
                Opportunity.status.in_([OpportunityStatus.OPEN, OpportunityStatus.QUALIFIED]),
            )
        )
        if existing_lead_opp is not None:
            raise OpportunityDuplicateError(
                "An active opportunity already exists for this lead. Set allow_duplicate=true for a distinct engagement.",
                existing_id=str(existing_lead_opp.id),
            )

    now = _now()
    initial_status = (
        OpportunityStatus.QUALIFIED
        if payload.confirm_qualified
        else OpportunityStatus.OPEN
    )

    opportunity = Opportunity(
        workspace_id=workspace_id,
        workspace_lead_id=lead.id if lead else None,
        organisation_id=organisation.id if organisation else None,
        contact_id=contact.id if contact else None,
        source_conversation_id=conversation.id if conversation else None,
        title=payload.title,
        description=payload.description,
        qualification_reason=payload.qualification_reason,
        estimated_value=payload.estimated_value,
        currency=payload.currency,
        status=initial_status,
        stage=payload.stage,
        owner_membership_id=payload.owner_membership_id or actor_membership.id,
        created_by_membership_id=actor_membership.id,
        confirmed_by_membership_id=(
            actor_membership.id if payload.confirm_qualified else None
        ),
        qualified_at=now if payload.confirm_qualified else None,
    )
    db.add(opportunity)

    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_CREATED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "status": opportunity.status.value,
                "stage": opportunity.stage.value,
                "workspace_lead_id": str(opportunity.workspace_lead_id) if opportunity.workspace_lead_id else None,
                "source_conversation_id": str(opportunity.source_conversation_id) if opportunity.source_conversation_id else None,
                "confirmed_by_membership_id": str(opportunity.confirmed_by_membership_id) if opportunity.confirmed_by_membership_id else None,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise OpportunityDuplicateError(
            "An active opportunity already exists for this source record.",
            existing_id="",
        ) from exc
    except Exception:
        db.rollback()
        raise

    db.refresh(opportunity)
    return opportunity


def update_opportunity(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityUpdate,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError(
            "Closed opportunities cannot be edited directly. Reopen the opportunity first."
        )

    values = payload.model_dump(exclude_unset=True)
    if "organisation_id" in values or "contact_id" in values or "owner_membership_id" in values:
        _validate_references(
            db,
            workspace_id=workspace_id,
            workspace_lead_id=None,
            source_conversation_id=None,
            organisation_id=values.get("organisation_id", opportunity.organisation_id),
            contact_id=values.get("contact_id", opportunity.contact_id),
            owner_membership_id=values.get("owner_membership_id", opportunity.owner_membership_id),
        )

    new_value = values.get("estimated_value", opportunity.estimated_value)
    new_currency = values.get("currency", opportunity.currency)
    if new_value is not None and not new_currency:
        raise OpportunityValidationError(
            "Currency is required when estimated value is set."
        )

    for key, val in values.items():
        setattr(opportunity, key, val)

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_UPDATED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def change_stage(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityStageChange,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError(
            "Cannot change stage of a closed opportunity."
        )
    if payload.stage == OpportunityStage.CLOSED:
        raise OpportunityStateError(
            "Use won, lost, or disqualify actions to move an opportunity to closed."
        )
    if payload.stage == opportunity.stage:
        return opportunity

    previous_stage = opportunity.stage.value
    opportunity.stage = payload.stage

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_STAGE_CHANGED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_stage": previous_stage,
                "new_stage": payload.stage.value,
                "reason": payload.reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def mark_qualified(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityQualifyRequest,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError(
            "Cannot qualify a closed opportunity."
        )
    if opportunity.status == OpportunityStatus.QUALIFIED:
        raise OpportunityStateError(
            "Opportunity is already confirmed as qualified."
        )

    previous_status = opportunity.status.value
    now = _now()
    opportunity.status = OpportunityStatus.QUALIFIED
    opportunity.qualification_reason = payload.qualification_reason
    opportunity.confirmed_by_membership_id = actor_membership.id
    opportunity.qualified_at = now
    if opportunity.stage == OpportunityStage.DISCOVERY:
        opportunity.stage = OpportunityStage.NEEDS_ASSESSMENT

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_QUALIFIED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_status": previous_status,
                "new_status": OpportunityStatus.QUALIFIED.value,
                "confirmed_by_membership_id": str(actor_membership.id),
                "qualified_at": now.isoformat(),
                "qualification_reason": payload.qualification_reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def mark_won(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityCloseRequest,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError("Opportunity is already closed.")

    previous_status = opportunity.status.value
    previous_stage = opportunity.stage.value
    now = _now()

    opportunity.status = OpportunityStatus.WON
    opportunity.stage = OpportunityStage.CLOSED
    opportunity.outcome_reason = payload.outcome_reason
    opportunity.won_at = now
    opportunity.lost_at = None
    opportunity.closed_at = now
    opportunity.closed_by_membership_id = actor_membership.id
    if opportunity.qualified_at is None:
        opportunity.qualified_at = now
        opportunity.confirmed_by_membership_id = actor_membership.id

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_WON,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_status": previous_status,
                "previous_stage": previous_stage,
                "new_status": OpportunityStatus.WON.value,
                "new_stage": OpportunityStage.CLOSED.value,
                "closed_by_membership_id": str(actor_membership.id),
                "won_at": now.isoformat(),
                "outcome_reason": payload.outcome_reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def mark_lost(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityCloseRequest,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError("Opportunity is already closed.")

    previous_status = opportunity.status.value
    previous_stage = opportunity.stage.value
    now = _now()

    opportunity.status = OpportunityStatus.LOST
    opportunity.stage = OpportunityStage.CLOSED
    opportunity.outcome_reason = payload.outcome_reason
    opportunity.lost_at = now
    opportunity.won_at = None
    opportunity.closed_at = now
    opportunity.closed_by_membership_id = actor_membership.id

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_LOST,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_status": previous_status,
                "previous_stage": previous_stage,
                "new_status": OpportunityStatus.LOST.value,
                "new_stage": OpportunityStage.CLOSED.value,
                "closed_by_membership_id": str(actor_membership.id),
                "lost_at": now.isoformat(),
                "outcome_reason": payload.outcome_reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def disqualify(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityCloseRequest,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status in _TERMINAL_STATUSES:
        raise OpportunityStateError("Opportunity is already closed.")

    previous_status = opportunity.status.value
    previous_stage = opportunity.stage.value
    now = _now()

    opportunity.status = OpportunityStatus.DISQUALIFIED
    opportunity.stage = OpportunityStage.CLOSED
    opportunity.outcome_reason = payload.outcome_reason
    opportunity.won_at = None
    opportunity.lost_at = None
    opportunity.closed_at = now
    opportunity.closed_by_membership_id = actor_membership.id

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_DISQUALIFIED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_status": previous_status,
                "previous_stage": previous_stage,
                "new_status": OpportunityStatus.DISQUALIFIED.value,
                "new_stage": OpportunityStage.CLOSED.value,
                "closed_by_membership_id": str(actor_membership.id),
                "closed_at": now.isoformat(),
                "outcome_reason": payload.outcome_reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def reopen_opportunity(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity: Opportunity,
    payload: OpportunityReopenRequest,
    actor_membership: WorkspaceMembership,
) -> Opportunity:
    if opportunity.status not in _TERMINAL_STATUSES:
        raise OpportunityStateError("Only closed opportunities can be reopened.")
    if payload.stage == OpportunityStage.CLOSED:
        raise OpportunityValidationError(
            "Reopened opportunity must be placed in an active stage."
        )

    previous_status = opportunity.status.value
    previous_stage = opportunity.stage.value

    restored_status = (
        OpportunityStatus.QUALIFIED
        if opportunity.qualified_at is not None and previous_status != OpportunityStatus.DISQUALIFIED.value
        else OpportunityStatus.OPEN
    )
    if previous_status == OpportunityStatus.DISQUALIFIED.value:
        opportunity.qualified_at = None
        opportunity.confirmed_by_membership_id = None

    opportunity.status = restored_status
    opportunity.stage = payload.stage
    opportunity.won_at = None
    opportunity.lost_at = None
    opportunity.closed_at = None
    opportunity.closed_by_membership_id = None

    try:
        record_audit_event(
            db,
            AuditEventType.OPPORTUNITY_REOPENED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="opportunity",
            target_id=str(opportunity.id),
            event_data={
                "previous_status": previous_status,
                "previous_stage": previous_stage,
                "new_status": restored_status.value,
                "new_stage": payload.stage.value,
                "reason": payload.reason,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(opportunity)
    return opportunity


def list_history(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    opportunity_id: uuid.UUID,
) -> list[AuditEvent]:
    return list(
        db.scalars(
            select(AuditEvent)
            .where(
                AuditEvent.workspace_id == workspace_id,
                AuditEvent.target_type == "opportunity",
                AuditEvent.target_id == str(opportunity_id),
            )
            .order_by(AuditEvent.created_at.asc())
        ).all()
    )
