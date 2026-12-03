import uuid
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.normalisation import (
    normalize_domain,
    normalize_organisation_name,
    normalize_person_name,
)
from app.models.enums import AuditEventType, EmploymentStatus, SourceStatus
from app.models.intelligence import (
    Contact,
    ContactOrganisation,
    DataSource,
    Organisation,
    SourceObservation,
)
from app.schemas.intelligence import (
    ContactCreate,
    ContactUpdate,
    DataSourceCreate,
    DataSourceUpdate,
    EmploymentCreate,
    EmploymentUpdate,
    OrganisationCreate,
    OrganisationUpdate,
    SourceObservationCreate,
    SourceObservationUpdate,
)
from app.services.audit import record_audit_event
from app.services.errors import (
    DuplicateRecordError,
    EmploymentConflictError,
    RecordNotWritableError,
)

_CANDIDATE_LIMIT = 5


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _visible(model, workspace_id: uuid.UUID):
    return or_(
        model.owner_workspace_id.is_(None),
        model.owner_workspace_id == workspace_id,
    )


def _writable(record, workspace_id: uuid.UUID) -> None:
    if record.owner_workspace_id != workspace_id:
        raise RecordNotWritableError(
            "This shared record cannot be modified through a workspace endpoint"
        )


def _candidate(record: Organisation | Contact, *, reason: str) -> dict[str, str]:
    name = record.name if isinstance(record, Organisation) else record.full_name
    return {"id": str(record.id), "name": name, "reason": reason}


def _format_duplicate_message(entity: str, candidates: list[dict[str, str]]) -> str:
    labels = ", ".join(
        f"{candidate['name']} ({candidate['id']})" for candidate in candidates
    )
    return (
        f"Possible duplicate {entity}: {labels}. "
        "Review the existing record or resend with allow_duplicate=true."
    )


# ---------------------------------------------------------------------------
# Organisations
# ---------------------------------------------------------------------------


def organisation_duplicate_candidates(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    name: str,
    website_url: str | None,
    country: str | None,
    exclude_id: uuid.UUID | None = None,
) -> list[dict[str, str]]:
    normalized_name = normalize_organisation_name(name)
    normalized_domain = normalize_domain(website_url)
    conditions = [Organisation.normalized_name == normalized_name]
    if normalized_domain:
        conditions.append(Organisation.normalized_domain == normalized_domain)
    query = select(Organisation).where(
        _visible(Organisation, workspace_id),
        Organisation.archived_at.is_(None),
        or_(*conditions),
    )
    if exclude_id is not None:
        query = query.where(Organisation.id != exclude_id)
    matches = list(db.scalars(query.limit(20)).all())

    candidates: list[dict[str, str]] = []
    for match in matches:
        if normalized_domain and match.normalized_domain == normalized_domain:
            reason = "same website domain"
        elif (
            match.normalized_name == normalized_name
            and (country is None or match.country is None or match.country == country)
        ):
            reason = "same normalised name and compatible country"
        else:
            continue
        candidates.append(_candidate(match, reason=reason))
        if len(candidates) >= _CANDIDATE_LIMIT:
            break
    return candidates


def create_organisation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: OrganisationCreate,
    actor_user_id: uuid.UUID | None = None,
) -> Organisation:
    if not payload.allow_duplicate:
        candidates = organisation_duplicate_candidates(
            db,
            workspace_id=workspace_id,
            name=payload.name,
            website_url=payload.website_url,
            country=payload.country,
        )
        if candidates:
            raise DuplicateRecordError(
                _format_duplicate_message("organisation", candidates),
                candidates=candidates,
            )

    values = payload.model_dump(exclude={"allow_duplicate"})
    now = _now()
    organisation = Organisation(
        owner_workspace_id=workspace_id,
        normalized_name=normalize_organisation_name(values["name"]),
        normalized_domain=normalize_domain(values.get("website_url")),
        first_observed_at=now,
        last_observed_at=now,
        **values,
    )
    db.add(organisation)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.ORGANISATION_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="organisation",
            target_id=str(organisation.id),
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(organisation)
    return organisation


def get_organisation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
) -> Organisation | None:
    return db.scalar(
        select(Organisation).where(
            Organisation.id == organisation_id,
            _visible(Organisation, workspace_id),
        )
    )


def list_organisations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    search: str | None = None,
    include_archived: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> list[Organisation]:
    query = select(Organisation).where(_visible(Organisation, workspace_id))
    if not include_archived:
        query = query.where(Organisation.archived_at.is_(None))
    if search:
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Organisation.name.ilike(term),
                Organisation.normalized_name.ilike(term),
                Organisation.normalized_domain.ilike(term),
            )
        )
    query = query.order_by(Organisation.name.asc()).limit(limit).offset(offset)
    return list(db.scalars(query).all())


