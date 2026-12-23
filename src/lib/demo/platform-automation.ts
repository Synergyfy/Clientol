import type { Workflow, WorkflowExecution, WorkflowTriggerType } from "@/lib/workflow-types";

import type { DemoStoreState } from "./demo-api";
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsRange,
  type AnalyticsRange,
  type AnalyticsRangeKey,
} from "./platform-analytics";
import {
  PLATFORM_AI_SERVICE_INTEGRATION_LABELS,
  PLATFORM_AI_SERVICE_OPERATIONAL_LABELS,
  PLATFORM_AI_SERVICES,
  PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS,
  type PlatformAiServiceRecord,
  type PlatformAutomationIssue,
  type PlatformAutomationIssueCategory,
  type PlatformAutomationIssueSeverity,
  type PlatformAutomationIssueStatus,
} from "./platform-a5-data";
import type { PlatformAdminNote } from "./platform-admin-data";
import type { SeriesPoint } from "./platform-admin-metrics";
import {
  resolveWorkspaceContext,
  type OutreachWorkspaceContext,
} from "./platform-outreach";
import { timestampInRange } from "./platform-usage";

export const AUTOMATION_RANGE_OPTIONS = ANALYTICS_RANGE_OPTIONS;
export type AutomationRangeKey = AnalyticsRangeKey;
export type AutomationRange = AnalyticsRange;
export const getAutomationRange = getAnalyticsRange;

export const WORKFLOW_STATUS_OPTIONS = [
  "draft",
  "pending_approval",
  "approved",
  "active",
  "paused",
  "archived",
] as const;
export const WORKFLOW_TRIGGER_OPTIONS: WorkflowTriggerType[] = [
  "manual",
  "campaign_approved",
  "prospect_qualified",
];
export const EXECUTION_STATUS_OPTIONS = [
  "pending",
  "running",
  "paused",
  "needs_review",
  "blocked",
  "failed",
  "completed",
  "cancelled",
] as const;

function maxTimestamp(timestamps: (string | null | undefined)[]): string | null {
  const valid = timestamps.filter((value): value is string => Boolean(value));
  if (valid.length === 0) return null;
  return valid.reduce((latest, candidate) =>
    new Date(candidate).getTime() > new Date(latest).getTime()
      ? candidate
      : latest
  );
}

export interface WorkflowMonitorRow {
  workflow: Workflow;
  workspace: OutreachWorkspaceContext;
  executions: WorkflowExecution[];
  executionCount: number;
  successfulExecutions: number;
  failedExecutions: number;
  runningExecutions: number;
  lastExecutionAt: string | null;
  lastError: string | null;
  lastActivityAt: string;
}

export function getWorkflowRows(state: DemoStoreState): WorkflowMonitorRow[] {
  return state.workflows.map((workflow) => {
    const executions = state.workflowExecutions[workflow.id] ?? [];
    const lastExecutionAt = maxTimestamp(
      executions.map((execution) => execution.requested_at)
    );
    const latestFailure = executions
      .filter(
        (execution) =>
          execution.failure_reason ||
          execution.steps.some((step) => step.reason && ["failed", "blocked"].includes(step.status))
      )
      .slice()
      .sort((a, b) => b.requested_at.localeCompare(a.requested_at))[0];
    const failedStep = latestFailure?.steps.find(
      (step) => step.reason && ["failed", "blocked"].includes(step.status)
    );
    return {
      workflow,
      workspace: resolveWorkspaceContext(state, workflow.workspace_id),
      executions,
      executionCount: executions.length,
      successfulExecutions: executions.filter(
        (execution) => execution.status === "completed"
      ).length,
      failedExecutions: executions.filter(
        (execution) => execution.status === "failed"
      ).length,
      runningExecutions: executions.filter(
        (execution) => execution.status === "running"
      ).length,
      lastExecutionAt,
      lastError:
        latestFailure?.failure_reason ?? failedStep?.reason ?? null,
      lastActivityAt:
        maxTimestamp([workflow.updated_at, workflow.created_at, lastExecutionAt]) ??
        workflow.updated_at,
    };
  });
}

