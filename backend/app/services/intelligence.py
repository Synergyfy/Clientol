import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.normalisation import (
    normalize_domain,
    normalize_organisation_name,
    normalize_person_name,
)
from app.models.enums import (
    AuditEventType,
    ConfidenceLevel,
    EmailVerificationStatus,
    EmploymentStatus,
    SourceAccessMethod,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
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


@dataclass(frozen=True)
class ExternalProvenance:
    """Provenance for fields supplied by an approved external source.

    The save workflow builds this from a signed selection token and the current
    source-governance state; callers must not accept it from the browser.
    """

    data_source: DataSource
    source_record_id: str
    access_method: SourceAccessMethod
    retrieved_at: datetime
    confidence: ConfidenceLevel
    fields: dict[str, str | None] = field(default_factory=dict)
    record_url: str | None = None
    last_verified_at: datetime | None = None
    attribution: str | None = None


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


# ---------------------------------------------------------------------------
# Manual and externally supplied provenance
# ---------------------------------------------------------------------------

_MANUAL_SOURCE_NAME = "Clientol manual entry"

_CONTACT_OBSERVATION_FIELDS = {
    "full_name",
    "email",
    "email_verification_status",
    "phone",
    "profile_url",
    "title",
    "job_title",
    "department",
    "seniority",
}

_EMPLOYMENT_OBSERVATION_FIELDS = {
    "organisation_id",
    "job_title",
    "department",
    "seniority",
    "employment_status",
    "start_date",
    "end_date",
}

_EXTERNAL_OBSERVATION_SOURCE_TYPES = {
    SourceType.OFFICIAL_API,
    SourceType.LICENSED_PROVIDER,
    SourceType.APPROVED_PUBLIC_DIRECTORY,
    SourceType.OTHER,
}


def _validate_observation_source(source: DataSource) -> None:
    if source.status == SourceStatus.DISABLED:
        raise ValueError("This data source is disabled")
    if source.source_type in _EXTERNAL_OBSERVATION_SOURCE_TYPES:
        if source.licence_status != SourceLicenceStatus.APPROVED:
            raise ValueError(
                "This data source is not approved for observations"
            )
        if not source.commercial_use_allowed:
            raise ValueError(
                "Commercial use is not permitted for this data source"
            )


def _get_or_create_manual_source(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    actor_user_id: uuid.UUID | None = None,
) -> DataSource:
    source = db.scalar(
        select(DataSource)
        .where(
            DataSource.owner_workspace_id == workspace_id,
            DataSource.source_type == SourceType.MANUAL,
            DataSource.access_method == SourceAccessMethod.MANUAL,
            DataSource.connector_key.is_(None),
            DataSource.status == SourceStatus.ACTIVE,
        )
        .order_by(DataSource.created_at.asc())
        .limit(1)
    )
    if source is not None:
        return source

    source = DataSource(
        owner_workspace_id=workspace_id,
        name=_MANUAL_SOURCE_NAME,
        source_type=SourceType.MANUAL,
        provider=None,
        documentation_url=None,
        status=SourceStatus.ACTIVE,
        licence_status=SourceLicenceStatus.APPROVED,
        commercial_use_allowed=False,
        permitted_fields=sorted(
            _CONTACT_OBSERVATION_FIELDS | _EMPLOYMENT_OBSERVATION_FIELDS
        ),
        description=(
            "Workspace-entered contact and employment information. "
            "Not independently verified."
        ),
        licence_reference="Internal workspace entry; no third-party licence.",
        attribution_requirements=None,
        retention_requirements=None,
        rate_limit_notes=None,
        access_method=SourceAccessMethod.MANUAL,
        connector_key=None,
        last_reviewed_at=None,
        review_notes="System-managed source for manual provenance.",
    )
    db.add(source)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.DATA_SOURCE_CREATED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="data_source",
        target_id=str(source.id),
        event_data={"system": "manual_provenance"},
    )
    return source


