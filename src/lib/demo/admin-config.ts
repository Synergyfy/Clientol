export interface DemoPlan {
  id: string;
  name: string;
  priceUsd: number;
  creditsPerMonth: number;
  description: string;
  status: "active" | "draft" | "archived";
  features: string[];
}

export const DEFAULT_PLANS: DemoPlan[] = [
  {
    id: "plan-starter",
    name: "Starter",
    priceUsd: 49,
    creditsPerMonth: 500,
    description: "For small teams testing structured outbound.",
    status: "active",
    features: ["1 workspace", "Email outreach", "Basic discovery"],
  },
  {
    id: "plan-growth",
    name: "Growth",
    priceUsd: 149,
    creditsPerMonth: 2500,
    description: "For teams scaling repeatable acquisition.",
    status: "active",
    features: ["3 workspaces", "Automation studio", "ICP assessment"],
  },
  {
    id: "plan-scale",
    name: "Scale",
    priceUsd: 399,
    creditsPerMonth: 10000,
    description: "For multi-team operations with governance needs.",
    status: "active",
    features: ["Unlimited workspaces", "Advanced rules", "Priority support"],
  },
];

export type AutonomyMode = "manual" | "supervised" | "assisted" | "autonomous";

export interface AutomationDefaults {
  defaultMode: AutonomyMode;
  requireApprovalBeforeSend: boolean;
  approvalCheckpointEverySends: number;
  dailySendCap: number;
  retryAttempts: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultModel: string;
  monthlyCostCapUsd: number;
  bouncePauseThresholdPct: number;
  requireSuppressionList: boolean;
  notes: string;
}

export const DEFAULT_AUTOMATION_DEFAULTS: AutomationDefaults = {
  defaultMode: "supervised",
  requireApprovalBeforeSend: true,
  approvalCheckpointEverySends: 50,
  dailySendCap: 200,
  retryAttempts: 2,
  quietHoursEnabled: true,
  quietHoursStart: "18:00",
  quietHoursEnd: "08:00",
  defaultModel: "gpt-4.1-mini",
  monthlyCostCapUsd: 750,
  bouncePauseThresholdPct: 2,
  requireSuppressionList: true,
  notes:
    "Demo defaults only. Production sends still require a connected backend, verified sender and workspace approval.",
};

export const PLANS_STORAGE_KEY = "clientol_admin_plans_v1";
export const SUBSCRIPTIONS_STORAGE_KEY = "clientol_admin_subscriptions_v1";
export const AUTOMATION_DEFAULTS_STORAGE_KEY =
  "clientol_admin_automation_defaults_v1";
