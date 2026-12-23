import type { DemoAccountId } from "./demo-accounts";
import {
  createInitialDataSources,
  createInitialOperationalEvents,
  type PlatformAdminAuditEvent,
  type PlatformDataSourceRecord,
  type PlatformOperationalEvent,
  type PlatformSenderReview,
} from "./platform-a4-data";
import {
  createInitialAutomationIssues,
  createInitialSupportRequests,
  mapSupportStatusToLegacyTicket,
  type PlatformAutomationIssue,
  type PlatformSupportRequest,
} from "./platform-a5-data";
import {
  createInitialA6AuditLog,
  createInitialAnnouncements,
  createInitialSecurityEvents,
  type PlatformAnnouncement,
  type PlatformSecurityEvent,
} from "./platform-a6-data";
import {
  createInitialAdminProfile,
  createInitialPlatformSettings,
  type PlatformAdminProfile,
  type PlatformSettings,
} from "./platform-a7-data";

export type PlatformAccountStatus =
  | "active"
  | "suspended"
  | "pending_verification"
  | "restricted";

export type PlatformSubscriptionStatus =
  | "free_trial"
  | "active"
  | "past_due"
  | "cancelled"
  | "expired";

export type PlatformPlanName = "Trial" | "Starter" | "Growth" | "Scale";

export type PlatformWorkspaceStatus =
  | "active"
  | "suspended"
  | "restricted"
  | "pending_setup";

export type PlatformPaymentStatus =
  | "paid"
  | "pending"
  | "failed"
  | "not_applicable";

export type PlatformBillingInterval = "monthly" | "annual";

export type PlatformUsageStatus =
  | "normal"
  | "approaching_limit"
  | "limit_reached"
  | "restricted"
  | "suspended";

export type PlatformUsageMetric =
  | "prospectSearches"
  | "organisationsDiscovered"
  | "contactsDiscovered"
  | "leadsCreated"
  | "campaignsCreated"
  | "emailActivity"
  | "automationExecutions"
  | "aiRequests";

export interface PlatformRestriction {
  active: boolean;
  reason: string;
  appliedAt: string | null;
  removedAt: string | null;
}

export interface PlatformAdminNote {
  id: string;
  createdAt: string;
  author: string;
  body: string;
}

export interface PlatformNotification {
  id: string;
  createdAt: string;
  subject: string;
  message: string;
  source: "admin" | "system";
  read: boolean;
  /** Links in-app notifications created by A6 announcements. */
  announcementId?: string;
  category?: string;
}

export interface PlatformStatusEvent {
  id: string;
  timestamp: string;
  kind: "account" | "restriction" | "subscription" | "credit";
  status: string;
  reason?: string;
  note?: string;
  actor: string;
}

export interface PlatformPaymentEvent {
  id: string;
  timestamp: string;
  type: "payment" | "renewal" | "cancellation" | "failed_payment";
  amountUsd: number;
  description: string;
  status: "paid" | "failed" | "cancelled";
}

export interface PlatformUsageEvent {
  id: string;
  timestamp: string;
  metric: PlatformUsageMetric;
  amount: number;
}

export interface PlatformCreditEvent {
  id: string;
  timestamp: string;
  type: "consumed" | "allocated" | "adjustment";
  amount: number;
  reason?: string;
  actor?: string;
  note?: string;
}

export interface PlatformActivityEvent {
  id: string;
  timestamp: string;
  description: string;
  resource: string;
  status: string;
  href?: string;
}

export interface PlatformSupportTicket {
  id: string;
  subject: string;
  status: "open" | "in_progress" | "resolved";
  createdAt: string;
}

export interface PlatformBusinessInfo {
  name: string;
  type: string;
  services: string[];
  targetCountries: string[];
  targetIndustries: string[];
  completion: number;
}

export interface PlatformUserRecord {
  id: string;
  demoAccountId?: DemoAccountId;
  name: string;
  email: string;
  initials: string;
  avatarTone: string;
  country: string;
  countryName: string;
  accountType: "Platform User";
  registrationDate: string;
  accountStatus: PlatformAccountStatus;
  restriction: PlatformRestriction | null;
  subscriptionPlan: PlatformPlanName;
  subscriptionStatus: PlatformSubscriptionStatus;
  workspaceId: string;
  subscriptionId: string;
  billingInterval: PlatformBillingInterval;
  currency: "USD";
  paymentStatus: PlatformPaymentStatus;
  paymentFailureReason: string | null;
  cancellationDate: string | null;
  trialStartDate: string | null;
  memberCount: number;
  workspaceDescription: string | null;
  workspaceWebsite: string | null;
  workspaceNotes: PlatformAdminNote[];
  subscriptionNotes: PlatformAdminNote[];
  subscriptionStartDate: string;
  renewalDate: string | null;
  trialExpiresAt: string | null;
  creditsBalance: number;
  creditsAllocated: number;
  creditsConsumed: number;
  creditLimit: number;
  authProvider: string;
  emailVerified: boolean;
  business: PlatformBusinessInfo;
  usage: Record<PlatformUsageMetric, number>;
  usageEvents: PlatformUsageEvent[];
  creditEvents: PlatformCreditEvent[];
  statusHistory: PlatformStatusEvent[];
  paymentHistory: PlatformPaymentEvent[];
  activity: PlatformActivityEvent[];
  supportTickets: PlatformSupportTicket[];
  adminNotes: PlatformAdminNote[];
  notifications: PlatformNotification[];
  auditEvents: PlatformStatusEvent[];
}

