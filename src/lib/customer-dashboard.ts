import {
  hasIdealClientsPreferences,
  isBusinessProfileSufficient,
} from "./business-completion";
import type { BusinessProfile, ICP, Service } from "./business-types";
import type { Conversation } from "./conversation-types";
import type { Contact, Lead, Organisation } from "./intelligence-types";
import type { Opportunity } from "./opportunity-types";
import type {
  CampaignDetail,
  CampaignRecipient,
  FollowUpProgress,
} from "./outreach-types";
import type {
  Workflow,
  WorkflowExecution,
} from "./workflow-types";

export interface CustomerDashboardData {
  profile: BusinessProfile | null;
  services: Service[];
  icp: ICP | null;
  leads: Lead[];
  organisations: Organisation[];
  contacts: Contact[];
  campaigns: CampaignDetail[];
  campaignRecipients: Record<string, CampaignRecipient[]>;
  conversations: Conversation[];
  opportunities: Opportunity[];
  workflows: Workflow[];
  workflowExecutions: Record<string, WorkflowExecution[]>;
  followUpProgress: Record<string, FollowUpProgress[]>;
}

export type AcquisitionStageId =
  | "business_profile"
  | "ideal_customers"
  | "discover_prospects"
  | "qualify_leads"
  | "prepare_outreach"
  | "launch_follow_up"
  | "manage_opportunities";

export type AcquisitionStageStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "action_required";

export const ACQUISITION_STAGE_STATUS_LABELS: Record<
  AcquisitionStageStatus,
  string
> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  action_required: "Action required",
};

export interface AcquisitionStage {
  id: AcquisitionStageId;
  title: string;
  description: string;
  status: AcquisitionStageStatus;
  statusLabel: string;
  href: string;
}

export interface DashboardMetrics {
  prospectsDiscovered: number;
  qualifiedLeads: number;
  outreachSent: number;
  repliesReceived: number;
  activeOpportunities: number;
  activeAutomations: number;
  pausedAutomations: number;
  automationAttention: number;
  followUpActivity: number;
  followUpAttention: number;
}

export interface RecentActivityItem {
  id: string;
  kind:
    | "profile"
    | "icp"
    | "discovery"
    | "lead"
    | "campaign"
    | "conversation"
    | "opportunity"
    | "automation"
    | "followup";
  title: string;
  detail: string;
  timestamp: string;
  icon: string;
}

export interface NextRecommendation {
  stageId: AcquisitionStageId;
  eyebrow: string;
  title: string;
  description: string;
  why: string;
  requirement: string;
  ctaLabel: string;
  href: string;
  requiresCredits: boolean;
}

export interface CustomerDashboardGuidance {
  stages: AcquisitionStage[];
  metrics: DashboardMetrics;
  activity: RecentActivityItem[];
  recommendation: NextRecommendation;
  completedStages: number;
  totalStages: number;
  isNewCustomer: boolean;
  hasPerformanceData: boolean;
  leadsNeedingReview: number;
  conversationsNeedingReview: number;
}

function validTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  return Number.isNaN(new Date(value).getTime()) ? null : value;
}

