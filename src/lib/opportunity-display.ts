import type {
  Opportunity,
  OpportunityHistoryEvent,
  OpportunityStage,
  OpportunityStatus,
} from "./opportunity-types";

export const OPPORTUNITY_STATUS_STYLES: Record<OpportunityStatus, string> = {
  open: "bg-primary-fixed/50 text-on-primary-fixed-variant",
  qualified: "bg-secondary-fixed text-on-secondary-fixed-variant",
  won: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  lost: "bg-error-container text-on-error-container",
  disqualified: "bg-surface-container-high text-on-surface-variant",
};

export const OPPORTUNITY_STAGE_STYLES: Record<OpportunityStage, string> = {
  discovery: "bg-surface-container text-on-surface-variant",
  initial_contact: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  needs_assessment: "bg-primary-fixed text-on-primary-fixed-variant",
  proposal: "bg-secondary-fixed text-on-secondary-fixed-variant",
  negotiation: "bg-tertiary-container text-on-tertiary-container",
  closed: "bg-surface-container-high text-on-surface-variant",
};

export function opportunityStatusLabel(status: OpportunityStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "qualified":
      return "Qualified";
    case "won":
      return "Won";
    case "lost":
      return "Lost";
    case "disqualified":
      return "Disqualified";
  }
}

export function opportunityStageLabel(stage: OpportunityStage): string {
  switch (stage) {
    case "discovery":
      return "Discovery";
    case "initial_contact":
      return "Initial contact";
    case "needs_assessment":
      return "Needs assessment";
    case "proposal":
      return "Proposal";
    case "negotiation":
      return "Negotiation";
    case "closed":
      return "Closed";
  }
}

export function isOpportunityClosed(status: OpportunityStatus): boolean {
  return status === "won" || status === "lost" || status === "disqualified";
}

export function formatOpportunityDate(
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

export function formatOpportunityValue(
  opportunity: Pick<Opportunity, "estimated_value" | "currency">
): string | null {
  const raw = opportunity.estimated_value;
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return null;
  }
  const numeric = Number(raw);
  const formatted = Number.isFinite(numeric)
    ? numeric.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : String(raw);
  return opportunity.currency
    ? `${opportunity.currency} ${formatted}`
    : formatted;
}

export function opportunityHistoryDetail(
  event: OpportunityHistoryEvent
): string | null {
  const data = event.event_data;
  if (!data) return null;
  const read = (key: string): string | null => {
    const value = data[key];
    return typeof value === "string" && value.trim() ? value : null;
  };
  const fromStage = read("previous_stage");
  const toStage = read("new_stage");
  const fromStatus = read("previous_status");
  const toStatus = read("new_status");
  const reason = read("reason") ?? read("outcome_reason");
  const parts: string[] = [];
  if (fromStage && toStage) {
    parts.push(`${opportunityStageLabel(fromStage as OpportunityStage)} -> ${opportunityStageLabel(toStage as OpportunityStage)}`);
  } else if (toStage) {
    parts.push(`Stage: ${opportunityStageLabel(toStage as OpportunityStage)}`);
  }
  if (fromStatus && toStatus) {
    parts.push(`${opportunityStatusLabel(fromStatus as OpportunityStatus)} -> ${opportunityStatusLabel(toStatus as OpportunityStatus)}`);
  } else if (toStatus) {
    parts.push(`Status: ${opportunityStatusLabel(toStatus as OpportunityStatus)}`);
  }
  if (reason) parts.push(reason);
  return parts.length > 0 ? parts.join(" | ") : null;
}

export function opportunityHistoryLabel(eventType: string): string {
  return eventType
    .replace(/^opportunity\./, "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}