export interface PlatformAdminAlert {
  id: string;
  category:
    | "failed_payment"
    | "account_review"
    | "suspicious_usage"
    | "failed_job"
    | "email_delivery"
    | "connector"
    | "security"
    | "support";
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  description: string;
  timestamp: string;
  resource: string;
  href: string;
}

export interface PlatformAdminState {
  users: PlatformUserRecord[];
  alerts: PlatformAdminAlert[];
  dataSources: PlatformDataSourceRecord[];
  operationalEvents: PlatformOperationalEvent[];
  auditLog: PlatformAdminAuditEvent[];
  campaignNotes: Record<string, PlatformAdminNote[]>;
  senderNotes: Record<string, PlatformAdminNote[]>;
  senderReviews: Record<string, PlatformSenderReview>;
  workflowNotes: Record<string, PlatformAdminNote[]>;
  supportRequests: PlatformSupportRequest[];
  automationIssues: PlatformAutomationIssue[];
  announcements: PlatformAnnouncement[];
  securityEvents: PlatformSecurityEvent[];
  settings: PlatformSettings;
  adminProfile: PlatformAdminProfile;
}

export const PLATFORM_PLAN_PRICES_USD: Record<PlatformPlanName, number> = {
  Trial: 0,
  Starter: 49,
  Growth: 149,
  Scale: 399,
};

export interface PlatformPlanCatalogItem {
  name: PlatformPlanName;
  priceUsd: number;
  creditsPerMonth: number;
  description: string;
  features: string[];
}

// Read-only catalog aligned with the seeded plan prices and credit allocations.
// Editing plan definitions requires a backend catalogue service.
export const PLATFORM_PLAN_CATALOG: PlatformPlanCatalogItem[] = [
  {
    name: "Trial",
    priceUsd: 0,
    creditsPerMonth: 600,
    description: "Simulated evaluation period before selecting a paid plan.",
    features: ["1 workspace", "Basic discovery", "Limited outreach"],
  },
  {
    name: "Starter",
    priceUsd: 49,
    creditsPerMonth: 600,
    description: "For small teams testing structured outbound.",
    features: ["1 workspace", "Email outreach", "Basic discovery"],
  },
  {
    name: "Growth",
    priceUsd: 149,
    creditsPerMonth: 2500,
    description: "For teams scaling repeatable acquisition.",
    features: ["3 workspaces", "Automation studio", "ICP assessment"],
  },
  {
    name: "Scale",
    priceUsd: 399,
    creditsPerMonth: 10000,
    description: "For multi-team operations with governance needs.",
    features: ["Unlimited workspaces", "Advanced rules", "Priority support"],
  },
];

export function getPlanCatalogItem(
  plan: PlatformPlanName
): PlatformPlanCatalogItem {
  return (
    PLATFORM_PLAN_CATALOG.find((item) => item.name === plan) ??
    PLATFORM_PLAN_CATALOG[0]
  );
}

export function getWorkspaceStatus(
  user: PlatformUserRecord
): PlatformWorkspaceStatus {
  if (user.accountStatus === "suspended") return "suspended";
  if (user.restriction?.active || user.accountStatus === "restricted")
    return "restricted";
  if (user.accountStatus === "pending_verification") return "pending_setup";
  return "active";
}

export function getMonthlyPriceUsd(user: PlatformUserRecord): number {
  return PLATFORM_PLAN_PRICES_USD[user.subscriptionPlan] ?? 0;
}

export function getSubscriptionAmountUsd(user: PlatformUserRecord): number {
  const monthly = getMonthlyPriceUsd(user);
  return user.billingInterval === "annual" ? monthly * 12 : monthly;
}

export const PLATFORM_USAGE_STATUS_LABELS: Record<PlatformUsageStatus, string> = {
  normal: "Normal",
  approaching_limit: "Approaching limit",
  limit_reached: "Limit reached",
  restricted: "Restricted",
  suspended: "Suspended",
};

/**
 * Sum of explicit Admin credit adjustments only. Plan allocation events and
 * usage deductions are intentionally excluded so adjustments stay distinguishable
 * from normal plan allocation and consumption.
 */
export function getCreditAdjustmentTotal(user: PlatformUserRecord): number {
  return user.creditEvents
    .filter((event) => event.type === "adjustment")
    .reduce((sum, event) => sum + event.amount, 0);
}

/**
 * Remaining credits = applicable plan allocation - tracked consumption +
 * explicit Admin adjustments. Clamped at zero because the demo credit model
 * does not support negative balances.
 */
export function getRemainingCredits(user: PlatformUserRecord): number {
  return Math.max(
    0,
    user.creditsAllocated - user.creditsConsumed + getCreditAdjustmentTotal(user)
  );
}

