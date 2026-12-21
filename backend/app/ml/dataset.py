from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ml.features import extract_raw_feature_vector
from app.models.enums import OpportunityStatus
from app.models.opportunity import Opportunity
from app.models.prediction import ProspectFeatureSnapshot

LABEL_DEFINITION_VERSION = "1.0.0"
PREDICTION_HORIZON_DAYS = 90
SUPPORTED_FEATURE_SCHEMA_VERSION = "1.0.0"


@dataclass(frozen=True)
class SnapshotInput:
    id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_lead_id: uuid.UUID
    organisation_id: uuid.UUID | None
    contact_id: uuid.UUID | None
    snapshot_at: datetime
    feature_schema_version: str
    observed_features: dict[str, Any]
    derived_features: dict[str, Any]
    missing_features: list[str]


@dataclass(frozen=True)
class OpportunityOutcomeInput:
    id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_lead_id: uuid.UUID | None
    organisation_id: uuid.UUID | None
    status: OpportunityStatus
    qualified_at: datetime | None
    created_at: datetime


@dataclass(frozen=True)
class LabelResult:
    label: int | None  # 1 = positive, 0 = negative, None = unknown/censored
    status: str  # "positive" | "negative" | "unknown_censored"
    reason: str
    qualifying_opportunity_id: uuid.UUID | None = None


@dataclass(frozen=True)
class DatasetExample:
    snapshot_id: uuid.UUID
    workspace_id: uuid.UUID
    workspace_lead_id: uuid.UUID
    entity_group_key: str
    snapshot_at: datetime
    feature_schema_version: str
    features: list[float]
    label: int
    label_reason: str


@dataclass(frozen=True)
class DatasetReadinessReport:
    ready: bool
    reasons: list[str]
    stats: dict[str, Any]


@dataclass(frozen=True)
class TemporalSplits:
    train: list[DatasetExample]
    validation: list[DatasetExample]
    test: list[DatasetExample]
    split_metadata: dict[str, Any]


@dataclass(frozen=True)
class DatasetBuildResult:
    examples: list[DatasetExample]
    excluded: list[dict[str, Any]]
    manifest: dict[str, Any]
    readiness: DatasetReadinessReport


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def has_valid_outcome_coverage(snapshot: SnapshotInput) -> tuple[bool, str]:
    """Check whether enough baseline entity evidence exists to interpret a negative."""
    obs = snapshot.observed_features or {}
    if not obs.get("has_organisation") and int(obs.get("source_observation_count", 0) or 0) == 0:
        return False, "insufficient_entity_coverage"
    return True, "ok"


