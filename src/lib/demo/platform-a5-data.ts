import type {
  PlatformAdminNote,
  PlatformSupportTicket,
} from "./platform-admin-data";

export type PlatformSupportStatus =
  | "new"
  | "open"
  | "in_progress"
  | "waiting_customer"
  | "resolved"
  | "closed";

export type PlatformSupportPriority = "low" | "normal" | "high" | "urgent";

export type PlatformSupportCategory =
  | "account_access"
  | "billing_subscriptions"
  | "credits_usage"
  | "prospect_discovery"
  | "contact_intelligence"
  | "outreach_delivery"
  | "automation"
  | "data_quality"
  | "technical_issue"
  | "general_enquiry";

export const PLATFORM_SUPPORT_STATUS_LABELS: Record<
  PlatformSupportStatus,
  string
> = {
  new: "New",
  open: "Open",
  in_progress: "In Progress",
  waiting_customer: "Waiting for Customer",
  resolved: "Resolved",
  closed: "Closed",
};

export const PLATFORM_SUPPORT_PRIORITY_LABELS: Record<
  PlatformSupportPriority,
  string
> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const PLATFORM_SUPPORT_CATEGORY_LABELS: Record<
  PlatformSupportCategory,
  string
> = {
  account_access: "Account access",
  billing_subscriptions: "Billing and subscriptions",
  credits_usage: "Credits and usage",
  prospect_discovery: "Prospect discovery",
  contact_intelligence: "Contact intelligence",
  outreach_delivery: "Outreach and delivery",
  automation: "Automation",
  data_quality: "Data quality",
  technical_issue: "Technical issue",
  general_enquiry: "General enquiry",
};

export const PLATFORM_SUPPORT_CATEGORIES = Object.keys(
  PLATFORM_SUPPORT_CATEGORY_LABELS
) as PlatformSupportCategory[];

export interface PlatformSupportAdmin {
  id: string;
  name: string;
  email: string;
}

// Existing internal Admin account in the demo model. No additional Admin
// identities are invented; tickets can also be unassigned.
export const PLATFORM_SUPPORT_ADMINS: PlatformSupportAdmin[] = [
  {
    id: "admin-elena-vance",
    name: "Elena Vance",
    email: "elena.vance@clientol.io",
  },
];

export function getSupportAdminById(
  id: string | null | undefined
): PlatformSupportAdmin | null {
  if (!id) return null;
  return PLATFORM_SUPPORT_ADMINS.find((admin) => admin.id === id) ?? null;
}

export function mapSupportStatusToLegacyTicket(
  status: PlatformSupportStatus
): PlatformSupportTicket["status"] {
  if (status === "in_progress" || status === "waiting_customer") {
    return "in_progress";
  }
  if (status === "resolved" || status === "closed") return "resolved";
  return "open";
}

export interface PlatformSupportMessage {
  id: string;
  authorType: "customer" | "admin";
  authorName: string;
  authorEmail: string | null;
  body: string;
  createdAt: string;
}

export interface PlatformSupportActivityEvent {
  id: string;
  timestamp: string;
  type:
    | "created"
    | "status_changed"
    | "priority_changed"
    | "assigned"
    | "admin_reply"
    | "internal_note"
    | "resolved"
    | "reopened"
    | "closed";
  actor: string;
  detail: string;
}

export interface PlatformSupportRequest {
  id: string;
  subject: string;
  platformUserId: string;
  customerName: string;
  customerEmail: string;
  workspaceId: string;
  workspaceName: string;
  category: PlatformSupportCategory;
  priority: PlatformSupportPriority;
  status: PlatformSupportStatus;
  assignedAdminId: string | null;
  assignedAdminName: string | null;
  createdAt: string;
  updatedAt: string;
  lastResponseAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  reopenedAt: string | null;
  relatedCampaignId: string | null;
  relatedWorkflowId: string | null;
  /** Internal-only tickets are never shown in the customer help view. */
  internalOnly: boolean;
  /** Customer-visible conversation only. Internal notes live separately. */
  messages: PlatformSupportMessage[];
  /** Admin-only notes; never rendered in customer-facing views or exports. */
  internalNotes: PlatformAdminNote[];
  activity: PlatformSupportActivityEvent[];
}

