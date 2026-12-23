"use client";

import { useEffect, useId, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  WORKFLOW_ACTION_DESCRIPTIONS,
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_TRIGGER_LABELS,
  conditionSummary,
  stepConfigSummary,
  workflowTriggerDescription,
} from "@/lib/automation-display";
import type { ICP } from "@/lib/business-types";
import { formatApiError } from "@/lib/display";
import type { Campaign } from "@/lib/outreach-types";
import type {
  Workflow,
  WorkflowTemplate,
  WorkflowTriggerType,
} from "@/lib/workflow-types";

interface CreateAutomationDialogProps {
  templates: WorkflowTemplate[];
  campaigns: Campaign[];
  icps: ICP[];
  initialTemplateKey?: string | null;
  onClose: () => void;
  onCreated: (workflow: Workflow) => void;
}

type Step = "preset" | "configure" | "review";

const inputClass =
  "mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface outline-hidden focus:border-primary";
const labelClass =
  "block text-[11px] font-semibold text-on-surface-variant";

export default function CreateAutomationDialog({
  templates,
  campaigns,
  icps,
  initialTemplateKey,
  onClose,
  onCreated,
}: CreateAutomationDialogProps) {
  const { api, workspace } = useWorkspace();
  const titleId = useId();
  const initialTemplate =
    templates.find((template) => template.key === initialTemplateKey) ??
    templates[0] ??
    null;
  const [step, setStep] = useState<Step>("preset");
  const [templateKey, setTemplateKey] = useState(initialTemplate?.key ?? "");
  const [name, setName] = useState(initialTemplate?.name ?? "");
  const [description, setDescription] = useState(
    initialTemplate?.description ?? ""
  );
  const [triggerType, setTriggerType] = useState<WorkflowTriggerType>(
    initialTemplate?.trigger_type ?? "manual"
  );
  const [campaignId, setCampaignId] = useState("");
  const [icpId, setIcpId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedTemplate =
    templates.find((template) => template.key === templateKey) ?? null;

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose, submitting]);

  const chooseTemplate = (template: WorkflowTemplate) => {
    setTemplateKey(template.key);
    setName(template.name);
    setDescription(template.description ?? "");
    setTriggerType(template.trigger_type);
    setCampaignId("");
    setIcpId("");
    setFormError(null);
  };

  const goToConfigure = () => {
    if (!selectedTemplate) {
      setFormError("Choose a supported preset to continue.");
      return;
    }
    setFormError(null);
    setStep("configure");
  };

  const goToReview = () => {
    if (!name.trim()) {
      setFormError("Automation name is required.");
      return;
    }
    setFormError(null);
    setStep("review");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || !selectedTemplate || submitting) return;
    if (!name.trim()) {
      setFormError("Automation name is required.");
      setStep("configure");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const triggerConfig: Record<string, unknown> = {};
      if (triggerType === "campaign_approved" && campaignId) {
        triggerConfig.campaign_id = campaignId;
      }
      if (triggerType === "prospect_qualified" && icpId) {
        triggerConfig.icp_id = icpId;
      }
      const created = await api.post<Workflow>(
        `/workspaces/${workspace.id}/workflows`,
        {
          name: name.trim(),
          description: description.trim() || null,
          template_key: selectedTemplate.key,
          template_version: selectedTemplate.version,
          trigger_type: triggerType,
          trigger_config: triggerConfig,
        }
      );
      onCreated(created);
    } catch (error) {
      setFormError(
        formatApiError(error, "Unable to create the draft automation.")
      );
      setStep("configure");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-on-surface/50 p-3 backdrop-blur-xs sm:items-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 shadow-2xl sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
              New automation
            </p>
            <h3
              id={titleId}
              className="mt-0.5 text-base font-extrabold text-on-surface"
            >
              {step === "preset"
                ? "Choose a useful starting point"
                : step === "configure"
                  ? "Name and trigger"
                  : "Review before saving"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close new automation dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-outline hover:bg-surface-container-low hover:text-on-surface disabled:opacity-50"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              close
            </span>
          </button>
        </div>

        <ol className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
          {(
            [
              ["preset", "1. Preset"],
              ["configure", "2. Configure"],
              ["review", "3. Review"],
            ] as const
          ).map(([key, label]) => (
            <li
              key={key}
              aria-current={step === key ? "step" : undefined}
              className={`rounded-lg px-2 py-1.5 text-center ${
                step === key
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container-low text-on-surface-variant"
              }`}
            >
              {label}
            </li>
          ))}
        </ol>

        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-error/25 bg-error-container/30 px-3 py-2.5 text-[11px] font-semibold text-on-error-container"
          >
            {formError}
          </p>
        ) : null}

        {step === "preset" ? (
          <div className="space-y-2.5">
            {templates.length === 0 ? (
              <p className="rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-xs text-on-surface-variant">
                No supported automation templates are available from the
                current API. Nothing can be created here yet.
              </p>
            ) : (
              <fieldset className="space-y-2">
                <legend className="sr-only">Supported presets</legend>
                {templates.map((template) => {
                  const selected = template.key === templateKey;
                  return (
                    <label
                      key={template.key}
                      className={`flex cursor-pointer gap-3 rounded-2xl border p-3 transition-colors ${
                        selected
                          ? "border-primary/45 bg-primary-fixed/25"
                          : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                      }`}
                    >
                      <input
                        type="radio"
                        name="automation-preset"
                        value={template.key}
                        checked={selected}
                        onChange={() => chooseTemplate(template)}
                        className="mt-0.5 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-on-surface">
                          {template.name}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-on-surface-variant">
                          {template.description}
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                          <span className="rounded-full bg-surface-container px-2 py-0.5 font-semibold text-on-surface-variant">
                            {WORKFLOW_TRIGGER_LABELS[template.trigger_type]}
                          </span>
                          <span className="rounded-full bg-surface-container px-2 py-0.5 font-semibold text-on-surface-variant">
                            {template.steps.length} supported step
                            {template.steps.length === 1 ? "" : "s"}
                          </span>
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            <p className="text-[10px] leading-relaxed text-on-surface-variant">
              Presets only use actions supported by the current workflow
              contract. They never invent messages, contacts or campaigns.
            </p>
          </div>
        ) : null}

        {step === "configure" && selectedTemplate ? (
          <div className="space-y-3">
            <label className={labelClass}>
              Automation name *
              <input
                type="text"
                required
                maxLength={200}
                value={name}
                disabled={submitting}
                onChange={(event) => setName(event.target.value)}
                className={inputClass}
                placeholder="e.g. Review positive replies daily"
              />
            </label>
            <label className={labelClass}>
              Description (optional)
              <textarea
                rows={2}
                maxLength={5000}
                value={description}
                disabled={submitting}
                onChange={(event) => setDescription(event.target.value)}
                className={`${inputClass} py-2.5`}
              />
            </label>
            <label className={labelClass}>
              Trigger
              <select
                value={triggerType}
                disabled={submitting}
                onChange={(event) => {
                  setTriggerType(
                    event.target.value as WorkflowTriggerType
                  );
                  setFormError(null);
                }}
                className={inputClass}
              >
                <option value="manual">
                  {WORKFLOW_TRIGGER_LABELS.manual}
                </option>
                <option value="campaign_approved">
                  {WORKFLOW_TRIGGER_LABELS.campaign_approved}
                </option>
                <option value="prospect_qualified">
                  {WORKFLOW_TRIGGER_LABELS.prospect_qualified}
                </option>
              </select>
            </label>

            {triggerType === "campaign_approved" ? (
              <label className={labelClass}>
                Campaign context (optional)
                <select
                  value={campaignId}
                  disabled={submitting}
                  onChange={(event) => setCampaignId(event.target.value)}
                  className={inputClass}
                >
                  <option value="">Any campaign with a current approval</option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10px] font-normal leading-relaxed text-on-surface-variant">
                  The event only starts the automation when the campaign has a
                  current, non-invalidated approval. Approval is never bypassed.
                </span>
              </label>
            ) : null}

            {triggerType === "prospect_qualified" ? (
              <label className={labelClass}>
                ICP context (optional)
                <select
                  value={icpId}
                  disabled={submitting}
                  onChange={(event) => setIcpId(event.target.value)}
                  className={inputClass}
                >
                  <option value="">Any qualified workspace lead</option>
                  {icps.map((icp) => (
                    <option key={icp.id} value={icp.id}>
                      {icp.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
              <p className="font-bold text-on-surface">
                {WORKFLOW_TRIGGER_LABELS[triggerType]}
              </p>
              <p className="mt-1">
                {workflowTriggerDescription(
                  triggerType,
                  triggerType === "campaign_approved" && campaignId
                    ? { campaign_id: campaignId }
                    : triggerType === "prospect_qualified" && icpId
                      ? { icp_id: icpId }
                      : {},
                  campaigns,
                  icps
                )}
              </p>
              <p className="mt-1">
                Preset steps are copied into this draft. You can adjust
                supported step settings and conditions after the draft is
                created.
              </p>
            </div>
          </div>
        ) : null}

        {step === "review" && selectedTemplate ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-primary-fixed px-2 py-0.5 text-[10px] font-bold text-on-primary-fixed-variant">
                  Draft
                </span>
                <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                  {selectedTemplate.name}
                </span>
              </div>
              <p className="mt-2 break-words text-sm font-extrabold text-on-surface">
                {name.trim()}
              </p>
              {description.trim() ? (
                <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                  {description.trim()}
                </p>
              ) : null}
              <p className="mt-2 text-[11px] leading-relaxed text-on-surface-variant">
                <strong className="text-on-surface">Trigger:</strong>{" "}
                {workflowTriggerDescription(
                  triggerType,
                  triggerType === "campaign_approved" && campaignId
                    ? { campaign_id: campaignId }
                    : triggerType === "prospect_qualified" && icpId
                      ? { icp_id: icpId }
                      : {},
                  campaigns,
                  icps
                )}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                What it will do
              </p>
              <ol className="space-y-2">
                {selectedTemplate.steps.map((stepDefinition, index) => {
                  const details = stepConfigSummary(
                    stepDefinition,
                    campaigns
                  );
                  return (
                    <li
                      key={`${stepDefinition.action_type}-${index}`}
                      className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-3"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-primary">
                        Step {index + 1}
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-on-surface">
                        {stepDefinition.label ||
                          WORKFLOW_ACTION_LABELS[stepDefinition.action_type] ||
                          stepDefinition.action_type}
                      </p>
                      <p className="mt-0.5 text-[11px] text-on-surface-variant">
                        {WORKFLOW_ACTION_DESCRIPTIONS[
                          stepDefinition.action_type
                        ] ?? "Supported workflow action."}
                      </p>
                      {details.length > 0 ? (
                        <ul className="mt-1.5 space-y-0.5 text-[10px] leading-relaxed text-on-surface-variant">
                          {details.map((line) => (
                            <li key={line}>- {line}</li>
                          ))}
                        </ul>
                      ) : null}
                      {stepDefinition.conditions.length > 0 ? (
                        <p className="mt-1.5 text-[10px] font-semibold text-on-surface-variant">
                          Conditions:{" "}
                          {stepDefinition.conditions
                            .map((condition) =>
                              conditionSummary(condition, campaigns)
                            )
                            .join("; ")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>

            <p className="rounded-xl border border-primary/20 bg-primary-fixed/25 p-3 text-[11px] leading-relaxed text-on-primary-fixed-variant">
              Saving creates a <strong>draft only</strong>. It does not submit,
              approve, activate or send anything. Before activation it must be
              submitted for approval; campaign delivery still requires current
              approval, eligible recipients and existing stop-signal checks.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-between gap-2 border-t border-outline-variant/20 pt-3">
          {step === "preset" ? (
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-10 rounded-xl bg-surface-container px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setStep(step === "review" ? "configure" : "preset")
              }
              disabled={submitting}
              className="min-h-10 rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Back
            </button>
          )}

          {step === "preset" ? (
            <button
              type="button"
              onClick={goToConfigure}
              disabled={!selectedTemplate}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              Continue
              <span
                className="material-symbols-outlined text-[16px]"
                aria-hidden="true"
              >
                arrow_forward
              </span>
            </button>
          ) : step === "configure" ? (
            <button
              type="button"
              onClick={goToReview}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary"
            >
              Review automation
              <span
                className="material-symbols-outlined text-[16px]"
                aria-hidden="true"
              >
                arrow_forward
              </span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting || !selectedTemplate}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              {submitting ? "Saving draft..." : "Save draft automation"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
