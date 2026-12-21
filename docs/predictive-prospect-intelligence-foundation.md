# Predictive Prospect Intelligence Foundation (Batches 1.6.3 – 1.6.4)

This document covers the point-in-time feature snapshot, model registry, Stage 0 Readiness & Fit Baseline (Batch 1.6.3), and the offline training, calibration, and evaluation pipeline (Batch 1.6.4).

---

## 1. Feature Definitions (`prospect_feature_snapshots`)

Snapshots separate **observed facts** from **derived assessments** and **missingness**:

- **`observed_features`** (no raw PII such as names, emails, or phone numbers):
  - `has_organisation`, `has_contact`, `has_current_employment`
  - `organisation_country`, `organisation_industry`, `organisation_type`
  - `company_size_range`, `employee_count`, `legal_entity_status`
  - `has_registered_identity`, `has_domain`
  - `contact_seniority`, `contact_department`
  - `buying_intent_status` (strictly `"unknown"` unless an approved buying-intent source is connected)
  - `prior_opportunity_recorded` (only human-confirmed opportunities created at or before `snapshot_at`)
  - `source_observation_count`
- **`derived_features`**:
  - Reuses `app.services.assessment.assess_lead()` (`icp_fit`, `icp_matched_count`, `icp_mismatched_count`, `icp_unknown_count`, `icp_unsupported_count`, `identity_confidence`, `evidence_completeness`, `source_freshness`, `recommendation`)
  - `decision_maker_relevance` (`strong_match`, `partial_match`, `mismatch`, `unknown`, `not_configured`)
- **`missing_features`**: Explicit list of missing/unknown fields instead of inventing defaults.
- **`provenance_references` & `source_observation_timestamps`**: Preserves source metadata, licence status, confidence, and retrieval timestamps.

## 2. Stage 0 Readiness / Fit Baseline Methodology

- **Model:** `stage0_readiness_fit_baseline` v`1.0.0` (`model_type = deterministic_baseline`, `status = baseline`).
- **Not a conversion probability:** `probability` is strictly `NULL` (`ck_prospect_predictions_baseline_must_not_claim_probability`).
- **Score (`0.00`–`100.00`):** Deterministic sum of ICP Fit (35), Evidence Confidence (25), Data Completeness (20), Source Freshness (10), and Decision-Maker Relevance (10).

## 3. Prediction Target & Outcome Labels (Batch 1.6.4)

- **Target:** *"Probability that a prospect becomes a human-confirmed qualified opportunity within 90 days of the prediction's scoring timestamp (`snapshot_at`)."*
- **Positive (`1`):** A non-disqualified `Opportunity` linked to the same `(workspace_id, workspace_lead_id)` has human-confirmed `qualified_at` in `(snapshot_at, min(snapshot_at + 90 days, observation_cutoff)]`.
- **Negative (`0`):** The full 90-day observation window has elapsed (`snapshot_at + 90 days <= observation_cutoff`), valid baseline entity coverage exists, and no qualifying opportunity occurred in the window.
- **Unknown / Right-Censored (`None`, excluded from supervised training):**
  - The 90-day window has not elapsed (`snapshot_at + 90 days > observation_cutoff`), OR
  - Entity coverage is insufficient (`has_organisation == False` and `source_observation_count == 0`), OR
  - A qualifying opportunity already existed at or before `snapshot_at` (`already_qualified_before_snapshot` — excluded to prevent outcome leakage).
- **Edge Cases:**
  - *Disqualified opportunities* never count as positive outcomes.
  - *Multiple / reopened opportunities* for the same lead resolve to the earliest non-disqualified `qualified_at` within `(snapshot_at, snapshot_at + 90 days]`.
  - *Repeated snapshots & duplicate leads:* `build_dataset_from_records()` deduplicates to the earliest eligible snapshot per `workspace_lead_id` and groups all records by `(workspace_id, organisation_id or workspace_lead_id)` so related contacts/leads at the same organisation never split across train/validation/test.

## 4. Temporal Splitting & Leakage Prevention

- `temporal_split()` sorts entity groups chronologically by their earliest `snapshot_at` and partitions into **60% train / 20% validation / 20% test** by group.
- **Overlap Purging:** By default (`purge_overlap_days = 90`), validation snapshots within 90 days after `max(train.snapshot_at)` and test snapshots within 90 days after `max(val.snapshot_at)` are purged so 90-day outcome windows never overlap across split boundaries.
- **Scaler Isolation:** Numeric standardization (`fit_scaler`) is fitted strictly on the training split and applied to validation/test.

## 5. Minimum Training Requirements, Calibration & Evaluation

- **Multi-Dimensional Readiness Gate (`assess_dataset_readiness`):**
  - Total labelled examples $\ge 100$
  - Positive outcomes $\ge 20$ and negative outcomes $\ge 20$
  - Temporal span $\ge 90$ days
  - Distinct entity groups $\ge 50$
  - Minority class rate $\ge 2\%$
- **Model:** Pure-Python L2-regularised Logistic Regression (`fit_logistic_regression`) over 20 approved non-PII features (`FEATURE_VECTOR_NAMES`) with deterministic seed (`seed=42`).
- **Calibration (`fit_platt_calibration`):** Platt sigmoid calibration fitted strictly on the validation split (`min_samples >= 30`, `>= 5` positives and `>= 5` negatives). If inadequate, `status = "uncalibrated"` is recorded and raw scores are not claimed as calibrated probabilities.
- **Evaluation (`evaluate_predictions`):** PR-AUC, Precision@K (`k=5, 10, 25`), Brier score, 5-bin Expected Calibration Error (ECE), class counts, and explicit limitations when a split is small or single-class.
- **Activation Criteria:** A trained model is persisted as `draft` or `validated` (only if calibrated, PR-AUC is defined, and Brier $\le 0.25$). **Models are never auto-activated** (`activated_at = None`) and never automatically replace the Stage 0 baseline.

## 6. Data Governance, Workspace Isolation & Handover

- **Workspace Isolation:** `load_workspace_dataset()` and `build_dataset_from_records()` enforce single-workspace isolation (`cross_workspace_approved=False` by default).
- **Artifact Storage:** Model JSON artifacts are written to `backend/artifacts/models/` (gitignored) so binaries/datasets are never committed.
- **CLI Runner:** `python -m app.ml.cli --workspace-id <UUID> [--dry-run] [--artifact-dir artifacts/models]`
- **Known Limitations & Deferred DB Checks:** Live PostgreSQL execution of migrations `0014`/`0015` and DB integration tests remains deferred until valid `TEST_DATABASE_URL` credentials for `clientol_test` are supplied.
