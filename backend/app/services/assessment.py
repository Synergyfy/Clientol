from dataclasses import dataclass, field
from datetime import datetime, timezone
import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.discovery.base import NormalisedCompany
from app.models.enums import ConfidenceLevel, SourceLicenceStatus, SourceType
from app.models.icp import ICPProfile
from app.models.intelligence import Organisation, SourceObservation
from app.models.lead import WorkspaceLead
from app.schemas.assessment import (
    AssessmentCriterion,
    AssessmentEvidence,
    IcpAssessment,
    LeadAssessmentResponse,
)
from app.services import business

_IDENTITY_FIELDS = frozenset(
    {
        "legal_name",
        "country",
        "jurisdiction",
        "registration_number",
        "legal_form",
        "organisation_status",
        "registration_status",
    }
)
_CONFIDENCE_RANK = {
    ConfidenceLevel.UNKNOWN: 0,
    ConfidenceLevel.LOW: 1,
    ConfidenceLevel.MEDIUM: 2,
    ConfidenceLevel.HIGH: 3,
}
_OFFICIAL_SOURCE_TYPES = frozenset(
    {
        SourceType.OFFICIAL_API,
        SourceType.LICENSED_PROVIDER,
        SourceType.APPROVED_PUBLIC_DIRECTORY,
    }
)
_SIZE_RANGES = (
    (0, 10, "1-10"),
    (11, 50, "11-50"),
    (51, 100, "51-100"),
    (101, 500, "101-500"),
    (501, 1000, "501-1000"),
    (1001, None, "1000+"),
)


@dataclass(frozen=True)
class AssessmentSubject:
    legal_name: str
    source_kind: str
    country: str | None = None
    region: str | None = None
    city: str | None = None
    jurisdiction: str | None = None
    registration_number: str | None = None
    legal_form: str | None = None
    organisation_status: str | None = None
    registration_status: str | None = None
    industry: str | None = None
    business_category: str | None = None
    description: str | None = None
    employee_count: int | None = None
    company_size_range: str | None = None
    organisation_type: str | None = None
    website_url: str | None = None
    source_name: str | None = None
    source_record_id: str | None = None
    source_url: str | None = None
    retrieved_at: datetime | None = None
    source_updated_at: datetime | None = None
    source_confidence: str = "unknown"
    source_is_official: bool = False
    evidence_backed_fields: frozenset[str] = field(default_factory=frozenset)
    search_keyword: str | None = None
    service_terms: tuple[str, ...] = ()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _normalized(values: list[str]) -> set[str]:
    return {value.strip().casefold() for value in values if value.strip()}


def _observed_country_codes(subject: AssessmentSubject) -> set[str]:
    codes: set[str] = set()
    if subject.country and len(subject.country.strip()) == 2:
        codes.add(subject.country.strip().upper())
    if subject.jurisdiction:
        jurisdiction = subject.jurisdiction.strip().upper()
        if len(jurisdiction) >= 2:
            codes.add(jurisdiction[:2])
    return codes


def _observed_location(subject: AssessmentSubject) -> str | None:
    parts: list[str] = []
    if subject.country:
        parts.append(f"legal-address country {subject.country}")
    if subject.jurisdiction:
        parts.append(f"registered jurisdiction {subject.jurisdiction}")
    return "; ".join(parts) or None


def _subject_evidence(
    subject: AssessmentSubject,
    fields: frozenset[str],
) -> tuple[AssessmentEvidence | None, bool]:
    backed = bool(fields & subject.evidence_backed_fields)
    if not backed and not subject.source_name and not subject.source_record_id:
        return None, False
    if not backed:
        return None, False
    return (
        AssessmentEvidence(
            source_name=subject.source_name,
            source_record_id=subject.source_record_id,
            source_url=subject.source_url,
            retrieved_at=subject.retrieved_at,
            source_updated_at=subject.source_updated_at,
            confidence=subject.source_confidence,
            basis=f"Observed fields: {', '.join(sorted(fields))}",
        ),
        True,
    )