def update_organisation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation: Organisation,
    payload: OrganisationUpdate,
    actor_user_id: uuid.UUID | None = None,
) -> Organisation:
    _writable(organisation, workspace_id)
    values = payload.model_dump(exclude_unset=True, exclude={"archived"})
    if "name" in values and values["name"] is None:
        raise ValueError("Organisation name cannot be blank")
    for key, value in values.items():
        setattr(organisation, key, value)

    if "name" in values and values["name"] is not None:
        organisation.normalized_name = normalize_organisation_name(values["name"])
    if "website_url" in values:
        organisation.normalized_domain = normalize_domain(values["website_url"])
    if "archived" in payload.model_fields_set:
        organisation.archived_at = _now() if payload.archived else None

    organisation.last_observed_at = _now()
    try:
        record_audit_event(
            db,
            AuditEventType.ORGANISATION_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="organisation",
            target_id=str(organisation.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(organisation)
    return organisation


# ---------------------------------------------------------------------------
# Contacts
# ---------------------------------------------------------------------------


def contact_duplicate_candidates(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    full_name: str,
    email: str | None,
    profile_url: str | None,
    exclude_id: uuid.UUID | None = None,
) -> list[dict[str, str]]:
    conditions = []
    normalized_email = email.strip().lower() if email else None
    normalized_profile = profile_url.rstrip("/") if profile_url else None
    if normalized_email:
        conditions.append(Contact.normalized_email == normalized_email)
    if normalized_profile:
        conditions.append(Contact.normalized_profile_url == normalized_profile)
    if not conditions:
        return []

    query = select(Contact).where(
        _visible(Contact, workspace_id),
        Contact.archived_at.is_(None),
        or_(*conditions),
    )
    if exclude_id is not None:
        query = query.where(Contact.id != exclude_id)
    matches = list(db.scalars(query.limit(20)).all())

    candidates: list[dict[str, str]] = []
    for match in matches:
        if normalized_email and match.normalized_email == normalized_email:
            reason = "same professional email"
        elif normalized_profile and match.normalized_profile_url == normalized_profile:
            reason = "same professional profile URL"
        else:
            continue
        candidates.append(_candidate(match, reason=reason))
        if len(candidates) >= _CANDIDATE_LIMIT:
            break
    return candidates


def _compose_full_name(
    *,
    full_name: str | None,
    first_name: str | None,
    last_name: str | None,
) -> str:
    if full_name:
        return full_name.strip()
    parts = [part.strip() for part in (first_name, last_name) if part and part.strip()]
    return " ".join(parts)


def create_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: ContactCreate,
    actor_user_id: uuid.UUID | None = None,
) -> Contact:
    if not payload.allow_duplicate:
        candidates = contact_duplicate_candidates(
            db,
            workspace_id=workspace_id,
            full_name=payload.full_name or "",
            email=payload.email,
            profile_url=payload.profile_url,
        )
        if candidates:
            raise DuplicateRecordError(
                _format_duplicate_message("contact", candidates),
                candidates=candidates,
            )

    values = payload.model_dump(exclude={"allow_duplicate"})
    values["full_name"] = _compose_full_name(
        full_name=values.get("full_name"),
        first_name=values.get("first_name"),
        last_name=values.get("last_name"),
    )
    now = _now()
    contact = Contact(
        owner_workspace_id=workspace_id,
        normalized_name=normalize_person_name(values["full_name"]),
        normalized_email=(values.get("email") or None),
        normalized_profile_url=(
            (values.get("profile_url") or "").rstrip("/") or None
        ),
        first_observed_at=now,
        last_observed_at=now,
        **values,
    )
    db.add(contact)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.CONTACT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact",
            target_id=str(contact.id),
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    db.refresh(contact)
    return contact


def get_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID,
) -> Contact | None:
    return db.scalar(
        select(Contact).where(
            Contact.id == contact_id,
            _visible(Contact, workspace_id),
        )
    )


def list_contacts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    search: str | None = None,
    include_archived: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> list[Contact]:
    query = select(Contact).where(_visible(Contact, workspace_id))
    if not include_archived:
        query = query.where(Contact.archived_at.is_(None))
    if search:
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Contact.full_name.ilike(term),
                Contact.normalized_name.ilike(term),
                Contact.normalized_email.ilike(term),
            )
        )
    query = query.order_by(Contact.full_name.asc()).limit(limit).offset(offset)
    return list(db.scalars(query).all())


