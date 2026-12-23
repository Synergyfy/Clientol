import logging
import time
import uuid
from datetime import datetime, timezone

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.normalisation import normalize_organisation_name
from app.discovery import library_search
from app.discovery.base import ConnectorError, DiscoveryQuery, NormalisedCompany
from app.discovery.registry import get_connector
from app.models.business import Service
from app.models.business_library import BusinessLibraryRecord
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
from app.models.prospect_search import ProspectSearchLog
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
    "contact_data",
    "buying_intent",
    "revenue",
    "job_profile",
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


def _active_service_terms(
    db: Session, *, workspace_id: uuid.UUID
) -> tuple[str, ...]:
    services = db.scalars(
        select(Service).where(
            Service.workspace_id == workspace_id,
            Service.is_active.is_(True),
        )
    ).all()
    terms: list[str] = []
    seen: set[str] = set()
    stop = {"the", "and", "for", "with", "from", "your", "our", "services", "service"}
    for service in services:
        candidates = [service.name, *list(service.categories or [])]
        for candidate in candidates:
            if not candidate:
                continue
            normalized = candidate.strip().casefold()
            if len(normalized) >= 3 and normalized not in seen:
                seen.add(normalized)
                terms.append(normalized)
            for token in normalized.replace("-", " ").replace("/", " ").split():
                cleaned = token.strip(".,()[]:;")
                if (
                    len(cleaned) >= 4
                    and cleaned not in stop
                    and cleaned not in seen
                ):
                    seen.add(cleaned)
                    terms.append(cleaned)
    return tuple(terms[:12])


def _combined_sort_key(result: DiscoveryCompanyResult) -> tuple:
    fit_rank = {
        "limited_match": 0,
        "insufficient_evidence": 1,
        "not_configured": 2,
        "mismatch": 3,
    }.get(result.assessment.icp_fit, 4)
    freshness_rank = {"fresh": 0, "unknown": 1, "stale": 2}.get(
        result.freshness_status or "unknown", 1
    )
    origin_rank = 0 if result.record_origin == "business_library" else 1
    return (
        fit_rank,
        -result.assessment.matched_count,
        origin_rank,
        freshness_rank,
        result.legal_name.casefold(),
    )


def _external_identity_keys(company: NormalisedCompany, source: DataSource) -> set[str]:
    keys: set[str] = set()
    if company.lei:
        keys.add(f"lei:{company.lei.upper()}")
    if company.registration_number:
        jurisdiction = (company.jurisdiction or company.country or "").strip().upper()
        if jurisdiction:
            keys.add(f"reg:{jurisdiction}:{company.registration_number}")
    if not keys:
        keys.add(f"source:{source.id}:{company.source_record_id}")
    return keys