export function workflowInRange(
  row: WorkflowMonitorRow,
  range: AutomationRange
): boolean {
  return [
    row.workflow.created_at,
    row.workflow.updated_at,
    row.lastExecutionAt,
  ].some(
    (value) => Boolean(value) && timestampInRange(value as string, range.from, range.to)
  );
}

export interface ExecutionMonitorRow {
  execution: WorkflowExecution;
  workflow: Workflow | null;
  workflowName: string;
  workspace: OutreachWorkspaceContext;
  triggerType: WorkflowTriggerType;
  startTime: string | null;
  completionTime: string | null;
  durationMs: number | null;
  stepsCompleted: number;
  totalSteps: number;
  failedStep: {
    position: number;
    label: string;
    actionType: string;
    status: string;
    reason: string | null;
  } | null;
  errorSummary: string | null;
}

export function getExecutionRows(
  state: DemoStoreState
): ExecutionMonitorRow[] {
  const rows: ExecutionMonitorRow[] = [];
  Object.values(state.workflowExecutions).forEach((executions) => {
    executions.forEach((execution) => {
      const workflow =
        state.workflows.find((item) => item.id === execution.workflow_id) ??
        null;
      const failedStep = execution.steps.find((step) =>
        ["failed", "blocked"].includes(step.status)
      );
      const durationMs =
        execution.started_at && execution.completed_at
          ? Math.max(
              0,
              new Date(execution.completed_at).getTime() -
                new Date(execution.started_at).getTime()
            )
          : null;
      rows.push({
        execution,
        workflow,
        workflowName: workflow?.name ?? execution.workflow_id,
        workspace: resolveWorkspaceContext(state, execution.workspace_id),
        triggerType: execution.trigger_type,
        startTime: execution.started_at ?? execution.requested_at,
        completionTime: execution.completed_at ?? null,
        durationMs,
        stepsCompleted: execution.steps.filter(
          (step) => step.status === "completed"
        ).length,
        totalSteps: execution.steps.length,
        failedStep: failedStep
          ? {
              position: failedStep.position,
              label: failedStep.label ?? failedStep.action_type,
              actionType: failedStep.action_type,
              status: failedStep.status,
              reason: failedStep.reason ?? null,
            }
          : null,
        errorSummary:
          execution.failure_reason ?? failedStep?.reason ?? null,
      });
    });
  });
  return rows.sort((a, b) =>
    b.execution.requested_at.localeCompare(a.execution.requested_at)
  );
}

export interface AiServiceMonitorRow {
  service: PlatformAiServiceRecord;
  requestCount: number | null;
  successCount: number | null;
  failureCount: number | null;
  lastActivityAt: string | null;
  errorRate: number | null;
  creditUsage: number | null;
}

export function getAiServiceRows(
  state: DemoStoreState,
  range: AutomationRange
): AiServiceMonitorRow[] {
  return PLATFORM_AI_SERVICES.map((service) => {
    let requestCount: number | null = null;
    let successCount: number | null = null;
    let failureCount: number | null = null;
    let lastActivityAt: string | null = null;

    if (service.telemetrySource === "workflow_plans") {
      const plans = state.workflowPlans.filter((plan) =>
        timestampInRange(plan.updated_at, range.from, range.to)
      );
      requestCount = plans.length;
      successCount = plans.filter((plan) => Boolean(plan.plan_data)).length;
      failureCount = null;
      lastActivityAt = maxTimestamp(plans.map((plan) => plan.updated_at));
    } else if (service.telemetrySource === "predictions") {
      const predictions = Object.values(state.predictions).filter((prediction) =>
        timestampInRange(prediction.created_at, range.from, range.to)
      );
      requestCount = predictions.length;
      lastActivityAt = maxTimestamp(
        predictions.map((prediction) => prediction.created_at)
      );
    } else if (service.telemetrySource === "reply_classifications") {
      const classifications = Object.values(state.replyClassifications)
        .flat()
        .filter((classification) =>
          timestampInRange(classification.classified_at, range.from, range.to)
        );
      requestCount = classifications.length;
      lastActivityAt = maxTimestamp(
        classifications.map((classification) => classification.classified_at)
      );
    }

    return {
      service,
      requestCount,
      successCount,
      failureCount,
      lastActivityAt,
      errorRate: null,
      creditUsage: null,
    };
  });
}