export type PlatformAutomationIssueCategory =
  | "workflow_failure"
  | "repeated_failure"
  | "invalid_configuration"
  | "ai_request_failure"
  | "ai_provider_unavailable"
  | "timeout"
  | "credit_limit"
  | "integration_unavailable";

export type PlatformAutomationIssueSeverity =
  | "critical"
  | "high"
  | "medium"
  | "low";

export type PlatformAutomationIssueStatus = "open" | "reviewed" | "resolved";

export const PLATFORM_AUTOMATION_ISSUE_CATEGORY_LABELS: Record<
  PlatformAutomationIssueCategory,
  string
> = {
  workflow_failure: "Failed workflow execution",
  repeated_failure: "Repeated execution failure",
  invalid_configuration: "Invalid workflow configuration",
  ai_request_failure: "AI request failure",
  ai_provider_unavailable: "AI provider unavailable",
  timeout: "Timeout",
  credit_limit: "Credit or usage limit issue",
  integration_unavailable: "Integration dependency unavailable",
};

export const PLATFORM_AUTOMATION_ISSUE_SEVERITY_LABELS: Record<
  PlatformAutomationIssueSeverity,
  string
> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const PLATFORM_AUTOMATION_ISSUE_STATUS_LABELS: Record<
  PlatformAutomationIssueStatus,
  string
> = {
  open: "Open",
  reviewed: "Reviewed",
  resolved: "Resolved",
};

