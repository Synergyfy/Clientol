from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

FEATURE_VECTOR_NAMES: tuple[str, ...] = (
    # Missingness indicators (explicitly preserved)
    "missing_organisation",
    "missing_contact",
    "missing_industry",
    "missing_company_size",
    "missing_icp",
    # Derived ICP & assessment indicators
    "icp_fit_limited_match",
    "icp_fit_mismatch",
    "identity_conf_high",
    "identity_conf_medium",
    "completeness_sufficient",
    "completeness_partial",
    "freshness_current",
    "freshness_aging",
    "dm_strong_match",
    "dm_partial_match",
    # Approved numeric features
    "icp_matched_count",
    "icp_mismatched_count",
    "source_observation_count",
    "log_employee_count",
    "employee_count_known",
)

_NUMERIC_INDICES: tuple[int, ...] = (15, 16, 17, 18)


@dataclass(frozen=True)
class FeatureScaler:
    means: dict[int, float]
    stds: dict[int, float]

    def to_dict(self) -> dict[str, Any]:
        return {
            "means": {str(k): v for k, v in self.means.items()},
            "stds": {str(k): v for k, v in self.stds.items()},
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FeatureScaler":
        return cls(
            means={int(k): float(v) for k, v in data["means"].items()},
            stds={int(k): float(v) for k, v in data["stds"].items()},
        )


def extract_raw_feature_vector(
    observed: dict[str, Any],
    derived: dict[str, Any],
    missing_features: list[str],
) -> list[float]:
    """Convert approved non-PII snapshot fields into a fixed-order numeric vector.

    Raw personal data (names, emails, phones) and post-outreach fields are never
    included. Missingness is encoded explicitly.
    """
    missing_set = set(missing_features or [])
    icp_fit = str(derived.get("icp_fit", "insufficient_evidence"))
    identity_conf = str(derived.get("identity_confidence", "unknown"))
    completeness = str(derived.get("evidence_completeness", "unknown"))
    freshness = str(derived.get("source_freshness", "unknown"))
    dm_rel = str(derived.get("decision_maker_relevance", "unknown"))

    emp_count = observed.get("employee_count")
    emp_known = 1.0 if isinstance(emp_count, (int, float)) and emp_count >= 0 else 0.0
    log_emp = math.log1p(float(emp_count)) if emp_known else 0.0

    return [
        1.0 if not observed.get("has_organisation") else 0.0,
        1.0 if not observed.get("has_contact") else 0.0,
        1.0 if "organisation_industry" in missing_set else 0.0,
        1.0 if "company_size" in missing_set or "company_size_range" in missing_set else 0.0,
        1.0 if "primary_icp_profile" in missing_set else 0.0,
        1.0 if icp_fit == "limited_match" else 0.0,
        1.0 if icp_fit == "mismatch" else 0.0,
        1.0 if identity_conf == "high" else 0.0,
        1.0 if identity_conf == "medium" else 0.0,
        1.0 if completeness == "sufficient" else 0.0,
        1.0 if completeness == "partial" else 0.0,
        1.0 if freshness == "current" else 0.0,
        1.0 if freshness == "aging" else 0.0,
        1.0 if dm_rel == "strong_match" else 0.0,
        1.0 if dm_rel == "partial_match" else 0.0,
        float(derived.get("icp_matched_count", 0) or 0),
        float(derived.get("icp_mismatched_count", 0) or 0),
        float(observed.get("source_observation_count", 0) or 0),
        log_emp,
        emp_known,
    ]


def fit_scaler(vectors: list[list[float]]) -> FeatureScaler:
    """Fit mean/std scaling strictly on the training split."""
    if not vectors:
        return FeatureScaler(means={}, stds={})
    means: dict[int, float] = {}
    stds: dict[int, float] = {}
    n = float(len(vectors))
    for idx in _NUMERIC_INDICES:
        vals = [row[idx] for row in vectors]
        mean = sum(vals) / n
        var = sum((v - mean) ** 2 for v in vals) / n
        std = math.sqrt(var) if var > 1e-12 else 1.0
        means[idx] = mean
        stds[idx] = std
    return FeatureScaler(means=means, stds=stds)


def apply_scaler(
    vectors: list[list[float]],
    scaler: FeatureScaler,
) -> list[list[float]]:
    out: list[list[float]] = []
    for row in vectors:
        scaled = list(row)
        for idx, mean in scaler.means.items():
            std = scaler.stds.get(idx, 1.0) or 1.0
            scaled[idx] = (scaled[idx] - mean) / std
        out.append(scaled)
    return out
