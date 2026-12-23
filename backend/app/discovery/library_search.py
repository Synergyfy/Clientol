from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import String, case, cast, func, literal_column, or_, select
from sqlalchemy.orm import Session

from app.core.normalisation import normalize_organisation_name

from app.models.business_library import (
    BusinessLibraryProvenance,
    BusinessLibraryRecord,
)
from app.models.enums import (
    AuditEventType,
    LegalEntityStatus,
    SourceLicenceStatus,
    SourceStatus,
    SourceType,
)
from app.models.icp import ICPProfile
from app.models.intelligence import DataSource, Organisation
from app.models.lead import WorkspaceLead
from app.schemas.discovery import (
    DiscoveryCompanyResult,
    DiscoveryDuplicateInfo,
    DiscoverySearchRequest,
)
from app.services import assessment
from app.services.audit import record_audit_event
from app.services.duplicates import (
    describe_match_basis,
    find_organisation_duplicates,
)

_OFFICIAL_SOURCE_TYPES = frozenset(
    {
        SourceType.OFFICIAL_API,
        SourceType.LICENSED_PROVIDER,
        SourceType.APPROVED_PUBLIC_DIRECTORY,
    }
)

_SIZE_BOUNDS: dict[str, tuple[int, int | None]] = {
    "1-10": (0, 10),
    "11-50": (11, 50),
    "51-100": (51, 100),
    "101-500": (101, 500),
    "501-1000": (501, 1000),
    "1000+": (1001, None),
}

_LIBRARY_SUPPORTED_FILTERS = [
    "company_name",
    "country",
    "lei",
    "registration_number",
    "jurisdiction",
    "entity_status",
    "registration_status",
    "industry",
    "business_category",
    "region",
    "city",
    "company_size",
    "company_type",
    "description",
]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _escape_like(value: str) -> str:
    return value.replace("!", "!!").replace("%", "!%").replace("_", "!_")


def _like(value: str) -> str:
    return f"%{_escape_like(value)}%"


def _lower_col(column):
    return func.lower(func.coalesce(column, ""))


def _contains_any(columns: list[Any], terms: list[str]) -> Any:
    expressions = []
    for term in terms:
        pattern = _like(term)
        for column in columns:
            expressions.append(_lower_col(column).like(pattern.lower(), escape="!"))
    return or_(*expressions)


def _excludes_any(columns: list[Any], terms: list[str]) -> Any:
    expressions = []
    for term in terms:
        pattern = _like(term)
        for column in columns:
            expressions.append(_lower_col(column).like(pattern.lower(), escape="!"))
    return ~or_(*expressions)


def _size_employee_condition(size_range: str):
    bounds = _SIZE_BOUNDS.get(size_range)
    if bounds is None:
        return None
    lower, upper = bounds
    if upper is None:
        return Organisation.employee_count >= lower
    return Organisation.employee_count.between(lower, upper)


def _library_base_conditions(workspace_id: uuid.UUID) -> list[Any]:
    return [
        BusinessLibraryRecord.is_prospecting_allowed.is_(True),
        BusinessLibraryRecord.record_status.notin_(["excluded", "invalid"]),
        BusinessLibraryRecord.quality_status != "invalid",
        Organisation.archived_at.is_(None),
        DataSource.status == SourceStatus.ACTIVE,
        DataSource.licence_status == SourceLicenceStatus.APPROVED,
        DataSource.commercial_use_allowed.is_(True),
        or_(
            DataSource.owner_workspace_id.is_(None),
            DataSource.owner_workspace_id == workspace_id,
        ),
        or_(
            Organisation.owner_workspace_id.is_(None),
            Organisation.owner_workspace_id == workspace_id,
        ),
    ]


def _empty_text():
    return literal_column("''")


def _org_search_text():
    return func.concat_ws(
        literal_column("' '"),
        func.coalesce(Organisation.name, _empty_text()),
        func.coalesce(Organisation.trading_name, _empty_text()),
        func.coalesce(Organisation.description, _empty_text()),
        func.coalesce(Organisation.industry, _empty_text()),
        func.coalesce(Organisation.sub_industry, _empty_text()),
        func.coalesce(Organisation.city, _empty_text()),
        func.coalesce(Organisation.region, _empty_text()),
        func.coalesce(Organisation.country, _empty_text()),
        func.coalesce(Organisation.email, _empty_text()),
        func.coalesce(Organisation.website_url, _empty_text()),
        func.coalesce(Organisation.normalized_domain, _empty_text()),
        func.coalesce(Organisation.registration_number, _empty_text()),
        func.coalesce(Organisation.lei, _empty_text()),
        func.coalesce(Organisation.normalized_name, _empty_text()),
    )


