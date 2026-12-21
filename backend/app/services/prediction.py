import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.models.enums import (
    AuditEventType,
    EmploymentStatus,
    FeatureSnapshotStatus,
    PredictionStatus,
    PredictionType,
    PredictiveModelStatus,
    PredictiveModelType,
    SourceLicenceStatus,
    SourceType,
)
from app.models.icp import ICPProfile
from app.models.intelligence import (
    Contact,
    ContactOrganisation,
    Organisation,
    SourceObservation,
)
from app.models.lead import WorkspaceLead
from app.models.opportunity import Opportunity
from app.models.prediction import (
    PredictiveModelVersion,
    ProspectFeatureSnapshot,
    ProspectPrediction,
)
from app.models.workspace import WorkspaceMembership
from app.services import assessment, business
from app.services.audit import record_audit_event
from app.services.errors import PredictionStateError, PredictionValidationError

FEATURE_SCHEMA_VERSION = "1.0.0"
FEATURE_EXTRACTION_VERSION = "1.0.0"
STAGE0_MODEL_NAME = "stage0_readiness_fit_baseline"
STAGE0_MODEL_VERSION = "1.0.0"

_OFFICIAL_SOURCE_TYPES = frozenset(
    {
        SourceType.OFFICIAL_API,
        SourceType.LICENSED_PROVIDER,
        SourceType.APPROVED_PUBLIC_DIRECTORY,
    }
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _visible(model, workspace_id: uuid.UUID):
    return or_(
        model.owner_workspace_id.is_(None),
        model.owner_workspace_id == workspace_id,
    )


def _normalized_set(values: list[str] | None) -> set[str]:
    if not values:
        return set()
    return {v.strip().casefold() for v in values if v and v.strip()}


def _compute_decision_maker_relevance(
    *,
    contact: Contact | None,
    employment: ContactOrganisation | None,
    icp: ICPProfile | None,
) -> tuple[str, str]:
    """Deterministic decision-maker relevance against primary ICP targets.

    Returns (status, explanation) where status is one of:
    'strong_match', 'partial_match', 'mismatch', 'unknown', 'not_configured'.
    Never uses email verification or outreach eligibility as relevance.
    """
    if icp is None:
        return "not_configured", "No primary ICP is configured to evaluate role targets."
    if contact is None:
        return "unknown", "No contact is attached to this workspace lead."

    target_titles = _normalized_set(icp.target_job_titles)
    target_depts = _normalized_set(icp.target_departments)
    target_seniority = _normalized_set(icp.target_seniority_levels)

    if not target_titles and not target_depts and not target_seniority:
        return "not_configured", "Primary ICP does not specify target titles, departments, or seniority."

    obs_title = (
        (employment.job_title if employment and employment.job_title else None)
        or contact.job_title
        or contact.title
    )
    obs_dept = (
        (employment.department if employment and employment.department else None)
        or contact.department
    )
    obs_seniority = (
        (employment.seniority if employment and employment.seniority else None)
        or contact.seniority
    )

    if not obs_title and not obs_dept and not obs_seniority:
        return "unknown", "Contact role, department, and seniority are all missing."

    matches: list[str] = []
    mismatches: list[str] = []

    if target_seniority and obs_seniority:
        if obs_seniority.strip().casefold() in target_seniority:
            matches.append("seniority")
        else:
            mismatches.append("seniority")

    if target_depts and obs_dept:
        if obs_dept.strip().casefold() in target_depts:
            matches.append("department")
        else:
            mismatches.append("department")

    if target_titles and obs_title:
        title_cf = obs_title.strip().casefold()
        if any(t in title_cf or title_cf in t for t in target_titles):
            matches.append("job_title")
        else:
            mismatches.append("job_title")

    if matches and not mismatches:
        return "strong_match", f"Contact matches ICP targets on: {', '.join(matches)}."
    if matches:
        return "partial_match", f"Matched {', '.join(matches)}; differed on {', '.join(mismatches)}."
    if mismatches:
        return "mismatch", f"Contact differed from ICP targets on: {', '.join(mismatches)}."
    return "unknown", "Observed contact attributes could not be compared against configured ICP fields."


def build_feature_payload(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
    snapshot_at: datetime | None = None,
) -> dict[str, Any]:
    """Deterministically extract point-in-time observed & derived features.

    Strictly separates observed facts from derived assessments, preserves
    missingness, omits raw PII (names, emails, phones), excludes post-outreach
    leakage, and never invents buying-intent signals.
    """
    now = snapshot_at or _now()
    icp = business.get_primary_icp(db, workspace_id)
    icp_assessment_resp = assessment.assess_lead(
        db,
        workspace_id=workspace_id,
        lead=lead,
    )
    icp_assessment = icp_assessment_resp.assessment

    organisation: Organisation | None = None
    if lead.organisation_id is not None:
        organisation = db.scalar(
            select(Organisation).where(
                Organisation.id == lead.organisation_id,
                Organisation.archived_at.is_(None),
                _visible(Organisation, workspace_id),
            )
        )

    contact: Contact | None = None
    if lead.contact_id is not None:
        contact = db.scalar(
            select(Contact).where(
                Contact.id == lead.contact_id,
                Contact.archived_at.is_(None),
                _visible(Contact, workspace_id),
            )
        )

    employment: ContactOrganisation | None = None
    if contact is not None:
        employment = db.scalar(
            select(ContactOrganisation).where(
                ContactOrganisation.contact_id == contact.id,
                ContactOrganisation.employment_status == EmploymentStatus.CURRENT,
                _visible(ContactOrganisation, workspace_id),
            )
        )

    # Collect provenance observations (up to snapshot_at) without raw PII values
    obs_filters = []
    if organisation is not None:
        obs_filters.append(SourceObservation.organisation_id == organisation.id)
    if contact is not None:
        obs_filters.append(SourceObservation.contact_id == contact.id)

    observations: list[SourceObservation] = []
    if obs_filters:
        observations = list(
            db.scalars(
                select(SourceObservation)
                .where(
                    or_(*obs_filters),
                    _visible(SourceObservation, workspace_id),
                    SourceObservation.retrieved_at <= now,
                )
                .order_by(SourceObservation.retrieved_at.desc())
                .limit(50)
            ).all()
        )

    provenance_refs: list[dict[str, Any]] = []
    seen_prov: set[tuple[str, str | None]] = set()
    retrieved_times: list[datetime] = []
    verified_times: list[datetime] = []

    for obs in observations:
        if obs.retrieved_at is not None:
            retrieved_times.append(obs.retrieved_at)
        if obs.last_verified_at is not None:
            verified_times.append(obs.last_verified_at)
        src = obs.data_source
        src_name = src.name if src is not None else "Unknown source"
        key = (src_name, obs.source_record_id)
        if key not in seen_prov:
            seen_prov.add(key)
            provenance_refs.append(
                {
                    "entity_type": obs.entity_type,
                    "source_name": src_name,
                    "source_type": src.source_type.value if src else "unknown",
                    "licence_status": src.licence_status.value if src else "unknown",
                    "approved_for_commercial_use": bool(
                        src
                        and src.source_type in _OFFICIAL_SOURCE_TYPES
                        and src.licence_status == SourceLicenceStatus.APPROVED
                        and src.commercial_use_allowed
                    ),
                    "source_record_id": obs.source_record_id,
                    "confidence": obs.confidence.value,
                    "retrieved_at": obs.retrieved_at.isoformat() if obs.retrieved_at else None,
                    "last_verified_at": obs.last_verified_at.isoformat() if obs.last_verified_at else None,
                }
            )

    source_timestamps = {
        "earliest_observed_at": min(retrieved_times).isoformat() if retrieved_times else None,
        "latest_observed_at": max(retrieved_times).isoformat() if retrieved_times else None,
        "latest_verified_at": max(verified_times).isoformat() if verified_times else None,
    }

    # Count only prior human-confirmed opportunities created <= snapshot_at
    prior_opportunity_count = int(
        db.scalar(
            select(Opportunity.id)
            .where(
                Opportunity.workspace_id == workspace_id,
                Opportunity.workspace_lead_id == lead.id,
                Opportunity.created_at <= now,
            )
            .limit(1)
        )
        is not None
    )

    # Observed features (no raw PII; preserve None for missing)
    observed_features: dict[str, Any] = {
        "has_organisation": organisation is not None,
        "has_contact": contact is not None,
        "organisation_country": organisation.country if organisation else None,
        "organisation_industry": organisation.industry if organisation else None,
        "organisation_type": (
            organisation.organisation_type.value
            if organisation and organisation.organisation_type
            else None
        ),
        "company_size_range": organisation.company_size_range if organisation else None,
        "employee_count": organisation.employee_count if organisation else None,
        "legal_entity_status": (
            organisation.legal_entity_status.value
            if organisation and organisation.legal_entity_status
            else None
        ),
        "has_registered_identity": bool(
            organisation
            and organisation.registration_number
            and organisation.registration_jurisdiction
        ),
        "has_domain": bool(organisation and organisation.normalized_domain),
        "contact_seniority": (
            (employment.seniority if employment and employment.seniority else None)
            or (contact.seniority if contact else None)
        ),
        "contact_department": (
            (employment.department if employment and employment.department else None)
            or (contact.department if contact else None)
        ),
        "has_current_employment": employment is not None,
        "buying_intent_status": "unknown",
        "prior_opportunity_recorded": bool(prior_opportunity_count),
        "source_observation_count": len(observations),
    }

    # Explicit missing-feature tracking (never invent defaults)
    missing_features: list[str] = []
    if organisation is None:
        missing_features.extend(
            [
                "organisation_record",
                "organisation_country",
                "organisation_industry",
                "company_size_range",
                "employee_count",
            ]
        )
    else:
        if not organisation.country:
            missing_features.append("organisation_country")
        if not organisation.industry:
            missing_features.append("organisation_industry")
        if not organisation.company_size_range and organisation.employee_count is None:
            missing_features.append("company_size")
        if not organisation.normalized_domain:
            missing_features.append("organisation_domain")
        if not (organisation.registration_number and organisation.registration_jurisdiction):
            missing_features.append("legal_registration_identity")

    if contact is None:
        missing_features.extend(
            ["contact_record", "contact_seniority", "contact_department"]
        )
    else:
        if not observed_features["contact_seniority"]:
            missing_features.append("contact_seniority")
        if not observed_features["contact_department"]:
            missing_features.append("contact_department")

    if icp is None:
        missing_features.append("primary_icp_profile")
    if not observations:
        missing_features.append("source_observations")
    missing_features.append("buying_intent_signals")

    dm_relevance, dm_explanation = _compute_decision_maker_relevance(
        contact=contact,
        employment=employment,
        icp=icp,
    )

    # Derived features (explicitly separated from observed_features)
    derived_features: dict[str, Any] = {
        "icp_fit": icp_assessment.icp_fit,
        "icp_matched_count": icp_assessment.matched_count,
        "icp_mismatched_count": icp_assessment.mismatched_count,
        "icp_unknown_count": icp_assessment.unknown_count,
        "icp_unsupported_count": icp_assessment.unsupported_count,
        "identity_confidence": icp_assessment.identity_confidence,
        "evidence_completeness": icp_assessment.evidence_completeness,
        "source_freshness": icp_assessment.source_freshness,
        "decision_maker_relevance": dm_relevance,
        "decision_maker_relevance_basis": dm_explanation,
        "recommendation": icp_assessment.recommendation,
    }

    status = (
        FeatureSnapshotStatus.PARTIAL
        if missing_features
        else FeatureSnapshotStatus.CREATED
    )

    note = (
        f"Point-in-time snapshot captured at {now.isoformat()}. "
        "Reflects workspace and source state observed at capture time; "
        "historical mutable fields prior to snapshot creation are not retroactively reconstructed."
    )

    return {
        "snapshot_at": now,
        "status": status,
        "observed_features": observed_features,
        "derived_features": derived_features,
        "missing_features": missing_features,
        "provenance_references": provenance_refs,
        "source_observation_timestamps": source_timestamps,
        "freshness_status": icp_assessment.source_freshness,
        "historical_reconstruction_note": note,
    }


def create_feature_snapshot(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
    actor_membership: WorkspaceMembership,
) -> ProspectFeatureSnapshot:
    payload = build_feature_payload(
        db,
        workspace_id=workspace_id,
        lead=lead,
    )
    snapshot = ProspectFeatureSnapshot(
        workspace_id=workspace_id,
        workspace_lead_id=lead.id,
        organisation_id=lead.organisation_id,
        contact_id=lead.contact_id,
        snapshot_at=payload["snapshot_at"],
        feature_schema_version=FEATURE_SCHEMA_VERSION,
        feature_extraction_version=FEATURE_EXTRACTION_VERSION,
        status=payload["status"],
        observed_features=payload["observed_features"],
        derived_features=payload["derived_features"],
        missing_features=payload["missing_features"],
        provenance_references=payload["provenance_references"],
        source_observation_timestamps=payload["source_observation_timestamps"],
        freshness_status=payload["freshness_status"],
        historical_reconstruction_note=payload["historical_reconstruction_note"],
        created_by_membership_id=actor_membership.id,
    )
    db.add(snapshot)
    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.PROSPECT_FEATURE_SNAPSHOT_CREATED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="prospect_feature_snapshot",
            target_id=str(snapshot.id),
            event_data={
                "workspace_lead_id": str(lead.id),
                "feature_schema_version": FEATURE_SCHEMA_VERSION,
                "missing_count": len(snapshot.missing_features),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(snapshot)
    return snapshot


def list_feature_snapshots(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
    limit: int = 20,
) -> list[ProspectFeatureSnapshot]:
    return list(
        db.scalars(
            select(ProspectFeatureSnapshot)
            .where(
                ProspectFeatureSnapshot.workspace_id == workspace_id,
                ProspectFeatureSnapshot.workspace_lead_id == lead_id,
            )
            .order_by(ProspectFeatureSnapshot.snapshot_at.desc())
            .limit(limit)
        ).all()
    )


def ensure_stage0_baseline_model(db: Session) -> PredictiveModelVersion:
    existing = db.scalar(
        select(PredictiveModelVersion).where(
            PredictiveModelVersion.model_name == STAGE0_MODEL_NAME,
            PredictiveModelVersion.version_identifier == STAGE0_MODEL_VERSION,
        )
    )
    if existing is not None:
        return existing

    model = PredictiveModelVersion(
        model_name=STAGE0_MODEL_NAME,
        version_identifier=STAGE0_MODEL_VERSION,
        model_type=PredictiveModelType.DETERMINISTIC_BASELINE,
        prediction_target="readiness_and_icp_fit_index",
        prediction_horizon_days=None,
        feature_schema_version=FEATURE_SCHEMA_VERSION,
        status=PredictiveModelStatus.BASELINE,
        training_dataset_metadata=None,
        evaluation_metadata={
            "note": "Deterministic rule-based Stage 0 baseline; not a statistically trained probability model."
        },
        calibration_metadata=None,
    )
    db.add(model)
    db.flush()
    return model


def list_model_versions(db: Session) -> list[PredictiveModelVersion]:
    ensure_stage0_baseline_model(db)
    return list(
        db.scalars(
            select(PredictiveModelVersion).order_by(
                PredictiveModelVersion.created_at.desc()
            )
        ).all()
    )


def compute_stage0_baseline(snapshot: ProspectFeatureSnapshot) -> dict[str, Any]:
    """Compute a deterministic, component-level Readiness/Fit Baseline (0-100).

    Explicitly NOT a conversion probability (`probability = None`).
    """
    derived = snapshot.derived_features or {}
    icp_fit = derived.get("icp_fit", "insufficient_evidence")
    identity_conf = derived.get("identity_confidence", "unknown")
    completeness = derived.get("evidence_completeness", "unknown")
    freshness = derived.get("source_freshness", "unknown")
    dm_rel = derived.get("decision_maker_relevance", "unknown")

    icp_points_map = {
        "limited_match": 35,
        "insufficient_evidence": 10,
        "mismatch": 0,
        "not_configured": 0,
    }
    identity_points_map = {"high": 25, "medium": 16, "low": 6, "unknown": 0}
    completeness_points_map = {"sufficient": 20, "partial": 10, "insufficient": 3, "unknown": 0}
    freshness_points_map = {"current": 10, "aging": 5, "stale": 1, "unknown": 0}
    dm_points_map = {
        "strong_match": 10,
        "partial_match": 6,
        "mismatch": 0,
        "unknown": 0,
        "not_configured": 0,
    }

    components = [
        {
            "key": "icp_fit",
            "label": "ICP Fit",
            "status": icp_fit,
            "points": icp_points_map.get(icp_fit, 0),
            "max_points": 35,
            "explanation": f"Deterministic ICP assessment status: {icp_fit.replace('_', ' ')}.",
        },
        {
            "key": "evidence_confidence",
            "label": "Evidence Confidence",
            "status": identity_conf,
            "points": identity_points_map.get(identity_conf, 0),
            "max_points": 25,
            "explanation": f"Organisation identity & source confidence: {identity_conf}.",
        },
        {
            "key": "data_completeness",
            "label": "Data Completeness",
            "status": completeness,
            "points": completeness_points_map.get(completeness, 0),
            "max_points": 20,
            "explanation": f"Evaluated evidence completeness: {completeness}.",
        },
        {
            "key": "source_freshness",
            "label": "Source Freshness",
            "status": freshness,
            "points": freshness_points_map.get(freshness, 0),
            "max_points": 10,
            "explanation": f"Most recent source observation freshness: {freshness}.",
        },
        {
            "key": "decision_maker_relevance",
            "label": "Decision-Maker Relevance",
            "status": dm_rel,
            "points": dm_points_map.get(dm_rel, 0),
            "max_points": 10,
            "explanation": derived.get("decision_maker_relevance_basis", "Unknown."),
        },
    ]

    total = Decimal(sum(c["points"] for c in components)).quantize(Decimal("0.01"))

    if icp_fit == "not_configured":
        score_label = "ICP Not Configured"
    elif icp_fit == "mismatch":
        score_label = "ICP Mismatch"
    elif total >= Decimal("75.00"):
        score_label = "High Readiness / Fit"
    elif total >= Decimal("45.00"):
        score_label = "Moderate Readiness / Fit"
    else:
        score_label = "Low / Incomplete Readiness"

    missing = list(snapshot.missing_features or [])
    if len(missing) >= 5 or identity_conf in {"low", "unknown"}:
        confidence_level = "low"
    elif len(missing) >= 2 or identity_conf == "medium":
        confidence_level = "medium"
    else:
        confidence_level = "high"

    uncertainty_reason = (
        f"Stage 0 deterministic readiness/fit index ({total}/100). "
        "This is NOT a statistical conversion probability. "
        f"Missing or unavailable factors ({len(missing)}): "
        + (", ".join(missing[:6]) if missing else "none")
        + "."
    )

    explanation = {
        "methodology": "Deterministic Stage 0 Readiness & Fit Baseline (not a conversion probability)",
        "components": components,
        "missing_features": missing,
        "outreach_eligibility_note": (
            "Readiness/fit is strictly separate from contact verification, consent, and outreach eligibility."
        ),
    }

    return {
        "score_value": total,
        "probability": None,
        "score_label": score_label,
        "confidence_level": confidence_level,
        "uncertainty_reason": uncertainty_reason,
        "explanation": explanation,
        "supporting_feature_references": [
            "derived.icp_fit",
            "derived.identity_confidence",
            "derived.evidence_completeness",
            "derived.source_freshness",
            "derived.decision_maker_relevance",
        ],
    }


def generate_stage0_baseline_prediction(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead: WorkspaceLead,
    actor_membership: WorkspaceMembership,
    snapshot_id: uuid.UUID | None = None,
) -> ProspectPrediction:
    if snapshot_id is not None:
        snapshot = db.scalar(
            select(ProspectFeatureSnapshot).where(
                ProspectFeatureSnapshot.id == snapshot_id,
                ProspectFeatureSnapshot.workspace_id == workspace_id,
                ProspectFeatureSnapshot.workspace_lead_id == lead.id,
            )
        )
        if snapshot is None:
            raise PredictionValidationError("Feature snapshot not found for this lead.")
    else:
        snapshot = create_feature_snapshot(
            db,
            workspace_id=workspace_id,
            lead=lead,
            actor_membership=actor_membership,
        )

    model = ensure_stage0_baseline_model(db)
    computed = compute_stage0_baseline(snapshot)
    now = _now()

    # Supersede prior generated baseline predictions for this lead without overwriting history
    db.execute(
        update(ProspectPrediction)
        .where(
            ProspectPrediction.workspace_id == workspace_id,
            ProspectPrediction.workspace_lead_id == lead.id,
            ProspectPrediction.prediction_type == PredictionType.READINESS_FIT_BASELINE,
            ProspectPrediction.status == PredictionStatus.GENERATED,
        )
        .values(status=PredictionStatus.SUPERSEDED)
    )

    prediction = ProspectPrediction(
        workspace_id=workspace_id,
        prospect_feature_snapshot_id=snapshot.id,
        workspace_lead_id=lead.id,
        model_version_id=model.id,
        prediction_type=PredictionType.READINESS_FIT_BASELINE,
        score_value=computed["score_value"],
        probability=None,
        score_label=computed["score_label"],
        confidence_level=computed["confidence_level"],
        uncertainty_reason=computed["uncertainty_reason"],
        explanation=computed["explanation"],
        supporting_feature_references=computed["supporting_feature_references"],
        status=PredictionStatus.GENERATED,
        predicted_at=now,
        created_by_membership_id=actor_membership.id,
    )
    db.add(prediction)

    try:
        db.flush()
        record_audit_event(
            db,
            AuditEventType.PROSPECT_PREDICTION_GENERATED,
            actor_user_id=actor_membership.user_id,
            workspace_id=workspace_id,
            target_type="prospect_prediction",
            target_id=str(prediction.id),
            event_data={
                "workspace_lead_id": str(lead.id),
                "snapshot_id": str(snapshot.id),
                "model_version_id": str(model.id),
                "prediction_type": PredictionType.READINESS_FIT_BASELINE.value,
                "score_label": prediction.score_label,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(prediction)
    return prediction


def list_lead_predictions(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
    limit: int = 20,
) -> list[ProspectPrediction]:
    return list(
        db.scalars(
            select(ProspectPrediction)
            .where(
                ProspectPrediction.workspace_id == workspace_id,
                ProspectPrediction.workspace_lead_id == lead_id,
            )
            .order_by(ProspectPrediction.predicted_at.desc())
            .limit(limit)
        ).all()
    )
