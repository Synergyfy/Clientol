import logging
import uuid
from dataclasses import dataclass, field

from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.countries import is_iso_country_code
from app.discovery.base import ConnectorError
from app.discovery.people_governance import evaluate_people_source
from app.discovery.people_registry import get_people_connector
from app.discovery.people_selection import (
    PeopleSelectionContext,
    decode_people_search_token,
    decode_people_selection,
)
from app.discovery.people_service import source_info
from app.discovery.people_usage import build_people_save_usage
from app.models.enums import (
    AuditEventType,
    ConfidenceLevel,
    EmailVerificationStatus,
    EmploymentStatus,
    LeadPriority,
    LeadStatus,
    SourceAccessMethod,
)
from app.models.intelligence import DataSource, Organisation
from app.schemas.intelligence import ContactCreate, EmploymentCreate, LeadCreate
from app.schemas.people_discovery import (
    PeopleDiscoverySaveRequest,
    PeopleDiscoverySaveResponse,
    PeopleDiscoverySaveResult,
    PeopleDiscoverySaveSelection,
    PeopleDiscoverySourceInfo,
    PeopleDuplicateCandidate,
    PeopleLeadOutcome,
    PeoplePersonResult,
)
from app.services import intelligence, leads
from app.services.audit import record_audit_event
from app.services.errors import DuplicateRecordError, EmploymentConflictError

logger = logging.getLogger(__name__)

_REQUIRED_PERMITTED_FIELDS = frozenset({"full_name", "source_record_id"})
_COUNTRY_NAME_TO_CODE = {
    "australia": "AU",
    "belgium": "BE",
    "brazil": "BR",
    "canada": "CA",
    "china": "CN",
    "denmark": "DK",
    "finland": "FI",
    "france": "FR",
    "germany": "DE",
    "great britain": "GB",
    "india": "IN",
    "ireland": "IE",
    "italy": "IT",
    "japan": "JP",
    "mexico": "MX",
    "netherlands": "NL",
    "new zealand": "NZ",
    "norway": "NO",
    "poland": "PL",
    "portugal": "PT",
    "singapore": "SG",
    "south africa": "ZA",
    "spain": "ES",
    "sweden": "SE",
    "switzerland": "CH",
    "united arab emirates": "AE",
    "united kingdom": "GB",
    "united states": "US",
    "united states of america": "US",
    "usa": "US",
    "uk": "GB",
}

_CONTACT_OBSERVATION_FIELDS = (
    "full_name",
    "first_name",
    "last_name",
    "job_title",
    "department",
    "seniority",
    "email",
    "provider_email_quality",
    "phone",
    "profile_url",
    "country",
    "region",
    "city",
    "source_updated_at",
    "confidence",
)

_EMPLOYMENT_OBSERVATION_FIELDS = (
    "job_title",
    "department",
    "seniority",
    "employment_status",
)


