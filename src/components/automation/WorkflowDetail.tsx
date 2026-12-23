"use client";

import { useState } from "react";

import {
  WORKFLOW_ACTION_DESCRIPTIONS,
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_CONDITION_LABELS,
  WORKFLOW_EXECUTION_STATUS_LABELS,
  WORKFLOW_EXECUTION_STATUS_STYLES,
  WORKFLOW_STATUS_LABELS,
  WORKFLOW_STATUS_STYLES,
  WORKFLOW_STEP_STATUS_LABELS,
  WORKFLOW_STEP_STATUS_STYLES,
  WORKFLOW_TRIGGER_LABELS,
  WORKFLOW_STEP_STATUS_STYLES as STEP_STYLES,
  conditionSummary,
  formatAutomationDate,
  stepConfigSummary,
  workflowTriggerDescription,
} from "@/lib/automation-display";
import type { ICP } from "@/lib/business-types";
import { REPLY_CLASSIFICATION_OPTIONS } from "@/lib/conversation-types";
import type {
  Contact,
  Lead,
  Organisation,
} from "@/lib/intelligence-types";
import {
  CAMPAIGN_STATUS_OPTIONS,
  type Campaign,
} from "@/lib/outreach-types";
import type {
  Workflow,
  WorkflowExecution,
  WorkflowExecutionStatus,
  WorkflowStep,
  WorkflowTemplate,
  WorkflowTriggerType,
  WorkflowUpdateInput,
} from "@/lib/workflow-types";

interface WorkflowDetailProps {
  workflow: Workflow;
  executions: WorkflowExecution[];
  templates: WorkflowTemplate[];
  campaigns: Campaign[];
  leads: Lead[];
  organisations: Organisation[];
  contacts: Contact[];
  icps: ICP[];
  canManage: boolean;
  canApprove: boolean;
  canExecute: boolean;
  actionError: string | null;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onSave: (
    workflowId: string,
    payload: WorkflowUpdateInput
  ) => Promise<boolean>;
  onAction: (
    workflowId: string,
    action:
      | "submit"
      | "approve"
      | "reject"
      | "activate"
      | "pause"
      | "resume"
      | "archive"
  ) => Promise<boolean>;
  onExecute: (
    workflowId: string,
    triggerPayload: Record<string, unknown>
  ) => Promise<boolean>;
  onExecutionAction: (
    workflowId: string,
    executionId: string,
    action: "pause" | "resume" | "cancel",
    comment?: string
  ) => Promise<boolean>;
}

interface EditableStep {
  key: string;
  action_type: string;
  label: string;
  config: Record<string, unknown>;
  conditions: Array<Record<string, unknown>>;
}

const inputClass =
  "mt-1 min-h-9 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface outline-hidden focus:border-primary";
const labelClass =
  "block text-[10px] font-bold uppercase tracking-wide text-outline";

function statusGuidance(status: Workflow["status"]): string {
  switch (status) {
    case "draft":
      return "This automation is a draft. Review supported settings, then submit it for independent approval. Nothing can run yet.";
    case "pending_approval":
      return "This automation is awaiting approval. An authorised reviewer must approve this revision before activation.";
    case "approved":
      return "This revision is approved. Activation is a separate explicit step and does not send messages by itself.";
    case "active":
      return "This automation is active. It runs only when its trigger matches or when you explicitly choose Run now. Campaign delivery still requires current approval, eligible recipients and stop-signal checks.";
    case "paused":
      return "This automation is paused. Automatic triggers will not start new runs until it is resumed. Existing paused executions keep their own state.";
    case "archived":
      return "This automation is archived. It cannot be activated or executed. Create a new automation if you need this capability again.";
  }
}

function statusBadgeClass(status: WorkflowExecutionStatus): string {
  return (
    WORKFLOW_EXECUTION_STATUS_STYLES[status] ??
    "bg-surface-container text-on-surface-variant"
  );
}

function cloneEditableSteps(steps: WorkflowStep[]): EditableStep[] {
  return steps.map((step, index) => ({
    key: step.id ?? `step-${step.position ?? index + 1}`,
    action_type: step.action_type,
    label: step.label ?? "",
    config: { ...(step.config ?? {}) },
    conditions: (step.conditions ?? []).map((condition) => ({
      ...condition,
    })),
  }));
}

function numberFromConfig(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : "";
}