/**
 * Usage percentage uses the current plan allocation as the denominator and
 * tracked consumption as the numerator. Zero allocation is handled safely.
 */
export function getUsagePercent(user: PlatformUserRecord): number {
  if (user.creditsAllocated <= 0) {
    return user.creditsConsumed > 0 ? 100 : 0;
  }
  return (user.creditsConsumed / user.creditsAllocated) * 100;
}

/**
 * Usage status is separate from workspace and subscription status. Workspace
 * suspension/restriction takes precedence in the single usage status field,
 * then credit exhaustion / approaching-limit thresholds (80% and 100%).
 */
export function getUsageStatus(user: PlatformUserRecord): PlatformUsageStatus {
  const workspaceStatus = getWorkspaceStatus(user);
  if (workspaceStatus === "suspended") return "suspended";
  if (workspaceStatus === "restricted") return "restricted";
  const remaining = getRemainingCredits(user);
  const percent = getUsagePercent(user);
  if (remaining <= 0 || percent >= 100) return "limit_reached";
  if (percent >= 80) return "approaching_limit";
  return "normal";
}

/** Outreach activity = email activity events + campaigns created. */
export function getOutreachActivityCount(
  usage: Record<PlatformUsageMetric, number>
): number {
  return usage.emailActivity + usage.campaignsCreated;
}

export const PLATFORM_USAGE_FEATURE_LABELS: Record<PlatformUsageMetric, string> = {
  prospectSearches: "Prospect discovery",
  organisationsDiscovered: "Prospect discovery",
  contactsDiscovered: "Contact discovery",
  leadsCreated: "Lead management",
  campaignsCreated: "Outreach",
  emailActivity: "Outreach",
  automationExecutions: "Automation",
  aiRequests: "AI assistance",
};

export const PLATFORM_USAGE_LABELS: Record<PlatformUsageMetric, string> = {
  prospectSearches: "Prospect searches",
  organisationsDiscovered: "Organisations discovered",
  contactsDiscovered: "Contacts discovered",
  leadsCreated: "Leads created",
  campaignsCreated: "Campaigns created",
  emailActivity: "Email activity",
  automationExecutions: "Automation executions",
  aiRequests: "AI usage",
};

function daysAgo(days: number, hour = 9): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function split(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const values = Array.from({ length: parts }, () => base);
  values[parts - 1] += total - base * parts;
  return values;
}

function usageEvents(
  userId: string,
  usage: Record<PlatformUsageMetric, number>
): PlatformUsageEvent[] {
  const events: PlatformUsageEvent[] = [];
  (Object.keys(usage) as PlatformUsageMetric[]).forEach((metric) => {
    const amounts = split(usage[metric], 3);
    [2, 12, 46].forEach((days, index) => {
      events.push({
        id: `${userId}-usage-${metric}-${index}`,
        timestamp: daysAgo(days, 8 + index),
        metric,
        amount: amounts[index],
      });
    });
  });
  return events;
}

interface SeedUser {
  id: string;
  demoAccountId?: DemoAccountId;
  name: string;
  email: string;
  initials: string;
  avatarTone: string;
  country: string;
  countryName: string;
  registeredDaysAgo: number;
  accountStatus: PlatformAccountStatus;
  restrictionReason?: string;
  plan: PlatformPlanName;
  subscriptionStatus: PlatformSubscriptionStatus;
  creditBalance: number;
  creditsAllocated: number;
  creditsConsumed: number;
  usage: Record<PlatformUsageMetric, number>;
  businessName: string;
  businessType: string;
  services: string[];
  targetCountries: string[];
  targetIndustries: string[];
  completion: number;
  activityDescription: string;
  supportTicket?: PlatformSupportTicket;
}

