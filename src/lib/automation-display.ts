import type { ICP } from "./business-types";
import type {
  Campaign,
  FollowUpProgressionStatus,
  FollowUpRunStatus,
} from "./outreach-types";
import type {
  Workflow,
  WorkflowExecutionStatus,
  WorkflowStatus,
  WorkflowStep,
  WorkflowStepStatus,
  WorkflowTriggerType,
} from "./workflow-types";

export const WORKFLOW_STATUS_STYLES: Record<WorkflowStatus, string> = {
  draft: "bg-surface-container-high text-on-surface-variant",
  pending_approval: "bg-amber-50 text-amber-800",
  approved: "bg-secondary-fixed text-on-secondary-fixed-variant",
  active: "bg-primary text-on-primary",
  paused: "bg-error-container/40 text-error",
  archived: "bg-surface-container text-on-surface-variant",
};

export const WORKFLOW_STATUS_LABELS: Record<WorkflowStatus, string> = {
  draft: "Draft",
  pending_approval: "Awaiting approval",
  approved: "Approved",
  active: "Active",
  paused: "Paused",
  archived: "Archived",
};

export const WORKFLOW_EXECUTION_STATUS_STYLES: Record<
  WorkflowExecutionStatus,
  string
> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  running: "bg-primary-fixed text-on-primary-fixed-variant",
  paused: "bg-amber-50 text-amber-900",
  needs_review: "bg-tertiary-container text-on-tertiary-container",
  blocked: "bg-error-container/40 text-error",
  failed: "bg-error-container text-on-error-container",
  completed: "bg-secondary-fixed text-on-secondary-fixed-variant",
  cancelled: "bg-surface-container text-on-surface-variant",
};

export const WORKFLOW_EXECUTION_STATUS_LABELS: Record<
  WorkflowExecutionStatus,
  string
> = {
  pending: "Pending",
  running: "Running",
  paused: "Paused",
  needs_review: "Needs review",
  blocked: "Blocked",
  failed: "Failed",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const WORKFLOW_STEP_STATUS_STYLES: Record<
  WorkflowStepStatus,
  string
> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  running: "bg-primary-fixed text-on-primary-fixed-variant",
  retry_scheduled: "bg-amber-50 text-amber-900",
  completed: "bg-secondary-fixed text-on-secondary-fixed-variant",
  skipped: "bg-surface-container text-on-surface-variant",
  blocked: "bg-error-container/40 text-error",
  needs_review: "bg-tertiary-container text-on-tertiary-container",
  failed: "bg-error-container text-on-error-container",
  cancelled: "bg-surface-container text-on-surface-variant",
};

export const WORKFLOW_STEP_STATUS_LABELS: Record<
  WorkflowStepStatus,
  string
> = {
  pending: "Pending",
  running: "Running",
  retry_scheduled: "Retry scheduled",
  completed: "Completed",
  skipped: "Skipped",
  blocked: "Blocked",
  needs_review: "Needs review",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const WORKFLOW_TRIGGER_LABELS: Record<WorkflowTriggerType, string> = {
  manual: "Run manually",
  campaign_approved: "When a campaign is approved",
  prospect_qualified: "When a prospect is qualified",
};

export const WORKFLOW_ACTION_LABELS: Record<string, string> = {
  discover_companies: "Find matching companies",
  discover_people: "Discover decision-makers",
  create_or_update_leads: "Create or update workspace leads",
  qualify_leads: "Assess leads against your ICP",
  prepare_campaign_drafts: "Prepare campaign and message drafts",
  submit_campaign: "Submit campaign for human approval",
  execute_campaign: "Activate approved campaign delivery",
  flag_review: "Hand off to human review",
};

export const WORKFLOW_ACTION_DESCRIPTIONS: Record<string, string> = {
  discover_companies:
    "Searches the workspace's governed discovery source and records evidence. It does not invent companies.",
  discover_people:
    "Looks for decision-makers for an organisation and can save permitted contacts or leads.",
  create_or_update_leads:
    "Creates or updates workspace leads from prior discovery evidence or configured values.",
  qualify_leads:
    "Assesses leads against the active Ideal Customer Profile and records the result.",
  prepare_campaign_drafts:
    "Prepares a campaign and message drafts from known fields only. It never approves or launches it.",
  submit_campaign:
    "Submits the prepared campaign for independent human approval.",
  execute_campaign:
    "Activates an already-approved campaign. Existing approval, eligibility and stop-signal gates still apply.",
  flag_review:
    "Queues a human review item. It does not send messages, reply or negotiate.",
};

export const WORKFLOW_CONDITION_LABELS: Record<string, string> = {
  leads_qualified: "Qualified leads exist",
  campaign_approved: "Campaign approval is current",
  campaign_status: "Campaign status matches",
  recipients_eligible: "Eligible approved recipients exist",
  no_stop_signals: "No stop signals or suppression",
  has_replies: "Replies exist",
};

export const FOLLOW_UP_PROGRESS_STYLES: Record<
  FollowUpProgressionStatus,
  string
> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  active: "bg-primary-fixed text-on-primary-fixed-variant",
  completed: "bg-secondary-fixed text-on-secondary-fixed-variant",
  stopped: "bg-surface-container-high text-on-surface-variant",
  blocked: "bg-error-container/40 text-error",
  failed: "bg-error-container text-on-error-container",
  uncertain: "bg-amber-50 text-amber-900",
  cancelled: "bg-surface-container text-on-surface-variant",
};