def _latest_observation_for_field(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    data_source_id: uuid.UUID,
    entity_type: str,
    source_record_id: str,
    field_name: str,
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
) -> SourceObservation | None:
    if not source_record_id or not field_name:
        return None

    query = select(SourceObservation).where(
        SourceObservation.owner_workspace_id == workspace_id,
        SourceObservation.data_source_id == data_source_id,
        SourceObservation.entity_type == entity_type,
        SourceObservation.source_record_id == source_record_id,
        SourceObservation.field_name == field_name,
    )
    if entity_type == "organisation":
        query = query.where(SourceObservation.organisation_id == organisation_id)
    elif entity_type == "contact":
        query = query.where(SourceObservation.contact_id == contact_id)
    elif entity_type == "employment":
        query = query.where(
            SourceObservation.contact_organisation_id == contact_organisation_id
        )
    else:
        return None

    return db.scalar(
        query.order_by(
            SourceObservation.retrieved_at.desc(),
            SourceObservation.created_at.desc(),
        ).limit(1)
    )


def _record_observation(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    data_source_id: uuid.UUID,
    entity_type: str,
    source_record_id: str | None,
    record_url: str | None,
    access_method: SourceAccessMethod,
    retrieved_at: datetime,
    last_verified_at: datetime | None,
    confidence: ConfidenceLevel,
    field_name: str,
    field_value: str | None,
    attribution: str | None,
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
) -> SourceObservation:
    existing = None
    if source_record_id is not None:
        existing = _latest_observation_for_field(
            db,
            workspace_id=workspace_id,
            data_source_id=data_source_id,
            entity_type=entity_type,
            source_record_id=source_record_id,
            field_name=field_name,
            organisation_id=organisation_id,
            contact_id=contact_id,
            contact_organisation_id=contact_organisation_id,
        )

    if existing is not None and existing.field_value == field_value:
        if (
            last_verified_at is not None
            and (
                existing.last_verified_at is None
                or existing.last_verified_at < last_verified_at
            )
        ):
            existing.last_verified_at = last_verified_at
        return existing

    observation = SourceObservation(
        owner_workspace_id=workspace_id,
        data_source_id=data_source_id,
        entity_type=entity_type,
        organisation_id=organisation_id,
        contact_id=contact_id,
        contact_organisation_id=contact_organisation_id,
        source_record_id=source_record_id,
        record_url=record_url,
        access_method=access_method,
        retrieved_at=retrieved_at,
        last_verified_at=last_verified_at,
        confidence=confidence,
        field_name=field_name,
        field_value=field_value,
        attribution=attribution,
    )
    db.add(observation)
    return observation


def _manual_contact_observation_values(
    contact: Contact,
    *,
    changed_fields: set[str],
) -> dict[str, str | None]:
    values = {
        "full_name": contact.full_name,
        "email": contact.email,
        "email_verification_status": contact.email_verification_status.value,
        "phone": contact.phone,
        "profile_url": contact.profile_url,
        "title": contact.title,
        "job_title": contact.job_title,
        "department": contact.department,
        "seniority": contact.seniority,
    }
    return {
        field_name: values[field_name]
        for field_name in changed_fields
        if field_name in values
    }


def _manual_employment_observation_values(
    employment: ContactOrganisation,
    *,
    changed_fields: set[str],
) -> dict[str, str | None]:
    values = {
        "organisation_id": str(employment.organisation_id),
        "job_title": employment.job_title,
        "department": employment.department,
        "seniority": employment.seniority,
        "employment_status": employment.employment_status.value,
        "start_date": (
            employment.start_date.isoformat()
            if employment.start_date is not None
            else None
        ),
        "end_date": (
            employment.end_date.isoformat()
            if employment.end_date is not None
            else None
        ),
    }
    return {
        field_name: values[field_name]
        for field_name in changed_fields
        if field_name in values
    }


def _record_manual_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str,
    entity_id: uuid.UUID,
    values: dict[str, str | None],
    retrieved_at: datetime,
    include_none: bool,
    actor_user_id: uuid.UUID | None = None,
) -> None:
    if not values:
        return
    source = _get_or_create_manual_source(
        db,
        workspace_id=workspace_id,
        actor_user_id=actor_user_id,
    )
    for field_name in sorted(values):
        field_value = values[field_name]
        if field_value is None and not include_none:
            continue
        _record_observation(
            db,
            workspace_id=workspace_id,
            data_source_id=source.id,
            entity_type=entity_type,
            contact_id=entity_id if entity_type == "contact" else None,
            contact_organisation_id=(
                entity_id if entity_type == "employment" else None
            ),
            source_record_id=f"manual:{entity_type}:{entity_id}",
            record_url=None,
            access_method=SourceAccessMethod.MANUAL,
            retrieved_at=retrieved_at,
            last_verified_at=None,
            confidence=ConfidenceLevel.UNKNOWN,
            field_name=field_name,
            field_value=field_value,
            attribution=None,
        )