export default function WorkflowDetail({
  workflow,
  executions,
  templates,
  campaigns,
  leads,
  organisations,
  contacts,
  icps,
  canManage,
  canApprove,
  canExecute,
  actionError,
  onBack,
  onRefresh,
  onSave,
  onAction,
  onExecute,
  onExecutionAction,
}: WorkflowDetailProps) {
  const editableStatus = ["draft", "pending_approval", "approved"].includes(
    workflow.status
  );
  const template = templates.find(
    (item) => item.key === workflow.template_key
  );

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(workflow.name);
  const [editDescription, setEditDescription] = useState(
    workflow.description ?? ""
  );
  const [editTrigger, setEditTrigger] = useState<WorkflowTriggerType>(
    workflow.trigger_type
  );
  const [editCampaignId, setEditCampaignId] = useState(
    typeof workflow.trigger_config?.campaign_id === "string"
      ? workflow.trigger_config.campaign_id
      : ""
  );
  const [editIcpId, setEditIcpId] = useState(
    typeof workflow.trigger_config?.icp_id === "string"
      ? workflow.trigger_config.icp_id
      : ""
  );
  const [editSteps, setEditSteps] = useState<EditableStep[]>(() =>
    cloneEditableSteps(workflow.steps)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [confirmWorkflowAction, setConfirmWorkflowAction] = useState<
    "activate" | "archive" | null
  >(null);
  const [refreshing, setRefreshing] = useState(false);
  const [executionBusy, setExecutionBusy] = useState<string | null>(null);
  const [confirmCancelExecutionId, setConfirmCancelExecutionId] =
    useState<string | null>(null);

  const [runOpen, setRunOpen] = useState(false);
  const [runCampaignId, setRunCampaignId] = useState("");
  const [runLeadId, setRunLeadId] = useState("");
  const [runOrganisationId, setRunOrganisationId] = useState("");
  const [runCompanyName, setRunCompanyName] = useState("");
  const [runCountry, setRunCountry] = useState("");
  const [runError, setRunError] = useState<string | null>(null);
  const [runSubmitting, setRunSubmitting] = useState(false);

  const busy = Boolean(pendingAction) || runSubmitting || Boolean(executionBusy);

  const startEditing = () => {
    setEditName(workflow.name);
    setEditDescription(workflow.description ?? "");
    setEditTrigger(workflow.trigger_type);
    setEditCampaignId(
      typeof workflow.trigger_config?.campaign_id === "string"
        ? workflow.trigger_config.campaign_id
        : ""
    );
    setEditIcpId(
      typeof workflow.trigger_config?.icp_id === "string"
        ? workflow.trigger_config.icp_id
        : ""
    );
    setEditSteps(cloneEditableSteps(workflow.steps));
    setFormError(null);
    setEditing(true);
  };

  const updateStep = (key: string, updater: (step: EditableStep) => EditableStep) => {
    setEditSteps((current) =>
      current.map((step) => (step.key === key ? updater(step) : step))
    );
  };

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || busy || savingEdit) return;
    const name = editName.trim();
    if (!name) {
      setFormError("Automation name is required.");
      return;
    }
    if (editSteps.length === 0) {
      setFormError("At least one supported step is required.");
      return;
    }
    for (const [index, step] of editSteps.entries()) {
      if (
        step.action_type === "flag_review" &&
        (typeof step.config.reason !== "string" ||
          !step.config.reason.trim())
      ) {
        setFormError(
          `Step ${index + 1} requires a human review reason.`
        );
        return;
      }
      if (
        step.action_type === "prepare_campaign_drafts" &&
        Boolean(
          typeof step.config.subject === "string" &&
            step.config.subject.trim()
        ) !==
          Boolean(
            typeof step.config.body === "string" && step.config.body.trim()
          )
      ) {
        setFormError(
          `Step ${index + 1} requires both a subject and body when draft content is set.`
        );
        return;
      }
    }
    const triggerConfig: Record<string, unknown> = {};
    if (editTrigger === "campaign_approved" && editCampaignId) {
      triggerConfig.campaign_id = editCampaignId;
    }
    if (editTrigger === "prospect_qualified" && editIcpId) {
      triggerConfig.icp_id = editIcpId;
    }
    setFormError(null);
    setSavingEdit(true);
    const ok = await onSave(workflow.id, {
      name,
      description: editDescription.trim() || null,
      trigger_type: editTrigger,
      trigger_config: triggerConfig,
      steps: editSteps.map((step) => ({
        action_type: step.action_type,
        label: step.label.trim() || null,
        config: step.config,
        conditions: step.conditions,
      })),
      change_reason: "Updated in Automation Studio",
    });
    setSavingEdit(false);
    if (ok) setEditing(false);
  };

  const runWorkflowAction = async (
    action:
      | "submit"
      | "approve"
      | "reject"
      | "activate"
      | "pause"
      | "resume"
      | "archive"
  ) => {
    if (busy) return;
    setPendingAction(action);
    const ok = await onAction(workflow.id, action);
    setPendingAction(null);
    if (ok) setConfirmWorkflowAction(null);
  };

  const refreshExecutions = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExecutionAction = async (
    executionId: string,
    action: "pause" | "resume" | "cancel",
    comment?: string
  ) => {
    if (busy) return;
    setExecutionBusy(executionId);
    const ok = await onExecutionAction(
      workflow.id,
      executionId,
      action,
      comment
    );
    setExecutionBusy(null);
    if (ok) setConfirmCancelExecutionId(null);
  };

  // Run context requirements derived only from stored step definitions.
  const discoverCompanySteps = workflow.steps.filter(
    (step) => step.action_type === "discover_companies"
  );
  const needsCompanyName =
    discoverCompanySteps.length > 0 &&
    discoverCompanySteps.every(
      (step) =>
        typeof step.config?.company_name !== "string" ||
        !step.config.company_name.trim()
    );
  const discoverPeopleSteps = workflow.steps.filter(
    (step) => step.action_type === "discover_people"
  );
  const needsOrganisationId =
    discoverPeopleSteps.length > 0 &&
    discoverPeopleSteps.every(
      (step) =>
        typeof step.config?.organisation_id !== "string" ||
        !step.config.organisation_id.trim()
    );
  const hasPrepareCampaign = workflow.steps.some(
    (step) => step.action_type === "prepare_campaign_drafts"
  );
  const needsCampaignId =
    workflow.trigger_type === "campaign_approved" ||
    workflow.steps.some(
      (step) =>
        ["execute_campaign", "submit_campaign"].includes(step.action_type) &&
        !step.config?.campaign_id &&
        !hasPrepareCampaign
    );
  const showCampaignContext =
    needsCampaignId ||
    workflow.trigger_type === "campaign_approved" ||
    workflow.steps.some(
      (step) =>
        ["execute_campaign", "submit_campaign"].includes(step.action_type) ||
        (step.conditions ?? []).some((condition) =>
          [
            "campaign_approved",
            "campaign_status",
            "recipients_eligible",
            "no_stop_signals",
            "has_replies",
          ].includes(String(condition.type))
        )
    );
  const needsLeadId = workflow.trigger_type === "prospect_qualified";
  const showDiscoveryCompanyFields = discoverCompanySteps.length > 0;

  const openRunDialog = () => {
    setRunCampaignId(
      typeof workflow.trigger_config?.campaign_id === "string"
        ? workflow.trigger_config.campaign_id
        : ""
    );
    setRunLeadId("");
    setRunOrganisationId("");
    setRunCompanyName("");
    setRunCountry("");
    setRunError(null);
    setRunOpen(true);
  };

  const submitRun = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canExecute || runSubmitting) return;
    if (needsCampaignId && !runCampaignId) {
      setRunError("Select a campaign context for this run.");
      return;
    }
    if (needsLeadId && !runLeadId) {
      setRunError("Select a qualified lead for this run.");
      return;
    }
    if (needsOrganisationId && !runOrganisationId) {
      setRunError("Select an organisation for this run.");
      return;
    }
    if (needsCompanyName && !runCompanyName.trim()) {
      setRunError("Enter a company name for discovery.");
      return;
    }
    const country = runCountry.trim().toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) {
      setRunError("Country must be a two-letter code, or left blank.");
      return;
    }
    const triggerPayload: Record<string, unknown> = {};
    if (runCampaignId) triggerPayload.campaign_id = runCampaignId;
    if (runLeadId) triggerPayload.lead_id = runLeadId;
    if (runOrganisationId) triggerPayload.organisation_id = runOrganisationId;
    if (showDiscoveryCompanyFields && runCompanyName.trim()) {
      triggerPayload.company_name = runCompanyName.trim();
    }
    if (showDiscoveryCompanyFields && country) {
      triggerPayload.country = country;
    }
    setRunError(null);
    setRunSubmitting(true);
    const ok = await onExecute(workflow.id, triggerPayload);
    setRunSubmitting(false);
    if (ok) setRunOpen(false);
  };

  const editableCampaigns = campaigns;
  const qualifiedLeads = leads.filter(
    (lead) => !lead.archived_at && lead.qualification_status === "qualified"
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
        >
          <span
            className="material-symbols-outlined text-[16px]"
            aria-hidden="true"
          >
            arrow_back
          </span>
          All automations
        </button>
        <button
          type="button"
          onClick={() => void refreshExecutions()}
          disabled={refreshing}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container disabled:opacity-50"
        >
          <span
            className={`material-symbols-outlined text-[16px] ${
              refreshing ? "animate-spin" : ""
            }`}
            aria-hidden="true"
          >
            refresh
          </span>
          Refresh
        </button>
      </div>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${WORKFLOW_STATUS_STYLES[workflow.status]}`}
              >
                {WORKFLOW_STATUS_LABELS[workflow.status]}
              </span>
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant">
                {WORKFLOW_TRIGGER_LABELS[workflow.trigger_type]}
              </span>
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant">
                Revision {workflow.revision}
              </span>
              {workflow.approved_revision ? (
                <span className="rounded-full bg-secondary-fixed px-2.5 py-1 text-[10px] font-bold text-on-secondary-fixed-variant">
                  Approved rev {workflow.approved_revision}
                </span>
              ) : null}
            </div>
            <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight text-on-surface">
              {workflow.name}
            </h2>
            {workflow.description ? (
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-on-surface-variant">
                {workflow.description}
              </p>
            ) : null}
            {template ? (
              <p className="mt-1 text-[10px] text-on-surface-variant">
                Started from supported preset: {template.name}
              </p>
            ) : null}
          </div>
        </div>

        <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
          {statusGuidance(workflow.status)}
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-on-surface-variant sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Trigger
            </p>
            <p className="mt-1 leading-relaxed text-on-surface">
              {workflowTriggerDescription(
                workflow.trigger_type,
                workflow.trigger_config ?? {},
                campaigns,
                icps
              )}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Recorded lifecycle
            </p>
            <p className="mt-1">
              Created {formatAutomationDate(workflow.created_at)}
            </p>
            <p>Updated {formatAutomationDate(workflow.updated_at)}</p>
            {workflow.activated_at ? (
              <p>Activated {formatAutomationDate(workflow.activated_at)}</p>
            ) : null}
            {workflow.paused_at ? (
              <p>Paused {formatAutomationDate(workflow.paused_at)}</p>
            ) : null}
            {workflow.archived_at ? (
              <p>Archived {formatAutomationDate(workflow.archived_at)}</p>
            ) : null}
          </div>
        </div>
      </section>

      {actionError ? (
        <p
          role="alert"
          className="rounded-2xl border border-error/25 bg-error-container/30 px-4 py-3 text-xs font-semibold text-on-error-container"
        >
          {actionError}
        </p>
      ) : null}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Automation controls
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Only actions valid for the current status are shown. The backend
              remains authoritative.
            </p>
          </div>
          {canManage && editableStatus && !editing ? (
            <button
              type="button"
              onClick={startEditing}
              disabled={busy}
              className="min-h-9 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Edit settings
            </button>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {canManage && workflow.status === "draft" ? (
            <button
              type="button"
              onClick={() => void runWorkflowAction("submit")}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              {pendingAction === "submit"
                ? "Submitting..."
                : "Submit for approval"}
            </button>
          ) : null}

          {canApprove && workflow.status === "pending_approval" ? (
            <>
              <button
                type="button"
                onClick={() => void runWorkflowAction("approve")}
                disabled={busy}
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
              >
                {pendingAction === "approve"
                  ? "Approving..."
                  : "Approve revision"}
              </button>
              <button
                type="button"
                onClick={() => void runWorkflowAction("reject")}
                disabled={busy}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
              >
                {pendingAction === "reject"
                  ? "Returning..."
                  : "Reject to draft"}
              </button>
            </>
          ) : null}

          {canApprove && workflow.status === "approved" ? (
            <button
              type="button"
              onClick={() => setConfirmWorkflowAction("activate")}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              Activate automation
            </button>
          ) : null}

          {canApprove && workflow.status === "active" ? (
            <button
              type="button"
              onClick={() => void runWorkflowAction("pause")}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              {pendingAction === "pause" ? "Pausing..." : "Pause automation"}
            </button>
          ) : null}

          {canApprove && workflow.status === "paused" ? (
            <button
              type="button"
              onClick={() => void runWorkflowAction("resume")}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              {pendingAction === "resume"
                ? "Resuming..."
                : "Resume automation"}
            </button>
          ) : null}

          {canExecute && workflow.status === "active" ? (
            <button
              type="button"
              onClick={openRunDialog}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary-fixed/30 px-3.5 text-[11px] font-bold text-on-primary-fixed-variant disabled:opacity-50"
            >
              <span
                className="material-symbols-outlined text-[16px]"
                aria-hidden="true"
              >
                play_arrow
              </span>
              Run now
            </button>
          ) : null}

          {canManage && workflow.status !== "archived" ? (
            <button
              type="button"
              onClick={() => setConfirmWorkflowAction("archive")}
              disabled={busy}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-error/30 px-3.5 text-[11px] font-semibold text-error disabled:opacity-50"
            >
              Archive automation
            </button>
          ) : null}
        </div>

        {!canManage && !canApprove && !canExecute ? (
          <p className="mt-3 text-[11px] text-on-surface-variant">
            Your role has read-only workflow access.
          </p>
        ) : null}

        {workflow.status === "pending_approval" && !canApprove ? (
          <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
            Awaiting an authorised reviewer. Your role can view this automation
            but cannot approve it.
          </p>
        ) : null}

        {workflow.status === "approved" && !canApprove ? (
          <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
            This revision is approved. Activation requires workflow approval
            permission.
          </p>
        ) : null}

        {confirmWorkflowAction === "activate" ? (
          <div
            role="alertdialog"
            aria-label="Confirm automation activation"
            className="mt-3 space-y-2 rounded-xl border border-primary/25 bg-primary-fixed/25 p-3"
          >
            <p className="text-xs font-bold text-on-surface">
              Activate this approved automation?
            </p>
            <p className="text-[11px] leading-relaxed text-on-surface-variant">
              Once active, matching triggers can start this workflow or you can
              choose Run now. Activation does not itself send campaign
              messages; campaign approval, eligibility and stop-signal checks
              still apply.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runWorkflowAction("activate")}
                disabled={busy}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
              >
                {pendingAction === "activate"
                  ? "Activating..."
                  : "Confirm activation"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWorkflowAction(null)}
                disabled={busy}
                className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {confirmWorkflowAction === "archive" ? (
          <div
            role="alertdialog"
            aria-label="Confirm archive automation"
            className="mt-3 space-y-2 rounded-xl border border-error/25 bg-error-container/20 p-3"
          >
            <p className="text-xs font-bold text-error">
              Archive this automation?
            </p>
            <p className="text-[11px] leading-relaxed text-on-surface-variant">
              Archived automations cannot be activated or executed again.
              Any non-terminal workflow executions are cancelled.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runWorkflowAction("archive")}
                disabled={busy}
                className="inline-flex min-h-9 items-center justify-center rounded-xl bg-error px-3.5 text-[11px] font-bold text-on-error disabled:opacity-50"
              >
                {pendingAction === "archive"
                  ? "Archiving..."
                  : "Confirm archive"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWorkflowAction(null)}
                disabled={busy}
                className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
              >
                Keep automation
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {editing ? (
        <form
          onSubmit={saveEdit}
          className="space-y-4 rounded-2xl border border-primary/25 bg-primary-fixed/15 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-on-surface">
                Edit automation settings
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                Saving creates a new revision and returns the automation to
                Draft, invalidating prior approval if present.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={busy}
              className="min-h-9 rounded-xl border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Close editor
            </button>
          </div>

          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-error/25 bg-error-container/30 px-3 py-2 text-[11px] font-semibold text-on-error-container"
            >
              {formError}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={labelClass}>
              Automation name *
              <input
                type="text"
                required
                maxLength={200}
                value={editName}
                disabled={busy}
                onChange={(event) => setEditName(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className={labelClass}>
              Trigger
              <select
                value={editTrigger}
                disabled={busy}
                onChange={(event) =>
                  setEditTrigger(event.target.value as WorkflowTriggerType)
                }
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
          </div>

          <label className={labelClass}>
            Description (optional)
            <textarea
              rows={2}
              maxLength={5000}
              value={editDescription}
              disabled={busy}
              onChange={(event) => setEditDescription(event.target.value)}
              className={`${inputClass} py-2.5`}
            />
          </label>

          {editTrigger === "campaign_approved" ? (
            <label className={labelClass}>
              Campaign context (optional)
              <select
                value={editCampaignId}
                disabled={busy}
                onChange={(event) => setEditCampaignId(event.target.value)}
                className={inputClass}
              >
                <option value="">Any campaign with a current approval</option>
                {editableCampaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {editTrigger === "prospect_qualified" ? (
            <label className={labelClass}>
              ICP context (optional)
              <select
                value={editIcpId}
                disabled={busy}
                onChange={(event) => setEditIcpId(event.target.value)}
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

          <div className="space-y-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
                Supported steps
              </h4>
              <p className="mt-0.5 text-[10px] leading-relaxed text-on-surface-variant">
                Step order and action types stay within the supported preset.
                You can adjust labels, supported settings and conditions below.
              </p>
            </div>
            {editSteps.map((step, index) => (
              <StepEditorCard
                key={step.key}
                step={step}
                index={index}
                campaigns={campaigns}
                organisations={organisations}
                disabled={busy}
                onChange={(updater) => updateStep(step.key, updater)}
              />
            ))}
            <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[10px] leading-relaxed text-on-surface-variant">
              Workflow actions are fixed to supported contracts. Conditions add
              checks before a step runs; campaign approval, eligibility and
              stop-signal safeguards also remain enforced by the backend.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={busy}
              className="min-h-10 rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || savingEdit}
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary disabled:opacity-50"
            >
              {savingEdit ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      ) : (
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <h3 className="text-sm font-extrabold text-on-surface">
            What this automation does
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
            Recorded definition for revision {workflow.revision}.
          </p>
          <ol className="mt-3 space-y-2.5">
            {workflow.steps.map((step, index) => (
              <li
                key={step.id ?? `${step.position}-${step.action_type}`}
                className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-primary">
                      Step {index + 1} -{" "}
                      {WORKFLOW_ACTION_LABELS[step.action_type] ??
                        step.action_type.replaceAll("_", " ")}
                    </p>
                    <p className="mt-0.5 break-words text-xs font-bold text-on-surface">
                      {step.label ||
                        WORKFLOW_ACTION_LABELS[step.action_type] ||
                        step.action_type}
                    </p>
                  </div>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                  {WORKFLOW_ACTION_DESCRIPTIONS[step.action_type] ??
                    "Supported workflow action."}
                </p>
                {stepConfigSummary(
                  step,
                  campaigns,
                  organisations
                ).length > 0 ? (
                  <ul className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                    {stepConfigSummary(step, campaigns, organisations).map(
                      (line) => (
                        <li key={line}>- {line}</li>
                      )
                    )}
                  </ul>
                ) : null}
                {(step.conditions ?? []).length > 0 ? (
                  <div className="mt-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                      Conditions before this step runs
                    </p>
                    <ul className="mt-1 space-y-1">
                      {(step.conditions ?? []).map((condition, conditionIndex) => (
                        <li
                          key={`${String(condition.type)}-${conditionIndex}`}
                          className="flex items-start gap-1.5 text-[11px] text-on-surface-variant"
                        >
                          <span
                            className="material-symbols-outlined mt-0.5 text-[14px] text-primary"
                            aria-hidden="true"
                          >
                            rule
                          </span>
                          <span>{conditionSummary(condition, campaigns)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Execution history
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Only recorded workflow executions are shown. Pending, running,
              paused, needs-review, blocked, failed, completed and cancelled
              states remain distinct.
            </p>
          </div>
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
            {executions.length} recorded
          </span>
        </div>

        {executions.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
            No executions recorded yet. Activating this automation does not
            create an execution by itself; a matching trigger or explicit Run
            now starts one.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {executions.map((execution) => (
              <ExecutionCard
                key={execution.id}
                execution={execution}
                workflow={workflow}
                campaigns={campaigns}
                leads={leads}
                organisations={organisations}
                contacts={contacts}
                canExecute={canExecute}
                busy={busy}
                pending={executionBusy === execution.id}
                confirmingCancel={confirmCancelExecutionId === execution.id}
                onAskCancel={() => setConfirmCancelExecutionId(execution.id)}
                onDismissCancel={() => setConfirmCancelExecutionId(null)}
                onAction={(action, comment) =>
                  handleExecutionAction(execution.id, action, comment)
                }
              />
            ))}
          </div>
        )}
      </section>

      {runOpen && workflow.status === "active" ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-on-surface/50 p-3 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={submitRun}
            role="dialog"
            aria-modal="true"
            aria-label="Run automation now"
            className="max-h-[90vh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                  Explicit run
                </p>
                <h3 className="mt-0.5 text-base font-extrabold text-on-surface">
                  Run {workflow.name} now?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRunOpen(false)}
                disabled={runSubmitting}
                aria-label="Close run automation dialog"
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

            <p className="text-[11px] leading-relaxed text-on-surface-variant">
              This starts one workflow execution with its current approved
              revision. It does not bypass required approval, eligibility or
              delivery safeguards, and campaign messages are not guaranteed to
              send.
            </p>

            {runError || actionError ? (
              <p
                role="alert"
                className="rounded-xl border border-error/25 bg-error-container/30 px-3 py-2 text-[11px] font-semibold text-on-error-container"
              >
                {runError || actionError}
              </p>
            ) : null}

            {needsLeadId ? (
              <label className={labelClass}>
                Qualified lead *
                <select
                  value={runLeadId}
                  disabled={runSubmitting}
                  onChange={(event) => setRunLeadId(event.target.value)}
                  className={inputClass}
                >
                  <option value="">Select qualified lead</option>
                  {qualifiedLeads.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.display_name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10px] font-normal normal-case leading-relaxed text-on-surface-variant">
                  The tracked trigger requires a lead currently marked
                  qualified and matching any configured ICP context.
                </span>
              </label>
            ) : null}

            {showCampaignContext ? (
              <label className={labelClass}>
                Campaign context {needsCampaignId ? "*" : "(optional)"}
                <select
                  value={runCampaignId}
                  disabled={runSubmitting}
                  onChange={(event) => setRunCampaignId(event.target.value)}
                  className={inputClass}
                >
                  <option value="">
                    {needsCampaignId
                      ? "Select campaign"
                      : "No campaign context"}
                  </option>
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10px] font-normal normal-case leading-relaxed text-on-surface-variant">
                  Campaign steps and conditions use this campaign when one is
                  selected. Current approval and eligible recipients are still
                  checked by the backend.
                </span>
              </label>
            ) : null}

            {needsOrganisationId ? (
              <label className={labelClass}>
                Organisation *
                <select
                  value={runOrganisationId}
                  disabled={runSubmitting}
                  onChange={(event) =>
                    setRunOrganisationId(event.target.value)
                  }
                  className={inputClass}
                >
                  <option value="">Select organisation</option>
                  {organisations
                    .filter((organisation) => !organisation.archived_at)
                    .map((organisation) => (
                      <option key={organisation.id} value={organisation.id}>
                        {organisation.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}

            {showDiscoveryCompanyFields ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_110px]">
                <label className={labelClass}>
                  Company name {needsCompanyName ? "*" : "(optional)"}
                  <input
                    type="text"
                    maxLength={200}
                    value={runCompanyName}
                    disabled={runSubmitting}
                    onChange={(event) => setRunCompanyName(event.target.value)}
                    placeholder="Company to search for"
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Country (optional)
                  <input
                    type="text"
                    maxLength={2}
                    value={runCountry}
                    disabled={runSubmitting}
                    onChange={(event) =>
                      setRunCountry(event.target.value.toUpperCase())
                    }
                    placeholder="GB"
                    className={inputClass}
                  />
                </label>
              </div>
            ) : null}

            {!needsLeadId &&
            !showCampaignContext &&
            !needsOrganisationId &&
            !showDiscoveryCompanyFields ? (
              <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
                This workflow uses its configured step settings and workspace
                records. No extra run context is required.
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRunOpen(false)}
                disabled={runSubmitting}
                className="min-h-10 rounded-xl bg-surface-container px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={runSubmitting}
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary disabled:opacity-50"
              >
                {runSubmitting ? "Starting run..." : "Confirm run now"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

interface StepEditorCardProps {
  step: EditableStep;
  index: number;
  campaigns: Campaign[];
  organisations: Organisation[];
  disabled: boolean;
  onChange: (updater: (step: EditableStep) => EditableStep) => void;
}

function StepEditorCard({
  step,
  index,
  campaigns,
  organisations,
  disabled,
  onChange,
}: StepEditorCardProps) {
  const [addConditionType, setAddConditionType] = useState("");
  const config = step.config;

  const setConfig = (key: string, value: unknown) => {
    onChange((current) => {
      const nextConfig = { ...current.config };
      if (value === undefined) delete nextConfig[key];
      else nextConfig[key] = value;
      return { ...current, config: nextConfig };
    });
  };

  const updateCondition = (
    conditionIndex: number,
    key: string,
    value: unknown
  ) => {
    onChange((current) => ({
      ...current,
      conditions: current.conditions.map((condition, indexValue) => {
        if (indexValue !== conditionIndex) return condition;
        const next = { ...condition };
        if (value === undefined) delete next[key];
        else next[key] = value;
        return next;
      }),
    }));
  };

  const addCondition = () => {
    if (!addConditionType || disabled) return;
    const defaults: Record<string, Record<string, unknown>> = {
      leads_qualified: { type: "leads_qualified", min_count: 1 },
      campaign_approved: { type: "campaign_approved" },
      campaign_status: { type: "campaign_status", status: "approved" },
      recipients_eligible: { type: "recipients_eligible", min_count: 1 },
      no_stop_signals: { type: "no_stop_signals" },
      has_replies: { type: "has_replies", min_count: 1 },
    };
    const next = defaults[addConditionType];
    if (!next) return;
    onChange((current) => ({
      ...current,
      conditions: [...current.conditions, next],
    }));
    setAddConditionType("");
  };

  const checkbox = (
    key: string,
    label: string,
    defaultChecked = false
  ) => {
    const checked =
      typeof config[key] === "boolean"
        ? Boolean(config[key])
        : defaultChecked;
    return (
      <label key={key} className="flex items-center gap-2 text-xs text-on-surface">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => setConfig(key, event.target.checked)}
          className="rounded accent-primary"
        />
        <span>{label}</span>
      </label>
    );
  };

  const numberField = (
    key: string,
    label: string,
    min: number,
    max: number
  ) => (
    <label key={key} className={labelClass}>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={numberFromConfig(config[key])}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value;
          if (!raw) {
            setConfig(key, undefined);
            return;
          }
          const parsed = Number.parseInt(raw, 10);
          if (Number.isFinite(parsed)) setConfig(key, parsed);
        }}
        className={inputClass}
      />
    </label>
  );

  return (
    <details className="group rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-bold text-on-surface [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block truncate">
            Step {index + 1}:{" "}
            {step.label ||
              WORKFLOW_ACTION_LABELS[step.action_type] ||
              step.action_type}
          </span>
          <span className="block text-[10px] font-normal text-on-surface-variant">
            {WORKFLOW_ACTION_LABELS[step.action_type] ?? step.action_type} -{" "}
            {step.conditions.length} condition
            {step.conditions.length === 1 ? "" : "s"}
          </span>
        </span>
        <span
          className="material-symbols-outlined text-[18px] shrink-0 text-outline transition-transform group-open:rotate-180"
          aria-hidden="true"
        >
          expand_more
        </span>
      </summary>
      <div className="space-y-3 border-t border-outline-variant/20 p-3">
        <label className={labelClass}>
          Step label
          <input
            type="text"
            maxLength={200}
            value={step.label}
            disabled={disabled}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                label: event.target.value,
              }))
            }
            className={inputClass}
          />
        </label>

        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Supported settings
          </p>
          {step.action_type === "discover_companies" ? (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className={labelClass}>
                  Company name (optional)
                  <input
                    type="text"
                    maxLength={200}
                    value={
                      typeof config.company_name === "string"
                        ? config.company_name
                        : ""
                    }
                    disabled={disabled}
                    onChange={(event) =>
                      setConfig(
                        "company_name",
                        event.target.value.trim() || undefined
                      )
                    }
                    placeholder="Can also come from run context"
                    className={inputClass}
                  />
                </label>
                <label className={labelClass}>
                  Country (optional)
                  <input
                    type="text"
                    maxLength={2}
                    value={
                      typeof config.country === "string"
                        ? config.country
                        : ""
                    }
                    disabled={disabled}
                    onChange={(event) =>
                      setConfig(
                        "country",
                        event.target.value.trim().toUpperCase() || undefined
                      )
                    }
                    placeholder="GB"
                    className={inputClass}
                  />
                </label>
              </div>
              {numberField("limit", "Result limit", 1, 25)}
              {checkbox("use_icp_context", "Use ICP search context", true)}
              {checkbox("convert_to_leads", "Convert results to leads", false)}
            </>
          ) : null}

          {step.action_type === "discover_people" ? (
            <>
              <label className={labelClass}>
                Organisation (optional if supplied at run time)
                <select
                  value={
                    typeof config.organisation_id === "string"
                      ? config.organisation_id
                      : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig(
                      "organisation_id",
                      event.target.value || undefined
                    )
                  }
                  className={inputClass}
                >
                  <option value="">Use run context or prior step</option>
                  {organisations
                    .filter((organisation) => !organisation.archived_at)
                    .map((organisation) => (
                      <option key={organisation.id} value={organisation.id}>
                        {organisation.name}
                      </option>
                    ))}
                </select>
              </label>
              {numberField("limit", "Result limit", 1, 25)}
              {checkbox("save_results", "Save permitted results", false)}
              {checkbox("create_leads", "Create leads for saved contacts", false)}
            </>
          ) : null}

          {step.action_type === "create_or_update_leads" ? (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className={labelClass}>
                  Lead status (optional)
                  <select
                    value={
                      typeof config.status === "string" ? config.status : ""
                    }
                    disabled={disabled}
                    onChange={(event) =>
                      setConfig("status", event.target.value || undefined)
                    }
                    className={inputClass}
                  >
                    <option value="">Use backend default</option>
                    {[
                      "new",
                      "researching",
                      "qualified",
                      "unqualified",
                      "contacted",
                      "engaged",
                      "converted",
                      "archived",
                    ].map((status) => (
                      <option key={status} value={status}>
                        {status.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Priority (optional)
                  <select
                    value={
                      typeof config.priority === "string"
                        ? config.priority
                        : ""
                    }
                    disabled={disabled}
                    onChange={(event) =>
                      setConfig("priority", event.target.value || undefined)
                    }
                    className={inputClass}
                  >
                    <option value="">Use backend default</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
              </div>
              <label className={labelClass}>
                Source label (optional)
                <input
                  type="text"
                  maxLength={200}
                  value={
                    typeof config.source === "string" ? config.source : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig("source", event.target.value.trim() || undefined)
                  }
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Lead notes (optional)
                <textarea
                  rows={2}
                  maxLength={5000}
                  value={
                    typeof config.notes === "string" ? config.notes : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig("notes", event.target.value.trim() || undefined)
                  }
                  className={`${inputClass} py-2`}
                />
              </label>
              {checkbox(
                "use_previous_discovery",
                "Use prior discovery results",
                true
              )}
              {checkbox("allow_update", "Allow updating existing leads", true)}
            </>
          ) : null}

          {step.action_type === "qualify_leads" ? (
            checkbox("require_icp_fit", "Require ICP fit", true)
          ) : null}

          {step.action_type === "prepare_campaign_drafts" ? (
            <>
              <label className={labelClass}>
                Campaign name (optional)
                <input
                  type="text"
                  maxLength={200}
                  value={
                    typeof config.campaign_name === "string"
                      ? config.campaign_name
                      : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig(
                      "campaign_name",
                      event.target.value.trim() || undefined
                    )
                  }
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Campaign description (optional)
                <textarea
                  rows={2}
                  maxLength={5000}
                  value={
                    typeof config.campaign_description === "string"
                      ? config.campaign_description
                      : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig(
                      "campaign_description",
                      event.target.value.trim() || undefined
                    )
                  }
                  className={`${inputClass} py-2`}
                />
              </label>
              <label className={labelClass}>
                Message subject (optional)
                <input
                  type="text"
                  maxLength={500}
                  value={
                    typeof config.subject === "string" ? config.subject : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig(
                      "subject",
                      event.target.value.trim() || undefined
                    )
                  }
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Message body (optional)
                <textarea
                  rows={4}
                  maxLength={50000}
                  value={typeof config.body === "string" ? config.body : ""}
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig("body", event.target.value.trim() || undefined)
                  }
                  className={`${inputClass} py-2`}
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className={labelClass}>
                  Body format
                  <select
                    value={
                      config.body_format === "html" ? "html" : "plain_text"
                    }
                    disabled={disabled}
                    onChange={(event) =>
                      setConfig("body_format", event.target.value)
                    }
                    className={inputClass}
                  >
                    <option value="plain_text">Plain text</option>
                    <option value="html">HTML</option>
                  </select>
                </label>
                <div className="flex items-end pb-2">
                  {checkbox(
                    "use_qualified_leads",
                    "Use qualified workspace leads",
                    false
                  )}
                </div>
              </div>
            </>
          ) : null}

          {step.action_type === "submit_campaign" ||
          step.action_type === "execute_campaign" ? (
            <label className={labelClass}>
              Campaign (optional if provided at run time or by a prior step)
              <select
                value={
                  typeof config.campaign_id === "string"
                    ? config.campaign_id
                    : ""
                }
                disabled={disabled}
                onChange={(event) =>
                  setConfig("campaign_id", event.target.value || undefined)
                }
                className={inputClass}
              >
                <option value="">Use run context or prior step</option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {step.action_type === "flag_review" ? (
            <>
              <label className={labelClass}>
                Human review reason *
                <textarea
                  rows={2}
                  required
                  maxLength={1000}
                  value={
                    typeof config.reason === "string" ? config.reason : ""
                  }
                  disabled={disabled}
                  onChange={(event) => setConfig("reason", event.target.value)}
                  className={`${inputClass} py-2`}
                />
              </label>
              <label className={labelClass}>
                Suggested next action (optional)
                <input
                  type="text"
                  maxLength={300}
                  value={
                    typeof config.suggested_next_action === "string"
                      ? config.suggested_next_action
                      : ""
                  }
                  disabled={disabled}
                  onChange={(event) =>
                    setConfig(
                      "suggested_next_action",
                      event.target.value.trim() || undefined
                    )
                  }
                  className={inputClass}
                />
              </label>
            </>
          ) : null}
        </div>

        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Conditions before this step
          </p>
          {step.conditions.length === 0 ? (
            <p className="text-[11px] text-on-surface-variant">
              No extra conditions. Backend safeguards still apply.
            </p>
          ) : (
            <div className="space-y-2">
              {step.conditions.map((condition, conditionIndex) => {
                const type = String(condition.type ?? "");
                const campaignValue =
                  typeof condition.campaign_id === "string"
                    ? condition.campaign_id
                    : "";
                return (
                  <div
                    key={`${type}-${conditionIndex}`}
                    className="space-y-2 rounded-xl border border-outline-variant/25 bg-surface-container-low p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-bold text-on-surface">
                        {WORKFLOW_CONDITION_LABELS[type] ?? type}
                      </p>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          onChange((current) => ({
                            ...current,
                            conditions: current.conditions.filter(
                              (_, idx) => idx !== conditionIndex
                            ),
                          }))
                        }
                        className="min-h-7 rounded-lg border border-error/25 px-2 text-[10px] font-semibold text-error disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                    {type === "leads_qualified" ||
                    type === "recipients_eligible" ||
                    type === "has_replies" ? (
                      <label className={labelClass}>
                        Minimum count
                        <input
                          type="number"
                          min={type === "leads_qualified" || type === "recipients_eligible" ? 1 : 0}
                          max={100}
                          value={numberFromConfig(condition.min_count)}
                          disabled={disabled}
                          onChange={(event) => {
                            const raw = event.target.value;
                            if (!raw) {
                              updateCondition(
                                conditionIndex,
                                "min_count",
                                undefined
                              );
                              return;
                            }
                            const parsed = Number.parseInt(raw, 10);
                            if (Number.isFinite(parsed)) {
                              updateCondition(
                                conditionIndex,
                                "min_count",
                                parsed
                              );
                            }
                          }}
                          className={inputClass}
                        />
                      </label>
                    ) : null}
                    {type === "has_replies" ? (
                      <label className={labelClass}>
                        Reply classification (optional)
                        <select
                          value={
                            typeof condition.category === "string"
                              ? condition.category
                              : ""
                          }
                          disabled={disabled}
                          onChange={(event) =>
                            updateCondition(
                              conditionIndex,
                              "category",
                              event.target.value || undefined
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Any inbound reply</option>
                          {REPLY_CLASSIFICATION_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {type === "campaign_status" ? (
                      <label className={labelClass}>
                        Required campaign status *
                        <select
                          value={
                            typeof condition.status === "string"
                              ? condition.status
                              : "approved"
                          }
                          disabled={disabled}
                          onChange={(event) =>
                            updateCondition(
                              conditionIndex,
                              "status",
                              event.target.value
                            )
                          }
                          className={inputClass}
                        >
                          {CAMPAIGN_STATUS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {[
                      "campaign_approved",
                      "campaign_status",
                      "recipients_eligible",
                      "no_stop_signals",
                      "has_replies",
                    ].includes(type) ? (
                      <label className={labelClass}>
                        Campaign scope (optional)
                        <select
                          value={campaignValue}
                          disabled={disabled}
                          onChange={(event) =>
                            updateCondition(
                              conditionIndex,
                              "campaign_id",
                              event.target.value || undefined
                            )
                          }
                          className={inputClass}
                        >
                          <option value="">Run context</option>
                          {campaigns.map((campaign) => (
                            <option key={campaign.id} value={campaign.id}>
                              {campaign.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className={`${labelClass} min-w-0 flex-1`}>
              Add supported condition
              <select
                value={addConditionType}
                disabled={disabled}
                onChange={(event) => setAddConditionType(event.target.value)}
                className={inputClass}
              >
                <option value="">Choose condition...</option>
                {Object.entries(WORKFLOW_CONDITION_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </label>
            <button
              type="button"
              disabled={disabled || !addConditionType}
              onClick={addCondition}
              className="min-h-9 rounded-xl border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>
      </div>
    </details>
  );
}

interface ExecutionCardProps {
  execution: WorkflowExecution;
  workflow: Workflow;
  campaigns: Campaign[];
  leads: Lead[];
  organisations: Organisation[];
  contacts: Contact[];
  canExecute: boolean;
  busy: boolean;
  pending: boolean;
  confirmingCancel: boolean;
  onAskCancel: () => void;
  onDismissCancel: () => void;
  onAction: (
    action: "pause" | "resume" | "cancel",
    comment?: string
  ) => Promise<void>;
}

function ExecutionCard({
  execution,
  workflow,
  campaigns,
  leads,
  organisations,
  contacts,
  canExecute,
  busy,
  pending,
  confirmingCancel,
  onAskCancel,
  onDismissCancel,
  onAction,
}: ExecutionCardProps) {
  const workflowActiveForRevision =
    workflow.status === "active" &&
    workflow.approved_revision === execution.workflow_revision &&
    workflow.revision === execution.workflow_revision;

  const trigger = execution.trigger_payload ?? {};
  const contextParts: string[] = [];
  if (typeof trigger.campaign_id === "string") {
    const campaign = campaigns.find((item) => item.id === trigger.campaign_id);
    contextParts.push(
      `Campaign: ${campaign?.name ?? trigger.campaign_id.slice(0, 8)}`
    );
  }
  if (typeof trigger.lead_id === "string") {
    const lead = leads.find((item) => item.id === trigger.lead_id);
    contextParts.push(`Lead: ${lead?.display_name ?? trigger.lead_id.slice(0, 8)}`);
  }
  if (typeof trigger.organisation_id === "string") {
    const organisation = organisations.find(
      (item) => item.id === trigger.organisation_id
    );
    contextParts.push(
      `Organisation: ${
        organisation?.name ?? trigger.organisation_id.slice(0, 8)
      }`
    );
  }
  if (typeof trigger.contact_id === "string") {
    const contact = contacts.find((item) => item.id === trigger.contact_id);
    contextParts.push(
      `Contact: ${contact?.full_name ?? trigger.contact_id.slice(0, 8)}`
    );
  }
  if (typeof trigger.company_name === "string") {
    contextParts.push(
      `Company: ${trigger.company_name}${trigger.country ? ` (${trigger.country})` : ""}`
    );
  }

  const canPause = ["pending", "running"].includes(execution.status);
  const canResume = execution.status === "paused";
  const canCancel = ["pending", "running", "paused", "needs_review"].includes(
    execution.status
  );

  return (
    <article className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                execution.status
              )}`}
            >
              {WORKFLOW_EXECUTION_STATUS_LABELS[execution.status]}
            </span>
            <span className="rounded-full bg-surface-container-lowest px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
              {WORKFLOW_TRIGGER_LABELS[execution.trigger_type]}
            </span>
            <span className="text-[10px] text-on-surface-variant">
              Revision {execution.workflow_revision}
            </span>
          </div>
          <p className="mt-1 break-all text-[10px] text-outline">
            Execution {execution.id}
          </p>
          {contextParts.length > 0 ? (
            <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
              {contextParts.join(" | ")}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-on-surface-variant">
              No extra trigger payload recorded.
            </p>
          )}
        </div>
        {canExecute && (canPause || canResume || canCancel) ? (
          <div className="flex flex-wrap gap-1.5">
            {canPause ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAction("pause")}
                className="min-h-8 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface disabled:opacity-50"
              >
                {pending ? "Working..." : "Pause execution"}
              </button>
            ) : null}
            {canResume ? (
              <button
                type="button"
                disabled={busy || !workflowActiveForRevision}
                title={
                  workflowActiveForRevision
                    ? "Resume this paused execution"
                    : "Resume requires the workflow to be active with a current approval for this executed revision."
                }
                onClick={() => void onAction("resume")}
                className="min-h-8 rounded-lg border border-outline-variant/35 px-2.5 text-[10px] font-semibold text-on-surface disabled:opacity-40"
              >
                {pending ? "Working..." : "Resume execution"}
              </button>
            ) : null}
            {canCancel && !confirmingCancel ? (
              <button
                type="button"
                disabled={busy}
                onClick={onAskCancel}
                className="min-h-8 rounded-lg border border-error/30 px-2.5 text-[10px] font-semibold text-error disabled:opacity-50"
              >
                Cancel execution
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {canResume && !workflowActiveForRevision ? (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-900">
          This execution is paused. It can only resume while the workflow is
          active with a current approval for revision {execution.workflow_revision}.
        </p>
      ) : null}

      {confirmingCancel ? (
        <div
          role="alertdialog"
          aria-label="Confirm cancel execution"
          className="mt-2 space-y-2 rounded-xl border border-error/25 bg-error-container/20 p-2.5"
        >
          <p className="text-[11px] font-bold text-error">
            Cancel this workflow execution?
          </p>
          <p className="text-[10px] leading-relaxed text-on-surface-variant">
            Pending or running steps are cancelled. This cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onAction("cancel")}
              className="min-h-8 rounded-lg bg-error px-3 text-[10px] font-bold text-on-error disabled:opacity-50"
            >
              {pending ? "Cancelling..." : "Confirm cancel execution"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDismissCancel}
              className="min-h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface disabled:opacity-50"
            >
              Keep execution
            </button>
          </div>
        </div>
      ) : null}

      {execution.failure_reason ? (
        <p
          role="alert"
          className="mt-2 rounded-xl border border-error/25 bg-error-container/25 px-3 py-2 text-[11px] leading-relaxed text-on-error-container"
        >
          <strong>Recorded reason:</strong> {execution.failure_reason}
        </p>
      ) : null}

      <dl className="mt-2.5 grid grid-cols-1 gap-1.5 text-[10px] text-on-surface-variant sm:grid-cols-2">
        <div>
          <dt className="font-bold uppercase tracking-wide text-outline">
            Requested
          </dt>
          <dd>{formatAutomationDate(execution.requested_at)}</dd>
        </div>
        <div>
          <dt className="font-bold uppercase tracking-wide text-outline">
            Started
          </dt>
          <dd>{formatAutomationDate(execution.started_at)}</dd>
        </div>
        <div>
          <dt className="font-bold uppercase tracking-wide text-outline">
            Completed
          </dt>
          <dd>{formatAutomationDate(execution.completed_at)}</dd>
        </div>
        {execution.paused_at ? (
          <div>
            <dt className="font-bold uppercase tracking-wide text-outline">
              Paused
            </dt>
            <dd>{formatAutomationDate(execution.paused_at)}</dd>
          </div>
        ) : null}
        {execution.cancelled_at ? (
          <div>
            <dt className="font-bold uppercase tracking-wide text-outline">
              Cancelled
            </dt>
            <dd>{formatAutomationDate(execution.cancelled_at)}</dd>
          </div>
        ) : null}
        {execution.next_retry_at ? (
          <div>
            <dt className="font-bold uppercase tracking-wide text-outline">
              Next retry scheduled
            </dt>
            <dd>{formatAutomationDate(execution.next_retry_at)}</dd>
          </div>
        ) : null}
        {execution.current_step_position ? (
          <div>
            <dt className="font-bold uppercase tracking-wide text-outline">
              Current step position
            </dt>
            <dd>
              {execution.current_step_position} of {execution.steps.length}
            </dd>
          </div>
        ) : null}
      </dl>

      {execution.steps.length > 0 ? (
        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Step executions
          </p>
          <ol className="mt-1.5 space-y-2">
            {execution.steps.map((step) => (
              <li
                key={step.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-[11px] font-bold text-on-surface">
                      {step.position}.{" "}
                      {step.label ||
                        WORKFLOW_ACTION_LABELS[step.action_type] ||
                        step.action_type}
                    </p>
                    <p className="text-[10px] text-on-surface-variant">
                      {WORKFLOW_ACTION_LABELS[step.action_type] ??
                        step.action_type.replaceAll("_", " ")}
                      {step.attempt_count > 1
                        ? ` - ${step.attempt_count} attempts`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      WORKFLOW_STEP_STATUS_STYLES[step.status] ?? STEP_STYLES.pending
                    }`}
                  >
                    {WORKFLOW_STEP_STATUS_LABELS[step.status] ?? step.status}
                  </span>
                </div>
                {step.reason ? (
                  <p className="mt-1 text-[10px] leading-relaxed text-on-surface-variant">
                    {step.reason}
                  </p>
                ) : null}
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-outline">
                  {step.started_at ? (
                    <span>Started {formatAutomationDate(step.started_at)}</span>
                  ) : null}
                  {step.completed_at ? (
                    <span>
                      Completed {formatAutomationDate(step.completed_at)}
                    </span>
                  ) : null}
                  {step.next_retry_at ? (
                    <span>Retry {formatAutomationDate(step.next_retry_at)}</span>
                  ) : null}
                </div>
                {step.result ? (
                  <details className="mt-1.5 group">
                    <summary className="cursor-pointer text-[10px] font-semibold text-primary [&::-webkit-details-marker]:hidden">
                      View recorded step result
                    </summary>
                    <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-container-low p-2 text-[10px] text-on-surface-variant">
                      {JSON.stringify(step.result, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </article>
  );
}
