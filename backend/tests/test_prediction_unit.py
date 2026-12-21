from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace

from app.models.enums import (
    FeatureSnapshotStatus,
    PredictionType,
    PredictiveModelStatus,
)
from app.models.prediction import (
    PredictiveModelVersion,
    ProspectFeatureSnapshot,
    ProspectPrediction,
)
from app.services import prediction as prediction_service


def test_compute_decision_maker_relevance_preserves_missingness():
    icp = SimpleNamespace(
        target_job_titles=["VP Engineering"],
        target_departments=["Engineering"],
        target_seniority_levels=["VP-Level", "C-Level"],
    )
    status, _ = prediction_service._compute_decision_maker_relevance(
        contact=None,
        employment=None,
        icp=icp,
    )
    assert status == "unknown"

    contact = SimpleNamespace(
        job_title="VP Engineering",
        title=None,
        department="Engineering",
        seniority="VP-Level",
    )
    status_match, basis = prediction_service._compute_decision_maker_relevance(
        contact=contact,
        employment=None,
        icp=icp,
    )
    assert status_match == "strong_match"
    assert "seniority" in basis


def test_stage0_baseline_determinism_and_no_probability_claim():
    snapshot = ProspectFeatureSnapshot(
        id=uuid.uuid4(),
        workspace_id=uuid.uuid4(),
        workspace_lead_id=uuid.uuid4(),
        snapshot_at=datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc),
        feature_schema_version="1.0.0",
        feature_extraction_version="1.0.0",
        status=FeatureSnapshotStatus.PARTIAL,
        observed_features={"has_organisation": True, "buying_intent_status": "unknown"},
        derived_features={
            "icp_fit": "limited_match",
            "identity_confidence": "high",
            "evidence_completeness": "sufficient",
            "source_freshness": "current",
            "decision_maker_relevance": "strong_match",
            "decision_maker_relevance_basis": "Matched seniority, department.",
        },
        missing_features=["buying_intent_signals"],
        provenance_references=[],
        source_observation_timestamps={},
        freshness_status="current",
        historical_reconstruction_note="Point-in-time snapshot.",
    )

    first = prediction_service.compute_stage0_baseline(snapshot)
    second = prediction_service.compute_stage0_baseline(snapshot)

    assert first == second
    assert first["score_value"] == Decimal("100.00")
    assert first["probability"] is None
    assert first["score_label"] == "High Readiness / Fit"
    assert "NOT a statistical conversion probability" in first["uncertainty_reason"]
    assert "missing_features" in first["explanation"]
    assert first["explanation"]["missing_features"] == ["buying_intent_signals"]


def test_stage0_baseline_preserves_missing_and_icp_not_configured():
    snapshot = ProspectFeatureSnapshot(
        id=uuid.uuid4(),
        workspace_id=uuid.uuid4(),
        workspace_lead_id=uuid.uuid4(),
        snapshot_at=datetime(2026, 12, 19, 12, 0, tzinfo=timezone.utc),
        feature_schema_version="1.0.0",
        feature_extraction_version="1.0.0",
        status=FeatureSnapshotStatus.PARTIAL,
        observed_features={"has_organisation": False},
        derived_features={
            "icp_fit": "not_configured",
            "identity_confidence": "unknown",
            "evidence_completeness": "unknown",
            "source_freshness": "unknown",
            "decision_maker_relevance": "not_configured",
            "decision_maker_relevance_basis": "No primary ICP is configured.",
        },
        missing_features=["organisation_record", "primary_icp_profile", "buying_intent_signals"],
        provenance_references=[],
        source_observation_timestamps={},
        freshness_status="unknown",
        historical_reconstruction_note="Point-in-time snapshot.",
    )

    result = prediction_service.compute_stage0_baseline(snapshot)
    assert result["score_value"] == Decimal("0.00")
    assert result["probability"] is None
    assert result["score_label"] == "ICP Not Configured"
    assert result["confidence_level"] == "low"
    assert len(result["explanation"]["components"]) == 5


def test_model_and_prediction_schema_defaults():
    assert PredictiveModelStatus.BASELINE.value == "baseline"
    assert PredictionType.READINESS_FIT_BASELINE.value == "readiness_fit_baseline"
    assert hasattr(ProspectPrediction, "prospect_feature_snapshot_id")
    assert hasattr(PredictiveModelVersion, "evaluation_metadata")