def _org_search_vector():
    return func.to_tsvector(literal_column("'simple'::regconfig"), _org_search_text())


def _library_search_text():
    return func.concat_ws(
        literal_column("' '"),
        func.coalesce(BusinessLibraryRecord.business_category, _empty_text()),
        func.coalesce(BusinessLibraryRecord.business_status, _empty_text()),
        func.coalesce(BusinessLibraryRecord.source_name, _empty_text()),
    )


def _library_search_vector():
    return func.to_tsvector(
        literal_column("'simple'::regconfig"), _library_search_text()
    )


def _apply_request_filters(request: DiscoverySearchRequest):
    conditions = []
    if request.company_name:
        term = request.company_name.strip()
        if term:
            query = func.plainto_tsquery(literal_column("'simple'::regconfig"), term)
            conditions.append(
                or_(
                    _org_search_vector().bool_op("@@")(query),
                    _library_search_vector().bool_op("@@")(query),
                )
            )
    if request.country:
        conditions.append(Organisation.country == request.country.upper())
    if request.lei:
        conditions.append(Organisation.lei == request.lei.upper())
    if request.registration_number:
        conditions.append(
            Organisation.registration_number == request.registration_number
        )
    if request.jurisdiction:
        conditions.append(
            Organisation.registration_jurisdiction == request.jurisdiction.upper()
        )
    if request.registration_status:
        conditions.append(
            _lower_col(Organisation.registration_status)
            == request.registration_status.lower()
        )
    if request.entity_status:
        active = request.entity_status == "active"
        status_values = ["active"] if active else ["inactive", "dissolved", "closed"]
        status_match = or_(
            _lower_col(BusinessLibraryRecord.business_status).in_(status_values),
            _lower_col(Organisation.organisation_status).in_(status_values),
            (
                Organisation.legal_entity_status == LegalEntityStatus.ACTIVE
                if active
                else Organisation.legal_entity_status == LegalEntityStatus.INACTIVE
            ),
        )
        conditions.append(status_match)
    return conditions


def _apply_icp_filters(
    conditions: list[Any],
    *,
    request: DiscoverySearchRequest,
    icp: ICPProfile | None,
) -> list[str]:
    if not request.use_icp_context or icp is None:
        return []
    used: list[str] = []

    target_countries = [
        code.strip().upper() for code in icp.target_countries if code.strip()
    ]
    if target_countries and not request.country:
        conditions.append(Organisation.country.in_(target_countries))
        used.append("target_countries=" + ",".join(target_countries))

    excluded_countries = [
        code.strip().upper() for code in icp.excluded_countries if code.strip()
    ]
    if excluded_countries:
        conditions.append(
            or_(
                Organisation.country.is_(None),
                Organisation.country.notin_(excluded_countries),
            )
        )
        used.append("excluded_countries=" + ",".join(excluded_countries))

    target_industries = [
        value.strip() for value in icp.target_industries if value.strip()
    ]
    if target_industries:
        conditions.append(
            _contains_any(
                [
                    Organisation.industry,
                    Organisation.sub_industry,
                    Organisation.description,
                    BusinessLibraryRecord.business_category,
                ],
                target_industries,
            )
        )
        used.append("target_industries=" + ",".join(target_industries))

    excluded_industries = [
        value.strip() for value in icp.excluded_industries if value.strip()
    ]
    if excluded_industries:
        conditions.append(
            _excludes_any(
                [
                    Organisation.industry,
                    Organisation.sub_industry,
                    Organisation.description,
                    BusinessLibraryRecord.business_category,
                ],
                excluded_industries,
            )
        )
        used.append("excluded_industries=" + ",".join(excluded_industries))

    target_regions = [
        value.strip() for value in icp.target_regions if value.strip()
    ]
    if target_regions:
        conditions.append(
            _contains_any(
                [Organisation.region, Organisation.city, Organisation.address],
                target_regions,
            )
        )
        used.append("target_regions=" + ",".join(target_regions))

    excluded_regions = [
        value.strip() for value in icp.excluded_regions if value.strip()
    ]
    if excluded_regions:
        conditions.append(
            _excludes_any(
                [Organisation.region, Organisation.city, Organisation.address],
                excluded_regions,
            )
        )
        used.append("excluded_regions=" + ",".join(excluded_regions))

    size_ranges = [
        value.strip() for value in icp.company_size_ranges if value.strip()
    ]
    if size_ranges:
        expressions = [Organisation.company_size_range.in_(size_ranges)]
        for value in size_ranges:
            employee_condition = _size_employee_condition(value)
            if employee_condition is not None:
                expressions.append(employee_condition)
        conditions.append(or_(*expressions))
        used.append("company_size_ranges=" + ",".join(size_ranges))

    excluded_sizes = [
        value.strip() for value in icp.excluded_company_size_ranges if value.strip()
    ]
    if excluded_sizes:
        excluded_expressions = [
            func.coalesce(Organisation.company_size_range, "").in_(excluded_sizes)
        ]
        for value in excluded_sizes:
            employee_condition = _size_employee_condition(value)
            if employee_condition is not None:
                excluded_expressions.append(employee_condition)
        conditions.append(~or_(*excluded_expressions))
        used.append("excluded_company_size_ranges=" + ",".join(excluded_sizes))

    company_types = [
        value.strip().lower() for value in icp.company_types if value.strip()
    ]
    org_type = func.lower(
        func.coalesce(cast(Organisation.organisation_type, String), "")
    )
    if company_types:
        conditions.append(org_type.in_(company_types))
        used.append("company_types=" + ",".join(company_types))
    excluded_types = [
        value.strip().lower()
        for value in icp.excluded_company_types
        if value.strip()
    ]
    if excluded_types:
        conditions.append(~org_type.in_(excluded_types))
        used.append("excluded_company_types=" + ",".join(excluded_types))

    return used


