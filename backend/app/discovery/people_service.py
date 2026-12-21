import logging
import uuid
from dataclasses import replace

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.normalisation import normalize_domain, normalize_organisation_name
from app.discovery.base import ConnectorError
from app.discovery.people_base import (
    PeopleDiscoveryQuery,
    validate_people_query,
)
from app.discovery.people_cursor import (
    PeopleCursorContext,
    decode_people_cursor,
    encode_people_cursor,
    query_fingerprint,
)
from app.discovery.people_governance import (
    PeopleSourceEligibility,
    evaluate_people_source,
)
from app.discovery.people_registry import get_people_connector
from app.discovery.people_selection import (
    PeopleSelectionContext,
    encode_people_search_token,
    encode_people_selection,
    person_to_payload,
)
from app.discovery.people_usage import build_people_search_usage
from app.models.enums import AuditEventType
from app.models.intelligence import DataSource, Organisation
from app.schemas.people_discovery import (
    PeopleCompanyMatch,
    PeopleDiscoveryCapabilityResponse,
    PeopleDiscoveryResult,
    PeopleDiscoverySearchRequest,
    PeopleDiscoverySearchResponse,
    PeopleDiscoverySourceInfo,
)
from app.services import intelligence
from app.services.audit import record_audit_event

logger = logging.getLogger(__name__)

_OPTIONAL_FILTERS = frozenset({"department", "location_country"})
_REQUIRED_PERMITTED_FIELDS = frozenset({"full_name", "source_record_id"})


class PeopleDiscoveryUnavailableError(Exception):
    """People discovery is configured but not eligible for execution."""


def _visible(model, workspace_id: uuid.UUID):
    return or_(
        model.owner_workspace_id.is_(None),
        model.owner_workspace_id == workspace_id,
    )


def source_info(source: DataSource) -> PeopleDiscoverySourceInfo:
    return PeopleDiscoverySourceInfo(
        id=source.id,
        name=source.name,
        connector_key=source.connector_key or "",
        status=source.status,
        licence_status=source.licence_status,
        commercial_use_allowed=source.commercial_use_allowed,
        permitted_fields=source.permitted_fields,
        attribution=source.attribution_requirements,
        documentation_url=source.documentation_url,
    )


def _name_category(
    organisation_name: str,
    provider_company_name: str | None,
) -> str:
    if not provider_company_name:
        return "uncertain"
    organisation_key = normalize_organisation_name(organisation_name)
    provider_key = normalize_organisation_name(provider_company_name)
    if not organisation_key or not provider_key:
        return "uncertain"
    if organisation_key == provider_key:
        return "strong_name"
    organisation_tokens = set(organisation_key.split())
    provider_tokens = set(provider_key.split())
    if organisation_tokens and provider_tokens and (
        organisation_tokens.issubset(provider_tokens)
        or provider_tokens.issubset(organisation_tokens)
    ):
        return "possible_name"
    return "uncertain"


def _same_name_peer_count(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation: Organisation,
) -> int:
    normalized_name = organisation.normalized_name or normalize_organisation_name(
        organisation.name
    )
    if not normalized_name:
        return 0
    count = db.scalar(
        select(func.count())
        .select_from(Organisation)
        .where(
            _visible(Organisation, workspace_id),
            Organisation.archived_at.is_(None),
            Organisation.normalized_name == normalized_name,
            Organisation.id != organisation.id,
        )
    )
    return int(count or 0)