const SEED_USERS: SeedUser[] = [
  {
    id: "usr-adm-01",
    demoAccountId: "platform_user",
    name: "Maya Chen",
    email: "maya@mayachen.design",
    initials: "MC",
    avatarTone: "bg-indigo-100 text-indigo-700",
    country: "GB",
    countryName: "United Kingdom",
    registeredDaysAgo: 343,
    accountStatus: "active",
    plan: "Growth",
    subscriptionStatus: "active",
    creditBalance: 1420,
    creditsAllocated: 2500,
    creditsConsumed: 1080,
    usage: {
      prospectSearches: 184,
      organisationsDiscovered: 642,
      contactsDiscovered: 1290,
      leadsCreated: 96,
      campaignsCreated: 14,
      emailActivity: 3820,
      automationExecutions: 210,
      aiRequests: 940,
    },
    businessName: "Maya Chen Design Studio",
    businessType: "Graphic Design Studio",
    services: ["Logo design", "Brand identity & branding", "Social media graphics", "Marketing & promotional design"],
    targetCountries: ["United Kingdom", "Germany", "France", "United States"],
    targetIndustries: ["Hospitality", "Retail & E-commerce", "Health & Wellness", "Professional Services"],
    completion: 92,
    activityDescription: "Prepared a brand identity outreach campaign for UK hospitality prospects",
    supportTicket: {
      id: "SUP-418",
      subject: "DKIM verification guidance for design studio outbound domain",
      status: "open",
      createdAt: daysAgo(2),
    },
  },
  {
    id: "usr-adm-02",
    name: "Sofia Lindberg",
    email: "sofia@nordicrevops.se",
    initials: "SL",
    avatarTone: "bg-emerald-100 text-emerald-700",
    country: "SE",
    countryName: "Sweden",
    registeredDaysAgo: 321,
    accountStatus: "active",
    plan: "Scale",
    subscriptionStatus: "active",
    creditBalance: 6580,
    creditsAllocated: 10000,
    creditsConsumed: 3420,
    usage: {
      prospectSearches: 512,
      organisationsDiscovered: 1840,
      contactsDiscovered: 3960,
      leadsCreated: 284,
      campaignsCreated: 38,
      emailActivity: 11240,
      automationExecutions: 640,
      aiRequests: 2870,
    },
    businessName: "Nordic RevOps AB",
    businessType: "Revenue Operations Consulting",
    services: ["RevOps consulting", "Data enrichment", "Pipeline automation"],
    targetCountries: ["Sweden", "Norway", "Denmark"],
    targetIndustries: ["SaaS", "Financial services"],
    completion: 100,
    activityDescription: "Imported a contact segment for the Nordics expansion campaign",
    supportTicket: {
      id: "SUP-417",
      subject: "Requesting Scale plan seat increase (+5 seats)",
      status: "in_progress",
      createdAt: daysAgo(3),
    },
  },
  {
    id: "usr-adm-03",
    name: "Daniel Osei",
    email: "daniel@beacongrowth.example.com",
    initials: "DO",
    avatarTone: "bg-amber-100 text-amber-700",
    country: "US",
    countryName: "United States",
    registeredDaysAgo: 216,
    accountStatus: "suspended",
    plan: "Starter",
    subscriptionStatus: "past_due",
    creditBalance: 120,
    creditsAllocated: 600,
    creditsConsumed: 480,
    usage: {
      prospectSearches: 76,
      organisationsDiscovered: 214,
      contactsDiscovered: 480,
      leadsCreated: 31,
      campaignsCreated: 4,
      emailActivity: 980,
      automationExecutions: 42,
      aiRequests: 210,
    },
    businessName: "Beacon Growth Partners",
    businessType: "Growth Agency",
    services: ["Demand generation", "Lead enrichment"],
    targetCountries: ["United States", "Canada"],
    targetIndustries: ["Logistics", "Manufacturing"],
    completion: 64,
    activityDescription: "Payment retry failed for the Starter subscription",
    supportTicket: {
      id: "SUP-415",
      subject: "Invoice retry after card update",
      status: "open",
      createdAt: daysAgo(4),
    },
  },
  {
    id: "usr-adm-04",
    name: "Clara Novak",
    email: "clara@novakdigital.cz",
    initials: "CN",
    avatarTone: "bg-rose-100 text-rose-700",
    country: "CZ",
    countryName: "Czechia",
    registeredDaysAgo: 11,
    accountStatus: "pending_verification",
    plan: "Trial",
    subscriptionStatus: "free_trial",
    creditBalance: 315,
    creditsAllocated: 500,
    creditsConsumed: 185,
    usage: {
      prospectSearches: 42,
      organisationsDiscovered: 96,
      contactsDiscovered: 210,
      leadsCreated: 12,
      campaignsCreated: 1,
      emailActivity: 240,
      automationExecutions: 8,
      aiRequests: 74,
    },
    businessName: "Novak Digital Studio",
    businessType: "Digital Studio",
    services: ["Web design", "B2B prospecting"],
    targetCountries: ["Czechia", "Germany"],
    targetIndustries: ["Creative services", "Hospitality"],
    completion: 48,
    activityDescription: "Requested verification of the work email domain",
  },
  {
    id: "usr-adm-05",
    name: "Amara Okafor",
    email: "amara@lagosbridge.ng",
    initials: "AO",
    avatarTone: "bg-violet-100 text-violet-700",
    country: "NG",
    countryName: "Nigeria",
    registeredDaysAgo: 5,
    accountStatus: "active",
    plan: "Trial",
    subscriptionStatus: "free_trial",
    creditBalance: 470,
    creditsAllocated: 500,
    creditsConsumed: 30,
    usage: {
      prospectSearches: 18,
      organisationsDiscovered: 44,
      contactsDiscovered: 91,
      leadsCreated: 4,
      campaignsCreated: 0,
      emailActivity: 62,
      automationExecutions: 2,
      aiRequests: 21,
    },
    businessName: "Lagos Bridge Consulting",
    businessType: "Independent Consultant",
    services: ["Market research", "Partner discovery"],
    targetCountries: ["United Kingdom", "Nigeria"],
    targetIndustries: ["Professional services", "Energy"],
    completion: 36,
    activityDescription: "Completed the business profile onboarding step",
  },
  {
    id: "usr-adm-06",
    name: "Lukas Brandt",
    email: "lukas@rheinwerk.de",
    initials: "LB",
    avatarTone: "bg-sky-100 text-sky-700",
    country: "DE",
    countryName: "Germany",
    registeredDaysAgo: 74,
    accountStatus: "active",
    plan: "Growth",
    subscriptionStatus: "active",
    creditBalance: 2010,
    creditsAllocated: 2500,
    creditsConsumed: 490,
    usage: {
      prospectSearches: 126,
      organisationsDiscovered: 388,
      contactsDiscovered: 740,
      leadsCreated: 58,
      campaignsCreated: 9,
      emailActivity: 1980,
      automationExecutions: 118,
      aiRequests: 460,
    },
    businessName: "Rheinwerk Industrieberatung",
    businessType: "Industrial Consulting",
    services: ["Supplier discovery", "Export research"],
    targetCountries: ["Germany", "Austria", "Switzerland"],
    targetIndustries: ["Industrial manufacturing", "Automation"],
    completion: 81,
    activityDescription: "Saved a new ideal customer profile for DACH buyers",
  },
  {
    id: "usr-adm-07",
    name: "Priya Raman",
    email: "priya@meridiantech.in",
    initials: "PR",
    avatarTone: "bg-fuchsia-100 text-fuchsia-700",
    country: "IN",
    countryName: "India",
    registeredDaysAgo: 58,
    accountStatus: "restricted",
    restrictionReason: "Campaign creation temporarily paused while domain warmup is reviewed",
    plan: "Scale",
    subscriptionStatus: "active",
    creditBalance: 9120,
    creditsAllocated: 10000,
    creditsConsumed: 880,
    usage: {
      prospectSearches: 302,
      organisationsDiscovered: 1210,
      contactsDiscovered: 2440,
      leadsCreated: 164,
      campaignsCreated: 22,
      emailActivity: 7240,
      automationExecutions: 386,
      aiRequests: 1580,
    },
    businessName: "Meridian Tech Services",
    businessType: "Technology Services",
    services: ["Software delivery", "Global buyer research"],
    targetCountries: ["United Kingdom", "United States", "India"],
    targetIndustries: ["SaaS", "IT services"],
    completion: 88,
    activityDescription: "Attempted to launch a campaign while domain warmup was under review",
  },
  {
    id: "usr-adm-08",
    name: "Mateo Silva",
    email: "mateo@andescomercial.cl",
    initials: "MS",
    avatarTone: "bg-teal-100 text-teal-700",
    country: "CL",
    countryName: "Chile",
    registeredDaysAgo: 120,
    accountStatus: "active",
    plan: "Starter",
    subscriptionStatus: "active",
    creditBalance: 430,
    creditsAllocated: 600,
    creditsConsumed: 170,
    usage: {
      prospectSearches: 64,
      organisationsDiscovered: 182,
      contactsDiscovered: 396,
      leadsCreated: 24,
      campaignsCreated: 3,
      emailActivity: 810,
      automationExecutions: 34,
      aiRequests: 142,
    },
    businessName: "Andes Comercial SpA",
    businessType: "Export Services",
    services: ["Buyer discovery", "Trade research"],
    targetCountries: ["Chile", "Peru", "Colombia"],
    targetIndustries: ["Agriculture", "Food & beverage"],
    completion: 72,
    activityDescription: "Exported a list of verified organisation records",
  },
  {
    id: "usr-adm-09",
    name: "Ingrid Solberg",
    email: "ingrid@nordlys.no",
    initials: "IS",
    avatarTone: "bg-blue-100 text-blue-700",
    country: "NO",
    countryName: "Norway",
    registeredDaysAgo: 19,
    accountStatus: "active",
    plan: "Growth",
    subscriptionStatus: "active",
    creditBalance: 880,
    creditsAllocated: 2500,
    creditsConsumed: 1620,
    usage: {
      prospectSearches: 410,
      organisationsDiscovered: 980,
      contactsDiscovered: 2140,
      leadsCreated: 132,
      campaignsCreated: 11,
      emailActivity: 3460,
      automationExecutions: 228,
      aiRequests: 1120,
    },
    businessName: "Nordlys Market Intelligence",
    businessType: "Market Intelligence",
    services: ["Signal monitoring", "Account research"],
    targetCountries: ["Norway", "Sweden", "Finland"],
    targetIndustries: ["Energy", "Maritime"],
    completion: 79,
    activityDescription: "Consumed credits at an unusually high rate over a two-hour window",
  },
  {
    id: "usr-adm-10",
    name: "Noah Whitfield",
    email: "noah@whitfieldpartners.co.uk",
    initials: "NW",
    avatarTone: "bg-orange-100 text-orange-700",
    country: "GB",
    countryName: "United Kingdom",
    registeredDaysAgo: 140,
    accountStatus: "active",
    plan: "Scale",
    subscriptionStatus: "cancelled",
    creditBalance: 240,
    creditsAllocated: 10000,
    creditsConsumed: 9760,
    usage: {
      prospectSearches: 620,
      organisationsDiscovered: 2140,
      contactsDiscovered: 4820,
      leadsCreated: 346,
      campaignsCreated: 54,
      emailActivity: 14800,
      automationExecutions: 910,
      aiRequests: 3420,
    },
    businessName: "Whitfield Partners",
    businessType: "B2B Sales Agency",
    services: ["Outsourced sales", "Pipeline generation"],
    targetCountries: ["United Kingdom", "Ireland"],
    targetIndustries: ["Professional services", "Construction"],
    completion: 95,
    activityDescription: "Cancelled the Scale subscription at the end of the billing period",
  },
  {
    id: "usr-adm-11",
    name: "Yuki Tanaka",
    email: "yuki@sakura-export.jp",
    initials: "YT",
    avatarTone: "bg-pink-100 text-pink-700",
    country: "JP",
    countryName: "Japan",
    registeredDaysAgo: 88,
    accountStatus: "active",
    plan: "Starter",
    subscriptionStatus: "past_due",
    creditBalance: 90,
    creditsAllocated: 600,
    creditsConsumed: 510,
    usage: {
      prospectSearches: 92,
      organisationsDiscovered: 246,
      contactsDiscovered: 530,
      leadsCreated: 38,
      campaignsCreated: 5,
      emailActivity: 1240,
      automationExecutions: 58,
      aiRequests: 260,
    },
    businessName: "Sakura Export Support",
    businessType: "Export Support",
    services: ["Distributor discovery", "Localisation research"],
    targetCountries: ["Japan", "Australia", "Singapore"],
    targetIndustries: ["Retail", "Consumer goods"],
    completion: 67,
    activityDescription: "Subscription payment requires a retry after issuer decline",
  },
  {
    id: "usr-adm-12",
    name: "Freya Mbeki",
    email: "freya@capetownventures.co.za",
    initials: "FM",
    avatarTone: "bg-lime-100 text-lime-700",
    country: "ZA",
    countryName: "South Africa",
    registeredDaysAgo: 33,
    accountStatus: "active",
    plan: "Trial",
    subscriptionStatus: "expired",
    creditBalance: 10,
    creditsAllocated: 500,
    creditsConsumed: 490,
    usage: {
      prospectSearches: 156,
      organisationsDiscovered: 410,
      contactsDiscovered: 860,
      leadsCreated: 46,
      campaignsCreated: 2,
      emailActivity: 620,
      automationExecutions: 28,
      aiRequests: 180,
    },
    businessName: "Cape Town Ventures",
    businessType: "Venture Studio",
    services: ["Investor research", "Customer discovery"],
    targetCountries: ["South Africa", "United Kingdom"],
    targetIndustries: ["Fintech", "Technology"],
    completion: 58,
    activityDescription: "Free trial expired and the workspace entered read-only demo state",
  },
];

