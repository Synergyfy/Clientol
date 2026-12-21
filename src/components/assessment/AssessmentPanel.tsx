"use client";

import {
  type AssessmentCriterion,
  type IcpAssessment,
  criterionTone,
  fitLabel,
  fitTone,
  recommendationLabel,
} from "@/lib/assessment-types";

interface AssessmentPanelProps {
  assessment: IcpAssessment;
  onCopyCriteria?: (criteria: AssessmentCriterion[]) => void;
  compact?: boolean;
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className={`rounded-lg px-2.5 py-1.5 ${tone}`}>
      <p className="text-[9px] font-bold uppercase tracking-wider opacity-80">
        {label}
      </p>
      <p className="text-sm font-extrabold">{value}</p>
    </div>
  );
}

export default function AssessmentPanel({
  assessment,
  onCopyCriteria,
  compact = false,
}: AssessmentPanelProps) {
  const criteria = assessment.criteria;

  return (
    <section className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold text-on-surface">
            Automated ICP assessment
          </p>
          <p className="text-[10px] text-on-surface-variant">
            {assessment.icp_name
              ? `Based on ${assessment.icp_name}`
              : "No primary ICP is configured"}{" "}
            · not a qualification decision
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${fitTone(assessment.icp_fit)}`}
        >
          {fitLabel(assessment.icp_fit)}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-4 gap-1.5">
        <Stat
          label="Match"
          value={assessment.matched_count}
          tone="bg-secondary-container/60 text-on-secondary-container"
        />
        <Stat
          label="Mismatch"
          value={assessment.mismatched_count}
          tone="bg-error-container/30 text-error"
        />
        <Stat
          label="Unknown"
          value={assessment.unknown_count}
          tone="bg-tertiary-container/30 text-on-tertiary-container"
        />
        <Stat
          label="Unsupported"
          value={assessment.unsupported_count}
          tone="bg-surface-container-high text-on-surface-variant"
        />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-on-surface-variant sm:grid-cols-3">
        <span>
          <strong className="text-on-surface">Identity:</strong>{" "}
          {assessment.identity_confidence}
        </span>
        <span>
          <strong className="text-on-surface">Evidence:</strong>{" "}
          {assessment.evidence_completeness}
        </span>
        <span>
          <strong className="text-on-surface">Freshness:</strong>{" "}
          {assessment.source_freshness}
        </span>
        <span className="sm:col-span-2">
          <strong className="text-on-surface">Buying intent:</strong> unknown
        </span>
        <span>
          <strong className="text-on-surface">Assessed:</strong>{" "}
          {new Date(assessment.assessed_at).toLocaleDateString()}
        </span>
      </div>

      <p className="mt-2 rounded-lg bg-surface-container-lowest px-2.5 py-1.5 text-[10px] text-on-surface-variant">
        <strong className="text-on-surface">Next review:</strong>{" "}
        {recommendationLabel(assessment.recommendation)} —{" "}
        {assessment.recommendation_reason}
      </p>

      {!compact && (
        <p className="mt-1.5 text-[10px] text-on-surface-variant">
          {assessment.summary}
        </p>
      )}

      {assessment.buying_intent === "unknown" && (
        <p className="mt-1 text-[10px] text-on-surface-variant">
          {assessment.buying_intent_reason}
        </p>
      )}

      <details className="mt-2 rounded-lg border border-outline-variant/25 bg-surface-container-lowest px-2.5 py-2">
        <summary className="cursor-pointer text-[10px] font-bold text-on-surface">
          Why this assessment? ({criteria.length} criteria)
        </summary>
        <ul className="mt-2 space-y-2">
          {criteria.map((criterion) => (
            <li
              key={criterion.key}
              className="rounded-lg border border-outline-variant/20 bg-surface-container-low p-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-1.5">
                <p className="text-[10px] font-bold text-on-surface">
                  {criterion.label}
                </p>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${criterionTone(criterion.status)}`}
                >
                  {criterion.status}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-1 gap-x-3 gap-y-0.5 text-[10px] text-on-surface-variant sm:grid-cols-2">
                <span>
                  <strong className="text-on-surface">Expected:</strong>{" "}
                  {criterion.expected ?? "Not configured"}
                </span>
                <span>
                  <strong className="text-on-surface">Observed:</strong>{" "}
                  {criterion.observed ?? "Not available"}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-on-surface-variant">
                {criterion.explanation}
              </p>
              {criterion.evidence && (
                <p className="mt-1 text-[9px] text-on-surface-variant">
                  Evidence: {criterion.evidence.source_name ?? "Source"} ·{" "}
                  {criterion.evidence.source_record_id ?? "No record ID"} ·{" "}
                  {criterion.evidence.confidence} confidence
                </p>
              )}
              {!criterion.evidence_backed && criterion.status === "match" && (
                <p className="mt-1 text-[9px] text-tertiary">
                  This value is not backed by a source observation.
                </p>
              )}
            </li>
          ))}
        </ul>
        {onCopyCriteria && criteria.length > 0 && (
          <button
            type="button"
            onClick={() => onCopyCriteria(criteria)}
            className="mt-2 h-7 rounded-lg border border-primary/30 bg-primary-fixed/30 px-2.5 text-[10px] font-semibold text-primary"
          >
            Copy assessment criteria into decision
          </button>
        )}
      </details>
    </section>
  );
}
