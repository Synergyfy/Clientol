import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.normalisation import normalize_organisation_name
from app.discovery.base import ConnectorError, DiscoveryQuery, NormalisedCompany
from app.discovery.registry import get_connector
from app.models.enums import (
    AuditEventType,
    ConfidenceLevel,
    LeadPriority,
    LeadStatus,
    LegalEntityStatus,
    QualificationStatus,
    SourceLicenceStatus,
    SourceStatus,
)
from app.models.intelligence import DataSource, Organisation, SourceObservation
from app.models.lead import WorkspaceLead
from app.schemas.discovery import (
    DiscoveryCompanyResult,
    DiscoveryConversionResponse,
    DiscoveryConvertRequest,
    DiscoveryDuplicateInfo,
    DiscoverySearchRequest,
    DiscoverySearchResponse,
    DiscoverySourceState,
)
from app.services import assessment, business, intelligence
from app.services.audit import record_audit_event
from app.services.duplicates import (
    describe_match_basis,
    find_organisation_duplicates,
)
from app.services.errors import DuplicateRecordError

logger = logging.getLogger(__name__)

_DEFAULT_UNSUPPORTED = [
    "domain",
    "industry",
    "company_size",
    "region",
    "city",
    "contact_data",
]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _visible(model, workspace_id: uuid.UUID):
    return or_(
        model.owner_workspace_id.is_(None),
        model.owner_workspace_id == workspace_id,
    )


def _source_state(source: DataSource) -> DiscoverySourceState:
    connector = get_connector(source.connector_key)
    if connector is None:
        eligible = False
        message = "No connector is registered for this source."
    elif source.status != SourceStatus.ACTIVE:
        eligible = False
        message = "Source is operationally disabled."
    elif source.licence_status != SourceLicenceStatus.APPROVED:
        eligible = False
        message = (
            f"Source licence status is {source.licence_status.value}; "
            "discovery is blocked."
        )
    elif not source.commercial_use_allowed:
        eligible = False
        message = "Commercial use is not permitted for this source."
    else:
        problems = connector.validate_configuration()
        eligible = not problems
        message = (
            "Approved for company discovery."
            if eligible
            else "; ".join(problems)
        )

    return DiscoverySourceState(
        source_id=source.id,
        name=source.name,
        connector_key=source.connector_key or "",
        licence_status=source.licence_status,
        operational_status=source.status,
        eligible=eligible,
        message=message,
        documentation_url=source.documentation_url,
        attribution=source.attribution_requirements,
    )


def list_discovery_sources(
    db: Session,
    *,
    workspace_id: uuid.UUID,
) -> list[DiscoverySourceState]:
    sources = db.scalars(
        select(DataSource)
        .where(
            _visible(DataSource, workspace_id),
            DataSource.connector_key.is_not(None),
        )
        .order_by(DataSource.name.asc())
    ).all()
    return [_source_state(source) for source in sources]


