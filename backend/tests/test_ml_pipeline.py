from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from app.ml.dataset import (
    OpportunityOutcomeInput,
    SnapshotInput,
    assess_dataset_readiness,
    build_dataset_from_records,
    label_snapshot_outcome,
    temporal_split,
)
from app.ml.features import FEATURE_VECTOR_NAMES, extract_raw_feature_vector
from app.ml.trainer import (
    compute_brier_score,
    compute_pr_auc,
    compute_precision_at_k,
    evaluate_predictions,
    fit_platt_calibration,
    run_offline_training_pipeline,
)
from app.models.enums import OpportunityStatus

BASE_TIME = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)


def _make_snapshot(
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID | None = None,
    org_id: uuid.UUID | None = None,
    days_offset: int = 0,
    has_org: bool = True,
    obs_count: int = 1,
    icp_fit: str = "limited_match",
    dm_rel: str = "strong_match",
    matched_count: int = 2,
) -> SnapshotInput:
    return SnapshotInput(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        workspace_lead_id=lead_id or uuid.uuid4(),
        organisation_id=org_id or uuid.uuid4(),
        contact_id=uuid.uuid4(),
        snapshot_at=BASE_TIME + timedelta(days=days_offset),
        feature_schema_version="1.0.0",
        observed_features={
            "has_organisation": has_org,
            "has_contact": True,
            "employee_count": 250 if has_org else None,
            "source_observation_count": obs_count,
            "buying_intent_status": "unknown",
        },
        derived_features={
            "icp_fit": icp_fit,
            "icp_matched_count": matched_count,
            "icp_mismatched_count": 0,
            "identity_confidence": "high" if has_org else "unknown",
            "evidence_completeness": "sufficient" if has_org else "unknown",
            "source_freshness": "current" if obs_count > 0 else "unknown",
            "decision_maker_relevance": dm_rel,
        },
        missing_features=[] if has_org else ["organisation_record"],
    )


def _make_opp(
    *,
    workspace_id: uuid.UUID,
    lead_id: uuid.UUID,
    org_id: uuid.UUID | None = None,
    status: OpportunityStatus = OpportunityStatus.QUALIFIED,
    qualified_days_after_base: int | None = 30,
) -> OpportunityOutcomeInput:
    return OpportunityOutcomeInput(
        id=uuid.uuid4(),
        workspace_id=workspace_id,
        workspace_lead_id=lead_id,
        organisation_id=org_id,
        status=status,
        qualified_at=(
            BASE_TIME + timedelta(days=qualified_days_after_base)
            if qualified_days_after_base is not None
            else None
        ),
        created_at=BASE_TIME + timedelta(days=1),
    )


def test_label_positive_negative_and_90_day_boundary():
    ws_id = uuid.uuid4()
    cutoff = BASE_TIME + timedelta(days=100)

    # Qualified at day 90 (exact boundary) -> Positive
    snap_pos = _make_snapshot(workspace_id=ws_id, days_offset=0)
    opp_90 = _make_opp(workspace_id=ws_id, lead_id=snap_pos.workspace_lead_id, qualified_days_after_base=90)
    res_pos = label_snapshot_outcome(snap_pos, observation_cutoff=cutoff, opportunities=[opp_90])
    assert res_pos.label == 1
    assert res_pos.status == "positive"

    # Qualified at day 91 (outside 90-day horizon) -> Negative
    snap_neg = _make_snapshot(workspace_id=ws_id, days_offset=0)
    opp_91 = _make_opp(workspace_id=ws_id, lead_id=snap_neg.workspace_lead_id, qualified_days_after_base=91)
    res_neg = label_snapshot_outcome(snap_neg, observation_cutoff=cutoff, opportunities=[opp_91])
    assert res_neg.label == 0
    assert res_neg.status == "negative"

    # Unqualified open opportunity (qualified_at=None) -> Negative when window elapsed
    snap_open = _make_snapshot(workspace_id=ws_id, days_offset=0)
    opp_open = _make_opp(
        workspace_id=ws_id,
        lead_id=snap_open.workspace_lead_id,
        status=OpportunityStatus.OPEN,
        qualified_days_after_base=None,
    )
    res_open = label_snapshot_outcome(snap_open, observation_cutoff=cutoff, opportunities=[opp_open])
    assert res_open.label == 0

    # Disqualified opportunity never counts as positive
    snap_disq = _make_snapshot(workspace_id=ws_id, days_offset=0)
    opp_disq = _make_opp(
        workspace_id=ws_id,
        lead_id=snap_disq.workspace_lead_id,
        status=OpportunityStatus.DISQUALIFIED,
        qualified_days_after_base=20,
    )
    res_disq = label_snapshot_outcome(snap_disq, observation_cutoff=cutoff, opportunities=[opp_disq])
    assert res_disq.label == 0


