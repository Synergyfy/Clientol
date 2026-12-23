import type { ProvenanceKind, SourceType } from "@/lib/intelligence-types";

import type { PlatformAdminNote } from "./platform-admin-data";

export type PlatformSourceIntegrationStatus =
  | "connected"
  | "simulated"
  | "not_connected"
  | "configuration_required"
  | "error";

export type PlatformSourceOperationalStatus =
  | "operational"
  | "degraded"
  | "unavailable"
  | "not_connected"
  | "simulated"
  | "disabled";

export type PlatformSourceCategory =
  | "Business registries"
  | "Company intelligence"
  | "Contact discovery"
  | "Email verification"
  | "Website & company information"
  | "Geographic & industry information"
  | "Customer-provided data"
  | "Other";

export const PLATFORM_SOURCE_CATEGORIES: PlatformSourceCategory[] = [
  "Business registries",
  "Company intelligence",
  "Contact discovery",
  "Email verification",
  "Website & company information",
  "Geographic & industry information",
  "Customer-provided data",
  "Other",
];

export const PLATFORM_SOURCE_INTEGRATION_LABELS: Record<
  PlatformSourceIntegrationStatus,
  string
> = {
  connected: "Connected",
  simulated: "Simulated",
  not_connected: "Not connected",
  configuration_required: "Configuration required",
  error: "Error",
};

export const PLATFORM_SOURCE_OPERATIONAL_LABELS: Record<
  PlatformSourceOperationalStatus,
  string
> = {
  operational: "Operational",
  degraded: "Degraded",
  unavailable: "Unavailable",
  not_connected: "Not connected",
  simulated: "Simulated",
  disabled: "Disabled",
};

export const PLATFORM_SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  official_api: "Official API",
  licensed_provider: "Licensed provider",
  approved_public_directory: "Approved public directory",
  customer_integration: "Customer integration",
  customer_import: "Customer import",
  manual: "Manual entry",
  other: "Other",
};

export interface PlatformSourceActivityEvent {
  id: string;
  timestamp: string;
  type: "retrieval" | "error" | "connection_check" | "admin" | "configuration";
  status: "success" | "failed" | "info";
  summary: string;
  safeError?: string | null;
  actor?: string;
}

export interface PlatformDataSourceRecord {
  id: string;
  name: string;
  provider: string;
  category: PlatformSourceCategory;
  sourceType: SourceType;
  description: string;
  informationSupplied: string[];
  coverageCountries: string[];
  integrationStatus: PlatformSourceIntegrationStatus;
  baseOperationalStatus: Exclude<PlatformSourceOperationalStatus, "disabled">;
  enabled: boolean;
  capabilities: string[];
  authenticationState: string;
  lastConnectionCheckAt: string | null;
  recordsRetrieved: number;
  requestCount: number;
  failedRequests: number;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  lastUpdatedAt: string;
  provenanceKind: ProvenanceKind;
  confidence: "high" | "medium" | "low" | "unknown";
  duplicateIndicators: string[];
  qualityWarnings: string[];
  restrictions: string[];
  recordsHref: string | null;
  notes: PlatformAdminNote[];
  activity: PlatformSourceActivityEvent[];
}

export type PlatformOperationalEventType =
  | "send_failure"
  | "authentication_error"
  | "sender_connection"
  | "campaign_execution"
  | "reply_retrieval"
  | "rate_limit"
  | "delivery_failure";

export type PlatformOperationalEventSeverity =
  | "critical"
  | "high"
  | "medium"
  | "low";

