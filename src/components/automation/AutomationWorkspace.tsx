"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_EXECUTION_STATUS_LABELS,
  WORKFLOW_EXECUTION_STATUS_STYLES,
  WORKFLOW_STATUS_LABELS,
  WORKFLOW_STATUS_STYLES,
  WORKFLOW_TRIGGER_LABELS,
  formatAutomationDate,
} from "@/lib/automation-display";
import { formatApiError } from "@/lib/display";
import type { ICP } from "@/lib/business-types";
import type {
  Contact,
  Lead,
  Organisation,
} from "@/lib/intelligence-types";
import type { Campaign } from "@/lib/outreach-types";
import {
  canApproveWorkflows,
  canExecuteWorkflows,
  canManageWorkflows,
  canReadWorkflows,
} from "@/lib/permissions";
import type {
  Workflow,
  WorkflowExecution,
  WorkflowTemplate,
  WorkflowUpdateInput,
} from "@/lib/workflow-types";
import CreateAutomationDialog from "./CreateAutomationDialog";
import FollowUpManager from "./FollowUpManager";
import WorkflowDetail from "./WorkflowDetail";

type Feedback = { kind: "success" | "error"; message: string } | null;
type TabKey = "automations" | "followups";

function actionSuccessMessage(
  action:
    | "submit"
    | "approve"
    | "reject"
    | "activate"
    | "pause"
    | "resume"
    | "archive",
  workflow: Workflow
): string {
  if (action === "submit") {
    return workflow.status === "pending_approval"
      ? "Automation submitted for approval."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  if (action === "approve") {
    return workflow.status === "approved"
      ? "Automation revision approved."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  if (action === "reject") {
    return workflow.status === "draft"
      ? "Automation returned to draft."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  if (action === "activate") {
    return workflow.status === "active"
      ? "Automation is now active."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  if (action === "pause") {
    return workflow.status === "paused"
      ? "Automation paused."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  if (action === "resume") {
    return workflow.status === "active"
      ? "Automation resumed and active."
      : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
  }
  return workflow.status === "archived"
    ? "Automation archived."
    : `Recorded workflow status: ${WORKFLOW_STATUS_LABELS[workflow.status]}.`;
}

export default function AutomationWorkspace() {
  const { api, workspace } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const role = workspace?.role;
  const canRead = canReadWorkflows(role);
  const canManage = canManageWorkflows(role);
  const canApprove = canApproveWorkflows(role);
  const canExecute = canExecuteWorkflows(role);

  const activeTab: TabKey =
    searchParams.get("tab") === "followups" ? "followups" : "automations";
  const selectedWorkflowId = searchParams.get("workflow");
  const focusedCampaignId = searchParams.get("campaign");

  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [executionsByWorkflow, setExecutionsByWorkflow] = useState<
    Record<string, WorkflowExecution[]>
  >({});
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [icps, setIcps] = useState<ICP[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [executionsError, setExecutionsError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createTemplateKey, setCreateTemplateKey] = useState<string | null>(
    null
  );

  const updateQuery = useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(changes).forEach(([key, value]) => {
        if (value === null || value === "") params.delete(key);
        else params.set(key, value);
      });
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const loadAutomationData = useCallback(async () => {
    if (!workspace || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setExecutionsError(null);
    try {
      const base = `/workspaces/${workspace.id}`;
      const results = await Promise.allSettled([
        api.get<WorkflowTemplate[]>(`${base}/workflow-templates`),
        api.getWithMeta<Workflow[]>(`${base}/workflows?limit=200`),
        api.get<Campaign[]>(`${base}/campaigns?limit=200`),
        api.get<Lead[]>(`${base}/leads?limit=200`),
        api.get<Organisation[]>(`${base}/organisations?limit=200`),
        api.get<Contact[]>(`${base}/contacts?limit=200`),
        api.get<ICP>(`${base}/icp`),
      ]);
      const workflowResult = results[1];
      if (workflowResult.status === "rejected") {
        throw workflowResult.reason;
      }
      const workflowList = workflowResult.value.data;
      setTemplates(
        results[0].status === "fulfilled" ? results[0].value : []
      );
      setWorkflows(workflowList);
      setCampaigns(
        results[2].status === "fulfilled" ? results[2].value : []
      );
      setLeads(results[3].status === "fulfilled" ? results[3].value : []);
      setOrganisations(
        results[4].status === "fulfilled" ? results[4].value : []
      );
      setContacts(
        results[5].status === "fulfilled" ? results[5].value : []
      );
      setIcps(
        results[6].status === "fulfilled" && results[6].value
          ? [results[6].value]
          : []
      );

      const executionResults = await Promise.allSettled(
        workflowList.map((workflow) =>
          api.get<WorkflowExecution[]>(
            `${base}/workflows/${encodeURIComponent(
              workflow.id
            )}/executions?limit=50`
          )
        )
      );
      const nextExecutions: Record<string, WorkflowExecution[]> = {};
      let anyExecutionError = false;
      executionResults.forEach((result, index) => {
        const workflowId = workflowList[index].id;
        if (result.status === "fulfilled") {
          nextExecutions[workflowId] = result.value;
        } else {
          nextExecutions[workflowId] = [];
          anyExecutionError = true;
        }
      });
      setExecutionsByWorkflow(nextExecutions);
      if (anyExecutionError) {
        setExecutionsError(
          "Some execution history could not be loaded. Open an automation to retry its execution history."
        );
      }
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load Automation Studio.")
      );
    } finally {
      setLoading(false);
    }
  }, [api, canRead, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAutomationData();
  }, [loadAutomationData]);

  const syncExecutions = useCallback(
    async (workflowId: string) => {
      if (!workspace) return;
      const executions = await api.get<WorkflowExecution[]>(
        `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
          workflowId
        )}/executions?limit=50`
      );
      setExecutionsByWorkflow((current) => ({
        ...current,
        [workflowId]: executions,
      }));
      setExecutionsError(null);
    },
    [api, workspace]
  );

  const refreshWorkflow = useCallback(
    async (workflowId: string) => {
      if (!workspace) return;
      setActionError(null);
      try {
        const [detail, executions] = await Promise.all([
          api.get<Workflow>(
            `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
              workflowId
            )}`
          ),
          api.get<WorkflowExecution[]>(
            `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
              workflowId
            )}/executions?limit=50`
          ),
        ]);
        setWorkflows((current) =>
          current.some((workflow) => workflow.id === workflowId)
            ? current.map((workflow) =>
                workflow.id === workflowId ? detail : workflow
              )
            : [detail, ...current]
        );
        setExecutionsByWorkflow((current) => ({
          ...current,
          [workflowId]: executions,
        }));
        setExecutionsError(null);
      } catch (refreshError) {
        setActionError(
          formatApiError(
            refreshError,
            "Unable to refresh this automation's recorded state."
          )
        );
      }
    },
    [api, workspace]
  );

  const handleSaveWorkflow = async (
    workflowId: string,
    payload: WorkflowUpdateInput
  ): Promise<boolean> => {
    if (!workspace) return false;
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await api.patch<Workflow>(
        `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
          workflowId
        )}`,
        payload
      );
      setWorkflows((current) =>
        current.map((workflow) =>
          workflow.id === workflowId ? updated : workflow
        )
      );
      setFeedback({
        kind: "success",
        message: `Automation saved as revision ${updated.revision} in ${WORKFLOW_STATUS_LABELS[updated.status]} status.`,
      });
      return true;
    } catch (saveError) {
      setActionError(
        formatApiError(saveError, "Unable to save automation settings.")
      );
      return false;
    }
  };

  const handleWorkflowAction = async (
    workflowId: string,
    action:
      | "submit"
      | "approve"
      | "reject"
      | "activate"
      | "pause"
      | "resume"
      | "archive"
  ): Promise<boolean> => {
    if (!workspace) return false;
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await api.post<Workflow>(
        `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
          workflowId
        )}/${action}`,
        {}
      );
      setWorkflows((current) =>
        current.map((workflow) =>
          workflow.id === workflowId ? updated : workflow
        )
      );
      setFeedback({
        kind: "success",
        message: actionSuccessMessage(action, updated),
      });
      try {
        await syncExecutions(updated.id);
      } catch {
        // The action itself is already confirmed; execution refresh can be retried.
      }
      return true;
    } catch (actionFailure) {
      setActionError(
        formatApiError(
          actionFailure,
          `Unable to ${action} this automation.`
        )
      );
      return false;
    }
  };

  const handleExecuteWorkflow = async (
    workflowId: string,
    triggerPayload: Record<string, unknown>
  ): Promise<boolean> => {
    if (!workspace) return false;
    setActionError(null);
    setFeedback(null);
    const randomPart =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const idempotencyKey = `ui:${workflowId}:${randomPart}`.slice(0, 300);
    try {
      const execution = await api.post<WorkflowExecution>(
        `/workspaces/${workspace.id}/workflows/${encodeURIComponent(
          workflowId
        )}/execute`,
        {
          idempotency_key: idempotencyKey,
          trigger_payload: triggerPayload,
        }
      );
      await syncExecutions(workflowId).catch(() => {});
      setFeedback({
        kind: "success",
        message: `Execution requested. Recorded status: ${
          WORKFLOW_EXECUTION_STATUS_LABELS[execution.status] ??
          execution.status
        }.`,
      });
      return true;
    } catch (executeFailure) {
      setActionError(
        formatApiError(executeFailure, "Unable to run this automation now.")
      );
      return false;
    }
  };

  const handleExecutionAction = async (
    workflowId: string,
    executionId: string,
    action: "pause" | "resume" | "cancel",
    comment?: string
  ): Promise<boolean> => {
    if (!workspace) return false;
    setActionError(null);
    setFeedback(null);
    try {
      const updated = await api.post<WorkflowExecution>(
        `/workspaces/${workspace.id}/workflow-executions/${encodeURIComponent(
          executionId
        )}/${action}`,
        comment ? { comment } : {}
      );
      await syncExecutions(workflowId).catch(() => {});
      setFeedback({
        kind: "success",
        message: `Execution ${
          action === "pause"
            ? "pause requested"
            : action === "resume"
              ? "resume requested"
              : "cancellation requested"
        }. Recorded status: ${
          WORKFLOW_EXECUTION_STATUS_LABELS[updated.status] ?? updated.status
        }.`,
      });
      return true;
    } catch (executionFailure) {
      setActionError(
        formatApiError(
          executionFailure,
          `Unable to ${action} this execution.`
        )
      );
      return false;
    }
  };

  const handleCreated = (created: Workflow) => {
    setWorkflows((current) => [created, ...current]);
    setExecutionsByWorkflow((current) => ({ ...current, [created.id]: [] }));
    setCreateOpen(false);
    setCreateTemplateKey(null);
    setActionError(null);
    setFeedback({
      kind: "success",
      message:
        "Draft automation created. Submit it for approval before activation.",
    });
    updateQuery({
      tab: null,
      campaign: null,
      workflow: created.id,
    });
  };

  const openCreateDialog = (templateKey?: string) => {
    setCreateTemplateKey(templateKey ?? null);
    setCreateOpen(true);
  };

  const switchTab = (next: TabKey) => {
    setActionError(null);
    if (next === "followups") {
      updateQuery({ tab: "followups", workflow: null, campaign: null });
    } else {
      updateQuery({ tab: null, workflow: null, campaign: null });
    }
  };

  const selectedWorkflow = selectedWorkflowId
    ? workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? null
    : null;
  const selectedExecutions = selectedWorkflowId
    ? executionsByWorkflow[selectedWorkflowId] ?? []
    : [];

  const activeWorkflows = useMemo(
    () => workflows.filter((workflow) => workflow.status === "active"),
    [workflows]
  );
  const pausedWorkflows = useMemo(
    () => workflows.filter((workflow) => workflow.status === "paused"),
    [workflows]
  );
  const draftWorkflows = useMemo(
    () => workflows.filter((workflow) => workflow.status === "draft"),
    [workflows]
  );
  const pendingApprovalWorkflows = useMemo(
    () =>
      workflows.filter((workflow) => workflow.status === "pending_approval"),
    [workflows]
  );

  const allExecutions = useMemo(
    () =>
      workflows
        .flatMap((workflow) =>
          (executionsByWorkflow[workflow.id] ?? []).map((execution) => ({
            execution,
            workflow,
          }))
        )
        .sort((a, b) =>
          b.execution.requested_at.localeCompare(a.execution.requested_at)
        ),
    [executionsByWorkflow, workflows]
  );
  const attentionExecutions = useMemo(
    () =>
      allExecutions.filter(({ execution }) =>
        ["failed", "blocked", "needs_review"].includes(execution.status)
      ),
    [allExecutions]
  );
  const recentExecutions = allExecutions.slice(0, 4);

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-sm text-on-surface-variant">
        Select or create a workspace to open Automation Studio.
      </div>
    );
  }

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-error/25 bg-error-container/30 p-5 text-xs text-on-error-container">
        Your role does not include workflow access. Ask a workspace Owner or
        Admin.
      </div>
    );
  }

  const showWorkflowDetail =
    activeTab === "automations" && Boolean(selectedWorkflowId);
  const showFollowUpDetail =
    activeTab === "followups" && Boolean(focusedCampaignId);
  const showTabbedLanding = !showWorkflowDetail && !showFollowUpDetail;

  return (
    <div className="space-y-4 sm:space-y-5">
      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-3 right-3 z-50 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-sm ${
            feedback.kind === "success"
              ? "bg-inverse-surface text-inverse-on-surface"
              : "bg-error-container text-on-error-container"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {showTabbedLanding ? (
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                Automation Studio
              </p>
              <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
                Automate follow-up safely
              </h2>
              {activeTab === "automations" ? (
                <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
                  Choose a useful automation, review its supported steps and
                  safeguards, activate it explicitly and monitor only recorded
                  runs. Nothing is sent just because an automation exists.
                </p>
              ) : (
                <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
                  Manage campaign-specific follow-up sequences and review
                  recorded recipient safeguards.
                </p>
              )}
            </div>
            {activeTab === "automations" ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadAutomationData()}
                  disabled={loading}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50"
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      loading ? "animate-spin" : ""
                    }`}
                    aria-hidden="true"
                  >
                    refresh
                  </span>
                  Refresh
                </button>
                {canManage ? (
                  <button
                    type="button"
                    onClick={() => openCreateDialog()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary hover:bg-primary-container"
                  >
                    <span
                      className="material-symbols-outlined text-[16px]"
                      aria-hidden="true"
                    >
                      add
                    </span>
                    New automation
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div
            role="tablist"
            aria-label="Automation Studio sections"
            className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-surface-container-low p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "automations"}
              onClick={() => switchTab("automations")}
              className={`min-h-10 rounded-lg px-3 text-[11px] font-bold transition-colors ${
                activeTab === "automations"
                  ? "bg-surface-container-lowest text-on-surface shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  smart_toy
                </span>
                Automations
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "followups"}
              onClick={() => switchTab("followups")}
              className={`min-h-10 rounded-lg px-3 text-[11px] font-bold transition-colors ${
                activeTab === "followups"
                  ? "bg-surface-container-lowest text-on-surface shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  forward_to_inbox
                </span>
                Follow-ups
              </span>
            </button>
          </div>

          {activeTab === "automations" ? (
            <>
              <p className="mt-3 rounded-xl border border-primary/20 bg-primary-fixed/25 px-3 py-2.5 text-[11px] leading-relaxed text-on-primary-fixed-variant">
                Workflow actions use the existing engine and reuse campaign,
                lead, contact and delivery safeguards. Activation is explicit;
                approval is never skipped and automatic replies are not
                supported.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                    Active
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                    {activeWorkflows.length}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    Running when triggered
                  </p>
                </div>
                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                    Paused
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                    {pausedWorkflows.length}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    Not triggered while paused
                  </p>
                </div>
                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                    Drafts
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                    {draftWorkflows.length}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    {pendingApprovalWorkflows.length} awaiting approval
                  </p>
                </div>
                <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                    Attention
                  </p>
                  <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                    {attentionExecutions.length}
                  </p>
                  <p className="text-[10px] text-on-surface-variant">
                    Failed, blocked or review
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {showWorkflowDetail ? (
        loading && !selectedWorkflow ? (
          <div className="space-y-3" aria-label="Loading automation">
            <div className="h-40 animate-pulse rounded-2xl bg-surface-container-lowest" />
            <div className="h-56 animate-pulse rounded-2xl bg-surface-container-lowest" />
          </div>
        ) : !selectedWorkflow ? (
          <div
            role="alert"
            className="rounded-2xl border border-error/25 bg-error-container/20 p-5 text-xs text-on-error-container"
          >
            <p className="font-bold">Automation not found</p>
            <p className="mt-1 leading-relaxed">
              This automation may have been removed or the link may be invalid.
            </p>
            <button
              type="button"
              onClick={() =>
                updateQuery({ workflow: null, campaign: null, tab: null })
              }
              className="mt-3 min-h-9 rounded-xl bg-primary px-3 text-[11px] font-semibold text-on-primary"
            >
              Back to automations
            </button>
          </div>
        ) : (
          <WorkflowDetail
            key={selectedWorkflow.id}
            workflow={selectedWorkflow}
            executions={selectedExecutions}
            templates={templates}
            campaigns={campaigns}
            leads={leads}
            organisations={organisations}
            contacts={contacts}
            icps={icps}
            canManage={canManage}
            canApprove={canApprove}
            canExecute={canExecute}
            actionError={actionError}
            onBack={() => {
              setActionError(null);
              updateQuery({ workflow: null, campaign: null });
            }}
            onRefresh={() => refreshWorkflow(selectedWorkflow.id)}
            onSave={handleSaveWorkflow}
            onAction={handleWorkflowAction}
            onExecute={handleExecuteWorkflow}
            onExecutionAction={handleExecutionAction}
          />
        )
      ) : null}

      {activeTab === "followups" ? (
        <FollowUpManager
          focusCampaignId={focusedCampaignId}
          onSelectCampaign={(campaignId) => {
            setActionError(null);
            updateQuery({
              tab: "followups",
              campaign: campaignId,
              workflow: null,
            });
          }}
        />
      ) : null}

      {activeTab === "automations" && !showWorkflowDetail ? (
        <>
          {loading ? (
            <div className="space-y-3" aria-label="Loading automations">
              <div className="h-32 animate-pulse rounded-2xl bg-surface-container-lowest" />
              <div className="h-44 animate-pulse rounded-2xl bg-surface-container-lowest" />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadAutomationData()}
                className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-on-surface">
                      Your automations
                    </h3>
                    <p className="mt-0.5 text-[11px] text-on-surface-variant">
                      {workflows.length} saved automation
                      {workflows.length === 1 ? "" : "s"} in this workspace
                    </p>
                  </div>
                </div>

                {workflows.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-outline-variant/35 bg-surface-container-low p-6 text-center">
                    <span
                      className="material-symbols-outlined text-3xl text-outline"
                      aria-hidden="true"
                    >
                      smart_toy
                    </span>
                    <p className="mt-2 text-xs font-bold text-on-surface">
                      No automations yet
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-on-surface-variant">
                      Start from a supported preset below. You can save a draft,
                      review its settings and submit it for approval when
                      ready.
                    </p>
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => openCreateDialog()}
                        className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-4 text-[11px] font-bold text-on-primary"
                      >
                        New automation
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {workflows.map((workflow) => {
                      const executions =
                        executionsByWorkflow[workflow.id] ?? [];
                      const latest = executions[0] ?? null;
                      const needsAttention =
                        latest &&
                        ["failed", "blocked", "needs_review"].includes(
                          latest.status
                        );
                      return (
                        <button
                          key={workflow.id}
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            updateQuery({
                              workflow: workflow.id,
                              tab: null,
                              campaign: null,
                            });
                          }}
                          className="w-full rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3.5 text-left transition-colors hover:bg-surface-container-low"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="min-w-0 break-words text-sm font-extrabold text-on-surface">
                              {workflow.name}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${WORKFLOW_STATUS_STYLES[workflow.status]}`}
                            >
                              {WORKFLOW_STATUS_LABELS[workflow.status]}
                            </span>
                          </div>
                          {workflow.description ? (
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-on-surface-variant">
                              {workflow.description}
                            </p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                              {WORKFLOW_TRIGGER_LABELS[workflow.trigger_type]}
                            </span>
                            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                              {workflow.steps.length} step
                              {workflow.steps.length === 1 ? "" : "s"}
                            </span>
                            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                              Revision {workflow.revision}
                            </span>
                            {needsAttention && latest ? (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  WORKFLOW_EXECUTION_STATUS_STYLES[
                                    latest.status
                                  ]
                                }`}
                              >
                                Needs attention:{" "}
                                {
                                  WORKFLOW_EXECUTION_STATUS_LABELS[
                                    latest.status
                                  ]
                                }
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-2 text-[10px] text-on-surface-variant">
                            {latest
                              ? `Latest recorded execution: ${
                                  WORKFLOW_EXECUTION_STATUS_LABELS[
                                    latest.status
                                  ]
                                } on ${formatAutomationDate(
                                  latest.requested_at
                                )}`
                              : "No executions recorded yet"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {executionsError ? (
                <p
                  role="alert"
                  className="rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
                >
                  {executionsError}
                </p>
              ) : null}

              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                <div>
                  <h3 className="text-sm font-extrabold text-on-surface">
                    Recent execution activity
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                    Recorded executions only. Counts and statuses come from
                    shared workspace data; no success rates or time savings are
                    calculated.
                  </p>
                </div>
                {recentExecutions.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
                    No workflow executions have been recorded yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {recentExecutions.map(({ execution, workflow }) => (
                      <button
                        key={execution.id}
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          updateQuery({
                            workflow: workflow.id,
                            tab: null,
                            campaign: null,
                          });
                        }}
                        className="w-full rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-left hover:bg-surface-container"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 break-words text-xs font-bold text-on-surface">
                            {workflow.name}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              WORKFLOW_EXECUTION_STATUS_STYLES[
                                execution.status
                              ]
                            }`}
                          >
                            {WORKFLOW_EXECUTION_STATUS_LABELS[
                              execution.status
                            ]}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-on-surface-variant">
                          {WORKFLOW_TRIGGER_LABELS[execution.trigger_type]} on{" "}
                          {formatAutomationDate(execution.requested_at)}
                        </p>
                        {execution.failure_reason ? (
                          <p className="mt-1 text-[10px] leading-relaxed text-error">
                            {execution.failure_reason}
                          </p>
                        ) : null}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {attentionExecutions.length > 0 ? (
                <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
                  <h3 className="text-sm font-extrabold text-amber-950">
                    Runs needing attention
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900">
                    These executions are failed, blocked or waiting for human
                    review. Open the automation to inspect recorded step
                    details.
                  </p>
                  <ul className="mt-2.5 space-y-2">
                    {attentionExecutions.slice(0, 3).map(
                      ({ execution, workflow }) => (
                        <li key={execution.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              updateQuery({
                                workflow: workflow.id,
                                tab: null,
                                campaign: null,
                              });
                            }}
                            className="w-full rounded-xl border border-amber-200 bg-white/70 p-2.5 text-left"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-amber-950">
                                {workflow.name}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  WORKFLOW_EXECUTION_STATUS_STYLES[
                                    execution.status
                                  ]
                                }`}
                              >
                                {
                                  WORKFLOW_EXECUTION_STATUS_LABELS[
                                    execution.status
                                  ]
                                }
                              </span>
                            </div>
                            {execution.failure_reason ? (
                              <p className="mt-1 text-[10px] leading-relaxed text-amber-900">
                                {execution.failure_reason}
                              </p>
                            ) : null}
                          </button>
                        </li>
                      )
                    )}
                  </ul>
                </section>
              ) : null}

              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                <div>
                  <h3 className="text-sm font-extrabold text-on-surface">
                    Recommended presets
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                    These presets come from the current workflow-template API.
                    Each uses only supported trigger and step contracts.
                  </p>
                </div>
                {templates.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
                    No supported automation templates are available from the
                    current API.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {templates.map((template) => (
                      <article
                        key={template.key}
                        className="flex flex-col rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 break-words text-xs font-bold text-on-surface">
                            {template.name}
                          </p>
                          <span className="rounded-full bg-surface-container-lowest px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                            {WORKFLOW_TRIGGER_LABELS[template.trigger_type]}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                          {template.description}
                        </p>
                        <ul className="mt-2 space-y-1 text-[10px] leading-relaxed text-on-surface-variant">
                          {template.steps.map((step, index) => (
                            <li
                              key={`${template.key}-${index}-${step.action_type}`}
                              className="flex items-start gap-1"
                            >
                              <span
                                className="material-symbols-outlined mt-0.5 text-[13px] text-primary"
                                aria-hidden="true"
                              >
                                check_circle
                              </span>
                              <span>
                                {step.label ||
                                  WORKFLOW_ACTION_LABELS[step.action_type] ||
                                  step.action_type}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-3 flex flex-1 items-end justify-end">
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => openCreateDialog(template.key)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-fixed/40 px-3 text-[11px] font-bold text-on-primary-fixed-variant hover:bg-primary-fixed"
                            >
                              Use preset
                              <span
                                className="material-symbols-outlined text-[15px]"
                                aria-hidden="true"
                              >
                                arrow_forward
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-on-surface">
                      Follow-up timing belongs to each campaign
                    </h3>
                    <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant">
                      The supported way to follow up after an initial message or
                      wait when there is no reply is the optional finite
                      follow-up sequence attached to a campaign. Manage timing,
                      sequence templates and recipient safeguards under
                      Follow-ups without creating a second sequence model or
                      bypassing campaign approval.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab("followups")}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                  >
                    Manage follow-ups
                    <span
                      className="material-symbols-outlined text-[15px]"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-4 sm:p-5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
                  Not available in this release
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                  These ideas are shown separately so they are not mistaken for
                  activatable features. The current backend does not provide
                  contracts for them.
                </p>
                <ul className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] leading-relaxed text-on-surface-variant sm:grid-cols-2">
                  <li>- Automatic email replies, negotiation or reply drafting.</li>
                  <li>- Custom triggers beyond manual, campaign approved or prospect qualified.</li>
                  <li>- Arbitrary branching graphs, scripts or user-written conditions.</li>
                  <li>- SMS, WhatsApp or other messaging channels besides email delivery.</li>
                  <li>- Standalone reminder/notification automations; review hand-offs stay in the workspace.</li>
                  <li>- Follow-up timing as a workflow trigger; timing is configured on campaign follow-up sequences.</li>
                </ul>
              </section>
            </>
          )}
        </>
      ) : null}

      {createOpen ? (
        <CreateAutomationDialog
          templates={templates}
          campaigns={campaigns}
          icps={icps}
          initialTemplateKey={createTemplateKey}
          onClose={() => {
            setCreateOpen(false);
            setCreateTemplateKey(null);
          }}
          onCreated={handleCreated}
        />
      ) : null}
    </div>
  );
}