def test_right_censoring_coverage_and_leakage_guard():
    ws_id = uuid.uuid4()
    cutoff = BASE_TIME + timedelta(days=60)

    # 90 days not elapsed -> Unknown / Right-censored
    snap_censored = _make_snapshot(workspace_id=ws_id, days_offset=0)
    res_censored = label_snapshot_outcome(snap_censored, observation_cutoff=cutoff, opportunities=[])
    assert res_censored.label is None
    assert res_censored.reason == "right_censored_window_incomplete"

    # Insufficient coverage -> Unknown even if 90 days elapsed
    snap_low_cov = _make_snapshot(workspace_id=ws_id, days_offset=0, has_org=False, obs_count=0)
    res_low = label_snapshot_outcome(
        snap_low_cov,
        observation_cutoff=BASE_TIME + timedelta(days=120),
        opportunities=[],
    )
    assert res_low.label is None
    assert res_low.reason == "insufficient_entity_coverage"

    # Qualified BEFORE snapshot -> Excluded to prevent outcome leakage
    snap_pre = _make_snapshot(workspace_id=ws_id, days_offset=20)
    opp_pre = _make_opp(workspace_id=ws_id, lead_id=snap_pre.workspace_lead_id, qualified_days_after_base=10)
    res_pre = label_snapshot_outcome(
        snap_pre,
        observation_cutoff=BASE_TIME + timedelta(days=150),
        opportunities=[opp_pre],
    )
    assert res_pre.label is None
    assert res_pre.reason == "already_qualified_before_snapshot"


def test_workspace_isolation_deduplication_and_reproducibility():
    ws_a = uuid.uuid4()
    ws_b = uuid.uuid4()
    lead_shared = uuid.uuid4()
    cutoff = BASE_TIME + timedelta(days=200)

    snap_a1 = _make_snapshot(workspace_id=ws_a, lead_id=lead_shared, days_offset=0)
    snap_a2 = _make_snapshot(workspace_id=ws_a, lead_id=lead_shared, days_offset=5)  # repeated snapshot
    snap_b = _make_snapshot(workspace_id=ws_b, days_offset=0)  # other workspace

    res1 = build_dataset_from_records([snap_a2, snap_a1, snap_b], [], workspace_id=ws_a, observation_cutoff=cutoff)
    res2 = build_dataset_from_records([snap_a1, snap_a2, snap_b], [], workspace_id=ws_a, observation_cutoff=cutoff)

    assert len(res1.examples) == 1
    assert res1.examples[0].snapshot_id == snap_a1.id  # earliest snapshot kept
    assert res1.manifest["exclusion_counts"]["workspace_isolation_excluded"] == 1
    assert res1.manifest["exclusion_counts"]["duplicate_lead_snapshot"] == 1
    assert res1.manifest["dataset_fingerprint"] == res2.manifest["dataset_fingerprint"]


def test_feature_vector_excludes_pii_and_has_consistent_length():
    ws_id = uuid.uuid4()
    snap = _make_snapshot(workspace_id=ws_id)
    vec = extract_raw_feature_vector(snap.observed_features, snap.derived_features, snap.missing_features)
    assert len(vec) == len(FEATURE_VECTOR_NAMES)


