import {
  LEAD_STATUS_OPTIONS,
  QUALIFICATION_STATUS_OPTIONS,
  type LeadStatus,
  type QualificationStatus,
} from "./intelligence-types";

export const LEAD_STAGE_STYLES: Record<LeadStatus, string> = {
  new: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  researching: "bg-surface-container-high text-on-surface-variant",
  qualified: "bg-secondary-container text-on-secondary-container",
  unqualified: "bg-error-container/40 text-error",
  contacted: "bg-tertiary-container/40 text-on-tertiary-container",
  engaged: "bg-secondary-fixed/50 text-on-secondary-fixed-variant",
  converted: "bg-secondary text-on-secondary",
  archived: "bg-surface-container-high text-on-surface-variant",
};

export function leadStageLabel(status: LeadStatus): string {
  return (
    LEAD_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
    status
  );
}

export function qualificationLabel(status: QualificationStatus): string {
  return (
    QUALIFICATION_STATUS_OPTIONS.find((option) => option.value === status)
      ?.label ?? status
  );
}

export function qualificationTone(status: QualificationStatus): string {
  switch (status) {
    case "qualified":
      return "bg-secondary-container text-on-secondary-container";
    case "unqualified":
      return "bg-error-container/40 text-error";
    case "needs_review":
      return "bg-amber-50 text-amber-800";
    case "unreviewed":
    default:
      return "bg-surface-container-high text-on-surface-variant";
  }
}

export function formatLeadDate(value: string | null | undefined): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
}