export const FOLLOW_UP_PROGRESS_LABELS: Record<
  FollowUpProgressionStatus,
  string
> = {
  pending: "Pending",
  active: "Active",
  completed: "Completed",
  stopped: "Stopped",
  blocked: "Blocked",
  failed: "Failed",
  uncertain: "Uncertain",
  cancelled: "Cancelled",
};

export const FOLLOW_UP_RUN_STYLES: Record<FollowUpRunStatus, string> = {
  scheduled: "bg-surface-container-high text-on-surface-variant",
  sending: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  accepted: "bg-secondary-fixed text-on-secondary-fixed-variant",
  skipped: "bg-surface-container text-on-surface-variant",
  blocked: "bg-error-container/40 text-error",
  failed: "bg-error-container text-on-error-container",
  uncertain: "bg-amber-50 text-amber-900",
  cancelled: "bg-surface-container text-on-surface-variant",
};

export const FOLLOW_UP_RUN_LABELS: Record<FollowUpRunStatus, string> = {
  scheduled: "Scheduled",
  sending: "Sending",
  accepted: "Accepted by sending service",
  skipped: "Skipped",
  blocked: "Blocked",
  failed: "Failed",
  uncertain: "Uncertain",
  cancelled: "Cancelled",
};

export function formatAutomationDate(
  value: string | null | undefined,
  fallback = "Not recorded"
): string {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatDelaySeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Not set";
  const units: Array<[number, string]> = [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [size, label] of units) {
    if (seconds % size === 0) {
      const count = seconds / size;
      return `${count} ${label}${count === 1 ? "" : "s"}`;
    }
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

export function workflowAttentionExecutions(
  workflows: Workflow[],
  executionsByWorkflow: Record<string, import("./workflow-types").WorkflowExecution[]>
): import("./workflow-types").WorkflowExecution[] {
  const ids = new Set(workflows.map((workflow) => workflow.id));
  return Object.entries(executionsByWorkflow)
    .filter(([workflowId]) => ids.has(workflowId))
    .flatMap(([, executions]) => executions)
    .filter((execution) =>
      ["failed", "blocked", "needs_review"].includes(execution.status)
    )
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at));
}

function campaignLabel(
  campaignId: unknown,
  campaigns: Campaign[]
): string | null {
  if (typeof campaignId !== "string" || !campaignId) return null;
  return (
    campaigns.find((campaign) => campaign.id === campaignId)?.name ??
    `Campaign ${campaignId.slice(0, 8)}`
  );
}

export function workflowTriggerDescription(
  triggerType: WorkflowTriggerType,
  triggerConfig: Record<string, unknown>,
  campaigns: Campaign[],
  icps: ICP[]
): string {
  if (triggerType === "manual") {
    return "Started explicitly from Automation Studio or an authorised manual request.";
  }
  if (triggerType === "campaign_approved") {
    const campaign = campaignLabel(triggerConfig.campaign_id, campaigns);
    return campaign
      ? `Starts when ${campaign} is approved with a current approval.`
      : "Starts when any campaign in this workspace is approved with a current approval.";
  }
  const icpId = triggerConfig.icp_id;
  if (typeof icpId === "string" && icpId) {
    const icp = icps.find((item) => item.id === icpId);
    return `Starts when a lead matching ${icp?.name ?? "the selected ICP"} is qualified.`;
  }
  return "Starts when a workspace lead is qualified.";
}