def _record_manual_contact_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact: Contact,
    changed_fields: set[str],
    retrieved_at: datetime,
    include_none: bool,
    actor_user_id: uuid.UUID | None = None,
) -> None:
    values = _manual_contact_observation_values(
        contact,
        changed_fields=changed_fields,
    )
    _record_manual_observations(
        db,
        workspace_id=workspace_id,
        entity_type="contact",
        entity_id=contact.id,
        values=values,
        retrieved_at=retrieved_at,
        include_none=include_none,
        actor_user_id=actor_user_id,
    )


def _record_manual_employment_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    employment: ContactOrganisation,
    changed_fields: set[str],
    retrieved_at: datetime,
    include_none: bool,
    actor_user_id: uuid.UUID | None = None,
) -> None:
    values = _manual_employment_observation_values(
        employment,
        changed_fields=changed_fields,
    )
    _record_manual_observations(
        db,
        workspace_id=workspace_id,
        entity_type="employment",
        entity_id=employment.id,
        values=values,
        retrieved_at=retrieved_at,
        include_none=include_none,
        actor_user_id=actor_user_id,
    )


def _record_external_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str,
    entity_id: uuid.UUID,
    provenance: ExternalProvenance,
) -> None:
    for field_name in sorted(provenance.fields):
        field_value = provenance.fields[field_name]
        if field_value is None:
            continue
        _record_observation(
            db,
            workspace_id=workspace_id,
            data_source_id=provenance.data_source.id,
            entity_type=entity_type,
            contact_id=entity_id if entity_type == "contact" else None,
            contact_organisation_id=(
                entity_id if entity_type == "employment" else None
            ),
            source_record_id=provenance.source_record_id,
            record_url=provenance.record_url,
            access_method=provenance.access_method,
            retrieved_at=provenance.retrieved_at,
            last_verified_at=provenance.last_verified_at,
            confidence=provenance.confidence,
            field_name=field_name,
            field_value=field_value,
            attribution=provenance.attribution,
        )