def _base_statement(workspace_id: uuid.UUID):
    return (
        select(Organisation, BusinessLibraryRecord, DataSource)
        .join(
            BusinessLibraryRecord,
            BusinessLibraryRecord.organisation_id == Organisation.id,
        )
        .join(DataSource, DataSource.id == BusinessLibraryRecord.source_id)
        .where(*_library_base_conditions(workspace_id))
    )


def count_library_matches(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoverySearchRequest,
    icp: ICPProfile | None,
) -> tuple[int, list[str]]:
    conditions = list(_library_base_conditions(workspace_id))
    conditions.extend(_apply_request_filters(request))
    used = _apply_icp_filters(conditions, request=request, icp=icp)
    count_query = (
        select(func.count())
        .select_from(Organisation)
        .join(
            BusinessLibraryRecord,
            BusinessLibraryRecord.organisation_id == Organisation.id,
        )
        .join(DataSource, DataSource.id == BusinessLibraryRecord.source_id)
        .where(*conditions)
    )
    return int(db.scalar(count_query) or 0), used


def _existing_lead_id(
    db: Session, *, workspace_id: uuid.UUID, organisation_id: uuid.UUID
) -> uuid.UUID | None:
    return db.scalar(
        select(WorkspaceLead.id).where(
            WorkspaceLead.workspace_id == workspace_id,
            WorkspaceLead.organisation_id == organisation_id,
            WorkspaceLead.archived_at.is_(None),
        )
    )


def _effective_freshness(record: BusinessLibraryRecord) -> str:
    reference = record.source_collected_at or record.last_synced_at
    stored = (record.freshness_status or "unknown").lower()
    if reference is None:
        return stored if stored in {"fresh", "stale", "unknown"} else "unknown"
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)
    return "fresh" if _now() - reference <= timedelta(days=90) else "stale"


def _source_context(record: BusinessLibraryRecord) -> str:
    freshness = _effective_freshness(record)
    if freshness == "fresh":
        return "Found in Clientol's business database - recently updated"
    if freshness == "stale":
        return "Found in Clientol's business database - stored record may need refresh"
    return "Found in Clientol's business database"


def _result_confidence(record: BusinessLibraryRecord, organisation: Organisation) -> str:
    reliable = bool(
        organisation.lei
        or (
            organisation.registration_number
            and organisation.registration_jurisdiction
        )
        or organisation.normalized_domain
    )
    if record.quality_status == "verified" and reliable:
        return "high"
    if reliable or record.quality_status in {"verified", "unverified"}:
        return "medium"
    return "low"


