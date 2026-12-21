import uuid
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.enums import (
    AuditEventType,
    LeadStatus,
    MembershipStatus,
    QualificationStatus,
)
from app.models.icp import ICPProfile
from app.models.intelligence import Contact, Organisation
from app.models.lead import WorkspaceLead
from app.models.workspace import WorkspaceMembership
from app.schemas.intelligence import LeadCreate, LeadQualify, LeadUpdate
from app.services.audit import record_audit_event
from app.services.errors import DuplicateRecordError
from app.services.intelligence import get_contact, get_organisation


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


def _resolve_references(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
) -> tuple[Organisation | None, Contact | None]:
    organisation = None
    contact = None
    if organisation_id is not None:
        organisation = get_organisation(
            db,
            workspace_id=workspace_id,
            organisation_id=organisation_id,
        )
        if organisation is None:
            raise ValueError("Organisation not found")
        if organisation.archived_at is not None:
            raise ValueError("Cannot attach an archived organisation")
    if contact_id is not None:
        contact = get_contact(
            db,
            workspace_id=workspace_id,
            contact_id=contact_id,
        )
        if contact is None:
            raise ValueError("Contact not found")
        if contact.archived_at is not None:
            raise ValueError("Cannot attach an archived contact")
    return organisation, contact


def _validate_assignee(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    membership_id: uuid.UUID | None,
) -> None:
    if membership_id is None:
        return
    if _active_membership(
        db,
        workspace_id=workspace_id,
        membership_id=membership_id,
    ) is None:
        raise ValueError("Assigned member is not an active member of this workspace")


def get_lead(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
) -> WorkspaceLead | None:
    return db.scalar(
        select(WorkspaceLead).where(
            WorkspaceLead.id == lead_id,
            WorkspaceLead.workspace_id == workspace_id,
        )
    )


