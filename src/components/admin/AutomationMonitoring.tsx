"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminActionButton,
  AdminBarList,
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminEmptyState,
  AdminLineChart,
  AdminMetricCard,
  AdminPagination,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
  useAdminClientNow,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { refreshDemoStore, useDemoStore } from "@/lib/demo/demo-api";
import {
  AUTOMATION_RANGE_OPTIONS,
  computeAutomationSummary,
  EXECUTION_STATUS_OPTIONS,
  getAiServiceRows,
  getAutomationIssueRows,
  getAutomationOverviewData,
  getAutomationRange,
  getExecutionRows,
  getWorkflowNotes,
  getWorkflowRows,
  PLATFORM_AI_SERVICE_INTEGRATION_LABELS,
  PLATFORM_AI_SERVICE_OPERATIONAL_LABELS,
  PLATFORM_AI_SERVICES,
  PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS,
  PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS,
  WORKFLOW_STATUS_OPTIONS,
  WORKFLOW_TRIGGER_OPTIONS,
  workflowInRange,
  type AutomationRangeKey,
} from "@/lib/demo/platform-automation";
import {
  automationIssueOperations,
  workflowOperations,
} from "@/lib/demo/platform-a5-operations";
import {
  type PlatformAutomationIssueCategory,
  type PlatformAutomationIssueSeverity,
  type PlatformAutomationIssueStatus,
} from "@/lib/demo/platform-a5-data";
import { getAnalyticsBuckets } from "@/lib/demo/platform-analytics";
import { getAuditEntries } from "@/lib/demo/platform-outreach";
import { timestampInRange } from "@/lib/demo/platform-usage";
import type { WorkflowStatus, WorkflowTriggerType } from "@/lib/workflow-types";

const PAGE_SIZE = 6;
const WORKFLOW_SORT_OPTIONS = [
  { value: "activity_desc", label: "Last activity (newest)" },
  { value: "activity_asc", label: "Last activity (oldest)" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "executions_desc", label: "Executions (high → low)" },
  { value: "created_desc", label: "Created (newest)" },
];
const EXECUTION_SORT_OPTIONS = [
  { value: "requested_desc", label: "Requested (newest)" },
  { value: "requested_asc", label: "Requested (oldest)" },
  { value: "status_asc", label: "Status A–Z" },
];
const TRIGGER_LABELS: Record<WorkflowTriggerType, string> = {
  manual: "Manual",
  campaign_approved: "Campaign approved",
  prospect_qualified: "Prospect qualified",
};

type TabKey = "overview" | "workflows" | "executions" | "ai" | "issues";
type WorkflowTab = "overview" | "executions" | "notes";
type ConfirmMode =
  | "wf_pause"
  | "wf_resume"
  | "wf_disable"
  | "wf_enable"
  | "issue_resolve"
  | null;

const workflowTone = (status: WorkflowStatus) =>
  status === "active"
    ? "green"
    : status === "paused"
      ? "amber"
      : status === "archived"
        ? "red"
        : status === "approved" || status === "pending_approval"
          ? "indigo"
          : "slate";

const executionTone = (status: string) =>
  status === "completed"
    ? "green"
    : status === "failed"
      ? "red"
      : status === "blocked"
        ? "amber"
        : status === "running"
          ? "indigo"
          : status === "needs_review" || status === "paused"
            ? "amber"
            : "slate";

const issueStatusTone = (status: PlatformAutomationIssueStatus) =>
  status === "resolved" ? "green" : status === "reviewed" ? "indigo" : "amber";

const issueSeverityTone = (severity: PlatformAutomationIssueSeverity) =>
  severity === "critical" || severity === "high"
    ? "red"
    : severity === "medium"
      ? "amber"
      : "slate";

const serviceTone = (status: string) =>
  status === "operational"
    ? "green"
    : status === "simulated"
      ? "indigo"
      : status === "degraded" || status === "configuration_required"
        ? "amber"
        : status === "unavailable" || status === "error"
          ? "red"
          : "slate";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "Not available";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes}m ${seconds}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "Unavailable";
  }
}

