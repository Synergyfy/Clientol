import { useSyncExternalStore } from "react";

import { ApiClient, ApiError, type ApiResponse } from "@/lib/api";
import type { MeResponse, WorkspaceRole, WorkspaceSummary } from "@/lib/api-types";
import type { IcpAssessment } from "@/lib/assessment-types";
import type { BusinessProfile, ICP, Service } from "@/lib/business-types";
import type {
  Conversation,
  ConversationAuditEvent,
  ConversationMessage,
  ReplyClassification,
} from "@/lib/conversation-types";
import type {
  DiscoveryCompanyResult,
  DiscoveryContactDetails,
  DiscoveryContactUnlockResponse,
  DiscoveryConversionResponse,
  DiscoverySearchResponse,
  DiscoverySourceState,
} from "@/lib/discovery-types";
import type {
  Contact,
  Lead,
  Organisation,
  SourceObservation,
} from "@/lib/intelligence-types";
import type { MailboxAccount } from "@/lib/mailbox-types";
import type {
  CampaignExecution,
  DeliveryAttempt,
  DeliverySettings,
} from "@/lib/delivery-types";
import type {
  Opportunity,
  OpportunityHistoryEvent,
  OpportunityStage,
} from "@/lib/opportunity-types";
import type {
  CampaignApproval,
  CampaignDetail,
  CampaignRecipient,
  FollowUpSequence,
  MessageDraft,
} from "@/lib/outreach-types";
import type {
  PredictiveModelVersion,
  ProspectFeatureSnapshot,
  ProspectPrediction,
} from "@/lib/prediction-types";
import type { SenderAccount } from "@/lib/sender-account-types";
import type {
  Workflow,
  WorkflowExecution,
  WorkflowPlanProposal,
  WorkflowTemplate,
} from "@/lib/workflow-types";
import permissionContract from "../../../shared/permission-contract.json";
import type { DemoAccount } from "./demo-accounts";
import {
  createInitialPlatformAdminState,
  type PlatformAdminState,
  type PlatformAccountStatus,
  type PlatformUserRecord,
} from "./platform-admin-data";
import {
  mergeAdminProfile,
  mergePlatformSettings,
} from "./platform-a7-data";
import {
  DEMO_DISCOVERY_PROSPECTS,
  DEMO_DISCOVERY_SOURCE_ID,
  DEMO_DISCOVERY_SOURCE_NAME,
  DEMO_DISCOVERY_UNLOCK_COST,
  demoProspectToContact,
  demoProspectToOrganisation,
} from "./platform-u2-data";
import { mapSupportStatusToLegacyTicket } from "./platform-a5-data";
import {
  DEMO_BUSINESS_PROFILE,
  DEMO_CAMPAIGN_RECIPIENTS,
  DEMO_CAMPAIGNS,
  DEMO_CONTACTS,
  DEMO_CONVERSATION_MESSAGES,
  DEMO_CONVERSATIONS,
  DEMO_FEATURE_SNAPSHOTS,
  DEMO_FOLLOW_UP_SEQUENCES,
  DEMO_ICPS,
  DEMO_LEADS,
  DEMO_MAILBOX_ACCOUNTS,
  DEMO_MESSAGE_DRAFTS,
  DEMO_MODEL_VERSIONS,
  DEMO_OPPORTUNITIES,
  DEMO_OPPORTUNITY_HISTORY,
  DEMO_ORGANISATIONS,
  DEMO_PREDICTIONS,
  DEMO_REPLY_CLASSIFICATIONS,
  DEMO_SENDER_ACCOUNTS,
  DEMO_SERVICES,
  DEMO_SOURCE_OBSERVATIONS,
  DEMO_WORKFLOW_EXECUTIONS,
  DEMO_WORKFLOW_PLANS,
  DEMO_WORKFLOW_TEMPLATES,
  DEMO_WORKFLOWS,
  DEMO_WORKSPACES,
} from "./demo-data";

const DEMO_STATE_STORAGE_KEY = "clientol_demo_state_v1";

export interface DemoStoreState {
  workspaces: WorkspaceSummary[];
  businessProfile: BusinessProfile;
  services: Service[];
  icps: ICP[];
  organisations: Organisation[];
  contacts: Contact[];
  leads: Lead[];
  observations: SourceObservation[];
  modelVersions: PredictiveModelVersion[];
  featureSnapshots: Record<string, ProspectFeatureSnapshot>;
  predictions: Record<string, ProspectPrediction>;
  senderAccounts: SenderAccount[];
  mailboxAccounts: MailboxAccount[];
  campaigns: CampaignDetail[];
  campaignRecipients: Record<string, CampaignRecipient[]>;
  messageDrafts: Record<string, MessageDraft[]>;
  followUpSequences: Record<string, FollowUpSequence>;
  conversations: Conversation[];
  conversationMessages: Record<string, ConversationMessage[]>;
  conversationAudit: Record<string, ConversationAuditEvent[]>;
  replyClassifications: Record<string, ReplyClassification[]>;
  opportunities: Opportunity[];
  opportunityHistory: Record<string, OpportunityHistoryEvent[]>;
  workflowTemplates: WorkflowTemplate[];
  workflows: Workflow[];
  workflowPlans: WorkflowPlanProposal[];
  workflowExecutions: Record<string, WorkflowExecution[]>;
  deliverySettings: DeliverySettings;
  /** Demo-only unlocked discovery contacts keyed by source_record_id. */
  discoveryUnlocks: Record<string, DiscoveryContactDetails>;
  platformAdmin: PlatformAdminState;
}

function createInitialState(): DemoStoreState {
  return structuredClone({
    workspaces: DEMO_WORKSPACES,
    businessProfile: DEMO_BUSINESS_PROFILE,
    services: DEMO_SERVICES,
    icps: DEMO_ICPS,
    organisations: DEMO_ORGANISATIONS,
    contacts: DEMO_CONTACTS,
    leads: DEMO_LEADS,
    observations: DEMO_SOURCE_OBSERVATIONS,
    modelVersions: DEMO_MODEL_VERSIONS,
    featureSnapshots: DEMO_FEATURE_SNAPSHOTS,
    predictions: DEMO_PREDICTIONS,
    senderAccounts: DEMO_SENDER_ACCOUNTS,
    mailboxAccounts: DEMO_MAILBOX_ACCOUNTS,
    campaigns: DEMO_CAMPAIGNS,
    campaignRecipients: DEMO_CAMPAIGN_RECIPIENTS,
    messageDrafts: DEMO_MESSAGE_DRAFTS,
    followUpSequences: DEMO_FOLLOW_UP_SEQUENCES,
    conversations: DEMO_CONVERSATIONS,
    conversationMessages: DEMO_CONVERSATION_MESSAGES,
    conversationAudit: {},
    replyClassifications: DEMO_REPLY_CLASSIFICATIONS,
    opportunities: DEMO_OPPORTUNITIES,
    opportunityHistory: DEMO_OPPORTUNITY_HISTORY,
    workflowTemplates: DEMO_WORKFLOW_TEMPLATES,
    workflows: DEMO_WORKFLOWS,
    workflowPlans: DEMO_WORKFLOW_PLANS,
    workflowExecutions: DEMO_WORKFLOW_EXECUTIONS,
    deliverySettings: {
      id: "ds-demo-001",
      workspace_id: DEMO_WORKSPACES[0].id,
      emergency_stop: false,
      max_per_sender_per_hour: 25,
      max_per_campaign_per_hour: 50,
      quiet_hours_start: 20,
      quiet_hours_end: 8,
      quiet_hours_timezone: "Europe/London",
      created_at: "2026-01-12T09:00:00Z",
      updated_at: "2026-03-01T10:00:00Z",
    },
    discoveryUnlocks: {},
    platformAdmin: createInitialPlatformAdminState(),
  });
}

let memoryState: DemoStoreState | null = null;
let lastStoredRaw: string | null = null;
const demoStoreListeners = new Set<() => void>();
const SERVER_DEMO_STATE = createInitialState();

function loadDemoState(): DemoStoreState {
  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(DEMO_STATE_STORAGE_KEY);
      if (raw) {
        if (raw === lastStoredRaw && memoryState) return memoryState;
        const parsed = JSON.parse(raw) as Partial<DemoStoreState>;
        const storedAdmin = parsed.platformAdmin;
        const hasCurrentAdminShape = Boolean(
          storedAdmin?.users?.length &&
            storedAdmin.users.every(
              (user) =>
                typeof user.workspaceId === "string" &&
                typeof user.subscriptionId === "string" &&
                Array.isArray(user.workspaceNotes) &&
                Array.isArray(user.subscriptionNotes)
            )
        );
        const baseAdmin = createInitialPlatformAdminState();
        const hasStoredSupport = Array.isArray(storedAdmin?.supportRequests);
        if (hasCurrentAdminShape && storedAdmin && !hasStoredSupport) {
          // Older A2-A4 sessions receive the A5 support ticket seed while
          // keeping existing user/subscription/credit changes.
          storedAdmin.users.forEach((user) => {
            user.supportTickets = baseAdmin.supportRequests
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
        }
        const hasStoredAnnouncements = Array.isArray(
          storedAdmin?.announcements
        );
        if (hasCurrentAdminShape && storedAdmin && !hasStoredAnnouncements) {
          const seedAnnouncement = baseAdmin.announcements.find(
            (announcement) => announcement.id === "ANN-001"
          );
          if (seedAnnouncement) {
            storedAdmin.users.forEach((user) => {
              if (
                !user.notifications.some(
                  (notification) =>
                    notification.announcementId === seedAnnouncement.id
                )
              ) {
                user.notifications.push({
                  id: `${user.id}-ann-001`,
                  createdAt:
                    seedAnnouncement.publishedAt ??
                    seedAnnouncement.createdAt,
                  subject: seedAnnouncement.title,
                  message: `${seedAnnouncement.summary}\n\n${seedAnnouncement.message}`,
                  source: "admin",
                  read: false,
                  announcementId: seedAnnouncement.id,
                  category: seedAnnouncement.category,
                });
              }
            });
          }
        }
        memoryState = {
          ...createInitialState(),
          ...parsed,
          conversationAudit: parsed.conversationAudit ?? {},
          discoveryUnlocks: parsed.discoveryUnlocks ?? {},
          // Sessions created before Batch A2 lack workspace/subscription fields;
          // reseed the admin slice instead of rendering partial records. Older
          // A2/A3/A4 sessions are merged with newer Admin defaults.
          platformAdmin:
            hasCurrentAdminShape && storedAdmin
              ? {
                  ...baseAdmin,
                  ...storedAdmin,
                  dataSources: storedAdmin.dataSources ?? baseAdmin.dataSources,
                  operationalEvents:
                    storedAdmin.operationalEvents ?? baseAdmin.operationalEvents,
                  auditLog: storedAdmin.auditLog ?? baseAdmin.auditLog,
                  campaignNotes: storedAdmin.campaignNotes ?? {},
                  senderNotes: storedAdmin.senderNotes ?? {},
                  senderReviews: storedAdmin.senderReviews ?? {},
                  workflowNotes: storedAdmin.workflowNotes ?? {},
                  supportRequests:
                    storedAdmin.supportRequests ?? baseAdmin.supportRequests,
                  automationIssues:
                    storedAdmin.automationIssues ?? baseAdmin.automationIssues,
                  announcements:
                    storedAdmin.announcements ?? baseAdmin.announcements,
                  securityEvents:
                    storedAdmin.securityEvents ?? baseAdmin.securityEvents,
                  settings: mergePlatformSettings(
                    storedAdmin.settings,
                    baseAdmin.settings
                  ),
                  adminProfile: mergeAdminProfile(
                    storedAdmin.adminProfile,
                    baseAdmin.adminProfile
                  ),
                }
              : baseAdmin,
        };
        lastStoredRaw = raw;
        return memoryState;
      }
    } catch {
      // Fallback to memory state
    }
  }
  if (!memoryState) {
    memoryState = createInitialState();
    saveDemoState(memoryState);
  }
  return memoryState;
}

function notifyDemoStore(): void {
  demoStoreListeners.forEach((listener) => listener());
}

function saveDemoState(state: DemoStoreState): void {
  memoryState = state;
  if (typeof window !== "undefined") {
    try {
      const raw = JSON.stringify(state);
      window.sessionStorage.setItem(DEMO_STATE_STORAGE_KEY, raw);
      lastStoredRaw = raw;
    } catch {
      // Ignore storage quota issues
    }
  }
  notifyDemoStore();
}

export function subscribeDemoStore(listener: () => void): () => void {
  demoStoreListeners.add(listener);
  return () => demoStoreListeners.delete(listener);
}

export function getDemoStoreSnapshot(): DemoStoreState {
  return loadDemoState();
}

export function useDemoStore(): DemoStoreState {
  return useSyncExternalStore(
    subscribeDemoStore,
    getDemoStoreSnapshot,
    () => SERVER_DEMO_STATE
  );
}

export function refreshDemoStore(): DemoStoreState {
  const state = loadDemoState();
  notifyDemoStore();
  return state;
}

export function resetDemoState(): void {
  const fresh = createInitialState();
  saveDemoState(fresh);
}

export function getPlatformAdminState(): PlatformAdminState {
  return loadDemoState().platformAdmin;
}

export function updatePlatformAdminState(
  mutate: (state: PlatformAdminState) => void
): PlatformAdminState {
  const current = loadDemoState();
  const next = structuredClone(current);
  mutate(next.platformAdmin);
  saveDemoState(next);
  return next.platformAdmin;
}

/**
 * Atomically mutates the shared demo store, including platform-admin records and
 * the customer-facing demo state, so both identities stay consistent.
 */
export function mutateDemoState(mutate: (state: DemoStoreState) => void): void {
  const current = loadDemoState();
  const next = structuredClone(current);
  mutate(next);
  saveDemoState(next);
}

/** Safely pauses in-flight demo jobs when a workspace loses full access. */
export function pauseWorkspaceJobs(state: DemoStoreState): void {
  Object.values(state.workflowExecutions).forEach((executions) => {
    executions.forEach((execution) => {
      if (execution.status === "pending" || execution.status === "running") {
        execution.status = "paused";
        execution.failure_reason =
          "Paused by administrator workspace action (demo)";
      }
    });
  });
  state.campaigns.forEach((campaign) => {
    if (campaign.status === "active" || campaign.status === "scheduled") {
      campaign.status = "paused";
    }
  });
}

export function getPlatformUserForAccount(
  account: DemoAccount
): PlatformUserRecord | undefined {
  const users = loadDemoState().platformAdmin.users;
  return users.find((user) => user.demoAccountId === account.id);
}

export function resolveCustomerAccountStatus(
  user: PlatformUserRecord | undefined
): PlatformAccountStatus {
  if (!user) return "active";
  if (user.accountStatus === "suspended") return "suspended";
  if (user.restriction?.active) return "restricted";
  return user.accountStatus;
}

const contractRoles = (
  permissionContract as { roles: Record<WorkspaceRole, string[]> }
).roles;

