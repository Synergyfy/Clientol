from __future__ import annotations

import json
import math
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.ml.dataset import (
    DatasetBuildResult,
    DatasetExample,
    PREDICTION_HORIZON_DAYS,
    SUPPORTED_FEATURE_SCHEMA_VERSION,
    temporal_split,
)
from app.ml.features import (
    FEATURE_VECTOR_NAMES,
    FeatureScaler,
    apply_scaler,
    fit_scaler,
)
from app.models.enums import (
    AuditEventType,
    PredictiveModelStatus,
    PredictiveModelType,
)
from app.models.prediction import PredictiveModelVersion
from app.services.audit import record_audit_event


def _sigmoid(z: float) -> float:
    if z >= 0:
        exp_neg = math.exp(-min(z, 60.0))
        return 1.0 / (1.0 + exp_neg)
    exp_pos = math.exp(max(z, -60.0))
    return exp_pos / (1.0 + exp_pos)


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


@dataclass(frozen=True)
class LogisticRegressionModel:
    weights: list[float]
    bias: float
    scaler: FeatureScaler
    l2_lambda: float
    learning_rate: float
    iterations: int
    seed: int

    def predict_logits(self, raw_vectors: list[list[float]]) -> list[float]:
        scaled = apply_scaler(raw_vectors, self.scaler)
        return [_dot(self.weights, row) + self.bias for row in scaled]

    def predict_raw_probabilities(self, raw_vectors: list[list[float]]) -> list[float]:
        return [_sigmoid(z) for z in self.predict_logits(raw_vectors)]


@dataclass(frozen=True)
class PlattCalibrator:
    a: float
    b: float
    status: str  # "calibrated" | "uncalibrated"
    reason: str
    sample_size: int
    positive_count: int
    negative_count: int

    def calibrate(self, logits: list[float]) -> list[float]:
        if self.status != "calibrated":
            return [_sigmoid(z) for z in logits]
        return [_sigmoid(self.a * z + self.b) for z in logits]

    def to_dict(self) -> dict[str, Any]:
        return {
            "method": "platt_sigmoid",
            "a": self.a,
            "b": self.b,
            "status": self.status,
            "reason": self.reason,
            "sample_size": self.sample_size,
            "positive_count": self.positive_count,
            "negative_count": self.negative_count,
        }


def fit_logistic_regression(
    train_examples: list[DatasetExample],
    *,
    l2_lambda: float = 1.0,
    learning_rate: float = 0.1,
    iterations: int = 300,
    seed: int = 42,
) -> LogisticRegressionModel:
    """Fit an interpretable L2-regularised Logistic Regression model."""
    if not train_examples:
        raise ValueError("Cannot fit Logistic Regression on empty training data.")
    positives = sum(1 for e in train_examples if e.label == 1)
    negatives = sum(1 for e in train_examples if e.label == 0)
    if positives == 0 or negatives == 0:
        raise ValueError("Training split must contain both positive and negative outcomes.")

    raw_x = [e.features for e in train_examples]
    y = [float(e.label) for e in train_examples]
    scaler = fit_scaler(raw_x)
    x = apply_scaler(raw_x, scaler)

    n = float(len(x))
    n_features = len(x[0])
    weights = [0.0] * n_features
    bias = math.log(positives / negatives)  # calibrated log-odds prior init

    for _ in range(iterations):
        grad_w = [0.0] * n_features
        grad_b = 0.0
        for row, yi in zip(x, y):
            p = _sigmoid(_dot(weights, row) + bias)
            err = p - yi
            grad_b += err
            for j in range(n_features):
                grad_w[j] += err * row[j]

        bias -= learning_rate * (grad_b / n)
        for j in range(n_features):
            reg = (l2_lambda / n) * weights[j]
            weights[j] -= learning_rate * ((grad_w[j] / n) + reg)

    return LogisticRegressionModel(
        weights=weights,
        bias=bias,
        scaler=scaler,
        l2_lambda=l2_lambda,
        learning_rate=learning_rate,
        iterations=iterations,
        seed=seed,
    )


