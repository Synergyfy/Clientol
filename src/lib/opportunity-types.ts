export type OpportunityStatus =
  | "open"
  | "qualified"
  | "won"
  | "lost"
  | "disqualified";

export type OpportunityStage =
  | "discovery"
  | "initial_contact"
  | "needs_assessment"
  | "proposal"
  | "negotiation"
  | "closed";

export interface Opportunity {
  id: string;
  workspace_id: string;
  workspace_lead_id: string | null;
  organisation_id: string | null;
  contact_id: string | null;
  source_conversation_id: string | null;
  title: string;
  description: string | null;
  qualification_reason: string | null;
  outcome_reason: string | null;
  estimated_value: string | null;
  currency: string | null;
  status: OpportunityStatus;
  stage: OpportunityStage;
  owner_membership_id: string | null;
  created_by_membership_id: string | null;
  confirmed_by_membership_id: string | null;
  closed_by_membership_id: string | null;
  qualified_at: string | null;
  won_at: string | null;
  lost_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OpportunityHistoryEvent {
  id: string;
  workspace_id: string | null;
  actor_user_id: string | null;
  event_type: string;
  target_type: string | null;
  target_id: string | null;
  event_data: Record<string, unknown> | null;
  created_at: string;
}

export interface OpportunityCreateInput {
  title: string;
  description?: string | null;
  workspace_lead_id?: string | null;
  organisation_id?: string | null;
  contact_id?: string | null;
  source_conversation_id?: string | null;
  estimated_value?: string | null;
  currency?: string | null;
  stage?: OpportunityStage;
  confirm_qualified?: boolean;
  qualification_reason?: string | null;
  allow_duplicate?: boolean;
}

export const OPPORTUNITY_STATUS_OPTIONS: {
  value: OpportunityStatus;
  label: string;
}[] = [
  { value: "open", label: "Open" },
  { value: "qualified", label: "Qualified" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "disqualified", label: "Disqualified" },
];

export const OPPORTUNITY_STAGE_OPTIONS: {
  value: OpportunityStage;
  label: string;
}[] = [
  { value: "discovery", label: "Discovery" },
  { value: "initial_contact", label: "Initial Contact" },
  { value: "needs_assessment", label: "Needs Assessment" },
  { value: "proposal", label: "Proposal" },
  { value: "negotiation", label: "Negotiation" },
  { value: "closed", label: "Closed" },
];

export const ACTIVE_OPPORTUNITY_STAGES = OPPORTUNITY_STAGE_OPTIONS.filter(
  (item) => item.value !== "closed"
);

export function formatOpportunityLabel(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}
