import {
  hasIdealClientsPreferences,
  isBusinessProfileSufficient,
} from "./business-completion";
import type { BusinessProfile, ICP, Service } from "./business-types";
import type { Conversation } from "./conversation-types";
import type { Contact, Lead, Organisation } from "./intelligence-types";
import type { Opportunity } from "./opportunity-types";
import type { CampaignDetail, CampaignRecipient } from "./outreach-types";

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
}

export type AcquisitionStageId =
  | "business_setup"
  | "find_clients"
  | "contact_clients"
  | "manage_results";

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
  companiesFound: number;
  contactsFound: number;
  leadsSaved: number;
  qualifiedLeads: number;
  outreachSent: number;
  repliesReceived: number;
  activeOpportunities: number;
  repliesNeedingReview: number;
}

export interface NextRecommendation {
  stageId: AcquisitionStageId;
  stepLabel: string;
  title: string;
  description: string;
  ctaLabel: string;
  href: string;
  requiresCredits: boolean;
}

export interface CustomerDashboardGuidance {
  stages: AcquisitionStage[];
  metrics: DashboardMetrics;
  recommendation: NextRecommendation;
  completedStages: number;
  totalStages: number;
  isNewCustomer: boolean;
  hasPerformanceData: boolean;
  isDesignBusiness: boolean;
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
  const icpComplete = hasIdealClientsPreferences(data.icp);
  const icpStarted = Boolean(data.icp);
  const servicesStarted = data.services.length > 0;

  const activeLeads = data.leads.filter((lead) => !lead.archived_at);
  const qualifiedLeads = activeLeads.filter(
    (lead) => lead.qualification_status === "qualified"
  ).length;

  const allRecipients = Object.values(data.campaignRecipients).flat();
  const outreachSent = allRecipients.filter(
    (recipient) =>
      recipient.status === "sent" || recipient.status === "replied"
  ).length;
  const repliesReceived = data.conversations.filter((conversation) =>
    Boolean(conversation.last_inbound_at)
  ).length;
  const repliesNeedingReview = data.conversations.filter(
    (conversation) =>
      Boolean(conversation.last_inbound_at) &&
      (conversation.needs_review || conversation.status === "needs_review")
  ).length;
  const activeOpportunities = data.opportunities.filter(
    (opportunity) =>
      opportunity.status === "open" || opportunity.status === "qualified"
  ).length;

  const launchedCampaign = data.campaigns.some((campaign) =>
    ["active", "paused", "completed"].includes(campaign.status)
  );

  const metrics: DashboardMetrics = {
    companiesFound: data.organisations.length,
    contactsFound: data.contacts.length,
    leadsSaved: activeLeads.length,
    qualifiedLeads,
    outreachSent,
    repliesReceived,
    activeOpportunities,
    repliesNeedingReview,
  };

  const businessSetupComplete =
    profileSufficient && servicesStarted && icpComplete;
  const businessSetupStarted =
    profileStarted || servicesStarted || icpStarted;

  const clientsFound =
    data.organisations.length + data.contacts.length > 0 ||
    activeLeads.length > 0;

  const contactStageComplete = launchedCampaign || outreachSent > 0;
  const contactStageStarted =
    data.campaigns.length > 0 || qualifiedLeads > 0;

  const resultsStageComplete = data.opportunities.length > 0;
  const resultsStageStarted =
    data.conversations.length > 0 || repliesReceived > 0;

  const stageStatus = (id: AcquisitionStageId): AcquisitionStageStatus => {
    switch (id) {
      case "business_setup":
        if (businessSetupComplete) return "completed";
        return businessSetupStarted ? "action_required" : "not_started";
      case "find_clients":
        return clientsFound ? "completed" : "not_started";
      case "contact_clients":
        if (contactStageComplete) return "completed";
        return contactStageStarted ? "action_required" : "not_started";
      case "manage_results":
        if (repliesNeedingReview > 0) return "action_required";
        if (resultsStageComplete) return "completed";
        return resultsStageStarted ? "action_required" : "not_started";
    }
  };