def _country_code(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if is_iso_country_code(cleaned):
        return cleaned.upper()
    return _COUNTRY_NAME_TO_CODE.get(cleaned.lower())


def _permitted_fields(source: DataSource) -> set[str]:
    return {
        field.strip().lower()
        for field in source.permitted_fields
        if isinstance(field, str) and field.strip()
    }


def _gate_person(
    person: PeoplePersonResult,
    permitted: set[str],
) -> PeoplePersonResult:
    optional_fields = (
        "first_name",
        "last_name",
        "job_title",
        "department",
        "seniority",
        "provider_company_id",
        "provider_company_name",
        "company_domain",
        "company_lei",
        "email",
        "provider_email_quality",
        "phone",
        "profile_url",
        "country",
        "region",
        "city",
        "source_url",
        "source_updated_at",
        "confidence",
    )
    updates = {
        field_name: None
        for field_name in optional_fields
        if field_name not in permitted
    }
    # Provider verification semantics must never become Clientol verification.
    updates["email_verification_status"] = None
    return person.model_copy(update=updates)


@dataclass
class _PreparedSelection:
    request: PeopleDiscoverySaveSelection
    person: PeoplePersonResult | None = None
    source: DataSource | None = None
    permitted: set[str] = field(default_factory=set)
    outcome: str = "failed"
    message: str = ""
    contact_id: uuid.UUID | None = None
    employment_id: uuid.UUID | None = None
    duplicate_candidates: list[dict[str, str]] = field(default_factory=list)
    lead: PeopleLeadOutcome | None = None


def _visible_source(db: Session, *, workspace_id: uuid.UUID, source_id: uuid.UUID):
    return db.scalar(
        select(DataSource).where(
            DataSource.id == source_id,
            or_(
                DataSource.owner_workspace_id.is_(None),
                DataSource.owner_workspace_id == workspace_id,
            ),
        )
    )


def _decode_search_context(
    *,
    request: PeopleDiscoverySaveRequest,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
) -> PeopleSelectionContext:
    settings = get_settings()
    if settings.people_discovery_cursor_secret is None:
        raise ConnectorError(
            "search_expired",
            "People discovery token signing is not configured.",
        )
    context = decode_people_search_token(
        secret=settings.people_discovery_cursor_secret.get_secret_value(),
        token=request.search_token,
    )
    if (
        context.workspace_id != str(workspace_id)
        or context.organisation_id != str(organisation_id)
    ):
        raise ConnectorError(
            "stale_search",
            "This search belongs to a different workspace or organisation. "
            "Rerun the search.",
        )
    return context


def _prepare_selection(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    search_context: PeopleSelectionContext,
    selection: PeopleDiscoverySaveSelection,
) -> _PreparedSelection:
    prepared = _PreparedSelection(request=selection)
    settings = get_settings()
    if settings.people_discovery_cursor_secret is None:
        prepared.outcome = "blocked"
        prepared.message = "People discovery selection signing is not configured."
        return prepared

    try:
        decoded = decode_people_selection(
            secret=settings.people_discovery_cursor_secret.get_secret_value(),
            token=selection.selection_token,
        )
    except ConnectorError:
        prepared.outcome = "failed"
        prepared.message = (
            "This selected person is invalid or has expired. Run the search again."
        )
        return prepared

    context = decoded.context
    if context != search_context:
        prepared.outcome = "failed"
        prepared.message = (
            "This person was selected from an earlier search. Rerun the search "
            "and select the person again."
        )
        return prepared

    try:
        source_id = uuid.UUID(context.source_id)
    except (TypeError, ValueError):
        prepared.outcome = "failed"
        prepared.message = "This selected person has invalid source evidence."
        return prepared

    source = _visible_source(db, workspace_id=workspace_id, source_id=source_id)
    if source is None:
        prepared.outcome = "blocked"
        prepared.message = (
            "The provider source is no longer available to this workspace."
        )
        return prepared
    prepared.source = source

    provider_key = settings.people_discovery_provider
    connector = get_people_connector(provider_key)
    if connector is None:
        prepared.outcome = "blocked"
        prepared.message = (
            "No people connector is registered for the configured provider."
        )
        return prepared
    if context.provider_key != connector.key or source.connector_key != connector.key:
        prepared.outcome = "blocked"
        prepared.message = (
            "The provider source does not match the registered connector."
        )
        return prepared

    eligibility = evaluate_people_source(
        source,
        connector=connector,
        feature_enabled=settings.people_discovery_enabled,
    )
    if not eligibility.eligible:
        prepared.outcome = "blocked"
        prepared.message = eligibility.message
        return prepared

    permitted = _permitted_fields(source)
    prepared.permitted = permitted
    missing = _REQUIRED_PERMITTED_FIELDS - permitted
    if missing:
        prepared.outcome = "blocked"
        prepared.message = (
            "The source does not permit required people fields: "
            + ", ".join(sorted(missing))
            + "."
        )
        return prepared

    try:
        person = PeoplePersonResult.model_validate(decoded.person)
    except ValidationError:
        prepared.outcome = "failed"
        prepared.message = (
            "The provider result could not be validated for saving."
        )
        return prepared
    person = _gate_person(person, permitted)
    prepared.person = person
    if person.company_match_category == "uncertain":
        prepared.outcome = "blocked"
        prepared.message = (
            "This provider result is not confidently linked to the selected "
            "organisation. Add a website domain or refine the company identity "
            "and search again."
        )
        return prepared

    existing = intelligence.get_contact_by_source_record(
        db,
        workspace_id=workspace_id,
        data_source_id=source.id,
        source_record_id=person.source_record_id,
    )
    if existing is not None:
        prepared.outcome = "already_exists"
        prepared.message = (
            "This provider record is already saved in this workspace."
        )
        prepared.contact_id = existing.id
        return prepared

    candidates = intelligence.contact_duplicate_candidates(
        db,
        workspace_id=workspace_id,
        full_name=person.full_name,
        email=person.email,
        profile_url=person.profile_url,
    )
    if candidates:
        prepared.outcome = "duplicate"
        prepared.message = (
            "A likely existing contact was found. Review it before creating "
            "another contact."
        )
        prepared.duplicate_candidates = candidates
        prepared.contact_id = uuid.UUID(candidates[0]["id"])
        return prepared

    prepared.outcome = "ready"
    if person.company_match_category == "possible_name":
        prepared.message = (
            "Possible company-name match. Review the provider-reported "
            "employer evidence before saving."
        )
    elif person.company_match_category == "strong_name":
        prepared.message = (
            "Strong name-based company match. This is not domain verification."
        )
    else:
        prepared.message = "Ready to save as a workspace-owned contact."
    return prepared


def _result(prepared: _PreparedSelection) -> PeopleDiscoverySaveResult:
    person = prepared.person
    return PeopleDiscoverySaveResult(
        source_record_id=person.source_record_id if person else None,
        full_name=person.full_name if person else None,
        job_title=person.job_title if person else None,
        email=person.email if person else None,
        company_match_confidence=(
            person.company_match_confidence if person else None
        ),
        company_match_category=(
            person.company_match_category if person else None
        ),
        outcome=prepared.outcome,
        message=prepared.message,
        contact_id=prepared.contact_id,
        employment_id=prepared.employment_id,
        duplicate_candidates=[
            PeopleDuplicateCandidate(
                id=uuid.UUID(candidate["id"]),
                name=candidate["name"],
                reason=candidate["reason"],
            )
            for candidate in prepared.duplicate_candidates
        ],
        lead=prepared.lead,
    )


def _contact_observation_fields(
    person: PeoplePersonResult,
    permitted: set[str],
) -> dict[str, str | None]:
    values = {
        "full_name": person.full_name,
        "first_name": person.first_name,
        "last_name": person.last_name,
        "job_title": person.job_title,
        "department": person.department,
        "seniority": person.seniority,
        "email": person.email,
        "provider_email_quality": person.provider_email_quality,
        "phone": person.phone,
        "profile_url": person.profile_url,
        "country": person.country,
        "region": person.region,
        "city": person.city,
        "source_updated_at": (
            person.source_updated_at.isoformat()
            if person.source_updated_at is not None
            else None
        ),
        "confidence": person.confidence,
    }
    return {
        field_name: values[field_name]
        for field_name in _CONTACT_OBSERVATION_FIELDS
        if field_name in permitted and values.get(field_name) is not None
    }


def _employment_observation_fields(
    *,
    person: PeoplePersonResult,
    permitted: set[str],
) -> dict[str, str | None]:
    values = {
        "job_title": person.job_title,
        "department": person.department,
        "seniority": person.seniority,
        "employment_status": EmploymentStatus.CURRENT.value,
    }
    return {
        field_name: values[field_name]
        for field_name in _EMPLOYMENT_OBSERVATION_FIELDS
        if field_name in permitted and values.get(field_name) is not None
    }


def _audit_attempt(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    actor_user_id: uuid.UUID | None,
    prepared: _PreparedSelection,
) -> None:
    record_audit_event(
        db,
        AuditEventType.PEOPLE_DISCOVERY_SAVE_ATTEMPTED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="people_discovery_save",
        target_id=str(organisation_id),
        event_data={
            "provider": (
                prepared.source.connector_key if prepared.source else None
            ),
            "source_id": str(prepared.source.id) if prepared.source else None,
            "outcome": prepared.outcome,
            "contact_id": (
                str(prepared.contact_id) if prepared.contact_id else None
            ),
            "employment_id": (
                str(prepared.employment_id) if prepared.employment_id else None
            ),
            "lead_requested": prepared.request.create_lead,
            "lead_status": prepared.lead.status if prepared.lead else None,
        },
    )


def _save_one(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation: Organisation,
    prepared: _PreparedSelection,
    actor_user_id: uuid.UUID | None,
    can_create_leads: bool,
) -> _PreparedSelection:
    person = prepared.person
    source = prepared.source
    if person is None or source is None:
        prepared.outcome = "failed"
        prepared.message = "The selected person could not be saved."
        return prepared

    try:
        contact_payload = ContactCreate(
            first_name=person.first_name,
            last_name=person.last_name,
            full_name=person.full_name,
            job_title=person.job_title,
            email=person.email,
            email_verification_status=EmailVerificationStatus.UNKNOWN,
            phone=person.phone,
            profile_url=person.profile_url,
            country=_country_code(person.country),
            region=person.region,
            city=person.city,
            allow_duplicate=False,
        )
        employment_payload = EmploymentCreate(
            organisation_id=organisation.id,
            job_title=person.job_title,
            department=person.department,
            seniority=person.seniority,
            employment_status=EmploymentStatus.CURRENT,
        )
    except ValidationError:
        prepared.outcome = "failed"
        prepared.message = (
            "The provider result could not be validated for saving."
        )
        return prepared

    contact_provenance = intelligence.ExternalProvenance(
        data_source=source,
        source_record_id=person.source_record_id,
        access_method=SourceAccessMethod.API,
        retrieved_at=person.retrieved_at,
        confidence=ConfidenceLevel.UNKNOWN,
        fields=_contact_observation_fields(person, prepared.permitted),
        record_url=(
            person.source_url if "source_url" in prepared.permitted else None
        ),
        attribution=source.attribution_requirements or person.attribution,
    )
    employment_provenance = intelligence.ExternalProvenance(
        data_source=source,
        source_record_id=person.source_record_id,
        access_method=SourceAccessMethod.API,
        retrieved_at=person.retrieved_at,
        confidence=ConfidenceLevel.UNKNOWN,
        fields=_employment_observation_fields(
            person=person,
            permitted=prepared.permitted,
        ),
        record_url=(
            person.source_url if "source_url" in prepared.permitted else None
        ),
        attribution=source.attribution_requirements or person.attribution,
    )

    try:
        contact = intelligence.create_contact(
            db,
            workspace_id=workspace_id,
            payload=contact_payload,
            actor_user_id=actor_user_id,
            external_provenance=contact_provenance,
            commit=False,
        )
        employment = intelligence.create_employment(
            db,
            workspace_id=workspace_id,
            contact=contact,
            payload=employment_payload,
            actor_user_id=actor_user_id,
            external_provenance=employment_provenance,
            commit=False,
        )
        prepared.outcome = "saved"
        prepared.message = "Saved as a workspace-owned contact."
        prepared.contact_id = contact.id
        prepared.employment_id = employment.id
        record_audit_event(
            db,
            AuditEventType.DISCOVERY_RESULT_CONVERTED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="people_discovery_save",
            target_id=str(organisation.id),
            event_data={
                "provider": source.connector_key,
                "source_id": str(source.id),
                "contact_id": str(contact.id),
                "employment_id": str(employment.id),
                "lead_requested": prepared.request.create_lead,
            },
        )
        _audit_attempt(
            db,
            workspace_id=workspace_id,
            organisation_id=organisation.id,
            actor_user_id=actor_user_id,
            prepared=prepared,
        )
        db.commit()
    except DuplicateRecordError as exc:
        db.rollback()
        prepared.outcome = "duplicate"
        prepared.message = (
            "A likely existing contact was found. Review it before creating "
            "another contact."
        )
        prepared.duplicate_candidates = exc.candidates
        if exc.candidates:
            prepared.contact_id = uuid.UUID(exc.candidates[0]["id"])
        return prepared
    except EmploymentConflictError:
        db.rollback()
        prepared.outcome = "failed"
        prepared.message = (
            "The contact already has a current employment record."
        )
        return prepared
    except IntegrityError:
        db.rollback()
        prepared.outcome = "failed"
        prepared.message = (
            "The contact conflicts with an existing workspace record."
        )
        return prepared
    except Exception:
        db.rollback()
        logger.exception(
            "people_discovery_save_failed",
            extra={
                "event": "people_discovery_save_failed",
                "workspace_id": str(workspace_id),
                "provider": source.connector_key,
            },
        )
        prepared.outcome = "failed"
        prepared.message = "The contact could not be saved."
        return prepared

    if not prepared.request.create_lead:
        prepared.lead = PeopleLeadOutcome(status="not_requested")
        return prepared
    if not can_create_leads:
        prepared.lead = PeopleLeadOutcome(
            status="not_permitted",
            message=(
                "The contact was saved, but your role cannot create workspace "
                "leads."
            ),
        )
        return prepared

    try:
        lead = leads.create_lead(
            db,
            workspace_id=workspace_id,
            payload=LeadCreate(
                display_name=contact.full_name,
                organisation_id=organisation.id,
                contact_id=contact.id,
                source="people_discovery",
                status=LeadStatus.NEW,
                priority=LeadPriority.MEDIUM,
                allow_duplicate=False,
            ),
            actor_user_id=actor_user_id,
        )
        prepared.lead = PeopleLeadOutcome(
            status="created",
            lead_id=lead.id,
            message="Workspace lead created. It is not automatically qualified.",
        )
    except DuplicateRecordError as exc:
        lead_id = None
        if exc.candidates:
            try:
                lead_id = uuid.UUID(exc.candidates[0]["id"])
            except (KeyError, ValueError):
                lead_id = None
        prepared.lead = PeopleLeadOutcome(
            status="duplicate",
            lead_id=lead_id,
            message=str(exc),
        )
    except Exception:
        logger.exception(
            "people_discovery_lead_failed",
            extra={
                "event": "people_discovery_lead_failed",
                "workspace_id": str(workspace_id),
                "provider": source.connector_key,
            },
        )
        prepared.lead = PeopleLeadOutcome(
            status="failed",
            message="The contact was saved, but the lead could not be created.",
        )
    return prepared


def _response(
    prepared: list[_PreparedSelection],
    *,
    requested_count: int,
) -> PeopleDiscoverySaveResponse:
    results = [_result(item) for item in prepared]
    source: PeopleDiscoverySourceInfo | None = None
    for item in prepared:
        if item.source is not None:
            source = source_info(item.source)
            break
    return PeopleDiscoverySaveResponse(
        results=results,
        requested_count=requested_count,
        ready_count=sum(1 for item in prepared if item.outcome == "ready"),
        saved_count=sum(1 for item in prepared if item.outcome == "saved"),
        already_exists_count=sum(
            1 for item in prepared if item.outcome == "already_exists"
        ),
        duplicate_count=sum(
            1 for item in prepared if item.outcome == "duplicate"
        ),
        blocked_count=sum(1 for item in prepared if item.outcome == "blocked"),
        failed_count=sum(1 for item in prepared if item.outcome == "failed"),
        source=source,
    )


def review_people(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    request: PeopleDiscoverySaveRequest,
    actor_user_id: uuid.UUID | None = None,
) -> PeopleDiscoverySaveResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise LookupError("Organisation not found")
    if organisation.archived_at is not None:
        raise ValueError("Cannot save contacts for an archived organisation")

    search_context = _decode_search_context(
        request=request,
        workspace_id=workspace_id,
        organisation_id=organisation.id,
    )
    prepared = [
        _prepare_selection(
            db,
            workspace_id=workspace_id,
            organisation_id=organisation.id,
            search_context=search_context,
            selection=selection,
        )
        for selection in request.selections
    ]
    response = _response(prepared, requested_count=len(request.selections))
    record_audit_event(
        db,
        AuditEventType.PEOPLE_DISCOVERY_REVIEWED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="people_discovery_review",
        target_id=str(organisation.id),
        event_data={
            "provider": (
                response.source.connector_key if response.source else None
            ),
            "source_id": (
                str(response.source.id) if response.source else None
            ),
            "requested_count": response.requested_count,
            "ready_count": response.ready_count,
            "already_exists_count": response.already_exists_count,
            "duplicate_count": response.duplicate_count,
            "blocked_count": response.blocked_count,
            "failed_count": response.failed_count,
        },
    )
    db.commit()
    return response


def save_people(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    request: PeopleDiscoverySaveRequest,
    actor_user_id: uuid.UUID | None,
    can_create_leads: bool,
) -> PeopleDiscoverySaveResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise LookupError("Organisation not found")
    if organisation.archived_at is not None:
        raise ValueError("Cannot save contacts for an archived organisation")

    search_context = _decode_search_context(
        request=request,
        workspace_id=workspace_id,
        organisation_id=organisation.id,
    )
    prepared = [
        _prepare_selection(
            db,
            workspace_id=workspace_id,
            organisation_id=organisation.id,
            search_context=search_context,
            selection=selection,
        )
        for selection in request.selections
    ]

    for item in prepared:
        if item.outcome == "ready":
            _save_one(
                db,
                workspace_id=workspace_id,
                organisation=organisation,
                prepared=item,
                actor_user_id=actor_user_id,
                can_create_leads=can_create_leads,
            )
            if item.outcome == "saved":
                continue
        _audit_attempt(
            db,
            workspace_id=workspace_id,
            organisation_id=organisation.id,
            actor_user_id=actor_user_id,
            prepared=item,
        )
        db.commit()

    response = _response(prepared, requested_count=len(request.selections))
    provider_key = (
        response.source.connector_key
        if response.source is not None
        else get_settings().people_discovery_provider
    )
    usage = build_people_save_usage(
        workspace_id=workspace_id,
        provider_key=provider_key or "unknown",
        requested_count=response.requested_count,
        saved_count=response.saved_count,
        already_exists_count=response.already_exists_count,
        duplicate_count=response.duplicate_count,
        blocked_count=response.blocked_count,
        failed_count=response.failed_count,
        leads_created=sum(
            1
            for item in prepared
            if item.lead is not None and item.lead.status == "created"
        ),
    )
    logger.info(
        "people_discovery_save",
        extra={
            "event": "people_discovery_save",
            "workspace_id": str(usage.workspace_id),
            "provider_key": usage.provider_key,
            "requested_count": usage.requested_count,
            "saved_count": usage.saved_count,
            "already_exists_count": usage.already_exists_count,
            "duplicate_count": usage.duplicate_count,
            "blocked_count": usage.blocked_count,
            "failed_count": usage.failed_count,
            "leads_created": usage.leads_created,
        },
    )
    return response