def create_contact(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    payload: ContactCreate,
    actor_user_id: uuid.UUID | None = None,
    external_provenance: ExternalProvenance | None = None,
    commit: bool = True,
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
        if external_provenance is not None:
            _record_external_observations(
                db,
                workspace_id=workspace_id,
                entity_type="contact",
                entity_id=contact.id,
                provenance=external_provenance,
            )
        else:
            _record_manual_contact_observations(
                db,
                workspace_id=workspace_id,
                contact=contact,
                changed_fields=set(payload.model_fields_set) | {"full_name"},
                retrieved_at=now,
                include_none=False,
                actor_user_id=actor_user_id,
            )
        record_audit_event(
            db,
            AuditEventType.CONTACT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact",
            target_id=str(contact.id),
        )
        if commit:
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


def get_contact_by_source_record(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    data_source_id: uuid.UUID,
    source_record_id: str,
) -> Contact | None:
    """Return a workspace contact already linked to this provider record.

    This is the idempotency check for repeated save requests. It deliberately
    looks only at workspace-owned contacts and the exact approved source.
    """

    return db.scalar(
        select(Contact)
        .join(
            SourceObservation,
            SourceObservation.contact_id == Contact.id,
        )
        .where(
            Contact.owner_workspace_id == workspace_id,
            Contact.archived_at.is_(None),
            SourceObservation.owner_workspace_id == workspace_id,
            SourceObservation.data_source_id == data_source_id,
            SourceObservation.source_record_id == source_record_id,
        )
        .order_by(SourceObservation.created_at.desc())
        .limit(1)
    )


def _employment_filter_query(
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID | None,
    title: str | None,
    department: str | None,
    seniority: str | None,
    employment_status: EmploymentStatus | None,
):
    """Build the employment subquery used by contact filters.

    ``None`` means no employment filter applies. When an employment field is
    supplied without an explicit status, only current employment is considered
    so a former title cannot be mistaken for a current role.
    """

    has_employment_filter = any(
        (organisation_id, title, department, seniority)
    )
    if employment_status is None and not has_employment_filter:
        return None

    effective_status = employment_status
    if effective_status is None:
        effective_status = EmploymentStatus.CURRENT

    query = (
        select(ContactOrganisation.contact_id)
        .join(
            Organisation,
            Organisation.id == ContactOrganisation.organisation_id,
        )
        .where(
            ContactOrganisation.employment_status == effective_status,
            _visible(ContactOrganisation, workspace_id),
            _visible(Organisation, workspace_id),
        )
    )

    if organisation_id is not None:
        query = query.where(
            ContactOrganisation.organisation_id == organisation_id
        )

    title_term = (title or "").strip()
    if title_term:
        query = query.where(ContactOrganisation.job_title.ilike(f"%{title_term}%"))

    department_term = (department or "").strip()
    if department_term:
        query = query.where(
            ContactOrganisation.department.ilike(f"%{department_term}%")
        )

    seniority_term = (seniority or "").strip()
    if seniority_term:
        query = query.where(
            ContactOrganisation.seniority.ilike(f"%{seniority_term}%")
        )

    return query


def _contact_query(
    *,
    workspace_id: uuid.UUID,
    search: str | None,
    include_archived: bool,
    organisation_id: uuid.UUID | None,
    title: str | None,
    department: str | None,
    seniority: str | None,
    has_email: bool | None,
    email_verification_status: EmailVerificationStatus | None,
    employment_status: EmploymentStatus | None,
):
    query = select(Contact).where(_visible(Contact, workspace_id))
    if not include_archived:
        query = query.where(Contact.archived_at.is_(None))

    search_term = (search or "").strip()
    if search_term:
        term = f"%{search_term}%"
        query = query.where(
            or_(
                Contact.full_name.ilike(term),
                Contact.normalized_name.ilike(term),
                Contact.normalized_email.ilike(term),
            )
        )

    if has_email is True:
        query = query.where(Contact.email.is_not(None), Contact.email != "")
    elif has_email is False:
        query = query.where(or_(Contact.email.is_(None), Contact.email == ""))

    if email_verification_status is not None:
        query = query.where(
            Contact.email_verification_status == email_verification_status
        )

    employment_query = _employment_filter_query(
        workspace_id=workspace_id,
        organisation_id=organisation_id,
        title=title,
        department=department,
        seniority=seniority,
        employment_status=employment_status,
    )
    if employment_query is not None:
        query = query.where(Contact.id.in_(employment_query))

    return query


def list_contacts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    search: str | None = None,
    include_archived: bool = False,
    organisation_id: uuid.UUID | None = None,
    title: str | None = None,
    department: str | None = None,
    seniority: str | None = None,
    has_email: bool | None = None,
    email_verification_status: EmailVerificationStatus | None = None,
    employment_status: EmploymentStatus | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Contact]:
    query = _contact_query(
        workspace_id=workspace_id,
        search=search,
        include_archived=include_archived,
        organisation_id=organisation_id,
        title=title,
        department=department,
        seniority=seniority,
        has_email=has_email,
        email_verification_status=email_verification_status,
        employment_status=employment_status,
    )
    query = (
        query.order_by(Contact.full_name.asc(), Contact.id.asc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(query).all())


def count_contacts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    search: str | None = None,
    include_archived: bool = False,
    organisation_id: uuid.UUID | None = None,
    title: str | None = None,
    department: str | None = None,
    seniority: str | None = None,
    has_email: bool | None = None,
    email_verification_status: EmailVerificationStatus | None = None,
    employment_status: EmploymentStatus | None = None,
) -> int:
    query = _contact_query(
        workspace_id=workspace_id,
        search=search,
        include_archived=include_archived,
        organisation_id=organisation_id,
        title=title,
        department=department,
        seniority=seniority,
        has_email=has_email,
        email_verification_status=email_verification_status,
        employment_status=employment_status,
    )
    return int(db.scalar(select(func.count()).select_from(query.subquery())) or 0)


def current_employments_for_contacts(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_ids: list[uuid.UUID],
) -> dict[uuid.UUID, ContactOrganisation]:
    if not contact_ids:
        return {}
    rows = db.scalars(
        select(ContactOrganisation)
        .join(
            Contact,
            Contact.id == ContactOrganisation.contact_id,
        )
        .join(
            Organisation,
            Organisation.id == ContactOrganisation.organisation_id,
        )
        .where(
            ContactOrganisation.contact_id.in_(contact_ids),
            ContactOrganisation.employment_status == EmploymentStatus.CURRENT,
            _visible(Contact, workspace_id),
            _visible(ContactOrganisation, workspace_id),
            _visible(Organisation, workspace_id),
        )
        .options(joinedload(ContactOrganisation.organisation))
    ).all()
    return {employment.contact_id: employment for employment in rows}