function creditEvents(
  userId: string,
  consumed: number,
  allocated: number,
  registeredAt: string
): PlatformCreditEvent[] {
  const amounts = split(consumed, 3);
  const consumedEvents: PlatformCreditEvent[] = [2, 12, 46].map(
    (days, index) => ({
      id: `${userId}-credit-consumed-${index}`,
      timestamp: daysAgo(days, 18 - index),
      type: "consumed" as const,
      amount: amounts[index],
      reason: "Simulated usage deduction (demo)",
    })
  );
  return [
    {
      id: `${userId}-credit-allocated-initial`,
      timestamp: registeredAt,
      type: "allocated",
      amount: allocated,
      reason: "Initial plan credit allocation (demo)",
      actor: "system",
    },
    ...consumedEvents,
  ];
}

function seedPaymentEvents(user: SeedUser): PlatformPaymentEvent[] {
  const events: PlatformPaymentEvent[] = [];
  const price = PLATFORM_PLAN_PRICES_USD[user.plan];
  if (user.subscriptionStatus === "past_due") {
    events.push({
      id: `${user.id}-pay-failed`,
      timestamp: daysAgo(3, 14),
      type: "failed_payment",
      amountUsd: price,
      description: "Subscription renewal payment failed",
      status: "failed",
    });
  } else if (user.subscriptionStatus === "cancelled") {
    events.push({
      id: `${user.id}-pay-cancel`,
      timestamp: daysAgo(20, 11),
      type: "cancellation",
      amountUsd: 0,
      description: "Subscription cancelled at period end",
      status: "cancelled",
    });
  } else if (user.subscriptionStatus === "active" && price > 0) {
    events.push(
      {
        id: `${user.id}-pay-start`,
        timestamp: daysAgo(6, 10),
        type: "payment",
        amountUsd: price,
        description: "Subscription payment received",
        status: "paid",
      },
      {
        id: `${user.id}-pay-renew`,
        timestamp: daysAgo(34, 10),
        type: "renewal",
        amountUsd: price,
        description: "Subscription renewed",
        status: "paid",
      }
    );
  }
  return events;
}