def _company_match(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation: Organisation,
    connector,
) -> PeopleCompanyMatch:
    supported = connector.supported_filters if connector is not None else frozenset()
    if organisation.normalized_domain and "company_domain" in supported:
        return PeopleCompanyMatch(
            basis="domain",
            category="exact_domain",
            confidence="high",
            note=(
                "Search is anchored to the organisation's stored website domain. "
                "Provider-reported employer domains are checked against it."
            ),
            organisation_name=organisation.name,
        )
    if organisation.name and "company_name" in supported:
        if _same_name_peer_count(
            db,
            workspace_id=workspace_id,
            organisation=organisation,
        ):
            return PeopleCompanyMatch(
                basis="legal_name",
                category="uncertain",
                confidence="unknown",
                note=(
                    "Multiple visible organisations share this name. Add a "
                    "website domain or distinguish the organisations before "
                    "searching, so results are not confidently linked to the "
                    "wrong company."
                ),
                organisation_name=organisation.name,
                ambiguous=True,
                requires_refinement=True,
            )
        return PeopleCompanyMatch(
            basis="legal_name",
            category="possible_name",
            confidence="low",
            note=(
                "Search is anchored by organisation name only. Results are "
                "checked against provider-reported employer names; add a "
                "website domain for a stronger match."
            ),
            organisation_name=organisation.name,
        )
    return PeopleCompanyMatch(
        basis="unavailable",
        category="uncertain",
        confidence="unknown",
        note=(
            "The connector does not support a reliable company identifier for "
            "this organisation. Add a website domain or choose another provider."
        ),
        organisation_name=organisation.name,
    )


def _result_company_match(
    organisation: Organisation,
    anchor: PeopleCompanyMatch,
    person,
) -> tuple[str, str, str]:
    organisation_domain = organisation.normalized_domain
    person_domain = normalize_domain(person.company_domain)
    if anchor.category == "exact_domain" and organisation_domain:
        if person_domain == organisation_domain:
            return (
                "exact_domain",
                "high",
                "Provider-reported employer domain matches the selected "
                "organisation.",
            )
        if person_domain and person_domain != organisation_domain:
            return (
                "uncertain",
                "unknown",
                "Provider reports a different employer domain from the selected "
                "organisation.",
            )

    name_category = _name_category(
        organisation.name,
        person.provider_company_name,
    )
    if name_category == "strong_name":
        return (
            "strong_name",
            "medium",
            "Provider-reported employer name matches the selected organisation; "
            "this is name-based evidence, not domain verification.",
        )
    if name_category == "possible_name":
        return (
            "possible_name",
            "low",
            "Provider-reported employer name only partially matches the selected "
            "organisation. Verify the company identity.",
        )
    return (
        "uncertain",
        "unknown",
        "The provider did not return enough employer evidence to confirm this "
        "person belongs to the selected organisation.",
    )


_RESULT_FIELDS = (
    "job_title",
    "department",
    "seniority",
    "provider_company_name",
    "email",
    "provider_email_quality",
    "phone",
    "profile_url",
    "country",
    "region",
    "city",
)


def _availability(
    *,
    settings,
    source: DataSource | None,
    connector,
) -> tuple[bool, str, PeopleSourceEligibility | None]:
    if not settings.people_discovery_enabled:
        return False, "External people discovery is disabled.", None
    if not settings.people_discovery_provider:
        return False, "People discovery provider is not configured.", None
    if connector is None:
        return (
            False,
            "No people connector is registered for the configured provider.",
            None,
        )

    config_problems = [
        problem
        for problem in settings.people_discovery_problems()
        if problem != "People discovery is disabled."
    ]
    if config_problems:
        return False, "; ".join(config_problems), None
    if source is None:
        return (
            False,
            "No people-discovery source is configured for this provider.",
            None,
        )

    eligibility = evaluate_people_source(
        source,
        connector=connector,
        feature_enabled=True,
    )
    return eligibility.eligible, eligibility.message, eligibility


def _get_source(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    provider_key: str,
) -> DataSource | None:
    return db.scalar(
        select(DataSource)
        .where(
            _visible(DataSource, workspace_id),
            DataSource.connector_key == provider_key,
        )
        .order_by(DataSource.created_at.asc())
        .limit(1)
    )