def get_current_employment(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    contact_id: uuid.UUID,
) -> ContactOrganisation | None:
    return db.scalar(
        select(ContactOrganisation)
        .join(
            Contact,
            Contact.id == ContactOrganisation.contact_id,
        )
        .join(
            Organisation,
            Organisation.id == ContactOrganisation.organisation_id,
        )
        .where(
            ContactOrganisation.contact_id == contact_id,
            ContactOrganisation.employment_status == EmploymentStatus.CURRENT,
            _visible(Contact, workspace_id),
            _visible(ContactOrganisation, workspace_id),
            _visible(Organisation, workspace_id),
        )
        .options(joinedload(ContactOrganisation.organisation))
    )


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
    previous_normalized_email = contact.normalized_email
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
    email_changed = False
    if "email" in values:
        contact.normalized_email = values["email"] or None
        if contact.normalized_email != previous_normalized_email:
            email_changed = True
            contact.email_verification_status = (
                EmailVerificationStatus.UNVERIFIED
                if contact.normalized_email
                else EmailVerificationStatus.UNKNOWN
            )
    if "profile_url" in values:
        contact.normalized_profile_url = (
            (values["profile_url"] or "").rstrip("/") or None
        )
    if "archived" in payload.model_fields_set:
        contact.archived_at = _now() if payload.archived else None

    changed_fields = set(values.keys())
    if {"full_name", "first_name", "last_name"} & changed_fields:
        changed_fields.add("full_name")
    if email_changed:
        changed_fields.add("email_verification_status")
    now = _now()
    contact.last_observed_at = now
    _record_manual_contact_observations(
        db,
        workspace_id=workspace_id,
        contact=contact,
        changed_fields=changed_fields,
        retrieved_at=now,
        include_none=True,
        actor_user_id=actor_user_id,
    )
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
    external_provenance: ExternalProvenance | None = None,
    commit: bool = True,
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
        if external_provenance is not None:
            _record_external_observations(
                db,
                workspace_id=workspace_id,
                entity_type="employment",
                entity_id=employment.id,
                provenance=external_provenance,
            )
        else:
            _record_manual_employment_observations(
                db,
                workspace_id=workspace_id,
                employment=employment,
                changed_fields=(
                    set(payload.model_fields_set)
                    | {"organisation_id", "employment_status"}
                ),
                retrieved_at=now,
                include_none=False,
                actor_user_id=actor_user_id,
            )
        record_audit_event(
            db,
            AuditEventType.EMPLOYMENT_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="contact_organisation",
            target_id=str(employment.id),
        )
        if commit:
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

    now = _now()
    employment.last_observed_at = now
    _record_manual_employment_observations(
        db,
        workspace_id=workspace_id,
        employment=employment,
        changed_fields=set(values.keys()),
        retrieved_at=now,
        include_none=True,
        actor_user_id=actor_user_id,
    )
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
    if payload.licence_status != SourceLicenceStatus.PENDING_REVIEW:
        raise ValueError(
            "Workspace sources cannot be approved through this endpoint; "
            "platform review is required"
        )
    if payload.commercial_use_allowed:
        raise ValueError(
            "Workspace sources cannot enable commercial discovery through this endpoint; "
            "platform review is required"
        )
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
    for required in (
        "name",
        "source_type",
        "status",
        "licence_status",
        "commercial_use_allowed",
        "access_method",
    ):
        if required in values and values[required] is None:
            raise ValueError(f"{required.replace('_', ' ').title()} cannot be blank")
    if "licence_status" in values and values["licence_status"] != SourceLicenceStatus.PENDING_REVIEW:
        raise ValueError(
            "Workspace sources cannot be approved through this endpoint; "
            "platform review is required"
        )
    if values.get("commercial_use_allowed") is True:
        raise ValueError(
            "Workspace sources cannot enable commercial discovery through this endpoint; "
            "platform review is required"
        )
    if "permitted_fields" in values and values["permitted_fields"] is None:
        values["permitted_fields"] = []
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
    _validate_observation_source(source)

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

    observed_at = payload.retrieved_at
    if observed_at.tzinfo is None:
        observed_at = observed_at.replace(tzinfo=timezone.utc)
    if entity.last_observed_at is None or entity.last_observed_at < observed_at:
        entity.last_observed_at = observed_at

    existing = None
    if payload.source_record_id and payload.field_name:
        existing = _latest_observation_for_field(
            db,
            workspace_id=workspace_id,
            data_source_id=source.id,
            entity_type=payload.entity_type,
            source_record_id=payload.source_record_id,
            field_name=payload.field_name,
            organisation_id=payload.organisation_id,
            contact_id=payload.contact_id,
            contact_organisation_id=payload.contact_organisation_id,
        )
    if existing is not None and existing.field_value == payload.field_value:
        verified_at = payload.last_verified_at
        if verified_at is not None:
            if verified_at.tzinfo is None:
                verified_at = verified_at.replace(tzinfo=timezone.utc)
            if (
                existing.last_verified_at is None
                or existing.last_verified_at < verified_at
            ):
                existing.last_verified_at = verified_at
        db.commit()
        db.refresh(existing)
        return existing

    observation = SourceObservation(
        owner_workspace_id=workspace_id,
        **payload.model_dump(),
    )
    db.add(observation)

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
        select(SourceObservation)
        .join(DataSource, DataSource.id == SourceObservation.data_source_id)
        .where(
            SourceObservation.id == observation_id,
            _visible(SourceObservation, workspace_id),
            _visible(DataSource, workspace_id),
        )
        .options(joinedload(SourceObservation.data_source))
    )