def label_snapshot_outcome(
    snapshot: SnapshotInput,
    *,
    observation_cutoff: datetime,
    opportunities: list[OpportunityOutcomeInput],
    horizon_days: int = PREDICTION_HORIZON_DAYS,
) -> LabelResult:
    """Assign 90-day human-confirmed qualified opportunity label.

    Rules:
    - Pre-existing qualification (qualified_at <= snapshot_at) is excluded as
      unknown/censored ('already_qualified_before_snapshot') to avoid leakage.
    - Disqualified opportunities never count as positive.
    - Positive (1): non-disqualified opportunity with qualified_at in
      (snapshot_at, min(snapshot_at + horizon_days, observation_cutoff)].
    - Unknown/Censored (None): horizon has not elapsed by observation_cutoff,
      or insufficient entity coverage.
    - Negative (0): full 90-day horizon elapsed, valid coverage, no qualifying
      opportunity in window.
    """
    snap_at = _ensure_utc(snapshot.snapshot_at)
    cutoff = _ensure_utc(observation_cutoff)
    horizon_end = snap_at + timedelta(days=horizon_days)

    lead_opps = [
        opp
        for opp in opportunities
        if opp.workspace_id == snapshot.workspace_id
        and opp.workspace_lead_id == snapshot.workspace_lead_id
    ]

    # Check if already qualified before or at snapshot_at -> leakage guard
    for opp in lead_opps:
        if (
            opp.status != OpportunityStatus.DISQUALIFIED
            and opp.qualified_at is not None
            and _ensure_utc(opp.qualified_at) <= snap_at
        ):
            return LabelResult(
                label=None,
                status="unknown_censored",
                reason="already_qualified_before_snapshot",
            )

    # Check for qualifying opportunity within (snap_at, min(horizon_end, cutoff)]
    effective_end = min(horizon_end, cutoff)
    qualifying = [
        opp
        for opp in lead_opps
        if opp.status != OpportunityStatus.DISQUALIFIED
        and opp.qualified_at is not None
        and snap_at < _ensure_utc(opp.qualified_at) <= effective_end
    ]
    if qualifying:
        earliest = min(qualifying, key=lambda o: _ensure_utc(o.qualified_at))  # type: ignore[arg-type]
        return LabelResult(
            label=1,
            status="positive",
            reason="qualified_opportunity_within_90d",
            qualifying_opportunity_id=earliest.id,
        )

    # Right-censored if 90-day window has not elapsed yet
    if horizon_end > cutoff:
        return LabelResult(
            label=None,
            status="unknown_censored",
            reason="right_censored_window_incomplete",
        )

    covered, coverage_reason = has_valid_outcome_coverage(snapshot)
    if not covered:
        return LabelResult(
            label=None,
            status="unknown_censored",
            reason=coverage_reason,
        )

    return LabelResult(
        label=0,
        status="negative",
        reason="no_qualified_opportunity_within_90d",
    )


def assess_dataset_readiness(
    examples: list[DatasetExample],
    *,
    min_total_labelled: int = 100,
    min_positives: int = 20,
    min_negatives: int = 20,
    min_temporal_span_days: int = 90,
    min_distinct_groups: int = 50,
    min_class_balance: float = 0.02,
) -> DatasetReadinessReport:
    """Evaluate whether a labelled dataset satisfies multi-dimensional readiness gates."""
    total = len(examples)
    positives = sum(1 for e in examples if e.label == 1)
    negatives = sum(1 for e in examples if e.label == 0)
    groups = {e.entity_group_key for e in examples}

    span_days = 0
    if examples:
        times = [_ensure_utc(e.snapshot_at) for e in examples]
        span_days = (max(times) - min(times)).days

    minority_rate = (min(positives, negatives) / total) if total > 0 else 0.0

    reasons: list[str] = []
    if total < min_total_labelled:
        reasons.append(f"total_labelled ({total}) < required ({min_total_labelled})")
    if positives < min_positives:
        reasons.append(f"positive_outcomes ({positives}) < required ({min_positives})")
    if negatives < min_negatives:
        reasons.append(f"negative_outcomes ({negatives}) < required ({min_negatives})")
    if span_days < min_temporal_span_days:
        reasons.append(f"temporal_span_days ({span_days}) < required ({min_temporal_span_days})")
    if len(groups) < min_distinct_groups:
        reasons.append(f"distinct_entity_groups ({len(groups)}) < required ({min_distinct_groups})")
    if total > 0 and minority_rate < min_class_balance:
        reasons.append(f"minority_class_rate ({minority_rate:.4f}) < required ({min_class_balance})")

    stats = {
        "total_labelled": total,
        "positive_count": positives,
        "negative_count": negatives,
        "positive_rate": round(positives / total, 4) if total else 0.0,
        "distinct_entity_groups": len(groups),
        "temporal_span_days": span_days,
    }
    return DatasetReadinessReport(ready=len(reasons) == 0, reasons=reasons, stats=stats)