def get_people_discovery_capabilities(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
) -> PeopleDiscoveryCapabilityResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise LookupError("Organisation not found")

    settings = get_settings()
    provider_key = settings.people_discovery_provider
    connector = get_people_connector(provider_key)
    source = (
        _get_source(db, workspace_id=workspace_id, provider_key=provider_key)
        if provider_key
        else None
    )
    available, message, _ = _availability(
        settings=settings,
        source=source,
        connector=connector,
    )
    supported = sorted(connector.supported_filters) if connector else []
    max_page_size = (
        min(connector.max_page_size, settings.people_discovery_max_page_size)
        if connector
        else settings.people_discovery_max_page_size
    )
    return PeopleDiscoveryCapabilityResponse(
        enabled=settings.people_discovery_enabled,
        available=available,
        message=message,
        source=source_info(source) if source else None,
        supported_filters=supported,
        unsupported_filters=sorted(_OPTIONAL_FILTERS - set(supported)),
        max_page_size=max_page_size,
        company_match=_company_match(
            db,
            workspace_id=workspace_id,
            organisation=organisation,
            connector=connector,
        ),
    )


def search_people(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation_id: uuid.UUID,
    request: PeopleDiscoverySearchRequest,
    actor_user_id: uuid.UUID | None = None,
) -> PeopleDiscoverySearchResponse:
    organisation = intelligence.get_organisation(
        db,
        workspace_id=workspace_id,
        organisation_id=organisation_id,
    )
    if organisation is None:
        raise LookupError("Organisation not found")

    settings = get_settings()
    provider_key = settings.people_discovery_provider
    connector = get_people_connector(provider_key)
    source = (
        _get_source(db, workspace_id=workspace_id, provider_key=provider_key)
        if provider_key
        else None
    )
    available, message, _ = _availability(
        settings=settings,
        source=source,
        connector=connector,
    )
    if not available or connector is None or source is None:
        raise PeopleDiscoveryUnavailableError(message)

    company_match = _company_match(
        db,
        workspace_id=workspace_id,
        organisation=organisation,
        connector=connector,
    )
    if company_match.requires_refinement:
        raise ConnectorError("ambiguous_company_match", company_match.note)
    if company_match.basis == "unavailable":
        raise ConnectorError("company_match_required", company_match.note)

    requested_filters = {
        "job_title": bool(request.job_title),
        "department": bool(request.department),
        "seniority": bool(request.seniority),
        "location_country": bool(request.location_country),
        "person_name": bool(request.person_name),
    }
    unsupported = sorted(
        name
        for name, supplied in requested_filters.items()
        if supplied and name not in connector.supported_filters
    )
    if unsupported:
        raise ConnectorError(
            "unsupported_filter",
            "The configured provider does not support: "
            + ", ".join(unsupported)
            + ".",
        )

    max_page_size = min(
        connector.max_page_size,
        settings.people_discovery_max_page_size,
    )
    if request.page_size > max_page_size:
        raise ConnectorError(
            "invalid_query",
            f"Page size must be between 1 and {max_page_size}.",
        )

    base_query = PeopleDiscoveryQuery(
        organisation_legal_name=(
            organisation.name if company_match.basis == "legal_name" else None
        ),
        organisation_domain=(
            organisation.normalized_domain
            if company_match.basis == "domain"
            else None
        ),
        person_name=request.person_name,
        job_titles=(request.job_title,) if request.job_title else (),
        departments=(request.department,) if request.department else (),
        seniorities=(request.seniority,) if request.seniority else (),
        location_country=request.location_country,
        page=request.page,
        page_size=request.page_size,
    )
    validate_people_query(connector, base_query)
    fingerprint = query_fingerprint(base_query)

    if settings.people_discovery_cursor_secret is None:
        raise PeopleDiscoveryUnavailableError(
            "People discovery token signing is not configured."
        )
    token_secret = settings.people_discovery_cursor_secret.get_secret_value()
    search_context = PeopleSelectionContext(
        provider_key=connector.key,
        workspace_id=str(workspace_id),
        organisation_id=str(organisation.id),
        source_id=str(source.id),
        query_fingerprint=fingerprint,
        search_id=uuid.uuid4().hex,
    )
    search_token = encode_people_search_token(
        secret=token_secret,
        context=search_context,
        ttl_seconds=settings.people_discovery_selection_ttl_seconds,
    )

    query = base_query
    if request.cursor:
        context, provider_cursor = decode_people_cursor(
            secret=token_secret,
            token=request.cursor,
        )
        expected = PeopleCursorContext(
            provider_key=connector.key,
            workspace_id=str(workspace_id),
            organisation_id=str(organisation.id),
            query_fingerprint=fingerprint,
        )
        if context != expected:
            raise ConnectorError(
                "invalid_cursor",
                "This page has expired or belongs to a different search. "
                "Rerun the search.",
            )
        query = replace(base_query, cursor=provider_cursor)

    try:
        page = connector.search(query)
    except ConnectorError as exc:
        logger.warning(
            "people_discovery_search_failed",
            extra={
                "event": "people_discovery_search_failed",
                "workspace_id": str(workspace_id),
                "provider_key": connector.key,
                "error_code": exc.code,
                "is_pagination": bool(request.cursor),
            },
        )
        record_audit_event(
            db,
            AuditEventType.PEOPLE_DISCOVERY_SEARCH_FAILED,
            actor_user_id=actor_user_id,
            workspace_id=workspace_id,
            target_type="people_discovery_search",
            target_id=str(organisation.id),
            event_data={
                "provider": connector.key,
                "source_id": str(source.id),
                "error_code": exc.code,
                "is_pagination": bool(request.cursor),
                "applied_filters": sorted(query.active_filters),
            },
        )
        try:
            db.commit()
        except Exception:
            db.rollback()
        raise

    page_results = []
    for person in page.results:
        category, confidence, note = _result_company_match(
            organisation,
            company_match,
            person,
        )
        page_results.append(
            replace(
                person,
                company_match_category=category,
                company_match_confidence=confidence,
                company_match_note=note,
            )
        )

    next_cursor = None
    if page.next_cursor:
        next_cursor = encode_people_cursor(
            secret=token_secret,
            context=PeopleCursorContext(
                provider_key=connector.key,
                workspace_id=str(workspace_id),
                organisation_id=str(organisation.id),
                query_fingerprint=fingerprint,
            ),
            provider_cursor=page.next_cursor,
            ttl_seconds=settings.people_discovery_cursor_ttl_seconds,
        )

    permitted = {
        field.strip().lower()
        for field in source.permitted_fields
        if isinstance(field, str) and field.strip()
    }
    missing_permitted = _REQUIRED_PERMITTED_FIELDS - permitted
    if missing_permitted:
        raise PeopleDiscoveryUnavailableError(
            "The source does not permit required people fields: "
            + ", ".join(sorted(missing_permitted))
            + "."
        )

    def allowed(field: str, value):
        return value if field in permitted else None

    def selection_token(person) -> str:
        gated_person = replace(
            person,
            first_name=allowed("first_name", person.first_name),
            last_name=allowed("last_name", person.last_name),
            job_title=allowed("job_title", person.job_title),
            department=allowed("department", person.department),
            seniority=allowed("seniority", person.seniority),
            provider_company_id=allowed(
                "provider_company_id", person.provider_company_id
            ),
            provider_company_name=allowed(
                "provider_company_name", person.provider_company_name
            ),
            company_domain=allowed("company_domain", person.company_domain),
            company_lei=allowed("company_lei", person.company_lei),
            email=allowed("email", person.email),
            provider_email_quality=allowed(
                "provider_email_quality", person.provider_email_quality
            ),
            email_verification_status=allowed(
                "email_verification_status", person.email_verification_status
            ),
            phone=allowed("phone", person.phone),
            profile_url=allowed("profile_url", person.profile_url),
            country=allowed("country", person.country),
            region=allowed("region", person.region),
            city=allowed("city", person.city),
            source_url=allowed("source_url", person.source_url),
            source_updated_at=allowed(
                "source_updated_at", person.source_updated_at
            ),
            confidence=allowed("confidence", person.confidence) or "unknown",
        )
        return encode_people_selection(
            secret=token_secret,
            context=search_context,
            person=person_to_payload(gated_person),
            ttl_seconds=settings.people_discovery_selection_ttl_seconds,
        )

    provider_reported_fields = sorted(
        {
            field_name
            for person in page_results
            for field_name in _RESULT_FIELDS
            if getattr(person, field_name, None)
        }
    )
    unavailable_fields = [
        field_name
        for field_name in _RESULT_FIELDS
        if field_name not in provider_reported_fields
    ]

    usage = build_people_search_usage(
        workspace_id=workspace_id,
        provider_key=connector.key,
        page=page,
    )
    logger.info(
        "people_discovery_search",
        extra={
            "event": "people_discovery_search",
            "workspace_id": str(usage.workspace_id),
            "provider_key": usage.provider_key,
            "result_count": usage.result_count,
            "page": usage.page,
            "page_size": usage.page_size,
            "has_more": usage.has_more,
            "estimated_credit_units": usage.estimated_credit_units,
        },
    )
    record_audit_event(
        db,
        AuditEventType.DISCOVERY_SEARCHED,
        actor_user_id=actor_user_id,
        workspace_id=workspace_id,
        target_type="people_discovery_search",
        target_id=str(organisation.id),
        event_data={
            "provider": connector.key,
            "source_id": str(source.id),
            "page": page.page,
            "page_size": page.page_size,
            "result_count": len(page_results),
            "has_more": page.has_more,
            "is_pagination": bool(request.cursor),
            "outcome": "succeeded",
            "applied_filters": sorted(query.active_filters),
        },
    )
    db.commit()

    return PeopleDiscoverySearchResponse(
        results=[
            PeopleDiscoveryResult(
                source_record_id=person.source_record_id,
                full_name=person.full_name,
                first_name=allowed("first_name", person.first_name),
                last_name=allowed("last_name", person.last_name),
                job_title=allowed("job_title", person.job_title),
                department=allowed("department", person.department),
                seniority=allowed("seniority", person.seniority),
                provider_company_id=allowed(
                    "provider_company_id", person.provider_company_id
                ),
                provider_company_name=allowed(
                    "provider_company_name", person.provider_company_name
                ),
                company_match_confidence=person.company_match_confidence,
                company_match_category=person.company_match_category,
                company_match_note=person.company_match_note,
                email=allowed("email", person.email),
                provider_email_quality=allowed(
                    "provider_email_quality", person.provider_email_quality
                ),
                email_verification_status=allowed(
                    "email_verification_status", person.email_verification_status
                ),
                phone=allowed("phone", person.phone),
                profile_url=allowed("profile_url", person.profile_url),
                country=allowed("country", person.country),
                region=allowed("region", person.region),
                city=allowed("city", person.city),
                source_url=allowed("source_url", person.source_url),
                source_updated_at=allowed(
                    "source_updated_at", person.source_updated_at
                ),
                retrieved_at=person.retrieved_at,
                confidence=allowed("confidence", person.confidence) or "unknown",
                attribution=person.attribution,
                selection_token=selection_token(person),
            )
            for person in page_results
        ],
        total=page.total,
        page=page.page,
        page_size=page.page_size,
        has_more=page.has_more,
        next_cursor=next_cursor,
        search_token=search_token,
        supported_filters=sorted(connector.supported_filters),
        unsupported_filters=sorted(_OPTIONAL_FILTERS - set(connector.supported_filters)),
        provider_reported_fields=provider_reported_fields,
        unavailable_fields=unavailable_fields,
        applied_filters=sorted(query.active_filters),
        company_match=company_match,
        source=source_info(source),
        retrieved_at=page.retrieved_at,
        attribution=page.attribution or source.attribution_requirements,
    )