export interface AutomationIssueRow {
  issue: PlatformAutomationIssue;
  workspace: OutreachWorkspaceContext;
  workflowName: string | null;
  executionLabel: string | null;
  serviceName: string | null;
}

export function getAutomationIssueRows(
  state: DemoStoreState
): AutomationIssueRow[] {
  return state.platformAdmin.automationIssues
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .map((issue) => ({
      issue,
      workspace: resolveWorkspaceContext(state, issue.workspaceId),
      workflowName:
        state.workflows.find((workflow) => workflow.id === issue.workflowId)
          ?.name ?? null,
      executionLabel: issue.executionId,
      serviceName:
        PLATFORM_AI_SERVICES.find((service) => service.id === issue.serviceId)
          ?.name ?? null,
    }));
}

export interface AutomationSummary {
  totalWorkflows: number;
  activeWorkflows: number;
  pausedWorkflows: number;
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  runningExecutions: number;
  aiRequests: number;
  aiProcessingFailures: number;
  creditsConsumedByAiAutomation: number | null;
  customersUsingAutomation: number;
  operationalIssuesRequiringAttention: number;
}

export function computeAutomationSummary(
  state: DemoStoreState,
  range: AutomationRange
): AutomationSummary {
  const workflows = state.workflows;
  const executions = getExecutionRows(state).filter((row) =>
    timestampInRange(row.execution.requested_at, range.from, range.to)
  );
  const aiRequests = state.platformAdmin.users.reduce(
    (sum, user) =>
      sum +
      user.usageEvents
        .filter(
          (event) =>
            event.metric === "aiRequests" &&
            timestampInRange(event.timestamp, range.from, range.to)
        )
        .reduce((eventSum, event) => eventSum + event.amount, 0),
    0
  );
  const issuesInRange = state.platformAdmin.automationIssues.filter((issue) =>
    timestampInRange(issue.timestamp, range.from, range.to)
  );
  return {
    totalWorkflows: workflows.length,
    activeWorkflows: workflows.filter((workflow) => workflow.status === "active")
      .length,
    pausedWorkflows: workflows.filter((workflow) => workflow.status === "paused")
      .length,
    totalExecutions: executions.length,
    successfulExecutions: executions.filter(
      (row) => row.execution.status === "completed"
    ).length,
    failedExecutions: executions.filter(
      (row) => row.execution.status === "failed"
    ).length,
    runningExecutions: executions.filter(
      (row) => row.execution.status === "running"
    ).length,
    aiRequests,
    aiProcessingFailures: issuesInRange.filter((issue) =>
      ["ai_request_failure", "ai_provider_unavailable"].includes(issue.category)
    ).length,
    // The demo credit ledger does not attribute consumption to AI/automation.
    creditsConsumedByAiAutomation: null,
    customersUsingAutomation: state.platformAdmin.users.filter(
      (user) => user.usage.automationExecutions > 0
    ).length,
    operationalIssuesRequiringAttention: issuesInRange.filter(
      (issue) => issue.status === "open"
    ).length,
  };
}