  const stageDefinitions: Omit<
    AcquisitionStage,
    "status" | "statusLabel"
  >[] = [
    {
      id: "business_setup",
      title: "Business profile",
      description: "Tell Clientol what you offer, where you work and who you help.",
      href: "/business",
    },
    {
      id: "find_clients",
      title: "Find potential clients",
      description: "See businesses and individuals that may need your services.",
      href: "/people-discovery",
    },
    {
      id: "contact_clients",
      title: "Contact potential clients",
      description: "Prepare personalised outreach and approve it before sending.",
      href: "/outreach",
    },
    {
      id: "manage_results",
      title: "Manage replies & opportunities",
      description: "Read responses and take over when someone wants to talk.",
      href: "/conversations",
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

  const designContext = [
    data.profile?.display_name,
    data.profile?.trading_name,
    data.profile?.description,
    ...data.services.flatMap((service) => [
      service.name,
      service.description ?? "",
      ...service.categories,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const isDesignBusiness =
    designContext.includes("design") ||
    designContext.includes("branding") ||
    designContext.includes("logo");

  const firstIncomplete = stages.find((stage) => stage.status !== "completed");
  const stepNumber = firstIncomplete
    ? stages.findIndex((stage) => stage.id === firstIncomplete.id) + 1
    : stages.length;

  let recommendation: NextRecommendation;

  if (!firstIncomplete) {
    if (repliesNeedingReview > 0) {
      recommendation = {
        stageId: "manage_results",
        stepLabel: `Step ${stepNumber} of ${stages.length}`,
        title: "Read your new replies",
        description:
          "A prospect has replied and needs your review before the next step.",
        ctaLabel: "Open messages",
        href: "/conversations",
        requiresCredits: false,
      };
    } else if (activeOpportunities > 0) {
      recommendation = {
        stageId: "manage_results",
        stepLabel: `Step ${stepNumber} of ${stages.length}`,
        title: "Keep your opportunities moving",
        description:
          "Continue the conversation and update the next step for each active opportunity.",
        ctaLabel: "Open opportunities",
        href: "/opportunities",
        requiresCredits: false,
      };
    } else {
      recommendation = {
        stageId: "find_clients",
        stepLabel: `Step ${stepNumber} of ${stages.length}`,
        title: "Find more potential clients",
        description:
          "Your workspace is active. Search for more businesses that match your services.",
        ctaLabel: "Find potential clients",
        href: "/people-discovery",
        requiresCredits: true,
      };
    }
  } else {
    const currentStepLabel = `Step ${stepNumber} of ${stages.length}`;
    switch (firstIncomplete.id) {
      case "business_setup":
        if (!profileStarted) {
          recommendation = {
            stageId: "business_setup",
            stepLabel: currentStepLabel,
            title: "Tell us about your design business",
            description:
              "Add what you offer, where you are based and the services clients can book.",
            ctaLabel: "Set up business profile",
            href: "/business",
            requiresCredits: false,
          };
        } else if (!profileSufficient) {
          recommendation = {
            stageId: "business_setup",
            stepLabel: currentStepLabel,
            title: "Finish your business profile",
            description:
              "Complete the required details so Clientol can match your services to the right businesses.",
            ctaLabel: "Finish business profile",
            href: "/business",
            requiresCredits: false,
          };
        } else if (!servicesStarted) {
          recommendation = {
            stageId: "business_setup",
            stepLabel: currentStepLabel,
            title: "Add the design services you offer",
            description:
              "Add services such as logo design, branding, social media graphics or brochures so they can be matched.",
            ctaLabel: "Add your services",
            href: "/business?tab=services",
            requiresCredits: false,
          };
        } else {
          recommendation = {
            stageId: "business_setup",
            stepLabel: currentStepLabel,
            title: "Tell us who needs your design",
            description:
              "Choose the countries, business types and decision-makers you want to reach.",
            ctaLabel: "Set ideal clients",
            href: "/business?tab=icp",
            requiresCredits: false,
          };
        }
        break;
      case "find_clients":
        recommendation = {
          stageId: "find_clients",
          stepLabel: currentStepLabel,
          title: isDesignBusiness
            ? "Find businesses that need graphic design"
            : "Find businesses that need your services",
          description:
            "Clientol will look for companies and individuals that match your services and target markets.",
          ctaLabel: "Find potential clients",
          href: "/people-discovery",
          requiresCredits: true,
        };
        break;
      case "contact_clients":
        if (activeLeads.length === 0) {
          recommendation = {
            stageId: "contact_clients",
            stepLabel: currentStepLabel,
            title: "Review your potential clients",
            description:
              "Save the strongest matches as leads and open contact details where they are available.",
            ctaLabel: "Review matches",
            href: "/people-discovery",
            requiresCredits: false,
          };
        } else if (qualifiedLeads === 0) {
          recommendation = {
            stageId: "contact_clients",
            stepLabel: currentStepLabel,
            title: "Choose who is worth contacting",
            description:
              "Review your saved leads and mark the best matches as qualified before preparing outreach.",
            ctaLabel: "Review my leads",
            href: "/leads",
            requiresCredits: false,
          };
        } else if (data.campaigns.length === 0) {
          recommendation = {
            stageId: "contact_clients",
            stepLabel: currentStepLabel,
            title: "Prepare your first outreach",
            description:
              "Create a simple campaign for your qualified leads. Nothing is sent until you review and approve it.",
            ctaLabel: "Prepare outreach",
            href: "/outreach",
            requiresCredits: true,
          };
        } else if (!launchedCampaign) {
          recommendation = {
            stageId: "contact_clients",
            stepLabel: currentStepLabel,
            title: "Review and launch your outreach",
            description:
              "Check your message and recipients, then approve the campaign when you are ready.",
            ctaLabel: "Open outreach",
            href: "/outreach",
            requiresCredits: true,
          };
        } else {
          recommendation = {
            stageId: "contact_clients",
            stepLabel: currentStepLabel,
            title: "Follow up with your prospects",
            description:
              "Review your campaign activity and follow up with anyone who has not replied yet.",
            ctaLabel: "Open outreach",
            href: "/outreach",
            requiresCredits: false,
          };
        }
        break;
      case "manage_results":
        if (repliesNeedingReview > 0) {
          recommendation = {
            stageId: "manage_results",
            stepLabel: currentStepLabel,
            title: "Read your new replies",
            description:
              "A prospect has replied and needs your review before deciding the next step.",
            ctaLabel: "Open messages",
            href: "/conversations",
            requiresCredits: false,
          };
        } else if (repliesReceived > 0) {
          recommendation = {
            stageId: "manage_results",
            stepLabel: currentStepLabel,
            title: "Follow up with interested prospects",
            description:
              "Read the conversation and decide whether to create or update an opportunity.",
            ctaLabel: "Open messages",
            href: "/conversations",
            requiresCredits: false,
          };
        } else {
          recommendation = {
            stageId: "manage_results",
            stepLabel: currentStepLabel,
            title: "Watch for replies",
            description:
              "Replies and follow-ups will appear in Messages. You can take over whenever a prospect responds.",
            ctaLabel: "Open messages",
            href: "/conversations",
            requiresCredits: false,
          };
        }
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
    metrics.companiesFound +
      metrics.contactsFound +
      metrics.leadsSaved +
      metrics.qualifiedLeads +
      metrics.outreachSent +
      metrics.repliesReceived +
      metrics.activeOpportunities >
    0;

  return {
    stages,
    metrics,
    recommendation,
    completedStages: stages.filter((stage) => stage.status === "completed")
      .length,
    totalStages: stages.length,
    isNewCustomer,
    hasPerformanceData,
    isDesignBusiness,
  };
}