def search_discovery(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoverySearchRequest,
    actor_user_id: uuid.UUID | None = None,
) -> DiscoverySearchResponse:
    country = request.country
    icp_context_used: list[str] = []
    unsupported = list(_DEFAULT_UNSUPPORTED)
    icp = business.get_primary_icp(db, workspace_id)

    if request.use_icp_context and icp is not None:
        if country is None and icp.target_countries:
            if len(icp.target_countries) == 1:
                country = icp.target_countries[0]
                icp_context_used.append(f"target_country={country}")
            else:
                icp_context_used.append(
                    "target_country_selection_required="
                    + ",".join(icp.target_countries)
                )
        if icp.target_industries:
            unsupported.append("industry (ICP target industries)")
        if icp.company_size_ranges:
            unsupported.append("company_size (ICP size ranges)")

    sources = db.scalars(
        select(DataSource)
        .where(
            _visible(DataSource, workspace_id),
            DataSource.connector_key.is_not(None),
        )
        .order_by(DataSource.name.asc())
    ).all()

    states: list[DiscoverySourceState] = []
    results: list[DiscoveryCompanyResult] = []
    total = 0
    has_more = False
    supported_filters: set[str] = set()

    for source in sources:
        state = _source_state(source)
        if not state.eligible:
            states.append(state)
            continue

        connector = get_connector(source.connector_key)
        if connector is None:
            state.eligible = False
            state.message = "No connector is registered for this source."
            states.append(state)
            continue
        supported_filters.update(connector.supported_filters)

        try:
            page = connector.search(
                DiscoveryQuery(
                    company_name=request.company_name,
                    country=country,
                    lei=request.lei,
                    registration_number=request.registration_number,
                    jurisdiction=request.jurisdiction,
                    entity_status=request.entity_status,
                    registration_status=request.registration_status,
                    page=request.page,
                    page_size=request.page_size,
                )
            )
        except ConnectorError as exc:
            state.error = exc.message
            state.message = f"Connector failed: {exc.message}"
            states.append(state)
            continue
        except Exception:
            logger.exception(
                "Discovery connector failed",
                extra={
                    "event": "discovery_connector_failed",
                    "connector_key": source.connector_key,
                },
            )
            state.error = "The source failed unexpectedly."
            state.message = "Connector failed unexpectedly."
            states.append(state)
            continue

        source_results: list[DiscoveryCompanyResult] = []
        for company in page.results:
            candidates = find_organisation_duplicates(
                db,
                workspace_id=workspace_id,
                legal_name=company.legal_name,
                country=company.country,
                jurisdiction=company.jurisdiction,
                registration_number=company.registration_number,
                website_url=None,
            )
            duplicate_infos = [
                DiscoveryDuplicateInfo(
                    organisation_id=candidate.organisation.id,
                    name=candidate.organisation.name,
                    reason=describe_match_basis(candidate.match_basis),
                    match_basis=candidate.match_basis,
                    confidence=candidate.confidence,
                    existing_lead_id=candidate.existing_lead_id,
                )
                for candidate in candidates
            ]
            best_duplicate = duplicate_infos[0] if duplicate_infos else None
            existing_lead = (
                best_duplicate.existing_lead_id
                if best_duplicate is not None
                else None
            )
            assessment_result = assessment.assess_subject(
                assessment.subject_from_discovery(
                    company,
                    source_name=source.name,
                ),
                icp,
                duplicate=bool(duplicate_infos),
                existing_lead_id=existing_lead,
            )
            source_results.append(
                DiscoveryCompanyResult(
                    source_id=source.id,
                    source_name=source.name,
                    source_record_id=company.source_record_id,
                    legal_name=company.legal_name,
                    trading_name=company.trading_name,
                    country=company.country,
                    region=company.region,
                    city=company.city,
                    address=company.address,
                    jurisdiction=company.jurisdiction,
                    lei=company.lei,
                    registration_authority=company.registration_authority,
                    registration_number=company.registration_number,
                    registration_status=company.registration_status,
                    legal_form=company.legal_form,
                    organisation_status=company.organisation_status,
                    legal_entity_status=company.legal_entity_status,
                    confidence=company.confidence,
                    source_updated_at=company.source_updated_at,
                    retrieved_at=company.retrieved_at,
                    source_url=company.source_url,
                    attribution=company.attribution or page.attribution,
                    duplicates=duplicate_infos,
                    duplicate=best_duplicate,
                    existing_lead_id=existing_lead,
                    assessment=assessment_result,
                )
            )

        state.result_count = len(source_results)
        state.page = page.page
        state.page_size = page.page_size
        state.provider_total = page.total
        state.has_more = page.has_more
        state.attribution = page.attribution
        states.append(state)
        results.extend(source_results)
        total += page.total
        has_more = has_more or page.has_more

    applied_filters: list[str] = []
    if request.company_name:
        applied_filters.append("company_name")
    if country:
        applied_filters.append(f"country={country}")
    if request.lei:
        applied_filters.append(f"lei={request.lei}")
    if request.registration_number:
        applied_filters.append(
            f"registration_number={request.registration_number}"
        )
    if request.jurisdiction:
        applied_filters.append(f"jurisdiction={request.jurisdiction}")
    if request.entity_status:
        applied_filters.append(f"entity_status={request.entity_status}")
    if request.registration_status:
        applied_filters.append(
            f"registration_status={request.registration_status}"
        )
    unsupported = list(dict.fromkeys(unsupported))

    response = DiscoverySearchResponse(
        results=results,
        sources=states,
        total=total,
        page=request.page,
        page_size=request.page_size,
        has_more=has_more,
        total_kind="provider_sum",
        applied_filters=applied_filters,
        supported_filters=sorted(supported_filters),
        client_side_filters=[],
        unsupported_filters=unsupported,
        icp_context_used=icp_context_used,
        retrieved_at=_now(),
    )

    record_audit_event(
        db,
        AuditEventType.DISCOVERY_SEARCHED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="discovery_search",
        event_data={
            "company_name": request.company_name,
            "country": country,
            "sources": [str(state.source_id) for state in states if state.eligible],
            "result_count": len(results),
            "partial_failures": [
                str(state.source_id) for state in states if state.error
            ],
        },
    )
    db.commit()
    return response