def fit_platt_calibration(
    logits_val: list[float],
    y_val: list[int],
    *,
    min_samples: int = 30,
    min_per_class: int = 5,
) -> PlattCalibrator:
    """Fit Platt/sigmoid calibration on validation logits only."""
    n = len(logits_val)
    pos = sum(1 for y in y_val if y == 1)
    neg = sum(1 for y in y_val if y == 0)

    if n < min_samples or pos < min_per_class or neg < min_per_class:
        return PlattCalibrator(
            a=1.0,
            b=0.0,
            status="uncalibrated",
            reason=(
                f"Validation sample inadequate for calibration (n={n}, pos={pos}, neg={neg}; "
                f"requires n>={min_samples}, pos>={min_per_class}, neg>={min_per_class})."
            ),
            sample_size=n,
            positive_count=pos,
            negative_count=neg,
        )

    a = 1.0
    b = 0.0
    lr = 0.05
    nf = float(n)
    for _ in range(200):
        grad_a = 0.0
        grad_b = 0.0
        for z, y in zip(logits_val, y_val):
            p = _sigmoid(a * z + b)
            err = p - float(y)
            grad_a += err * z
            grad_b += err
        a -= lr * ((grad_a / nf) + 0.01 * (a - 1.0))
        b -= lr * (grad_b / nf)

    return PlattCalibrator(
        a=a,
        b=b,
        status="calibrated",
        reason="Platt sigmoid calibration fitted on validation split.",
        sample_size=n,
        positive_count=pos,
        negative_count=neg,
    )


def compute_pr_auc(y_true: list[int], y_prob: list[float]) -> float | None:
    """Compute step-wise Average Precision (PR-AUC). Returns None if single-class."""
    total_pos = sum(1 for y in y_true if y == 1)
    total_neg = sum(1 for y in y_true if y == 0)
    if total_pos == 0 or total_neg == 0:
        return None

    paired = sorted(zip(y_prob, y_true), key=lambda x: x[0], reverse=True)
    tp = 0
    fp = 0
    ap = 0.0
    for _, label in paired:
        if label == 1:
            tp += 1
            precision = tp / (tp + fp)
            ap += precision / total_pos
        else:
            fp += 1
    return round(ap, 4)


def compute_precision_at_k(
    y_true: list[int],
    y_prob: list[float],
    k: int,
) -> float | None:
    if not y_true or k <= 0:
        return None
    effective_k = min(k, len(y_true))
    paired = sorted(zip(y_prob, y_true), key=lambda x: x[0], reverse=True)[:effective_k]
    return round(sum(label for _, label in paired) / effective_k, 4)


def compute_brier_score(y_true: list[int], y_prob: list[float]) -> float | None:
    if not y_true:
        return None
    return round(
        sum((p - float(y)) ** 2 for y, p in zip(y_true, y_prob)) / len(y_true),
        4,
    )