function toUser(seed: SeedUser): PlatformUserRecord {
  const registrationDate = daysAgo(seed.registeredDaysAgo, 9);
  const suspended = seed.accountStatus === "suspended";
  const restricted = seed.accountStatus === "restricted";
  const suffix = seed.id.replace("usr-adm-", "");
  const paymentStatus: PlatformPaymentStatus =
    seed.subscriptionStatus === "active"
      ? seed.id === "usr-adm-08"
        ? "pending"
        : "paid"
      : seed.subscriptionStatus === "past_due"
        ? "failed"
        : "not_applicable";
  const statusHistory: PlatformStatusEvent[] = [
    {
      id: `${seed.id}-status-created`,
      timestamp: registrationDate,
      kind: "account",
      status: "active",
      actor: "system",
    },
  ];
  if (suspended) {
    statusHistory.push({
      id: `${seed.id}-status-suspended`,
      timestamp: daysAgo(21, 15),
      kind: "account",
      status: "suspended",
      reason: "Repeated failed subscription payments",
      actor: "elena.vance@clientol.io",
    });
  }
  if (restricted) {
    statusHistory.push({
      id: `${seed.id}-status-restricted`,
      timestamp: daysAgo(4, 13),
      kind: "restriction",
      status: "restricted",
      reason: seed.restrictionReason,
      actor: "elena.vance@clientol.io",
    });
  }
  if (seed.accountStatus === "pending_verification") {
    statusHistory.push({
      id: `${seed.id}-status-pending`,
      timestamp: daysAgo(1, 16),
      kind: "account",
      status: "pending_verification",
      reason: "Work email domain verification pending",
      actor: "system",
    });
  }
  statusHistory.push({
    id: `${seed.id}-sub-created`,
    timestamp: registrationDate,
    kind: "subscription",
    status: seed.plan === "Trial" ? "free_trial" : "active",
    actor: "system",
  });
  if (seed.subscriptionStatus !== (seed.plan === "Trial" ? "free_trial" : "active")) {
    statusHistory.push({
      id: `${seed.id}-sub-current`,
      timestamp: daysAgo(20, 10),
      kind: "subscription",
      status: seed.subscriptionStatus,
      actor: "system",
    });
  }

  return {
    id: seed.id,
    demoAccountId: seed.demoAccountId,
    name: seed.name,
    email: seed.email,
    initials: seed.initials,
    avatarTone: seed.avatarTone,
    country: seed.country,
    countryName: seed.countryName,
    accountType: "Platform User",
    registrationDate,
    accountStatus: seed.accountStatus,
    restriction: restricted
      ? {
          active: true,
          reason: seed.restrictionReason ?? "Administrative restriction",
          appliedAt: daysAgo(4, 13),
          removedAt: null,
        }
      : null,
    workspaceId: `ws-adm-${suffix}`,
    subscriptionId: `sub-adm-${suffix}`,
    billingInterval: "monthly",
    currency: "USD",
    paymentStatus,
    paymentFailureReason:
      paymentStatus === "failed"
        ? "Simulated renewal payment declined (demo data)."
        : null,
    cancellationDate:
      seed.subscriptionStatus === "cancelled"
        ? daysAgo(20, 11)
        : seed.subscriptionStatus === "expired"
          ? daysAgo(5, 10)
          : null,
    trialStartDate: seed.plan === "Trial" ? registrationDate : null,
    memberCount: 1,
    workspaceDescription:
      seed.demoAccountId === "platform_user"
        ? "Independent graphic design studio creating logos, brand identities, social media visuals and brochures for growing businesses."
        : null,
    workspaceWebsite:
      seed.demoAccountId === "platform_user"
        ? "https://mayachen.design"
        : null,
    workspaceNotes: [],
    subscriptionNotes: [],
    subscriptionPlan: seed.plan,
    subscriptionStatus: seed.subscriptionStatus,
    subscriptionStartDate: registrationDate,
    renewalDate: seed.subscriptionStatus === "active" ? daysAgo(-24, 10) : null,
    trialExpiresAt:
      seed.plan === "Trial" ? daysAgo(-(30 - seed.registeredDaysAgo), 10) : null,
    creditsBalance: seed.creditBalance,
    creditsAllocated: seed.creditsAllocated,
    creditsConsumed: seed.creditsConsumed,
    creditLimit: seed.creditsAllocated,
    authProvider: "clerk",
    emailVerified: seed.accountStatus !== "pending_verification",
    business: {
      name: seed.businessName,
      type: seed.businessType,
      services: seed.services,
      targetCountries: seed.targetCountries,
      targetIndustries: seed.targetIndustries,
      completion: seed.completion,
    },
    usage: seed.usage,
    usageEvents: usageEvents(seed.id, seed.usage),
    creditEvents: creditEvents(
      seed.id,
      seed.creditsConsumed,
      seed.creditsAllocated,
      registrationDate
    ),
    statusHistory,
    paymentHistory: seedPaymentEvents(seed),
    activity: [
      {
        id: `${seed.id}-act-1`,
        timestamp: hoursAgo(3),
        description: seed.activityDescription,
        resource: seed.businessName,
        status: "Recorded",
        href: `/super-admin/users?user=${seed.id}`,
      },
      {
        id: `${seed.id}-act-2`,
        timestamp: daysAgo(9, 12),
        description: "Signed in to the Clientol platform",
        resource: seed.email,
        status: "Recorded",
        href: `/super-admin/users?user=${seed.id}`,
      },
    ],
    supportTickets: seed.supportTicket ? [seed.supportTicket] : [],
    adminNotes: [],
    notifications:
      seed.demoAccountId === "platform_user"
        ? [
            {
              id: `${seed.id}-note-1`,
              createdAt: hoursAgo(5),
              subject: "Demo workspace ready",
              message:
                "Your simulated Clientol workspace is ready for onboarding and prospect discovery.",
              source: "system",
              read: false,
            },
          ]
        : [],
    auditEvents: [
      {
        id: `${seed.id}-audit-seed`,
        timestamp: registrationDate,
        kind: "account",
        status: "created",
        reason: "Seeded demo platform user record",
        actor: "system",
      },
    ],
  };
}

