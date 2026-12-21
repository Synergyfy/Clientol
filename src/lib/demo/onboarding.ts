export type OnboardingStepId =
  | "business"
  | "icp"
  | "sender"
  | "discovery"
  | "outreach"
  | "review";

export interface OnboardingStep {
  id: OnboardingStepId;
  title: string;
  shortTitle: string;
  description: string;
  why: string;
  actionLabel: string;
  href: string;
  icon: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: "business",
    title: "Tell us about your business",
    shortTitle: "Business profile",
    description:
      "Add your company name, website, location and a short description of what you sell.",
    why: "Clientol uses this to write relevant outreach and avoid contacting your own customers.",
    actionLabel: "Complete business profile",
    href: "/business",
    icon: "business_center",
  },
  {
    id: "icp",
    title: "Define your ideal customer",
    shortTitle: "Ideal customer profile",
    description:
      "Choose the industries, company sizes, regions and roles you want to reach.",
    why: "This turns broad prospect data into a focused list of companies worth your time.",
    actionLabel: "Set your ICP",
    href: "/business?tab=icp",
    icon: "track_changes",
  },
  {
    id: "sender",
    title: "Connect a sending account",
    shortTitle: "Connect sender",
    description:
      "Add the mailbox and sender identity that outreach will be sent from.",
    why: "Without a connected sender, campaigns can be prepared but never safely dispatched.",
    actionLabel: "Connect a sender",
    href: "/settings/senders",
    icon: "hub",
  },
  {
    id: "discovery",
    title: "Find your first prospects",
    shortTitle: "Discover prospects",
    description:
      "Run discovery with your ICP filters and save the organisations or contacts you want.",
    why: "This creates the pipeline that every later outreach step works from.",
    actionLabel: "Discover prospects",
    href: "/people-discovery",
    icon: "person_search",
  },
  {
    id: "outreach",
    title: "Launch a supervised campaign",
    shortTitle: "Launch outreach",
    description:
      "Pick a template, review the drafted messages and approve the first batch.",
    why: "Supervised approval keeps you in control while the workflow handles repetitive work.",
    actionLabel: "Build a campaign",
    href: "/outreach",
    icon: "forward_to_inbox",
  },
  {
    id: "review",
    title: "Review replies and opportunities",
    shortTitle: "Review results",
    description:
      "Check conversations, classify replies and promote interested prospects into opportunities.",
    why: "This is where activity becomes pipeline and you decide what deserves a human follow-up.",
    actionLabel: "Review conversations",
    href: "/conversations",
    icon: "forum",
  },
] as const;

export interface OnboardingProgress {
  completed: OnboardingStepId[];
  welcomeDismissed: boolean;
  guideHidden: boolean;
}

export const DEFAULT_ONBOARDING_PROGRESS: OnboardingProgress = {
  completed: [],
  welcomeDismissed: false,
  guideHidden: false,
};

export const ONBOARDING_STORAGE_KEY = "clientol_onboarding_v1";

export function isOnboardingStepId(value: unknown): value is OnboardingStepId {
  return ONBOARDING_STEPS.some((step) => step.id === value);
}

export function getNextStep(
  progress: OnboardingProgress
): OnboardingStep | null {
  return (
    ONBOARDING_STEPS.find((step) => !progress.completed.includes(step.id)) ??
    null
  );
}