export interface AutomationOverviewData {
  executionActivity: SeriesPoint[];
  executionStatusDistribution: { label: string; value: number; display: string }[];
  workflowUsageByWorkspace: { label: string; value: number; display: string }[];
  aiRequestActivity: SeriesPoint[];
  creditConsumptionActivity: SeriesPoint[];
  totalCreditsConsumedInRange: number;
  recentExecutions: ExecutionMonitorRow[];
  recentFailures: ExecutionMonitorRow[];
  openIssues: AutomationIssueRow[];
}

function formatStatusLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getAutomationOverviewData(
  state: DemoStoreState,
  range: AutomationRange,
  buckets: { start: Date; end: Date; label: string }[]
): AutomationOverviewData {
  const allExecutions = getExecutionRows(state);
  const executionsInRange = allExecutions.filter((row) =>
    timestampInRange(row.execution.requested_at, range.from, range.to)
  );
  const statusCounts = new Map<string, number>();
  executionsInRange.forEach((row) => {
    statusCounts.set(
      row.execution.status,
      (statusCounts.get(row.execution.status) ?? 0) + 1
    );
  });
  const workspaceCounts = new Map<string, number>();
  executionsInRange.forEach((row) => {
    workspaceCounts.set(
      row.workspace.workspaceName,
      (workspaceCounts.get(row.workspace.workspaceName) ?? 0) + 1
    );
  });
  const issuesInRange = getAutomationIssueRows(state).filter((row) =>
    timestampInRange(row.issue.timestamp, range.from, range.to)
  );

  const sumCredits = (from: Date, to: Date) =>
    state.platformAdmin.users.reduce(
      (sum, user) =>
        sum +
        user.creditEvents
          .filter(
            (event) =>
              event.type === "consumed" &&
              timestampInRange(event.timestamp, from, to)
          )
          .reduce((eventSum, event) => eventSum + event.amount, 0),
      0
    );

  return {
    executionActivity: buckets.map((bucket) => ({
      label: bucket.label,
      value: executionsInRange.filter((row) =>
        timestampInRange(row.execution.requested_at, bucket.start, bucket.end)
      ).length,
    })),
    executionStatusDistribution: [...statusCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([status, count]) => ({
        label: formatStatusLabel(status),
        value: count,
        display: count.toLocaleString("en-US"),
      })),
    workflowUsageByWorkspace: [...workspaceCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => ({
        label,
        value: count,
        display: count.toLocaleString("en-US"),
      })),
    aiRequestActivity: buckets.map((bucket) => ({
      label: bucket.label,
      value: state.platformAdmin.users.reduce(
        (sum, user) =>
          sum +
          user.usageEvents
            .filter(
              (event) =>
                event.metric === "aiRequests" &&
                timestampInRange(event.timestamp, bucket.start, bucket.end)
            )
            .reduce((eventSum, event) => eventSum + event.amount, 0),
        0
      ),
    })),
    creditConsumptionActivity: buckets.map((bucket) => ({
      label: bucket.label,
      value: sumCredits(bucket.start, bucket.end),
    })),
    totalCreditsConsumedInRange: sumCredits(range.from, range.to),
    recentExecutions: executionsInRange.slice(0, 5),
    recentFailures: executionsInRange
      .filter((row) =>
        ["failed", "blocked"].includes(row.execution.status)
      )
      .slice(0, 5),
    openIssues: issuesInRange.filter((row) => row.issue.status === "open"),
  };
}

export function getWorkflowNotes(
  state: DemoStoreState,
  workflowId: string
): PlatformAdminNote[] {
  return state.platformAdmin.workflowNotes[workflowId] ?? [];
}

export {
  PLATFORM_AI_SERVICE_INTEGRATION_LABELS,
  PLATFORM_AI_SERVICE_OPERATIONAL_LABELS,
  PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS,
  PLATFORM_AI_SERVICES,
};
export type {
  PlatformAiServiceRecord,
  PlatformAutomationIssue,
  PlatformAutomationIssueCategory,
  PlatformAutomationIssueSeverity,
  PlatformAutomationIssueStatus,
};