export function createInitialPlatformAdminState(): PlatformAdminState {
  const users = SEED_USERS.map(toUser);
  const supportRequests = createInitialSupportRequests();
  const automationIssues = createInitialAutomationIssues();
  users.forEach((user) => {
    user.supportTickets = supportRequests
      .filter(
        (ticket) =>
          ticket.platformUserId === user.id && !ticket.internalOnly
      )
      .map((ticket) => ({
        id: ticket.id,
        subject: ticket.subject,
        status: mapSupportStatusToLegacyTicket(ticket.status),
        createdAt: ticket.createdAt,
      }));
  });
  const announcements = createInitialAnnouncements(users.map((user) => user.id));
  const securityEvents = createInitialSecurityEvents();
  const publishedSeed = announcements.find(
    (announcement) => announcement.id === "ANN-001"
  );
  if (publishedSeed) {
    users.forEach((user) => {
      user.notifications.push({
        id: `${user.id}-ann-001`,
        createdAt: publishedSeed.publishedAt ?? publishedSeed.createdAt,
        subject: publishedSeed.title,
        message: `${publishedSeed.summary}\n\n${publishedSeed.message}`,
        source: "admin",
        read: false,
        announcementId: publishedSeed.id,
        category: publishedSeed.category,
      });
    });
  }
  const byId = (id: string) => users.find((user) => user.id === id)!;

  return {
    users,
    alerts: [
      {
        id: "alert-failed-payment-01",
        category: "failed_payment",
        severity: "high",
        title: "Subscription renewal failed",
        description:
          "Beacon Growth Partners has a failed Starter renewal and a suspended account.",
        timestamp: hoursAgo(3),
        resource: byId("usr-adm-03").email,
        href: "/super-admin/users?user=usr-adm-03",
      },
      {
        id: "alert-account-review-01",
        category: "account_review",
        severity: "medium",
        title: "Account requires verification review",
        description: "Novak Digital Studio is pending work email verification.",
        timestamp: hoursAgo(19),
        resource: byId("usr-adm-04").email,
        href: "/super-admin/users?user=usr-adm-04",
      },
      {
        id: "alert-suspicious-usage-01",
        category: "suspicious_usage",
        severity: "medium",
        title: "Unusual credit consumption spike",
        description:
          "Nordlys Market Intelligence consumed a high number of credits in a short window.",
        timestamp: hoursAgo(7),
        resource: byId("usr-adm-09").business.name,
        href: "/super-admin/users?user=usr-adm-09",
      },
      {
        id: "alert-failed-job-01",
        category: "failed_job",
        severity: "medium",
        title: "Background outreach job retries exhausted",
        description: "A simulated follow-up sequence needs manual review.",
        timestamp: hoursAgo(11),
        resource: "Worker queue: outreach-followups",
        href: "/super-admin/outreach",
      },
      {
        id: "alert-email-delivery-01",
        category: "email_delivery",
        severity: "high",
        title: "Sender domain warmup warning",
        description: "A simulated sender domain is above the bounce threshold.",
        timestamp: hoursAgo(26),
        resource: "Brand sender pool",
        href: "/super-admin/outreach",
      },
      {
        id: "alert-connector-01",
        category: "connector",
        severity: "low",
        title: "External registry freshness lag",
        description: "A simulated data connector is returning stale enrichment data.",
        timestamp: hoursAgo(30),
        resource: "US Corporate Filings Feed",
        href: "/super-admin/data-sources",
      },
      {
        id: "alert-security-01",
        category: "security",
        severity: "medium",
        title: "Blocked admin route access attempt",
        description: "A non-admin demo identity attempted to open the admin console.",
        timestamp: hoursAgo(38),
        resource: "Standard customer session",
        href: "/super-admin/security",
      },
      {
        id: "alert-support-01",
        category: "support",
        severity: "medium",
        title: "Unresolved support request",
        description: "Three demo support tickets remain open or in progress.",
        timestamp: hoursAgo(44),
        resource: "SUP-418, SUP-417, SUP-415",
        href: "/super-admin/support",
      },
    ],
    dataSources: createInitialDataSources(),
    operationalEvents: createInitialOperationalEvents(),
    auditLog: createInitialA6AuditLog(users.length),
    campaignNotes: {},
    senderNotes: {},
    senderReviews: {},
    workflowNotes: {},
    supportRequests,
    automationIssues,
    announcements,
    securityEvents,
    settings: createInitialPlatformSettings(),
    adminProfile: createInitialAdminProfile(),
  };
}