def _ensure_observation(
    db: Session,
    *,
    source: DataSource,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    company: NormalisedCompany,
    field_name: str | None,
    field_value: str | None,
    confidence: ConfidenceLevel,
) -> SourceObservation:
    query = select(SourceObservation).where(
        SourceObservation.owner_workspace_id == workspace_id,
        SourceObservation.data_source_id == source.id,
        SourceObservation.entity_type == "organisation",
        SourceObservation.organisation_id == organisation_id,
        SourceObservation.source_record_id == company.source_record_id,
    )
    if field_name is None:
        query = query.where(SourceObservation.field_name.is_(None))
    else:
        query = query.where(
            SourceObservation.field_name == field_name,
            SourceObservation.field_value == field_value,
        )
    existing = db.scalar(
        query.order_by(SourceObservation.retrieved_at.desc()).limit(1)
    )
    if existing is not None:
        if (
            existing.last_verified_at is None
            or existing.last_verified_at < company.retrieved_at
        ):
            existing.last_verified_at = company.retrieved_at
        return existing

    observation = SourceObservation(
        owner_workspace_id=workspace_id,
        data_source_id=source.id,
        entity_type="organisation",
        organisation_id=organisation_id,
        source_record_id=company.source_record_id,
        record_url=company.source_url,
        access_method=source.access_method,
        retrieved_at=company.retrieved_at,
        last_verified_at=company.retrieved_at,
        confidence=confidence,
        field_name=field_name,
        field_value=field_value,
        attribution=company.attribution or source.attribution_requirements,
    )
    db.add(observation)
    return observation


def _field_values(
    company: NormalisedCompany,
    *,
    lei: str | None,
) -> list[tuple[str, str | None]]:
    return [
        ("legal_name", company.legal_name),
        ("trading_name", company.trading_name),
        ("country", company.country),
        ("region", company.region),
        ("city", company.city),
        ("address", company.address),
        ("jurisdiction", company.jurisdiction),
        ("registration_authority", company.registration_authority),
        ("registration_number", company.registration_number),
        ("registration_status", company.registration_status),
        ("legal_form", company.legal_form),
        ("organisation_status", company.organisation_status),
        ("legal_entity_status", company.legal_entity_status),
        ("lei", lei),
    ]