export interface PlatformAutomationIssue {
  id: string;
  category: PlatformAutomationIssueCategory;
  severity: PlatformAutomationIssueSeverity;
  status: PlatformAutomationIssueStatus;
  timestamp: string;
  workspaceId: string;
  workflowId: string | null;
  executionId: string | null;
  serviceId: string | null;
  summary: string;
  safeError: string;
  notes: PlatformAdminNote[];
  reviewedAt: string | null;
  reviewedBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export type PlatformAiServiceCategory =
  | "AI plan generation"
  | "Prospect intelligence assistance"
  | "Lead qualification assistance"
  | "Outreach personalisation"
  | "Reply classification"
  | "Workflow planning"
  | "Other";

export type PlatformAiServiceIntegrationStatus =
  | "connected"
  | "simulated"
  | "not_connected"
  | "configuration_required"
  | "error";

export type PlatformAiServiceOperationalStatus =
  | "operational"
  | "degraded"
  | "unavailable"
  | "not_connected"
  | "simulated";

export type PlatformAiTelemetrySource =
  | "workflow_plans"
  | "predictions"
  | "reply_classifications"
  | "none";

export interface PlatformAiServiceRecord {
  id: string;
  name: string;
  category: PlatformAiServiceCategory;
  purpose: string;
  provider: string;
  model: string;
  integrationStatus: PlatformAiServiceIntegrationStatus;
  operationalStatus: PlatformAiServiceOperationalStatus;
  /** Deterministic automation is distinct from AI-assisted generation. */
  deterministic: boolean;
  telemetrySource: PlatformAiTelemetrySource;
  notes: string[];
}

export const PLATFORM_AI_SERVICE_INTEGRATION_LABELS: Record<
  PlatformAiServiceIntegrationStatus,
  string
> = {
  connected: "Connected",
  simulated: "Simulated",
  not_connected: "Not connected",
  configuration_required: "Configuration required",
  error: "Error",
};

export const PLATFORM_AI_SERVICE_OPERATIONAL_LABELS: Record<
  PlatformAiServiceOperationalStatus,
  string
> = {
  operational: "Operational",
  degraded: "Degraded",
  unavailable: "Unavailable",
  not_connected: "Not connected",
  simulated: "Simulated",
};

export const PLATFORM_AI_SERVICES: PlatformAiServiceRecord[] = [
  {
    id: "ai-plan-generation",
    name: "Acquisition Plan Generator",
    category: "AI plan generation",
    purpose:
      "Generates structured acquisition plan proposals from a workspace objective; approval creates a draft workflow only.",
    provider: "demo-planner",
    model: "clientol-planner-v1",
    integrationStatus: "simulated",
    operationalStatus: "simulated",
    deterministic: false,
    telemetrySource: "workflow_plans",
    notes: [
      "Simulated demo planner from seeded workflow plan proposals; no external AI provider or API call is connected.",
      "Plan approval creates a draft workflow only; no activation or sending is triggered.",
    ],
  },
  {
    id: "ai-readiness-baseline",
    name: "Readiness & Fit Baseline",
    category: "Lead qualification assistance",
    purpose:
      "Deterministic ICP readiness/fit baseline scoring used to support lead evaluation.",
    provider: "Clientol deterministic baseline",
    model: "v1.0-deterministic",
    integrationStatus: "simulated",
    operationalStatus: "simulated",
    deterministic: true,
    telemetrySource: "predictions",
    notes: [
      "Deterministic baseline model, not an external AI provider.",
      "No production AI usage or statistical probability claim is made.",
    ],
  },
  {
    id: "ai-reply-classification",
    name: "Reply Classification",
    category: "Reply classification",
    purpose: "Classifies inbound replies into the existing reply categories.",
    provider: "Clientol rule/manual workflow",
    model: "rule-based / manual",
    integrationStatus: "simulated",
    operationalStatus: "simulated",
    deterministic: true,
    telemetrySource: "reply_classifications",
    notes: [
      "Demo classifications use existing rule/manual source values, not a connected AI classifier.",
    ],
  },
  {
    id: "ai-prospect-assistance",
    name: "Prospect Intelligence Assistance",
    category: "Prospect intelligence assistance",
    purpose:
      "AI-assisted prospect research and buying-signal summaries for workspace users.",
    provider: "Not connected",
    model: "Not configured",
    integrationStatus: "not_connected",
    operationalStatus: "not_connected",
    deterministic: false,
    telemetrySource: "none",
    notes: [
      "No AI prospect-intelligence provider is connected in this frontend demo.",
      "Discovery uses shared source-registry/deterministic ICP assessment data only.",
    ],
  },
  {
    id: "ai-outreach-personalisation",
    name: "Outreach Personalisation",
    category: "Outreach personalisation",
    purpose: "AI-assisted outreach message personalisation.",
    provider: "Not connected",
    model: "Not configured",
    integrationStatus: "not_connected",
    operationalStatus: "not_connected",
    deterministic: false,
    telemetrySource: "none",
    notes: [
      "No AI personalisation provider is connected in this frontend demo; message drafts are seeded/template content.",
      "Legacy automation defaults contain demo model labels only; no provider integration is established.",
    ],
  },
];

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysAgo(days: number, hour = 9): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function note(author: string, createdAt: string, body: string): PlatformAdminNote {
  return {
    id: `note-${author.replace(/\W/g, "")}-${createdAt}-${body.slice(0, 8)}`,
    createdAt,
    author,
    body,
  };
}

export function createInitialSupportRequests(): PlatformSupportRequest[] {
  const elena = PLATFORM_SUPPORT_ADMINS[0];
  const marcusCreated = daysAgo(2, 10);
  const sofiaCreated = daysAgo(3, 11);
  const danielCreated = daysAgo(4, 9);
  const amaraCreated = hoursAgo(2);
  const mateoCreated = daysAgo(6, 13);
  const claraCreated = daysAgo(9, 9);
  const freyaCreated = daysAgo(12, 10);
  const yukiCreated = daysAgo(5, 14);

  return [
    {
      id: "SUP-418",
      subject: "DKIM verification guidance for secondary outbound domain",
      platformUserId: "usr-adm-01",
      customerName: "Marcus Sterling",
      customerEmail: "marcus@northstaradvisory.io",
      workspaceId: "ws-adm-01",
      workspaceName: "Northstar Advisory Group",
      category: "outreach_delivery",
      priority: "high",
      status: "open",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: marcusCreated,
      updatedAt: hoursAgo(5),
      lastResponseAt: hoursAgo(6),
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: "cmp-demo-001",
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-418-msg-1",
          authorType: "customer",
          authorName: "Marcus Sterling",
          authorEmail: "marcus@northstaradvisory.io",
          body: "We need guidance on DKIM verification for our secondary outbound domain before the next campaign review.",
          createdAt: marcusCreated,
        },
        {
          id: "sup-418-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "Thanks Marcus — in demo mode this is simulated guidance: verify DNS TXT records before approving the sender identity. No live email was sent.",
          createdAt: hoursAgo(6),
        },
      ],
      internalNotes: [
        note(
          elena.name,
          hoursAgo(5),
          "Demo sender remains not_verified; do not imply real DNS verification occurred."
        ),
      ],
      activity: [
        {
          id: "sup-418-act-1",
          timestamp: marcusCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-418-act-2",
          timestamp: hoursAgo(7),
          type: "assigned",
          actor: elena.email,
          detail: "Assigned to Elena Vance.",
        },
        {
          id: "sup-418-act-3",
          timestamp: hoursAgo(6),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied to customer (simulated, no email sent).",
        },
      ],
    },
    {
      id: "SUP-417",
      subject: "Requesting Scale plan seat increase (+5 seats)",
      platformUserId: "usr-adm-02",
      customerName: "Sofia Lindberg",
      customerEmail: "sofia@nordicrevops.se",
      workspaceId: "ws-adm-02",
      workspaceName: "Nordic RevOps AB",
      category: "billing_subscriptions",
      priority: "normal",
      status: "in_progress",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: sofiaCreated,
      updatedAt: hoursAgo(20),
      lastResponseAt: hoursAgo(20),
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-417-msg-1",
          authorType: "customer",
          authorName: "Sofia Lindberg",
          authorEmail: "sofia@nordicrevops.se",
          body: "We would like to request +5 seats on our Scale plan for the next quarter.",
          createdAt: sofiaCreated,
        },
        {
          id: "sup-417-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "Thanks Sofia — reviewing the request in the demo admin queue. Plan changes require backend billing follow-up.",
          createdAt: hoursAgo(20),
        },
      ],
      internalNotes: [
        note(
          elena.name,
          hoursAgo(21),
          "Plan/seat changes are not editable from support demo; use Subscription Management for demo plan changes only."
        ),
      ],
      activity: [
        {
          id: "sup-417-act-1",
          timestamp: sofiaCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-417-act-2",
          timestamp: hoursAgo(22),
          type: "status_changed",
          actor: elena.email,
          detail: "Status changed to In Progress.",
        },
        {
          id: "sup-417-act-3",
          timestamp: hoursAgo(20),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied to customer (simulated, no email sent).",
        },
      ],
    },
    {
      id: "SUP-415",
      subject: "Invoice retry after card update",
      platformUserId: "usr-adm-03",
      customerName: "Daniel Osei",
      customerEmail: "daniel@beacongrowth.example.com",
      workspaceId: "ws-adm-03",
      workspaceName: "Beacon Growth Partners",
      category: "billing_subscriptions",
      priority: "urgent",
      status: "open",
      assignedAdminId: null,
      assignedAdminName: null,
      createdAt: danielCreated,
      updatedAt: daysAgo(1, 15),
      lastResponseAt: null,
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-415-msg-1",
          authorType: "customer",
          authorName: "Daniel Osei",
          authorEmail: "daniel@beacongrowth.example.com",
          body: "Our payment retry failed after updating the card. Can you confirm the next retry window?",
          createdAt: danielCreated,
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: "sup-415-act-1",
          timestamp: danielCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
      ],
    },
    {
      id: "SUP-419",
      subject: "Business profile verification is stuck",
      platformUserId: "usr-adm-05",
      customerName: "Amara Okafor",
      customerEmail: "amara@lagosbridge.ng",
      workspaceId: "ws-adm-05",
      workspaceName: "Lagos Bridge Consulting",
      category: "account_access",
      priority: "normal",
      status: "new",
      assignedAdminId: null,
      assignedAdminName: null,
      createdAt: amaraCreated,
      updatedAt: amaraCreated,
      lastResponseAt: null,
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-419-msg-1",
          authorType: "customer",
          authorName: "Amara Okafor",
          authorEmail: "amara@lagosbridge.ng",
          body: "The business profile onboarding step is showing as pending verification. What should we check next?",
          createdAt: amaraCreated,
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: "sup-419-act-1",
          timestamp: amaraCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
      ],
    },
    {
      id: "SUP-420",
      subject: "Discovery search returns no Chilean companies",
      platformUserId: "usr-adm-08",
      customerName: "Mateo Silva",
      customerEmail: "mateo@andescomercial.cl",
      workspaceId: "ws-adm-08",
      workspaceName: "Andes Comercial SpA",
      category: "prospect_discovery",
      priority: "high",
      status: "waiting_customer",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: mateoCreated,
      updatedAt: daysAgo(2, 10),
      lastResponseAt: daysAgo(2, 10),
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-420-msg-1",
          authorType: "customer",
          authorName: "Mateo Silva",
          authorEmail: "mateo@andescomercial.cl",
          body: "Discovery searches for Chilean exporters are returning no results in the demo workspace.",
          createdAt: mateoCreated,
        },
        {
          id: "sup-420-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "Could you share the exact filters you used? Demo discovery coverage depends on available seeded sources and country filters.",
          createdAt: daysAgo(2, 10),
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: "sup-420-act-1",
          timestamp: mateoCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-420-act-2",
          timestamp: daysAgo(2, 10),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied and requested more information.",
        },
        {
          id: "sup-420-act-3",
          timestamp: daysAgo(2, 10),
          type: "status_changed",
          actor: elena.email,
          detail: "Status changed to Waiting for Customer.",
        },
      ],
    },
    {
      id: "SUP-421",
      subject: "How do credits apply to contact enrichment?",
      platformUserId: "usr-adm-04",
      customerName: "Clara Novak",
      customerEmail: "clara@novakdigital.cz",
      workspaceId: "ws-adm-04",
      workspaceName: "Novak Digital Studio",
      category: "credits_usage",
      priority: "low",
      status: "resolved",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: claraCreated,
      updatedAt: daysAgo(8, 15),
      lastResponseAt: daysAgo(8, 15),
      resolvedAt: daysAgo(8, 15),
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-421-msg-1",
          authorType: "customer",
          authorName: "Clara Novak",
          authorEmail: "clara@novakdigital.cz",
          body: "Which credit allocation applies when we enrich contacts during the trial?",
          createdAt: claraCreated,
        },
        {
          id: "sup-421-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "Trial demo allocation is shown in Settings → Subscription & Credit Allocation. Contact discovery and email verification are separate from outreach consent.",
          createdAt: daysAgo(8, 15),
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: "sup-421-act-1",
          timestamp: claraCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-421-act-2",
          timestamp: daysAgo(8, 15),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied to customer.",
        },
        {
          id: "sup-421-act-3",
          timestamp: daysAgo(8, 15),
          type: "resolved",
          actor: elena.email,
          detail: "Ticket marked resolved.",
        },
      ],
    },
    {
      id: "SUP-422",
      subject: "Automation Studio workflow blocked at approval step",
      platformUserId: "usr-adm-12",
      customerName: "Freya Mbeki",
      customerEmail: "freya@capetownventures.co.za",
      workspaceId: "ws-adm-12",
      workspaceName: "Cape Town Ventures",
      category: "automation",
      priority: "normal",
      status: "closed",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: freyaCreated,
      updatedAt: daysAgo(10, 16),
      lastResponseAt: daysAgo(10, 15),
      resolvedAt: daysAgo(10, 15),
      closedAt: daysAgo(10, 16),
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: "wf-demo-001",
      internalOnly: false,
      messages: [
        {
          id: "sup-422-msg-1",
          authorType: "customer",
          authorName: "Freya Mbeki",
          authorEmail: "freya@capetownventures.co.za",
          body: "Our Automation Studio workflow is waiting at the human approval checkpoint and will not continue.",
          createdAt: freyaCreated,
        },
        {
          id: "sup-422-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "Supervised workflows intentionally pause for human approval before continuing. In demo mode, no real automation execution occurs.",
          createdAt: daysAgo(10, 15),
        },
      ],
      internalNotes: [
        note(
          elena.name,
          daysAgo(10, 15),
          "Explained supervised approval checkpoint; no workflow repair required in demo."
        ),
      ],
      activity: [
        {
          id: "sup-422-act-1",
          timestamp: freyaCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-422-act-2",
          timestamp: daysAgo(10, 15),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied to customer.",
        },
        {
          id: "sup-422-act-3",
          timestamp: daysAgo(10, 15),
          type: "resolved",
          actor: elena.email,
          detail: "Ticket marked resolved.",
        },
        {
          id: "sup-422-act-4",
          timestamp: daysAgo(10, 16),
          type: "closed",
          actor: elena.email,
          detail: "Ticket closed.",
        },
      ],
    },
    {
      id: "SUP-423",
      subject: "Email verification vs outreach consent question",
      platformUserId: "usr-adm-11",
      customerName: "Yuki Tanaka",
      customerEmail: "yuki@sakura-export.jp",
      workspaceId: "ws-adm-11",
      workspaceName: "Sakura Export Support",
      category: "contact_intelligence",
      priority: "normal",
      status: "open",
      assignedAdminId: elena.id,
      assignedAdminName: elena.name,
      createdAt: yukiCreated,
      updatedAt: daysAgo(3, 11),
      lastResponseAt: daysAgo(3, 11),
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: "sup-423-msg-1",
          authorType: "customer",
          authorName: "Yuki Tanaka",
          authorEmail: "yuki@sakura-export.jp",
          body: "If an email is marked verified, does that mean we can include the contact in outreach?",
          createdAt: yukiCreated,
        },
        {
          id: "sup-423-msg-2",
          authorType: "admin",
          authorName: elena.name,
          authorEmail: elena.email,
          body: "No — email verification is separate from outreach consent and campaign eligibility. Campaign approval and suppression checks still apply.",
          createdAt: daysAgo(3, 11),
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: "sup-423-act-1",
          timestamp: yukiCreated,
          type: "created",
          actor: "Customer (demo)",
          detail: "Support request submitted via customer help form.",
        },
        {
          id: "sup-423-act-2",
          timestamp: daysAgo(3, 11),
          type: "admin_reply",
          actor: elena.email,
          detail: "Admin replied to customer.",
        },
      ],
    },
  ];
}