def update_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact: Contact,
    payload: ContactUpdate,
    actor_user_id: uuid.UUID | None = None,
) -> Contact:
    _writable(contact, workspace_id)
    values = payload.model_dump(exclude_unset=True, exclude={"archived"})
    if (
        "email_verification_status" in values
        and values["email_verification_status"] is None
    ):
        raise ValueError("Email verification status cannot be blank")
    for key, value in values.items():
        setattr(contact, key, value)

    if {"full_name", "first_name", "last_name"} & values.keys():
        if values.get("full_name"):
            contact.full_name = values["full_name"]
        else:
            contact.full_name = _compose_full_name(
                full_name=None,
                first_name=contact.first_name,
                last_name=contact.last_name,
            )
        if not contact.full_name:
            raise ValueError("A contact full name or first/last name is required")
        contact.normalized_name = normalize_person_name(contact.full_name)
    if "email" in values:
        contact.normalized_email = values["email"] or None
    if "profile_url" in values:
        contact.normalized_profile_url = (
            (values["profile_url"] or "").rstrip("/") or None
        )
    if "archived" in payload.model_fields_set:
        contact.archived_at = _now() if payload.archived else None

    contact.last_observed_at = _now()
    try:
        record_audit_event(
            db,
            AuditEventType.CONTACT_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact",
            target_id=str(contact.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(contact)
    return contact


# ---------------------------------------------------------------------------
# Employment relationships
# ---------------------------------------------------------------------------


def _current_employment(
    db: Session,
    *,
    contact_id: uuid.UUID,
    exclude_id: uuid.UUID | None = None,
) -> ContactOrganisation | None:
    query = select(ContactOrganisation).where(
        ContactOrganisation.contact_id == contact_id,
        ContactOrganisation.employment_status == EmploymentStatus.CURRENT,
    )
    if exclude_id is not None:
        query = query.where(ContactOrganisation.id != exclude_id)
    return db.scalar(query)


def create_employment(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact: Contact,
    payload: EmploymentCreate,
    actor_user_id: uuid.UUID | None = None,
) -> ContactOrganisation:
    _writable(contact, workspace_id)
    organisation = get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=payload.organisation_id,
    )
    if organisation is None:
        raise ValueError("Organisation not found")
    if organisation.archived_at is not None:
        raise ValueError("Cannot link an archived organisation")

    if payload.employment_status == EmploymentStatus.CURRENT:
        existing = _current_employment(db, contact_id=contact.id)
        if existing is not None:
            raise EmploymentConflictError(
                "This contact already has a current employment record "
                f"({existing.id}). End it before adding another current role."
            )

    values = payload.model_dump(exclude={"organisation_id"})
    now = _now()
    employment = ContactOrganisation(
        owner_workspace_id=workspace_id,
        contact_id=contact.id,
        organisation_id=organisation.id,
        first_observed_at=now,
        last_observed_at=now,
        **values,
    )
    db.add(employment)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.EMPLOYMENT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact_organisation",
            target_id=str(employment.id),
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmploymentConflictError(
            "This contact already has a current employment record"
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(employment)
    return employment


def get_employment(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    employment_id: uuid.UUID,
) -> ContactOrganisation | None:
    return db.scalar(
        select(ContactOrganisation).where(
            ContactOrganisation.id == employment_id,
            _visible(ContactOrganisation, workspace_id),
        )
    )


def list_employments(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID,
) -> list[ContactOrganisation]:
    return list(
        db.scalars(
            select(ContactOrganisation)
            .where(
                ContactOrganisation.contact_id == contact_id,
                _visible(ContactOrganisation, workspace_id),
            )
            .order_by(
                ContactOrganisation.employment_status.asc(),
                ContactOrganisation.start_date.desc().nullslast(),
            )
        ).all()
    )


def update_employment(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    employment: ContactOrganisation,
    payload: EmploymentUpdate,
    actor_user_id: uuid.UUID | None = None,
) -> ContactOrganisation:
    _writable(employment, workspace_id)
    values = payload.model_dump(exclude_unset=True)
    if "employment_status" in values and values["employment_status"] is None:
        raise ValueError("Employment status cannot be blank")
    for key, value in values.items():
        setattr(employment, key, value)

    if employment.start_date and employment.end_date:
        if employment.end_date < employment.start_date:
            raise ValueError("End date cannot be before start date")

    if employment.employment_status == EmploymentStatus.CURRENT:
        existing = _current_employment(
            db,
            contact_id=employment.contact_id,
            exclude_id=employment.id,
        )
        if existing is not None:
            raise EmploymentConflictError(
                "This contact already has a current employment record "
                f"({existing.id}). End it before adding another current role."
            )

    employment.last_observed_at = _now()
    try:
        record_audit_event(
            db,
            AuditEventType.EMPLOYMENT_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact_organisation",
            target_id=str(employment.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmploymentConflictError(
            "This contact already has a current employment record"
        ) from exc
    except Exception:
        db.rollback()
        raise
    db.refresh(employment)
    return employment


# ---------------------------------------------------------------------------
# Data sources and provenance observations
# ---------------------------------------------------------------------------


def create_data_source(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: DataSourceCreate,
    actor_user_id: uuid.UUID | None = None,
) -> DataSource:
    source = DataSource(
        owner_workspace_id=workspace_id,
        **payload.model_dump(),
    )
    db.add(source)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.DATA_SOURCE_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="data_source",
            target_id=str(source.id),
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(source)
    return source


def get_data_source(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    source_id: uuid.UUID,
) -> DataSource | None:
    return db.scalar(
        select(DataSource).where(
            DataSource.id == source_id,
            _visible(DataSource, workspace_id),
        )
    )


def list_data_sources(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    limit: int = 100,
    offset: int = 0,
) -> list[DataSource]:
    return list(
        db.scalars(
            select(DataSource)
            .where(_visible(DataSource, workspace_id))
            .order_by(DataSource.name.asc())
            .limit(limit)
            .offset(offset)
        ).all()
    )


def update_data_source(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    source: DataSource,
    payload: DataSourceUpdate,
    actor_user_id: uuid.UUID | None = None,
) -> DataSource:
    _writable(source, workspace_id)
    values = payload.model_dump(exclude_unset=True)
    for required in ("name", "source_type", "status"):
        if required in values and values[required] is None:
            raise ValueError(f"{required.replace('_', ' ').title()} cannot be blank")
    for key, value in values.items():
        setattr(source, key, value)
    try:
        record_audit_event(
            db,
            AuditEventType.DATA_SOURCE_UPDATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="data_source",
            target_id=str(source.id),
            event_data={"fields": sorted(values.keys())},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(source)
    return source


def create_source_observation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: SourceObservationCreate,
    actor_user_id: uuid.UUID | None = None,
) -> SourceObservation:
    source = get_data_source(
        db,
        workspace_id=workspace_id,
        source_id=payload.data_source_id,
    )
    if source is None:
        raise ValueError("Data source not found")
    if source.status == SourceStatus.DISABLED:
        raise ValueError("This data source is disabled")

    entity = None
    if payload.entity_type == "organisation" and payload.organisation_id:
        entity = get_organisation(
            db,
            workspace_id=workspace_id,
            organisation_id=payload.organisation_id,
        )
    elif payload.entity_type == "contact" and payload.contact_id:
        entity = get_contact(
            db,
            workspace_id=workspace_id,
            contact_id=payload.contact_id,
        )
    elif payload.entity_type == "employment" and payload.contact_organisation_id:
        entity = get_employment(
            db,
            workspace_id=workspace_id,
            employment_id=payload.contact_organisation_id,
        )
    if entity is None:
        raise ValueError("Observation entity not found")

    observation = SourceObservation(
        owner_workspace_id=workspace_id,
        **payload.model_dump(),
    )
    db.add(observation)

    observed_at = payload.retrieved_at
    if observed_at.tzinfo is None:
        observed_at = observed_at.replace(tzinfo=timezone.utc)
    if entity.last_observed_at is None or entity.last_observed_at < observed_at:
        entity.last_observed_at = observed_at

    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.SOURCE_OBSERVATION_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="source_observation",
            target_id=str(observation.id),
            event_data={"entity_type": payload.entity_type},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(observation)
    return observation


def get_source_observation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    observation_id: uuid.UUID,
) -> SourceObservation | None:
    return db.scalar(
        select(SourceObservation).where(
            SourceObservation.id == observation_id,
            _visible(SourceObservation, workspace_id),
        )
    )


def list_source_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str | None = None,
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[SourceObservation]:
    query = select(SourceObservation).where(
        _visible(SourceObservation, workspace_id)
    )
    if entity_type:
        query = query.where(SourceObservation.entity_type == entity_type)
    if organisation_id:
        query = query.where(SourceObservation.organisation_id == organisation_id)
    if contact_id:
        query = query.where(SourceObservation.contact_id == contact_id)
    if contact_organisation_id:
        query = query.where(
            SourceObservation.contact_organisation_id == contact_organisation_id
        )
    query = (
        query.order_by(SourceObservation.retrieved_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(query).all())


def update_source_observation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    observation: SourceObservation,
    payload: SourceObservationUpdate,
) -> SourceObservation:
    _writable(observation, workspace_id)
    values = payload.model_dump(exclude_unset=True)
    if "confidence" in values and values["confidence"] is None:
        raise ValueError("Confidence cannot be blank")
    for key, value in values.items():
        setattr(observation, key, value)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(observation)
    return observation