function assertPermission(role: WorkspaceRole, permission: string): void {
  const allowed = contractRoles[role] ?? [];
  if (!allowed.includes(permission)) {
    throw new ApiError(
      403,
      `Demo role '${role}' does not have '${permission}' permission.`,
      "forbidden"
    );
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(prefix: string): string {
  return `${prefix}-demo-${Math.random().toString(36).slice(2, 10)}`;
}

interface DemoDiscoveryCandidate {
  id: string;
  name: string;
  trading_name: string | null;
  website_url: string | null;
  description: string | null;
  industry: string | null;
  sub_industry: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  address: string | null;
  company_size_range: string | null;
  organisation_type: Organisation["organisation_type"];
  registration_authority: string | null;
  registration_number: string | null;
  registration_jurisdiction: string | null;
  registration_status: string | null;
  legal_form: string | null;
  lei: string | null;
  existing_lead_id: string | null;
  contact_available: boolean;
  source_updated_at: string | null;
}

function normalizedName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function demoDiscoveryCandidates(state: DemoStoreState): DemoDiscoveryCandidate[] {
  const existingNames = new Set(
    state.organisations.map((organisation) => normalizedName(organisation.name))
  );
  const existingIds = new Set(state.organisations.map((organisation) => organisation.id));

  const fromOrganisations: DemoDiscoveryCandidate[] = state.organisations
    .filter((organisation) => !organisation.archived_at)
    .map((organisation) => {
      const existingLead = state.leads.find(
        (lead) =>
          lead.organisation_id === organisation.id && !lead.archived_at
      );
      const contactAvailable =
        state.contacts.some(
          (contact) =>
            contact.current_employment?.organisation_id === organisation.id &&
            !contact.archived_at
        ) ||
        DEMO_DISCOVERY_PROSPECTS.some(
          (prospect) => prospect.id === organisation.id
        );
      return {
        id: organisation.id,
        name: organisation.name,
        trading_name: organisation.trading_name,
        website_url: organisation.website_url,
        description: organisation.description,
        industry: organisation.industry,
        sub_industry: organisation.sub_industry,
        country: organisation.country,
        region: organisation.region,
        city: organisation.city,
        address: organisation.address,
        company_size_range: organisation.company_size_range,
        organisation_type: organisation.organisation_type,
        registration_authority: organisation.registration_authority,
        registration_number: organisation.registration_number,
        registration_jurisdiction: organisation.registration_jurisdiction,
        registration_status: organisation.registration_status,
        legal_form: organisation.legal_form,
        lei: organisation.lei,
        existing_lead_id: existingLead?.id ?? null,
        contact_available: contactAvailable,
        source_updated_at: organisation.last_observed_at ?? organisation.updated_at,
      };
    });

  const fromProspects: DemoDiscoveryCandidate[] = DEMO_DISCOVERY_PROSPECTS.filter(
    (prospect) =>
      !existingIds.has(prospect.id) && !existingNames.has(normalizedName(prospect.name))
  ).map((prospect) => ({
    id: prospect.id,
    name: prospect.name,
    trading_name: prospect.trading_name,
    website_url: prospect.website_url,
    description: prospect.description,
    industry: prospect.industry,
    sub_industry: prospect.sub_industry,
    country: prospect.country,
    region: prospect.region,
    city: prospect.city,
    address: prospect.address,
    company_size_range: prospect.company_size_range,
    organisation_type: prospect.organisation_type,
    registration_authority: prospect.registration_authority,
    registration_number: prospect.registration_number,
    registration_jurisdiction: prospect.registration_jurisdiction,
    registration_status: prospect.registration_status,
    legal_form: prospect.legal_form,
    lei: prospect.lei,
    existing_lead_id: null,
    contact_available: true,
    source_updated_at: null,
  }));

  return [...fromOrganisations, ...fromProspects];
}

function buildDemoDiscoveryAssessment(
  icp: ICP | null,
  candidate: DemoDiscoveryCandidate,
  existingLeadId: string | null
): IcpAssessment {
  const criteria: IcpAssessment["criteria"] = [];
  const addCriterion = (
    key: string,
    label: string,
    expected: string,
    observed: string | null,
    matches: boolean
  ) => {
    criteria.push({
      key,
      label,
      expected,
      observed,
      status: matches ? "match" : "mismatch",
      evidence: null,
      evidence_backed: false,
      explanation: matches
        ? `Simulated demo match for ${label.toLowerCase()}.`
        : `Simulated demo mismatch for ${label.toLowerCase()}.`,
    });
  };

  if (icp) {
    if (icp.target_industries.length > 0) {
      const industry = (candidate.industry ?? "").toLowerCase();
      addCriterion(
        "industry",
        "Industry",
        icp.target_industries.join(", "),
        candidate.industry,
        icp.target_industries.some((target) =>
          industry.includes(target.toLowerCase())
        )
      );
    }
    if (icp.target_countries.length > 0) {
      const country = (candidate.country ?? "").toUpperCase();
      addCriterion(
        "country",
        "Country",
        icp.target_countries.join(", "),
        candidate.country,
        icp.target_countries.some((target) => target.toUpperCase() === country)
      );
    }
    if (icp.company_size_ranges.length > 0) {
      addCriterion(
        "company_size",
        "Company size",
        icp.company_size_ranges.join(", "),
        candidate.company_size_range,
        icp.company_size_ranges.includes(candidate.company_size_range ?? "")
      );
    }
    if (icp.company_types.length > 0) {
      const type = (candidate.organisation_type ?? "").toLowerCase();
      addCriterion(
        "company_type",
        "Business type",
        icp.company_types.join(", "),
        candidate.organisation_type,
        icp.company_types.some((target) => target.toLowerCase() === type)
      );
    }
  }

  const matchedCount = criteria.filter((item) => item.status === "match").length;
  const mismatchedCount = criteria.filter((item) => item.status === "mismatch").length;
  const unknownCount = criteria.filter((item) => item.status === "unknown").length;
  const fit: IcpAssessment["icp_fit"] = !icp
    ? "not_configured"
    : mismatchedCount > 0
      ? "mismatch"
      : matchedCount > 0
        ? "limited_match"
        : "insufficient_evidence";
  const recommendation: IcpAssessment["recommendation"] = existingLeadId
    ? "already_lead"
    : !icp
      ? "configure_icp"
      : mismatchedCount > 0
        ? "review_mismatch"
        : matchedCount > 0
          ? "verify_operational_location"
          : "collect_more_evidence";

  return {
    icp_id: icp?.id ?? null,
    icp_name: icp?.name ?? null,
    criteria,
    matched_count: matchedCount,
    mismatched_count: mismatchedCount,
    unknown_count: unknownCount,
    unsupported_count: 0,
    icp_fit: fit,
    identity_confidence: "high",
    identity_basis: "Simulated demo discovery record",
    evidence_completeness: "partial",
    evidence_basis: "Simulated demo preview fields",
    source_freshness: "current",
    source_freshness_basis: "Clientol demo business database",
    buying_intent: "unknown",
    buying_intent_reason: "Not supplied by the demo discovery preview.",
    recommendation,
    recommendation_reason: existingLeadId
      ? "An active workspace lead already exists for this business."
      : "Demo assessment based on saved Ideal Clients preferences.",
    summary: icp
      ? `Matched ${matchedCount} of ${criteria.length} Ideal Clients preference${
          criteria.length === 1 ? "" : "s"
        } (simulated demo assessment).`
      : "No Ideal Clients profile configured.",
    assessed_at: nowIso(),
  };
}

function demoDiscoveryContactFor(
  state: DemoStoreState,
  sourceRecordId: string
): DiscoveryContactDetails | null {
  const prospect = DEMO_DISCOVERY_PROSPECTS.find(
    (item) => item.id === sourceRecordId
  );
  if (prospect) {
    return {
      full_name: prospect.contact.full_name,
      job_title: prospect.contact.job_title,
      email: prospect.contact.email,
      phone: prospect.contact.phone,
    };
  }
  const contact = state.contacts.find(
    (item) =>
      item.current_employment?.organisation_id === sourceRecordId &&
      !item.archived_at
  );
  if (!contact) return null;
  return {
    full_name: contact.full_name,
    job_title: contact.job_title ?? contact.title,
    email: contact.email,
    phone: contact.phone,
  };
}

function buildDemoDiscoveryResult(
  state: DemoStoreState,
  icp: ICP | null,
  candidate: DemoDiscoveryCandidate
): DiscoveryCompanyResult {
  const assessment = buildDemoDiscoveryAssessment(
    icp,
    candidate,
    candidate.existing_lead_id
  );
  const unlockedContact = state.discoveryUnlocks?.[candidate.id] ?? null;
  return {
    source_id: DEMO_DISCOVERY_SOURCE_ID,
    source_name: DEMO_DISCOVERY_SOURCE_NAME,
    source_record_id: candidate.id,
    legal_name: candidate.name,
    trading_name: candidate.trading_name,
    country: candidate.country,
    region: candidate.region,
    city: candidate.city,
    address: candidate.address,
    jurisdiction: candidate.registration_jurisdiction,
    lei: candidate.lei,
    registration_authority: candidate.registration_authority,
    registration_number: candidate.registration_number,
    registration_status: candidate.registration_status,
    legal_form: candidate.legal_form,
    organisation_status: "active",
    legal_entity_status: "active",
    confidence: "simulated_demo",
    source_updated_at: candidate.source_updated_at,
    retrieved_at: nowIso(),
    source_url: null,
    attribution: "Clientol demo business database — seeded records, not live provider data",
    duplicates: [],
    duplicate: null,
    existing_lead_id: candidate.existing_lead_id,
    assessment,
    industry: candidate.industry,
    description: candidate.description,
    website_url: candidate.website_url,
    contact_available: candidate.contact_available,
    contact_unlocked: Boolean(unlockedContact),
    unlocked_contact: unlockedContact,
  };
}

function demoDiscoverySourceState(
  page: number,
  pageSize: number,
  resultCount: number,
  providerTotal: number,
  hasMore: boolean
): DiscoverySourceState {
  return {
    source_id: DEMO_DISCOVERY_SOURCE_ID,
    name: DEMO_DISCOVERY_SOURCE_NAME,
    connector_key: "demo_catalog",
    licence_status: "approved",
    operational_status: "active",
    eligible: true,
    message:
      "Clientol demo business database using seeded business records. No live provider call is made.",
    documentation_url: null,
    attribution: "Clientol demo business database — seeded records, not live provider data",
    result_count: resultCount,
    page,
    page_size: pageSize,
    provider_total: providerTotal,
    has_more: hasMore,
    error: null,
  };
}

const DEMO_EDITABLE_CAMPAIGN_STATUSES = new Set(["draft", "in_review", "approved"]);

function refreshDemoCampaignCounts(state: DemoStoreState, campaignId: string): void {
  const campaign = state.campaigns.find((item) => item.id === campaignId);
  if (!campaign) return;
  const recipients = state.campaignRecipients[campaignId] ?? [];
  const drafts = state.messageDrafts[campaignId] ?? [];
  campaign.recipient_count = recipients.length;
  campaign.approved_recipient_count = recipients.filter(
    (recipient) => recipient.status === "approved"
  ).length;
  campaign.pending_recipient_count = recipients.filter(
    (recipient) => recipient.status === "pending_review"
  ).length;
  campaign.excluded_recipient_count = recipients.filter(
    (recipient) => recipient.status === "excluded"
  ).length;
  campaign.message_draft_count = drafts.length;
}

function applyDemoCampaignMaterialChange(
  state: DemoStoreState,
  campaign: CampaignDetail,
  timestamp: string
): void {
  if (!DEMO_EDITABLE_CAMPAIGN_STATUSES.has(campaign.status)) {
    throw new ApiError(
      409,
      `Campaigns in status '${campaign.status}' cannot be edited.`,
      "campaign_state_conflict"
    );
  }
  if (campaign.latest_approval?.status === "approved") {
    campaign.latest_approval = {
      ...campaign.latest_approval,
      status: "invalidated",
      invalidated_at: timestamp,
    };
  }
  campaign.revision += 1;
  campaign.status = "draft";
  campaign.submitted_at = null;
  campaign.approved_at = null;
  campaign.updated_at = timestamp;
  refreshDemoCampaignCounts(state, campaign.id);
}

function demoCampaignHasExecution(
  state: DemoStoreState,
  campaign: CampaignDetail
): boolean {
  if (["active", "paused", "completed"].includes(campaign.status)) return true;
  if (campaign.status !== "cancelled") return false;
  return (state.campaignRecipients[campaign.id] ?? []).some((recipient) =>
    ["queued", "sent", "replied", "failed", "opted_out"].includes(
      recipient.status
    )
  );
}

function demoDeliveryAttemptsFor(
  state: DemoStoreState,
  campaignId: string
): DeliveryAttempt[] {
  const campaign = state.campaigns.find((item) => item.id === campaignId);
  if (!campaign || !demoCampaignHasExecution(state, campaign)) return [];
  const recipients = state.campaignRecipients[campaignId] ?? [];
  const attempts: DeliveryAttempt[] = [];
  for (const recipient of recipients) {
    let status: DeliveryAttempt["status"] | null = null;
    if (recipient.status === "queued") {
      status = campaign.status === "cancelled" ? "cancelled" : "pending";
    } else if (
      recipient.status === "sent" ||
      recipient.status === "replied" ||
      recipient.status === "opted_out"
    ) {
      status = "accepted";
    } else if (recipient.status === "failed") {
      status = "failed";
    }
    if (!status) continue;
    attempts.push({
      id: `att-${campaignId}-${recipient.id}`,
      workspace_id: recipient.workspace_id,
      campaign_id: campaignId,
      campaign_execution_id: `exec-${campaignId}`,
      campaign_recipient_id: recipient.id,
      campaign_revision: campaign.revision,
      sender_account_id: campaign.sender_account_id,
      idempotency_key: `demo:${campaignId}:${recipient.id}`,
      status,
      attempt_number: 1,
      started_at: status === "pending" ? null : recipient.updated_at,
      completed_at: status === "pending" ? null : recipient.updated_at,
      next_retry_at: null,
      response_category:
        status === "accepted"
          ? "smtp_accepted"
          : status === "failed"
            ? "smtp_failed"
            : null,
      smtp_message_id:
        status === "accepted"
          ? `<${recipient.id}@demo.clientol.local>`
          : null,
      message_id_header: `<${recipient.id}@demo.clientol.local>`,
      failure_category: status === "failed" ? "unknown" : null,
      failure_message:
        status === "failed"
          ? recipient.exclusion_reason ?? "Simulated delivery failure."
          : null,
      created_at: recipient.created_at,
      updated_at: recipient.updated_at,
      recipient_name: recipient.recipient_name,
      recipient_email: recipient.email,
    });
  }
  return attempts;
}

function demoCampaignExecutionFor(
  state: DemoStoreState,
  campaignId: string
): CampaignExecution | null {
  const campaign = state.campaigns.find((item) => item.id === campaignId);
  if (!campaign || !demoCampaignHasExecution(state, campaign)) return null;
  const recipients = state.campaignRecipients[campaignId] ?? [];
  const attempts = demoDeliveryAttemptsFor(state, campaignId);
  const count = (status: DeliveryAttempt["status"]) =>
    attempts.filter((attempt) => attempt.status === status).length;
  const pending =
    count("pending") + count("retry_scheduled") + count("sending");
  const accepted = count("accepted");
  const failed = count("failed");
  const uncertain = count("uncertain");
  const blockedAttempts = count("blocked");
  const status: CampaignExecution["status"] =
    campaign.status === "paused"
      ? "paused"
      : campaign.status === "completed"
        ? "completed"
        : campaign.status === "cancelled"
          ? "cancelled"
          : "active";
  return {
    id: `exec-${campaignId}`,
    workspace_id: campaign.workspace_id,
    campaign_id: campaignId,
    campaign_revision: campaign.revision,
    sender_account_id: campaign.sender_account_id,
    status,
    requested_at: campaign.approved_at ?? campaign.created_at,
    started_at: campaign.approved_at ?? campaign.created_at,
    completed_at: campaign.completed_at,
    paused_at: campaign.paused_at,
    cancelled_at: campaign.cancelled_at,
    actor_membership_id: null,
    recipient_count: recipients.filter((recipient) =>
      ["queued", "sent", "replied", "failed", "opted_out"].includes(
        recipient.status
      )
    ).length,
    pending_count: pending,
    accepted_count: accepted,
    failed_count: failed,
    blocked_count: blockedAttempts,
    uncertain_count: uncertain,
    failure_category: failed > 0 ? "unknown" : null,
    failure_message:
      failed > 0 ? `${failed} simulated delivery attempt(s) failed.` : null,
    created_at: campaign.created_at,
    updated_at: campaign.updated_at,
  };
}

function parsePath(rawPath: string): {
  pathname: string;
  query: URLSearchParams;
} {
  const normalized = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const [pathname, search = ""] = normalized.split("?");
  return {
    pathname: pathname.replace(/\/+$/, "") || "/",
    query: new URLSearchParams(search),
  };
}

export function createDemoApiClient(account: DemoAccount): ApiClient {
  const client = Object.create(ApiClient.prototype) as ApiClient;

  const handleRequest = async <T>(
    method: string,
    rawPath: string,
    body?: unknown
  ): Promise<ApiResponse<T>> => {
    const state = loadDemoState();
    const { pathname, query } = parsePath(rawPath);
    const headers = new Headers();
    const payload = (body ?? {}) as Record<string, unknown>;

    const ok = <R>(data: R, totalCount?: number): ApiResponse<T> => {
      if (typeof totalCount === "number") {
        headers.set("X-Total-Count", String(totalCount));
      }
      return { data: data as unknown as T, headers };
    };

    const platformUser = state.platformAdmin.users.find(
      (user) => user.demoAccountId === account.id
    );

    // Demo account-status enforcement. Reads remain available so existing records can be
    // reviewed, but new customer actions are blocked while suspended.
    if (
      platformUser?.accountStatus === "suspended" &&
      method !== "GET" &&
      account.id !== "super_admin"
    ) {
      throw new ApiError(
        403,
        "This demo account is suspended. Normal customer actions are disabled.",
        "account_suspended"
      );
    }
    if (
      (platformUser?.restriction?.active ||
        platformUser?.accountStatus === "restricted") &&
      method !== "GET" &&
      account.id !== "super_admin" &&
      (pathname.includes("/campaigns") || pathname.includes("/workflows"))
    ) {
      throw new ApiError(
        403,
        "An administrative restriction is pausing campaign and automation changes.",
        "account_restricted"
      );
    }

    // 1. Identity & Workspaces
    if (pathname === "/me" && method === "GET") {
      const me: MeResponse = {
        id: `demo-user-${account.id}`,
        email: account.email,
        display_name: account.displayName,
        status: platformUser?.accountStatus === "suspended" ? "suspended" : "active",
        created_at: platformUser?.registrationDate ?? "2026-01-12T09:00:00Z",
        last_login_at: platformUser?.activity[0]?.timestamp ?? nowIso(),
      };
      return ok(me);
    }

    if (pathname === "/workspaces" && method === "GET") {
      const scoped = state.workspaces.map((ws) => ({
        ...ws,
        role: account.role,
      }));
      return ok(scoped);
    }

    if (pathname === "/workspaces" && method === "POST") {
      assertPermission(account.role, "workspace:update");
      const name = String(payload.name ?? "Demo Workspace");
      const ws: WorkspaceSummary = {
        id: newId("ws"),
        name,
        slug: String(payload.slug ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-")),
        status: "active",
        role: account.role,
        created_at: nowIso(),
      };
      state.workspaces.push(ws);
      saveDemoState(state);
      return ok(ws);
    }

    // Workspace-scoped prefix: /workspaces/:workspaceId/...
    const wsMatch = pathname.match(/^\/workspaces\/([^/]+)(\/.*)?$/);
    if (!wsMatch) {
      return ok({});
    }
    const workspaceId = wsMatch[1];
    const subPath = wsMatch[2] || "/";

    // Discovery (simulated demo contracts; production backend remains authoritative)
    if (subPath === "/discovery/sources" && method === "GET") {
      const candidates = demoDiscoveryCandidates(state);
      return ok([
        demoDiscoverySourceState(
          1,
          10,
          candidates.length,
          candidates.length,
          false
        ),
      ]);
    }

    if (subPath === "/discovery/search" && method === "POST") {
      const icp = state.icps[0] ?? null;
      const keyword = String(payload.company_name ?? "").trim().toLowerCase();
      const country = String(payload.country ?? "").trim().toUpperCase();
      const lei = String(payload.lei ?? "").trim().toUpperCase();
      const registrationNumber = String(payload.registration_number ?? "")
        .trim()
        .toLowerCase();
      const jurisdiction = String(payload.jurisdiction ?? "").trim().toUpperCase();
      const entityStatus = String(payload.entity_status ?? "").trim().toLowerCase();
      const registrationStatus = String(payload.registration_status ?? "")
        .trim()
        .toLowerCase();
      const useIcpContext = Boolean(payload.use_icp_context);
      const page = Math.min(Math.max(Number(payload.page) || 1, 1), 100);
      const pageSize = Math.min(Math.max(Number(payload.page_size) || 10, 1), 50);

      const targetCountries = new Set(
        (icp?.target_countries ?? []).map((code) => code.toUpperCase())
      );
      const targetIndustries = (icp?.target_industries ?? []).map((item) =>
        item.toLowerCase()
      );
      const targetSizes = icp?.company_size_ranges ?? [];
      const targetTypes = new Set(
        (icp?.company_types ?? []).map((item) => item.toLowerCase())
      );
      const excludedIndustries = (icp?.excluded_industries ?? []).map((item) =>
        item.toLowerCase()
      );
      const excludedCountries = new Set(
        (icp?.excluded_countries ?? []).map((code) => code.toUpperCase())
      );
      const excludedTypes = new Set(
        (icp?.excluded_company_types ?? []).map((item) => item.toLowerCase())
      );
      const excludedSizes = icp?.excluded_company_size_ranges ?? [];

      const filtered = demoDiscoveryCandidates(state).filter((candidate) => {
        if (keyword) {
          const haystack = [
            candidate.name,
            candidate.trading_name,
            candidate.industry,
            candidate.sub_industry,
            candidate.description,
            candidate.city,
            candidate.region,
            candidate.country,
            candidate.registration_number,
            candidate.lei,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(keyword)) return false;
        }
        if (country && (candidate.country ?? "").toUpperCase() !== country) {
          return false;
        }
        if (lei && (candidate.lei ?? "").toUpperCase() !== lei) return false;
        if (
          registrationNumber &&
          (candidate.registration_number ?? "").toLowerCase() !== registrationNumber
        ) {
          return false;
        }
        if (
          jurisdiction &&
          (candidate.registration_jurisdiction ?? "").toUpperCase() !== jurisdiction
        ) {
          return false;
        }
        if (entityStatus) {
          if (entityStatus === "inactive") return false;
          if (entityStatus !== "active") return false;
        }
        if (
          registrationStatus &&
          (candidate.registration_status ?? "").toLowerCase() !== registrationStatus
        ) {
          return false;
        }
        if (useIcpContext && icp) {
          const candidateCountry = (candidate.country ?? "").toUpperCase();
          const candidateIndustry = (candidate.industry ?? "").toLowerCase();
          const candidateType = (candidate.organisation_type ?? "").toLowerCase();
          if (
            targetCountries.size > 0 &&
            !country &&
            !targetCountries.has(candidateCountry)
          ) {
            return false;
          }
          if (
            targetIndustries.length > 0 &&
            !targetIndustries.some((target) =>
              candidateIndustry.includes(target)
            )
          ) {
            return false;
          }
          if (
            targetSizes.length > 0 &&
            !targetSizes.includes(candidate.company_size_range ?? "")
          ) {
            return false;
          }
          if (targetTypes.size > 0 && !targetTypes.has(candidateType)) {
            return false;
          }
          if (
            excludedIndustries.length > 0 &&
            excludedIndustries.some((target) => candidateIndustry.includes(target))
          ) {
            return false;
          }
          if (excludedCountries.has(candidateCountry)) return false;
          if (excludedTypes.has(candidateType)) return false;
          if (excludedSizes.includes(candidate.company_size_range ?? "")) {
            return false;
          }
        }
        return true;
      });

      const sorted = filtered
        .map((candidate) => ({
          candidate,
          assessment: buildDemoDiscoveryAssessment(
            icp,
            candidate,
            candidate.existing_lead_id
          ),
        }))
        .sort((a, b) => {
          if (b.assessment.matched_count !== a.assessment.matched_count) {
            return b.assessment.matched_count - a.assessment.matched_count;
          }
          return a.candidate.name.localeCompare(b.candidate.name);
        });

      const total = sorted.length;
      const start = (page - 1) * pageSize;
      const pageItems = sorted.slice(start, start + pageSize);
      const hasMore = start + pageSize < total;
      const results = pageItems.map(({ candidate }) =>
        buildDemoDiscoveryResult(state, icp, candidate)
      );
      const appliedFilters: string[] = [];
      if (keyword) appliedFilters.push("company_name");
      if (country) appliedFilters.push(`country=${country}`);
      if (lei) appliedFilters.push(`lei=${lei}`);
      if (registrationNumber) {
        appliedFilters.push(`registration_number=${registrationNumber}`);
      }
      if (jurisdiction) appliedFilters.push(`jurisdiction=${jurisdiction}`);
      if (entityStatus) appliedFilters.push(`entity_status=${entityStatus}`);
      if (registrationStatus) {
        appliedFilters.push(`registration_status=${registrationStatus}`);
      }
      if (useIcpContext) appliedFilters.push("use_icp_context");

      const icpContextUsed =
        useIcpContext && icp
          ? [
              ...(icp.target_industries.length > 0 ? ["target_industries"] : []),
              ...(icp.target_countries.length > 0 ? ["target_countries"] : []),
              ...(icp.company_size_ranges.length > 0 ? ["company_size_ranges"] : []),
              ...(icp.company_types.length > 0 ? ["company_types"] : []),
              ...(icp.excluded_industries.length > 0 ? ["excluded_industries"] : []),
              ...(icp.excluded_countries.length > 0 ? ["excluded_countries"] : []),
            ]
          : [];

      const response: DiscoverySearchResponse = {
        results,
        sources: [
          demoDiscoverySourceState(
            page,
            pageSize,
            results.length,
            total,
            hasMore
          ),
        ],
        total,
        page,
        page_size: pageSize,
        has_more: hasMore,
        total_kind: "provider_sum",
        applied_filters: appliedFilters,
        supported_filters: [
          "company_name",
          "country",
          "lei",
          "registration_number",
          "jurisdiction",
          "entity_status",
          "registration_status",
        ],
        client_side_filters: ["industry", "company_size", "region", "city"],
        unsupported_filters: ["contact_data", "buying_intent"],
        icp_context_used: icpContextUsed,
        retrieved_at: nowIso(),
      };
      return ok(response);
    }

    if (subPath === "/discovery/convert" && method === "POST") {
      assertPermission(account.role, "leads:manage");
      const sourceRecordId = String(payload.source_record_id ?? "").trim();
      const candidate = demoDiscoveryCandidates(state).find(
        (item) => item.id === sourceRecordId
      );
      if (!candidate) {
        throw new ApiError(
          404,
          "Discovery result not found in the demo dataset.",
          "not_found"
        );
      }
      const existingLead =
        state.leads.find(
          (lead) =>
            lead.organisation_id === candidate.id && !lead.archived_at
        ) ??
        (candidate.existing_lead_id
          ? state.leads.find((lead) => lead.id === candidate.existing_lead_id)
          : undefined);
      if (existingLead) {
        throw new ApiError(
          409,
          `This organisation already has an active workspace lead (${existingLead.id}). Open the existing lead instead.`,
          "duplicate_record"
        );
      }

      const timestamp = nowIso();
      let organisation = state.organisations.find(
        (item) => item.id === candidate.id
      );
      let createdOrganisation = false;
      let contact: Contact | undefined;
      const unlocked = state.discoveryUnlocks?.[candidate.id];
      if (!organisation) {
        const prospect = DEMO_DISCOVERY_PROSPECTS.find(
          (item) => item.id === candidate.id
        );
        if (!prospect) {
          throw new ApiError(
            404,
            "Discovery result not found in the demo dataset.",
            "not_found"
          );
        }
        organisation = demoProspectToOrganisation(prospect, timestamp);
        state.organisations.unshift(organisation);
        createdOrganisation = true;
        if (unlocked) {
          contact = demoProspectToContact(prospect, timestamp, unlocked);
          state.contacts.unshift(contact);
        }
      } else {
        contact = state.contacts.find(
          (item) =>
            item.current_employment?.organisation_id === organisation!.id &&
            !item.archived_at
        );
        if (!contact && unlocked) {
          const prospect = DEMO_DISCOVERY_PROSPECTS.find(
            (item) => item.id === candidate.id
          );
          if (prospect) {
            contact = demoProspectToContact(prospect, timestamp, unlocked);
            state.contacts.unshift(contact);
          }
        }
      }

      const icp = state.icps[0] ?? null;
      const assessment = buildDemoDiscoveryAssessment(icp, candidate, null);
      const lead: Lead = {
        id: newId("lead"),
        organisation_id: organisation.id,
        contact_id: contact?.id ?? null,
        display_name: contact
          ? `${organisation.name} — ${contact.full_name}`
          : organisation.name,
        source: "Find Clients",
        status: "new",
        priority: "medium",
        assigned_member_id: null,
        notes: candidate.description ?? candidate.industry ?? null,
        qualification_status: "unreviewed",
        qualification_method: null,
        qualification_reason: null,
        qualification_notes: null,
        qualified_at: null,
        icp_id: icp?.id ?? null,
        matched_criteria: assessment.criteria
          .filter((item) => item.status === "match")
          .map((item) => item.label),
        unknown_criteria: assessment.criteria
          .filter((item) => item.status === "unknown")
          .map((item) => item.label),
        mismatched_criteria: assessment.criteria
          .filter((item) => item.status === "mismatch")
          .map((item) => item.label),
        last_activity_at: timestamp,
        archived_at: null,
        created_at: timestamp,
        updated_at: timestamp,
      };
      state.leads.unshift(lead);
      saveDemoState(state);
      const response: DiscoveryConversionResponse = {
        lead,
        organisation,
        created_organisation: createdOrganisation,
        source_observation_id: `obs-${lead.id}`,
        source_observation_ids: [`obs-${lead.id}`],
      };
      return ok(response);
    }

    if (subPath === "/discovery/unlock" && method === "POST") {
      const sourceRecordId = String(payload.source_record_id ?? "").trim();
      if (!sourceRecordId) {
        throw new ApiError(
          422,
          "A business record is required to unlock contact details.",
          "invalid_request"
        );
      }
      const existingUnlock = state.discoveryUnlocks?.[sourceRecordId];
      if (existingUnlock) {
        const response: DiscoveryContactUnlockResponse = {
          source_record_id: sourceRecordId,
          contact: existingUnlock,
          cost: 0,
          credits_remaining: platformUser?.creditsBalance ?? 0,
          credits_consumed: platformUser?.creditsConsumed ?? 0,
          simulated: true,
        };
        return ok(response);
      }
      const contact = demoDiscoveryContactFor(state, sourceRecordId);
      if (!contact) {
        throw new ApiError(
          404,
          "No contact preview is available for this business in the demo dataset.",
          "contact_unavailable"
        );
      }
      if (!platformUser) {
        throw new ApiError(
          403,
          "A demo customer account is required to unlock contact details.",
          "forbidden"
        );
      }
      if (platformUser.creditsBalance < DEMO_DISCOVERY_UNLOCK_COST) {
        const shortfall =
          DEMO_DISCOVERY_UNLOCK_COST - platformUser.creditsBalance;
        throw new ApiError(
          409,
          `You need ${shortfall} more demo credit${
            shortfall === 1 ? "" : "s"
          } to unlock this contact.`,
          "insufficient_credits"
        );
      }
      platformUser.creditsBalance = Math.max(
        0,
        platformUser.creditsBalance - DEMO_DISCOVERY_UNLOCK_COST
      );
      platformUser.creditsConsumed += DEMO_DISCOVERY_UNLOCK_COST;
      platformUser.creditEvents.unshift({
        id: newId("credit"),
        timestamp: nowIso(),
        type: "consumed",
        amount: DEMO_DISCOVERY_UNLOCK_COST,
        reason: "Simulated demo discovery contact unlock",
        actor: account.email,
      });
      state.discoveryUnlocks = {
        ...(state.discoveryUnlocks ?? {}),
        [sourceRecordId]: contact,
      };
      const unlockedProspect = DEMO_DISCOVERY_PROSPECTS.find(
        (item) => item.id === sourceRecordId
      );
      const activeLeadForProspect = state.leads.find(
        (lead) =>
          lead.organisation_id === sourceRecordId && !lead.archived_at
      );
      if (activeLeadForProspect) {
        let workspaceContact = state.contacts.find(
          (item) =>
            item.current_employment?.organisation_id === sourceRecordId &&
            !item.archived_at
        );
        if (!workspaceContact && unlockedProspect) {
          workspaceContact = demoProspectToContact(
            unlockedProspect,
            nowIso(),
            contact
          );
          state.contacts.unshift(workspaceContact);
        }
        if (workspaceContact && !activeLeadForProspect.contact_id) {
          activeLeadForProspect.contact_id = workspaceContact.id;
          activeLeadForProspect.updated_at = nowIso();
        }
      }
      saveDemoState(state);
      const response: DiscoveryContactUnlockResponse = {
        source_record_id: sourceRecordId,
        contact,
        cost: DEMO_DISCOVERY_UNLOCK_COST,
        credits_remaining: platformUser.creditsBalance,
        credits_consumed: platformUser.creditsConsumed,
        simulated: true,
      };
      return ok(response);
    }

    // Business Profile
    if (subPath === "/business-profile") {
      if (method === "GET") return ok(state.businessProfile);
      if (method === "PUT" || method === "PATCH") {
        assertPermission(account.role, "business_profile:manage");
        state.businessProfile = {
          ...state.businessProfile,
          ...payload,
          workspace_id: workspaceId,
          updated_at: nowIso(),
        };
        saveDemoState(state);
        return ok(state.businessProfile);
      }
    }

    // Services
    if (subPath === "/services") {
      if (method === "GET") return ok(state.services);
      if (method === "POST") {
        assertPermission(account.role, "services:manage");
        const created: Service = {
          id: newId("svc"),
          workspace_id: workspaceId,
          name: String(payload.name ?? "New Advisory Service"),
          description: (payload.description as string | null) ?? null,
          categories: (payload.categories as string[]) ?? [],
          delivery_model: (payload.delivery_model as Service["delivery_model"]) ?? "remote",
          coverage_regions: (payload.coverage_regions as string[]) ?? [],
          engagement_type: (payload.engagement_type as Service["engagement_type"]) ?? "project",
          min_price: typeof payload.min_price === "number" ? payload.min_price : null,
          max_price: typeof payload.max_price === "number" ? payload.max_price : null,
          currency: String(payload.currency ?? "USD"),
          is_active: payload.is_active !== false,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.services.unshift(created);
        saveDemoState(state);
        return ok(created);
      }
    }
    const serviceMatch = subPath.match(/^\/services\/([^/]+)$/);
    if (serviceMatch && (method === "PATCH" || method === "PUT")) {
      assertPermission(account.role, "services:manage");
      const idx = state.services.findIndex((s) => s.id === serviceMatch[1]);
      if (idx >= 0) {
        state.services[idx] = { ...state.services[idx], ...payload, updated_at: nowIso() };
        saveDemoState(state);
        return ok(state.services[idx]);
      }
    }

    // ICP
    if (subPath === "/icp") {
      if (method === "GET") return ok(state.icps[0]);
      if (method === "PUT" || method === "PATCH") {
        assertPermission(account.role, "icp:manage");
        state.icps[0] = { ...state.icps[0], ...payload, updated_at: nowIso() };
        saveDemoState(state);
        return ok(state.icps[0]);
      }
    }
    if (subPath === "/icps") {
      if (method === "GET") return ok(state.icps);
    }

    // Organisations
    if (subPath === "/organisations") {
      if (method === "GET") {
        const search = (query.get("search") ?? "").toLowerCase();
        const filtered = search
          ? state.organisations.filter(
              (o) =>
                o.name.toLowerCase().includes(search) ||
                (o.industry ?? "").toLowerCase().includes(search) ||
                (o.city ?? "").toLowerCase().includes(search)
            )
          : state.organisations;
        return ok(filtered, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "organisations:manage");
        const org: Organisation = {
          id: newId("org"),
          name: String(payload.name ?? "New Organisation"),
          trading_name: null,
          website_url: (payload.website_url as string | null) ?? null,
          normalized_domain: null,
          description: (payload.description as string | null) ?? null,
          industry: (payload.industry as string | null) ?? null,
          sub_industry: null,
          organisation_type: (payload.organisation_type as Organisation["organisation_type"]) ?? "sme",
          country: (payload.country as string | null) ?? null,
          region: null,
          city: (payload.city as string | null) ?? null,
          address: null,
          company_size_range: (payload.company_size_range as string | null) ?? null,
          employee_count: typeof payload.employee_count === "number" ? payload.employee_count : null,
          revenue_range: null,
          phone: null,
          email: (payload.email as string | null) ?? null,
          linkedin_url: (payload.linkedin_url as string | null) ?? null,
          lei: null,
          registration_authority: null,
          registration_number: null,
          registration_jurisdiction: null,
          registration_status: null,
          legal_form: null,
          organisation_status: "active",
          legal_entity_status: "active",
          first_observed_at: nowIso(),
          last_observed_at: nowIso(),
          archived_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.organisations.unshift(org);
        saveDemoState(state);
        return ok(org);
      }
    }
    const orgObsMatch = subPath.match(/^\/organisations\/([^/]+)\/observations$/);
    if (orgObsMatch && method === "GET") {
      return ok(state.observations.filter((o) => o.organisation_id === orgObsMatch[1]));
    }
    const orgDupMatch = subPath.match(
      /^\/organisations\/([^/]+)\/(duplicates|duplicate-candidates)$/
    );
    if (orgDupMatch && method === "GET") {
      const org = state.organisations.find((o) => o.id === orgDupMatch[1]);
      return ok({
        organisation_id: orgDupMatch[1],
        name: org?.name ?? "Organisation",
        candidates: [],
      });
    }
    const orgIdMatch = subPath.match(/^\/organisations\/([^/]+)$/);
    if (orgIdMatch) {
      const org = state.organisations.find((o) => o.id === orgIdMatch[1]);
      if (method === "GET") {
        if (!org) throw new ApiError(404, "Organisation not found", "not_found");
        return ok(org);
      }
      if (method === "PATCH" || method === "PUT") {
        assertPermission(account.role, "organisations:manage");
        if (!org) throw new ApiError(404, "Organisation not found", "not_found");
        Object.assign(org, payload, { updated_at: nowIso() });
        saveDemoState(state);
        return ok(org);
      }
    }

    // Contacts
    if (subPath === "/contacts") {
      if (method === "GET") {
        const search = (query.get("search") ?? "").toLowerCase();
        const filtered = search
          ? state.contacts.filter(
              (c) =>
                c.full_name.toLowerCase().includes(search) ||
                (c.job_title ?? "").toLowerCase().includes(search) ||
                (c.email ?? "").toLowerCase().includes(search)
            )
          : state.contacts;
        return ok(filtered, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "contacts:manage");
        const first = String(payload.first_name ?? "");
        const last = String(payload.last_name ?? "");
        const fullName = `${first} ${last}`.trim() || "New Contact";
        const contact: Contact = {
          id: newId("cnt"),
          first_name: first || null,
          last_name: last || null,
          full_name: fullName,
          normalized_name: fullName.toLowerCase(),
          title: (payload.title as string | null) ?? null,
          job_title: (payload.title as string | null) ?? null,
          department: (payload.department as string | null) ?? null,
          seniority: (payload.seniority as string | null) ?? null,
          email: (payload.email as string | null) ?? null,
          email_verification_status:
            (payload.email_verification_status as Contact["email_verification_status"]) ?? "unverified",
          phone: (payload.phone as string | null) ?? null,
          profile_url: (payload.profile_url as string | null) ?? null,
          country: (payload.country as string | null) ?? null,
          region: null,
          city: (payload.city as string | null) ?? null,
          professional_status: "active",
          current_employment: null,
          first_observed_at: nowIso(),
          last_observed_at: nowIso(),
          archived_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.contacts.unshift(contact);
        saveDemoState(state);
        return ok(contact);
      }
    }
    const cntObsMatch = subPath.match(/^\/contacts\/([^/]+)\/observations$/);
    if (cntObsMatch && method === "GET") {
      return ok(state.observations.filter((o) => o.contact_id === cntObsMatch[1]));
    }
    const cntIdMatch = subPath.match(/^\/contacts\/([^/]+)$/);
    if (cntIdMatch) {
      const contact = state.contacts.find((c) => c.id === cntIdMatch[1]);
      if (method === "GET") {
        if (!contact) throw new ApiError(404, "Contact not found", "not_found");
        return ok(contact);
      }
      if (method === "PATCH" || method === "PUT") {
        assertPermission(account.role, "contacts:manage");
        if (!contact) throw new ApiError(404, "Contact not found", "not_found");
        Object.assign(contact, payload, { updated_at: nowIso() });
        saveDemoState(state);
        return ok(contact);
      }
    }

    // Leads
    if (subPath === "/leads") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const search = (query.get("search") ?? "").toLowerCase();
        const includeArchived = query.get("include_archived") === "true";
        const filtered = state.leads.filter((l) => {
          if (!includeArchived && l.archived_at) return false;
          if (statusFilter && l.status !== statusFilter) return false;
          if (search && !l.display_name.toLowerCase().includes(search)) return false;
          return true;
        });
        const offset = Math.max(Number(query.get("offset")) || 0, 0);
        const limit = Math.min(Math.max(Number(query.get("limit")) || 50, 1), 200);
        return ok(filtered.slice(offset, offset + limit), filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "leads:manage");
        const organisationId = (payload.organisation_id as string | null) ?? null;
        const contactId = (payload.contact_id as string | null) ?? null;
        const organisation = organisationId
          ? state.organisations.find((item) => item.id === organisationId)
          : undefined;
        const contact = contactId
          ? state.contacts.find((item) => item.id === contactId)
          : undefined;
        if (organisationId && !organisation) {
          throw new ApiError(422, "Organisation not found", "invalid_request");
        }
        if (contactId && !contact) {
          throw new ApiError(422, "Contact not found", "invalid_request");
        }
        if (organisation?.archived_at) {
          throw new ApiError(
            422,
            "Cannot attach an archived organisation",
            "invalid_request"
          );
        }
        if (contact?.archived_at) {
          throw new ApiError(
            422,
            "Cannot attach an archived contact",
            "invalid_request"
          );
        }
        if (!payload.allow_duplicate) {
          const duplicate = state.leads.find(
            (lead) =>
              !lead.archived_at &&
              ((organisationId && lead.organisation_id === organisationId) ||
                (contactId && lead.contact_id === contactId))
          );
          if (duplicate) {
            throw new ApiError(
              409,
              `An active lead already exists for this record: ${duplicate.display_name} (${duplicate.id}). Open the existing lead instead.`,
              "duplicate_record"
            );
          }
        }
        const requestedName = String(payload.display_name ?? "").trim();
        const displayName =
          requestedName || contact?.full_name || organisation?.name || "";
        if (!displayName) {
          throw new ApiError(
            422,
            "Lead display name or an organisation/contact is required",
            "invalid_request"
          );
        }
        const timestamp = nowIso();
        const lead: Lead = {
          id: newId("lead"),
          organisation_id: organisationId,
          contact_id: contactId,
          display_name: displayName,
          source: (payload.source as string | null) ?? "Manual Demo Entry",
          status: (payload.status as Lead["status"]) ?? "new",
          priority: (payload.priority as Lead["priority"]) ?? "medium",
          assigned_member_id: null,
          notes: (payload.notes as string | null) ?? null,
          qualification_status: "unreviewed",
          qualification_method: null,
          qualification_reason: null,
          qualification_notes: null,
          qualified_at: null,
          icp_id: state.icps[0]?.id ?? null,
          matched_criteria: [],
          unknown_criteria: [],
          mismatched_criteria: [],
          last_activity_at: timestamp,
          archived_at: null,
          created_at: timestamp,
          updated_at: timestamp,
        };
        state.leads.unshift(lead);
        saveDemoState(state);
        return ok(lead);
      }
    }
    const leadQualifyMatch = subPath.match(/^\/leads\/([^/]+)\/qualify$/);
    if (leadQualifyMatch && method === "POST") {
      assertPermission(account.role, "leads:qualify");
      const lead = state.leads.find((l) => l.id === leadQualifyMatch[1]);
      if (!lead) throw new ApiError(404, "Lead not found", "not_found");
      const timestamp = nowIso();
      lead.qualification_status =
        (payload.qualification_status as Lead["qualification_status"]) ?? "qualified";
      lead.qualification_method =
        (payload.qualification_method as Lead["qualification_method"]) ?? "manual";
      lead.qualification_reason =
        (payload.qualification_reason as string | null) ?? null;
      lead.qualification_notes =
        (payload.qualification_notes as string | null) ?? null;
      lead.icp_id = (payload.icp_id as string | null) ?? null;
      lead.matched_criteria = Array.isArray(payload.matched_criteria)
        ? payload.matched_criteria.map(String)
        : [];
      lead.unknown_criteria = Array.isArray(payload.unknown_criteria)
        ? payload.unknown_criteria.map(String)
        : [];
      lead.mismatched_criteria = Array.isArray(payload.mismatched_criteria)
        ? payload.mismatched_criteria.map(String)
        : [];
      lead.qualified_at =
        lead.qualification_status === "unreviewed" ? null : timestamp;
      lead.last_activity_at = timestamp;
      lead.updated_at = timestamp;
      saveDemoState(state);
      return ok(lead);
    }
    const leadAssessMatch = subPath.match(/^\/leads\/([^/]+)\/assessment$/);
    if (leadAssessMatch && method === "GET") {
      return ok({ assessment: null });
    }
    const leadPredMatch = subPath.match(
      /^\/leads\/([^/]+)\/(predictions?|baseline-predictions?)$/
    );
    if (leadPredMatch) {
      const [, leadId, endpoint] = leadPredMatch;
      if (method === "GET") {
        const existing = state.predictions[leadId] ?? null;
        if (endpoint.endsWith("s")) {
          return ok(existing ? [existing] : []);
        }
        return ok(existing);
      }
      if (method === "POST") {
        assertPermission(account.role, "predictions:generate");
        const pred: ProspectPrediction = state.predictions[leadId] ?? {
          id: newId("pred"),
          workspace_id: workspaceId,
          prospect_feature_snapshot_id: state.featureSnapshots[leadId]?.id ?? newId("snap"),
          workspace_lead_id: leadId,
          model_version_id: "mv-demo-baseline-001",
          prediction_type: "readiness_fit_baseline",
          score_value: "74",
          probability: null,
          score_label: "Moderate Readiness & Fit",
          confidence_level: "medium",
          uncertainty_reason: "Deterministic Stage 0 baseline computed from current demo snapshot.",
          explanation: {
            methodology: "Deterministic Stage 0 Readiness/Fit Baseline",
            components: [
              {
                key: "icp_fit",
                label: "ICP Fit",
                status: "moderate",
                points: 28,
                max_points: 40,
                explanation: "Matches target region and industry criteria.",
              },
            ],
            missing_features: ["annual_software_spend"],
            outreach_eligibility_note: "Independent of outreach consent.",
          },
          supporting_feature_references: [],
          status: "generated",
          predicted_at: nowIso(),
          created_at: nowIso(),
        };
        state.predictions[leadId] = pred;
        saveDemoState(state);
        return ok(pred);
      }
    }
    const leadSnapMatch = subPath.match(/^\/leads\/([^/]+)\/feature-snapshots$/);
    if (leadSnapMatch) {
      const leadId = leadSnapMatch[1];
      const existing = state.featureSnapshots[leadId];
      if (method === "GET") return ok(existing ? [existing] : []);
    }
    const leadIdMatch = subPath.match(/^\/leads\/([^/]+)$/);
    if (leadIdMatch) {
      const lead = state.leads.find((l) => l.id === leadIdMatch[1]);
      if (method === "GET") {
        if (!lead) throw new ApiError(404, "Lead not found", "not_found");
        return ok(lead);
      }
      if (method === "PATCH" || method === "PUT") {
        assertPermission(account.role, "leads:manage");
        if (!lead) throw new ApiError(404, "Lead not found", "not_found");
        const { archived, ...updates } = payload;
        const nextOrganisationId =
          "organisation_id" in updates
            ? (updates.organisation_id as string | null)
            : lead.organisation_id;
        const nextContactId =
          "contact_id" in updates
            ? (updates.contact_id as string | null)
            : lead.contact_id;
        if ("organisation_id" in updates || "contact_id" in updates) {
          if (
            nextOrganisationId &&
            !state.organisations.some(
              (item) => item.id === nextOrganisationId && !item.archived_at
            )
          ) {
            throw new ApiError(422, "Organisation not found", "invalid_request");
          }
          if (
            nextContactId &&
            !state.contacts.some(
              (item) => item.id === nextContactId && !item.archived_at
            )
          ) {
            throw new ApiError(422, "Contact not found", "invalid_request");
          }
          const duplicate = state.leads.find(
            (item) =>
              item.id !== lead.id &&
              !item.archived_at &&
              ((nextOrganisationId &&
                item.organisation_id === nextOrganisationId) ||
                (nextContactId && item.contact_id === nextContactId))
          );
          if (duplicate) {
            throw new ApiError(
              409,
              `Another active lead already exists for this record: ${duplicate.display_name} (${duplicate.id}).`,
              "duplicate_record"
            );
          }
        }
        if ("display_name" in updates && updates.display_name === null) {
          throw new ApiError(
            422,
            "Lead display name cannot be blank",
            "invalid_request"
          );
        }
        for (const required of ["status", "priority"]) {
          if (required in updates && updates[required] === null) {
            throw new ApiError(
              422,
              `Lead ${required} cannot be blank`,
              "invalid_request"
            );
          }
        }
        const timestamp = nowIso();
        Object.assign(lead, updates, { updated_at: timestamp });
        if (typeof archived === "boolean") {
          lead.archived_at = archived ? timestamp : null;
        }
        if (
          typeof archived === "boolean" ||
          ["status", "notes", "priority", "assigned_member_id"].some(
            (key) => key in updates
          )
        ) {
          if (!("last_activity_at" in updates)) {
            lead.last_activity_at = timestamp;
          }
        } else if ("last_activity_at" in updates) {
          lead.last_activity_at =
            (updates.last_activity_at as string | null) ?? null;
        }
        saveDemoState(state);
        return ok(lead);
      }
    }

    // Delivery Settings
    if (subPath === "/delivery-settings") {
      if (method === "GET") return ok(state.deliverySettings);
      if (method === "PUT" || method === "PATCH") {
        assertPermission(account.role, "deliveries:manage");
        state.deliverySettings = {
          ...state.deliverySettings,
          ...payload,
          updated_at: nowIso(),
        };
        saveDemoState(state);
        return ok(state.deliverySettings);
      }
    }

    // Predictive Models
    if (subPath === "/predictive-models" && method === "GET") {
      return ok(state.modelVersions);
    }

    // Sender & Mailbox Accounts
    if (subPath === "/sender-accounts") {
      if (method === "GET") return ok(state.senderAccounts);
      if (method === "POST") {
        assertPermission(account.role, "sender_accounts:manage");
        const created: SenderAccount = {
          id: newId("snd"),
          workspace_id: workspaceId,
          name: String(payload.name ?? "Demo SMTP Sender"),
          smtp_host: String(payload.smtp_host ?? "smtp.example.com"),
          smtp_port: Number(payload.smtp_port ?? 587),
          security_mode: (payload.security_mode as SenderAccount["security_mode"]) ?? "starttls",
          auth_mode: (payload.auth_mode as SenderAccount["auth_mode"]) ?? "password",
          username: (payload.username as string | null) ?? null,
          has_credentials: Boolean(payload.password),
          credential_key_id: null,
          from_email: String(payload.from_email ?? "sender@example.com"),
          from_name: (payload.from_name as string | null) ?? null,
          reply_to_email: (payload.reply_to_email as string | null) ?? null,
          connection_status: "untested",
          account_status: "active",
          identity_status: "not_verified",
          last_tested_at: null,
          last_success_at: null,
          last_failure_category: null,
          last_failure_message: null,
          created_by_membership_id: null,
          updated_by_membership_id: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.senderAccounts.unshift(created);
        saveDemoState(state);
        return ok(created);
      }
    }
    if (subPath === "/mailbox-accounts") {
      if (method === "GET") return ok(state.mailboxAccounts);
    }
    if (subPath === "/inbound-messages") {
      if (method === "GET") return ok([]);
    }

    // Campaigns (demo simulation of the existing outreach contracts)
    if (subPath === "/campaigns") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const search = (query.get("search") ?? "").toLowerCase();
        const filtered = state.campaigns.filter((campaign) => {
          if (statusFilter && campaign.status !== statusFilter) return false;
          if (search && !campaign.name.toLowerCase().includes(search)) return false;
          return true;
        });
        return ok(filtered, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "campaigns:manage");
        const timestamp = nowIso();
        const created: CampaignDetail = {
          id: newId("cmp"),
          workspace_id: workspaceId,
          name: String(payload.name ?? "New Demo Campaign"),
          description: (payload.description as string | null) ?? null,
          status: "draft",
          channel: "email",
          revision: 1,
          sender_account_id: null,
          created_by_membership_id: null,
          updated_by_membership_id: null,
          submitted_at: null,
          approved_at: null,
          paused_at: null,
          cancelled_at: null,
          completed_at: null,
          created_at: timestamp,
          updated_at: timestamp,
          recipient_count: 0,
          approved_recipient_count: 0,
          pending_recipient_count: 0,
          excluded_recipient_count: 0,
          message_draft_count: 0,
          latest_approval: null,
        };
        state.campaigns.unshift(created);
        state.campaignRecipients[created.id] = [];
        state.messageDrafts[created.id] = [];
        saveDemoState(state);
        return ok(created);
      }
    }

    const cmpRecipientsMatch = subPath.match(/^\/campaigns\/([^/]+)\/recipients$/);
    if (cmpRecipientsMatch) {
      const cid = cmpRecipientsMatch[1];
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      if (method === "GET") {
        const list = state.campaignRecipients[cid] ?? [];
        return ok(list, list.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "campaigns:manage");
        if (!DEMO_EDITABLE_CAMPAIGN_STATUSES.has(cmp.status)) {
          throw new ApiError(
            409,
            `Campaigns in status '${cmp.status}' cannot add recipients.`,
            "campaign_state_conflict"
          );
        }
        const contact = state.contacts.find(
          (item) => item.id === payload.contact_id
        );
        if (!contact || contact.archived_at) {
          throw new ApiError(
            422,
            "Contact not found in this workspace. Campaign recipients require a workspace-owned contact.",
            "invalid_request"
          );
        }
        const email = (contact.email ?? "").trim();
        if (!email) {
          throw new ApiError(
            422,
            "This contact has no usable email address and cannot be added.",
            "invalid_request"
          );
        }
        let leadId: string | null = null;
        if (
          payload.workspace_lead_id !== undefined &&
          payload.workspace_lead_id !== null
        ) {
          const lead = state.leads.find(
            (item) =>
              item.id === payload.workspace_lead_id && !item.archived_at
          );
          if (!lead) {
            throw new ApiError(
              422,
              "Workspace lead not found in this workspace.",
              "invalid_request"
            );
          }
          if (lead.contact_id && lead.contact_id !== contact.id) {
            throw new ApiError(
              422,
              "The selected workspace lead is linked to a different contact.",
              "invalid_request"
            );
          }
          leadId = lead.id;
        }
        const normalizedEmail = email.toLowerCase();
        const duplicate = (state.campaignRecipients[cid] ?? []).find(
          (recipient) =>
            recipient.contact_id === contact.id ||
            recipient.email.trim().toLowerCase() === normalizedEmail
        );
        if (duplicate) {
          throw new ApiError(
            409,
            "This contact or email address is already a recipient in this campaign.",
            "campaign_recipient_conflict"
          );
        }
        const risky =
          contact.email_verification_status === "risky" ||
          contact.email_verification_status === "invalid";
        const pending =
          contact.email_verification_status === "unknown" ||
          contact.email_verification_status === "unverified";
        const status: CampaignRecipient["status"] = risky
          ? "excluded"
          : pending
            ? "pending_review"
            : "approved";
        const timestamp = nowIso();
        const notes = [
          "Consent is not recorded. Absence of suppression is not consent.",
        ];
        if (pending) {
          notes.push(
            `Email verification is ${contact.email_verification_status}; verification is not permission to contact.`
          );
        }
        const recipient: CampaignRecipient = {
          id: newId("rec"),
          campaign_id: cid,
          workspace_id: workspaceId,
          contact_id: contact.id,
          workspace_lead_id: leadId,
          email,
          recipient_name: contact.full_name,
          organisation_name:
            contact.current_employment?.organisation_name ??
            state.organisations.find(
              (organisation) =>
                organisation.id === contact.current_employment?.organisation_id
            )?.name ??
            null,
          email_verification_status: contact.email_verification_status,
          consent_status: "not_recorded",
          status,
          exclusion_reason: risky
            ? `email_${contact.email_verification_status}`
            : null,
          follow_up_blocked: risky,
          follow_up_block_reason: risky ? "Excluded prior to send" : null,
          follow_up_blocked_at: risky ? timestamp : null,
          last_reply_at: null,
          eligibility_notes: notes,
          added_by_membership_id: null,
          created_at: timestamp,
          updated_at: timestamp,
        };
        applyDemoCampaignMaterialChange(state, cmp, timestamp);
        state.campaignRecipients[cid] = [
          ...(state.campaignRecipients[cid] ?? []),
          recipient,
        ];
        refreshDemoCampaignCounts(state, cid);
        saveDemoState(state);
        return ok(recipient);
      }
    }

    const cmpRecReviewMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/recipients\/([^/]+)\/review$/
    );
    if (cmpRecReviewMatch && method === "POST") {
      assertPermission(account.role, "campaigns:manage");
      const [, cid, rid] = cmpRecReviewMatch;
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const list = state.campaignRecipients[cid] ?? [];
      const recipient = list.find((item) => item.id === rid);
      if (!recipient) {
        throw new ApiError(404, "Recipient not found", "not_found");
      }
      if (recipient.status !== "pending_review") {
        throw new ApiError(
          409,
          "Only recipients pending review can be reviewed.",
          "campaign_state_conflict"
        );
      }
      const timestamp = nowIso();
      applyDemoCampaignMaterialChange(state, cmp, timestamp);
      if (payload.status === "approved") {
        recipient.status = "approved";
        recipient.exclusion_reason = null;
      } else {
        recipient.status = "excluded";
        recipient.exclusion_reason =
          String(payload.reason ?? "").trim() ||
          "Excluded during manual review";
      }
      recipient.updated_at = timestamp;
      refreshDemoCampaignCounts(state, cid);
      saveDemoState(state);
      return ok(recipient);
    }

    const cmpRecDraftMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/recipients\/([^/]+)\/(?:draft|message-draft)$/
    );
    if (cmpRecDraftMatch) {
      const [, cid, rid] = cmpRecDraftMatch;
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const drafts = state.messageDrafts[cid] ?? [];
      const existing = drafts.find((draft) => draft.recipient_id === rid);
      if (method === "GET") {
        if (!existing) {
          throw new ApiError(404, "Message draft not found", "not_found");
        }
        return ok(existing);
      }
      if (method === "PUT") {
        assertPermission(account.role, "campaigns:manage");
        const recipient = (state.campaignRecipients[cid] ?? []).find(
          (item) => item.id === rid
        );
        if (!recipient) {
          throw new ApiError(404, "Recipient not found", "not_found");
        }
        if (recipient.status === "excluded") {
          throw new ApiError(
            409,
            "Message drafts cannot be prepared for excluded recipients.",
            "campaign_state_conflict"
          );
        }
        const timestamp = nowIso();
        applyDemoCampaignMaterialChange(state, cmp, timestamp);
        const updated: MessageDraft = {
          id: existing?.id ?? newId("drf"),
          campaign_id: cid,
          recipient_id: rid,
          workspace_id: workspaceId,
          subject: String(payload.subject ?? "").trim(),
          body: String(payload.body ?? "").trim(),
          body_format:
            (payload.body_format as MessageDraft["body_format"]) ??
            "plain_text",
          status: (payload.status as MessageDraft["status"]) ?? "draft",
          created_by_membership_id: null,
          updated_by_membership_id: null,
          created_at: existing?.created_at ?? timestamp,
          updated_at: timestamp,
        };
        state.messageDrafts[cid] = [
          updated,
          ...drafts.filter((draft) => draft.recipient_id !== rid),
        ];
        refreshDemoCampaignCounts(state, cid);
        saveDemoState(state);
        return ok(updated);
      }
    }

    const cmpRecDelMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/recipients\/([^/]+)$/
    );
    if (cmpRecDelMatch && method === "DELETE") {
      assertPermission(account.role, "campaigns:manage");
      const [, cid, rid] = cmpRecDelMatch;
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const list = state.campaignRecipients[cid] ?? [];
      if (!list.some((recipient) => recipient.id === rid)) {
        throw new ApiError(404, "Recipient not found", "not_found");
      }
      const timestamp = nowIso();
      applyDemoCampaignMaterialChange(state, cmp, timestamp);
      state.campaignRecipients[cid] = list.filter(
        (recipient) => recipient.id !== rid
      );
      state.messageDrafts[cid] = (state.messageDrafts[cid] ?? []).filter(
        (draft) => draft.recipient_id !== rid
      );
      refreshDemoCampaignCounts(state, cid);
      saveDemoState(state);
      return ok(undefined);
    }

    const cmpApprovalsMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/approvals$/
    );
    if (cmpApprovalsMatch && method === "GET") {
      const cmp = state.campaigns.find(
        (campaign) => campaign.id === cmpApprovalsMatch[1]
      );
      return ok(cmp?.latest_approval ? [cmp.latest_approval] : []);
    }

    const cmpFollowUpSeqMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/follow-up-sequence$/
    );
    if (cmpFollowUpSeqMatch) {
      const cid = cmpFollowUpSeqMatch[1];
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const existing =
        state.followUpSequences[cid] ??
        {
          campaign_id: cid,
          revision: 1,
          max_steps: 3,
          min_delay_seconds: 86400,
          max_delay_seconds: 604800,
          steps: [],
        };
      if (method === "GET") return ok(existing);
      if (method === "PUT") {
        assertPermission(account.role, "campaigns:manage");
        const inputSteps = Array.isArray(payload.steps)
          ? (payload.steps as Array<Record<string, unknown>>)
          : [];
        if (inputSteps.length > existing.max_steps) {
          throw new ApiError(
            422,
            `A follow-up sequence can contain at most ${existing.max_steps} steps.`,
            "campaign_validation_error"
          );
        }
        const normalizedSteps = inputSteps.map((step, index) => ({
          position: Number(step.position ?? index + 1),
          delay_seconds: Number(step.delay_seconds),
          subject_template: String(step.subject_template ?? "").trim(),
          body_template: String(step.body_template ?? "").trim(),
          body_format:
            (step.body_format as MessageDraft["body_format"]) ?? "plain_text",
        }));
        const existingComparable = existing.steps.map((step) => ({
          position: step.position,
          delay_seconds: step.delay_seconds,
          subject_template: step.subject_template,
          body_template: step.body_template,
          body_format: step.body_format,
        }));
        if (
          JSON.stringify(existingComparable) ===
          JSON.stringify(normalizedSteps)
        ) {
          return ok(existing);
        }
        for (let index = 0; index < normalizedSteps.length; index += 1) {
          const step = normalizedSteps[index];
          if (step.position !== index + 1) {
            throw new ApiError(
              422,
              "Follow-up step positions must be contiguous from 1.",
              "campaign_validation_error"
            );
          }
          if (
            !Number.isInteger(step.delay_seconds) ||
            step.delay_seconds < existing.min_delay_seconds ||
            step.delay_seconds > existing.max_delay_seconds
          ) {
            throw new ApiError(
              422,
              `Follow-up step ${index + 1} delay is outside the supported bounds.`,
              "campaign_validation_error"
            );
          }
          if (!step.subject_template || !step.body_template) {
            throw new ApiError(
              422,
              `Follow-up step ${index + 1} requires a subject and body template.`,
              "campaign_validation_error"
            );
          }
          const validateTemplate = (
            value: string,
            field: string,
            singleLine: boolean
          ) => {
            if (singleLine && /[\r\n]/.test(value)) {
              throw new ApiError(
                422,
                `Follow-up ${field} cannot contain line breaks.`,
                "campaign_validation_error"
              );
            }
            const supportedVariables = new Set([
              "recipient_name",
              "organisation_name",
              "campaign_name",
              "sender_name",
            ]);
            const leftover = value.replace(
              /\{\{\s*[A-Za-z0-9_]+\s*\}\}/g,
              ""
            );
            if (leftover.includes("{{") || leftover.includes("}}")) {
              throw new ApiError(
                422,
                `Follow-up ${field} contains a malformed template variable.`,
                "campaign_validation_error"
              );
            }
            for (const match of value.matchAll(
              /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g
            )) {
              if (!supportedVariables.has(match[1])) {
                throw new ApiError(
                  422,
                  `Unsupported template variable '{{${match[1]}}}' in follow-up ${field}. Supported variables: campaign_name, organisation_name, recipient_name, sender_name.`,
                  "campaign_validation_error"
                );
              }
            }
          };
          validateTemplate(step.subject_template, "subject_template", true);
          validateTemplate(step.body_template, "body_template", false);
        }
        const timestamp = nowIso();
        applyDemoCampaignMaterialChange(state, cmp, timestamp);
        const saved: FollowUpSequence = {
          ...existing,
          revision: cmp.revision,
          steps: normalizedSteps.map((step) => {
            const prior = existing.steps.find(
              (item) => item.position === step.position
            );
            return {
              id: prior?.id ?? newId("fus"),
              workspace_id: workspaceId,
              campaign_id: cid,
              position: step.position,
              delay_seconds: step.delay_seconds,
              subject_template: step.subject_template,
              body_template: step.body_template,
              body_format: step.body_format,
              created_by_membership_id: null,
              updated_by_membership_id: null,
              created_at: prior?.created_at ?? timestamp,
              updated_at: timestamp,
            };
          }),
        };
        state.followUpSequences[cid] = saved;
        saveDemoState(state);
        return ok(saved);
      }
    }

    const cmpFollowUpProgMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/follow-up-progress$/
    );
    if (cmpFollowUpProgMatch && method === "GET") {
      return ok([]);
    }

    const cmpExecProcessMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/execution\/process$/
    );
    if (cmpExecProcessMatch && method === "POST") {
      assertPermission(account.role, "deliveries:manage");
      const cid = cmpExecProcessMatch[1];
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      if (cmp.status === "paused") {
        throw new ApiError(
          403,
          "This campaign is paused by an administrator. Resume it before processing simulated delivery.",
          "campaign_paused"
        );
      }
      if (cmp.status === "cancelled") {
        throw new ApiError(
          403,
          "This campaign has been cancelled and cannot be executed.",
          "campaign_cancelled"
        );
      }
      if (cmp.status === "completed") {
        throw new ApiError(
          403,
          "This campaign is completed and cannot be executed again.",
          "campaign_completed"
        );
      }
      if (cmp.status !== "active") {
        throw new ApiError(
          409,
          "Campaign must be active before processing simulated deliveries.",
          "campaign_state_conflict"
        );
      }
      const assignedSender = state.senderAccounts.find(
        (sender) => sender.id === cmp.sender_account_id
      );
      if (assignedSender && assignedSender.account_status !== "active") {
        throw new ApiError(
          403,
          "The assigned sender account is disabled or suspended. Re-enable an active sender before processing simulated delivery.",
          "sender_disabled"
        );
      }
      const timestamp = nowIso();
      const recipients = state.campaignRecipients[cid] ?? [];
      let processedCount = 0;
      for (const recipient of recipients) {
        if (recipient.status === "queued") {
          recipient.status = "sent";
          recipient.updated_at = timestamp;
          processedCount += 1;
        }
      }
      const remainingQueued = recipients.some(
        (recipient) => recipient.status === "queued"
      );
      if (processedCount > 0) {
        if (!remainingQueued) {
          cmp.status = "completed";
          cmp.completed_at = timestamp;
        }
        cmp.updated_at = timestamp;
        refreshDemoCampaignCounts(state, cid);
        saveDemoState(state);
      }
      const execution = demoCampaignExecutionFor(state, cid);
      if (!execution) {
        throw new ApiError(
          404,
          "Campaign execution not found",
          "not_found"
        );
      }
      return ok({ ...execution, processed_count: processedCount });
    }

    const cmpExecMatch = subPath.match(/^\/campaigns\/([^/]+)\/execution$/);
    if (cmpExecMatch && method === "GET") {
      const execution = demoCampaignExecutionFor(state, cmpExecMatch[1]);
      if (!execution) {
        throw new ApiError(404, "Campaign execution not found", "not_found");
      }
      return ok(execution);
    }

    const cmpDelAttemptsMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/delivery-attempts$/
    );
    if (cmpDelAttemptsMatch && method === "GET") {
      return ok(demoDeliveryAttemptsFor(state, cmpDelAttemptsMatch[1]));
    }

    const cmpExecActionMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/execution\/(pause|resume|cancel|recover)$/
    );
    if (cmpExecActionMatch && method === "POST") {
      const [, cid, action] = cmpExecActionMatch;
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      if (action === "recover") {
        assertPermission(account.role, "deliveries:manage");
        return ok({
          recovered_count: 0,
          message: "No stale simulated delivery attempts were found.",
        });
      }
      const execution = demoCampaignExecutionFor(state, cid);
      if (!execution) {
        throw new ApiError(404, "Campaign execution not found", "not_found");
      }
      const timestamp = nowIso();
      if (action === "pause") {
        assertPermission(account.role, "campaigns:pause");
        if (cmp.status !== "active") {
          throw new ApiError(
            409,
            "Only active campaign executions can be paused.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "paused";
        cmp.paused_at = timestamp;
      } else if (action === "resume") {
        assertPermission(account.role, "campaigns:resume");
        if (cmp.status !== "paused") {
          throw new ApiError(
            409,
            "Only paused campaign executions can be resumed.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "active";
        cmp.paused_at = null;
      } else if (action === "cancel") {
        assertPermission(account.role, "campaigns:cancel");
        if (!["active", "paused"].includes(cmp.status)) {
          throw new ApiError(
            409,
            "Only active or paused campaign executions can be cancelled.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "cancelled";
        cmp.cancelled_at = timestamp;
      }
      cmp.updated_at = timestamp;
      saveDemoState(state);
      const updated = demoCampaignExecutionFor(state, cid);
      if (!updated) {
        throw new ApiError(404, "Campaign execution not found", "not_found");
      }
      return ok(updated);
    }

    const cmpSenderMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/sender-account$/
    );
    if (
      cmpSenderMatch &&
      (method === "PUT" || method === "PATCH")
    ) {
      assertPermission(account.role, "campaigns:manage");
      const cmp = state.campaigns.find(
        (campaign) => campaign.id === cmpSenderMatch[1]
      );
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const sender = state.senderAccounts.find(
        (account) =>
          account.id === payload.sender_account_id &&
          account.workspace_id === workspaceId
      );
      if (!sender) {
        throw new ApiError(
          422,
          "Sending identity not found in this workspace.",
          "campaign_validation_error"
        );
      }
      if (sender.account_status !== "active") {
        throw new ApiError(
          422,
          "The selected sending identity is suspended.",
          "campaign_validation_error"
        );
      }
      if (sender.connection_status !== "connected") {
        throw new ApiError(
          422,
          "The selected sending identity does not have a current successful connection test.",
          "campaign_validation_error"
        );
      }
      const timestamp = nowIso();
      applyDemoCampaignMaterialChange(state, cmp, timestamp);
      cmp.sender_account_id = sender.id;
      refreshDemoCampaignCounts(state, cmp.id);
      saveDemoState(state);
      return ok(cmp);
    }

    const cmpActivateMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/activate$/
    );
    if (cmpActivateMatch && method === "POST") {
      assertPermission(account.role, "campaigns:activate");
      const cid = cmpActivateMatch[1];
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      if (cmp.status !== "approved") {
        throw new ApiError(
          409,
          "Only approved campaigns can be activated.",
          "campaign_state_conflict"
        );
      }
      const sender = state.senderAccounts.find(
        (account) => account.id === cmp.sender_account_id
      );
      if (!sender) {
        throw new ApiError(
          422,
          "Assign an active, connected sending identity before activation.",
          "delivery_validation_error"
        );
      }
      if (
        sender.account_status !== "active" ||
        sender.connection_status !== "connected"
      ) {
        throw new ApiError(
          422,
          "The assigned sending identity is not active and connected.",
          "delivery_validation_error"
        );
      }
      const recipients = state.campaignRecipients[cid] ?? [];
      if (recipients.some((recipient) => recipient.status === "pending_review")) {
        throw new ApiError(
          422,
          "Review pending recipients before campaign activation.",
          "delivery_validation_error"
        );
      }
      const approved = recipients.filter(
        (recipient) => recipient.status === "approved"
      );
      if (approved.length === 0) {
        throw new ApiError(
          422,
          "No approved recipients are available for delivery.",
          "delivery_validation_error"
        );
      }
      for (const recipient of approved) {
        const draft = (state.messageDrafts[cid] ?? []).find(
          (item) => item.recipient_id === recipient.id
        );
        if (!draft?.subject.trim() || !draft?.body.trim()) {
          throw new ApiError(
            422,
            "A non-empty message draft is required for every approved recipient.",
            "delivery_validation_error"
          );
        }
      }
      const timestamp = nowIso();
      for (const recipient of approved) {
        recipient.status = "queued";
        recipient.updated_at = timestamp;
      }
      cmp.status = "active";
      cmp.paused_at = null;
      cmp.cancelled_at = null;
      cmp.completed_at = null;
      cmp.updated_at = timestamp;
      refreshDemoCampaignCounts(state, cid);
      saveDemoState(state);
      const execution = demoCampaignExecutionFor(state, cid);
      if (!execution) {
        throw new ApiError(404, "Campaign execution not found", "not_found");
      }
      return ok(execution);
    }

    const cmpActionMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/(submit-review|submit|approve|reject|pause|resume|cancel)$/
    );
    if (cmpActionMatch && method === "POST") {
      const [, cid, action] = cmpActionMatch;
      const cmp = state.campaigns.find((campaign) => campaign.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      const timestamp = nowIso();
      const recipients = state.campaignRecipients[cid] ?? [];
      if (action === "submit" || action === "submit-review") {
        assertPermission(account.role, "campaigns:manage");
        if (cmp.status !== "draft") {
          throw new ApiError(
            409,
            "Only draft campaigns can be submitted.",
            "campaign_state_conflict"
          );
        }
        if (recipients.some((item) => item.status === "pending_review")) {
          throw new ApiError(
            422,
            "Review pending recipients before submission.",
            "campaign_validation_error"
          );
        }
        const approved = recipients.filter(
          (item) => item.status === "approved"
        );
        if (approved.length === 0) {
          throw new ApiError(
            422,
            "At least one approved recipient is required.",
            "campaign_validation_error"
          );
        }
        for (const recipient of approved) {
          const draft = (state.messageDrafts[cid] ?? []).find(
            (item) => item.recipient_id === recipient.id
          );
          if (!draft?.subject.trim() || !draft?.body.trim()) {
            throw new ApiError(
              422,
              `A non-empty message draft is required for ${recipient.recipient_name}.`,
              "campaign_validation_error"
            );
          }
        }
        cmp.status = "in_review";
        cmp.submitted_at = timestamp;
      } else if (action === "approve" || action === "reject") {
        assertPermission(account.role, "campaigns:approve");
        if (cmp.status !== "in_review") {
          throw new ApiError(
            409,
            "Only campaigns in review can be approved or rejected.",
            "campaign_state_conflict"
          );
        }
        const approval: CampaignApproval = {
          id: newId("apr"),
          campaign_id: cid,
          campaign_revision: cmp.revision,
          sender_account_id: cmp.sender_account_id,
          approver_membership_id: null,
          status: action === "approve" ? "approved" : "rejected",
          comment: (payload.comment as string | null) ?? null,
          decided_at: timestamp,
          invalidated_at: null,
          created_at: timestamp,
        };
        cmp.latest_approval = approval;
        if (action === "approve") {
          cmp.status = "approved";
          cmp.approved_at = timestamp;
        } else {
          cmp.status = "draft";
          cmp.revision += 1;
          cmp.submitted_at = null;
          cmp.approved_at = null;
        }
      } else if (action === "pause") {
        assertPermission(account.role, "campaigns:pause");
        if (cmp.status !== "active") {
          throw new ApiError(
            409,
            "Only active campaigns can be paused.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "paused";
        cmp.paused_at = timestamp;
      } else if (action === "resume") {
        assertPermission(account.role, "campaigns:resume");
        if (cmp.status !== "paused") {
          throw new ApiError(
            409,
            "Only paused campaigns can be resumed.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "active";
        cmp.paused_at = null;
      } else if (action === "cancel") {
        assertPermission(account.role, "campaigns:cancel");
        if (["completed", "cancelled"].includes(cmp.status)) {
          throw new ApiError(
            409,
            "Completed or cancelled campaigns cannot be cancelled again.",
            "campaign_state_conflict"
          );
        }
        cmp.status = "cancelled";
        cmp.cancelled_at = timestamp;
      }
      cmp.updated_at = timestamp;
      refreshDemoCampaignCounts(state, cid);
      saveDemoState(state);
      return ok(cmp);
    }

    const cmpIdMatch = subPath.match(/^\/campaigns\/([^/]+)$/);
    if (cmpIdMatch) {
      const cmp = state.campaigns.find(
        (campaign) => campaign.id === cmpIdMatch[1]
      );
      if (method === "GET") {
        if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
        return ok(cmp);
      }
      if (method === "PATCH") {
        assertPermission(account.role, "campaigns:manage");
        if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
        const timestamp = nowIso();
        applyDemoCampaignMaterialChange(state, cmp, timestamp);
        if ("name" in payload && typeof payload.name === "string") {
          const name = payload.name.trim();
          if (!name) {
            throw new ApiError(
              422,
              "Campaign name is required",
              "validation_error"
            );
          }
          cmp.name = name;
        }
        if ("description" in payload) {
          const description =
            typeof payload.description === "string"
              ? payload.description.trim() || null
              : null;
          cmp.description = description;
        }
        cmp.updated_at = timestamp;
        refreshDemoCampaignCounts(state, cmp.id);
        saveDemoState(state);
        return ok(cmp);
      }
    }

    // Conversations
    const actorMembershipId = `demo-${account.id}`;
    const appendConversationAudit = (
      conversationId: string,
      eventType: string,
      eventData: Record<string, unknown>
    ) => {
      const event: ConversationAuditEvent = {
        id: newId("aud"),
        workspace_id: workspaceId,
        event_type: eventType,
        actor_user_id: `demo-user-${account.id}`,
        target_type: "conversation",
        target_id: conversationId,
        event_data: eventData,
        created_at: nowIso(),
      };
      state.conversationAudit[conversationId] = [
        event,
        ...(state.conversationAudit[conversationId] ?? []),
      ];
    };
    const findConversationOr404 = (conversationId: string): Conversation => {
      const cnv = state.conversations.find(
        (item) => item.id === conversationId && item.workspace_id === workspaceId
      );
      if (!cnv) {
        throw new ApiError(404, "Conversation not found", "not_found");
      }
      return cnv;
    };
    const assertConversationActive = (cnv: Conversation) => {
      if (cnv.status === "closed") {
        throw new ApiError(
          409,
          "Closed conversations cannot be changed without reopening them.",
          "conversation_state_conflict"
        );
      }
    };
    const conversationStatusFromActivity = (
      cnv: Conversation
    ): Conversation["status"] => {
      if (cnv.last_inbound_at) return "replied";
      if (cnv.last_outbound_at) return "awaiting_reply";
      return "open";
    };
    const latestInboundMessageId = (conversationId: string): string | null => {
      const messages = [...(state.conversationMessages[conversationId] ?? [])]
        .filter(
          (message) =>
            message.direction === "inbound" &&
            Boolean(message.inbound_message_id)
        )
        .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
      return messages.at(-1)?.inbound_message_id ?? null;
    };

    if (subPath === "/conversations" && method === "GET") {
      const statusFilter = query.get("status");
      const associationFilter = query.get("association_status");
      const contactFilter = query.get("contact_id");
      const campaignFilter = query.get("campaign_id");
      const organisationFilter = query.get("organisation_id");
      const needsReviewFilter = query.get("needs_review");
      const limitRaw = Number(query.get("limit") ?? 50);
      const offsetRaw = Number(query.get("offset") ?? 0);
      const pageLimit = Math.min(
        Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50, 1),
        200
      );
      const pageOffset = Math.max(
        Number.isFinite(offsetRaw) ? Math.floor(offsetRaw) : 0,
        0
      );
      const filtered = state.conversations
        .filter((cnv) => cnv.workspace_id === workspaceId)
        .filter((cnv) => !statusFilter || cnv.status === statusFilter)
        .filter(
          (cnv) =>
            !associationFilter ||
            cnv.association_status === associationFilter
        )
        .filter((cnv) => !contactFilter || cnv.contact_id === contactFilter)
        .filter((cnv) => !campaignFilter || cnv.campaign_id === campaignFilter)
        .filter(
          (cnv) =>
            !organisationFilter || cnv.organisation_id === organisationFilter
        )
        .filter((cnv) => {
          if (needsReviewFilter !== "true" && needsReviewFilter !== "false") {
            return true;
          }
          return cnv.needs_review === (needsReviewFilter === "true");
        })
        .sort((a, b) =>
          (b.last_message_at ?? b.created_at).localeCompare(
            a.last_message_at ?? a.created_at
          )
        );
      const page = filtered.slice(pageOffset, pageOffset + pageLimit);
      return ok(page, filtered.length);
    }

    const cnvMsgMatch = subPath.match(/^\/conversations\/([^/]+)\/messages$/);
    if (cnvMsgMatch && method === "GET") {
      findConversationOr404(cnvMsgMatch[1]);
      const msgs = state.conversationMessages[cnvMsgMatch[1]] ?? [];
      return ok(msgs, msgs.length);
    }

    const cnvClsMatch = subPath.match(/^\/conversations\/([^/]+)\/classifications$/);
    if (cnvClsMatch) {
      const cnv = findConversationOr404(cnvClsMatch[1]);
      if (method === "GET") {
        return ok(state.replyClassifications[cnv.id] ?? []);
      }
      if (method === "POST") {
        assertPermission(account.role, "conversations:manage");
        assertConversationActive(cnv);
        const requestedInbound =
          typeof payload.inbound_message_id === "string"
            ? payload.inbound_message_id
            : null;
        if (
          requestedInbound &&
          !(state.conversationMessages[cnv.id] ?? []).some(
            (message) =>
              message.inbound_message_id === requestedInbound &&
              message.direction === "inbound"
          )
        ) {
          throw new ApiError(
            422,
            "Inbound message is not linked to this conversation.",
            "conversation_validation_error"
          );
        }
        const targetInbound =
          requestedInbound ?? latestInboundMessageId(cnv.id);
        const category = (payload.category as ReplyClassification["category"]) ?? "uncertain";
        const notes = (payload.notes as string | null) ?? null;
        const now = nowIso();
        const existing = (state.replyClassifications[cnv.id] ?? []).find(
          (item) => item.inbound_message_id === targetInbound
        );
        const cls: ReplyClassification = {
          id: existing?.id ?? newId("cls"),
          workspace_id: workspaceId,
          conversation_id: cnv.id,
          inbound_message_id: targetInbound,
          category,
          source: "manual",
          confidence: null,
          notes,
          reviewer_membership_id: actorMembershipId,
          classified_at: existing?.classified_at ?? now,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        const others = (state.replyClassifications[cnv.id] ?? []).filter(
          (item) => item.inbound_message_id !== targetInbound
        );
        state.replyClassifications[cnv.id] = [cls, ...others];
        if (category === "uncertain") {
          cnv.needs_review = true;
          cnv.status = "needs_review";
        }
        cnv.updated_at = now;
        if (cnv.campaign_recipient_id) {
          const recipient = Object.values(state.campaignRecipients)
            .flat()
            .find(
              (item) =>
                item.id === cnv.campaign_recipient_id &&
                item.workspace_id === workspaceId
            );
          if (recipient && category !== "uncertain") {
            if (category === "unsubscribe" || category === "complaint") {
              recipient.status = "opted_out";
              recipient.follow_up_blocked = true;
              recipient.follow_up_block_reason =
                "Conversation classified as unsubscribe or complaint in demo.";
              recipient.follow_up_blocked_at = now;
            } else if (category === "bounce_delivery_failure") {
              recipient.status = "excluded";
              recipient.follow_up_blocked = true;
              recipient.follow_up_block_reason =
                "Conversation classified as a bounce delivery failure in demo.";
              recipient.follow_up_blocked_at = now;
            } else {
              recipient.status = "replied";
              recipient.follow_up_blocked = true;
              recipient.follow_up_block_reason =
                "Confirmed reply recorded in demo.";
              recipient.follow_up_blocked_at = now;
            }
            recipient.updated_at = now;
          }
        }
        appendConversationAudit(
          cnv.id,
          existing
            ? "conversation_classification_corrected"
            : "conversation_classification_recorded",
          { category, inbound_message_id: targetInbound }
        );
        saveDemoState(state);
        return ok(cls);
      }
    }

    const cnvAuditMatch = subPath.match(/^\/conversations\/([^/]+)\/audit$/);
    if (cnvAuditMatch && method === "GET") {
      findConversationOr404(cnvAuditMatch[1]);
      return ok(state.conversationAudit[cnvAuditMatch[1]] ?? []);
    }

    const cnvStatusMatch = subPath.match(/^\/conversations\/([^/]+)\/status$/);
    if (cnvStatusMatch && method === "PATCH") {
      assertPermission(account.role, "conversations:manage");
      const cnv = findConversationOr404(cnvStatusMatch[1]);
      const nextStatus = payload.status as Conversation["status"] | undefined;
      if (!nextStatus) {
        throw new ApiError(
          422,
          "A conversation status is required.",
          "conversation_validation_error"
        );
      }
      if (cnv.status === "closed" && nextStatus !== "open") {
        throw new ApiError(
          409,
          "A closed conversation must be reopened before it can be changed.",
          "conversation_state_conflict"
        );
      }
      const previous = cnv.status;
      cnv.status = nextStatus;
      cnv.updated_at = nowIso();
      appendConversationAudit(cnv.id, "conversation_status_updated", {
        from: previous,
        to: nextStatus,
      });
      saveDemoState(state);
      return ok(cnv);
    }

    const cnvReviewMatch = subPath.match(/^\/conversations\/([^/]+)\/review$/);
    if (cnvReviewMatch && method === "POST") {
      assertPermission(account.role, "conversations:manage");
      const cnv = findConversationOr404(cnvReviewMatch[1]);
      assertConversationActive(cnv);
      const note =
        typeof payload.note === "string" && payload.note.trim()
          ? payload.note.trim().slice(0, 1000)
          : "Association marked for review.";
      cnv.status = "needs_review";
      cnv.association_status = "ambiguous";
      cnv.needs_review = true;
      cnv.association_notes = note;
      cnv.updated_at = nowIso();
      appendConversationAudit(
        cnv.id,
        "conversation_association_marked_review",
        { needs_review: true }
      );
      saveDemoState(state);
      return ok(cnv);
    }

    const cnvResolveMatch = subPath.match(
      /^\/conversations\/([^/]+)\/resolve-association$/
    );
    if (cnvResolveMatch && method === "POST") {
      assertPermission(account.role, "conversations:manage");
      const cnv = findConversationOr404(cnvResolveMatch[1]);
      assertConversationActive(cnv);
      const hasField = (key: string) =>
        Object.prototype.hasOwnProperty.call(payload, key);
      const associationFields = [
        "contact_id",
        "campaign_id",
        "campaign_recipient_id",
      ].filter(hasField);
      if (associationFields.length === 0) {
        throw new ApiError(
          422,
          "At least one of contact_id, campaign_id or campaign_recipient_id is required.",
          "conversation_validation_error"
        );
      }
      const requestedContactId =
        hasField("contact_id") && typeof payload.contact_id === "string"
          ? payload.contact_id
          : null;
      const requestedCampaignId =
        hasField("campaign_id") && typeof payload.campaign_id === "string"
          ? payload.campaign_id
          : null;
      const requestedRecipientId =
        hasField("campaign_recipient_id") &&
        typeof payload.campaign_recipient_id === "string"
          ? payload.campaign_recipient_id
          : null;
      const contact =
        requestedContactId !== null
          ? state.contacts.find((item) => item.id === requestedContactId) ?? null
          : null;
      if (requestedContactId !== null && !contact) {
        throw new ApiError(
          422,
          "Contact not found in this workspace.",
          "conversation_validation_error"
        );
      }
      if (requestedContactId !== null && contact) {
        cnv.contact_id = contact.id;
        cnv.organisation_id =
          contact.current_employment?.organisation_id ?? null;
        cnv.contact_name = contact.full_name;
        const organisation = state.organisations.find(
          (item) => item.id === cnv.organisation_id
        );
        cnv.organisation_name = organisation?.name ?? null;
      } else if (hasField("contact_id")) {
        cnv.contact_id = null;
        cnv.organisation_id = null;
        cnv.contact_name = null;
        cnv.organisation_name = null;
      }

      let campaign = null as (typeof state.campaigns)[number] | null;
      if (hasField("campaign_id")) {
        if (requestedCampaignId !== null) {
          campaign =
            state.campaigns.find(
              (item) =>
                item.id === requestedCampaignId &&
                item.workspace_id === workspaceId
            ) ?? null;
          if (!campaign) {
            throw new ApiError(
              422,
              "Campaign not found in this workspace.",
              "conversation_validation_error"
            );
          }
          cnv.campaign_id = campaign.id;
          cnv.campaign_name = campaign.name;
        } else {
          cnv.campaign_id = null;
          cnv.campaign_name = null;
        }
      }

      let recipient = null as CampaignRecipient | null;
      if (
        hasField("campaign_recipient_id") &&
        requestedRecipientId !== null
      ) {
        recipient =
          Object.values(state.campaignRecipients)
            .flat()
            .find(
              (item) =>
                item.id === requestedRecipientId &&
                item.workspace_id === workspaceId
            ) ?? null;
        if (!recipient) {
          throw new ApiError(
            422,
            "Campaign recipient is not valid for this workspace.",
            "conversation_validation_error"
          );
        }
        if (
          cnv.campaign_id !== null &&
          recipient.campaign_id !== cnv.campaign_id
        ) {
          throw new ApiError(
            422,
            "Campaign recipient does not belong to the selected campaign.",
            "conversation_validation_error"
          );
        }
        cnv.campaign_recipient_id = recipient.id;
      } else if (hasField("campaign_recipient_id")) {
        cnv.campaign_recipient_id = null;
      }

      if (cnv.campaign_recipient_id !== null) {
        const linkedRecipient =
          recipient ??
          Object.values(state.campaignRecipients)
            .flat()
            .find(
              (item) =>
                item.id === cnv.campaign_recipient_id &&
                item.workspace_id === workspaceId
            );
        if (!linkedRecipient) {
          throw new ApiError(
            422,
            "Campaign recipient is not valid for this workspace.",
            "conversation_validation_error"
          );
        }
        if (cnv.campaign_id === null) {
          const linkedCampaign = state.campaigns.find(
            (item) => item.id === linkedRecipient.campaign_id
          );
          if (!linkedCampaign) {
            throw new ApiError(
              422,
              "Campaign not found in this workspace.",
              "conversation_validation_error"
            );
          }
          cnv.campaign_id = linkedCampaign.id;
          cnv.campaign_name = linkedCampaign.name;
        } else if (cnv.campaign_id !== linkedRecipient.campaign_id) {
          throw new ApiError(
            422,
            "Campaign recipient does not belong to the selected campaign.",
            "conversation_validation_error"
          );
        }
        if (cnv.contact_id === null) {
          const recipientContact = state.contacts.find(
            (item) => item.id === linkedRecipient.contact_id
          );
          cnv.contact_id = linkedRecipient.contact_id;
          cnv.contact_name = recipientContact?.full_name ?? null;
          cnv.organisation_id =
            recipientContact?.current_employment?.organisation_id ?? null;
          const organisation = state.organisations.find(
            (item) => item.id === cnv.organisation_id
          );
          cnv.organisation_name = organisation?.name ?? null;
        } else if (cnv.contact_id !== linkedRecipient.contact_id) {
          throw new ApiError(
            422,
            "Campaign recipient does not match the selected contact.",
            "conversation_validation_error"
          );
        }
        const hasInbound = (state.conversationMessages[cnv.id] ?? []).some(
          (message) => message.direction === "inbound"
        );
        if (hasInbound && !linkedRecipient.follow_up_blocked) {
          const now = nowIso();
          linkedRecipient.status = "replied";
          linkedRecipient.follow_up_blocked = true;
          linkedRecipient.follow_up_block_reason =
            "Inbound reply associated with campaign recipient during review in demo.";
          linkedRecipient.follow_up_blocked_at = now;
          linkedRecipient.updated_at = now;
        }
      }

      cnv.association_status = "reviewed";
      cnv.needs_review = false;
      cnv.association_notes =
        typeof payload.note === "string" && payload.note.trim()
          ? payload.note.trim().slice(0, 1000)
          : "Association resolved by review.";
      cnv.status = conversationStatusFromActivity(cnv);
      cnv.updated_at = nowIso();
      appendConversationAudit(cnv.id, "conversation_association_resolved", {
        contact_id: cnv.contact_id,
        campaign_id: cnv.campaign_id,
        campaign_recipient_id: cnv.campaign_recipient_id,
      });
      saveDemoState(state);
      return ok(cnv);
    }

    const cnvNoContactMatch = subPath.match(
      /^\/conversations\/([^/]+)\/no-contact$/
    );
    if (cnvNoContactMatch && method === "POST") {
      assertPermission(account.role, "conversations:manage");
      const cnv = findConversationOr404(cnvNoContactMatch[1]);
      assertConversationActive(cnv);
      const now = nowIso();
      const inboundMessageId = latestInboundMessageId(cnv.id);
      const notes =
        typeof payload.notes === "string" && payload.notes.trim()
          ? payload.notes.trim()
          : "Explicit no-contact decision recorded by an authorised user in demo.";
      const existing = (state.replyClassifications[cnv.id] ?? []).find(
        (item) => item.inbound_message_id === inboundMessageId
      );
      const cls: ReplyClassification = {
        id: existing?.id ?? newId("cls"),
        workspace_id: workspaceId,
        conversation_id: cnv.id,
        inbound_message_id: inboundMessageId,
        category: "unsubscribe",
        source: "manual",
        confidence: null,
        notes,
        reviewer_membership_id: actorMembershipId,
        classified_at: existing?.classified_at ?? now,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      const others = (state.replyClassifications[cnv.id] ?? []).filter(
        (item) => item.inbound_message_id !== inboundMessageId
      );
      state.replyClassifications[cnv.id] = [cls, ...others];
      let recipient: CampaignRecipient | undefined;
      if (cnv.campaign_recipient_id) {
        recipient = Object.values(state.campaignRecipients)
          .flat()
          .find(
            (item) =>
              item.id === cnv.campaign_recipient_id &&
              item.workspace_id === workspaceId
          );
        if (recipient) {
          recipient.status = "opted_out";
          recipient.follow_up_blocked = true;
          recipient.follow_up_block_reason =
            "Explicit no-contact decision recorded in demo.";
          recipient.follow_up_blocked_at = now;
          recipient.updated_at = now;
        }
      }
      cnv.status = "closed";
      cnv.needs_review = false;
      cnv.updated_at = now;
      appendConversationAudit(cnv.id, "conversation_no_contact_recorded", {
        campaign_recipient_id: recipient?.id ?? null,
        suppression: true,
      });
      saveDemoState(state);
      return ok(cnv);
    }

    const cnvIdMatch = subPath.match(/^\/conversations\/([^/]+)$/);
    if (cnvIdMatch && method === "GET") {
      const cnv = findConversationOr404(cnvIdMatch[1]);
      return ok(cnv);
    }

    // Opportunities
    const appendOpportunityEvent = (
      opportunityId: string,
      eventType: string,
      eventData: Record<string, unknown>
    ) => {
      const event: OpportunityHistoryEvent = {
        id: newId("hist"),
        workspace_id: workspaceId,
        actor_user_id: `demo-user-${account.id}`,
        event_type: eventType,
        target_type: "opportunity",
        target_id: opportunityId,
        event_data: eventData,
        created_at: nowIso(),
      };
      state.opportunityHistory[opportunityId] = [
        ...(state.opportunityHistory[opportunityId] ?? []),
        event,
      ];
    };
    const findOpportunityOr404 = (opportunityId: string): Opportunity => {
      const opp = state.opportunities.find(
        (item) =>
          item.id === opportunityId && item.workspace_id === workspaceId
      );
      if (!opp) {
        throw new ApiError(404, "Opportunity not found", "not_found");
      }
      return opp;
    };
    const opportunityIsClosed = (opp: Opportunity) =>
      opp.status === "won" ||
      opp.status === "lost" ||
      opp.status === "disqualified";
    const validStage = (value: unknown): value is OpportunityStage =>
      typeof value === "string" &&
      [
        "discovery",
        "initial_contact",
        "needs_assessment",
        "proposal",
        "negotiation",
        "closed",
      ].includes(value);
    const repeatableId = (value: unknown): string | null =>
      typeof value === "string" && value.trim() ? value.trim() : null;
    const cleanCurrency = (value: unknown): string | null => {
      if (value === null || value === undefined) return null;
      const cleaned = String(value).trim().toUpperCase();
      if (cleaned === "") return null;
      if (!/^[A-Z]{3}$/.test(cleaned)) {
        throw new ApiError(
          422,
          "Currency must be a 3-letter ISO code.",
          "opportunity_validation_error"
        );
      }
      return cleaned;
    };
    const cleanEstimatedValue = (value: unknown): string | null => {
      if (value === null || value === undefined) return null;
      const cleaned = String(value).trim();
      if (cleaned === "") return null;
      const numeric = Number(cleaned);
      if (!Number.isFinite(numeric) || numeric < 0) {
        throw new ApiError(
          422,
          "Estimated value must be a non-negative number.",
          "opportunity_validation_error"
        );
      }
      return cleaned;
    };
    const validateOpportunityReferences = (
      leadId: string | null,
      conversationId: string | null,
      organisationId: string | null,
      contactId: string | null
    ) => {
      const lead = leadId
        ? state.leads.find((item) => item.id === leadId) ?? null
        : null;
      if (leadId && !lead) {
        throw new ApiError(422, "Workspace lead not found.", "opportunity_validation_error");
      }
      const conversation = conversationId
        ? state.conversations.find(
            (item) =>
              item.id === conversationId && item.workspace_id === workspaceId
          ) ?? null
        : null;
      if (conversationId && !conversation) {
        throw new ApiError(
          422,
          "Source conversation not found.",
          "opportunity_validation_error"
        );
      }
      return { lead, conversation, organisationId, contactId };
    };

    if (subPath === "/opportunities") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const stageFilter = query.get("stage");
        const search = (query.get("search") ?? "").trim().toLowerCase();
        const limitRaw = Number(query.get("limit") ?? 50);
        const offsetRaw = Number(query.get("offset") ?? 0);
        const pageLimit = Math.min(
          Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50, 1),
          200
        );
        const pageOffset = Math.max(
          Number.isFinite(offsetRaw) ? Math.floor(offsetRaw) : 0,
          0
        );
        const filtered = state.opportunities
          .filter((opp) => opp.workspace_id === workspaceId)
          .filter((opp) => !statusFilter || opp.status === statusFilter)
          .filter((opp) => !stageFilter || opp.stage === stageFilter)
          .filter(
            (opp) => !search || opp.title.toLowerCase().includes(search)
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        const page = filtered.slice(pageOffset, pageOffset + pageLimit);
        return ok(page, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "opportunities:manage");
        const confirmQualified = Boolean(payload.confirm_qualified);
        const qualificationReason =
          typeof payload.qualification_reason === "string"
            ? payload.qualification_reason.trim()
            : "";
        if (confirmQualified) {
          assertPermission(account.role, "opportunities:qualify");
          if (qualificationReason.length < 3) {
            throw new ApiError(
              422,
              "A qualification reason is required to confirm qualification.",
              "opportunity_validation_error"
            );
          }
        }
        const title =
          typeof payload.title === "string" ? payload.title.trim() : "";
        if (!title) {
          throw new ApiError(
            422,
            "Opportunity title cannot be blank.",
            "opportunity_validation_error"
          );
        }
        const requestedLeadId = repeatableId(payload.workspace_lead_id);
        const requestedConversationId = repeatableId(
          payload.source_conversation_id
        );
        const requestedOrganisationId = repeatableId(payload.organisation_id);
        const requestedContactId = repeatableId(payload.contact_id);
        if (
          !requestedLeadId &&
          !requestedConversationId &&
          !requestedOrganisationId &&
          !requestedContactId
        ) {
          throw new ApiError(
            422,
            "An opportunity must reference at least a lead, conversation, organisation, or contact.",
            "opportunity_validation_error"
          );
        }
        const stage = validStage(payload.stage)
          ? payload.stage
          : "discovery";
        if (stage === "closed") {
          throw new ApiError(
            422,
            "New opportunities cannot be created directly in the closed stage.",
            "opportunity_validation_error"
          );
        }
        const currency = cleanCurrency(payload.currency);
        const estimatedValue = cleanEstimatedValue(payload.estimated_value);
        if (estimatedValue !== null && !currency) {
          throw new ApiError(
            422,
            "Currency is required when estimated value is provided.",
            "opportunity_validation_error"
          );
        }
        const references = validateOpportunityReferences(
          requestedLeadId,
          requestedConversationId,
          requestedOrganisationId,
          requestedContactId
        );
        const { lead, conversation } = references;
        const resolvedOrganisationId =
          requestedOrganisationId ??
          lead?.organisation_id ??
          conversation?.organisation_id ??
          null;
        const resolvedContactId =
          requestedContactId ??
          lead?.contact_id ??
          conversation?.contact_id ??
          null;
        if (
          resolvedOrganisationId &&
          !state.organisations.some(
            (item) => item.id === resolvedOrganisationId
          )
        ) {
          throw new ApiError(
            422,
            "Organisation not found.",
            "opportunity_validation_error"
          );
        }
        if (
          resolvedContactId &&
          !state.contacts.some((item) => item.id === resolvedContactId)
        ) {
          throw new ApiError(
            422,
            "Contact not found.",
            "opportunity_validation_error"
          );
        }
        if (conversation) {
          const existing = state.opportunities.find(
            (item) =>
              item.workspace_id === workspaceId &&
              item.source_conversation_id === conversation.id &&
              (item.status === "open" || item.status === "qualified")
          );
          if (existing) {
            throw new ApiError(
              409,
              `An active opportunity already exists for this conversation (${existing.id}).`,
              "opportunity_duplicate",
              undefined,
              { existing_id: existing.id }
            );
          }
        }
        if (lead && !Boolean(payload.allow_duplicate)) {
          const existing = state.opportunities.find(
            (item) =>
              item.workspace_id === workspaceId &&
              item.workspace_lead_id === lead.id &&
              (item.status === "open" || item.status === "qualified")
          );
          if (existing) {
            throw new ApiError(
              409,
              `An active opportunity already exists for this lead (${existing.id}). Set allow_duplicate=true for a distinct engagement.`,
              "opportunity_duplicate",
              undefined,
              { existing_id: existing.id }
            );
          }
        }
        const timestamp = nowIso();
        const opp: Opportunity = {
          id: newId("opp"),
          workspace_id: workspaceId,
          workspace_lead_id: lead?.id ?? null,
          organisation_id: resolvedOrganisationId,
          contact_id: resolvedContactId,
          source_conversation_id: conversation?.id ?? null,
          title,
          description:
            typeof payload.description === "string" && payload.description.trim()
              ? payload.description.trim()
              : null,
          qualification_reason: confirmQualified
            ? qualificationReason
            : null,
          outcome_reason: null,
          estimated_value: estimatedValue,
          currency: estimatedValue !== null ? currency : currency ?? null,
          status: confirmQualified ? "qualified" : "open",
          stage,
          owner_membership_id: repeatableId(payload.owner_membership_id),
          created_by_membership_id: actorMembershipId,
          confirmed_by_membership_id: confirmQualified
            ? actorMembershipId
            : null,
          closed_by_membership_id: null,
          qualified_at: confirmQualified ? timestamp : null,
          won_at: null,
          lost_at: null,
          closed_at: null,
          created_at: timestamp,
          updated_at: timestamp,
        };
        state.opportunities.unshift(opp);
        appendOpportunityEvent(opp.id, "opportunity_created", {
          status: opp.status,
          stage: opp.stage,
          workspace_lead_id: opp.workspace_lead_id,
          source_conversation_id: opp.source_conversation_id,
          confirmed_by_membership_id: opp.confirmed_by_membership_id,
        });
        saveDemoState(state);
        return ok(opp);
      }
    }

    const oppHistMatch = subPath.match(/^\/opportunities\/([^/]+)\/history$/);
    if (oppHistMatch && method === "GET") {
      findOpportunityOr404(oppHistMatch[1]);
      return ok(state.opportunityHistory[oppHistMatch[1]] ?? []);
    }

    const oppActionMatch = subPath.match(
      /^\/opportunities\/([^/]+)\/(stage|qualify|won|lost|disqualify|reopen)$/
    );
    if (oppActionMatch && method === "POST") {
      const [, oid, action] = oppActionMatch;
      const opp = findOpportunityOr404(oid);
      const timestamp = nowIso();
      if (action === "stage") {
        assertPermission(account.role, "opportunities:manage");
        if (opportunityIsClosed(opp)) {
          throw new ApiError(
            409,
            "Cannot change stage of a closed opportunity.",
            "opportunity_state_conflict"
          );
        }
        if (!validStage(payload.stage)) {
          throw new ApiError(
            422,
            "A valid stage is required.",
            "opportunity_validation_error"
          );
        }
        if (payload.stage === "closed") {
          throw new ApiError(
            409,
            "Use won, lost, or disqualify actions to move an opportunity to closed.",
            "opportunity_state_conflict"
          );
        }
        if (opp.stage === payload.stage) return ok(opp);
        const previousStage = opp.stage;
        opp.stage = payload.stage;
        opp.updated_at = timestamp;
        appendOpportunityEvent(opp.id, "opportunity_stage_changed", {
          previous_stage: previousStage,
          new_stage: payload.stage,
          reason:
            typeof payload.reason === "string" && payload.reason.trim()
              ? payload.reason.trim()
              : null,
        });
      } else if (action === "qualify") {
        assertPermission(account.role, "opportunities:qualify");
        if (opportunityIsClosed(opp)) {
          throw new ApiError(
            409,
            "Cannot qualify a closed opportunity.",
            "opportunity_state_conflict"
          );
        }
        if (opp.status === "qualified") {
          throw new ApiError(
            409,
            "Opportunity is already confirmed as qualified.",
            "opportunity_state_conflict"
          );
        }
        const reason =
          typeof payload.qualification_reason === "string"
            ? payload.qualification_reason.trim()
            : "";
        if (reason.length < 3) {
          throw new ApiError(
            422,
            "Qualification reason is required.",
            "opportunity_validation_error"
          );
        }
        const previousStatus = opp.status;
        opp.status = "qualified";
        opp.qualification_reason = reason;
        opp.confirmed_by_membership_id = actorMembershipId;
        opp.qualified_at = timestamp;
        if (opp.stage === "discovery") opp.stage = "needs_assessment";
        opp.updated_at = timestamp;
        appendOpportunityEvent(opp.id, "opportunity_qualified", {
          previous_status: previousStatus,
          new_status: "qualified",
          confirmed_by_membership_id: actorMembershipId,
          qualified_at: timestamp,
          qualification_reason: reason,
        });
      } else if (action === "reopen") {
        assertPermission(account.role, "opportunities:close");
        if (!opportunityIsClosed(opp)) {
          throw new ApiError(
            409,
            "Only closed opportunities can be reopened.",
            "opportunity_state_conflict"
          );
        }
        const nextStage = validStage(payload.stage)
          ? payload.stage
          : "needs_assessment";
        if (nextStage === "closed") {
          throw new ApiError(
            422,
            "Reopened opportunity must be placed in an active stage.",
            "opportunity_validation_error"
          );
        }
        const reason =
          typeof payload.reason === "string" ? payload.reason.trim() : "";
        if (reason.length < 3) {
          throw new ApiError(
            422,
            "Reopen reason is required.",
            "opportunity_validation_error"
          );
        }
        const previousStatus = opp.status;
        const previousStage = opp.stage;
        const restoredStatus =
          opp.qualified_at !== null && previousStatus !== "disqualified"
            ? "qualified"
            : "open";
        if (previousStatus === "disqualified") {
          opp.qualified_at = null;
          opp.confirmed_by_membership_id = null;
        }
        opp.status = restoredStatus;
        opp.stage = nextStage;
        opp.won_at = null;
        opp.lost_at = null;
        opp.closed_at = null;
        opp.closed_by_membership_id = null;
        opp.updated_at = timestamp;
        appendOpportunityEvent(opp.id, "opportunity_reopened", {
          previous_status: previousStatus,
          previous_stage: previousStage,
          new_status: restoredStatus,
          new_stage: nextStage,
          reason,
        });
      } else {
        assertPermission(account.role, "opportunities:close");
        if (opportunityIsClosed(opp)) {
          throw new ApiError(
            409,
            "Opportunity is already closed.",
            "opportunity_state_conflict"
          );
        }
        const reason =
          typeof payload.outcome_reason === "string"
            ? payload.outcome_reason.trim()
            : "";
        if (reason.length < 3) {
          throw new ApiError(
            422,
            "Outcome reason is required.",
            "opportunity_validation_error"
          );
        }
        const previousStatus = opp.status;
        const previousStage = opp.stage;
        opp.stage = "closed";
        opp.outcome_reason = reason;
        opp.closed_by_membership_id = actorMembershipId;
        opp.closed_at = timestamp;
        if (action === "won") {
          opp.status = "won";
          opp.won_at = timestamp;
          opp.lost_at = null;
          if (opp.qualified_at === null) {
            opp.qualified_at = timestamp;
            opp.confirmed_by_membership_id = actorMembershipId;
          }
        } else if (action === "lost") {
          opp.status = "lost";
          opp.lost_at = timestamp;
          opp.won_at = null;
        } else {
          opp.status = "disqualified";
          opp.won_at = null;
          opp.lost_at = null;
        }
        opp.updated_at = timestamp;
        appendOpportunityEvent(
          opp.id,
          action === "won"
            ? "opportunity_won"
            : action === "lost"
              ? "opportunity_lost"
              : "opportunity_disqualified",
          {
            previous_status: previousStatus,
            previous_stage: previousStage,
            new_status: opp.status,
            new_stage: "closed",
            closed_by_membership_id: actorMembershipId,
            outcome_reason: reason,
          }
        );
      }
      saveDemoState(state);
      return ok(opp);
    }

    const oppIdMatch = subPath.match(/^\/opportunities\/([^/]+)$/);
    if (oppIdMatch) {
      if (method === "GET") {
        return ok(findOpportunityOr404(oppIdMatch[1]));
      }
      if (method === "PATCH") {
        assertPermission(account.role, "opportunities:manage");
        const opp = findOpportunityOr404(oppIdMatch[1]);
        if (opportunityIsClosed(opp)) {
          throw new ApiError(
            409,
            "Closed opportunities cannot be edited directly. Reopen the opportunity first.",
            "opportunity_state_conflict"
          );
        }
        const fields = payload as Record<string, unknown>;
        const has = (key: string) =>
          Object.prototype.hasOwnProperty.call(fields, key);
        const nextValues: Partial<Opportunity> = {};
        if (has("title")) {
          const title =
            typeof fields.title === "string" ? fields.title.trim() : "";
          if (!title) {
            throw new ApiError(
              422,
              "Opportunity title cannot be blank.",
              "opportunity_validation_error"
            );
          }
          nextValues.title = title;
        }
        if (has("description")) {
          nextValues.description =
            typeof fields.description === "string" && fields.description.trim()
              ? fields.description.trim()
              : null;
        }
        if (has("estimated_value")) {
          nextValues.estimated_value = cleanEstimatedValue(
            fields.estimated_value
          );
        }
        if (has("currency")) {
          nextValues.currency = cleanCurrency(fields.currency);
        }
        if (has("organisation_id")) {
          const orgId = repeatableId(fields.organisation_id);
          if (
            orgId &&
            !state.organisations.some((item) => item.id === orgId)
          ) {
            throw new ApiError(
              422,
              "Organisation not found.",
              "opportunity_validation_error"
            );
          }
          nextValues.organisation_id = orgId;
        }
        if (has("contact_id")) {
          const contactId = repeatableId(fields.contact_id);
          if (
            contactId &&
            !state.contacts.some((item) => item.id === contactId)
          ) {
            throw new ApiError(
              422,
              "Contact not found.",
              "opportunity_validation_error"
            );
          }
          nextValues.contact_id = contactId;
        }
        if (has("owner_membership_id")) {
          nextValues.owner_membership_id = repeatableId(
            fields.owner_membership_id
          );
        }
        const newValue =
          "estimated_value" in nextValues
            ? nextValues.estimated_value
            : opp.estimated_value;
        const newCurrency =
          "currency" in nextValues ? nextValues.currency : opp.currency;
        if (newValue !== null && newValue !== undefined && !newCurrency) {
          throw new ApiError(
            422,
            "Currency is required when estimated value is set.",
            "opportunity_validation_error"
          );
        }
        Object.assign(opp, nextValues, { updated_at: nowIso() });
        appendOpportunityEvent(opp.id, "opportunity_updated", {
          fields: Object.keys(nextValues).sort(),
        });
        saveDemoState(state);
        return ok(opp);
      }
    }

    // Workflows & Automation Studio
    const workflowActorId = `demo-${account.id}`;
    const workflowEditableStatuses = new Set<Workflow["status"]>([
      "draft",
      "pending_approval",
      "approved",
    ]);
    const workflowTerminalExecutionStatuses = new Set<
      WorkflowExecution["status"]
    >(["completed", "failed", "blocked", "cancelled"]);
    const workflowTriggerTypes = new Set<Workflow["trigger_type"]>([
      "manual",
      "campaign_approved",
      "prospect_qualified",
    ]);
    const workflowActionTypes = new Set([
      "discover_companies",
      "discover_people",
      "create_or_update_leads",
      "qualify_leads",
      "prepare_campaign_drafts",
      "submit_campaign",
      "execute_campaign",
      "flag_review",
    ]);
    const workflowConditionTypes = new Set([
      "leads_qualified",
      "campaign_approved",
      "campaign_status",
      "recipients_eligible",
      "no_stop_signals",
      "has_replies",
    ]);
    const findWorkflowOr404 = (workflowId: string): Workflow => {
      const workflow = state.workflows.find(
        (item) => item.id === workflowId && item.workspace_id === workspaceId
      );
      if (!workflow) {
        throw new ApiError(404, "Workflow not found", "not_found");
      }
      return workflow;
    };
    const findWorkflowExecutionOr404 = (
      executionId: string
    ): { execution: WorkflowExecution; workflowId: string } => {
      for (const [workflowId, executions] of Object.entries(
        state.workflowExecutions
      )) {
        const execution = executions.find((item) => item.id === executionId);
        if (execution) return { execution, workflowId };
      }
      throw new ApiError(404, "Workflow execution not found", "not_found");
    };
    const normalizeWorkflowTriggerType = (
      value: unknown,
      fallback: Workflow["trigger_type"] = "manual"
    ): Workflow["trigger_type"] => {
      if (value === undefined || value === null) return fallback;
      if (
        typeof value !== "string" ||
        !workflowTriggerTypes.has(value as Workflow["trigger_type"])
      ) {
        throw new ApiError(
          422,
          "trigger_type must be one of: manual, campaign_approved, prospect_qualified",
          "workflow_validation_error"
        );
      }
      return value as Workflow["trigger_type"];
    };
    const normalizeWorkflowTriggerConfig = (
      triggerType: Workflow["trigger_type"],
      raw: unknown
    ): Record<string, unknown> => {
      if (raw === undefined || raw === null) return {};
      if (typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(
          422,
          "trigger_config must be an object.",
          "workflow_validation_error"
        );
      }
      const config = raw as Record<string, unknown>;
      const allowed =
        triggerType === "campaign_approved"
          ? ["campaign_id"]
          : triggerType === "prospect_qualified"
            ? ["icp_id"]
            : [];
      const unknown = Object.keys(config).filter(
        (key) => !allowed.includes(key)
      );
      if (unknown.length > 0) {
        throw new ApiError(
          422,
          `Unsupported trigger_config field(s) for ${triggerType}: ${unknown.join(", ")}`,
          "workflow_validation_error"
        );
      }
      const cleaned: Record<string, unknown> = {};
      for (const key of allowed) {
        const value = config[key];
        if (typeof value === "string" && value.trim()) {
          cleaned[key] = value.trim();
        }
      }
      return cleaned;
    };
    const normalizeWorkflowSteps = (
      raw: unknown,
      existing: Workflow["steps"] = []
    ): Workflow["steps"] => {
      if (!Array.isArray(raw) || raw.length === 0) {
        throw new ApiError(
          422,
          "A workflow requires at least one step.",
          "workflow_validation_error"
        );
      }
      if (raw.length > 20) {
        throw new ApiError(
          422,
          "A workflow may have at most 20 steps.",
          "workflow_validation_error"
        );
      }
      return raw.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new ApiError(
            422,
            `Step ${index + 1} must be an object.`,
            "workflow_validation_error"
          );
        }
        const record = item as Record<string, unknown>;
        const actionType = String(record.action_type ?? "");
        if (!workflowActionTypes.has(actionType)) {
          throw new ApiError(
            422,
            `Unsupported workflow action '${actionType}'.`,
            "workflow_validation_error"
          );
        }
        const config =
          record.config &&
          typeof record.config === "object" &&
          !Array.isArray(record.config)
            ? { ...(record.config as Record<string, unknown>) }
            : {};
        if (
          actionType === "flag_review" &&
          (typeof config.reason !== "string" || !config.reason.trim())
        ) {
          throw new ApiError(
            422,
            "flag_review requires a non-empty reason.",
            "workflow_validation_error"
          );
        }
        const rawConditions = Array.isArray(record.conditions)
          ? record.conditions
          : [];
        const conditions = rawConditions.map((condition, conditionIndex) => {
          if (
            !condition ||
            typeof condition !== "object" ||
            Array.isArray(condition)
          ) {
            throw new ApiError(
              422,
              `Step ${index + 1} condition ${conditionIndex + 1} must be an object.`,
              "workflow_validation_error"
            );
          }
          const conditionRecord = {
            ...(condition as Record<string, unknown>),
          };
          const conditionType = String(conditionRecord.type ?? "");
          if (!workflowConditionTypes.has(conditionType)) {
            throw new ApiError(
              422,
              `Unsupported workflow condition '${conditionType}'.`,
              "workflow_validation_error"
            );
          }
          if (
            conditionType === "campaign_status" &&
            typeof conditionRecord.status !== "string"
          ) {
            throw new ApiError(
              422,
              "campaign_status condition requires a status.",
              "workflow_validation_error"
            );
          }
          return conditionRecord;
        });
        const label =
          typeof record.label === "string" && record.label.trim()
            ? record.label.trim()
            : null;
        return {
          id: existing[index]?.id ?? newId("wfs"),
          position: index + 1,
          action_type: actionType,
          label,
          config,
          conditions,
        };
      });
    };
    const workflowApprovalIsValid = (workflow: Workflow): boolean =>
      workflow.approved_revision === workflow.revision &&
      Boolean(workflow.approved_by_membership_id) &&
      Boolean(workflow.approved_at);
    const demoCampaignApprovalIsCurrent = (
      campaign: CampaignDetail
    ): boolean => {
      const approval = campaign.latest_approval;
      return Boolean(
        approval &&
          approval.status === "approved" &&
          !approval.invalidated_at &&
          approval.campaign_revision === campaign.revision &&
          (approval.sender_account_id ?? null) ===
            (campaign.sender_account_id ?? null)
      );
    };
    const allowedTriggerPayloadKeys = new Set([
      "lead_id",
      "organisation_id",
      "contact_id",
      "campaign_id",
      "company_name",
      "country",
    ]);
    const normalizeWorkflowTriggerPayload = (
      raw: unknown
    ): Record<string, unknown> => {
      if (raw === undefined || raw === null) return {};
      if (typeof raw !== "object" || Array.isArray(raw)) {
        throw new ApiError(
          422,
          "trigger_payload must be an object.",
          "workflow_validation_error"
        );
      }
      const payloadRecord = raw as Record<string, unknown>;
      const unknown = Object.keys(payloadRecord).filter(
        (key) => !allowedTriggerPayloadKeys.has(key)
      );
      if (unknown.length > 0) {
        throw new ApiError(
          422,
          `Unsupported trigger_payload field(s): ${unknown.join(", ")}`,
          "workflow_validation_error"
        );
      }
      const cleaned: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(payloadRecord)) {
        if (value === null || value === undefined) continue;
        if (typeof value === "string" && value.trim()) {
          cleaned[key] = value.trim();
        }
      }
      return cleaned;
    };
    const validateWorkflowRunContext = (
      workflow: Workflow,
      triggerPayload: Record<string, unknown>
    ) => {
      if (workflow.trigger_type === "campaign_approved") {
        const configured =
          typeof workflow.trigger_config?.campaign_id === "string"
            ? workflow.trigger_config.campaign_id
            : null;
        const payloadCampaign =
          typeof triggerPayload.campaign_id === "string"
            ? triggerPayload.campaign_id
            : null;
        if (configured && payloadCampaign && configured !== payloadCampaign) {
          throw new ApiError(
            422,
            "Trigger campaign_id does not match the workflow trigger configuration.",
            "workflow_validation_error"
          );
        }
        const campaignId = payloadCampaign ?? configured;
        if (!campaignId) {
          throw new ApiError(
            422,
            "A campaign_approved trigger requires a campaign_id in the trigger payload or workflow trigger configuration.",
            "workflow_validation_error"
          );
        }
        const campaign = state.campaigns.find((item) => item.id === campaignId);
        if (!campaign || campaign.workspace_id !== workspaceId) {
          throw new ApiError(
            422,
            "Campaign not found in this workspace.",
            "workflow_validation_error"
          );
        }
        if (
          !["approved", "active"].includes(campaign.status) ||
          !demoCampaignApprovalIsCurrent(campaign)
        ) {
          throw new ApiError(
            409,
            "The campaign is not currently approved; the campaign_approved trigger cannot start this workflow.",
            "workflow_state_conflict"
          );
        }
        triggerPayload.campaign_id = campaignId;
      } else if (workflow.trigger_type === "prospect_qualified") {
        const leadId =
          typeof triggerPayload.lead_id === "string"
            ? triggerPayload.lead_id
            : null;
        if (!leadId) {
          throw new ApiError(
            422,
            "A prospect_qualified trigger requires lead_id in the trigger payload.",
            "workflow_validation_error"
          );
        }
        const lead = state.leads.find((item) => item.id === leadId);
        if (!lead) {
          throw new ApiError(
            422,
            "Workspace lead not found in this workspace.",
            "workflow_validation_error"
          );
        }
        if (lead.qualification_status !== "qualified") {
          throw new ApiError(
            409,
            "The prospect is not qualified; the prospect_qualified trigger cannot start this workflow.",
            "workflow_state_conflict"
          );
        }
        const configuredIcp =
          typeof workflow.trigger_config?.icp_id === "string"
            ? workflow.trigger_config.icp_id
            : null;
        if (configuredIcp && lead.icp_id !== configuredIcp) {
          throw new ApiError(
            409,
            "The qualified prospect does not match the workflow trigger ICP.",
            "workflow_state_conflict"
          );
        }
      }
    };
    const createDemoWorkflowExecution = (
      workflow: Workflow,
      triggerPayload: Record<string, unknown>
    ): WorkflowExecution => {
      const timestamp = nowIso();
      const execution: WorkflowExecution = {
        id: newId("wfe"),
        workspace_id: workspaceId,
        workflow_id: workflow.id,
        workflow_revision: workflow.revision,
        trigger_type: workflow.trigger_type,
        trigger_payload: triggerPayload,
        status: "needs_review",
        current_step_position: workflow.steps[0]?.position ?? 1,
        next_retry_at: null,
        failure_reason: null,
        requested_at: timestamp,
        started_at: timestamp,
        completed_at: null,
        paused_at: null,
        cancelled_at: null,
        updated_at: timestamp,
        steps: workflow.steps.map((step, index) => ({
          id: newId("wfse"),
          workspace_id: workspaceId,
          position: step.position ?? index + 1,
          action_type: step.action_type,
          label: step.label ?? null,
          config: { ...(step.config ?? {}) },
          conditions: [...(step.conditions ?? [])],
          status: index === 0 ? "needs_review" : "pending",
          attempt_count: index === 0 ? 1 : 0,
          started_at: index === 0 ? timestamp : null,
          completed_at: null,
          next_retry_at: null,
          reason:
            index === 0
              ? "Paused for supervised human review in demo mode."
              : null,
          result: null,
        })),
      };
      state.workflowExecutions[workflow.id] = [
        execution,
        ...(state.workflowExecutions[workflow.id] ?? []),
      ];
      return execution;
    };
    const cancelDemoExecution = (
      execution: WorkflowExecution,
      reason: string
    ) => {
      const timestamp = nowIso();
      execution.status = "cancelled";
      execution.cancelled_at = timestamp;
      execution.completed_at = null;
      execution.next_retry_at = null;
      execution.failure_reason = reason;
      execution.updated_at = timestamp;
      for (const step of execution.steps) {
        if (["pending", "retry_scheduled", "running"].includes(step.status)) {
          step.status = "cancelled";
          step.completed_at = timestamp;
          step.next_retry_at = null;
          step.reason = reason;
        }
      }
    };

    if (subPath === "/workflow-templates" && method === "GET") {
      return ok(state.workflowTemplates);
    }
    if (subPath === "/workflows") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const limitRaw = Number(query.get("limit") ?? 50);
        const offsetRaw = Number(query.get("offset") ?? 0);
        const limit = Math.min(
          Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50, 1),
          200
        );
        const offset = Math.max(
          Number.isFinite(offsetRaw) ? Math.floor(offsetRaw) : 0,
          0
        );
        const filtered = state.workflows
          .filter((workflow) => workflow.workspace_id === workspaceId)
          .filter((workflow) => !statusFilter || workflow.status === statusFilter)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return ok(filtered.slice(offset, offset + limit), filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "workflows:manage");
        const templateKey =
          typeof payload.template_key === "string" && payload.template_key.trim()
            ? payload.template_key.trim()
            : null;
        const template = templateKey
          ? state.workflowTemplates.find((item) => item.key === templateKey) ?? null
          : null;
        if (templateKey && !template) {
          throw new ApiError(
            422,
            "Workflow template not found.",
            "workflow_validation_error"
          );
        }
        const hasSteps = payload.steps !== undefined && payload.steps !== null;
        if (template && hasSteps) {
          throw new ApiError(
            422,
            "Create a workflow either from a template or with custom steps, not both.",
            "workflow_validation_error"
          );
        }
        if (!template && !hasSteps) {
          throw new ApiError(
            422,
            "Either template_key or at least one step is required.",
            "workflow_validation_error"
          );
        }
        const name =
          typeof payload.name === "string" && payload.name.trim()
            ? payload.name.trim()
            : template?.name ?? "";
        if (!name) {
          throw new ApiError(
            422,
            "Workflow name is required.",
            "workflow_validation_error"
          );
        }
        const description =
          payload.description !== undefined
            ? typeof payload.description === "string" && payload.description.trim()
              ? payload.description.trim()
              : null
            : template?.description ?? null;
        const triggerType = normalizeWorkflowTriggerType(
          payload.trigger_type,
          template?.trigger_type ?? "manual"
        );
        const rawTriggerConfig =
          Object.prototype.hasOwnProperty.call(payload, "trigger_config")
            ? payload.trigger_config
            : template?.trigger_config ?? {};
        const triggerConfig = normalizeWorkflowTriggerConfig(
          triggerType,
          rawTriggerConfig
        );
        const steps = template
          ? template.steps.map((step, index) => ({
              id: newId("wfs"),
              position: index + 1,
              action_type: step.action_type,
              label: step.label ?? null,
              config: { ...(step.config ?? {}) },
              conditions: [...(step.conditions ?? [])],
            }))
          : normalizeWorkflowSteps(payload.steps);
        const timestamp = nowIso();
        const workflow: Workflow = {
          id: newId("wf"),
          workspace_id: workspaceId,
          name,
          description,
          status: "draft",
          trigger_type: triggerType,
          trigger_config: triggerConfig,
          config:
            payload.config &&
            typeof payload.config === "object" &&
            !Array.isArray(payload.config)
              ? { ...(payload.config as Record<string, unknown>) }
              : template?.config
                ? { ...template.config }
                : {},
          revision: 1,
          approved_revision: null,
          approved_by_membership_id: null,
          approved_at: null,
          activated_at: null,
          activated_by_membership_id: null,
          paused_at: null,
          paused_by_membership_id: null,
          archived_at: null,
          archived_by_membership_id: null,
          template_key: template?.key ?? null,
          template_version: template?.version ?? 1,
          source: template ? "template" : "custom",
          created_by_membership_id: workflowActorId,
          updated_by_membership_id: workflowActorId,
          created_at: timestamp,
          updated_at: timestamp,
          steps,
        };
        state.workflows.unshift(workflow);
        saveDemoState(state);
        return ok(workflow);
      }
    }
    if (subPath === "/workflow-plans") {
      if (method === "GET") return ok(state.workflowPlans);
    }
    if (subPath === "/workflow-plans/propose" && method === "POST") {
      assertPermission(account.role, "workflows:manage");
      const plan: WorkflowPlanProposal = {
        ...state.workflowPlans[0],
        id: newId("wfp"),
        objective: String(payload.objective ?? "Demo Acquisition Plan"),
        status: "proposed",
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      state.workflowPlans.unshift(plan);
      saveDemoState(state);
      return ok(plan);
    }
    const wfExecListMatch = subPath.match(/^\/workflows\/([^/]+)\/executions$/);
    if (wfExecListMatch && method === "GET") {
      const workflow = findWorkflowOr404(wfExecListMatch[1]);
      const statusFilter = query.get("status");
      const limitRaw = Number(query.get("limit") ?? 50);
      const offsetRaw = Number(query.get("offset") ?? 0);
      const limit = Math.min(
        Math.max(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50, 1),
        200
      );
      const offset = Math.max(
        Number.isFinite(offsetRaw) ? Math.floor(offsetRaw) : 0,
        0
      );
      const filtered = [...(state.workflowExecutions[workflow.id] ?? [])]
        .filter((execution) => !statusFilter || execution.status === statusFilter)
        .sort((a, b) => b.requested_at.localeCompare(a.requested_at));
      return ok(
        filtered.slice(offset, offset + limit),
        filtered.length
      );
    }
    const wfTriggerMatch = subPath.match(/^\/workflows\/([^/]+)\/trigger$/);
    if (wfTriggerMatch && method === "POST") {
      assertPermission(account.role, "workflows:execute");
      const workflow = findWorkflowOr404(wfTriggerMatch[1]);
      const triggerType = query.get("trigger_type");
      if (triggerType !== workflow.trigger_type) {
        throw new ApiError(
          422,
          "trigger_type does not match the workflow trigger.",
          "workflow_validation_error"
        );
      }
      if (workflow.status !== "active" || !workflowApprovalIsValid(workflow)) {
        return ok([]);
      }
      const triggerPayload = normalizeWorkflowTriggerPayload(
        payload.trigger_payload
      );
      validateWorkflowRunContext(workflow, triggerPayload);
      const execution = createDemoWorkflowExecution(workflow, triggerPayload);
      saveDemoState(state);
      return ok([execution]);
    }
    const wfActionMatch = subPath.match(
      /^\/workflows\/([^/]+)\/(submit|approve|reject|activate|pause|resume|archive|execute)$/
    );
    if (wfActionMatch && method === "POST") {
      const [, wid, action] = wfActionMatch;
      const workflow = findWorkflowOr404(wid);
      const timestamp = nowIso();
      if (action === "execute") {
        assertPermission(account.role, "workflows:execute");
        if (workflow.status !== "active") {
          throw new ApiError(
            409,
            "Only active workflows can be executed. Approve and activate the workflow first.",
            "workflow_state_conflict"
          );
        }
        if (!workflowApprovalIsValid(workflow)) {
          throw new ApiError(
            409,
            "The workflow approval is not valid for the current revision.",
            "workflow_state_conflict"
          );
        }
        const triggerPayload = normalizeWorkflowTriggerPayload(
          payload.trigger_payload
        );
        validateWorkflowRunContext(workflow, triggerPayload);
        const execution = createDemoWorkflowExecution(workflow, triggerPayload);
        saveDemoState(state);
        return ok(execution);
      }
      if (action === "approve" || action === "reject") {
        assertPermission(account.role, "workflows:approve");
        if (workflow.status !== "pending_approval") {
          throw new ApiError(
            409,
            "Only workflows pending approval can be approved or rejected.",
            "workflow_state_conflict"
          );
        }
        if (action === "approve") {
          workflow.status = "approved";
          workflow.approved_revision = workflow.revision;
          workflow.approved_by_membership_id = workflowActorId;
          workflow.approved_at = timestamp;
        } else {
          workflow.status = "draft";
          workflow.approved_revision = null;
          workflow.approved_by_membership_id = null;
          workflow.approved_at = null;
        }
      } else if (action === "activate") {
        assertPermission(account.role, "workflows:approve");
        if (workflow.status === "archived") {
          throw new ApiError(
            409,
            "Archived workflows cannot be activated.",
            "workflow_state_conflict"
          );
        }
        if (workflow.status !== "approved") {
          throw new ApiError(
            409,
            "Only approved workflows can be activated.",
            "workflow_state_conflict"
          );
        }
        if (!workflowApprovalIsValid(workflow)) {
          throw new ApiError(
            409,
            "The workflow approval is not valid for the current revision.",
            "workflow_state_conflict"
          );
        }
        workflow.status = "active";
        workflow.activated_at = timestamp;
        workflow.activated_by_membership_id = workflowActorId;
        workflow.paused_at = null;
        workflow.paused_by_membership_id = null;
      } else if (action === "pause") {
        assertPermission(account.role, "workflows:approve");
        if (workflow.status !== "active") {
          throw new ApiError(
            409,
            "Only active workflows can be paused.",
            "workflow_state_conflict"
          );
        }
        workflow.status = "paused";
        workflow.paused_at = timestamp;
        workflow.paused_by_membership_id = workflowActorId;
      } else if (action === "resume") {
        assertPermission(account.role, "workflows:approve");
        if (workflow.status !== "paused") {
          throw new ApiError(
            409,
            "Only paused workflows can be resumed.",
            "workflow_state_conflict"
          );
        }
        if (!workflowApprovalIsValid(workflow)) {
          throw new ApiError(
            409,
            "The workflow approval is not valid for the current revision.",
            "workflow_state_conflict"
          );
        }
        workflow.status = "active";
        workflow.paused_at = null;
        workflow.paused_by_membership_id = null;
      } else if (action === "archive") {
        assertPermission(account.role, "workflows:manage");
        if (workflow.status === "archived") {
          throw new ApiError(
            409,
            "Workflow is already archived.",
            "workflow_state_conflict"
          );
        }
        workflow.status = "archived";
        workflow.archived_at = timestamp;
        workflow.archived_by_membership_id = workflowActorId;
        for (const execution of state.workflowExecutions[workflow.id] ?? []) {
          if (!workflowTerminalExecutionStatuses.has(execution.status)) {
            cancelDemoExecution(execution, "Workflow was archived.");
          }
        }
      } else {
        assertPermission(account.role, "workflows:manage");
        if (workflow.status !== "draft") {
          throw new ApiError(
            409,
            "Only draft workflows can be submitted for approval.",
            "workflow_state_conflict"
          );
        }
        if (!workflow.steps || workflow.steps.length === 0) {
          throw new ApiError(
            422,
            "A workflow requires at least one step.",
            "workflow_validation_error"
          );
        }
        workflow.status = "pending_approval";
      }
      workflow.updated_by_membership_id = workflowActorId;
      workflow.updated_at = timestamp;
      saveDemoState(state);
      return ok(workflow);
    }
    const wfIdMatch = subPath.match(/^\/workflows\/([^/]+)$/);
    if (wfIdMatch) {
      if (method === "GET") {
        return ok(findWorkflowOr404(wfIdMatch[1]));
      }
      if (method === "PATCH") {
        assertPermission(account.role, "workflows:manage");
        const workflow = findWorkflowOr404(wfIdMatch[1]);
        if (!workflowEditableStatuses.has(workflow.status)) {
          throw new ApiError(
            409,
            "Workflows can only be edited while draft, pending approval or approved. Pause or archive an active workflow first.",
            "workflow_state_conflict"
          );
        }
        if (
          payload.name !== undefined &&
          payload.name !== null &&
          (!String(payload.name).trim() || String(payload.name).trim().length > 200)
        ) {
          throw new ApiError(
            422,
            "Workflow name must be 1-200 characters.",
            "workflow_validation_error"
          );
        }
        if (payload.name !== undefined && payload.name !== null) {
          workflow.name = String(payload.name).trim();
        }
        if (Object.prototype.hasOwnProperty.call(payload, "description")) {
          workflow.description =
            typeof payload.description === "string" &&
            payload.description.trim()
              ? payload.description.trim()
              : null;
        }
        if (
          payload.config &&
          typeof payload.config === "object" &&
          !Array.isArray(payload.config)
        ) {
          workflow.config = { ...(payload.config as Record<string, unknown>) };
        }
        if (payload.trigger_type !== undefined && payload.trigger_type !== null) {
          workflow.trigger_type = normalizeWorkflowTriggerType(
            payload.trigger_type,
            workflow.trigger_type
          );
        }
        if (
          payload.trigger_type !== undefined ||
          payload.trigger_config !== undefined
        ) {
          workflow.trigger_config = normalizeWorkflowTriggerConfig(
            workflow.trigger_type,
            payload.trigger_config !== undefined
              ? payload.trigger_config
              : workflow.trigger_config
          );
        }
        if (payload.steps !== undefined && payload.steps !== null) {
          workflow.steps = normalizeWorkflowSteps(
            payload.steps,
            workflow.steps
          );
        }
        const timestamp = nowIso();
        workflow.revision += 1;
        workflow.status = "draft";
        workflow.approved_revision = null;
        workflow.approved_by_membership_id = null;
        workflow.approved_at = null;
        workflow.updated_by_membership_id = workflowActorId;
        workflow.updated_at = timestamp;
        saveDemoState(state);
        return ok(workflow);
      }
    }

    const wfExecutionDetailMatch = subPath.match(
      /^\/workflow-executions\/([^/]+)$/
    );
    if (wfExecutionDetailMatch && method === "GET") {
      return ok(findWorkflowExecutionOr404(wfExecutionDetailMatch[1]).execution);
    }
    const wfExecutionStatusMatch = subPath.match(
      /^\/workflow-executions\/([^/]+)\/status$/
    );
    if (wfExecutionStatusMatch && method === "GET") {
      const { execution } = findWorkflowExecutionOr404(
        wfExecutionStatusMatch[1]
      );
      const blockedStep = [...execution.steps]
        .reverse()
        .find((step) =>
          ["blocked", "failed", "needs_review"].includes(step.status)
        );
      return ok({
        id: execution.id,
        workflow_id: execution.workflow_id,
        status: execution.status,
        current_step_position: execution.current_step_position ?? null,
        completed_steps: execution.steps.filter(
          (step) => step.status === "completed"
        ).length,
        total_steps: execution.steps.length,
        blocked_reason: blockedStep?.reason ?? execution.failure_reason ?? null,
        next_retry_at: execution.next_retry_at ?? null,
        started_at: execution.started_at ?? null,
        completed_at: execution.completed_at ?? null,
        updated_at: execution.updated_at ?? null,
      });
    }
    const wfExecutionStepsMatch = subPath.match(
      /^\/workflow-executions\/([^/]+)\/steps$/
    );
    if (wfExecutionStepsMatch && method === "GET") {
      const { execution } = findWorkflowExecutionOr404(
        wfExecutionStepsMatch[1]
      );
      return ok(execution.steps);
    }
    const wfExecutionActionMatch = subPath.match(
      /^\/workflow-executions\/([^/]+)\/(pause|resume|cancel)$/
    );
    if (wfExecutionActionMatch && method === "POST") {
      assertPermission(account.role, "workflows:execute");
      const [, executionId, action] = wfExecutionActionMatch;
      const { execution, workflowId } = findWorkflowExecutionOr404(executionId);
      const workflow = state.workflows.find((item) => item.id === workflowId);
      const timestamp = nowIso();
      if (action === "pause") {
        if (!["pending", "running"].includes(execution.status)) {
          throw new ApiError(
            409,
            "Only pending or running workflow executions can be paused.",
            "workflow_state_conflict"
          );
        }
        execution.status = "paused";
        execution.paused_at = timestamp;
        execution.next_retry_at = null;
        execution.updated_at = timestamp;
      } else if (action === "resume") {
        if (execution.status !== "paused") {
          throw new ApiError(
            409,
            "Only paused workflow executions can be resumed.",
            "workflow_state_conflict"
          );
        }
        if (
          !workflow ||
          workflow.status !== "active" ||
          workflow.approved_revision !== execution.workflow_revision ||
          workflow.revision !== execution.workflow_revision
        ) {
          throw new ApiError(
            409,
            "Cannot resume the execution unless its workflow is active with a current approval for the executed revision.",
            "workflow_state_conflict"
          );
        }
        execution.status = execution.started_at ? "running" : "pending";
        execution.paused_at = null;
        execution.updated_at = timestamp;
      } else {
        if (workflowTerminalExecutionStatuses.has(execution.status)) {
          throw new ApiError(
            409,
            `Workflow execution in status '${execution.status}' cannot be cancelled.`,
            "workflow_state_conflict"
          );
        }
        if (
          !["pending", "running", "paused", "needs_review"].includes(
            execution.status
          )
        ) {
          throw new ApiError(
            409,
            "Only pending, running, paused or needs-review workflow executions can be cancelled.",
            "workflow_state_conflict"
          );
        }
        const reason =
          typeof payload.comment === "string" && payload.comment.trim()
            ? payload.comment.trim()
            : typeof payload.reason === "string" && payload.reason.trim()
              ? payload.reason.trim()
              : "Cancelled by an authorised user.";
        cancelDemoExecution(execution, reason);
      }
      saveDemoState(state);
      return ok(execution);
    }

    // Default safe fallback for unmodeled read endpoints
    return ok([]);
  };

  client.get = <T>(path: string) =>
    handleRequest<T>("GET", path).then((r) => r.data);
  client.getWithMeta = <T>(path: string) => handleRequest<T>("GET", path);
  client.post = <T>(path: string, body?: unknown) =>
    handleRequest<T>("POST", path, body).then((r) => r.data);
  client.put = <T>(path: string, body: unknown) =>
    handleRequest<T>("PUT", path, body).then((r) => r.data);
  client.patch = <T>(path: string, body: unknown) =>
    handleRequest<T>("PATCH", path, body).then((r) => r.data);
  client.delete = <T = void>(path: string) =>
    handleRequest<T>("DELETE", path).then((r) => r.data);

  return client;
}