def evaluate_predictions(
    examples: list[DatasetExample],
    y_prob: list[float],
    *,
    k_values: tuple[int, ...] = (5, 10, 25),
) -> dict[str, Any]:
    y_true = [e.label for e in examples]
    total = len(y_true)
    pos = sum(1 for y in y_true if y == 1)
    neg = sum(1 for y in y_true if y == 0)

    pr_auc = compute_pr_auc(y_true, y_prob)
    brier = compute_brier_score(y_true, y_prob)
    precision_at_k = {
        f"p_at_{k}": compute_precision_at_k(y_true, y_prob, k)
        for k in k_values
        if total >= k
    }

    # 5-bin reliability / calibration assessment
    bins: list[dict[str, Any]] = []
    ece = 0.0
    if total > 0:
        for b_idx in range(5):
            lo = b_idx * 0.2
            hi = (b_idx + 1) * 0.2
            in_bin = [
                (p, y)
                for p, y in zip(y_prob, y_true)
                if (lo <= p < hi) or (b_idx == 4 and p == 1.0)
            ]
            if in_bin:
                avg_p = sum(p for p, _ in in_bin) / len(in_bin)
                obs_rate = sum(y for _, y in in_bin) / len(in_bin)
                ece += (len(in_bin) / total) * abs(avg_p - obs_rate)
                bins.append(
                    {
                        "bin": f"{lo:.1f}-{hi:.1f}",
                        "count": len(in_bin),
                        "mean_predicted": round(avg_p, 4),
                        "observed_rate": round(obs_rate, 4),
                    }
                )

    limitations: list[str] = []
    if pr_auc is None:
        limitations.append("PR-AUC unavailable because evaluation split lacks both classes.")
    if total < 30:
        limitations.append("Small evaluation sample size (< 30) limits metric stability.")

    return {
        "sample_count": total,
        "positive_count": pos,
        "negative_count": neg,
        "positive_rate": round(pos / total, 4) if total else 0.0,
        "pr_auc": pr_auc,
        "brier_score": brier,
        "expected_calibration_error": round(ece, 4) if total else None,
        "precision_at_k": precision_at_k,
        "calibration_bins": bins,
        "limitations": limitations,
    }


def run_offline_training_pipeline(
    dataset: DatasetBuildResult,
    *,
    model_name: str = "opportunity_likelihood_logreg",
    version_identifier: str | None = None,
    artifact_dir: Path | None = None,
    l2_lambda: float = 1.0,
    seed: int = 42,
) -> dict[str, Any]:
    """Execute end-to-end offline training, calibration, evaluation & artifact export.

    Never marks a model active automatically, and refuses to train if minimum
    dataset readiness requirements are not satisfied.
    """
    if not dataset.readiness.ready:
        return {
            "status": "insufficient_data",
            "eligible_for_activation": False,
            "activation_reason": "Dataset did not meet minimum readiness requirements.",
            "readiness": {
                "ready": False,
                "reasons": dataset.readiness.reasons,
                "stats": dataset.readiness.stats,
            },
            "manifest": dataset.manifest,
        }

    splits = temporal_split(dataset.examples, purge_overlap_days=PREDICTION_HORIZON_DAYS)
    if (
        sum(1 for e in splits.train if e.label == 1) < 5
        or sum(1 for e in splits.train if e.label == 0) < 5
        or len(splits.validation) < 10
        or len(splits.test) < 10
    ):
        return {
            "status": "insufficient_split_coverage",
            "eligible_for_activation": False,
            "activation_reason": "Temporal split after overlap purge lacked adequate train/val/test samples.",
            "split_metadata": splits.split_metadata,
            "manifest": dataset.manifest,
        }

    model = fit_logistic_regression(
        splits.train,
        l2_lambda=l2_lambda,
        seed=seed,
    )
    val_logits = model.predict_logits([e.features for e in splits.validation])
    calibrator = fit_platt_calibration(
        val_logits,
        [e.label for e in splits.validation],
    )

    test_logits = model.predict_logits([e.features for e in splits.test])
    test_probs = calibrator.calibrate(test_logits)
    test_eval = evaluate_predictions(splits.test, test_probs)

    val_probs = calibrator.calibrate(val_logits)
    val_eval = evaluate_predictions(splits.validation, val_probs)

    eligible = (
        calibrator.status == "calibrated"
        and test_eval["pr_auc"] is not None
        and test_eval["brier_score"] is not None
        and test_eval["brier_score"] <= 0.25
    )
    activation_reason = (
        "Passed readiness, calibration, and held-out evaluation thresholds (requires manual approval to activate)."
        if eligible
        else "Model remains in draft status: calibration or evaluation thresholds not met."
    )

    version_id = version_identifier or datetime.now(timezone.utc).strftime("v%Y%m%d%H%M%S")
    artifact_ref: str | None = None

    artifact_payload = {
        "model_name": model_name,
        "version_identifier": version_id,
        "model_type": PredictiveModelType.LOGISTIC_REGRESSION.value,
        "prediction_target": "qualified_opportunity_within_90d",
        "prediction_horizon_days": PREDICTION_HORIZON_DAYS,
        "feature_schema_version": SUPPORTED_FEATURE_SCHEMA_VERSION,
        "feature_names": list(FEATURE_VECTOR_NAMES),
        "weights": model.weights,
        "bias": model.bias,
        "scaler": model.scaler.to_dict(),
        "hyperparameters": {
            "l2_lambda": l2_lambda,
            "learning_rate": model.learning_rate,
            "iterations": model.iterations,
            "seed": seed,
        },
        "calibration": calibrator.to_dict(),
        "dataset_manifest": dataset.manifest,
        "split_metadata": splits.split_metadata,
        "validation_metrics": val_eval,
        "test_metrics": test_eval,
        "eligible_for_activation": eligible,
        "activation_reason": activation_reason,
    }

    if artifact_dir is not None:
        artifact_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = artifact_dir / f"{model_name}_{version_id}.json"
        artifact_path.write_text(json.dumps(artifact_payload, indent=2), encoding="utf-8")
        artifact_ref = str(artifact_path)

    return {
        "status": "trained",
        "model_name": model_name,
        "version_identifier": version_id,
        "eligible_for_activation": eligible,
        "activation_reason": activation_reason,
        "artifact_ref": artifact_ref,
        "validation_metrics": val_eval,
        "test_metrics": test_eval,
        "calibration": calibrator.to_dict(),
        "split_metadata": splits.split_metadata,
        "manifest": dataset.manifest,
        "artifact_payload": artifact_payload,
    }