def build_dataset_from_records(
    snapshots: list[SnapshotInput],
    opportunities: list[OpportunityOutcomeInput],
    *,
    workspace_id: uuid.UUID,
    observation_cutoff: datetime,
    feature_schema_version: str = SUPPORTED_FEATURE_SCHEMA_VERSION,
    cross_workspace_approved: bool = False,
    deduplicate_per_lead: bool = True,
) -> DatasetBuildResult:
    """Build a reproducible, workspace-isolated, leakage-free labelled dataset."""
    cutoff = _ensure_utc(observation_cutoff)
    ordered = sorted(snapshots, key=lambda s: _ensure_utc(s.snapshot_at))

    examples: list[DatasetExample] = []
    excluded: list[dict[str, Any]] = []
    seen_leads: set[uuid.UUID] = set()

    for snap in ordered:
        if not cross_workspace_approved and snap.workspace_id != workspace_id:
            excluded.append({"snapshot_id": str(snap.id), "reason": "workspace_isolation_excluded"})
            continue
        if snap.feature_schema_version != feature_schema_version:
            excluded.append({"snapshot_id": str(snap.id), "reason": "feature_schema_mismatch"})
            continue
        if _ensure_utc(snap.snapshot_at) > cutoff:
            excluded.append({"snapshot_id": str(snap.id), "reason": "after_observation_cutoff"})
            continue
        if deduplicate_per_lead and snap.workspace_lead_id in seen_leads:
            excluded.append({"snapshot_id": str(snap.id), "reason": "duplicate_lead_snapshot"})
            continue

        label_res = label_snapshot_outcome(
            snap,
            observation_cutoff=cutoff,
            opportunities=opportunities,
        )
        if label_res.label is None:
            excluded.append({"snapshot_id": str(snap.id), "reason": label_res.reason})
            continue

        seen_leads.add(snap.workspace_lead_id)
        group_key = f"{snap.workspace_id}:{snap.organisation_id or snap.workspace_lead_id}"
        vec = extract_raw_feature_vector(
            snap.observed_features,
            snap.derived_features,
            snap.missing_features,
        )
        examples.append(
            DatasetExample(
                snapshot_id=snap.id,
                workspace_id=snap.workspace_id,
                workspace_lead_id=snap.workspace_lead_id,
                entity_group_key=group_key,
                snapshot_at=_ensure_utc(snap.snapshot_at),
                feature_schema_version=snap.feature_schema_version,
                features=vec,
                label=label_res.label,
                label_reason=label_res.reason,
            )
        )

    readiness = assess_dataset_readiness(examples)
    fingerprint_payload = json.dumps(
        [
            {
                "snapshot_id": str(e.snapshot_id),
                "label": e.label,
                "schema": e.feature_schema_version,
            }
            for e in examples
        ],
        sort_keys=True,
    ).encode("utf-8")
    dataset_fingerprint = hashlib.sha256(fingerprint_payload).hexdigest()

    exclusion_counts: dict[str, int] = {}
    for item in excluded:
        r = item["reason"]
        exclusion_counts[r] = exclusion_counts.get(r, 0) + 1

    manifest = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "workspace_id": str(workspace_id),
        "cross_workspace_approved": cross_workspace_approved,
        "feature_schema_version": feature_schema_version,
        "label_definition_version": LABEL_DEFINITION_VERSION,
        "prediction_horizon_days": PREDICTION_HORIZON_DAYS,
        "observation_cutoff": cutoff.isoformat(),
        "dataset_fingerprint": dataset_fingerprint,
        "labelled_count": len(examples),
        "excluded_count": len(excluded),
        "exclusion_counts": exclusion_counts,
        "source_snapshot_ids": [str(e.snapshot_id) for e in examples],
    }
    return DatasetBuildResult(
        examples=examples,
        excluded=excluded,
        manifest=manifest,
        readiness=readiness,
    )