def search_discovery(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoverySearchRequest,
    actor_user_id: uuid.UUID | None = None,
) -> DiscoverySearchResponse:
    started = time.perf_counter()
    country = request.country
    icp_context_used: list[str] = []
    unsupported = list(_DEFAULT_UNSUPPORTED)
    icp = business.get_primary_icp(db, workspace_id)
    service_terms = _active_service_terms(db, workspace_id=workspace_id)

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

    library_total, library_icp_used = library_search.count_library_matches(
        db,
        workspace_id=workspace_id,
        request=request,
        icp=icp,
    )
    for item in library_icp_used:
        if item not in icp_context_used:
            icp_context_used.append(item)

    page_size = request.page_size
    page_offset = (request.page - 1) * page_size
    exact_library_match = (
        library_total > 0
        and request.page == 1
        and library_search.has_exact_library_match(
            db,
            workspace_id=workspace_id,
            request=request,
            icp=icp,
        )
    )
    needs_external = (
        library_total < request.page * page_size and not exact_library_match
    )

    library_results: list[DiscoveryCompanyResult] = []
    if needs_external:
        fetch_limit = min(500, max(request.page * page_size, 50))
        library_results, _, _ = library_search.search_library(
            db,
            workspace_id=workspace_id,
            request=request,
            icp=icp,
            service_terms=service_terms,
            limit=fetch_limit,
            offset=0,
        )
    else:
        library_results, _, _ = library_search.search_library(
            db,
            workspace_id=workspace_id,
            request=request,
            icp=icp,
            service_terms=service_terms,
            limit=page_size,
            offset=page_offset,
        )

    sources = db.scalars(
        select(DataSource)
        .where(
            _visible(DataSource, workspace_id),
            DataSource.connector_key.is_not(None),
        )
        .order_by(DataSource.name.asc())
    ).all()

    states: list[DiscoverySourceState] = []
    external_results: list[DiscoveryCompanyResult] = []
    external_total = 0
    external_has_more = False
    supported_filters: set[str] = set(library_search._LIBRARY_SUPPORTED_FILTERS)
    library_org_ids = {result.organisation_id for result in library_results}
    seen_external_keys: set[str] = set()
    external_sources_log: list[dict] = []
    source_failures: list[dict] = []
    can_query_external = any(
        (request.company_name, request.lei, request.registration_number)
    )

    for source in sources:
        state = _source_state(source)
        if not needs_external:
            if state.eligible:
                state.message = (
                    "Not queried because stored Clientol business records "
                    "were sufficient for this search."
                )
            states.append(state)
            continue
        if not can_query_external:
            state.message = (
                "Not queried because live source searches require a business "
                "name, LEI or registration number. Stored library results "
                "are shown where available."
            )
            states.append(state)
            continue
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
                    page_size=page_size,
                )
            )
        except ConnectorError as exc:
            state.error = exc.message
            state.message = f"Connector failed: {exc.message}"
            source_failures.append(
                {"source_id": str(source.id), "name": source.name, "error": exc.message}
            )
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
            source_failures.append(
                {
                    "source_id": str(source.id),
                    "name": source.name,
                    "error": state.error,
                }
            )
            states.append(state)
            continue

        source_results: list[DiscoveryCompanyResult] = []
        for company in page.results:
            library_match = library_search.find_library_match_for_external(
                db,
                workspace_id=workspace_id,
                company=company,
            )
            if library_match is not None:
                organisation, record, library_source = library_match
                try:
                    library_search.enrich_library_from_external(
                        db,
                        organisation=organisation,
                        record=record,
                        source=source,
                        company=company,
                        actor_user_id=actor_user_id,
                    )
                except Exception:
                    logger.exception(
                        "Incremental enrichment from external source failed",
                        extra={
                            "event": "discovery_library_enrichment_failed",
                            "source_id": str(source.id),
                        },
                    )
                # When the stored record is already in this result set it is
                # the canonical consolidated result. If filters excluded it,
                # allow the approved external result through without creating
                # a duplicate stored entity.
                if organisation.id in library_org_ids:
                    continue

            identity_keys = _external_identity_keys(company, source)
            if identity_keys & seen_external_keys:
                continue
            seen_external_keys.update(identity_keys)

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
                best_duplicate.existing_lead_id if best_duplicate is not None else None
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
                    record_origin="external_source",
                    source_context=(
                        "Additional information retrieved from an approved source"
                    ),
                )
            )

        state.result_count = len(source_results)
        state.page = page.page
        state.page_size = page.page_size
        state.provider_total = page.total
        state.has_more = page.has_more
        state.attribution = page.attribution
        states.append(state)
        external_results.extend(source_results)
        external_total += page.total
        external_has_more = external_has_more or page.has_more
        external_sources_log.append(
            {
                "source_id": str(source.id),
                "name": source.name,
                "result_count": len(source_results),
                "provider_total": page.total,
                "error": None,
            }
        )

    if needs_external:
        combined = list(library_results) + list(external_results)
        # Defensive deduplication by central library identity.
        deduped: list[DiscoveryCompanyResult] = []
        seen_library_orgs: set[str] = set()
        for item in combined:
            if item.record_origin == "business_library" and item.organisation_id:
                org_key = str(item.organisation_id)
                if org_key in seen_library_orgs:
                    continue
                seen_library_orgs.add(org_key)
            deduped.append(item)
        deduped.sort(key=_combined_sort_key)
        page_results = deduped[page_offset:page_offset + page_size]
        total = library_total + external_total
        has_more = external_has_more or (page_offset + page_size < total)
    else:
        page_results = library_results
        total = library_total
        has_more = page_offset + page_size < library_total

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

    external_queried = [entry["source_id"] for entry in external_sources_log]
    external_skipped = [
        str(state.source_id)
        for state in states
        if str(state.source_id) not in external_queried
    ]
    if external_queried and library_total:
        search_scope = "combined"
    elif library_results or library_total:
        search_scope = "business_library"
    elif external_queried:
        search_scope = "external_sources"
    else:
        search_scope = "business_library"

    response = DiscoverySearchResponse(
        results=page_results,
        sources=states,
        total=total,
        page=request.page,
        page_size=page_size,
        has_more=has_more,
        total_kind="provider_sum",
        applied_filters=applied_filters,
        supported_filters=sorted(supported_filters),
        client_side_filters=[],
        unsupported_filters=unsupported,
        icp_context_used=list(dict.fromkeys(icp_context_used)),
        retrieved_at=_now(),
        library_result_count=library_total,
        external_result_count=len(external_results),
        external_sources_queried=external_queried,
        external_sources_skipped=external_skipped,
        search_scope=search_scope,
    )

    duration_ms = int((time.perf_counter() - started) * 1000)
    db.add(
        ProspectSearchLog(
            workspace_id=workspace_id,
            actor_user_id=actor_user_id,
            request_filters=request.model_dump(mode="json"),
            library_result_count=library_total,
            external_result_count=len(external_results),
            returned_count=len(page_results),
            total_results=total,
            external_sources=external_sources_log,
            source_failures=source_failures,
            search_duration_ms=duration_ms,
            searched_at=_now(),
        )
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
            "filters": request.model_dump(mode="json"),
            "sources": external_queried,
            "library_result_count": library_total,
            "external_result_count": len(external_results),
            "result_count": len(page_results),
            "total_results": total,
            "search_scope": search_scope,
            "duration_ms": duration_ms,
            "partial_failures": [
                failure["source_id"] for failure in source_failures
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


def _convert_library_result(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoveryConvertRequest,
    organisation_id: uuid.UUID,
    actor_user_id: uuid.UUID | None = None,
) -> DiscoveryConversionResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise ValueError("Organisation not found")
    if organisation.archived_at is not None:
        raise ValueError("Cannot attach a lead to an archived organisation")
    record = db.get(BusinessLibraryRecord, organisation.id)
    if record is None:
        raise ValueError("Stored business record not found")
    source = db.get(DataSource, record.source_id) if record.source_id else None
    if (
        not record.is_prospecting_allowed
        or record.record_status in {"excluded", "invalid"}
        or source is None
        or source.status != SourceStatus.ACTIVE
        or source.licence_status != SourceLicenceStatus.APPROVED
        or not source.commercial_use_allowed
    ):
        raise ValueError(
            "This stored business record is not approved for customer prospecting."
        )

    existing_lead_id = db.scalar(
        select(WorkspaceLead.id).where(
            WorkspaceLead.workspace_id == workspace_id,
            WorkspaceLead.organisation_id == organisation.id,
            WorkspaceLead.archived_at.is_(None),
        )
    )
    if existing_lead_id is not None:
        raise DuplicateRecordError(
            "This organisation already has an active workspace lead "
            f"({existing_lead_id}). Open the existing lead instead.",
            candidates=[
                {
                    "id": str(existing_lead_id),
                    "name": organisation.name,
                    "reason": "active workspace lead",
                }
            ],
        )

    now = _now()
    legal_entity_status = (
        organisation.legal_entity_status.value
        if organisation.legal_entity_status is not None
        else None
    )
    try:
        confidence = (
            ConfidenceLevel.HIGH
            if record.quality_status == "verified"
            else ConfidenceLevel.MEDIUM
        )
    except Exception:
        confidence = ConfidenceLevel.MEDIUM
    company = NormalisedCompany(
        source_record_id=(
            request.source_record_id
            or record.source_record_id
            or f"library:{organisation.id}"
        )[:300],
        legal_name=organisation.name,
        trading_name=organisation.trading_name,
        country=organisation.country,
        region=organisation.region,
        city=organisation.city,
        address=organisation.address,
        jurisdiction=organisation.registration_jurisdiction,
        lei=organisation.lei,
        registration_authority=organisation.registration_authority,
        registration_number=organisation.registration_number,
        registration_status=(
            organisation.registration_status or record.business_status
        ),
        legal_form=organisation.legal_form,
        organisation_status=organisation.organisation_status,
        legal_entity_status=legal_entity_status,
        source_url=record.source_url,
        source_updated_at=record.source_collected_at,
        retrieved_at=now,
        confidence=confidence.value,
        attribution=source.attribution_requirements or source.licence_reference,
    )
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
    for field_name, field_value in _field_values(company, lei=organisation.lei):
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
        source=(source.name or "Clientol Business Database")[:100],
        status=LeadStatus.NEW,
        priority=LeadPriority.MEDIUM,
        notes=request.notes,
        qualification_status=QualificationStatus.UNREVIEWED,
        icp_id=icp.id if icp is not None else None,
        last_activity_at=now,
    )
    db.add(lead)
    try:
        db.flush()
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
                "business_library_record": True,
            },
        )
        record_audit_event(
            db,
            AuditEventType.LEAD_CREATED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="lead",
            target_id=str(lead.id),
            event_data={"source": source.name, "business_library": True},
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
                "organisation_id": str(organisation.id),
                "created_organisation": False,
                "business_library_record": True,
                "field_observation_count": len(field_observations),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(lead)
    observation_ids = [anchor.id] + [
        observation.id for observation in field_observations
    ]
    return DiscoveryConversionResponse(
        lead=lead,  # type: ignore[arg-type]
        organisation=organisation,  # type: ignore[arg-type]
        created_organisation=False,
        source_observation_id=anchor.id,
        source_observation_ids=observation_ids,
    )


def convert_discovery_result(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoveryConvertRequest,
    actor_user_id: uuid.UUID | None = None,
) -> DiscoveryConversionResponse:
    library_organisation_id = request.organisation_id
    if library_organisation_id is None and request.source_record_id.startswith("library:"):
        try:
            library_organisation_id = uuid.UUID(
                request.source_record_id.split(":", 1)[1]
            )
        except (ValueError, IndexError):
            library_organisation_id = None
    if (
        library_organisation_id is not None
        and db.get(BusinessLibraryRecord, library_organisation_id) is not None
    ):
        return _convert_library_result(
            db,
            workspace_id=workspace_id,
            request=request,
            organisation_id=library_organisation_id,
            actor_user_id=actor_user_id,
        )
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