def _evidence_backed_fields(
    organisation: Organisation, record: BusinessLibraryRecord
) -> frozenset[str]:
    fields = {"legal_name"}
    mapping = {
        "country": organisation.country,
        "region": organisation.region,
        "city": organisation.city,
        "jurisdiction": organisation.registration_jurisdiction,
        "registration_number": organisation.registration_number,
        "legal_form": organisation.legal_form,
        "organisation_status": organisation.organisation_status,
        "registration_status": organisation.registration_status or record.business_status,
        "industry": organisation.industry,
        "business_category": record.business_category,
        "description": organisation.description,
        "employee_count": organisation.employee_count,
        "company_size_range": organisation.company_size_range,
        "organisation_type": (
            organisation.organisation_type.value
            if organisation.organisation_type is not None
            else None
        ),
        "website_url": organisation.website_url,
    }
    fields.update(key for key, value in mapping.items() if value not in (None, ""))
    return frozenset(fields)


def _build_library_result(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    organisation: Organisation,
    record: BusinessLibraryRecord,
    source: DataSource,
    icp: ICPProfile | None,
    search_keyword: str | None,
    service_terms: tuple[str, ...],
) -> DiscoveryCompanyResult:
    source_record_id = record.source_record_id or f"library:{organisation.id}"
    existing_lead_id = _existing_lead_id(
        db, workspace_id=workspace_id, organisation_id=organisation.id
    )
    duplicate_candidates = find_organisation_duplicates(
        db,
        workspace_id=workspace_id,
        legal_name=organisation.name,
        country=organisation.country,
        jurisdiction=organisation.registration_jurisdiction,
        registration_number=organisation.registration_number,
        website_url=organisation.website_url,
        exclude_id=organisation.id,
        limit=3,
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
        for candidate in duplicate_candidates
    ]
    best_duplicate = duplicate_infos[0] if duplicate_infos else None

    source_is_official = bool(
        source.source_type in _OFFICIAL_SOURCE_TYPES
        or record.quality_status == "verified"
    )
    confidence = _result_confidence(record, organisation)
    retrieved_at = record.last_synced_at or record.updated_at or _now()
    source_updated_at = record.source_collected_at or record.last_synced_at
    subject = assessment.subject_from_library(
        legal_name=organisation.name,
        country=organisation.country,
        region=organisation.region,
        city=organisation.city,
        jurisdiction=organisation.registration_jurisdiction,
        registration_number=organisation.registration_number,
        legal_form=organisation.legal_form,
        organisation_status=organisation.organisation_status,
        registration_status=(
            organisation.registration_status or record.business_status
        ),
        industry=organisation.industry,
        business_category=record.business_category,
        description=organisation.description,
        employee_count=organisation.employee_count,
        company_size_range=organisation.company_size_range,
        organisation_type=(
            organisation.organisation_type.value
            if organisation.organisation_type is not None
            else None
        ),
        website_url=organisation.website_url,
        source_name=source.name,
        source_record_id=source_record_id,
        source_url=record.source_url,
        retrieved_at=retrieved_at,
        source_updated_at=source_updated_at,
        source_confidence=confidence,
        source_is_official=source_is_official,
        evidence_backed_fields=_evidence_backed_fields(organisation, record),
        search_keyword=search_keyword,
        service_terms=service_terms,
    )
    assessment_result = assessment.assess_subject(
        subject,
        icp,
        duplicate=bool(duplicate_infos),
        existing_lead_id=existing_lead_id,
    )
    legal_entity_status = (
        organisation.legal_entity_status.value
        if organisation.legal_entity_status is not None
        else None
    )
    missing_fields = [
        label
        for label, value in (
            ("country", organisation.country),
            ("region", organisation.region),
            ("city", organisation.city),
            ("industry", organisation.industry),
            ("business_category", record.business_category),
            ("description", organisation.description),
            ("website_url", organisation.website_url),
            ("reliable_identifier", organisation.lei or organisation.registration_number or organisation.normalized_domain),
        )
        if value in (None, "")
    ]
    return DiscoveryCompanyResult(
        source_id=source.id,
        source_name=source.name,
        source_record_id=source_record_id,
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
        confidence=confidence,
        source_updated_at=source_updated_at,
        retrieved_at=retrieved_at,
        source_url=record.source_url,
        attribution=source.attribution_requirements or source.licence_reference,
        duplicates=duplicate_infos,
        duplicate=best_duplicate,
        existing_lead_id=existing_lead_id,
        assessment=assessment_result,
        organisation_id=organisation.id,
        record_origin="business_library",
        source_context=_source_context(record),
        freshness_status=_effective_freshness(record),
        business_category=record.business_category,
        missing_fields=missing_fields,
    )