def list_leads(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    status: LeadStatus | None = None,
    search: str | None = None,
    include_archived: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> list[WorkspaceLead]:
    query = select(WorkspaceLead).where(WorkspaceLead.workspace_id == workspace_id)
    if not include_archived:
        query = query.where(WorkspaceLead.archived_at.is_(None))
    if status is not None:
        query = query.where(WorkspaceLead.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(WorkspaceLead.display_name.ilike(term))
    query = (
        query.order_by(WorkspaceLead.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(query).all())


def _lead_duplicate_candidates(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
    exclude_id: uuid.UUID | None = None,
) -> list[dict[str, str]]:
    conditions = []
    if organisation_id is not None:
        conditions.append(WorkspaceLead.organisation_id == organisation_id)
    if contact_id is not None:
        conditions.append(WorkspaceLead.contact_id == contact_id)
    if not conditions:
        return []

    query = select(WorkspaceLead).where(
        WorkspaceLead.workspace_id == workspace_id,
        WorkspaceLead.archived_at.is_(None),
        or_(*conditions),
    )
    if exclude_id is not None:
        query = query.where(WorkspaceLead.id != exclude_id)
    return [
        {"id": str(lead.id), "name": lead.display_name, "reason": "active lead"}
        for lead in db.scalars(query.limit(5)).all()
    ]


def create_lead(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: LeadCreate,
    actor_user_id: uuid.UUID | None = None,
) -> WorkspaceLead:
    organisation, contact = _resolve_references(
        db,
        workspace_id=workspace_id,
        organisation_id=payload.organisation_id,
        contact_id=payload.contact_id,
    )
    _validate_assignee(
        db,
        workspace_id=workspace_id,
        membership_id=payload.assigned_member_id,
    )

    if not payload.allow_duplicate:
        candidates = _lead_duplicate_candidates(
            db,
            workspace_id=workspace_id,
            organisation_id=payload.organisation_id,
            contact_id=payload.contact_id,
        )
        if candidates:
            labels = ", ".join(
                f"{candidate['name']} ({candidate['id']})" for candidate in candidates
            )
            raise DuplicateRecordError(
                f"An active lead already exists for this record: {labels}. "
                "Open the existing lead or resend with allow_duplicate=true.",
                candidates=candidates,
            )

    display_name = payload.display_name
    if not display_name:
        if contact is not None:
            display_name = contact.full_name
        elif organisation is not None:
            display_name = organisation.name
    if not display_name:
        raise ValueError("Lead display name or an organisation/contact is required")

    values = payload.model_dump(
        exclude={"allow_duplicate", "display_name", "organisation_id", "contact_id"}
    )
    lead = WorkspaceLead(
        workspace_id=workspace_id,
        display_name=display_name,
        organisation_id=organisation.id if organisation else None,
        contact_id=contact.id if contact else None,
        last_activity_at=_now(),
        **values,
    )
    db.add(lead)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.LEAD_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(lead)
    return lead


def update_lead(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
    payload: LeadUpdate,
    actor_user_id: uuid.UUID | None = None,
) -> WorkspaceLead:
    values = payload.model_dump(exclude_unset=True, exclude={"archived"})

    if "organisation_id" in values or "contact_id" in values:
        _resolve_references(
            db,
            workspace_id=workspace_id,
            organisation_id=values.get("organisation_id", lead.organisation_id),
            contact_id=values.get("contact_id", lead.contact_id),
        )
        candidates = _lead_duplicate_candidates(
            db,
            workspace_id=workspace_id,
            organisation_id=values.get("organisation_id", lead.organisation_id),
            contact_id=values.get("contact_id", lead.contact_id),
            exclude_id=lead.id,
        )
        if candidates:
            labels = ", ".join(
                f"{candidate['name']} ({candidate['id']})" for candidate in candidates
            )
            raise DuplicateRecordError(
                f"Another active lead already exists for this record: {labels}.",
                candidates=candidates,
            )
    if "assigned_member_id" in values:
        _validate_assignee(
            db,
            workspace_id=workspace_id,
            membership_id=values["assigned_member_id"],
        )
    if "display_name" in values:
        if values["display_name"] is None:
            raise ValueError("Lead display name cannot be blank")
    for required in ("status", "priority"):
        if required in values and values[required] is None:
            raise ValueError(f"Lead {required} cannot be blank")
    for key, value in values.items():
        setattr(lead, key, value)

    if "archived" in payload.model_fields_set:
        lead.archived_at = _now() if payload.archived else None
    if (
        {"status", "notes", "priority", "assigned_member_id"} & values.keys()
        or "archived" in payload.model_fields_set
    ) and "last_activity_at" not in values:
        lead.last_activity_at = _now()

    try:
        record_audit_event(
            db,
            AuditEventType.LEAD_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(lead)
    return lead


def qualify_lead(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
    payload: LeadQualify,
    actor_user_id: uuid.UUID | None = None,
) -> WorkspaceLead:
    if payload.icp_id is not None:
        icp = db.scalar(
            select(ICPProfile).where(
                ICPProfile.id == payload.icp_id,
                ICPProfile.workspace_id == workspace_id,
            )
        )
        if icp is None:
            raise ValueError("ICP not found")

    previous_status = lead.qualification_status
    previous_method = lead.qualification_method

    lead.qualification_status = payload.qualification_status
    lead.qualification_method = payload.qualification_method
    lead.qualification_reason = payload.qualification_reason
    lead.qualification_notes = payload.qualification_notes
    lead.icp_id = payload.icp_id
    lead.matched_criteria = payload.matched_criteria
    lead.unknown_criteria = payload.unknown_criteria
    lead.mismatched_criteria = payload.mismatched_criteria
    lead.qualified_at = (
        None
        if payload.qualification_status == QualificationStatus.UNREVIEWED
        else _now()
    )
    lead.last_activity_at = _now()

    try:
        record_audit_event(
            db,
            AuditEventType.LEAD_QUALIFIED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
            event_data={
                "previous_status": previous_status.value,
                "new_status": payload.qualification_status.value,
                "previous_method": (
                    previous_method.value if previous_method is not None else None
                ),
                "method": payload.qualification_method.value,
                "icp_id": str(payload.icp_id) if payload.icp_id else None,
                "matched_count": len(payload.matched_criteria),
                "unknown_count": len(payload.unknown_criteria),
                "mismatched_count": len(payload.mismatched_criteria),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(lead)
    return lead

    # Best-effort: supported workflow trigger. Never breaks qualification.
    if payload.qualification_status == QualificationStatus.QUALIFIED:
        try:
            from app.services import workflow_triggers

            workflow_triggers.dispatch_prospect_qualified_trigger(
                db,
                workspace_id=workspace_id,
                lead_id=lead.id,
                actor_user_id=actor_user_id,
            )
        except Exception:
            pass