def convert_discovery_result(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoveryConvertRequest,
    actor_user_id: uuid.UUID | None = None,
) -> DiscoveryConversionResponse:
    source = intelligence.get_data_source(
        db,
        workspace_id=workspace_id,
        source_id=request.source_id,
    )
    if source is None:
        raise ValueError("Data source not found")

    state = _source_state(source)
    if not state.eligible:
        raise ValueError(state.message)

    connector = get_connector(source.connector_key)
    if connector is None:
        raise ValueError("No connector is registered for this source")

    company = connector.fetch(request.source_record_id)
    lei = company.lei or (
        company.source_record_id if source.connector_key == "gleif" else None
    )
    try:
        legal_entity_status = (
            LegalEntityStatus(company.legal_entity_status)
            if company.legal_entity_status
            else None
        )
    except ValueError:
        legal_entity_status = LegalEntityStatus.UNKNOWN
    candidates = find_organisation_duplicates(
        db,
        workspace_id=workspace_id,
        legal_name=company.legal_name,
        country=company.country,
        jurisdiction=company.jurisdiction,
        registration_number=company.registration_number,
        website_url=None,
    )

    created_organisation = False
    if request.organisation_id is not None:
        organisation = intelligence.get_organisation(
            db,
            workspace_id=workspace_id,
            organisation_id=request.organisation_id,
        )
        if organisation is None:
            raise ValueError("Organisation not found")
        if organisation.archived_at is not None:
            raise ValueError("Cannot attach a lead to an archived organisation")
        if not any(
            candidate.organisation.id == organisation.id
            for candidate in candidates
        ):
            raise ValueError(
                "The selected organisation does not match the discovery record"
            )
    else:
        if candidates:
            first = candidates[0]
            raise DuplicateRecordError(
                "A matching organisation already exists: "
                f"{first.organisation.name} ({first.organisation.id}) — "
                f"{describe_match_basis(first.match_basis)}. "
                "Review it or convert using organisation_id.",
                candidates=[
                    {
                        "id": str(candidate.organisation.id),
                        "name": candidate.organisation.name,
                        "reason": describe_match_basis(candidate.match_basis),
                    }
                    for candidate in candidates
                ],
            )

        organisation = Organisation(
            owner_workspace_id=workspace_id,
            name=company.legal_name,
            normalized_name=normalize_organisation_name(company.legal_name),
            trading_name=company.trading_name,
            country=company.country,
            region=company.region,
            city=company.city,
            address=company.address,
            lei=lei,
            registration_authority=company.registration_authority,
            registration_number=company.registration_number,
            registration_jurisdiction=(
                (company.jurisdiction or company.country or "").upper() or None
            ),
            registration_status=company.registration_status,
            legal_form=company.legal_form,
            organisation_status=company.organisation_status,
            legal_entity_status=legal_entity_status,
            first_observed_at=company.retrieved_at,
            last_observed_at=company.retrieved_at,
        )
        db.add(organisation)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise DuplicateRecordError(
                "An organisation with this registration already exists. "
                "Review the existing record before converting.",
                candidates=[],
            ) from exc
        created_organisation = True

    existing_lead = next(
        (
            candidate.existing_lead_id
            for candidate in candidates
            if candidate.organisation.id == organisation.id
        ),
        None,
    )
    if existing_lead is not None:
        raise DuplicateRecordError(
            "This organisation already has an active workspace lead "
            f"({existing_lead}). Open the existing lead instead.",
            candidates=[
                {
                    "id": str(existing_lead),
                    "name": organisation.name,
                    "reason": "active workspace lead",
                }
            ],
        )

    try:
        confidence = ConfidenceLevel(company.confidence)
    except ValueError:
        confidence = ConfidenceLevel.UNKNOWN

    anchor = _ensure_observation(
        db,
        source=source,
        workspace_id=workspace_id,
        organisation_id=organisation.id,
        company=company,
        field_name=None,
        field_value=None,
        confidence=confidence,
    )
    field_observations: list[SourceObservation] = []
    for field_name, field_value in _field_values(company, lei=lei):
        if field_value is None or not str(field_value).strip():
            continue
        field_observations.append(
            _ensure_observation(
                db,
                source=source,
                workspace_id=workspace_id,
                organisation_id=organisation.id,
                company=company,
                field_name=field_name,
                field_value=str(field_value),
                confidence=confidence,
            )
        )

    icp = business.get_primary_icp(db, workspace_id)
    lead = WorkspaceLead(
        workspace_id=workspace_id,
        organisation_id=organisation.id,
        display_name=organisation.name,
        source=source.name,
        status=LeadStatus.NEW,
        priority=LeadPriority.MEDIUM,
        notes=request.notes,
        qualification_status=QualificationStatus.UNREVIEWED,
        icp_id=icp.id if icp is not None else None,
        last_activity_at=_now(),
    )
    db.add(lead)

    try:
        db.flush()
        if created_organisation:
            record_audit_event(
                db,
                AuditEventType.ORGANISATION_CREATED,
                actor_user_id=actor_user_id,
                workspace_id=workspace_id,
                target_type="organisation",
                target_id=str(organisation.id),
                event_data={"source": source.name},
            )
        record_audit_event(
            db,
            AuditEventType.SOURCE_OBSERVATION_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="source_observation",
            target_id=str(anchor.id),
            event_data={
                "entity_type": "organisation",
                "field_observation_count": len(field_observations),
            },
        )
        record_audit_event(
            db,
            AuditEventType.LEAD_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
            event_data={"source": source.name},
        )
        record_audit_event(
            db,
            AuditEventType.DISCOVERY_RESULT_CONVERTED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
            event_data={
                "source_id": str(source.id),
                "source_record_id": company.source_record_id,
                "created_organisation": created_organisation,
                "field_observation_count": len(field_observations),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(organisation)
    db.refresh(lead)
    observation_ids = [anchor.id] + [
        observation.id for observation in field_observations
    ]
    return DiscoveryConversionResponse(
        lead=lead,  # type: ignore[arg-type]
        organisation=organisation,  # type: ignore[arg-type]
        created_organisation=created_organisation,
        source_observation_id=anchor.id,
        source_observation_ids=observation_ids,
    )
