export interface ProposedFollowUpTemplate {
  label: string;
  expectedDay: number;
  delaySeconds: number;
  subjectTemplate: string;
  bodyTemplate: string;
}

/**
 * Product-proposed default sequence for Customer Outreach.
 *
 * These values are defaults only. The backend remains authoritative for the
 * allowed number of steps and delay bounds, and Admin configuration may supply
 * different limits. Always resolve these through getSuggestedFollowUpTemplates
 * before using them in a campaign sequence.
 */
export const PROPOSED_FOLLOW_UP_SCHEDULE = {
  maxEmailsPerProspect: 4,
  initialEmail: {
    label: "Initial email",
    expectedDay: 1,
  },
  followUps: [
    {
      label: "Follow-up 1",
      expectedDay: 4,
      delaySeconds: 259_200,
      subjectTemplate: "Re: {{campaign_name}}",
      bodyTemplate:
        "Hi {{recipient_name}},\n\nJust following up on my note about {{organisation_name}}. I would be happy to share a few relevant ideas if that would help.\n\nBest,\n{{sender_name}}",
    },
    {
      label: "Follow-up 2",
      expectedDay: 8,
      delaySeconds: 345_600,
      subjectTemplate: "Re: {{campaign_name}}",
      bodyTemplate:
        "Hi {{recipient_name}},\n\nOne more quick follow-up for {{organisation_name}}. If the timing is not right, just let me know and I will close the loop.\n\nBest,\n{{sender_name}}",
    },
    {
      label: "Final follow-up",
      expectedDay: 14,
      delaySeconds: 518_400,
      subjectTemplate: "Re: {{campaign_name}}",
      bodyTemplate:
        "Hi {{recipient_name}},\n\nI will leave this here for now. If {{organisation_name}} would like to revisit this later, simply reply and I will pick it up.\n\nBest,\n{{sender_name}}",
    },
  ] satisfies ProposedFollowUpTemplate[],
} as const;

export interface SuggestedFollowUpTemplate {
  delaySeconds: number;
  subjectTemplate: string;
  bodyTemplate: string;
}

export function getSuggestedFollowUpTemplates(input: {
  maxSteps: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
}): SuggestedFollowUpTemplate[] {
  const maxSteps = Math.max(0, Math.floor(input.maxSteps));
  return PROPOSED_FOLLOW_UP_SCHEDULE.followUps
    .filter(
      (step) =>
        step.delaySeconds >= input.minDelaySeconds &&
        step.delaySeconds <= input.maxDelaySeconds
    )
    .slice(0, maxSteps)
    .map((step) => ({
      delaySeconds: step.delaySeconds,
      subjectTemplate: step.subjectTemplate,
      bodyTemplate: step.bodyTemplate,
    }));
}

export function formatFollowUpDelay(seconds: number): string {
  if (seconds % 86_400 === 0) {
    const days = seconds / 86_400;
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  if (seconds % 3_600 === 0) {
    const hours = seconds / 3_600;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}