export function createInitialAutomationIssues(): PlatformAutomationIssue[] {
  const elena = PLATFORM_SUPPORT_ADMINS[0];
  const reviewedAt1 = daysAgo(4, 13);
  const resolvedAt = daysAgo(5, 9);
  return [
    {
      id: "ai-issue-001",
      category: "workflow_failure",
      severity: "high",
      status: "open",
      timestamp: hoursAgo(20),
      workspaceId: "ws-demo-northstar-001",
      workflowId: "wf-demo-001",
      executionId: "wfe-demo-003",
      serviceId: null,
      summary: "Simulated workflow execution failed",
      safeError:
        "Simulated connector rate limit exceeded during demo workflow execution; no live provider request occurred.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "ai-issue-002",
      category: "repeated_failure",
      severity: "medium",
      status: "open",
      timestamp: daysAgo(1, 10),
      workspaceId: "ws-demo-northstar-001",
      workflowId: "wf-demo-001",
      executionId: null,
      serviceId: null,
      summary: "Repeated simulated workflow failures require review",
      safeError:
        "Multiple simulated failures appear in demo execution history; Admin review only, no live repair action exists.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "ai-issue-003",
      category: "ai_request_failure",
      severity: "medium",
      status: "open",
      timestamp: daysAgo(2, 14),
      workspaceId: "ws-demo-northstar-001",
      workflowId: null,
      executionId: null,
      serviceId: "ai-plan-generation",
      summary: "Simulated AI plan generation failure",
      safeError:
        "Demo planner request failed in simulated monitoring; no external AI provider or API call is connected.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "ai-issue-004",
      category: "invalid_configuration",
      severity: "low",
      status: "reviewed",
      timestamp: daysAgo(4, 11),
      workspaceId: "ws-demo-northstar-001",
      workflowId: "wf-demo-001",
      executionId: "wfe-demo-005",
      serviceId: null,
      summary: "Simulated workflow blocked by missing approved evidence",
      safeError:
        "Demo workflow execution blocked: missing approved contact evidence; no real execution was attempted.",
      notes: [
        note(
          elena.name,
          reviewedAt1,
          "Reviewed simulated block; no workflow definition change required in demo."
        ),
      ],
      reviewedAt: reviewedAt1,
      reviewedBy: elena.email,
      resolvedAt: null,
      resolvedBy: null,
    },
    {
      id: "ai-issue-005",
      category: "ai_provider_unavailable",
      severity: "high",
      status: "resolved",
      timestamp: daysAgo(6, 9),
      workspaceId: "ws-demo-northstar-001",
      workflowId: null,
      executionId: null,
      serviceId: "ai-outreach-personalisation",
      summary: "Simulated outreach personalisation provider unavailable",
      safeError:
        "No external AI personalisation provider is connected in this frontend demo; message drafts remain seeded/template content.",
      notes: [
        note(
          elena.name,
          resolvedAt,
          "Closed as expected demo-only state; no provider connection or repair was performed."
        ),
      ],
      reviewedAt: daysAgo(6, 10),
      reviewedBy: elena.email,
      resolvedAt,
      resolvedBy: elena.email,
    },
  ];
}
