import { useSyncExternalStore } from "react";

import { ApiClient, ApiError, type ApiResponse } from "@/lib/api";
import type { MeResponse, WorkspaceRole, WorkspaceSummary } from "@/lib/api-types";
import type { BusinessProfile, ICP, Service } from "@/lib/business-types";
import type {
  Conversation,
  ConversationMessage,
  ReplyClassification,
} from "@/lib/conversation-types";
import type {
  Contact,
  Lead,
  Organisation,
  SourceObservation,
} from "@/lib/intelligence-types";
import type { MailboxAccount } from "@/lib/mailbox-types";
import type { DeliverySettings } from "@/lib/delivery-types";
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

interface DemoStoreState {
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
  replyClassifications: Record<string, ReplyClassification[]>;
  opportunities: Opportunity[];
  opportunityHistory: Record<string, OpportunityHistoryEvent[]>;
  workflowTemplates: WorkflowTemplate[];
  workflows: Workflow[];
  workflowPlans: WorkflowPlanProposal[];
  workflowExecutions: Record<string, WorkflowExecution[]>;
  deliverySettings: DeliverySettings;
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
        memoryState = {
          ...createInitialState(),
          ...parsed,
          platformAdmin: parsed.platformAdmin ?? createInitialPlatformAdminState(),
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
      platformUser?.restriction?.active &&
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
        const filtered = state.leads.filter((l) => {
          if (statusFilter && l.status !== statusFilter) return false;
          if (search && !l.display_name.toLowerCase().includes(search)) return false;
          return true;
        });
        return ok(filtered, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "leads:manage");
        const lead: Lead = {
          id: newId("lead"),
          organisation_id: (payload.organisation_id as string | null) ?? null,
          contact_id: (payload.contact_id as string | null) ?? null,
          display_name: String(payload.display_name ?? "New Workspace Lead"),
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
          last_activity_at: nowIso(),
          archived_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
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
      lead.qualification_status =
        (payload.qualification_status as Lead["qualification_status"]) ?? "qualified";
      lead.qualification_method =
        (payload.qualification_method as Lead["qualification_method"]) ?? "manual";
      lead.qualification_reason = (payload.qualification_reason as string | null) ?? lead.qualification_reason;
      lead.qualification_notes = (payload.qualification_notes as string | null) ?? lead.qualification_notes;
      lead.qualified_at = lead.qualification_status === "qualified" ? nowIso() : null;
      if (lead.qualification_status === "qualified" && lead.status === "new") {
        lead.status = "qualified";
      }
      lead.updated_at = nowIso();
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
        Object.assign(lead, payload, { updated_at: nowIso() });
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

    // Campaigns
    if (subPath === "/campaigns") {
      if (method === "GET") return ok(state.campaigns);
      if (method === "POST") {
        assertPermission(account.role, "campaigns:manage");
        const created: CampaignDetail = {
          id: newId("cmp"),
          workspace_id: workspaceId,
          name: String(payload.name ?? "New Demo Campaign"),
          description: (payload.description as string | null) ?? null,
          status: "draft",
          channel: "email",
          revision: 1,
          sender_account_id: (payload.sender_account_id as string | null) ?? state.senderAccounts[0]?.id ?? null,
          created_by_membership_id: null,
          updated_by_membership_id: null,
          submitted_at: null,
          approved_at: null,
          paused_at: null,
          cancelled_at: null,
          completed_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
          recipient_count: 0,
          approved_recipient_count: 0,
          pending_recipient_count: 0,
          excluded_recipient_count: 0,
          message_draft_count: 0,
          latest_approval: null,
        };
        state.campaigns.unshift(created);
        state.campaignRecipients[created.id] = [];
        saveDemoState(state);
        return ok(created);
      }
    }
    const cmpRecipientsMatch = subPath.match(/^\/campaigns\/([^/]+)\/recipients$/);
    if (cmpRecipientsMatch) {
      const cid = cmpRecipientsMatch[1];
      if (method === "GET") return ok(state.campaignRecipients[cid] ?? []);
      if (method === "POST") {
        assertPermission(account.role, "campaigns:manage");
        const contact = state.contacts.find((c) => c.id === payload.contact_id);
        if (!contact) throw new ApiError(404, "Contact not found", "not_found");
        const isRisky =
          contact.email_verification_status === "risky" ||
          contact.email_verification_status === "invalid";
        const recipient: CampaignRecipient = {
          id: newId("rec"),
          campaign_id: cid,
          workspace_id: workspaceId,
          contact_id: contact.id,
          workspace_lead_id:
            state.leads.find((l) => l.contact_id === contact.id)?.id ?? null,
          email: contact.email ?? "unavailable@example.com",
          recipient_name: contact.full_name,
          organisation_name:
            contact.current_employment?.organisation_name ?? null,
          email_verification_status: contact.email_verification_status,
          consent_status: isRisky ? "pending_verification" : "legitimate_interest_checked",
          status: isRisky ? "excluded" : "approved",
          exclusion_reason: isRisky
            ? `Email status is ${contact.email_verification_status}`
            : null,
          follow_up_blocked: isRisky,
          follow_up_block_reason: isRisky ? "Excluded prior to send" : null,
          follow_up_blocked_at: isRisky ? nowIso() : null,
          last_reply_at: null,
          eligibility_notes: [
            isRisky ? "Excluded: risky/invalid email" : "Verified demo contact",
          ],
          added_by_membership_id: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.campaignRecipients[cid] = [
          recipient,
          ...(state.campaignRecipients[cid] ?? []),
        ];
        const cmp = state.campaigns.find((c) => c.id === cid);
        if (cmp) {
          cmp.recipient_count = state.campaignRecipients[cid].length;
          cmp.approved_recipient_count = state.campaignRecipients[cid].filter(
            (r) => r.status === "approved" || r.status === "sent" || r.status === "replied"
          ).length;
        }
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
      const list = state.campaignRecipients[cid] ?? [];
      const rec = list.find((r) => r.id === rid);
      if (!rec) throw new ApiError(404, "Recipient not found", "not_found");
      rec.status = (payload.status as CampaignRecipient["status"]) ?? "approved";
      rec.exclusion_reason = (payload.reason as string | null) ?? null;
      rec.updated_at = nowIso();
      saveDemoState(state);
      return ok(rec);
    }
    const cmpRecDraftMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/recipients\/([^/]+)\/draft$/
    );
    if (cmpRecDraftMatch) {
      const [, cid, rid] = cmpRecDraftMatch;
      const drafts = state.messageDrafts[cid] ?? [];
      const existing = drafts.find((d) => d.recipient_id === rid);
      if (method === "GET") {
        if (existing) return ok(existing);
        const rec = (state.campaignRecipients[cid] ?? []).find(
          (r) => r.id === rid
        );
        return ok({
          id: newId("drf"),
          campaign_id: cid,
          recipient_id: rid,
          workspace_id: workspaceId,
          subject: `Connecting with ${rec?.organisation_name ?? "your team"}`,
          body: `Hi ${rec?.recipient_name?.split(" ")[0] ?? "there"},\n\nI noticed your recent growth and wanted to share a brief idea.\n\nBest,\nMarcus`,
          body_format: "plain_text",
          status: "draft",
          created_by_membership_id: null,
          updated_by_membership_id: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        } satisfies MessageDraft);
      }
      if (method === "PUT") {
        assertPermission(account.role, "campaigns:manage");
        const updated: MessageDraft = {
          id: existing?.id ?? newId("drf"),
          campaign_id: cid,
          recipient_id: rid,
          workspace_id: workspaceId,
          subject: String(payload.subject ?? "Outreach"),
          body: String(payload.body ?? ""),
          body_format:
            (payload.body_format as MessageDraft["body_format"]) ?? "plain_text",
          status: (payload.status as MessageDraft["status"]) ?? "ready",
          created_by_membership_id: null,
          updated_by_membership_id: null,
          created_at: existing?.created_at ?? nowIso(),
          updated_at: nowIso(),
        };
        state.messageDrafts[cid] = [
          updated,
          ...drafts.filter((d) => d.recipient_id !== rid),
        ];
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
      state.campaignRecipients[cid] = (state.campaignRecipients[cid] ?? []).filter(
        (r) => r.id !== rid
      );
      saveDemoState(state);
      return ok(undefined);
    }
    const cmpApprovalsMatch = subPath.match(/^\/campaigns\/([^/]+)\/approvals$/);
    if (cmpApprovalsMatch && method === "GET") {
      const cmp = state.campaigns.find((c) => c.id === cmpApprovalsMatch[1]);
      return ok(cmp?.latest_approval ? [cmp.latest_approval] : []);
    }
    const cmpFollowUpSeqMatch = subPath.match(/^\/campaigns\/([^/]+)\/follow-up-sequence$/);
    if (cmpFollowUpSeqMatch) {
      const cid = cmpFollowUpSeqMatch[1];
      if (method === "GET") {
        return ok(
          state.followUpSequences[cid] ?? {
            campaign_id: cid,
            revision: 1,
            max_steps: 3,
            min_delay_seconds: 86400,
            max_delay_seconds: 604800,
            steps: [],
          }
        );
      }
    }
    const cmpFollowUpProgMatch = subPath.match(/^\/campaigns\/([^/]+)\/follow-up-progress$/);
    if (cmpFollowUpProgMatch && method === "GET") {
      return ok([]);
    }
    const cmpExecProcessMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/execution\/process$/
    );
    if (cmpExecProcessMatch && method === "POST") {
      assertPermission(account.role, "deliveries:manage");
      const cid = cmpExecProcessMatch[1];
      const cmp = state.campaigns.find((c) => c.id === cid);
      const recipients = state.campaignRecipients[cid] ?? [];
      const toProcess = recipients.filter((r) => r.status === "approved");
      let processedCount = 0;

      for (const rec of toProcess) {
        rec.status = "replied";
        rec.last_reply_at = nowIso();
        rec.updated_at = nowIso();
        processedCount += 1;

        const existingCnv = state.conversations.find(
          (c) => c.campaign_recipient_id === rec.id
        );
        if (!existingCnv) {
          const cnvId = newId("cnv");
          const contact = state.contacts.find((c) => c.id === rec.contact_id);
          const draft = (state.messageDrafts[cid] ?? []).find(
            (d) => d.recipient_id === rec.id
          );
          const subject =
            draft?.subject ??
            `Re: ${cmp?.name ?? "Outreach"} — ${rec.organisation_name ?? rec.recipient_name}`;
          const newCnv: Conversation = {
            id: cnvId,
            workspace_id: workspaceId,
            contact_id: rec.contact_id,
            organisation_id: contact?.current_employment?.organisation_id ?? null,
            campaign_id: cid,
            campaign_recipient_id: rec.id,
            mailbox_account_id: state.mailboxAccounts[0]?.id ?? null,
            subject,
            participants: [
              rec.email,
              state.senderAccounts[0]?.from_email ?? "outreach@demo.clientol.io",
            ],
            status: "replied",
            association_status: "linked",
            needs_review: true,
            association_notes: "Simulated demo send and reply.",
            last_message_at: nowIso(),
            last_inbound_at: nowIso(),
            last_outbound_at: nowIso(),
            created_at: nowIso(),
            updated_at: nowIso(),
            contact_name: rec.recipient_name,
            campaign_name: cmp?.name ?? "Demo Campaign",
            organisation_name: rec.organisation_name,
            primary_participant: rec.email,
          };
          state.conversations.unshift(newCnv);
          state.conversationMessages[cnvId] = [
            {
              id: newId("msg"),
              workspace_id: workspaceId,
              conversation_id: cnvId,
              direction: "outbound",
              inbound_message_id: null,
              delivery_attempt_id: newId("del"),
              message_id_header: `<${cnvId}-out@demo.clientol.io>`,
              original_message_id: null,
              occurred_at: nowIso(),
              association_status: "linked",
              notes: "Simulated demo send",
              created_at: nowIso(),
              subject,
              body_text:
                draft?.body ??
                `Hi ${rec.recipient_name.split(" ")[0]},\n\nSharing a quick note regarding ${rec.organisation_name ?? "your team"}'s growth plans.`,
              from_email:
                state.senderAccounts[0]?.from_email ?? "outreach@demo.clientol.io",
              from_name: state.senderAccounts[0]?.from_name ?? "Marcus Sterling",
              to_emails: [rec.email],
              cc_emails: [],
              timestamp: nowIso(),
              source_status: null,
              content_unavailable: false,
              delivery_status: "accepted",
              delivery_failure_category: null,
              delivery_failure_message: null,
              delivery_evidence: "Simulated 250 OK (Demo Mode)",
              delivery_label: "Simulated Send",
              campaign_id: cid,
              campaign_recipient_id: rec.id,
              smtp_message_id: `<${cnvId}-out@demo.clientol.io>`,
            },
            {
              id: newId("msg"),
              workspace_id: workspaceId,
              conversation_id: cnvId,
              direction: "inbound",
              inbound_message_id: newId("inb"),
              delivery_attempt_id: null,
              message_id_header: `<${cnvId}-in@example.com>`,
              original_message_id: `<${cnvId}-out@demo.clientol.io>`,
              occurred_at: nowIso(),
              association_status: "linked",
              notes: "Simulated demo reply",
              created_at: nowIso(),
              subject: `Re: ${subject}`,
              body_text: `Hi Marcus,\n\nThanks for reaching out. We are evaluating partners for next quarter — could you send over a short overview and propose two times next week?\n\nBest,\n${rec.recipient_name}`,
              from_email: rec.email,
              from_name: rec.recipient_name,
              to_emails: ["replies@demo.clientol.io"],
              cc_emails: [],
              timestamp: nowIso(),
              source_status: "parsed",
              content_unavailable: false,
              delivery_status: null,
              delivery_failure_category: null,
              delivery_failure_message: null,
              delivery_evidence: null,
              delivery_label: null,
              campaign_id: cid,
              campaign_recipient_id: rec.id,
              smtp_message_id: null,
            },
          ];
          state.replyClassifications[cnvId] = [
            {
              id: newId("cls"),
              workspace_id: workspaceId,
              conversation_id: cnvId,
              inbound_message_id: null,
              category: "positive_interest",
              source: "rule",
              confidence: 0.88,
              notes: "Simulated demo reply expressing interest in next-week call.",
              reviewer_membership_id: null,
              classified_at: nowIso(),
              created_at: nowIso(),
              updated_at: nowIso(),
            },
          ];
        }
      }
      saveDemoState(state);
      const recs = state.campaignRecipients[cid] ?? [];
      return ok({
        id: `exec-${cid}`,
        workspace_id: workspaceId,
        campaign_id: cid,
        campaign_revision: cmp?.revision ?? 1,
        sender_account_id: cmp?.sender_account_id ?? null,
        status: "active",
        requested_at: nowIso(),
        started_at: nowIso(),
        completed_at: null,
        paused_at: null,
        cancelled_at: null,
        actor_membership_id: null,
        recipient_count: recs.length,
        pending_count: recs.filter((r) => r.status === "approved").length,
        accepted_count: recs.filter(
          (r) => r.status === "sent" || r.status === "replied"
        ).length,
        failed_count: 0,
        blocked_count: recs.filter((r) => r.status === "excluded").length,
        uncertain_count: 0,
        failure_category: null,
        failure_message: null,
        created_at: nowIso(),
        updated_at: nowIso(),
        processed_count: processedCount,
      });
    }
    const cmpExecMatch = subPath.match(/^\/campaigns\/([^/]+)\/execution$/);
    if (cmpExecMatch && method === "GET") {
      const cid = cmpExecMatch[1];
      const cmp = state.campaigns.find((c) => c.id === cid);
      const recs = state.campaignRecipients[cid] ?? [];
      return ok({
        id: `exec-${cid}`,
        workspace_id: workspaceId,
        campaign_id: cid,
        campaign_revision: cmp?.revision ?? 1,
        sender_account_id: cmp?.sender_account_id ?? null,
        status: cmp?.status === "paused" ? "paused" : "active",
        requested_at: cmp?.created_at ?? nowIso(),
        started_at: cmp?.created_at ?? nowIso(),
        completed_at: null,
        paused_at: cmp?.paused_at ?? null,
        cancelled_at: cmp?.cancelled_at ?? null,
        actor_membership_id: null,
        recipient_count: recs.length,
        pending_count: recs.filter((r) => r.status === "approved").length,
        accepted_count: recs.filter(
          (r) => r.status === "sent" || r.status === "replied"
        ).length,
        failed_count: 0,
        blocked_count: recs.filter((r) => r.status === "excluded").length,
        uncertain_count: 0,
        failure_category: null,
        failure_message: null,
        created_at: cmp?.created_at ?? nowIso(),
        updated_at: nowIso(),
      });
    }
    const cmpDelAttemptsMatch = subPath.match(/^\/campaigns\/([^/]+)\/delivery-attempts$/);
    if (cmpDelAttemptsMatch && method === "GET") return ok([]);
    const cmpActionMatch = subPath.match(
      /^\/campaigns\/([^/]+)\/(submit|approve|reject|activate|pause|resume|cancel)$/
    );
    if (cmpActionMatch && method === "POST") {
      const [, cid, action] = cmpActionMatch;
      const cmp = state.campaigns.find((c) => c.id === cid);
      if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
      if (action === "approve" || action === "reject") {
        assertPermission(account.role, "campaigns:approve");
        const approval: CampaignApproval = {
          id: newId("apr"),
          campaign_id: cid,
          campaign_revision: cmp.revision,
          sender_account_id: cmp.sender_account_id,
          approver_membership_id: null,
          status: action === "approve" ? "approved" : "rejected",
          comment: (payload.comment as string | null) ?? null,
          decided_at: nowIso(),
          invalidated_at: null,
          created_at: nowIso(),
        };
        cmp.latest_approval = approval;
        cmp.status = action === "approve" ? "approved" : "draft";
        cmp.approved_at = action === "approve" ? nowIso() : null;
      } else if (action === "submit") {
        assertPermission(account.role, "campaigns:manage");
        cmp.status = "in_review";
        cmp.submitted_at = nowIso();
      } else if (action === "activate") {
        assertPermission(account.role, "campaigns:activate");
        cmp.status = "active";
      } else if (action === "pause") {
        assertPermission(account.role, "campaigns:pause");
        cmp.status = "paused";
        cmp.paused_at = nowIso();
      } else if (action === "resume") {
        assertPermission(account.role, "campaigns:resume");
        cmp.status = "active";
      } else if (action === "cancel") {
        assertPermission(account.role, "campaigns:cancel");
        cmp.status = "cancelled";
        cmp.cancelled_at = nowIso();
      }
      cmp.updated_at = nowIso();
      saveDemoState(state);
      return ok(cmp);
    }
    const cmpIdMatch = subPath.match(/^\/campaigns\/([^/]+)$/);
    if (cmpIdMatch) {
      const cmp = state.campaigns.find((c) => c.id === cmpIdMatch[1]);
      if (method === "GET") {
        if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
        return ok(cmp);
      }
      if (method === "PATCH") {
        assertPermission(account.role, "campaigns:manage");
        if (!cmp) throw new ApiError(404, "Campaign not found", "not_found");
        Object.assign(cmp, payload, { updated_at: nowIso() });
        saveDemoState(state);
        return ok(cmp);
      }
    }

    // Conversations
    if (subPath === "/conversations") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const filtered = statusFilter
          ? state.conversations.filter((c) => c.status === statusFilter)
          : state.conversations;
        return ok(filtered, filtered.length);
      }
    }
    const cnvMsgMatch = subPath.match(/^\/conversations\/([^/]+)\/messages$/);
    if (cnvMsgMatch && method === "GET") {
      const msgs = state.conversationMessages[cnvMsgMatch[1]] ?? [];
      return ok(msgs, msgs.length);
    }
    const cnvClsMatch = subPath.match(/^\/conversations\/([^/]+)\/classifications$/);
    if (cnvClsMatch) {
      const cnvId = cnvClsMatch[1];
      if (method === "GET") return ok(state.replyClassifications[cnvId] ?? []);
      if (method === "POST") {
        assertPermission(account.role, "conversations:manage");
        const cls: ReplyClassification = {
          id: newId("cls"),
          workspace_id: workspaceId,
          conversation_id: cnvId,
          inbound_message_id: (payload.inbound_message_id as string | null) ?? null,
          category: (payload.category as ReplyClassification["category"]) ?? "uncertain",
          source: "manual",
          confidence: 0.9,
          notes: (payload.notes as string | null) ?? "Classified in demo mode.",
          reviewer_membership_id: null,
          classified_at: nowIso(),
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.replyClassifications[cnvId] = [cls, ...(state.replyClassifications[cnvId] ?? [])];
        saveDemoState(state);
        return ok(cls);
      }
    }
    const cnvAuditMatch = subPath.match(/^\/conversations\/([^/]+)\/audit$/);
    if (cnvAuditMatch && method === "GET") return ok([]);
    const cnvStatusMatch = subPath.match(/^\/conversations\/([^/]+)\/status$/);
    if (cnvStatusMatch && method === "PATCH") {
      assertPermission(account.role, "conversations:manage");
      const cnv = state.conversations.find((c) => c.id === cnvStatusMatch[1]);
      if (!cnv) throw new ApiError(404, "Conversation not found", "not_found");
      cnv.status = (payload.status as Conversation["status"]) ?? cnv.status;
      cnv.updated_at = nowIso();
      saveDemoState(state);
      return ok(cnv);
    }
    const cnvIdMatch = subPath.match(/^\/conversations\/([^/]+)$/);
    if (cnvIdMatch && method === "GET") {
      const cnv = state.conversations.find((c) => c.id === cnvIdMatch[1]);
      if (!cnv) throw new ApiError(404, "Conversation not found", "not_found");
      return ok(cnv);
    }

    // Opportunities
    if (subPath === "/opportunities") {
      if (method === "GET") {
        const statusFilter = query.get("status");
        const filtered = statusFilter
          ? state.opportunities.filter((o) => o.status === statusFilter)
          : state.opportunities;
        return ok(filtered, filtered.length);
      }
      if (method === "POST") {
        assertPermission(account.role, "opportunities:manage");
        const confirmQualified = Boolean(payload.confirm_qualified);
        if (confirmQualified) {
          assertPermission(account.role, "opportunities:qualify");
        }
        const opp: Opportunity = {
          id: newId("opp"),
          workspace_id: workspaceId,
          workspace_lead_id: (payload.workspace_lead_id as string | null) ?? null,
          organisation_id: (payload.organisation_id as string | null) ?? null,
          contact_id: (payload.contact_id as string | null) ?? null,
          source_conversation_id: (payload.source_conversation_id as string | null) ?? null,
          title: String(payload.title ?? "New Commercial Opportunity"),
          description: (payload.description as string | null) ?? null,
          qualification_reason: (payload.qualification_reason as string | null) ?? null,
          outcome_reason: null,
          estimated_value: (payload.estimated_value as string | null) ?? null,
          currency: (payload.currency as string | null) ?? "USD",
          status: confirmQualified ? "qualified" : "open",
          stage: (payload.stage as OpportunityStage) ?? "discovery",
          owner_membership_id: null,
          created_by_membership_id: null,
          confirmed_by_membership_id: confirmQualified ? `demo-${account.id}` : null,
          closed_by_membership_id: null,
          qualified_at: confirmQualified ? nowIso() : null,
          won_at: null,
          lost_at: null,
          closed_at: null,
          created_at: nowIso(),
          updated_at: nowIso(),
        };
        state.opportunities.unshift(opp);
        saveDemoState(state);
        return ok(opp);
      }
    }
    const oppHistMatch = subPath.match(/^\/opportunities\/([^/]+)\/history$/);
    if (oppHistMatch && method === "GET") {
      return ok(state.opportunityHistory[oppHistMatch[1]] ?? []);
    }
    const oppActionMatch = subPath.match(
      /^\/opportunities\/([^/]+)\/(stage|qualify|win|lose|disqualify)$/
    );
    if (oppActionMatch && method === "POST") {
      const [, oid, action] = oppActionMatch;
      const opp = state.opportunities.find((o) => o.id === oid);
      if (!opp) throw new ApiError(404, "Opportunity not found", "not_found");
      if (action === "stage") {
        assertPermission(account.role, "opportunities:manage");
        opp.stage = (payload.stage as OpportunityStage) ?? opp.stage;
      } else if (action === "qualify") {
        assertPermission(account.role, "opportunities:qualify");
        opp.status = "qualified";
        opp.qualified_at = nowIso();
        opp.qualification_reason =
          (payload.qualification_reason as string | null) ?? opp.qualification_reason;
      } else if (action === "win") {
        assertPermission(account.role, "opportunities:close");
        opp.status = "won";
        opp.stage = "closed";
        opp.won_at = nowIso();
        opp.closed_at = nowIso();
        opp.outcome_reason = (payload.outcome_reason as string | null) ?? "Won in demo";
      } else if (action === "lose") {
        assertPermission(account.role, "opportunities:close");
        opp.status = "lost";
        opp.stage = "closed";
        opp.lost_at = nowIso();
        opp.closed_at = nowIso();
        opp.outcome_reason = (payload.outcome_reason as string | null) ?? "Lost in demo";
      } else if (action === "disqualify") {
        assertPermission(account.role, "opportunities:close");
        opp.status = "disqualified";
        opp.stage = "closed";
        opp.closed_at = nowIso();
        opp.outcome_reason = (payload.outcome_reason as string | null) ?? "Disqualified in demo";
      }
      opp.updated_at = nowIso();
      saveDemoState(state);
      return ok(opp);
    }
    const oppIdMatch = subPath.match(/^\/opportunities\/([^/]+)$/);
    if (oppIdMatch) {
      const opp = state.opportunities.find((o) => o.id === oppIdMatch[1]);
      if (method === "GET") {
        if (!opp) throw new ApiError(404, "Opportunity not found", "not_found");
        return ok(opp);
      }
      if (method === "PATCH") {
        assertPermission(account.role, "opportunities:manage");
        if (!opp) throw new ApiError(404, "Opportunity not found", "not_found");
        Object.assign(opp, payload, { updated_at: nowIso() });
        saveDemoState(state);
        return ok(opp);
      }
    }

    // Workflows & Automation Studio
    if (subPath === "/workflow-templates" && method === "GET") {
      return ok(state.workflowTemplates);
    }
    if (subPath === "/workflows") {
      if (method === "GET") return ok(state.workflows);
      if (method === "POST") {
        assertPermission(account.role, "workflows:manage");
        const wf: Workflow = {
          id: newId("wf"),
          workspace_id: workspaceId,
          name: String(payload.name ?? "New Supervised Workflow"),
          description: (payload.description as string | null) ?? null,
          status: "draft",
          trigger_type: (payload.trigger_type as Workflow["trigger_type"]) ?? "manual",
          trigger_config: (payload.trigger_config as Record<string, unknown>) ?? {},
          config: (payload.config as Record<string, unknown>) ?? {},
          revision: 1,
          approved_revision: null,
          template_key: (payload.template_key as string | null) ?? null,
          template_version: 1,
          created_at: nowIso(),
          updated_at: nowIso(),
          steps: (payload.steps as Workflow["steps"]) ?? [],
        };
        state.workflows.unshift(wf);
        saveDemoState(state);
        return ok(wf);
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
      return ok(state.workflowExecutions[wfExecListMatch[1]] ?? []);
    }
    const wfActionMatch = subPath.match(
      /^\/workflows\/([^/]+)\/(submit|approve|reject|activate|pause|resume|archive|execute)$/
    );
    if (wfActionMatch && method === "POST") {
      const [, wid, action] = wfActionMatch;
      const wf = state.workflows.find((w) => w.id === wid);
      if (!wf) throw new ApiError(404, "Workflow not found", "not_found");
      if (action === "approve" || action === "reject") {
        assertPermission(account.role, "workflows:approve");
        wf.status = action === "approve" ? "approved" : "draft";
        if (action === "approve") wf.approved_revision = wf.revision;
      } else if (action === "execute") {
        assertPermission(account.role, "workflows:execute");
        const exec: WorkflowExecution = {
          id: newId("wfe"),
          workspace_id: workspaceId,
          workflow_id: wid,
          workflow_revision: wf.revision,
          trigger_type: "manual",
          trigger_payload: {},
          status: "needs_review",
          current_step_position: 1,
          requested_at: nowIso(),
          started_at: nowIso(),
          steps: wf.steps.map((s, idx) => ({
            id: newId("wfse"),
            position: s.position ?? idx + 1,
            action_type: s.action_type,
            label: s.label,
            status: idx === 0 ? "needs_review" : "pending",
            attempt_count: 1,
            started_at: idx === 0 ? nowIso() : null,
            reason: idx === 0 ? "Paused for supervised review in demo mode" : null,
          })),
        };
        state.workflowExecutions[wid] = [exec, ...(state.workflowExecutions[wid] ?? [])];
        saveDemoState(state);
        return ok(exec);
      } else {
        assertPermission(account.role, "workflows:manage");
        if (action === "submit") wf.status = "pending_approval";
        if (action === "activate" || action === "resume") wf.status = "active";
        if (action === "pause") wf.status = "paused";
        if (action === "archive") wf.status = "archived";
      }
      wf.updated_at = nowIso();
      saveDemoState(state);
      return ok(wf);
    }
    const wfIdMatch = subPath.match(/^\/workflows\/([^/]+)$/);
    if (wfIdMatch) {
      const wf = state.workflows.find((w) => w.id === wfIdMatch[1]);
      if (method === "GET") {
        if (!wf) throw new ApiError(404, "Workflow not found", "not_found");
        return ok(wf);
      }
      if (method === "PATCH") {
        assertPermission(account.role, "workflows:manage");
        if (!wf) throw new ApiError(404, "Workflow not found", "not_found");
        Object.assign(wf, payload, { updated_at: nowIso() });
        saveDemoState(state);
        return ok(wf);
      }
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