export interface PlatformOperationalEvent {
  id: string;
  type: PlatformOperationalEventType;
  severity: PlatformOperationalEventSeverity;
  status: "open" | "reviewed";
  timestamp: string;
  workspaceId: string;
  campaignId: string | null;
  senderAccountId: string | null;
  summary: string;
  safeError: string;
  notes: PlatformAdminNote[];
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type PlatformAdminAuditKind =
  | "source"
  | "campaign"
  | "sender"
  | "operational_event"
  | "workflow"
  | "support"
  | "automation_issue"
  | "announcement"
  | "notification"
  | "security"
  | "settings"
  | "admin_account";

export interface PlatformAdminAuditEvent {
  id: string;
  timestamp: string;
  kind: PlatformAdminAuditKind;
  action: string;
  targetId: string;
  targetName: string;
  actor: string;
  detail: string;
  reason?: string;
  note?: string;
}

export interface PlatformSenderReview {
  marked: boolean;
  reason: string;
  markedAt: string;
  markedBy: string;
}

export function getSourceOperationalStatus(
  source: PlatformDataSourceRecord
): PlatformSourceOperationalStatus {
  return source.enabled ? source.baseOperationalStatus : "disabled";
}

function daysAgo(days: number, hour = 9): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export function createInitialDataSources(): PlatformDataSourceRecord[] {
  return [
    {
      id: "src-companies-house",
      name: "UK Companies House API",
      provider: "Companies House",
      category: "Business registries",
      sourceType: "official_api",
      description:
        "Official UK company registry API for company registration and legal-status evidence. This frontend demo uses seeded observations only and makes no live API call.",
      informationSupplied: [
        "Company registration number",
        "Legal entity name",
        "Registration status",
        "Registered office address",
        "Incorporation date",
      ],
      coverageCountries: ["GB"],
      integrationStatus: "simulated",
      baseOperationalStatus: "simulated",
      enabled: true,
      capabilities: [
        "Company profile evidence (seeded demo observations)",
        "Registry status attribution",
      ],
      authenticationState:
        "Simulated — API key required in production; no credential is stored in demo state",
      lastConnectionCheckAt: null,
      recordsRetrieved: 1,
      requestCount: 2,
      failedRequests: 0,
      lastSuccessAt: daysAgo(2, 10),
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(1, 9),
      provenanceKind: "external",
      confidence: "high",
      duplicateIndicators: [],
      qualityWarnings: [
        "Seeded demo observations only; no live API connectivity exists in this frontend build.",
        "Licensing/commercial-use terms require sign-off before automated commercial discovery per backend discovery docs.",
      ],
      restrictions: [
        "Official API key required in production.",
        "Documented rate limit: 600 requests per five minutes.",
        "Pending legal/commercial approval per backend discovery documentation.",
      ],
      recordsHref: "/people-discovery",
      notes: [],
      activity: [
        {
          id: "src-companies-house-act-1",
          timestamp: daysAgo(2, 10),
          type: "retrieval",
          status: "success",
          summary: "Retrieved 1 seeded demo company observation (UK Companies House API).",
        },
        {
          id: "src-companies-house-act-2",
          timestamp: daysAgo(10, 11),
          type: "retrieval",
          status: "success",
          summary: "Demo observation verified against seeded company record.",
        },
      ],
    },
    {
      id: "src-licensed-b2b",
      name: "EuroB2B Licensed Intelligence",
      provider: "EuroB2B (demo licensed feed)",
      category: "Company intelligence",
      sourceType: "licensed_provider",
      description:
        "Seeded demo licensed B2B contact/company intelligence feed used by demo observations. Commercial licence and provider integration are not verified in this frontend build.",
      informationSupplied: [
        "Contact job title",
        "Company profile",
        "Professional contact attributes",
      ],
      coverageCountries: ["EU"],
      integrationStatus: "simulated",
      baseOperationalStatus: "simulated",
      enabled: true,
      capabilities: [
        "Contact enrichment evidence (seeded demo observations)",
        "Company profile attributes",
      ],
      authenticationState:
        "Simulated — provider entitlement not verified; no credential is stored in demo state",
      lastConnectionCheckAt: null,
      recordsRetrieved: 1,
      requestCount: 3,
      failedRequests: 1,
      lastSuccessAt: daysAgo(1, 9),
      lastErrorAt: daysAgo(6, 14),
      lastError: "Simulated provider quota warning (demo).",
      lastUpdatedAt: daysAgo(1, 9),
      provenanceKind: "external",
      confidence: "high",
      duplicateIndicators: [],
      qualityWarnings: [
        "Simulated licensed provider; no live entitlement or licence verification exists.",
        "Contact discovery does not equal email verification or permission to send outreach.",
      ],
      restrictions: [
        "Commercial licence terms are unverified in this demo.",
        "Contact discovery must not be treated as outreach consent.",
      ],
      recordsHref: "/contact-intelligence",
      notes: [],
      activity: [
        {
          id: "src-licensed-b2b-act-1",
          timestamp: daysAgo(1, 9),
          type: "retrieval",
          status: "success",
          summary: "Retrieved 1 seeded demo contact observation (EuroB2B Licensed Intelligence).",
        },
        {
          id: "src-licensed-b2b-act-2",
          timestamp: daysAgo(6, 14),
          type: "error",
          status: "failed",
          summary: "Simulated provider quota warning during demo enrichment.",
          safeError: "Demo quota warning — no live provider request occurred.",
        },
      ],
    },
    {
      id: "src-us-corporate-filings",
      name: "US Corporate Filings Feed",
      provider: "US Corporate Filings Feed",
      category: "Business registries",
      sourceType: "approved_public_directory",
      description:
        "Legacy demo directory source for US corporate filings metadata. No live connector is configured; degraded status reflects simulated rate-limit throttling carried from legacy Admin demo data.",
      informationSupplied: [
        "Corporate filing metadata",
        "Legal entity names",
        "Registration status",
      ],
      coverageCountries: ["US"],
      integrationStatus: "not_connected",
      baseOperationalStatus: "degraded",
      enabled: true,
      capabilities: ["Directory metadata (legacy demo only)"],
      authenticationState: "Not configured — no credential is stored",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 4,
      lastSuccessAt: null,
      lastErrorAt: daysAgo(1, 12),
      lastError: "Simulated rate-limit throttling active; no live feed connection.",
      lastUpdatedAt: daysAgo(1, 12),
      provenanceKind: "external",
      confidence: "unknown",
      duplicateIndicators: [],
      qualityWarnings: [
        "Degraded legacy demo source; no live provider connection exists.",
        "Freshness is illustrative and not live.",
      ],
      restrictions: [
        "No live connector or provider agreement exists in this frontend demo.",
      ],
      recordsHref: "/people-discovery",
      notes: [],
      activity: [
        {
          id: "src-us-corporate-filings-act-1",
          timestamp: daysAgo(1, 12),
          type: "error",
          status: "failed",
          summary: "Simulated rate-limit throttling blocked demo feed retrieval.",
          safeError: "Demo rate-limit throttling — no live provider request occurred.",
        },
      ],
    },
    {
      id: "src-gleif",
      name: "GLEIF LEI Records",
      provider: "GLEIF",
      category: "Business registries",
      sourceType: "official_api",
      description:
        "Official GLEIF LEI Records API documented as the approved company/legal-entity discovery source in backend docs. Not connected in this frontend demo; no live API call is made.",
      informationSupplied: [
        "Legal entity name",
        "LEI",
        "Legal and headquarters address",
        "Jurisdiction and country",
        "Registration authority and status",
        "Legal form code",
      ],
      coverageCountries: ["Global LEI records"],
      integrationStatus: "not_connected",
      baseOperationalStatus: "not_connected",
      enabled: true,
      capabilities: [
        "Company/legal-entity search (documented)",
        "Exact record retrieval (documented)",
      ],
      authenticationState:
        "Not connected in frontend demo — no credential required by documented API",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(3, 9),
      provenanceKind: "external",
      confidence: "unknown",
      duplicateIndicators: [],
      qualityWarnings: [
        "Backend connector exists per docs; not connected in this frontend demo.",
        "GLEIF does not provide contacts, emails, phones or buying intent.",
      ],
      restrictions: [
        "CC0 1.0 Universal data terms per backend docs.",
        "Documented rate limit: 60 requests per minute.",
      ],
      recordsHref: "/people-discovery",
      notes: [],
      activity: [],
    },
    {
      id: "src-pdl",
      name: "People Data Labs (PDL)",
      provider: "People Data Labs",
      category: "Contact discovery",
      sourceType: "licensed_provider",
      description:
        "People discovery provider connector implemented in backend docs but pending commercial/legal approval and not connected in this frontend demo. Contact discovery is not email verification or outreach permission.",
      informationSupplied: [
        "Professional profile",
        "Job title and seniority",
        "Current company",
        "Work email and phone where licensed",
      ],
      coverageCountries: ["Provider coverage subject to plan and approval"],
      integrationStatus: "not_connected",
      baseOperationalStatus: "not_connected",
      enabled: true,
      capabilities: [
        "Person search (documented)",
        "Company-scoped people search (documented)",
      ],
      authenticationState:
        "Not connected in frontend demo — API key must remain server-side in production",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(4, 9),
      provenanceKind: "external",
      confidence: "unknown",
      duplicateIndicators: [],
      qualityWarnings: [
        "Pending commercial and legal approval per backend docs.",
        "Provider email metadata is not Clientol verification; contact discovery does not grant outreach consent.",
      ],
      restrictions: [
        "Server-side API key only in production.",
        "Provider credits and documented default rate limit (10 requests/minute) apply.",
      ],
      recordsHref: "/contact-intelligence",
      notes: [],
      activity: [],
    },
    {
      id: "src-us-sec-edgar",
      name: "US SEC EDGAR",
      provider: "U.S. Securities and Exchange Commission",
      category: "Business registries",
      sourceType: "official_api",
      description:
        "Public SEC filing data investigated in backend docs; pending review and not connected in this frontend demo.",
      informationSupplied: [
        "SEC filer identity",
        "Filing metadata",
        "Legal entity names",
      ],
      coverageCountries: ["US SEC filers"],
      integrationStatus: "not_connected",
      baseOperationalStatus: "not_connected",
      enabled: true,
      capabilities: ["Company filing lookup (documented, not connected)"],
      authenticationState:
        "Not connected in frontend demo — descriptive User-Agent required in production",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(5, 9),
      provenanceKind: "external",
      confidence: "unknown",
      duplicateIndicators: [],
      qualityWarnings: [
        "Pending review per backend discovery docs; no connector is connected in this demo.",
      ],
      restrictions: [
        "Fair-access limit: 10 requests/second; descriptive User-Agent required per docs.",
      ],
      recordsHref: "/people-discovery",
      notes: [],
      activity: [],
    },
    {
      id: "src-customer-import",
      name: "Customer File Import",
      provider: "Workspace-supplied import",
      category: "Customer-provided data",
      sourceType: "customer_import",
      description:
        "Customer-supplied organisation/contact imports represented in the demo data model. No external provider is involved; imported records still require verification.",
      informationSupplied: [
        "Imported organisation and contact fields",
        "Customer-provided identifiers",
      ],
      coverageCountries: ["Workspace-defined"],
      integrationStatus: "simulated",
      baseOperationalStatus: "simulated",
      enabled: true,
      capabilities: ["Customer-provided import evidence"],
      authenticationState: "Workspace-supplied data — no provider credential",
      lastConnectionCheckAt: null,
      recordsRetrieved: 1,
      requestCount: 1,
      failedRequests: 0,
      lastSuccessAt: daysAgo(9, 11),
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(9, 11),
      provenanceKind: "customer_provided",
      confidence: "medium",
      duplicateIndicators: [],
      qualityWarnings: [
        "Customer-provided data requires verification before outreach.",
        "Demo import record only; no upload integration is connected.",
      ],
      restrictions: [
        "Customer is responsible for lawful basis and accuracy; not verified by Clientol.",
      ],
      recordsHref: "/contact-intelligence",
      notes: [],
      activity: [
        {
          id: "src-customer-import-act-1",
          timestamp: daysAgo(9, 11),
          type: "retrieval",
          status: "success",
          summary: "Demo customer import record represented in provenance data.",
        },
      ],
    },
    {
      id: "src-manual-entry",
      name: "Manual Entry",
      provider: "Workspace user entry",
      category: "Customer-provided data",
      sourceType: "manual",
      description:
        "Manual organisation/contact entry in the customer workspace demo model. No provider integration exists.",
      informationSupplied: ["Manually entered organisation and contact fields"],
      coverageCountries: ["Workspace-defined"],
      integrationStatus: "simulated",
      baseOperationalStatus: "simulated",
      enabled: true,
      capabilities: ["Manual workspace entry evidence"],
      authenticationState: "Workspace user entry — no provider credential",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: daysAgo(12, 9),
      provenanceKind: "manual",
      confidence: "medium",
      duplicateIndicators: [],
      qualityWarnings: [
        "Manual data requires verification before outreach.",
      ],
      restrictions: ["No automated provider verification is implied."],
      recordsHref: "/contact-intelligence",
      notes: [],
      activity: [],
    },
  ];
}

export function createInitialOperationalEvents(): PlatformOperationalEvent[] {
  return [
    {
      id: "ops-evt-001",
      type: "sender_connection",
      severity: "high",
      status: "open",
      timestamp: hoursAgo(26),
      workspaceId: "ws-demo-northstar-001",
      campaignId: null,
      senderAccountId: "snd-demo-001",
      summary: "Simulated sender domain warmup warning",
      safeError:
        "Demo-only warmup warning: bounce threshold watch. No live provider health check exists.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
    },
    {
      id: "ops-evt-002",
      type: "campaign_execution",
      severity: "medium",
      status: "open",
      timestamp: daysAgo(1, 11),
      workspaceId: "ws-demo-northstar-001",
      campaignId: "cmp-demo-002",
      senderAccountId: "snd-demo-001",
      summary: "Simulated campaign execution blocked while awaiting approval",
      safeError:
        "Campaign is in review and has no execution approval; no email was sent.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
    },
    {
      id: "ops-evt-003",
      type: "reply_retrieval",
      severity: "medium",
      status: "reviewed",
      timestamp: daysAgo(2, 14),
      workspaceId: "ws-demo-northstar-001",
      campaignId: "cmp-demo-001",
      senderAccountId: "snd-demo-001",
      summary: "Simulated IMAP reply retrieval timeout",
      safeError:
        "Demo-only retrieval timeout; messages remain available in demo conversations.",
      notes: [],
      reviewedAt: daysAgo(2, 16),
      reviewedBy: "elena.vance@clientol.io",
    },
    {
      id: "ops-evt-004",
      type: "rate_limit",
      severity: "low",
      status: "open",
      timestamp: daysAgo(3, 10),
      workspaceId: "ws-demo-northstar-001",
      campaignId: null,
      senderAccountId: null,
      summary: "Simulated enrichment provider rate-limit backoff",
      safeError:
        "Demo rate-limit notice; no live provider request occurred.",
      notes: [],
      reviewedAt: null,
      reviewedBy: null,
    },
    {
      id: "ops-evt-005",
      type: "sender_connection",
      severity: "high",
      status: "reviewed",
      timestamp: daysAgo(4, 15),
      workspaceId: "ws-adm-03",
      campaignId: null,
      senderAccountId: null,
      summary: "Simulated sender connection failure for Beacon Growth Partners",
      safeError:
        "Demo authentication failure record; no live SMTP connection was attempted.",
      notes: [],
      reviewedAt: daysAgo(4, 17),
      reviewedBy: "elena.vance@clientol.io",
    },
  ];
}