function buildRecentActivity(data: CustomerDashboardData): RecentActivityItem[] {
  const events: RecentActivityItem[] = [];

  if (data.profile?.updated_at) {
    const timestamp = validTimestamp(data.profile.updated_at);
    if (timestamp) {
      events.push({
        id: `activity-profile-${data.profile.id}`,
        kind: "profile",
        title: "Business profile updated",
        detail: data.profile.display_name || "Business profile",
        timestamp,
        icon: "business_center",
      });
    }
  }
  if (data.icp?.updated_at) {
    const timestamp = validTimestamp(data.icp.updated_at);
    if (timestamp) {
      events.push({
        id: `activity-icp-${data.icp.id}`,
        kind: "icp",
        title: "Ideal customer profile updated",
        detail: data.icp.name || "Primary ICP",
        timestamp,
        icon: "track_changes",
      });
    }
  }
  data.organisations.forEach((organisation) => {
    const timestamp = validTimestamp(
      organisation.created_at ?? organisation.first_observed_at
    );
    if (!timestamp) return;
    events.push({
      id: `activity-org-${organisation.id}`,
      kind: "discovery",
      title: "Prospect discovered",
      detail: organisation.name,
      timestamp,
      icon: "person_search",
    });
  });
  data.leads.forEach((lead) => {
    const timestamp = validTimestamp(lead.created_at);
    if (timestamp) {
      events.push({
        id: `activity-lead-${lead.id}`,
        kind: "lead",
        title: "Lead added",
        detail: lead.display_name,
        timestamp,
        icon: "folder_shared",
      });
    }
    if (
      (lead.qualification_status === "qualified" ||
        lead.qualification_status === "unqualified") &&
      lead.qualified_at
    ) {
      const qualifiedTimestamp = validTimestamp(lead.qualified_at);
      if (qualifiedTimestamp) {
        const qualified = lead.qualification_status === "qualified";
        events.push({
          id: `activity-lead-qualified-${lead.id}`,
          kind: "lead",
          title: qualified ? "Lead qualified" : "Lead marked unqualified",
          detail: lead.display_name,
          timestamp: qualifiedTimestamp,
          icon: qualified ? "verified" : "block",
        });
      }
    }
  });
  data.campaigns.forEach((campaign) => {
    const timestamp = validTimestamp(
      campaign.updated_at ?? campaign.approved_at ?? campaign.created_at
    );
    if (!timestamp) return;
    const launched = ["active", "paused", "completed"].includes(campaign.status);
    const title =
      campaign.status === "cancelled"
        ? "Campaign cancelled"
        : campaign.status === "completed"
          ? "Campaign completed"
          : launched
            ? "Campaign launched"
            : "Campaign prepared";
    events.push({
      id: `activity-campaign-${campaign.id}`,
      kind: "campaign",
      title,
      detail: campaign.name,
      timestamp,
      icon: "forward_to_inbox",
    });
  });
  data.conversations.forEach((conversation) => {
    if (conversation.last_inbound_at) {
      const timestamp = validTimestamp(conversation.last_inbound_at);
      if (timestamp) {
        events.push({
          id: `activity-conversation-in-${conversation.id}`,
          kind: "conversation",
          title: "Reply received",
          detail:
            conversation.contact_name ??
            conversation.organisation_name ??
            conversation.subject,
          timestamp,
          icon: "mark_email_read",
        });
      }
      return;
    }
    if (conversation.last_outbound_at) {
      const timestamp = validTimestamp(conversation.last_outbound_at);
      if (timestamp) {
        events.push({
          id: `activity-conversation-out-${conversation.id}`,
          kind: "conversation",
          title: "Email activity recorded",
          detail: conversation.subject,
          timestamp,
          icon: "mail",
        });
      }
    }
  });
  data.opportunities.forEach((opportunity) => {
    const timestamp = validTimestamp(opportunity.updated_at ?? opportunity.created_at);
    if (!timestamp) return;
    events.push({
      id: `activity-opportunity-${opportunity.id}`,
      kind: "opportunity",
      title: "Opportunity updated",
      detail: opportunity.title,
      timestamp,
      icon: "track_changes",
    });
  });
  data.workflows.forEach((workflow) => {
    const timestamp = validTimestamp(
      workflow.updated_at ??
        workflow.activated_at ??
        workflow.approved_at ??
        workflow.created_at
    );
    if (!timestamp) return;
    const title =
      workflow.status === "active"
        ? "Automation active"
        : workflow.status === "paused"
          ? "Automation paused"
          : workflow.status === "archived"
            ? "Automation archived"
            : workflow.status === "approved"
              ? "Automation approved"
              : workflow.status === "pending_approval"
                ? "Automation submitted for approval"
                : "Automation draft saved";
    events.push({
      id: `activity-workflow-${workflow.id}`,
      kind: "automation",
      title,
      detail: workflow.name,
      timestamp,
      icon: "smart_toy",
    });
  });
  data.workflows.forEach((workflow) => {
    const executions = data.workflowExecutions[workflow.id] ?? [];
    executions.forEach((execution) => {
      const timestamp = validTimestamp(
        execution.completed_at ??
          execution.cancelled_at ??
          execution.paused_at ??
          execution.started_at ??
          execution.requested_at
      );
      if (!timestamp) return;
      const title =
        execution.status === "completed"
          ? "Automation run completed"
          : execution.status === "failed"
            ? "Automation run failed"
            : execution.status === "blocked"
              ? "Automation run blocked"
              : execution.status === "needs_review"
                ? "Automation run needs review"
                : execution.status === "paused"
                  ? "Automation run paused"
                  : execution.status === "cancelled"
                    ? "Automation run cancelled"
                    : execution.status === "running"
                      ? "Automation run started"
                      : "Automation run requested";
      events.push({
        id: `activity-workflow-execution-${execution.id}`,
        kind: "automation",
        title,
        detail: execution.failure_reason
          ? `${workflow.name} - ${execution.failure_reason}`
          : workflow.name,
        timestamp,
        icon:
          execution.status === "failed" || execution.status === "blocked"
            ? "error"
            : "smart_toy",
      });
    });
  });
  data.campaigns.forEach((campaign) => {
    const progressList = data.followUpProgress[campaign.id] ?? [];
    progressList.forEach((progression) => {
      const timestamp = validTimestamp(
        progression.updated_at ?? progression.created_at
      );
      if (!timestamp) return;
      const title =
        progression.status === "blocked"
          ? "Follow-up blocked"
          : progression.status === "failed"
            ? "Follow-up failed"
            : progression.status === "stopped"
              ? "Follow-up stopped"
              : progression.status === "completed"
                ? "Follow-up completed"
                : progression.status === "uncertain"
                  ? "Follow-up uncertain"
                  : progression.status === "active"
                    ? "Follow-up progression active"
                    : progression.status === "cancelled"
                      ? "Follow-up progression cancelled"
                      : "Follow-up progression recorded";
      events.push({
        id: `activity-followup-${progression.id}`,
        kind: "followup",
        title,
        detail:
          [progression.recipient_name, campaign.name]
            .filter(Boolean)
            .join(" - ") || "Campaign follow-up",
        timestamp,
        icon:
          progression.status === "blocked" ||
          progression.status === "failed" ||
          progression.status === "uncertain"
            ? "error"
            : "forward_to_inbox",
      });
    });
  });

  return events
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 5);
}