def search_library(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoverySearchRequest,
    icp: ICPProfile | None,
    service_terms: tuple[str, ...] = (),
    limit: int,
    offset: int = 0,
) -> tuple[list[DiscoveryCompanyResult], int, list[str]]:
    conditions = list(_library_base_conditions(workspace_id))
    conditions.extend(_apply_request_filters(request))
    used = _apply_icp_filters(conditions, request=request, icp=icp)

    count_query = (
        select(func.count())
        .select_from(Organisation)
        .join(
            BusinessLibraryRecord,
            BusinessLibraryRecord.organisation_id == Organisation.id,
        )
        .join(DataSource, DataSource.id == BusinessLibraryRecord.source_id)
        .where(*conditions)
    )
    total = int(db.scalar(count_query) or 0)

    freshness_order = case(
        (BusinessLibraryRecord.freshness_status == "fresh", 0),
        (BusinessLibraryRecord.freshness_status == "unknown", 1),
        (BusinessLibraryRecord.freshness_status == "stale", 2),
        else_=3,
    )
    quality_order = case(
        (BusinessLibraryRecord.quality_status == "verified", 0),
        (BusinessLibraryRecord.quality_status == "unverified", 1),
        (BusinessLibraryRecord.quality_status == "incomplete", 2),
        (BusinessLibraryRecord.quality_status == "needs_review", 3),
        else_=4,
    )
    statement = (
        _base_statement(workspace_id)
        .where(*conditions[len(_library_base_conditions(workspace_id)):])
        .order_by(
            freshness_order.asc(),
            quality_order.asc(),
            BusinessLibraryRecord.updated_at.desc(),
            Organisation.name.asc(),
        )
        .limit(max(1, min(limit, 500)))
        .offset(offset)
    )
    rows = db.execute(statement).all()
    results = [
        _build_library_result(
            db,
            workspace_id=workspace_id,
            organisation=organisation,
            record=record,
            source=source,
            icp=icp,
            search_keyword=request.company_name,
            service_terms=service_terms,
        )
        for organisation, record, source in rows
    ]
    return results, total, used


def find_library_match_for_external(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    company,
) -> tuple[Organisation, BusinessLibraryRecord, DataSource] | None:
    """Find an existing central library business using reliable identifiers.

    Names alone are never used for automatic consolidation.
    """

    base = (
        select(Organisation, BusinessLibraryRecord, DataSource)
        .join(
            BusinessLibraryRecord,
            BusinessLibraryRecord.organisation_id == Organisation.id,
        )
        .join(DataSource, DataSource.id == BusinessLibraryRecord.source_id)
        .where(*_library_base_conditions(workspace_id))
    )
    if company.lei:
        row = db.execute(
            base.where(Organisation.lei == company.lei).limit(1)
        ).first()
        if row is not None:
            return row[0], row[1], row[2]
    if company.registration_number:
        jurisdiction = (company.jurisdiction or company.country or "").strip().upper()
        if jurisdiction:
            row = db.execute(
                base.where(
                    Organisation.registration_number == company.registration_number,
                    func.upper(func.coalesce(Organisation.registration_jurisdiction, ""))
                    == jurisdiction,
                ).limit(1)
            ).first()
            if row is not None:
                return row[0], row[1], row[2]
    return None


