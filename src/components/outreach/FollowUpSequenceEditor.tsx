"use client";

import { useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  formatFollowUpDelay,
  getSuggestedFollowUpTemplates,
} from "@/lib/follow-up-defaults";
import { formatApiError } from "@/lib/display";
import type {
  CampaignMessageFormat,
  CampaignStatus,
  FollowUpSequence,
} from "@/lib/outreach-types";

interface FollowUpSequenceEditorProps {
  campaignId: string;
  campaignStatus: CampaignStatus;
  sequence: FollowUpSequence;
  progressCount: number;
  canManage: boolean;
  onSaved: (sequence: FollowUpSequence) => Promise<void> | void;
  onSuccess: (message: string) => void;
}

interface SequenceStepDraft {
  key: string;
  delaySeconds: string;
  subjectTemplate: string;
  bodyTemplate: string;
  bodyFormat: CampaignMessageFormat;
}

const EDITABLE_STATUSES: CampaignStatus[] = [
  "draft",
  "in_review",
  "approved",
];

function nextKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function stepsFromSequence(
  sequence: FollowUpSequence
): SequenceStepDraft[] {
  return sequence.steps.map((step) => ({
    key: step.id,
    delaySeconds: String(step.delay_seconds),
    subjectTemplate: step.subject_template,
    bodyTemplate: step.body_template,
    bodyFormat: step.body_format,
  }));
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

export default function FollowUpSequenceEditor({
  campaignId,
  campaignStatus,
  sequence,
  progressCount,
  canManage,
  onSaved,
  onSuccess,
}: FollowUpSequenceEditorProps) {
  const { api, workspace } = useWorkspace();
  const [steps, setSteps] = useState<SequenceStepDraft[]>(() =>
    stepsFromSequence(sequence)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSteps(stepsFromSequence(sequence));
  }, [sequence]);

  const editable =
    canManage &&
    EDITABLE_STATUSES.includes(campaignStatus) &&
    progressCount === 0;

  const updateStep = (
    key: string,
    patch: Partial<SequenceStepDraft>
  ) => {
    setSteps((current) =>
      current.map((step) =>
        step.key === key ? { ...step, ...patch } : step
      )
    );
  };

  const addStep = () => {
    if (steps.length >= sequence.max_steps) {
      setError(
        `A follow-up sequence can contain at most ${sequence.max_steps} steps.`
      );
      return;
    }
    setSteps((current) => [
      ...current,
      {
        key: nextKey(),
        delaySeconds: String(sequence.min_delay_seconds),
        subjectTemplate: "",
        bodyTemplate: "",
        bodyFormat: "plain_text",
      },
    ]);
  };

  const applySuggestedSchedule = () => {
    const suggested = getSuggestedFollowUpTemplates({
      maxSteps: sequence.max_steps,
      minDelaySeconds: sequence.min_delay_seconds,
      maxDelaySeconds: sequence.max_delay_seconds,
    });
    if (suggested.length === 0) {
      setError(
        "The proposed schedule is outside the follow-up limits configured for this workspace."
      );
      return;
    }
    setError(null);
    setSteps(
      suggested.map((step) => ({
        key: nextKey(),
        delaySeconds: String(step.delaySeconds),
        subjectTemplate: step.subjectTemplate,
        bodyTemplate: step.bodyTemplate,
        bodyFormat: "plain_text",
      }))
    );
  };

  const suggestedSteps = getSuggestedFollowUpTemplates({
    maxSteps: sequence.max_steps,
    minDelaySeconds: sequence.min_delay_seconds,
    maxDelaySeconds: sequence.max_delay_seconds,
  });

  const moveStep = (index: number, direction: -1 | 1) => {
    setSteps((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const save = async () => {
    if (!workspace || saving || !editable) return;
    const payloadSteps: Array<{
      position: number;
      delay_seconds: number;
      subject_template: string;
      body_template: string;
      body_format: CampaignMessageFormat;
    }> = [];
    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index];
      const delay = Number.parseInt(step.delaySeconds, 10);
      const subject = step.subjectTemplate.trim();
      const body = step.bodyTemplate.trim();
      if (
        !Number.isInteger(delay) ||
        String(delay) !== step.delaySeconds.trim() ||
        delay < sequence.min_delay_seconds ||
        delay > sequence.max_delay_seconds
      ) {
        setError(
          `Step ${index + 1} delay must be a whole number of seconds between ${sequence.min_delay_seconds} and ${sequence.max_delay_seconds}.`
        );
        return;
      }
      if (!subject || !body) {
        setError(
          `Step ${index + 1} requires both a subject and body template.`
        );
        return;
      }
      payloadSteps.push({
        position: index + 1,
        delay_seconds: delay,
        subject_template: subject,
        body_template: body,
        body_format: step.bodyFormat,
      });
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api.put<FollowUpSequence>(
        `/workspaces/${workspace.id}/campaigns/${campaignId}/follow-up-sequence`,
        { steps: payloadSteps }
      );
      setSteps(stepsFromSequence(saved));
      await onSaved(saved);
      onSuccess(
        "Follow-up sequence saved. A changed sequence creates a new campaign revision and invalidates prior approval."
      );
    } catch (saveError) {
      setError(
        formatApiError(saveError, "Unable to save the follow-up sequence.")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-on-surface-variant">
        Clientol sends follow-ups only after the previous email is accepted by
        the email service. Follow-ups stop automatically when a reply, opt-out,
        hard bounce, eligibility problem or manual exclusion is recorded.
        Supported variables: {"{{recipient_name}}"}, {"{{organisation_name}}"},{" "}
        {"{{campaign_name}}"} and {"{{sender_name}}"}. Missing values render
        blank; no personal data is fabricated.
      </p>
      {progressCount > 0 ? (
        <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
          Follow-up progress is already recorded for {progressCount} recipient
          {progressCount === 1 ? "" : "s"}, so this sequence can no longer be
          replaced.
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
        >
          {error}
        </p>
      ) : null}
      {steps.length === 0 ? (
        <p className="rounded-lg border border-dashed border-outline-variant/35 px-3 py-4 text-center text-[11px] text-on-surface-variant">
          No follow-up steps configured. Only the initial message will be sent.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-on-surface">
                  Step {index + 1}
                </p>
                {editable ? (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveStep(index, -1)}
                      disabled={index === 0}
                      className="min-h-8 rounded-lg border border-outline-variant/35 px-2 text-[10px] font-semibold text-on-surface-variant disabled:opacity-40"
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(index, 1)}
                      disabled={index === steps.length - 1}
                      className="min-h-8 rounded-lg border border-outline-variant/35 px-2 text-[10px] font-semibold text-on-surface-variant disabled:opacity-40"
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSteps((current) =>
                          current.filter((item) => item.key !== step.key)
                        )
                      }
                      className="min-h-8 rounded-lg border border-error/25 px-2 text-[10px] font-semibold text-error"
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
              </div>
              {editable ? (
                <div className="mt-2 grid gap-2.5 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <div>
                    <label
                      className={labelClass}
                      htmlFor={`follow-up-delay-${step.key}`}
                    >
                      Delay after prior acceptance (seconds)
                    </label>
                    <input
                      id={`follow-up-delay-${step.key}`}
                      value={step.delaySeconds}
                      onChange={(event) =>
                        updateStep(step.key, {
                          delaySeconds: event.target.value,
                        })
                      }
                      inputMode="numeric"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      className={labelClass}
                      htmlFor={`follow-up-subject-${step.key}`}
                    >
                      Subject template
                    </label>
                    <input
                      id={`follow-up-subject-${step.key}`}
                      value={step.subjectTemplate}
                      onChange={(event) =>
                        updateStep(step.key, {
                          subjectTemplate: event.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      className={labelClass}
                      htmlFor={`follow-up-body-${step.key}`}
                    >
                      Body template
                    </label>
                    <textarea
                      id={`follow-up-body-${step.key}`}
                      value={step.bodyTemplate}
                      onChange={(event) =>
                        updateStep(step.key, {
                          bodyTemplate: event.target.value,
                        })
                      }
                      rows={3}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      className={labelClass}
                      htmlFor={`follow-up-format-${step.key}`}
                    >
                      Format
                    </label>
                    <select
                      id={`follow-up-format-${step.key}`}
                      value={step.bodyFormat}
                      onChange={(event) =>
                        updateStep(step.key, {
                          bodyFormat: event.target
                            .value as CampaignMessageFormat,
                        })
                      }
                      className={inputClass}
                    >
                      <option value="plain_text">Plain text</option>
                      <option value="html">HTML</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="mt-1 space-y-1 text-[11px] text-on-surface-variant">
                  <p>
                    Wait {formatFollowUpDelay(Number(step.delaySeconds) || 0)} after the
                    previous email is accepted · {step.bodyFormat}
                  </p>
                  <p className="font-semibold text-on-surface">
                    Subject: {step.subjectTemplate}
                  </p>
                  <p className="whitespace-pre-wrap">{step.bodyTemplate}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {editable ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addStep}
              disabled={steps.length >= sequence.max_steps}
              className="min-h-10 rounded-lg border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface-variant disabled:opacity-40"
            >
              Add follow-up step
            </button>
            {suggestedSteps.length > 0 ? (
              <button
                type="button"
                onClick={applySuggestedSchedule}
                className="min-h-10 rounded-lg border border-primary/30 bg-primary-fixed/30 px-3 text-[11px] font-bold text-primary"
              >
                Use suggested {suggestedSteps.length + 1}-email schedule (Day 1,
                {suggestedSteps
                  .map((step) => ` Day ${1 + step.delaySeconds / 86_400}`)
                  .join(",")})
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save follow-up sequence"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