export function computeCustomerDashboardGuidance(
  data: CustomerDashboardData
): CustomerDashboardGuidance {
  const profileSufficient = isBusinessProfileSufficient(data.profile);
  const profileStarted = Boolean(
    data.profile &&
      (data.profile.display_name?.trim() ||
        data.profile.description?.trim() ||
        data.profile.website_url?.trim())
  );
  const icpStarted = Boolean(data.icp);
  const icpComplete = hasIdealClientsPreferences(data.icp);

  const activeLeads = data.leads.filter((lead) => !lead.archived_at);
  const qualifiedLeads = activeLeads.filter(
    (lead) => lead.qualification_status === "qualified"
  ).length;
  const leadsNeedingReview = activeLeads.filter(
    (lead) =>
      lead.qualification_status === "unreviewed" ||
      lead.qualification_status === "needs_review"
  ).length;

  const allRecipients = Object.values(data.campaignRecipients).flat();
  const outreachSent = allRecipients.filter(
    (recipient) =>
      recipient.status === "sent" || recipient.status === "replied"
  ).length;
  const conversationsNeedingReview = data.conversations.filter(
    (conversation) =>
      conversation.needs_review || conversation.status === "needs_review"
  ).length;
  const repliesReceived = data.conversations.filter((conversation) =>
    Boolean(conversation.last_inbound_at)
  ).length;
  const activeOpportunities = data.opportunities.filter(
    (opportunity) =>
      opportunity.status === "open" || opportunity.status === "qualified"
  ).length;
  const activeAutomations = data.workflows.filter(
    (workflow) => workflow.status === "active"
  ).length;
  const pausedAutomations = data.workflows.filter(
    (workflow) => workflow.status === "paused"
  ).length;
  const allWorkflowExecutions = Object.values(data.workflowExecutions).flat();
  const automationAttention = allWorkflowExecutions.filter((execution) =>
    ["failed", "blocked", "needs_review"].includes(execution.status)
  ).length;
  const allFollowUpProgress = Object.values(data.followUpProgress).flat();
  const followUpActivity = allFollowUpProgress.length;
  const followUpAttention = allFollowUpProgress.filter((progression) =>
    ["blocked", "failed", "uncertain"].includes(progression.status)
  ).length;

  const metrics: DashboardMetrics = {
    prospectsDiscovered: data.organisations.length + data.contacts.length,
    qualifiedLeads,
    outreachSent,
    repliesReceived,
    activeOpportunities,
    activeAutomations,
    pausedAutomations,
    automationAttention,
    followUpActivity,
    followUpAttention,
  };

  const launchedCampaign = data.campaigns.some((campaign) =>
    ["active", "paused", "completed"].includes(campaign.status)
  );

  const stageStatus = (
    id: AcquisitionStageId
  ): AcquisitionStageStatus => {
    switch (id) {
      case "business_profile":
        return profileSufficient
          ? "completed"
          : profileStarted
            ? "action_required"
            : "not_started";
      case "ideal_customers":
        return icpComplete
          ? "completed"
          : icpStarted
            ? "action_required"
            : "not_started";
      case "discover_prospects":
        return metrics.prospectsDiscovered > 0 ? "completed" : "not_started";
      case "qualify_leads":
        if (qualifiedLeads > 0) return "completed";
        if (activeLeads.length > 0)
          return leadsNeedingReview > 0 ? "action_required" : "in_progress";
        return "not_started";
      case "prepare_outreach":
        if (data.campaigns.length > 0) return "completed";
        return qualifiedLeads > 0 ? "action_required" : "not_started";
      case "launch_follow_up":
        if (launchedCampaign || outreachSent > 0) return "completed";
        if (data.campaigns.length > 0) return "action_required";
        return "not_started";
      case "manage_opportunities":
        if (data.opportunities.length > 0) return "completed";
        if (data.conversations.length > 0) return "action_required";
        return "not_started";
      default:
        return "not_started";
    }
  };

  const stageDefinitions: Omit<
    AcquisitionStage,
    "status" | "statusLabel"
  >[] = [
    {
      id: "business_profile",
      title: "Business profile",
      description: "Tell Clientol what you sell and where you operate.",
      href: "/business",
    },
    {
      id: "ideal_customers",
      title: "Define ideal customers",
      description: "Choose the industries, company sizes and roles worth reaching.",
      href: "/business?tab=icp",
    },
    {
      id: "discover_prospects",
      title: "Discover prospects",
      description: "Find potential clients that match your ideal customer profile.",
      href: "/people-discovery",
    },
    {
      id: "qualify_leads",
      title: "Review and qualify leads",
      description: "Decide which prospects are worth active outreach.",
      href: "/leads",
    },
    {
      id: "prepare_outreach",
      title: "Prepare outreach",
      description: "Create a campaign for your qualified leads.",
      href: "/outreach",
    },
    {
      id: "launch_follow_up",
      title: "Launch and follow up",
      description: "Activate your campaign and follow responses.",
      href: "/outreach",
    },
    {
      id: "manage_opportunities",
      title: "Manage opportunities",
      description: "Track qualified interest and next steps.",
      href: "/opportunities",
    },
  ];

  const stages: AcquisitionStage[] = stageDefinitions.map((definition) => {
    const status = stageStatus(definition.id);
    return {
      ...definition,
      status,
      statusLabel: ACQUISITION_STAGE_STATUS_LABELS[status],
    };
  });

  const firstIncomplete = stages.find((stage) => stage.status !== "completed");
  let recommendation: NextRecommendation;

  if (!firstIncomplete) {
    if (conversationsNeedingReview > 0) {
      recommendation = {
        stageId: "manage_opportunities",
        eyebrow: "Next step",
        title: "Review campaign activity and responses.",
        description:
          "One or more replies are marked for review. Read them and decide whether to follow up or create an opportunity.",
        why: "Replying while interest is fresh gives you the best chance of starting a conversation.",
        requirement: "No credits are needed to review replies.",
        ctaLabel: "Review replies",
        href: "/conversations",
        requiresCredits: false,
      };
    } else {
      recommendation = {
        stageId: "manage_opportunities",
        eyebrow: "Next step",
        title: "Keep your opportunities moving.",
        description:
          "Your setup and outreach steps are complete. Review your active opportunities and move the next ones forward.",
        why: "Consistent follow-up turns qualified interest into client conversations.",
        requirement: "No credits are needed to manage opportunities.",
        ctaLabel: "Manage opportunities",
        href: "/opportunities",
        requiresCredits: false,
      };
    }
  } else {
    switch (firstIncomplete.id) {
      case "business_profile":
        recommendation = {
          stageId: "business_profile",
          eyebrow: "Next step",
          title: profileStarted
            ? "Finish your business profile."
            : "Set up your business profile.",
          description:
            "Add your business name, what you sell, where you operate and the services you offer.",
          why: "Clientol uses your profile and services to find relevant clients and prepare relevant outreach.",
          requirement: "No credits are needed for this step.",
          ctaLabel: "Open business profile",
          href: "/business",
          requiresCredits: false,
        };
        break;
      case "ideal_customers":
        recommendation = {
          stageId: "ideal_customers",
          eyebrow: "Next step",
          title: "Define the clients you want to reach.",
          description:
            "Describe the industries, company sizes, locations and roles that make a good client for you.",
          why: "This turns broad company data into a focused list of prospects worth your time.",
          requirement: "No credits are needed for this step.",
          ctaLabel: "Define ideal customers",
          href: "/business?tab=icp",
          requiresCredits: false,
        };
        break;
      case "discover_prospects":
        recommendation = {
          stageId: "discover_prospects",
          eyebrow: "Next step",
          title: "Find your first potential clients.",
          description:
            "Use your ideal customer profile to discover companies and contacts that match what you sell.",
          why: "Discovery creates the pipeline that every later outreach step works from.",
          requirement:
            "Your ideal customer profile is ready. Discovery may use credits; check your balance before continuing.",
          ctaLabel: "Find clients",
          href: "/people-discovery",
          requiresCredits: true,
        };
        break;
      case "qualify_leads":
        recommendation = {
          stageId: "qualify_leads",
          eyebrow: "Next step",
          title:
            activeLeads.length > 0
              ? "Review and qualify your leads."
              : "Add and qualify your first leads.",
          description:
            activeLeads.length > 0
              ? "Check your saved leads against your ideal customer profile and qualify the strongest fits."
              : "Save promising prospects as leads, then qualify the best matches.",
          why: "Qualification separates promising prospects from noise before you invest time in outreach.",
          requirement: "No credits are needed to review and qualify leads.",
          ctaLabel: "Review leads",
          href: "/leads",
          requiresCredits: false,
        };
        break;
      case "prepare_outreach":
        recommendation = {
          stageId: "prepare_outreach",
          eyebrow: "Next step",
          title: "Prepare your first outreach campaign.",
          description:
            "Create a campaign for your qualified leads and review the recipients before anything is sent.",
          why: "A reviewed campaign keeps outreach relevant and compliant.",
          requirement:
            "You need at least one qualified lead. Sending outreach may use credits; check your balance before continuing.",
          ctaLabel: "Prepare campaign",
          href: "/outreach",
          requiresCredits: true,
        };
        break;
      case "launch_follow_up":
        recommendation = {
          stageId: "launch_follow_up",
          eyebrow: "Next step",
          title: "Review and launch your outreach campaign.",
          description:
            "Approve the campaign and activate sending, then follow replies in your inbox.",
          why: "A campaign must be reviewed and activated before messages can be sent.",
          requirement:
            "Check that your sending identity is ready and review available credits before launching. The current API may not publish a sending cost.",
          ctaLabel: "Open outreach",
          href: "/outreach",
          requiresCredits: true,
        };
        break;
      case "manage_opportunities":
        recommendation = {
          stageId: "manage_opportunities",
          eyebrow: "Next step",
          title: "Review replies and follow up.",
          description:
            "Read campaign responses, follow up with interested contacts and turn qualified interest into opportunities.",
          why: "Replies are where outreach becomes real client conversations.",
          requirement: "No credits are needed to review replies.",
          ctaLabel: "Open inbox",
          href: "/conversations",
          requiresCredits: false,
        };
        break;
    }
  }

  const isNewCustomer =
    !data.profile &&
    data.services.length === 0 &&
    !data.icp &&
    data.leads.length === 0 &&
    data.campaigns.length === 0 &&
    data.conversations.length === 0 &&
    data.opportunities.length === 0 &&
    data.organisations.length === 0 &&
    data.contacts.length === 0;

  const hasPerformanceData =
    metrics.prospectsDiscovered +
      metrics.qualifiedLeads +
      metrics.outreachSent +
      metrics.repliesReceived +
      metrics.activeOpportunities +
      metrics.activeAutomations +
      metrics.pausedAutomations +
      metrics.automationAttention +
      metrics.followUpActivity +
      metrics.followUpAttention >
    0;

  return {
    stages,
    metrics,
    activity: buildRecentActivity(data),
    recommendation,
    completedStages: stages.filter((stage) => stage.status === "completed").length,
    totalStages: stages.length,
    isNewCustomer,
    hasPerformanceData,
    leadsNeedingReview,
    conversationsNeedingReview,
  };
}
