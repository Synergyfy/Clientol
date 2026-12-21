export interface BaselineComponent {
  key: string;
  label: string;
  status: string;
  points: number;
  max_points: number;
  explanation: string;
}

export interface ProspectPrediction {
  id: string;
  workspace_id: string;
  prospect_feature_snapshot_id: string;
  workspace_lead_id: string;
  model_version_id: string;
  prediction_type: "readiness_fit_baseline" | "opportunity_likelihood";
  score_value: string | null;
  probability: string | null;
  score_label: string;
  confidence_level: string;
  uncertainty_reason: string;
  explanation: {
    methodology?: string;
    components?: BaselineComponent[];
    missing_features?: string[];
    outreach_eligibility_note?: string;
  };
  supporting_feature_references: string[];
  status: "generated" | "superseded" | "failed";
  predicted_at: string;
  created_at: string;
}

export interface ProspectFeatureSnapshot {
  id: string;
  workspace_id: string;
  workspace_lead_id: string;
  organisation_id: string | null;
  contact_id: string | null;
  snapshot_at: string;
  feature_schema_version: string;
  feature_extraction_version: string;
  status: "created" | "partial" | "failed";
  observed_features: Record<string, unknown>;
  derived_features: Record<string, unknown>;
  missing_features: string[];
  provenance_references: Array<{
    entity_type: string;
    source_name: string;
    source_type: string;
    confidence: string;
    retrieved_at: string | null;
  }>;
  freshness_status: string;
  historical_reconstruction_note: string;
  created_at: string;
}

export interface PredictiveModelVersion {
  id: string;
  model_name: string;
  version_identifier: string;
  model_type: "deterministic_baseline" | "logistic_regression";
  prediction_target: string;
  prediction_horizon_days: number | null;
  feature_schema_version: string;
  status: "draft" | "baseline" | "validated" | "active" | "retired";
  created_at: string;
}