def temporal_split(
    examples: list[DatasetExample],
    *,
    train_ratio: float = 0.6,
    val_ratio: float = 0.2,
    purge_overlap_days: int = PREDICTION_HORIZON_DAYS,
) -> TemporalSplits:
    """Chronologically partition examples by entity group with optional overlap purge."""
    if not (0.1 <= train_ratio <= 0.85 and 0.05 <= val_ratio <= 0.4 and train_ratio + val_ratio < 0.95):
        raise ValueError("Invalid split ratios; train + val must leave room for test.")

    # Group by entity_group_key so related prospects never leak across splits
    grouped: dict[str, list[DatasetExample]] = {}
    for ex in examples:
        grouped.setdefault(ex.entity_group_key, []).append(ex)

    ordered_groups = sorted(
        grouped.items(),
        key=lambda kv: min(item.snapshot_at for item in kv[1]),
    )
    n_groups = len(ordered_groups)
    train_end_idx = max(1, int(n_groups * train_ratio))
    val_end_idx = max(train_end_idx + 1, int(n_groups * (train_ratio + val_ratio)))

    train_groups = ordered_groups[:train_end_idx]
    val_groups = ordered_groups[train_end_idx:val_end_idx]
    test_groups = ordered_groups[val_end_idx:]

    train = [ex for _, items in train_groups for ex in items]
    val_raw = [ex for _, items in val_groups for ex in items]
    test_raw = [ex for _, items in test_groups for ex in items]

    train_max_at = max((e.snapshot_at for e in train), default=None)
    if purge_overlap_days > 0 and train_max_at is not None:
        purge_cutoff_val = train_max_at + timedelta(days=purge_overlap_days)
        val = [e for e in val_raw if e.snapshot_at >= purge_cutoff_val]
    else:
        val = val_raw

    val_max_at = max((e.snapshot_at for e in val), default=train_max_at)
    if purge_overlap_days > 0 and val_max_at is not None:
        purge_cutoff_test = val_max_at + timedelta(days=purge_overlap_days)
        test = [e for e in test_raw if e.snapshot_at >= purge_cutoff_test]
    else:
        test = test_raw

    metadata = {
        "train_groups": len(train_groups),
        "val_groups": len(val_groups),
        "test_groups": len(test_groups),
        "train_count": len(train),
        "val_count": len(val),
        "test_count": len(test),
        "purged_val_count": len(val_raw) - len(val),
        "purged_test_count": len(test_raw) - len(test),
        "purge_overlap_days": purge_overlap_days,
        "train_max_snapshot_at": train_max_at.isoformat() if train_max_at else None,
        "val_max_snapshot_at": val_max_at.isoformat() if val_max_at else None,
    }
    return TemporalSplits(
        train=train,
        validation=val,
        test=test,
        split_metadata=metadata,
    )


def load_workspace_dataset(
    db: Session,
    *,
    workspace_id: uuid.UUID,
    observation_cutoff: datetime | None = None,
) -> DatasetBuildResult:
    """Load snapshots & opportunities for a single workspace from PostgreSQL."""
    cutoff = observation_cutoff or datetime.now(timezone.utc)
    db_snapshots = list(
        db.scalars(
            select(ProspectFeatureSnapshot).where(
                ProspectFeatureSnapshot.workspace_id == workspace_id
            )
        ).all()
    )
    db_opps = list(
        db.scalars(
            select(Opportunity).where(Opportunity.workspace_id == workspace_id)
        ).all()
    )

    snap_inputs = [
        SnapshotInput(
            id=s.id,
            workspace_id=s.workspace_id,
            workspace_lead_id=s.workspace_lead_id,
            organisation_id=s.organisation_id,
            contact_id=s.contact_id,
            snapshot_at=s.snapshot_at,
            feature_schema_version=s.feature_schema_version,
            observed_features=s.observed_features,
            derived_features=s.derived_features,
            missing_features=s.missing_features,
        )
        for s in db_snapshots
    ]
    opp_inputs = [
        OpportunityOutcomeInput(
            id=o.id,
            workspace_id=o.workspace_id,
            workspace_lead_id=o.workspace_lead_id,
            organisation_id=o.organisation_id,
            status=o.status,
            qualified_at=o.qualified_at,
            created_at=o.created_at,
        )
        for o in db_opps
    ]
    return build_dataset_from_records(
        snap_inputs,
        opp_inputs,
        workspace_id=workspace_id,
        observation_cutoff=cutoff,
    )
