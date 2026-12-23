export type WorkflowStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "active"
  | "paused"
  | "archived";
export type WorkflowExecutionStatus =
  | "pending"
  | "running"
  | "paused"
  | "needs_review"
  | "blocked"
  | "failed"
  | "completed"
  | "cancelled";
export type WorkflowStepStatus =
  | "pending"
  | "running"
  | "retry_scheduled"
  | "completed"
  | "skipped"
  | "blocked"
  | "needs_review"
  | "failed"
  | "cancelled";
export type WorkflowTriggerType =
  | "manual"
  | "campaign_approved"
  | "prospect_qualified";
export type WorkflowPlanStatus = "proposed" | "approved" | "rejected";
export type WorkflowSource = "template" | "custom" | "ai";

export interface WorkflowStep {
  id?: string;
  position: number;
  action_type: string;
  label?: string | null;
  config: Record<string, unknown>;
  conditions: Array<Record<string, unknown>>;
}

export interface Workflow {
  id: string;
  workspace_id: string;
  name: string;
  description?: string | null;
  status: WorkflowStatus;
  trigger_type: WorkflowTriggerType;
  trigger_config: Record<string, unknown>;
  config: Record<string, unknown>;
  revision: number;
  approved_revision?: number | null;
  approved_by_membership_id?: string | null;
  approved_at?: string | null;
  activated_at?: string | null;
  activated_by_membership_id?: string | null;
  paused_at?: string | null;
  paused_by_membership_id?: string | null;
  archived_at?: string | null;
  archived_by_membership_id?: string | null;
  template_key?: string | null;
  template_version?: number | null;
  source?: WorkflowSource;
  created_by_membership_id?: string | null;
  updated_by_membership_id?: string | null;
  created_at: string;
  updated_at: string;
  steps: WorkflowStep[];
}

export interface WorkflowStepInput {
  action_type: string;
  label?: string | null;
  config: Record<string, unknown>;
  conditions: Array<Record<string, unknown>>;
}

export interface WorkflowUpdateInput {
  name?: string;
  description?: string | null;
  trigger_type?: WorkflowTriggerType;
  trigger_config?: Record<string, unknown>;
  config?: Record<string, unknown>;
  steps?: WorkflowStepInput[];
  change_reason?: string | null;
}

export interface WorkflowCreateInput {
  name?: string;
  description?: string | null;
  template_key?: string;
  template_version?: number;
  trigger_type?: WorkflowTriggerType;
  trigger_config?: Record<string, unknown>;
  config?: Record<string, unknown>;
  steps?: WorkflowStepInput[];
}

export interface WorkflowTemplate {
  key: string;
  version: number;
  name: string;
  description?: string | null;
  trigger_type: WorkflowTriggerType;
  trigger_config?: Record<string, unknown>;
  config?: Record<string, unknown>;
  steps: Array<{
    action_type: string;
    label?: string | null;
    config: Record<string, unknown>;
    conditions: Array<Record<string, unknown>>;
  }>;
}

export interface WorkflowStepExecution {
  id: string;
  workspace_id?: string;
  position: number;
  action_type: string;
  label?: string | null;
  config?: Record<string, unknown>;
  conditions?: Array<Record<string, unknown>>;
  status: WorkflowStepStatus;
  attempt_count: number;
  next_retry_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  reason?: string | null;
  result?: Record<string, unknown> | null;
}

export interface WorkflowExecution {
  id: string;
  workspace_id: string;
  workflow_id: string;
  workflow_revision: number;
  trigger_type: WorkflowTriggerType;
  trigger_payload: Record<string, unknown>;
  status: WorkflowExecutionStatus;
  current_step_position?: number | null;
  next_retry_at?: string | null;
  failure_reason?: string | null;
  requested_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  paused_at?: string | null;
  cancelled_at?: string | null;
  updated_at?: string | null;
  steps: WorkflowStepExecution[];
}

export interface WorkflowExecutionStatusSummary {
  id: string;
  workflow_id: string;
  status: WorkflowExecutionStatus;
  current_step_position?: number | null;
  completed_steps: number;
  total_steps: number;
  blocked_reason?: string | null;
  next_retry_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
}

export interface PlanStepProposal {
  action_type: string;
  label?: string | null;
  config: Record<string, unknown>;
  conditions: Array<Record<string, unknown>>;
}

export interface AcquisitionPlan {
  objective: string;
  target_market: string;
  criteria: string[];
  discovery_steps: PlanStepProposal[];
  qualification_steps: PlanStepProposal[];
  contact_steps: PlanStepProposal[];
  outreach_steps: PlanStepProposal[];
  approvals: string[];
  missing_information: string[];
  assumptions: string[];
  user_facts: string[];
  inferred_suggestions: string[];
}

export interface WorkflowPlanProposal {
  id: string;
  workspace_id: string;
  objective: string;
  status: WorkflowPlanStatus;
  provider?: string | null;
  model?: string | null;
  plan_data: AcquisitionPlan;
  created_at: string;
  updated_at: string;
  reviewed_at?: string | null;
  workflow_id?: string | null;
}