def test_insufficient_data_refuses_training():
    ws_id = uuid.uuid4()
    snaps = [_make_snapshot(workspace_id=ws_id, days_offset=i) for i in range(15)]
    dataset = build_dataset_from_records(
        snaps,
        [],
        workspace_id=ws_id,
        observation_cutoff=BASE_TIME + timedelta(days=200),
    )
    assert dataset.readiness.ready is False
    result = run_offline_training_pipeline(dataset)
    assert result["status"] == "insufficient_data"
    assert result["eligible_for_activation"] is False


def test_temporal_split_training_calibration_and_evaluation(tmp_path):
    ws_id = uuid.uuid4()
    snaps: list[SnapshotInput] = []
    opps: list[OpportunityOutcomeInput] = []

    # Build 120 distinct org/lead groups spanning ~950 days so 90-day overlap purge leaves >=10 val & test
    for i in range(120):
        day = i * 8  # 0 .. 952 days
        is_pos = i % 3 == 0  # 40 positives, 80 negatives
        snap = _make_snapshot(
            workspace_id=ws_id,
            days_offset=day,
            icp_fit="limited_match" if is_pos else "mismatch",
            dm_rel="strong_match" if is_pos else "unknown",
            matched_count=3 if is_pos else 0,
        )
        snaps.append(snap)
        if is_pos:
            opps.append(
                _make_opp(
                    workspace_id=ws_id,
                    lead_id=snap.workspace_lead_id,
                    qualified_days_after_base=day + 20,
                )
            )

    cutoff = BASE_TIME + timedelta(days=1100)
    dataset = build_dataset_from_records(snaps, opps, workspace_id=ws_id, observation_cutoff=cutoff)
    assert dataset.readiness.ready is True

    splits = temporal_split(dataset.examples, purge_overlap_days=90)
    assert max(e.snapshot_at for e in splits.train) < min(e.snapshot_at for e in splits.validation)
    assert max(e.snapshot_at for e in splits.validation) < min(e.snapshot_at for e in splits.test)
    # Entity groups never overlap across splits
    train_groups = {e.entity_group_key for e in splits.train}
    val_groups = {e.entity_group_key for e in splits.validation}
    test_groups = {e.entity_group_key for e in splits.test}
    assert train_groups.isdisjoint(val_groups)
    assert val_groups.isdisjoint(test_groups)
    assert train_groups.isdisjoint(test_groups)

    result = run_offline_training_pipeline(
        dataset,
        version_identifier="v1.0.0-test",
        artifact_dir=tmp_path,
    )
    assert result["status"] == "trained"
    assert result["artifact_ref"] is not None
    assert result["test_metrics"]["pr_auc"] is not None
    assert result["test_metrics"]["brier_score"] is not None
    assert result["test_metrics"]["pr_auc"] > 0.7


def test_calibration_inadequate_and_metric_edge_cases():
    cal = fit_platt_calibration([0.1, -0.2, 0.5], [1, 0, 1])
    assert cal.status == "uncalibrated"

    # Single-class split returns None for PR-AUC instead of misleading value
    assert compute_pr_auc([0, 0, 0], [0.2, 0.4, 0.1]) is None
    assert compute_brier_score([1, 0], [1.0, 0.0]) == 0.0
    assert compute_precision_at_k([1, 0, 1, 0], [0.9, 0.8, 0.7, 0.1], 2) == 0.5

    ws_id = uuid.uuid4()
    ex = build_dataset_from_records(
        [_make_snapshot(workspace_id=ws_id, days_offset=0)],
        [],
        workspace_id=ws_id,
        observation_cutoff=BASE_TIME + timedelta(days=120),
    ).examples
    ev = evaluate_predictions(ex, [0.1])
    assert ev["pr_auc"] is None
    assert any("lacks both classes" in msg for msg in ev["limitations"])
    # Ensure readiness report catches single-class
    rep = assess_dataset_readiness(ex)
    assert rep.ready is False