export function stepConfigSummary(
  step: Pick<WorkflowStep, "action_type" | "config">,
  campaigns: Campaign[],
  campaignsForOrg?: { id: string; name: string }[]
): string[] {
  const config = step.config ?? {};
  switch (step.action_type) {
    case "discover_companies": {
      const lines: string[] = [];
      if (typeof config.company_name === "string" && config.company_name)
        lines.push(`Company name: ${config.company_name}`);
      if (typeof config.country === "string" && config.country)
        lines.push(`Country: ${config.country}`);
      if (typeof config.limit === "number") lines.push(`Result limit: ${config.limit}`);
      lines.push(
        config.use_icp_context === false
          ? "Does not use ICP search context"
          : "Uses ICP search context"
      );
      if (config.convert_to_leads === true)
        lines.push("Converts results to workspace leads");
      return lines;
    }
    case "discover_people": {
      const lines: string[] = [];
      if (typeof config.organisation_id === "string") {
        const organisation = campaignsForOrg?.find(
          (item) => item.id === config.organisation_id
        );
        lines.push(`Organisation: ${organisation?.name ?? config.organisation_id}`);
      }
      if (typeof config.limit === "number") lines.push(`Result limit: ${config.limit}`);
      lines.push(
        config.save_results === true
          ? "Saves permitted results"
          : "Does not save results automatically"
      );
      if (config.create_leads === true) lines.push("Creates leads for saved contacts");
      if (config.job_title) lines.push(`Job title filter: ${config.job_title}`);
      if (config.seniority) lines.push(`Seniority filter: ${config.seniority}`);
      return lines;
    }
    case "create_or_update_leads": {
      const lines: string[] = [];
      if (config.use_previous_discovery !== false)
        lines.push("Uses prior discovery results when present");
      if (config.status) lines.push(`Lead status: ${config.status}`);
      if (config.priority) lines.push(`Priority: ${config.priority}`);
      if (config.source) lines.push(`Source: ${config.source}`);
      lines.push(
        config.allow_update === false
          ? "Does not update existing leads"
          : "May update existing leads"
      );
      if (config.notes) lines.push("Adds recorded lead notes");
      return lines;
    }
    case "qualify_leads": {
      return [
        config.require_icp_fit === false
          ? "Does not require ICP fit"
          : "Requires ICP fit before marking qualified",
      ];
    }
    case "prepare_campaign_drafts": {
      const lines: string[] = [];
      if (typeof config.campaign_name === "string")
        lines.push(`Campaign name: ${config.campaign_name}`);
      if (typeof config.subject === "string" && config.subject)
        lines.push(`Subject: ${config.subject}`);
      lines.push(
        config.use_qualified_leads === false
          ? "Uses configured recipients only"
          : "Uses qualified workspace leads as recipients"
      );
      lines.push(
        config.body_format === "html" ? "Draft body format: HTML" : "Draft body format: Plain text"
      );
      return lines;
    }
    case "submit_campaign": {
      const campaign = campaignLabel(config.campaign_id, campaigns);
      return [campaign ? `Campaign: ${campaign}` : "Uses the prepared campaign from earlier steps or run context."];
    }
    case "execute_campaign": {
      const campaign = campaignLabel(config.campaign_id, campaigns);
      return [
        campaign
          ? `Campaign: ${campaign}`
          : "Uses the campaign from the run context or an earlier step.",
        "Still requires a current campaign approval and eligible recipients.",
      ];
    }
    case "flag_review": {
      const lines: string[] = [];
      if (typeof config.reason === "string" && config.reason)
        lines.push(`Review reason: ${config.reason}`);
      if (
        typeof config.suggested_next_action === "string" &&
        config.suggested_next_action
      )
        lines.push(`Suggested next action: ${config.suggested_next_action}`);
      lines.push("Creates a review hand-off only - no reply or message is sent.");
      return lines;
    }
    default:
      return [];
  }
}

export function conditionSummary(
  condition: Record<string, unknown>,
  campaigns: Campaign[]
): string {
  const type = String(condition.type ?? "");
  const label = WORKFLOW_CONDITION_LABELS[type] ?? type;
  switch (type) {
    case "leads_qualified": {
      const count = condition.min_count;
      return `${label}${typeof count === "number" ? ` (minimum ${count})` : ""}`;
    }
    case "campaign_approved": {
      const campaign = campaignLabel(condition.campaign_id, campaigns);
      return campaign ? `${label} (${campaign})` : label;
    }
    case "campaign_status": {
      const campaign = campaignLabel(condition.campaign_id, campaigns);
      const status = String(condition.status ?? "");
      return `${label}: ${status.replaceAll("_", " ")}${campaign ? ` (${campaign})` : ""}`;
    }
    case "recipients_eligible": {
      const count = condition.min_count;
      return `${label}${typeof count === "number" ? ` (minimum ${count})` : ""}`;
    }
    case "has_replies": {
      const count = condition.min_count;
      const category = String(condition.category ?? "");
      return `${label}${typeof count === "number" ? ` (minimum ${count})` : ""}${
        category ? `: ${category.replaceAll("_", " ")}` : ""
      }`;
    }
    case "no_stop_signals": {
      const campaign = campaignLabel(condition.campaign_id, campaigns);
      return campaign ? `${label} (${campaign})` : label;
    }
    default:
      return label;
  }
}

export function workflowAttentionLabel(status: WorkflowExecutionStatus): string {
  if (status === "failed") return "Failed execution";
  if (status === "blocked") return "Blocked execution";
  if (status === "needs_review") return "Needs human review";
  return WORKFLOW_EXECUTION_STATUS_LABELS[status];
}