def enrich_library_from_external(
    db: Session,
    *,
    organisation: Organisation,
    record: BusinessLibraryRecord,
    source: DataSource,
    company,
    actor_user_id: uuid.UUID | None = None,
) -> bool:
    """Incrementally fill only missing fields from an approved source.

    Existing higher-quality non-empty values are never replaced. Provenance is
    recorded once per external source record and refreshed when seen again.
    """

    field_map = {
        "trading_name": "trading_name",
        "country": "country",
        "region": "region",
        "city": "city",
        "address": "address",
        "lei": "lei",
        "registration_authority": "registration_authority",
        "registration_number": "registration_number",
        "registration_status": "registration_status",
        "legal_form": "legal_form",
        "organisation_status": "organisation_status",
    }
    changed: dict[str, Any] = {}
    for org_field, company_field in field_map.items():
        current = getattr(organisation, org_field, None)
        incoming = getattr(company, company_field, None)
        if (current is None or str(current).strip() == "") and incoming not in (None, ""):
            if org_field in {"country"}:
                incoming = str(incoming).upper()[:2]
            setattr(organisation, org_field, incoming)
            changed[org_field] = incoming
    jurisdiction = (company.jurisdiction or company.country or "").strip().upper() or None
    if organisation.registration_jurisdiction in (None, "") and jurisdiction:
        organisation.registration_jurisdiction = jurisdiction[:10]
        changed["registration_jurisdiction"] = organisation.registration_jurisdiction
    if (
        organisation.legal_entity_status is None
        and getattr(company, "legal_entity_status", None) is not None
    ):
        try:
            organisation.legal_entity_status = LegalEntityStatus(
                company.legal_entity_status
            )
            changed["legal_entity_status"] = company.legal_entity_status
        except ValueError:
            pass
    if changed:
        organisation.updated_at = _now()
        record.updated_at = _now()
        record_audit_event(
            db,
            AuditEventType.BUSINESS_LIBRARY_RECORD_UPDATED,
            actor_user_id=actor_user_id,
            target_type="business_library_record",
            target_id=str(organisation.id),
            event_data={
                "fields": sorted(changed.keys()),
                "reason": "incremental_external_enrichment",
                "source": source.name,
            },
        )

    existing_provenance = db.scalar(
        select(BusinessLibraryProvenance).where(
            BusinessLibraryProvenance.organisation_id == organisation.id,
            BusinessLibraryProvenance.source_id == source.id,
            BusinessLibraryProvenance.source_record_id == company.source_record_id,
        )
    )
    licence_snapshot = {
        "source_configured": True,
        "source_id": str(source.id),
        "source_name": source.name,
        "source_type": source.source_type.value,
        "licence_status": source.licence_status.value,
        "commercial_use_allowed": source.commercial_use_allowed,
        "permitted_fields": list(source.permitted_fields),
        "retention_requirements": source.retention_requirements,
        "attribution_requirements": source.attribution_requirements,
        "licence_reference": source.licence_reference,
    }
    if existing_provenance is not None:
        existing_provenance.last_seen_at = company.retrieved_at or _now()
        existing_provenance.updated_at = _now()
        existing_provenance.contribution_type = (
            "enriched" if changed else existing_provenance.contribution_type
        )
        if changed:
            merged = dict(existing_provenance.contributed_fields or {})
            merged.update(changed)
            existing_provenance.contributed_fields = merged
    else:
        db.add(
            BusinessLibraryProvenance(
                organisation_id=organisation.id,
                source_id=source.id,
                import_batch_id=None,
                source_name=source.name,
                source_record_id=company.source_record_id,
                source_url=company.source_url,
                collected_at=company.source_updated_at,
                last_seen_at=company.retrieved_at or _now(),
                contribution_type="enriched" if changed else "cross_checked",
                contributed_fields=changed,
                licence_snapshot=licence_snapshot,
                prospecting_allowed=True,
            )
        )
    return bool(changed)


def has_exact_library_match(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    request: DiscoverySearchRequest,
    icp: ICPProfile | None,
) -> bool:
    """Whether the stored library already holds an exact identifier/name match."""

    exact_condition = None
    if request.lei:
        exact_condition = Organisation.lei == request.lei.upper()
    elif request.registration_number:
        exact_condition = Organisation.registration_number == request.registration_number
    elif request.company_name:
        normalized = normalize_organisation_name(request.company_name)
        if normalized:
            exact_condition = Organisation.normalized_name == normalized
    if exact_condition is None:
        return False
    conditions = list(_library_base_conditions(workspace_id))
    conditions.extend(_apply_request_filters(request))
    _apply_icp_filters(conditions, request=request, icp=icp)
    conditions.append(exact_condition)
    query = (
        select(func.count())
        .select_from(Organisation)
        .join(
            BusinessLibraryRecord,
            BusinessLibraryRecord.organisation_id == Organisation.id,
        )
        .join(DataSource, DataSource.id == BusinessLibraryRecord.source_id)
        .where(*conditions)
    )
    return int(db.scalar(query) or 0) > 0