def persist_trained_model_version(
    db: Session,
    *,
    training_result: dict[str, Any],
    actor_user_id: uuid.UUID | None = None,
) -> PredictiveModelVersion:
    """Persist a trained model version into PredictiveModelVersion (never auto-active)."""
    if training_result.get("status") != "trained":
        raise ValueError("Cannot persist model version when training did not complete.")

    eligible = bool(training_result["eligible_for_activation"])
    model_status = (
        PredictiveModelStatus.VALIDATED
        if eligible
        else PredictiveModelStatus.DRAFT
    )

    version = PredictiveModelVersion(
        model_name=training_result["model_name"],
        version_identifier=training_result["version_identifier"],
        model_type=PredictiveModelType.LOGISTIC_REGRESSION,
        prediction_target="qualified_opportunity_within_90d",
        prediction_horizon_days=PREDICTION_HORIZON_DAYS,
        feature_schema_version=SUPPORTED_FEATURE_SCHEMA_VERSION,
        status=model_status,
        training_dataset_metadata={
            "manifest": training_result["manifest"],
            "split_metadata": training_result["split_metadata"],
            "artifact_ref": training_result.get("artifact_ref"),
        },
        evaluation_metadata={
            "validation_metrics": training_result["validation_metrics"],
            "test_metrics": training_result["test_metrics"],
            "eligible_for_activation": eligible,
            "activation_reason": training_result["activation_reason"],
        },
        calibration_metadata=training_result["calibration"],
        activated_at=None,  # Never auto-activate
    )
    db.add(version)
    db.flush()
    record_audit_event(
        db,
        AuditEventType.PREDICTIVE_MODEL_REGISTERED,
        actor_user_id=actor_user_id,
        workspace_id=None,
        target_type="predictive_model_version",
        target_id=str(version.id),
        event_data={
            "model_name": version.model_name,
            "version_identifier": version.version_identifier,
            "status": version.status.value,
            "eligible_for_activation": eligible,
        },
    )
    db.commit()
    db.refresh(version)
    return version
