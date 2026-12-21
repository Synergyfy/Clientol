"use client";

import { useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import {
  canGeneratePredictions,
  canReadPredictions,
} from "@/lib/permissions";
import type {
  PredictiveModelVersion,
  ProspectFeatureSnapshot,
  ProspectPrediction,
} from "@/lib/prediction-types";

interface ReadinessBaselineCardProps {
  leadId: string;
}

export default function ReadinessBaselineCard({
  leadId,
}: ReadinessBaselineCardProps) {
  const { api, workspace } = useWorkspace();
  const role = workspace?.role;
  const canRead = canReadPredictions(role);
  const canGenerate = canGeneratePredictions(role);

  const [prediction, setPrediction] = useState<ProspectPrediction | null>(null);
  const [snapshot, setSnapshot] = useState<ProspectFeatureSnapshot | null>(null);
  const [modelVersion, setModelVersion] = useState<PredictiveModelVersion | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace || !canRead) return;
    let cancelled = false;
    Promise.all([
      api.get<ProspectPrediction[]>(
        `/workspaces/${workspace.id}/leads/${leadId}/predictions?limit=5`
      ),
      api.get<ProspectFeatureSnapshot[]>(
        `/workspaces/${workspace.id}/leads/${leadId}/feature-snapshots?limit=5`
      ),
      api.get<PredictiveModelVersion[]>(
        `/workspaces/${workspace.id}/predictive-models`
      ),
    ])
      .then(([preds, snaps, models]) => {
        if (cancelled) return;
        const predList = Array.isArray(preds) ? preds : [];
        const snapList = Array.isArray(snaps) ? snaps : [];
        const modelList = Array.isArray(models) ? models : [];
        const active =
          predList.find((p) => p.status === "generated") ?? predList[0] ?? null;
        setPrediction(active);
        const linkedSnap = active
          ? snapList.find((s) => s.id === active.prospect_feature_snapshot_id) ??
            snapList[0] ??
            null
          : snapList[0] ?? null;
        setSnapshot(linkedSnap);
        const linkedModel = active
          ? modelList.find((m) => m.id === active.model_version_id) ??
            modelList[0] ??
            null
          : modelList[0] ?? null;
        setModelVersion(linkedModel);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(formatApiError(err, "Unable to load readiness baseline."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, canRead, leadId, workspace]);

  if (!workspace || !canRead) {
    return null;
  }

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const created = await api.post<ProspectPrediction>(
        `/workspaces/${workspace.id}/leads/${leadId}/baseline-predictions`,
        {}
      );
      setPrediction(created);
      const [snaps, models] = await Promise.all([
        api.get<ProspectFeatureSnapshot[]>(
          `/workspaces/${workspace.id}/leads/${leadId}/feature-snapshots?limit=5`
        ),
        api.get<PredictiveModelVersion[]>(
          `/workspaces/${workspace.id}/predictive-models`
        ),
      ]);
      setSnapshot(
        snaps.find((s) => s.id === created.prospect_feature_snapshot_id) ??
          snaps[0] ??
          null
      );
      setModelVersion(
        models.find((m) => m.id === created.model_version_id) ??
          models[0] ??
          null
      );
    } catch (err) {
      setError(formatApiError(err, "Unable to generate readiness baseline."));
    } finally {
      setGenerating(false);
    }
  };

  const components = prediction?.explanation.components ?? [];
  const missingFeatures =
    prediction?.explanation.missing_features ?? snapshot?.missing_features ?? [];

  return (
    <section className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold text-on-surface">
            Stage 0 Readiness &amp; Fit Baseline
          </p>
          <p className="text-[10px] text-on-surface-variant">
            Deterministic evidence index · not a conversion probability or outreach permission
          </p>
        </div>

        {canGenerate && (
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="h-7 rounded-lg bg-primary px-2.5 text-[10px] font-semibold text-on-primary hover:bg-primary-container disabled:opacity-50 cursor-pointer"
          >
            {generating
              ? "Snapshotting…"
              : prediction
              ? "Refresh Snapshot"
              : "Generate Baseline"}
          </button>
        )}
      </div>

      {error && <p className="text-[10px] text-error">{error}</p>}
      {loading && (
        <p className="text-[10px] text-on-surface-variant">
          Loading baseline snapshot…
        </p>
      )}

      {!loading && !prediction && (
        <p className="text-[10px] text-on-surface-variant">
          No point-in-time snapshot generated yet. Capture a snapshot to compute the deterministic readiness &amp; fit baseline.
        </p>
      )}

      {prediction && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-lowest p-2.5 border border-outline-variant/20">
            <div>
              <span className="text-base font-extrabold text-on-surface">
                {prediction.score_value ?? "—"} / 100
              </span>
              <span className="ml-2 rounded-full bg-primary-fixed px-2 py-0.5 text-[10px] font-bold text-on-primary-fixed-variant">
                {prediction.score_label}
              </span>
            </div>
            <div className="text-right text-[10px] text-on-surface-variant">
              <p>
                Confidence:{" "}
                <strong className="text-on-surface capitalize">
                  {prediction.confidence_level}
                </strong>
              </p>
              <p>
                Freshness:{" "}
                <strong className="text-on-surface capitalize">
                  {snapshot?.freshness_status ?? "unknown"}
                </strong>
              </p>
            </div>
          </div>

          {components.length > 0 && (
            <div className="space-y-1.5">
              {components.map((comp) => (
                <div
                  key={comp.key}
                  className="rounded-lg bg-surface-container-lowest px-2.5 py-1.5 border border-outline-variant/15 text-[10px]"
                >
                  <div className="flex items-center justify-between font-semibold text-on-surface">
                    <span>{comp.label}</span>
                    <span>
                      {comp.points} / {comp.max_points} pts
                    </span>
                  </div>
                  <p className="text-on-surface-variant mt-0.5">
                    {comp.explanation}
                  </p>
                </div>
              ))}
            </div>
          )}

          {missingFeatures.length > 0 && (
            <div className="rounded-lg bg-surface-container-lowest px-2.5 py-2 border border-outline-variant/15 text-[10px]">
              <p className="font-bold text-on-surface">
                Missing / unavailable information ({missingFeatures.length})
              </p>
              <p className="text-on-surface-variant mt-0.5">
                {missingFeatures.join(", ")}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-outline pt-1 border-t border-outline-variant/15">
            <span>
              Model: {modelVersion?.model_name ?? "stage0_readiness_fit_baseline"} v
              {modelVersion?.version_identifier ?? "1.0.0"} (schema{" "}
              {snapshot?.feature_schema_version ?? "1.0.0"})
            </span>
            <span>
              Scored {new Date(prediction.predicted_at).toLocaleString()}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