def _country_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion:
    targets = [code.upper() for code in icp.target_countries if code.strip()]
    expected = ", ".join(targets) if targets else None
    observed = _observed_location(subject)
    evidence, backed = _subject_evidence(
        subject, frozenset({"country", "jurisdiction"})
    )
    if not targets:
        status = "unsupported"
        explanation = "The primary ICP does not define target countries."
    elif not observed:
        status = "unknown"
        explanation = (
            "No legal-address country or registered jurisdiction is recorded. "
            "Unknown is not treated as a match."
        )
    else:
        codes = _observed_country_codes(subject)
        if codes & set(targets):
            status = "match"
            explanation = (
                "The observed legal-address/registered country is in the ICP "
                "target countries. It is not proof of operational location or "
                "active trading."
            )
        else:
            status = "mismatch"
            explanation = (
                "The observed legal-address/registered country is outside the "
                "ICP target countries."
            )
    return AssessmentCriterion(
        key="country_jurisdiction",
        label="Country / jurisdiction",
        expected=expected,
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _excluded_countries_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion | None:
    excluded = [code.upper() for code in icp.excluded_countries if code.strip()]
    if not excluded:
        return None
    observed = _observed_location(subject)
    evidence, backed = _subject_evidence(
        subject, frozenset({"country", "jurisdiction"})
    )
    if not observed:
        status = "unknown"
        explanation = "No country or jurisdiction is recorded to compare with exclusions."
    elif _observed_country_codes(subject) & set(excluded):
        status = "mismatch"
        explanation = (
            "The observed legal-address/registered country is in the ICP "
            "excluded countries."
        )
    else:
        status = "match"
        explanation = (
            "The observed legal-address/registered country is not in the ICP "
            "excluded countries."
        )
    return AssessmentCriterion(
        key="excluded_countries",
        label="Excluded countries",
        expected=", ".join(excluded),
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _industry_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion | None:
    targets = _normalized(icp.target_industries)
    excluded = _normalized(icp.excluded_industries)
    if not targets and not excluded:
        return None
    expected = ", ".join(sorted(targets | excluded))
    observed_values = [
        value.strip()
        for value in (subject.industry, subject.business_category)
        if value and value.strip()
    ]
    observed = " / ".join(observed_values) or None
    evidence, backed = _subject_evidence(
        subject, frozenset({"industry", "business_category"})
    )
    if subject.source_kind == "discovery":
        status = "unsupported"
        explanation = (
            "GLEIF does not provide an industry classification. Industry must "
            "be verified from an approved source or manual review."
        )
    elif not observed_values:
        status = "unknown"
        explanation = (
            "No evidence-backed industry or business category is recorded. "
            "Unknown is not treated as a match."
        )
    elif not backed:
        status = "unknown"
        explanation = (
            "A stored industry or category exists but has no source observation, "
            "so it is not treated as verified evidence."
        )
    else:
        values = {value.casefold() for value in observed_values}
        if any(value in excluded for value in values):
            status = "mismatch"
            explanation = "The observed industry/category is in the ICP excluded industries."
        elif any(
            value in targets
            or any(target in value or value in target for target in targets)
            for value in values
        ):
            status = "match"
            explanation = "The observed industry/category matches the ICP target industries."
        elif targets:
            status = "mismatch"
            explanation = "The observed industry/category is outside the ICP target industries."
        else:
            status = "match"
            explanation = "The observed industry/category is not in the ICP excluded industries."
    return AssessmentCriterion(
        key="industry",
        label="Industry",
        expected=expected,
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _size_range_from_employee_count(count: int | None) -> str | None:
    if count is None or count < 0:
        return None
    for lower, upper, label in _SIZE_RANGES:
        if count >= lower and (upper is None or count <= upper):
            return label
    return None


def _company_size_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion | None:
    targets = set(icp.company_size_ranges)
    excluded = set(icp.excluded_company_size_ranges)
    if not targets and not excluded:
        return None
    observed = subject.company_size_range or _size_range_from_employee_count(
        subject.employee_count
    )
    expected = ", ".join(sorted(targets | excluded))
    evidence, backed = _subject_evidence(
        subject, frozenset({"company_size_range", "employee_count"})
    )
    if subject.source_kind == "discovery":
        status = "unsupported"
        explanation = (
            "GLEIF does not provide employee count or company size. Size must "
            "be verified from an approved source or manual review."
        )
    elif not observed:
        status = "unknown"
        explanation = (
            "No evidence-backed company size is recorded. Unknown is not "
            "treated as a match."
        )
    elif not backed:
        status = "unknown"
        explanation = (
            "A workspace company-size value exists but has no source "
            "observation, so it is not treated as verified evidence."
        )
    elif observed in excluded:
        status = "mismatch"
        explanation = "The observed company size is in the ICP excluded sizes."
    elif observed in targets:
        status = "match"
        explanation = "The observed company size is in the ICP target sizes."
    elif targets:
        status = "mismatch"
        explanation = "The observed company size is outside the ICP target sizes."
    else:
        status = "match"
        explanation = "The observed company size is not in the ICP excluded sizes."
    return AssessmentCriterion(
        key="company_size",
        label="Company size",
        expected=expected,
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _unsupported_criterion(
    *,
    key: str,
    label: str,
    expected: str | None,
    observed: str | None,
    explanation: str,
) -> AssessmentCriterion:
    return AssessmentCriterion(
        key=key,
        label=label,
        expected=expected,
        observed=observed,
        status="unsupported",
        explanation=explanation,
    )


def _region_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion:
    targets = _normalized(icp.target_regions)
    excluded = _normalized(icp.excluded_regions)
    expected = ", ".join(sorted(targets | excluded))
    observed_values = [
        value.strip()
        for value in (subject.region, subject.city)
        if value and value.strip()
    ]
    observed = " / ".join(observed_values) or None
    evidence, backed = _subject_evidence(subject, frozenset({"region", "city"}))
    if not observed_values:
        status = "unknown"
        explanation = "No region or city is recorded to compare with ICP regions."
    elif not backed:
        status = "unknown"
        explanation = (
            "A stored region/city exists but has no source evidence, so it is "
            "not treated as verified evidence."
        )
    else:
        values = {value.casefold() for value in observed_values}
        if any(
            value in excluded or any(item in value or value in item for item in excluded)
            for value in values
        ):
            status = "mismatch"
            explanation = "The observed region/city is in the ICP excluded regions."
        elif targets and any(
            value in targets or any(target in value or value in target for target in targets)
            for value in values
        ):
            status = "match"
            explanation = "The observed region/city is in the ICP target regions."
        elif targets:
            status = "mismatch"
            explanation = "The observed region/city is outside the ICP target regions."
        else:
            status = "match"
            explanation = "The observed region/city is not in the ICP excluded regions."
    return AssessmentCriterion(
        key="region",
        label="Region",
        expected=expected,
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _company_type_criterion(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> AssessmentCriterion:
    targets = _normalized(icp.company_types)
    excluded = _normalized(icp.excluded_company_types)
    expected = ", ".join(sorted(targets | excluded))
    observed = subject.organisation_type or subject.legal_form
    evidence, backed = _subject_evidence(
        subject, frozenset({"organisation_type", "legal_form"})
    )
    if not observed:
        status = "unknown"
        explanation = "No business type is recorded to compare with ICP company types."
    elif not backed:
        status = "unknown"
        explanation = (
            "A stored business type exists but has no source evidence, so it is "
            "not treated as verified evidence."
        )
    else:
        value = observed.strip().casefold()
        if value in excluded:
            status = "mismatch"
            explanation = "The observed business type is in the ICP excluded company types."
        elif value in targets:
            status = "match"
            explanation = "The observed business type is in the ICP target company types."
        elif targets:
            status = "mismatch"
            explanation = "The observed business type is outside the ICP target company types."
        else:
            status = "match"
            explanation = "The observed business type is not in the ICP excluded company types."
    return AssessmentCriterion(
        key="company_type",
        label="Company type",
        expected=expected,
        observed=observed,
        status=status,
        evidence=evidence,
        evidence_backed=backed,
        explanation=explanation,
    )


def _service_criterion(subject: AssessmentSubject) -> AssessmentCriterion | None:
    if subject.source_kind != "library" or not subject.service_terms:
        return None
    haystack = " ".join(
        value.casefold()
        for value in (
            subject.industry,
            subject.business_category,
            subject.description,
            subject.legal_name,
        )
        if value and value.strip()
    )
    if not haystack:
        return None
    matched = [
        term
        for term in subject.service_terms
        if term.strip() and term.strip().casefold() in haystack
    ]
    evidence, backed = _subject_evidence(
        subject, frozenset({"industry", "business_category", "description"})
    )
    return AssessmentCriterion(
        key="service_relevance",
        label="Service relevance",
        expected=", ".join(subject.service_terms),
        observed=", ".join(matched) if matched else None,
        status="match" if matched else "unknown",
        evidence=evidence,
        evidence_backed=backed,
        explanation=(
            "The stored business description, name, industry or category mentions "
            "terms related to your saved services: "
            + ", ".join(matched)
            + ". This is keyword overlap only and does not establish that the "
            "business needs the service."
            if matched
            else "No stored attribute matches your saved service terms. This does "
            "not establish that the business is a poor fit."
        ),
    )


def _criteria_for(
    subject: AssessmentSubject,
    icp: ICPProfile,
) -> list[AssessmentCriterion]:
    criteria = [_country_criterion(subject, icp)]
    excluded = _excluded_countries_criterion(subject, icp)
    if excluded is not None:
        criteria.append(excluded)
    industry = _industry_criterion(subject, icp)
    if industry is not None:
        criteria.append(industry)
    size = _company_size_criterion(subject, icp)
    if size is not None:
        criteria.append(size)

    if icp.company_types or icp.excluded_company_types:
        if subject.source_kind == "discovery":
            criteria.append(
                _unsupported_criterion(
                    key="company_type",
                    label="Company type",
                    expected=", ".join(
                        sorted(
                            set(icp.company_types) | set(icp.excluded_company_types)
                        )
                    ),
                    observed=subject.organisation_type or subject.legal_form,
                    explanation=(
                        "ICP company types are free text and GLEIF legal-form codes "
                        "are not equivalent. This criterion cannot be compared reliably."
                    ),
                )
            )
        else:
            criteria.append(_company_type_criterion(subject, icp))
    if icp.target_regions or icp.excluded_regions:
        if subject.source_kind == "discovery":
            criteria.append(
                _unsupported_criterion(
                    key="region",
                    label="Region",
                    expected=", ".join(
                        sorted(set(icp.target_regions) | set(icp.excluded_regions))
                    ),
                    observed=subject.region,
                    explanation=(
                        "GLEIF legal-address region codes are not the same as ICP "
                        "sales-market regions."
                    ),
                )
            )
        else:
            criteria.append(_region_criterion(subject, icp))
    service = _service_criterion(subject)
    if service is not None:
        criteria.append(service)
    if subject.source_kind == "library" and subject.search_keyword:
        criteria.append(
            AssessmentCriterion(
                key="search_keyword",
                label="Search keyword",
                expected=subject.search_keyword,
                observed=subject.search_keyword,
                status="match",
                evidence=None,
                evidence_backed=False,
                explanation=(
                    "The stored business record matched the search keyword in "
                    "its name, description, category, industry or location."
                ),
            )
        )
    if (
        icp.target_revenue_min is not None
        or icp.target_revenue_max is not None
    ):
        criteria.append(
            _unsupported_criterion(
                key="revenue",
                label="Revenue",
                expected=(
                    f"{icp.target_revenue_min or 'â€”'} â€“ "
                    f"{icp.target_revenue_max or 'â€”'} "
                    f"{icp.target_revenue_currency}"
                ),
                observed=None,
                explanation="No approved revenue source is connected.",
            )
        )
    if (
        icp.target_job_titles
        or icp.target_departments
        or icp.target_seniority_levels
        or icp.buyer_characteristics
    ):
        criteria.append(
            _unsupported_criterion(
                key="contact_profile",
                label="Decision-maker profile",
                expected=", ".join(
                    icp.target_job_titles
                    + icp.target_departments
                    + icp.target_seniority_levels
                    + icp.buyer_characteristics
                ),
                observed=None,
                explanation=(
                    "GLEIF supplies no professional contacts. Contact criteria "
                    "require a verified contact record."
                ),
            )
        )
    if icp.intent_signals:
        criteria.append(
            _unsupported_criterion(
                key="intent_signals",
                label="Buying-intent signals",
                expected=", ".join(icp.intent_signals),
                observed=None,
                explanation=(
                    "No approved buying-intent source is connected. GLEIF "
                    "legal-entity data cannot establish buying intent."
                ),
            )
        )
    if (
        icp.preferred_engagement_types
        or icp.min_customer_budget is not None
        or icp.max_customer_budget is not None
        or icp.project_preferences
        or icp.preferred_acquisition_markets
        or icp.acquisition_preferences
        or icp.other_exclusions
    ):
        criteria.append(
            _unsupported_criterion(
                key="commercial_preferences",
                label="Commercial preferences",
                expected="ICP commercial preferences",
                observed=None,
                explanation=(
                    "Engagement, budget and acquisition preferences are not "
                    "observable from legal-entity data."
                ),
            )
        )
    return criteria


def _identity_confidence(
    subject: AssessmentSubject,
) -> tuple[str, str]:
    if not subject.legal_name:
        return "unknown", "No legal name is available."
    if (
        subject.registration_number
        and subject.jurisdiction
        and subject.source_is_official
    ):
        return (
            "high",
            "Official source with legal name, registration number and jurisdiction.",
        )
    if subject.source_is_official and (subject.country or subject.jurisdiction):
        return "medium", "Official source with legal name and country/jurisdiction."
    return "low", "Limited identity evidence or no approved-source observation."


def _freshness(
    subject: AssessmentSubject,
) -> tuple[str, str]:
    reference = subject.source_updated_at or subject.retrieved_at
    if reference is None:
        return "unknown", "No retrieval or source-update timestamp is available."
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)
    days = max(0, (_now() - reference).days)
    if days <= 180:
        return "current", f"Source timestamp is {days} day(s) old."
    if days <= 365:
        return "aging", f"Source timestamp is {days} day(s) old."
    return "stale", f"Source timestamp is {days} day(s) old."


def assess_subject(
    subject: AssessmentSubject,
    icp: ICPProfile | None,
    *,
    duplicate: bool = False,
    existing_lead_id: uuid.UUID | None = None,
) -> IcpAssessment:
    assessed_at = _now()
    if icp is None:
        identity_confidence, identity_basis = _identity_confidence(subject)
        freshness, freshness_basis = _freshness(subject)
        return IcpAssessment(
            icp_id=None,
            icp_name=None,
            criteria=[],
            icp_fit="not_configured",
            identity_confidence=identity_confidence,
            identity_basis=identity_basis,
            evidence_completeness="unknown",
            evidence_basis="No primary ICP is configured.",
            source_freshness=freshness,
            source_freshness_basis=freshness_basis,
            buying_intent="unknown",
            buying_intent_reason=(
                "No approved buying-intent source is connected."
            ),
            recommendation="configure_icp",
            recommendation_reason=(
                "Configure a primary ICP before relying on an ICP assessment."
            ),
            summary=(
                "No primary ICP is configured. The company identity can be "
                "reviewed, but ICP fit is not assessed."
            ),
            assessed_at=assessed_at,
        )

    criteria = _criteria_for(subject, icp)
    matched = sum(1 for criterion in criteria if criterion.status == "match")
    mismatched = sum(
        1 for criterion in criteria if criterion.status == "mismatch"
    )
    unknown = sum(1 for criterion in criteria if criterion.status == "unknown")
    unsupported = sum(
        1 for criterion in criteria if criterion.status == "unsupported"
    )
    identity_confidence, identity_basis = _identity_confidence(subject)
    freshness, freshness_basis = _freshness(subject)

    if mismatched > 0:
        icp_fit = "mismatch"
    elif matched > 0:
        icp_fit = "limited_match"
    else:
        icp_fit = "insufficient_evidence"

    evaluated = matched + mismatched
    if evaluated == 0:
        evidence_completeness = "insufficient"
        evidence_basis = "No supported ICP criterion could be evaluated."
    elif evaluated >= 2 and identity_confidence in {"high", "medium"}:
        evidence_completeness = "sufficient"
        evidence_basis = (
            "At least two supported criteria were evaluated with official "
            "identity evidence."
        )
    else:
        evidence_completeness = "partial"
        evidence_basis = (
            "Only a limited set of supported criteria was evaluated."
        )

    if existing_lead_id is not None:
        recommendation = "already_lead"
        recommendation_reason = (
            "This organisation already has an active workspace lead."
        )
    elif duplicate:
        recommendation = "review_duplicate"
        recommendation_reason = (
            "A possible duplicate organisation exists. Review it before "
            "creating or pursuing a lead."
        )
    elif mismatched > 0:
        recommendation = "review_mismatch"
        recommendation_reason = (
            "At least one supported ICP criterion is a mismatch."
        )
    elif identity_confidence in {"low", "unknown"}:
        recommendation = "verify_identity"
        recommendation_reason = (
            "Identity evidence is limited. Verify the legal entity before "
            "relying on the assessment."
        )
    elif matched > 0:
        recommendation = "verify_operational_location"
        recommendation_reason = (
            "The legal-address/registered country matches, but operational "
            "location, size, industry and intent remain unverified."
        )
    else:
        recommendation = "collect_more_evidence"
        recommendation_reason = (
            "No supported ICP criterion has enough evidence yet."
        )

    summary = (
        f"{matched} matched, {mismatched} mismatched, {unknown} unknown, "
        f"{unsupported} unsupported. ICP fit: {icp_fit.replace('_', ' ')}. "
        f"Evidence: {evidence_completeness}. Buying intent: unknown."
    )

    return IcpAssessment(
        icp_id=icp.id,
        icp_name=icp.name,
        criteria=criteria,
        matched_count=matched,
        mismatched_count=mismatched,
        unknown_count=unknown,
        unsupported_count=unsupported,
        icp_fit=icp_fit,
        identity_confidence=identity_confidence,
        identity_basis=identity_basis,
        evidence_completeness=evidence_completeness,
        evidence_basis=evidence_basis,
        source_freshness=freshness,
        source_freshness_basis=freshness_basis,
        buying_intent="unknown",
        buying_intent_reason=(
            "No approved buying-intent source is connected. GLEIF legal-entity "
            "data cannot establish commercial buying intent."
        ),
        recommendation=recommendation,
        recommendation_reason=recommendation_reason,
        summary=summary,
        assessed_at=assessed_at,
    )


def subject_from_discovery(
    company: NormalisedCompany,
    *,
    source_name: str | None = None,
) -> AssessmentSubject:
    return AssessmentSubject(
        legal_name=company.legal_name,
        source_kind="discovery",
        country=company.country,
        region=company.region,
        city=company.city,
        jurisdiction=company.jurisdiction,
        registration_number=company.registration_number,
        legal_form=company.legal_form,
        organisation_status=company.organisation_status,
        registration_status=company.registration_status,
        source_name=source_name or "Approved source",
        source_record_id=company.source_record_id,
        source_url=company.source_url,
        retrieved_at=company.retrieved_at,
        source_updated_at=company.source_updated_at,
        source_confidence=company.confidence,
        source_is_official=True,
        evidence_backed_fields=_IDENTITY_FIELDS,
    )


def subject_from_library(
    *,
    legal_name: str,
    country: str | None,
    region: str | None,
    city: str | None,
    jurisdiction: str | None,
    registration_number: str | None,
    legal_form: str | None,
    organisation_status: str | None,
    registration_status: str | None,
    industry: str | None,
    business_category: str | None,
    description: str | None,
    employee_count: int | None,
    company_size_range: str | None,
    organisation_type: str | None,
    website_url: str | None,
    source_name: str,
    source_record_id: str | None,
    source_url: str | None,
    retrieved_at: datetime | None,
    source_updated_at: datetime | None,
    source_confidence: str,
    source_is_official: bool,
    evidence_backed_fields: frozenset[str],
    search_keyword: str | None = None,
    service_terms: tuple[str, ...] = (),
) -> AssessmentSubject:
    return AssessmentSubject(
        legal_name=legal_name,
        source_kind="library",
        country=country,
        region=region,
        city=city,
        jurisdiction=jurisdiction,
        registration_number=registration_number,
        legal_form=legal_form,
        organisation_status=organisation_status,
        registration_status=registration_status,
        industry=industry,
        business_category=business_category,
        description=description,
        employee_count=employee_count,
        company_size_range=company_size_range,
        organisation_type=organisation_type,
        website_url=website_url,
        source_name=source_name,
        source_record_id=source_record_id,
        source_url=source_url,
        retrieved_at=retrieved_at,
        source_updated_at=source_updated_at,
        source_confidence=source_confidence,
        source_is_official=source_is_official,
        evidence_backed_fields=evidence_backed_fields,
        search_keyword=search_keyword,
        service_terms=service_terms,
    )


def _build_lead_subject(
    db: Session,
    *,
    lead: WorkspaceLead,
    organisation: Organisation | None,
) -> AssessmentSubject:
    if organisation is None:
        return AssessmentSubject(
            legal_name=lead.display_name,
            source_kind="lead",
        )

    observations = list(
        db.scalars(
            select(SourceObservation)
            .where(
                SourceObservation.organisation_id == organisation.id,
                or_(
                    SourceObservation.owner_workspace_id.is_(None),
                    SourceObservation.owner_workspace_id == lead.workspace_id,
                ),
            )
            .order_by(SourceObservation.retrieved_at.desc())
            .limit(50)
        ).all()
    )
    latest = observations[0] if observations else None
    source = latest.data_source if latest is not None else None
    source_is_official = bool(
        source is not None
        and source.source_type in _OFFICIAL_SOURCE_TYPES
        and source.licence_status == SourceLicenceStatus.APPROVED
    )

    backed: set[str] = set()
    highest = ConfidenceLevel.UNKNOWN
    for observation in observations:
        if _CONFIDENCE_RANK[observation.confidence] > _CONFIDENCE_RANK[highest]:
            highest = observation.confidence
        if observation.confidence in {
            ConfidenceLevel.HIGH,
            ConfidenceLevel.MEDIUM,
        }:
            if observation.field_name:
                backed.add(observation.field_name)
            elif source_is_official:
                backed.update(_IDENTITY_FIELDS)

    return AssessmentSubject(
        legal_name=organisation.name,
        source_kind="lead",
        country=organisation.country,
        region=organisation.region,
        city=organisation.city,
        jurisdiction=organisation.registration_jurisdiction,
        registration_number=organisation.registration_number,
        legal_form=organisation.legal_form,
        organisation_status=organisation.organisation_status,
        industry=organisation.industry,
        employee_count=organisation.employee_count,
        company_size_range=organisation.company_size_range,
        organisation_type=(
            organisation.organisation_type.value
            if organisation.organisation_type is not None
            else None
        ),
        website_url=organisation.website_url,
        source_name=source.name if source is not None else "Workspace record",
        source_record_id=latest.source_record_id if latest is not None else None,
        source_url=latest.record_url if latest is not None else None,
        retrieved_at=latest.retrieved_at if latest is not None else None,
        source_updated_at=(
            latest.last_verified_at or latest.retrieved_at
            if latest is not None
            else None
        ),
        source_confidence=highest.value,
        source_is_official=source_is_official,
        evidence_backed_fields=frozenset(backed),
    )


def assess_lead(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
) -> LeadAssessmentResponse:
    icp = business.get_primary_icp(db, workspace_id)
    organisation = None
    if lead.organisation_id is not None:
        organisation = db.scalar(
            select(Organisation).where(
                Organisation.id == lead.organisation_id,
                Organisation.archived_at.is_(None),
                or_(
                    Organisation.owner_workspace_id.is_(None),
                    Organisation.owner_workspace_id == workspace_id,
                ),
            )
        )
    subject = _build_lead_subject(db, lead=lead, organisation=organisation)
    assessment = assess_subject(subject, icp)
    return LeadAssessmentResponse(
        lead_id=lead.id,
        icp_id=assessment.icp_id,
        icp_name=assessment.icp_name,
        assessment=assessment,
    )