def _source_observation_query(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str | None,
    organisation_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
    contact_organisation_id: uuid.UUID | None,
    include_employment: bool,
):
    if include_employment and contact_id is None:
        raise ValueError("include_employment requires contact_id")

    query = (
        select(SourceObservation)
        .join(DataSource, DataSource.id == SourceObservation.data_source_id)
        .where(
            _visible(SourceObservation, workspace_id),
            _visible(DataSource, workspace_id),
        )
    )
    if entity_type:
        query = query.where(SourceObservation.entity_type == entity_type)
    if organisation_id:
        if (
            get_organisation(
                db,
                workspace_id=workspace_id,
                organisation_id=organisation_id,
            )
            is None
        ):
            return None
        query = query.where(SourceObservation.organisation_id == organisation_id)
    if contact_id:
        if (
            get_contact(
                db,
                workspace_id=workspace_id,
                contact_id=contact_id,
            )
            is None
        ):
            return None
        if include_employment:
            employment_ids = select(ContactOrganisation.id).where(
                ContactOrganisation.contact_id == contact_id,
                _visible(ContactOrganisation, workspace_id),
            )
            query = query.where(
                or_(
                    SourceObservation.contact_id == contact_id,
                    SourceObservation.contact_organisation_id.in_(employment_ids),
                )
            )
        else:
            query = query.where(SourceObservation.contact_id == contact_id)
    if contact_organisation_id:
        if (
            get_employment(
                db,
                workspace_id=workspace_id,
                employment_id=contact_organisation_id,
            )
            is None
        ):
            return None
        query = query.where(
            SourceObservation.contact_organisation_id == contact_organisation_id
        )
    return query


def list_source_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str | None = None,
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
    include_employment: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> list[SourceObservation]:
    query = _source_observation_query(
        db,
        workspace_id=workspace_id,
        entity_type=entity_type,
        organisation_id=organisation_id,
        contact_id=contact_id,
        contact_organisation_id=contact_organisation_id,
        include_employment=include_employment,
    )
    if query is None:
        return []
    query = (
        query.options(joinedload(SourceObservation.data_source))
        .order_by(
            SourceObservation.retrieved_at.desc(),
            SourceObservation.created_at.desc(),
            SourceObservation.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(query).all())


def count_source_observations(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    entity_type: str | None = None,
    organisation_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    contact_organisation_id: uuid.UUID | None = None,
    include_employment: bool = False,
) -> int:
    query = _source_observation_query(
        db,
        workspace_id=workspace_id,
        entity_type=entity_type,
        organisation_id=organisation_id,
        contact_id=contact_id,
        contact_organisation_id=contact_organisation_id,
        include_employment=include_employment,
    )
    if query is None:
        return 0
    return int(db.scalar(select(func.count()).select_from(query.subquery())) or 0)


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