export default function AutomationMonitoring() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [workflowTab, setWorkflowTab] = useState<WorkflowTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [workflowNote, setWorkflowNote] = useState("");
  const [issueNote, setIssueNote] = useState("");

  const rawTab = searchParams.get("tab") ?? "overview";
  const tab: TabKey = [
    "overview",
    "workflows",
    "executions",
    "ai",
    "issues",
  ].includes(rawTab)
    ? (rawTab as TabKey)
    : "overview";
  const rawRange = searchParams.get("range") ?? "12m";
  const rangeKey: AutomationRangeKey = AUTOMATION_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as AutomationRangeKey)
    : "12m";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getAutomationRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );
  const buckets = useMemo(() => getAnalyticsBuckets(range), [range]);

  const search = searchParams.get("search") ?? "";
  const wfStatus = searchParams.get("wfStatus") ?? "all";
  const wfWorkspace = searchParams.get("wfWorkspace") ?? "all";
  const wfTrigger = searchParams.get("wfTrigger") ?? "all";
  const wfSort = searchParams.get("wfSort") ?? "activity_desc";
  const exStatus = searchParams.get("exStatus") ?? "all";
  const exWorkflow = searchParams.get("exWorkflow") ?? "all";
  const exWorkspace = searchParams.get("exWorkspace") ?? "all";
  const exTrigger = searchParams.get("exTrigger") ?? "all";
  const exSort = searchParams.get("exSort") ?? "requested_desc";
  const issueStatus = searchParams.get("issueStatus") ?? "all";
  const issueSeverity = searchParams.get("issueSeverity") ?? "all";
  const issueCategory = searchParams.get("issueCategory") ?? "all";
  const selectedWorkflowId = searchParams.get("workflow");
  const selectedExecutionId = searchParams.get("execution");
  const selectedIssueId = searchParams.get("issue");

  const workflowRows = useMemo(() => getWorkflowRows(store), [store]);
  const executionRows = useMemo(() => getExecutionRows(store), [store]);
  const serviceRows = useMemo(
    () => getAiServiceRows(store, range),
    [range, store]
  );
  const issueRows = useMemo(() => getAutomationIssueRows(store), [store]);
  const summary = useMemo(
    () => computeAutomationSummary(store, range),
    [range, store]
  );
  const overview = useMemo(
    () => getAutomationOverviewData(store, range, buckets),
    [buckets, range, store]
  );

  const selectedWorkflowRow =
    workflowRows.find((row) => row.workflow.id === selectedWorkflowId) ?? null;
  const selectedExecutionRow =
    executionRows.find((row) => row.execution.id === selectedExecutionId) ?? null;
  const selectedIssueRow =
    issueRows.find((row) => row.issue.id === selectedIssueId) ?? null;

  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "" || value === "all") params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) {
      params.delete("wfPage");
      params.delete("exPage");
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const switchTab = (nextTab: TabKey) => {
    const params = new URLSearchParams();
    if (nextTab !== "overview") params.set("tab", nextTab);
    if (rangeKey !== "12m") params.set("range", rangeKey);
    if (rangeKey === "custom") {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    const query = params.toString();
    setConfirmMode(null);
    setErrorMessage(null);
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openWorkflow = (workflowId: string, tabKey: WorkflowTab = "overview") => {
    const target = workflowRows.find((row) => row.workflow.id === workflowId);
    if (!target) return;
    setWorkflowTab(tabKey);
    setConfirmMode(null);
    setErrorMessage(null);
    setWorkflowNote("");
    setReason("");
    setNote("");
    updateParams({ workflow: workflowId, execution: null, issue: null }, false);
  };

  const openExecution = (executionId: string) => {
    const target = executionRows.find(
      (row) => row.execution.id === executionId
    );
    if (!target) return;
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ execution: executionId, workflow: null, issue: null }, false);
  };

  const openIssue = (issueId: string) => {
    const target = issueRows.find((row) => row.issue.id === issueId);
    if (!target) return;
    setConfirmMode(null);
    setErrorMessage(null);
    setIssueNote("");
    updateParams({ issue: issueId, workflow: null, execution: null }, false);
  };

  const closeDrawer = () => {
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ workflow: null, execution: null, issue: null }, false);
  };

  const filteredWorkflowRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = workflowRows
      .filter((row) => workflowInRange(row, range))
      .filter((row) => {
        if (q) {
          const matches =
            row.workflow.name.toLowerCase().includes(q) ||
            row.workflow.id.toLowerCase().includes(q) ||
            (row.workflow.description ?? "").toLowerCase().includes(q) ||
            row.workspace.workspaceName.toLowerCase().includes(q) ||
            row.workspace.ownerName.toLowerCase().includes(q) ||
            row.workspace.ownerEmail.toLowerCase().includes(q);
          if (!matches) return false;
        }
        if (wfStatus !== "all" && row.workflow.status !== wfStatus) return false;
        if (
          wfWorkspace !== "all" &&
          row.workspace.workspaceId !== wfWorkspace &&
          row.workspace.adminWorkspaceId !== wfWorkspace
        )
          return false;
        if (wfTrigger !== "all" && row.workflow.trigger_type !== wfTrigger)
          return false;
        return true;
      });

    rows.sort((a, b) => {
      if (wfSort === "name_asc") return a.workflow.name.localeCompare(b.workflow.name);
      if (wfSort === "name_desc") return b.workflow.name.localeCompare(a.workflow.name);
      if (wfSort === "activity_asc")
        return a.lastActivityAt.localeCompare(b.lastActivityAt);
      if (wfSort === "executions_desc")
        return b.executionCount - a.executionCount;
      if (wfSort === "created_desc")
        return b.workflow.created_at.localeCompare(a.workflow.created_at);
      return b.lastActivityAt.localeCompare(a.lastActivityAt);
    });
    return rows;
  }, [
    range,
    search,
    wfSort,
    wfStatus,
    wfTrigger,
    wfWorkspace,
    workflowRows,
  ]);

  const wfPageCount = Math.max(
    1,
    Math.ceil(filteredWorkflowRows.length / PAGE_SIZE)
  );
  const wfRequestedPage = Number(searchParams.get("wfPage") ?? "1");
  const wfPage = Math.min(
    Math.max(Number.isFinite(wfRequestedPage) ? wfRequestedPage : 1, 1),
    wfPageCount
  );
  const wfPageRows = filteredWorkflowRows.slice(
    (wfPage - 1) * PAGE_SIZE,
    wfPage * PAGE_SIZE
  );

  const filteredExecutionRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = executionRows
      .filter((row) =>
        timestampInRange(row.execution.requested_at, range.from, range.to)
      )
      .filter((row) => {
        if (q) {
          const matches =
            row.execution.id.toLowerCase().includes(q) ||
            row.workflowName.toLowerCase().includes(q) ||
            row.execution.workflow_id.toLowerCase().includes(q) ||
            row.workspace.workspaceName.toLowerCase().includes(q) ||
            row.workspace.ownerName.toLowerCase().includes(q) ||
            TRIGGER_LABELS[row.triggerType].toLowerCase().includes(q);
          if (!matches) return false;
        }
        if (exStatus !== "all" && row.execution.status !== exStatus) return false;
        if (
          exWorkflow !== "all" &&
          row.execution.workflow_id !== exWorkflow
        )
          return false;
        if (
          exWorkspace !== "all" &&
          row.workspace.workspaceId !== exWorkspace &&
          row.workspace.adminWorkspaceId !== exWorkspace
        )
          return false;
        if (exTrigger !== "all" && row.triggerType !== exTrigger) return false;
        return true;
      });

    rows.sort((a, b) => {
      if (exSort === "requested_asc")
        return a.execution.requested_at.localeCompare(
          b.execution.requested_at
        );
      if (exSort === "status_asc")
        return a.execution.status.localeCompare(b.execution.status);
      return b.execution.requested_at.localeCompare(
        a.execution.requested_at
      );
    });
    return rows;
  }, [
    exSort,
    exStatus,
    exTrigger,
    exWorkflow,
    exWorkspace,
    executionRows,
    range.from,
    range.to,
    search,
  ]);

  const exPageCount = Math.max(
    1,
    Math.ceil(filteredExecutionRows.length / PAGE_SIZE)
  );
  const exRequestedPage = Number(searchParams.get("exPage") ?? "1");
  const exPage = Math.min(
    Math.max(Number.isFinite(exRequestedPage) ? exRequestedPage : 1, 1),
    exPageCount
  );
  const exPageRows = filteredExecutionRows.slice(
    (exPage - 1) * PAGE_SIZE,
    exPage * PAGE_SIZE
  );

  const filteredServiceRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return serviceRows;
    return serviceRows.filter(
      (row) =>
        row.service.name.toLowerCase().includes(q) ||
        row.service.category.toLowerCase().includes(q) ||
        row.service.purpose.toLowerCase().includes(q) ||
        row.service.provider.toLowerCase().includes(q) ||
        row.service.model.toLowerCase().includes(q) ||
        PLATFORM_AI_SERVICE_INTEGRATION_LABELS[
          row.service.integrationStatus
        ]
          .toLowerCase()
          .includes(q) ||
        PLATFORM_AI_SERVICE_OPERATIONAL_LABELS[
          row.service.operationalStatus
        ]
          .toLowerCase()
          .includes(q)
    );
  }, [search, serviceRows]);

  const filteredIssueRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issueRows
      .filter((row) =>
        timestampInRange(row.issue.timestamp, range.from, range.to)
      )
      .filter((row) => {
        if (q) {
          const matches =
            row.issue.id.toLowerCase().includes(q) ||
            row.issue.summary.toLowerCase().includes(q) ||
            row.issue.safeError.toLowerCase().includes(q) ||
            PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[
              row.issue.category
            ]
              .toLowerCase()
              .includes(q) ||
            row.workspace.workspaceName.toLowerCase().includes(q) ||
            (row.workflowName ?? "").toLowerCase().includes(q) ||
            (row.serviceName ?? "").toLowerCase().includes(q);
          if (!matches) return false;
        }
        if (issueStatus !== "all" && row.issue.status !== issueStatus)
          return false;
        if (
          issueSeverity !== "all" &&
          row.issue.severity !== issueSeverity
        )
          return false;
        if (issueCategory !== "all" && row.issue.category !== issueCategory)
          return false;
        return true;
      });
  }, [
    issueCategory,
    issueRows,
    issueSeverity,
    issueStatus,
    range.from,
    range.to,
    search,
  ]);

  const workspaceOptions = useMemo(() => {
    const map = new Map<string, string>();
    workflowRows.forEach((row) => {
      map.set(row.workspace.workspaceId, row.workspace.workspaceName);
    });
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [workflowRows]);

  const workflowOptions = useMemo(
    () =>
      workflowRows.map((row) => ({
        value: row.workflow.id,
        label: row.workflow.name,
      })),
    [workflowRows]
  );

  const handleHeaderExport = () => {
    if (tab === "workflows") {
      const rows: string[][] = [
        [
          "Workflow ID",
          "Workflow Name",
          "Workspace",
          "Workspace ID",
          "Owner",
          "Owner Email",
          "Workflow Status",
          "Trigger Type",
          "Execution Count",
          "Successful Executions",
          "Failed Executions",
          "Running Executions",
          "Last Execution",
          "Last Error",
          "Created",
          "Updated",
        ],
        ...filteredWorkflowRows.map((row) => [
          row.workflow.id,
          row.workflow.name,
          row.workspace.workspaceName,
          row.workspace.workspaceId,
          row.workspace.ownerName,
          row.workspace.ownerEmail,
          row.workflow.status,
          row.workflow.trigger_type,
          String(row.executionCount),
          String(row.successfulExecutions),
          String(row.failedExecutions),
          String(row.runningExecutions),
          row.lastExecutionAt ?? "",
          row.lastError ?? "",
          row.workflow.created_at,
          row.workflow.updated_at,
        ]),
      ];
      downloadCsv("clientol-demo-automation-workflows.csv", rows);
      setToast(
        `Exported ${filteredWorkflowRows.length} filtered demo workflow records to CSV.`
      );
      return;
    }
    if (tab === "executions") {
      const rows: string[][] = [
        [
          "Execution ID",
          "Workflow ID",
          "Workflow Name",
          "Workspace",
          "Execution Status",
          "Trigger Type",
          "Requested At",
          "Started At",
          "Completed At",
          "Duration",
          "Steps Completed",
          "Total Steps",
          "Failed Step",
          "Error Summary",
        ],
        ...filteredExecutionRows.map((row) => [
          row.execution.id,
          row.execution.workflow_id,
          row.workflowName,
          row.workspace.workspaceName,
          row.execution.status,
          row.triggerType,
          row.execution.requested_at,
          row.execution.started_at ?? "",
          row.execution.completed_at ?? "",
          formatDuration(row.durationMs),
          String(row.stepsCompleted),
          String(row.totalSteps),
          row.failedStep
            ? `${row.failedStep.position}. ${row.failedStep.label}`
            : "",
          row.errorSummary ?? "",
        ]),
      ];
      downloadCsv("clientol-demo-automation-executions.csv", rows);
      setToast(
        `Exported ${filteredExecutionRows.length} filtered demo execution records to CSV.`
      );
      return;
    }
    if (tab === "ai") {
      const rows: string[][] = [
        [
          "Service ID",
          "Service Name",
          "Category",
          "Purpose",
          "Provider",
          "Model",
          "Type",
          "Integration Status",
          "Operational Status",
          "Requests In Range",
          "Success Count",
          "Failure Count",
          "Error Rate",
          "Last Activity",
          "Credits Usage",
          "Notes",
        ],
        ...filteredServiceRows.map((row) => [
          row.service.id,
          row.service.name,
          row.service.category,
          row.service.purpose,
          row.service.provider,
          row.service.model,
          row.service.deterministic ? "Deterministic" : "AI-assisted / simulated",
          PLATFORM_AI_SERVICE_INTEGRATION_LABELS[
            row.service.integrationStatus
          ],
          PLATFORM_AI_SERVICE_OPERATIONAL_LABELS[
            row.service.operationalStatus
          ],
          row.requestCount === null ? "Not tracked" : String(row.requestCount),
          row.successCount === null ? "Not tracked" : String(row.successCount),
          row.failureCount === null ? "Not tracked" : String(row.failureCount),
          "Not available",
          row.lastActivityAt ?? "",
          "Not tracked",
          row.service.notes.join("; "),
        ]),
      ];
      downloadCsv("clientol-demo-ai-services.csv", rows);
      setToast(
        `Exported ${filteredServiceRows.length} demo AI service monitoring records to CSV.`
      );
      return;
    }
    if (tab === "issues") {
      const rows: string[][] = [
        [
          "Issue ID",
          "Category",
          "Severity",
          "Status",
          "Workspace",
          "Workflow",
          "Execution",
          "Service",
          "Timestamp",
          "Summary",
          "Safe Error",
          "Reviewed At",
          "Resolved At",
        ],
        ...filteredIssueRows.map((row) => [
          row.issue.id,
          PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[row.issue.category],
          row.issue.severity,
          row.issue.status,
          row.workspace.workspaceName,
          row.workflowName ?? "",
          row.executionLabel ?? "",
          row.serviceName ?? "",
          row.issue.timestamp,
          row.issue.summary,
          row.issue.safeError,
          row.issue.reviewedAt ?? "",
          row.issue.resolvedAt ?? "",
        ]),
      ];
      downloadCsv("clientol-demo-automation-issues.csv", rows);
      setToast(
        `Exported ${filteredIssueRows.length} simulated automation issue records to CSV.`
      );
      return;
    }
    const rows: string[][] = [
      ["AI & Automation Monitoring overview (demo / simulated)"],
      ["Range", range.label],
      ["Total Automation Workflows", String(summary.totalWorkflows)],
      ["Active Workflows", String(summary.activeWorkflows)],
      ["Paused Workflows", String(summary.pausedWorkflows)],
      ["Total Executions", String(summary.totalExecutions)],
      ["Successful Executions", String(summary.successfulExecutions)],
      ["Failed Executions", String(summary.failedExecutions)],
      ["Running Executions", String(summary.runningExecutions)],
      ["AI Requests", String(summary.aiRequests)],
      ["AI Processing Failures (simulated issue records)", String(summary.aiProcessingFailures)],
      ["Credits Consumed by AI/Automation", "Not tracked"],
      ["Customers Using Automation", String(summary.customersUsingAutomation)],
      ["Operational Issues Requiring Attention", String(summary.operationalIssuesRequiringAttention)],
      [],
      ["Recent executions"],
      ["Execution ID", "Workflow", "Workspace", "Status", "Requested"],
      ...overview.recentExecutions.map((row) => [
        row.execution.id,
        row.workflowName,
        row.workspace.workspaceName,
        row.execution.status,
        row.execution.requested_at,
      ]),
      [],
      ["Open operational issues"],
      ["Issue ID", "Category", "Severity", "Workspace", "Summary"],
      ...overview.openIssues.map((row) => [
        row.issue.id,
        PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[row.issue.category],
        row.issue.severity,
        row.workspace.workspaceName,
        row.issue.summary,
      ]),
    ];
    downloadCsv("clientol-demo-automation-overview.csv", rows);
    setToast("Exported current-period demo automation overview to CSV.");
  };

  const openWorkflowConfirm = (
    mode: Exclude<ConfirmMode, "issue_resolve" | null>
  ) => {
    setReason("");
    setNote("");
    setErrorMessage(null);
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    let result;
    if (confirmMode === "wf_pause") {
      if (!selectedWorkflowRow) return;
      result = workflowOperations.pause(
        selectedWorkflowRow.workflow.id,
        adminIdentity,
        reason,
        note
      );
    } else if (confirmMode === "wf_resume") {
      if (!selectedWorkflowRow) return;
      result = workflowOperations.resume(
        selectedWorkflowRow.workflow.id,
        adminIdentity,
        note
      );
    } else if (confirmMode === "wf_disable") {
      if (!selectedWorkflowRow) return;
      result = workflowOperations.disable(
        selectedWorkflowRow.workflow.id,
        adminIdentity,
        reason,
        note
      );
    } else if (confirmMode === "wf_enable") {
      if (!selectedWorkflowRow) return;
      result = workflowOperations.enable(
        selectedWorkflowRow.workflow.id,
        adminIdentity,
        note
      );
    } else if (confirmMode === "issue_resolve") {
      if (!selectedIssueRow) return;
      result = automationIssueOperations.resolve(
        selectedIssueRow.issue.id,
        adminIdentity,
        note
      );
    } else {
      return;
    }
    if (!result.ok) {
      setErrorMessage(result.error ?? "Action could not be completed.");
      return;
    }
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Demo state updated.");
  };

  const handleSaveWorkflowNote = () => {
    if (!selectedWorkflowRow) return;
    const result = workflowOperations.addNote(
      selectedWorkflowRow.workflow.id,
      adminIdentity,
      workflowNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save workflow note.");
      return;
    }
    setWorkflowNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal workflow note saved.");
  };

  const handleMarkIssueReviewed = (issueId: string) => {
    const result = automationIssueOperations.markReviewed(
      issueId,
      adminIdentity
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to mark issue reviewed.");
      return;
    }
    setErrorMessage(null);
    setToast(result.message ?? "Demo issue marked reviewed.");
  };

  const handleSaveIssueNote = () => {
    if (!selectedIssueRow) return;
    const result = automationIssueOperations.addNote(
      selectedIssueRow.issue.id,
      adminIdentity,
      issueNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save issue note.");
      return;
    }
    setIssueNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal issue note saved.");
  };

  const confirmTitle =
    confirmMode === "wf_pause"
      ? "Pause demo workflow"
      : confirmMode === "wf_resume"
        ? "Resume demo workflow"
        : confirmMode === "wf_disable"
          ? "Disable demo workflow"
          : confirmMode === "wf_enable"
            ? "Enable demo workflow"
            : "Resolve demo automation issue";

  const confirmDescription =
    confirmMode === "wf_pause"
      ? "Sets the workflow status to paused in shared demo state. Future simulated execution is blocked; workflow definition and execution history are preserved."
      : confirmMode === "wf_resume"
        ? "Sets the workflow status to active again in shared demo state. Simulated execution eligibility is restored where workflow prerequisites are met. No real AI request or production workflow execution occurs."
        : confirmMode === "wf_disable"
          ? "Sets the workflow status to archived (disabled) in shared demo state. Future simulated execution is blocked; workflow definition and execution records are preserved."
          : confirmMode === "wf_enable"
            ? "Restores an archived/disabled workflow to active in shared demo state. Simulated execution eligibility is restored where workflow prerequisites are met; no real AI request or workflow execution occurs."
            : "Marks this simulated automation/AI issue resolved in demo state. This does not repair or verify any real workflow, AI service or provider.";

  const selectedWorkflowExecutions = selectedWorkflowRow
    ? selectedWorkflowRow.executions
        .slice()
        .sort((a, b) => b.requested_at.localeCompare(a.requested_at))
    : [];
  const selectedWorkflowAudit = selectedWorkflowRow
    ? getAuditEntries(store, "workflow", selectedWorkflowRow.workflow.id)
    : [];
  const selectedWorkflowNotes = selectedWorkflowRow
    ? getWorkflowNotes(store, selectedWorkflowRow.workflow.id)
    : [];
  const selectedIssueAudit = selectedIssueRow
    ? getAuditEntries(
        store,
        "automation_issue",
        selectedIssueRow.issue.id
      )
    : [];
  const selectedExecutionIssues = selectedExecutionRow
    ? issueRows.filter(
        (row) =>
          row.issue.executionId === selectedExecutionRow.execution.id
      )
    : [];
  const selectedExecutionAudit = selectedExecutionRow
    ? [
        ...getAuditEntries(
          store,
          "workflow",
          selectedExecutionRow.execution.workflow_id
        ),
        ...selectedExecutionIssues.flatMap((row) =>
          getAuditEntries(store, "automation_issue", row.issue.id)
        ),
      ].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    : [];

  const overviewSearch = search.trim().toLowerCase();
  const recentExecutionsFiltered = overviewSearch
    ? overview.recentExecutions.filter(
        (row) =>
          row.execution.id.toLowerCase().includes(overviewSearch) ||
          row.workflowName.toLowerCase().includes(overviewSearch) ||
          row.workspace.workspaceName.toLowerCase().includes(overviewSearch)
      )
    : overview.recentExecutions;
  const openIssuesFiltered = overviewSearch
    ? overview.openIssues.filter(
        (row) =>
          row.issue.id.toLowerCase().includes(overviewSearch) ||
          row.issue.summary.toLowerCase().includes(overviewSearch) ||
          row.workspace.workspaceName.toLowerCase().includes(overviewSearch)
      )
    : overview.openIssues;

  return (
    <AdminShell
      title="AI & Automation Monitoring"
      subtitle="Platform-wide workflow, execution, AI service and operational issue monitoring."
    >
      <div className="space-y-5">
        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}
        {errorMessage && !confirmMode ? (
          <AdminToast
            message={errorMessage}
            tone="error"
            onDismiss={() => setErrorMessage(null)}
          />
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  AI &amp; Automation Monitoring
                </h1>
                <AdminStatusPill tone="indigo">Demo / simulated</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Platform-wide view of Clientol AI services, automation
                workflows, execution activity, failures and operational issues ·
                {range.label}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                No live AI provider, production workflow execution or real
                execution telemetry exists in this frontend demo.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo state refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Date range
                </label>
                <select
                  aria-label="Automation monitoring date range"
                  value={rangeKey}
                  onChange={(event) =>
                    updateParams({
                      range:
                        event.target.value === "12m"
                          ? null
                          : event.target.value,
                      from: null,
                      to: null,
                    })
                  }
                  className={adminSelectClass}
                >
                  {AUTOMATION_RANGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              {rangeKey === "custom" ? (
                <>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      From
                    </label>
                    <input
                      type="date"
                      aria-label="Automation range from date"
                      value={from}
                      onChange={(event) =>
                        updateParams({ from: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      To
                    </label>
                    <input
                      type="date"
                      aria-label="Automation range to date"
                      value={to}
                      onChange={(event) =>
                        updateParams({ to: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                </>
              ) : null}
              <input
                value={search}
                onChange={(event) =>
                  updateParams({ search: event.target.value })
                }
                placeholder={
                  tab === "workflows"
                    ? "Search workflow, ID, customer, workspace or owner"
                    : tab === "executions"
                      ? "Search execution, workflow, workspace or owner"
                      : tab === "ai"
                        ? "Search AI service, category, provider or status"
                        : tab === "issues"
                          ? "Search issue, category, workspace or service"
                          : "Filter recent executions and open issues"
                }
                aria-label="Search AI and automation monitoring"
                className="w-64 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("AI and automation demo state refreshed from shared store.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={handleHeaderExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo AI & automation scope</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Workflows and executions are read from the existing shared
              Automation Studio demo records; no duplicate workflow or execution
              dataset exists.
            </li>
            <li>
              AI plan generation, readiness baseline and reply classification are
              clearly labelled simulated/deterministic. No external AI vendor or
              provider is connected, and no real AI request is made.
            </li>
            <li>
              Credits consumed by AI/automation are not split in the demo credit
              ledger and are shown as Not tracked. Operational issues are
              simulated demo records; marking reviewed/resolved does not repair
              real infrastructure.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <AdminMetricCard
            label="Total Automation Workflows"
            value={summary.totalWorkflows}
            filterHref="/super-admin/automation?tab=workflows"
            tone="indigo"
            hint="Shared demo workflow records"
          />
          <AdminMetricCard
            label="Active Workflows"
            value={summary.activeWorkflows}
            filterHref="/super-admin/automation?tab=workflows&wfStatus=active"
            tone="green"
            hint="Workflow status active"
          />
          <AdminMetricCard
            label="Paused Workflows"
            value={summary.pausedWorkflows}
            filterHref="/super-admin/automation?tab=workflows&wfStatus=paused"
            tone="amber"
            hint="Workflow status paused"
          />
          <AdminMetricCard
            label="Total Executions"
            value={summary.totalExecutions}
            filterHref="/super-admin/automation?tab=executions"
            tone="indigo"
            hint={`Requested in ${range.label}`}
          />
          <AdminMetricCard
            label="Successful Executions"
            value={summary.successfulExecutions}
            filterHref="/super-admin/automation?tab=executions&exStatus=completed"
            tone="green"
            hint="Execution status completed"
          />
          <AdminMetricCard
            label="Failed Executions"
            value={summary.failedExecutions}
            filterHref="/super-admin/automation?tab=executions&exStatus=failed"
            tone="red"
            hint="Execution status failed"
          />
          <AdminMetricCard
            label="Running Executions"
            value={summary.runningExecutions}
            filterHref="/super-admin/automation?tab=executions&exStatus=running"
            tone="indigo"
            hint="Execution status running"
          />
          <AdminMetricCard
            label="AI Requests"
            value={summary.aiRequests.toLocaleString("en-US")}
            filterHref="/super-admin/automation?tab=ai"
            tone="indigo"
            hint={`Shared aiRequests usage events · ${range.label}`}
          />
          <AdminMetricCard
            label="AI Processing Failures"
            value={summary.aiProcessingFailures}
            filterHref="/super-admin/automation?tab=issues"
            tone="red"
            hint="Simulated AI issue records in range"
            title="No production AI failure telemetry exists; count reflects simulated AI issue records in the selected range."
          />
          <AdminMetricCard
            label="Credits Consumed by AI/Automation"
            value="Not tracked"
            tone="slate"
            hint={`All-feature credits consumed in range: ${overview.totalCreditsConsumedInRange.toLocaleString("en-US")} · split not tracked`}
            title="Demo credit events are not attributed to AI or automation features."
          />
          <AdminMetricCard
            label="Customers Using Automation"
            value={summary.customersUsingAutomation}
            filterHref="/super-admin/users"
            tone="indigo"
            hint="Customers with lifetime automation execution counters"
          />
          <AdminMetricCard
            label="Operational Issues Requiring Attention"
            value={summary.operationalIssuesRequiringAttention}
            filterHref="/super-admin/automation?tab=issues&issueStatus=open"
            tone="amber"
            hint={`Open simulated issues in ${range.label}`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
          {(
            [
              { key: "overview", label: "Overview" },
              { key: "workflows", label: `Automation Workflows (${workflowRows.length})` },
              { key: "executions", label: `Execution History (${executionRows.length})` },
              { key: "ai", label: `AI Services (${PLATFORM_AI_SERVICES.length})` },
              {
                key: "issues",
                label: `Operational Issues (${issueRows.filter((row) => row.issue.status === "open").length} open)`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => switchTab(item.key)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                tab === item.key
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
              }`}
            >
              {item.label}
            </button>
          ))}
          <p className="ml-auto text-[10px] text-[#94A3B8]">
            Simulated demo records from shared state · {range.label}
          </p>
        </div>

        {tab === "overview" ? (
          <>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Workflow execution activity">
                <p className="mb-1 text-[10px] text-[#94A3B8]">
                  Executions requested per bucket; click a point to open
                  Execution History.
                </p>
                <AdminLineChart
                  points={overview.executionActivity.map((point) => ({
                    ...point,
                    href: "/super-admin/automation?tab=executions",
                  }))}
                  label="Workflow execution activity"
                />
              </AdminSection>
              <AdminSection title="AI request activity">
                <p className="mb-1 text-[10px] text-[#94A3B8]">
                  Shared aiRequests usage events per bucket; simulated demo
                  counters, not live provider telemetry.
                </p>
                <AdminLineChart
                  points={overview.aiRequestActivity.map((point) => ({
                    ...point,
                    href: "/super-admin/automation?tab=ai",
                  }))}
                  label="AI request activity"
                  accent="#7C3AED"
                />
              </AdminSection>
              <AdminSection title="Credits consumed in period">
                <p className="mb-1 text-[10px] text-[#94A3B8]">
                  All-feature simulated credit consumption per bucket. AI vs
                  automation split is not tracked.
                </p>
                <AdminLineChart
                  points={overview.creditConsumptionActivity.map((point) => ({
                    ...point,
                    href: "/super-admin/usage?sort=consumed_desc",
                  }))}
                  label="Credit consumption activity"
                  accent="#D97706"
                />
              </AdminSection>
              <AdminSection title="Execution outcomes">
                {overview.executionStatusDistribution.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No executions in the selected period.
                  </p>
                ) : (
                  <>
                    <AdminBarList items={overview.executionStatusDistribution} />
                    <p className="mt-3 text-[10px] text-[#94A3B8]">
                      Successful = completed; failed = failed. Blocked,
                      needs_review, running and paused are tracked separately.
                    </p>
                  </>
                )}
              </AdminSection>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Workflow usage by customer/workspace">
                {overview.workflowUsageByWorkspace.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No workflow executions in the selected period.
                  </p>
                ) : (
                  <AdminBarList items={overview.workflowUsageByWorkspace} />
                )}
              </AdminSection>
              <AdminSection title="Operational alerts">
                {openIssuesFiltered.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No open simulated automation/AI issues match the current
                    view.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {openIssuesFiltered.map((row) => (
                      <div
                        key={row.issue.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[11px] font-bold text-[#111827]">
                              {row.issue.summary}
                            </p>
                            <AdminStatusPill
                              tone={issueSeverityTone(row.issue.severity)}
                            >
                              {PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS[
                                row.issue.severity
                              ]}
                            </AdminStatusPill>
                          </div>
                          <p className="mt-1 text-[10px] text-[#64748B]">
                            {PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[
                              row.issue.category
                            ]}{" "}
                            · {row.workspace.workspaceName} ·{" "}
                            {adminFormatDateTime(row.issue.timestamp)}
                          </p>
                          <p className="mt-1 text-[10px] text-[#475569]">
                            {row.issue.safeError}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openIssue(row.issue.id)}
                          className="rounded border border-[#E5E7EB] px-2 py-1 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          View details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Recent executions">
                {recentExecutionsFiltered.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No recent executions match the current view.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] border-collapse text-left text-[11px]">
                      <thead className="border-b border-[#F1F5F9] text-[10px] uppercase text-[#64748B]">
                        <tr>
                          <th className="py-1.5 pr-2">Execution / workflow</th>
                          <th className="py-1.5 pr-2">Workspace</th>
                          <th className="py-1.5 pr-2">Status</th>
                          <th className="py-1.5 pr-2">Requested</th>
                          <th className="py-1.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {recentExecutionsFiltered.map((row) => (
                          <tr key={row.execution.id}>
                            <td className="py-2 pr-2">
                              <p className="font-semibold text-[#111827]">
                                {row.execution.id}
                              </p>
                              <p className="text-[10px] text-[#64748B]">
                                {row.workflowName}
                              </p>
                            </td>
                            <td className="py-2 pr-2 text-[#475569]">
                              {row.workspace.workspaceName}
                            </td>
                            <td className="py-2 pr-2">
                              <AdminStatusPill
                                tone={executionTone(row.execution.status)}
                              >
                                {adminFormatStatus(row.execution.status)}
                              </AdminStatusPill>
                            </td>
                            <td className="py-2 pr-2 text-[#475569]">
                              {adminFormatDateTime(row.execution.requested_at)}
                            </td>
                            <td className="py-2 text-right">
                              <button
                                type="button"
                                onClick={() => openExecution(row.execution.id)}
                                className="rounded border border-[#E5E7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Recent failures">
                {overview.recentFailures.length === 0 ? (
                  <p className="py-3 text-[11px] text-[#94A3B8]">
                    No failed or blocked executions in the selected period.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {overview.recentFailures.map((row) => (
                      <div
                        key={row.execution.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {row.execution.id} · {row.workflowName}
                          </p>
                          <AdminStatusPill
                            tone={executionTone(row.execution.status)}
                          >
                            {adminFormatStatus(row.execution.status)}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {row.workspace.workspaceName} ·{" "}
                          {adminFormatDateTime(row.execution.requested_at)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#B91C1C]">
                          {row.errorSummary ?? "No safe error summary recorded."}
                        </p>
                        <button
                          type="button"
                          onClick={() => openExecution(row.execution.id)}
                          className="mt-1 text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Open execution details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </div>
          </>
        ) : null}

        {tab === "workflows" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Workflow status
                  </label>
                  <select
                    aria-label="Filter workflows by status"
                    value={wfStatus}
                    onChange={(event) =>
                      updateParams({ wfStatus: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All statuses</option>
                    {WORKFLOW_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {adminFormatStatus(status)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Customer / workspace
                  </label>
                  <select
                    aria-label="Filter workflows by workspace"
                    value={wfWorkspace}
                    onChange={(event) =>
                      updateParams({ wfWorkspace: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All workspaces</option>
                    {workspaceOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Trigger type
                  </label>
                  <select
                    aria-label="Filter workflows by trigger"
                    value={wfTrigger}
                    onChange={(event) =>
                      updateParams({ wfTrigger: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All trigger types</option>
                    {WORKFLOW_TRIGGER_OPTIONS.map((trigger) => (
                      <option key={trigger} value={trigger}>
                        {TRIGGER_LABELS[trigger]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sort by
                  </label>
                  <select
                    aria-label="Sort workflows"
                    value={wfSort}
                    onChange={(event) =>
                      updateParams({ wfSort: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    {WORKFLOW_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?tab=workflows`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredWorkflowRows.length} of {workflowRows.length} demo
                workflows shown · {range.label}
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1700px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Workflow / ID</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Trigger</th>
                    <th className="px-3 py-3">Executions</th>
                    <th className="px-3 py-3">Successful</th>
                    <th className="px-3 py-3">Failed</th>
                    <th className="px-3 py-3">Last execution</th>
                    <th className="px-3 py-3">Created</th>
                    <th className="px-3 py-3">Updated</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {wfPageRows.map((row) => (
                    <tr key={row.workflow.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openWorkflow(row.workflow.id)}
                          className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {row.workflow.name}
                        </button>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.workflow.id}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.workspaceName}
                        </p>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.workspace.workspaceId}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.ownerName}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.workspace.ownerEmail}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={workflowTone(row.workflow.status)}>
                          {adminFormatStatus(row.workflow.status)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {TRIGGER_LABELS[row.workflow.trigger_type]}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.executionCount.toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.successfulExecutions.toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.failedExecutions.toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.lastExecutionAt
                          ? adminFormatDateTime(row.lastExecutionAt)
                          : "Not available"}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.workflow.created_at)}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.workflow.updated_at)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <AdminActionButton
                            onClick={() => openWorkflow(row.workflow.id)}
                          >
                            View
                          </AdminActionButton>
                          {row.workflow.status === "active" ? (
                            <AdminActionButton
                              tone="danger"
                              onClick={() => {
                                openWorkflow(row.workflow.id);
                                openWorkflowConfirm("wf_pause");
                              }}
                            >
                              Pause
                            </AdminActionButton>
                          ) : null}
                          {row.workflow.status === "paused" ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => {
                                openWorkflow(row.workflow.id);
                                openWorkflowConfirm("wf_resume");
                              }}
                            >
                              Resume
                            </AdminActionButton>
                          ) : null}
                          {row.workflow.status === "archived" ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => {
                                openWorkflow(row.workflow.id);
                                openWorkflowConfirm("wf_enable");
                              }}
                            >
                              Enable
                            </AdminActionButton>
                          ) : (
                            <AdminActionButton
                              tone="danger"
                              onClick={() => {
                                openWorkflow(row.workflow.id);
                                openWorkflowConfirm("wf_disable");
                              }}
                            >
                              Disable
                            </AdminActionButton>
                          )}
                          <AdminActionButton
                            onClick={() =>
                              openWorkflow(row.workflow.id, "notes")
                            }
                          >
                            Note
                          </AdminActionButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredWorkflowRows.length === 0 ? (
                <AdminEmptyState
                  icon="account_tree"
                  title="No workflows match these filters"
                  description="Try clearing filters or widening the date range. Seeded workflow records and recent simulated executions are used."
                  onClear={() =>
                    router.replace(`${pathname}?tab=workflows`, {
                      scroll: false,
                    })
                  }
                />
              ) : null}
            </div>

            <AdminPagination
              page={wfPage}
              pageCount={wfPageCount}
              total={filteredWorkflowRows.length}
              pageSize={PAGE_SIZE}
              onPage={(next) => updateParams({ wfPage: String(next) }, false)}
            />
          </>
        ) : null}

        {tab === "executions" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Execution status
                  </label>
                  <select
                    aria-label="Filter executions by status"
                    value={exStatus}
                    onChange={(event) =>
                      updateParams({ exStatus: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All statuses</option>
                    {EXECUTION_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {adminFormatStatus(status)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Workflow
                  </label>
                  <select
                    aria-label="Filter executions by workflow"
                    value={exWorkflow}
                    onChange={(event) =>
                      updateParams({ exWorkflow: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All workflows</option>
                    {workflowOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Customer / workspace
                  </label>
                  <select
                    aria-label="Filter executions by workspace"
                    value={exWorkspace}
                    onChange={(event) =>
                      updateParams({ exWorkspace: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All workspaces</option>
                    {workspaceOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Trigger type
                  </label>
                  <select
                    aria-label="Filter executions by trigger"
                    value={exTrigger}
                    onChange={(event) =>
                      updateParams({ exTrigger: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All trigger types</option>
                    {WORKFLOW_TRIGGER_OPTIONS.map((trigger) => (
                      <option key={trigger} value={trigger}>
                        {TRIGGER_LABELS[trigger]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sort by
                  </label>
                  <select
                    aria-label="Sort executions"
                    value={exSort}
                    onChange={(event) =>
                      updateParams({ exSort: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    {EXECUTION_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?tab=executions`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredExecutionRows.length} of {executionRows.length} demo
                executions shown · {range.label}
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1900px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Execution ID</th>
                    <th className="px-3 py-3">Workflow</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Trigger</th>
                    <th className="px-3 py-3">Start time</th>
                    <th className="px-3 py-3">Completion time</th>
                    <th className="px-3 py-3">Duration</th>
                    <th className="px-3 py-3">Steps</th>
                    <th className="px-3 py-3">Failed step</th>
                    <th className="px-3 py-3">Error summary</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {exPageRows.map((row) => (
                    <tr key={row.execution.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openExecution(row.execution.id)}
                          className="text-left font-mono text-[11px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {row.execution.id}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            row.workflow
                              ? openWorkflow(row.workflow.id)
                              : openExecution(row.execution.id)
                          }
                          className="text-left font-medium text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          {row.workflowName}
                        </button>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.execution.workflow_id}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.workspaceName}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.workspace.ownerName}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={executionTone(row.execution.status)}
                        >
                          {adminFormatStatus(row.execution.status)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {TRIGGER_LABELS[row.triggerType]}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.startTime)}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.completionTime
                          ? adminFormatDateTime(row.completionTime)
                          : "Not available"}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {formatDuration(row.durationMs)}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.stepsCompleted}/{row.totalSteps}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        {row.failedStep
                          ? `${row.failedStep.position}. ${row.failedStep.label}`
                          : "None"}
                      </td>
                      <td className="max-w-[240px] px-3 py-3 text-[10px] text-[#B91C1C]">
                        {row.errorSummary ?? (
                          <span className="text-[#94A3B8]">
                            No error recorded
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <AdminActionButton
                          onClick={() => openExecution(row.execution.id)}
                        >
                          View
                        </AdminActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredExecutionRows.length === 0 ? (
                <AdminEmptyState
                  icon="history"
                  title="No executions match these filters"
                  description="Try clearing filters or widening the date range. Simulated demo executions include completed, failed, running, blocked, paused and needs-review records."
                  onClear={() =>
                    router.replace(`${pathname}?tab=executions`, {
                      scroll: false,
                    })
                  }
                />
              ) : null}
            </div>

            <AdminPagination
              page={exPage}
              pageCount={exPageCount}
              total={filteredExecutionRows.length}
              pageSize={PAGE_SIZE}
              onPage={(next) => updateParams({ exPage: String(next) }, false)}
            />
          </>
        ) : null}

        {tab === "ai" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <p className="text-[11px] text-[#64748B]">
                {filteredServiceRows.length} of {PLATFORM_AI_SERVICES.length} AI
                service records shown. No external AI vendor is connected in this
                frontend demo; deterministic baseline/rule services are
                distinguished from simulated AI planning.
              </p>
              {search ? (
                <button
                  type="button"
                  onClick={() => updateParams({ search: null })}
                  className="mt-2 rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  Clear search
                </button>
              ) : null}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1700px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Service / category</th>
                    <th className="px-3 py-3">Purpose</th>
                    <th className="px-3 py-3">Provider / model</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Integration status</th>
                    <th className="px-3 py-3">Operational status</th>
                    <th className="px-3 py-3">Requests</th>
                    <th className="px-3 py-3">Success / failure</th>
                    <th className="px-3 py-3">Error rate</th>
                    <th className="px-3 py-3">Last activity</th>
                    <th className="px-3 py-3">Usage / credits</th>
                    <th className="px-3 py-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredServiceRows.map((row) => (
                    <tr key={row.service.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <p className="font-bold text-[#111827]">
                          {row.service.name}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.service.category}
                        </p>
                        <p className="font-mono text-[10px] text-[#94A3B8]">
                          {row.service.id}
                        </p>
                      </td>
                      <td className="max-w-[260px] px-3 py-3 text-[11px] text-[#475569]">
                        {row.service.purpose}
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        <p>{row.service.provider}</p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.service.model}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={row.service.deterministic ? "slate" : "indigo"}
                        >
                          {row.service.deterministic
                            ? "Deterministic / rule-based"
                            : "Simulated AI-assisted"}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={serviceTone(row.service.integrationStatus)}
                        >
                          {PLATFORM_AI_SERVICE_INTEGRATION_LABELS[
                            row.service.integrationStatus
                          ]}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={serviceTone(row.service.operationalStatus)}
                        >
                          {PLATFORM_AI_SERVICE_OPERATIONAL_LABELS[
                            row.service.operationalStatus
                          ]}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.requestCount === null
                          ? "Not tracked"
                          : row.requestCount.toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#475569]">
                        <p>
                          Success:{" "}
                          {row.successCount === null
                            ? "Not tracked"
                            : row.successCount.toLocaleString("en-US")}
                        </p>
                        <p>
                          Failure:{" "}
                          {row.failureCount === null
                            ? "Not tracked"
                            : row.failureCount.toLocaleString("en-US")}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#94A3B8]">
                        Not available
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.lastActivityAt
                          ? adminFormatDateTime(row.lastActivityAt)
                          : "Not available"}
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#94A3B8]">
                        Not tracked
                      </td>
                      <td className="max-w-[260px] px-3 py-3 text-[10px] text-[#64748B]">
                        {row.service.notes.join(" · ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredServiceRows.length === 0 ? (
                <AdminEmptyState
                  icon="memory"
                  title="No AI services match this search"
                  description="Try a different service name, category, provider or status."
                  onClear={() => updateParams({ search: null })}
                />
              ) : null}
            </div>
          </>
        ) : null}

        {tab === "issues" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Status
                  </label>
                  <select
                    aria-label="Filter issues by status"
                    value={issueStatus}
                    onChange={(event) =>
                      updateParams({ issueStatus: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All statuses</option>
                    {(
                      ["open", "reviewed", "resolved"] as const
                    ).map((status) => (
                      <option key={status} value={status}>
                        {PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Severity
                  </label>
                  <select
                    aria-label="Filter issues by severity"
                    value={issueSeverity}
                    onChange={(event) =>
                      updateParams({ issueSeverity: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All severities</option>
                    {(["critical", "high", "medium", "low"] as const).map(
                      (severity) => (
                        <option key={severity} value={severity}>
                          {PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS[severity]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Category
                  </label>
                  <select
                    aria-label="Filter issues by category"
                    value={issueCategory}
                    onChange={(event) =>
                      updateParams({ issueCategory: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All categories</option>
                    {(
                      Object.keys(
                        PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS
                      ) as PlatformAutomationIssueCategory[]
                    ).map((category) => (
                      <option key={category} value={category}>
                        {PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?tab=issues`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredIssueRows.length} of {issueRows.length} simulated
                automation/AI issues shown · {range.label}. No live service or
                provider telemetry exists.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1500px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Issue ID</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3">Severity</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Workflow / service reference</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Safe error summary</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredIssueRows.map((row) => (
                    <tr key={row.issue.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openIssue(row.issue.id)}
                          className="text-left font-mono text-[11px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {row.issue.id}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[
                          row.issue.category
                        ]}
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={issueSeverityTone(row.issue.severity)}
                        >
                          {PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS[
                            row.issue.severity
                          ]}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.workspaceName}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.workspace.ownerName}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        <p>Workflow: {row.workflowName ?? "Not linked"}</p>
                        <p>Service: {row.serviceName ?? "Not linked"}</p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={issueStatusTone(row.issue.status)}>
                          {PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS[
                            row.issue.status
                          ]}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.issue.timestamp)}
                      </td>
                      <td className="max-w-[280px] px-3 py-3 text-[10px] text-[#475569]">
                        <p className="font-medium text-[#111827]">
                          {row.issue.summary}
                        </p>
                        <p>{row.issue.safeError}</p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <AdminActionButton
                            onClick={() => openIssue(row.issue.id)}
                          >
                            View
                          </AdminActionButton>
                          {row.issue.status === "open" ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => handleMarkIssueReviewed(row.issue.id)}
                              title="Marks this simulated issue reviewed; does not repair real infrastructure"
                            >
                              Mark reviewed
                            </AdminActionButton>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredIssueRows.length === 0 ? (
                <AdminEmptyState
                  icon="report"
                  title="No operational issues match these filters"
                  description="Try clearing filters or widening the date range."
                  onClear={() =>
                    router.replace(`${pathname}?tab=issues`, {
                      scroll: false,
                    })
                  }
                />
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {selectedWorkflowRow ? (
        <AdminDrawer
          title={selectedWorkflowRow.workflow.name}
          subtitle={`${selectedWorkflowRow.workflow.id} · ${selectedWorkflowRow.workspace.workspaceName} · ${adminFormatStatus(selectedWorkflowRow.workflow.status)}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "executions", label: "Execution history" },
                  { key: "notes", label: "Internal notes" },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setWorkflowTab(tabItem.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    workflowTab === tabItem.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
              {selectedWorkflowRow.workflow.status === "active" ? (
                <button
                  type="button"
                  onClick={() => openWorkflowConfirm("wf_pause")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Pause
                </button>
              ) : null}
              {selectedWorkflowRow.workflow.status === "paused" ? (
                <button
                  type="button"
                  onClick={() => openWorkflowConfirm("wf_resume")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Resume
                </button>
              ) : null}
              {selectedWorkflowRow.workflow.status === "archived" ? (
                <button
                  type="button"
                  onClick={() => openWorkflowConfirm("wf_enable")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Enable
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openWorkflowConfirm("wf_disable")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Disable
                </button>
              )}
              <button
                type="button"
                onClick={() => setWorkflowTab("notes")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Add internal note
              </button>
              {selectedWorkflowRow.workspace.customerHref ? (
                <Link
                  href={selectedWorkflowRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
              <Link
                href={selectedWorkflowRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
            </>
          }
        >
          {errorMessage && !confirmMode ? (
            <AdminToast
              message={errorMessage}
              tone="error"
              onDismiss={() => setErrorMessage(null)}
            />
          ) : null}

          {workflowTab === "overview" ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <AdminStatusPill
                  tone={workflowTone(selectedWorkflowRow.workflow.status)}
                >
                  Workflow: {adminFormatStatus(selectedWorkflowRow.workflow.status)}
                </AdminStatusPill>
                <AdminStatusPill tone="indigo">
                  Trigger: {TRIGGER_LABELS[selectedWorkflowRow.workflow.trigger_type]}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  Revision {selectedWorkflowRow.workflow.revision}
                </AdminStatusPill>
                <AdminStatusPill tone="indigo">Demo / simulated</AdminStatusPill>
              </div>

              <AdminSection title="Workflow overview">
                <AdminDetailRow
                  label="Workflow name"
                  value={selectedWorkflowRow.workflow.name}
                />
                <AdminDetailRow
                  label="Workflow ID"
                  value={selectedWorkflowRow.workflow.id}
                />
                <AdminDetailRow
                  label="Description"
                  value={selectedWorkflowRow.workflow.description}
                />
                <AdminDetailRow
                  label="Workflow status"
                  value={adminFormatStatus(selectedWorkflowRow.workflow.status)}
                />
                <AdminDetailRow
                  label="Trigger type"
                  value={TRIGGER_LABELS[selectedWorkflowRow.workflow.trigger_type]}
                />
                <AdminDetailRow
                  label="Revision / approved revision"
                  value={`${selectedWorkflowRow.workflow.revision} / ${selectedWorkflowRow.workflow.approved_revision ?? "none"}`}
                />
                <AdminDetailRow
                  label="Created"
                  value={adminFormatDateTime(selectedWorkflowRow.workflow.created_at)}
                />
                <AdminDetailRow
                  label="Updated"
                  value={adminFormatDateTime(selectedWorkflowRow.workflow.updated_at)}
                />
              </AdminSection>

              <AdminSection title="Owner and workspace">
                <AdminDetailRow
                  label="Customer / workspace"
                  value={`${selectedWorkflowRow.workspace.workspaceName} · ${selectedWorkflowRow.workspace.workspaceId}`}
                />
                <AdminDetailRow
                  label="Workspace owner"
                  value={`${selectedWorkflowRow.workspace.ownerName} · ${selectedWorkflowRow.workspace.ownerEmail}`}
                />
                <AdminDetailRow
                  label="Admin workspace ID"
                  value={selectedWorkflowRow.workspace.adminWorkspaceId}
                />
              </AdminSection>

              <AdminSection title="Trigger configuration summary">
                <AdminDetailRow
                  label="Trigger type"
                  value={TRIGGER_LABELS[selectedWorkflowRow.workflow.trigger_type]}
                />
                <AdminDetailRow
                  label="Trigger config"
                  value={safeJson(selectedWorkflowRow.workflow.trigger_config)}
                />
                <AdminDetailRow
                  label="Workflow config"
                  value={safeJson(selectedWorkflowRow.workflow.config)}
                />
                <p className="mt-2 text-[10px] text-[#94A3B8]">
                  Non-secret demo configuration only; no customer integration
                  credentials are displayed.
                </p>
              </AdminSection>

              <AdminSection title="Workflow steps">
                {selectedWorkflowRow.workflow.steps.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No steps recorded for this demo workflow.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedWorkflowRow.workflow.steps.map((step) => (
                      <div
                        key={`${step.position}-${step.action_type}`}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {step.position}. {step.label ?? step.action_type}
                          </p>
                          <AdminStatusPill tone="slate">
                            {adminFormatStatus(step.action_type)}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          Config: {safeJson(step.config)} · Conditions:{" "}
                          {step.conditions.length}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>

              <AdminSection title="Execution statistics">
                <AdminDetailRow
                  label="Total executions"
                  value={selectedWorkflowRow.executionCount.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Successful"
                  value={selectedWorkflowRow.successfulExecutions.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Failed"
                  value={selectedWorkflowRow.failedExecutions.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Running"
                  value={selectedWorkflowRow.runningExecutions.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Last execution"
                  value={
                    selectedWorkflowRow.lastExecutionAt
                      ? adminFormatDateTime(selectedWorkflowRow.lastExecutionAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Last error"
                  value={selectedWorkflowRow.lastError}
                />
              </AdminSection>

              <AdminSection
                title="Recent execution history"
                action={
                  <button
                    type="button"
                    onClick={() => setWorkflowTab("executions")}
                    className="text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                }
              >
                {selectedWorkflowExecutions.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No executions recorded for this workflow.
                  </p>
                ) : (
                  selectedWorkflowExecutions.slice(0, 3).map((execution) => (
                    <div
                      key={execution.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-[11px] font-semibold text-[#111827]">
                          {execution.id}
                        </p>
                        <AdminStatusPill
                          tone={executionTone(execution.status)}
                        >
                          {adminFormatStatus(execution.status)}
                        </AdminStatusPill>
                      </div>
                      <p className="text-[10px] text-[#64748B]">
                        {adminFormatDateTime(execution.requested_at)}
                      </p>
                    </div>
                  ))
                )}
              </AdminSection>
            </>
          ) : null}

          {workflowTab === "executions" ? (
            <>
              <AdminSection title="Workflow execution history">
                {selectedWorkflowExecutions.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No executions recorded for this workflow.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedWorkflowExecutions.map((execution) => (
                      <div
                        key={execution.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openExecution(execution.id)}
                            className="text-left font-mono text-[11px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                          >
                            {execution.id}
                          </button>
                          <AdminStatusPill
                            tone={executionTone(execution.status)}
                          >
                            {adminFormatStatus(execution.status)}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {adminFormatDateTime(execution.requested_at)} · Trigger{" "}
                          {TRIGGER_LABELS[execution.trigger_type]} ·{" "}
                          {execution.steps.filter((step) => step.status === "completed").length}/
                          {execution.steps.length} steps completed
                        </p>
                        {execution.failure_reason ? (
                          <p className="mt-1 text-[10px] text-[#B91C1C]">
                            {execution.failure_reason}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Relevant Admin activity (Admin-only audit)">
                {selectedWorkflowAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin audit entries recorded for this workflow yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedWorkflowAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <p className="text-[11px] font-bold text-[#111827]">
                          {adminFormatStatus(entry.action)} ·{" "}
                          {adminFormatDateTime(entry.timestamp)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Actor: {entry.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </>
          ) : null}

          {workflowTab === "notes" ? (
            <>
              <AdminSection title="Add internal workflow note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in shared demo state and never
                  appear in the customer Automation Studio.
                </p>
                <textarea
                  rows={3}
                  value={workflowNote}
                  onChange={(event) => setWorkflowNote(event.target.value)}
                  placeholder="Internal workflow monitoring note"
                  aria-label="Internal workflow note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveWorkflowNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (Admin-only)">
                {selectedWorkflowNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal workflow notes recorded yet.
                  </p>
                ) : (
                  selectedWorkflowNotes.map((entry) => (
                    <div
                      key={entry.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <p className="text-[11px] text-[#111827]">{entry.body}</p>
                      <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                        {entry.author} · {adminFormatDateTime(entry.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </AdminSection>
            </>
          ) : null}
        </AdminDrawer>
      ) : null}

      {selectedExecutionRow ? (
        <AdminDrawer
          title={selectedExecutionRow.execution.id}
          subtitle={`${selectedExecutionRow.workflowName} · ${selectedExecutionRow.workspace.workspaceName} · ${adminFormatStatus(selectedExecutionRow.execution.status)}`}
          onClose={closeDrawer}
          actions={
            <>
              {selectedExecutionRow.workflow ? (
                <button
                  type="button"
                  onClick={() =>
                    openWorkflow(selectedExecutionRow.execution.workflow_id)
                  }
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  View Workflow
                </button>
              ) : null}
              {selectedExecutionRow.workspace.customerHref ? (
                <Link
                  href={selectedExecutionRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
              <Link
                href={selectedExecutionRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
            </>
          }
        >
          <div className="flex flex-wrap gap-1.5">
            <AdminStatusPill
              tone={executionTone(selectedExecutionRow.execution.status)}
            >
              Status: {adminFormatStatus(selectedExecutionRow.execution.status)}
            </AdminStatusPill>
            <AdminStatusPill tone="indigo">
              Trigger: {TRIGGER_LABELS[selectedExecutionRow.triggerType]}
            </AdminStatusPill>
            <AdminStatusPill tone="slate">
              Revision {selectedExecutionRow.execution.workflow_revision}
            </AdminStatusPill>
            <AdminStatusPill tone="indigo">Demo / simulated</AdminStatusPill>
          </div>

          <AdminSection title="Execution summary">
            <AdminDetailRow
              label="Execution ID"
              value={selectedExecutionRow.execution.id}
            />
            <AdminDetailRow
              label="Workflow"
              value={`${selectedExecutionRow.workflowName} · ${selectedExecutionRow.execution.workflow_id}`}
            />
            <AdminDetailRow
              label="Customer / workspace"
              value={`${selectedExecutionRow.workspace.workspaceName} · ${selectedExecutionRow.workspace.workspaceId}`}
            />
            <AdminDetailRow
              label="Owner"
              value={`${selectedExecutionRow.workspace.ownerName} · ${selectedExecutionRow.workspace.ownerEmail}`}
            />
            <AdminDetailRow
              label="Execution status"
              value={adminFormatStatus(selectedExecutionRow.execution.status)}
            />
            <AdminDetailRow
              label="Requested at"
              value={adminFormatDateTime(selectedExecutionRow.execution.requested_at)}
            />
            <AdminDetailRow
              label="Started at"
              value={
                selectedExecutionRow.execution.started_at
                  ? adminFormatDateTime(selectedExecutionRow.execution.started_at)
                  : null
              }
            />
            <AdminDetailRow
              label="Completed at"
              value={
                selectedExecutionRow.execution.completed_at
                  ? adminFormatDateTime(selectedExecutionRow.execution.completed_at)
                  : null
              }
            />
            <AdminDetailRow
              label="Duration"
              value={formatDuration(selectedExecutionRow.durationMs)}
            />
            <AdminDetailRow
              label="Steps completed"
              value={`${selectedExecutionRow.stepsCompleted} / ${selectedExecutionRow.totalSteps}`}
            />
            <AdminDetailRow
              label="Next retry at"
              value={
                selectedExecutionRow.execution.next_retry_at
                  ? adminFormatDateTime(selectedExecutionRow.execution.next_retry_at)
                  : null
              }
            />
          </AdminSection>

          <AdminSection title="Trigger information">
            <AdminDetailRow
              label="Trigger type"
              value={TRIGGER_LABELS[selectedExecutionRow.triggerType]}
            />
            <AdminDetailRow
              label="Trigger payload"
              value={safeJson(selectedExecutionRow.execution.trigger_payload)}
            />
            <p className="mt-2 text-[10px] text-[#94A3B8]">
              Demo payload reference only; no secrets or private credentials are
              displayed.
            </p>
          </AdminSection>

          <AdminSection title="Step-by-step execution history">
            {selectedExecutionRow.execution.steps.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No step history recorded for this execution.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedExecutionRow.execution.steps.map((step) => (
                  <div
                    key={step.id ?? `${step.position}-${step.action_type}`}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-[#111827]">
                        {step.position}. {step.label ?? step.action_type}
                      </p>
                      <AdminStatusPill tone={executionTone(step.status)}>
                        {adminFormatStatus(step.status)}
                      </AdminStatusPill>
                    </div>
                    <p className="mt-1 text-[10px] text-[#64748B]">
                      Action: {adminFormatStatus(step.action_type)} · Attempts:{" "}
                      {step.attempt_count}
                      {step.started_at
                        ? ` · Started ${adminFormatDateTime(step.started_at)}`
                        : ""}
                      {step.completed_at
                        ? ` · Completed ${adminFormatDateTime(step.completed_at)}`
                        : ""}
                    </p>
                    {step.reason ? (
                      <p className="mt-1 text-[10px] text-[#475569]">
                        {step.reason}
                      </p>
                    ) : null}
                    {step.result ? (
                      <p className="mt-1 text-[10px] text-[#94A3B8]">
                        Result: {safeJson(step.result)}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </AdminSection>

          <AdminSection title="Failure information">
            <AdminDetailRow
              label="Error summary"
              value={selectedExecutionRow.errorSummary}
              unavailable="No failure recorded"
            />
            <AdminDetailRow
              label="Failed / blocked step"
              value={
                selectedExecutionRow.failedStep
                  ? `${selectedExecutionRow.failedStep.position}. ${selectedExecutionRow.failedStep.label} (${adminFormatStatus(selectedExecutionRow.failedStep.status)})`
                  : null
              }
              unavailable="No failed step"
            />
            <AdminDetailRow
              label="Step reason"
              value={selectedExecutionRow.failedStep?.reason ?? null}
              unavailable="No step failure reason"
            />
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
              Safe simulated error details only. No stack traces, provider
              credentials or production AI responses are exposed.
            </p>
          </AdminSection>

          <AdminSection title="Related Admin activity (Admin-only)">
            {selectedExecutionAudit.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No related Admin audit entries recorded.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedExecutionAudit.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <p className="text-[11px] font-bold text-[#111827]">
                      {adminFormatStatus(entry.action)} ·{" "}
                      {adminFormatDateTime(entry.timestamp)}
                    </p>
                    <p className="mt-1 text-[10px] text-[#475569]">
                      {entry.detail}
                    </p>
                    <p className="mt-1 text-[10px] text-[#94A3B8]">
                      Actor: {entry.actor}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </AdminSection>
        </AdminDrawer>
      ) : null}

      {selectedIssueRow ? (
        <AdminDrawer
          title={selectedIssueRow.issue.summary}
          subtitle={`${selectedIssueRow.issue.id} · ${PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[selectedIssueRow.issue.category]} · ${PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS[selectedIssueRow.issue.status]}`}
          onClose={closeDrawer}
          actions={
            <>
              {selectedIssueRow.issue.status === "open" ? (
                <button
                  type="button"
                  onClick={() =>
                    handleMarkIssueReviewed(selectedIssueRow.issue.id)
                  }
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Mark reviewed
                </button>
              ) : null}
              {selectedIssueRow.issue.status !== "resolved" ? (
                <button
                  type="button"
                  onClick={() => {
                    setNote("");
                    setErrorMessage(null);
                    setConfirmMode("issue_resolve");
                  }}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Resolve / close
                </button>
              ) : null}
              {selectedIssueRow.issue.workflowId ? (
                <button
                  type="button"
                  onClick={() =>
                    openWorkflow(selectedIssueRow.issue.workflowId!)
                  }
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  View Workflow
                </button>
              ) : null}
              {selectedIssueRow.issue.executionId ? (
                <button
                  type="button"
                  onClick={() =>
                    openExecution(selectedIssueRow.issue.executionId!)
                  }
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  View Execution
                </button>
              ) : null}
              {selectedIssueRow.workspace.customerHref ? (
                <Link
                  href={selectedIssueRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
              <Link
                href={selectedIssueRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
            </>
          }
        >
          {errorMessage && !confirmMode ? (
            <AdminToast
              message={errorMessage}
              tone="error"
              onDismiss={() => setErrorMessage(null)}
            />
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            <AdminStatusPill tone={issueSeverityTone(selectedIssueRow.issue.severity)}>
              Severity:{" "}
              {PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS[selectedIssueRow.issue.severity]}
            </AdminStatusPill>
            <AdminStatusPill tone={issueStatusTone(selectedIssueRow.issue.status)}>
              Status:{" "}
              {PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS[selectedIssueRow.issue.status]}
            </AdminStatusPill>
            <AdminStatusPill tone="indigo">Simulated demo issue</AdminStatusPill>
          </div>

          <AdminSection title="Issue details">
            <AdminDetailRow label="Issue ID" value={selectedIssueRow.issue.id} />
            <AdminDetailRow
              label="Category"
              value={
                PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS[
                  selectedIssueRow.issue.category
                ]
              }
            />
            <AdminDetailRow
              label="Severity"
              value={
                PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS[
                  selectedIssueRow.issue.severity
                ]
              }
            />
            <AdminDetailRow
              label="Status"
              value={
                PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS[
                  selectedIssueRow.issue.status
                ]
              }
            />
            <AdminDetailRow
              label="Customer / workspace"
              value={`${selectedIssueRow.workspace.workspaceName} · ${selectedIssueRow.workspace.workspaceId}`}
            />
            <AdminDetailRow
              label="Owner"
              value={`${selectedIssueRow.workspace.ownerName} · ${selectedIssueRow.workspace.ownerEmail}`}
            />
            <AdminDetailRow
              label="Workflow reference"
              value={selectedIssueRow.workflowName}
            />
            <AdminDetailRow
              label="Execution reference"
              value={selectedIssueRow.executionLabel}
            />
            <AdminDetailRow
              label="AI service reference"
              value={selectedIssueRow.serviceName}
            />
            <AdminDetailRow
              label="Timestamp"
              value={adminFormatDateTime(selectedIssueRow.issue.timestamp)}
            />
            <AdminDetailRow
              label="Summary"
              value={selectedIssueRow.issue.summary}
            />
            <AdminDetailRow
              label="Safe error summary"
              value={selectedIssueRow.issue.safeError}
            />
            <AdminDetailRow
              label="Reviewed at"
              value={
                selectedIssueRow.issue.reviewedAt
                  ? adminFormatDateTime(selectedIssueRow.issue.reviewedAt)
                  : null
              }
            />
            <AdminDetailRow
              label="Reviewed by"
              value={selectedIssueRow.issue.reviewedBy}
            />
            <AdminDetailRow
              label="Resolved at"
              value={
                selectedIssueRow.issue.resolvedAt
                  ? adminFormatDateTime(selectedIssueRow.issue.resolvedAt)
                  : null
              }
            />
            <AdminDetailRow
              label="Resolved by"
              value={selectedIssueRow.issue.resolvedBy}
            />
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
              Marking reviewed or resolved is a demo triage state only. It does
              not repair, restart or verify any real AI provider, workflow or
              infrastructure service.
            </p>
          </AdminSection>

          <AdminSection title="Internal issue notes (Admin-only)">
            <textarea
              rows={3}
              value={issueNote}
              onChange={(event) => setIssueNote(event.target.value)}
              placeholder="Internal automation issue note"
              aria-label="Internal issue note"
              className={adminInputClass}
            />
            <button
              type="button"
              onClick={handleSaveIssueNote}
              className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
            >
              Save note
            </button>
            <div className="mt-3">
              {selectedIssueRow.issue.notes.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No internal notes recorded for this issue.
                </p>
              ) : (
                selectedIssueRow.issue.notes.map((entry) => (
                  <div
                    key={entry.id}
                    className="border-b border-[#F1F5F9] py-2 last:border-0"
                  >
                    <p className="text-[11px] text-[#111827]">{entry.body}</p>
                    <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                      {entry.author} · {adminFormatDateTime(entry.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </AdminSection>

          <AdminSection title="Admin audit (Admin-only)">
            {selectedIssueAudit.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No Admin audit entries recorded for this issue yet.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedIssueAudit.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <p className="text-[11px] font-bold text-[#111827]">
                      {adminFormatStatus(entry.action)} ·{" "}
                      {adminFormatDateTime(entry.timestamp)}
                    </p>
                    <p className="mt-1 text-[10px] text-[#475569]">
                      {entry.detail}
                    </p>
                    <p className="mt-1 text-[10px] text-[#94A3B8]">
                      Actor: {entry.actor}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </AdminSection>
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode)}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmMode === "wf_pause"
            ? "Pause workflow"
            : confirmMode === "wf_resume"
              ? "Resume workflow"
              : confirmMode === "wf_disable"
                ? "Disable workflow"
                : confirmMode === "wf_enable"
                  ? "Enable workflow"
                  : "Resolve issue"
        }
        tone={
          confirmMode === "wf_pause" || confirmMode === "wf_disable"
            ? "danger"
            : "primary"
        }
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "wf_pause" || confirmMode === "wf_disable" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                {confirmMode === "wf_pause"
                  ? "Pause reason *"
                  : "Disable reason *"}
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={
                  confirmMode === "wf_pause"
                    ? "Reason for pausing workflow"
                    : "Reason for disabling workflow"
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional, Admin-only)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}
        {confirmMode === "wf_resume" || confirmMode === "wf_enable" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional, Admin-only)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {confirmMode === "issue_resolve" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional, Admin-only)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {errorMessage && confirmMode ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}
