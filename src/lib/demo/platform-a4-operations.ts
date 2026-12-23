import type { SourceType } from "@/lib/intelligence-types";

import {
  mutateDemoState,
  type DemoStoreState,
} from "./demo-api";
import type { PlatformAdminNote } from "./platform-admin-data";
import type { OperationResult } from "./platform-admin-operations";
import {
  PLATFORM_SOURCE_CATEGORIES,
  PLATFORM_SOURCE_TYPE_LABELS,
  type PlatformAdminAuditKind,
  type PlatformDataSourceRecord,
  type PlatformSourceCategory,
} from "./platform-a4-data";

const ok = (message: string): OperationResult => ({ ok: true, message });
const fail = (error: string): OperationResult => ({ ok: false, error });

function stamp(): string {
  return new Date().toISOString();
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function addNote(author: string, body: string): PlatformAdminNote {
  return {
    id: uniqueId("note"),
    createdAt: stamp(),
    author,
    body,
  };
}

function recordAudit(
  state: DemoStoreState,
  kind: PlatformAdminAuditKind,
  action: string,
  targetId: string,
  targetName: string,
  actor: string,
  detail: string,
  reason?: string,
  note?: string
): void {
  state.platformAdmin.auditLog.unshift({
    id: uniqueId("audit"),
    timestamp: stamp(),
    kind,
    action,
    targetId,
    targetName,
    actor,
    detail,
    reason: reason?.trim() || undefined,
    note: note?.trim() || undefined,
  });
}

export interface SourceConfigInput {
  description: string;
  informationSupplied: string;
  coverageCountries: string;
  restrictions: string;
}

export interface NewSourceInput extends SourceConfigInput {
  name: string;
  provider: string;
  category: PlatformSourceCategory;
  sourceType: SourceType;
}

function applySourceCreate(
  actor: string,
  input: NewSourceInput
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const name = input.name.trim();
    const provider = input.provider.trim();
    const description = input.description.trim();
    if (!name || !provider) {
      outcome = fail("Source name and provider are required.");
      return;
    }
    if (!PLATFORM_SOURCE_CATEGORIES.includes(input.category)) {
      outcome = fail("Select a valid source category.");
      return;
    }
    if (!PLATFORM_SOURCE_TYPE_LABELS[input.sourceType]) {
      outcome = fail("Select a valid source type.");
      return;
    }
    if (!description) {
      outcome = fail("A source description is required.");
      return;
    }
    const informationSupplied = parseList(input.informationSupplied);
    if (informationSupplied.length === 0) {
      outcome = fail("List at least one type of information supplied.");
      return;
    }
    const coverageCountries = parseList(input.coverageCountries);
    const restrictions = parseList(input.restrictions);
    const timestamp = stamp();
    const id = uniqueId("src");
    const provenanceKind =
      input.sourceType === "manual"
        ? "manual"
        : input.sourceType === "customer_import" ||
            input.sourceType === "customer_integration"
          ? "customer_provided"
          : "external";
    const recordsHref =
      input.category === "Contact discovery" ||
      input.category === "Customer-provided data"
        ? "/contact-intelligence"
        : "/people-discovery";
    const source: PlatformDataSourceRecord = {
      id,
      name,
      provider,
      category: input.category,
      sourceType: input.sourceType,
      description,
      informationSupplied,
      coverageCountries,
      // Adding a demo configuration never claims a live provider connection.
      integrationStatus: "not_connected",
      baseOperationalStatus: "not_connected",
      enabled: true,
      capabilities: ["Demo configuration only — no live connector"],
      authenticationState: "Not configured — no credential stored",
      lastConnectionCheckAt: null,
      recordsRetrieved: 0,
      requestCount: 0,
      failedRequests: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
      lastUpdatedAt: timestamp,
      provenanceKind,
      confidence: "unknown",
      duplicateIndicators: [],
      qualityWarnings: [
        "Demo configuration only — no live provider integration or credentials configured.",
      ],
      restrictions,
      recordsHref,
      notes: [],
      activity: [
        {
          id: uniqueId(`${id}-activity`),
          timestamp,
          type: "admin",
          status: "info",
          summary: "Demo source configuration created by administrator.",
          actor,
        },
      ],
    };
    state.platformAdmin.dataSources.unshift(source);
    recordAudit(
      state,
      "source",
      "source_created",
      source.id,
      source.name,
      actor,
      `Created demo source configuration (${source.category}; ${PLATFORM_SOURCE_TYPE_LABELS[source.sourceType]}) with status Not connected. No real provider integration was established.`
    );
    outcome = ok(
      `Demo source configuration created for ${source.name}. Status is Not connected; no real provider integration or credentials were created.`
    );
  });
  return outcome;
}

function applySourceEnabled(
  sourceId: string,
  actor: string,
  enabled: boolean,
  reasonInput?: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const source = state.platformAdmin.dataSources.find((item) => item.id === sourceId);
    if (!source) {
      outcome = fail("Source record not found in demo state.");
      return;
    }
    if (source.enabled === enabled) {
      outcome = fail(
        enabled
          ? "This demo source is already enabled."
          : "This demo source is already disabled."
      );
      return;
    }
    const reason = reasonInput?.trim() ?? "";
    if (!enabled && !reason) {
      outcome = fail("A reason is required to disable a source.");
      return;
    }
    const timestamp = stamp();
    source.enabled = enabled;
    source.lastUpdatedAt = timestamp;
    const note = noteInput?.trim() || undefined;
    source.activity.unshift({
      id: uniqueId(`${source.id}-activity`),
      timestamp,
      type: "admin",
      status: "info",
      summary: enabled
        ? "Enabled by administrator (demo configuration; no live connection established)."
        : `Disabled by administrator · ${reason}`,
      actor,
    });
    recordAudit(
      state,
      "source",
      enabled ? "source_enabled" : "source_disabled",
      source.id,
      source.name,
      actor,
      enabled
        ? "Enabled demo source configuration; no live provider connection or network check was performed."
        : "Disabled demo source configuration. Historical observations and provenance are preserved; customer discovery does not currently perform source-level selection.",
      reason,
      note
    );
    outcome = ok(
      enabled
        ? "Demo source enabled and eligible again for demo source selection. No real provider connection was established."
        : "Demo source disabled. Historical observations and provenance are preserved; no live provider connection was changed."
    );
  });
  return outcome;
}

function applySourceConfig(
  sourceId: string,
  actor: string,
  input: SourceConfigInput
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const source = state.platformAdmin.dataSources.find((item) => item.id === sourceId);
    if (!source) {
      outcome = fail("Source record not found in demo state.");
      return;
    }
    const description = input.description.trim();
    if (!description) {
      outcome = fail("A source description is required.");
      return;
    }
    const informationSupplied = parseList(input.informationSupplied);
    if (informationSupplied.length === 0) {
      outcome = fail("List at least one type of information supplied.");
      return;
    }
    const timestamp = stamp();
    source.description = description;
    source.informationSupplied = informationSupplied;
    source.coverageCountries = parseList(input.coverageCountries);
    source.restrictions = parseList(input.restrictions);
    source.lastUpdatedAt = timestamp;
    source.activity.unshift({
      id: uniqueId(`${source.id}-activity`),
      timestamp,
      type: "configuration",
      status: "info",
      summary: "Non-secret demo source configuration updated by administrator.",
      actor,
    });
    recordAudit(
      state,
      "source",
      "source_configuration_updated",
      source.id,
      source.name,
      actor,
      "Updated non-secret demo configuration fields (description, information supplied, coverage, restrictions). Credentials and integration state were not changed."
    );
    outcome = ok(
      "Demo source configuration saved. Non-secret fields only; no credentials or live integration state were changed."
    );
  });
  return outcome;
}

function applySourceNote(
  sourceId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const source = state.platformAdmin.dataSources.find((item) => item.id === sourceId);
    if (!source) {
      outcome = fail("Source record not found in demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal source note cannot be empty.");
      return;
    }
    source.notes.unshift(addNote(actor, body));
    recordAudit(
      state,
      "source",
      "source_note_added",
      source.id,
      source.name,
      actor,
      "Internal source note added (Admin-only)."
    );
    outcome = ok("Internal source note saved. It is never rendered in the customer application.");
  });
  return outcome;
}

function applySourceRefresh(sourceId: string, actor: string): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const source = state.platformAdmin.dataSources.find((item) => item.id === sourceId);
    if (!source) {
      outcome = fail("Source record not found in demo state.");
      return;
    }
    source.activity.unshift({
      id: uniqueId(`${source.id}-activity`),
      timestamp: stamp(),
      type: "connection_check",
      status: "info",
      summary: "Demo source status reloaded from shared demo state; no live network health check performed.",
      actor,
    });
    recordAudit(
      state,
      "source",
      "source_status_refreshed",
      source.id,
      source.name,
      actor,
      "Reloaded demo source status from shared state; no live network health check was performed."
    );
    outcome = ok(
      "Demo source status refreshed from shared demo state. No live network health check was performed."
    );
  });
  return outcome;
}

function applyCampaignAction(
  campaignId: string,
  actor: string,
  action: "pause" | "resume" | "cancel",
  reasonInput?: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const campaign = state.campaigns.find((item) => item.id === campaignId);
    if (!campaign) {
      outcome = fail("Campaign not found in shared demo state.");
      return;
    }
    const timestamp = stamp();
    const reason = reasonInput?.trim() ?? "";
    const note = noteInput?.trim() || undefined;
    if (action === "pause") {
      if (!reason) {
        outcome = fail("A reason is required to pause a campaign.");
        return;
      }
      if (!["active", "scheduled"].includes(campaign.status)) {
        outcome = fail("Only active or scheduled demo campaigns can be paused.");
        return;
      }
      campaign.status = "paused";
      campaign.paused_at = timestamp;
      campaign.updated_at = timestamp;
      recordAudit(
        state,
        "campaign",
        "campaign_paused",
        campaign.id,
        campaign.name,
        actor,
        "Paused campaign in shared demo state. Further simulated execution is blocked; historical records preserved.",
        reason,
        note
      );
      outcome = ok(
        "Campaign paused in shared demo state. Further simulated execution is blocked; recipients, messages and conversations were preserved."
      );
      return;
    }
    if (action === "resume") {
      if (campaign.status !== "paused") {
        outcome = fail("Only paused demo campaigns can be resumed.");
        return;
      }
      campaign.status = "active";
      campaign.paused_at = null;
      campaign.updated_at = timestamp;
      recordAudit(
        state,
        "campaign",
        "campaign_resumed",
        campaign.id,
        campaign.name,
        actor,
        "Resumed campaign in shared demo state. Simulated execution eligibility restored where campaign prerequisites are met.",
        undefined,
        note
      );
      outcome = ok(
        "Campaign resumed in shared demo state. Simulated execution eligibility is restored where campaign prerequisites are met."
      );
      return;
    }
    if (!reason) {
      outcome = fail("A reason is required to cancel a campaign.");
      return;
    }
    if (["cancelled", "completed"].includes(campaign.status)) {
      outcome = fail("This demo campaign is already cancelled or completed.");
      return;
    }
    campaign.status = "cancelled";
    campaign.cancelled_at = timestamp;
    campaign.updated_at = timestamp;
    recordAudit(
      state,
      "campaign",
      "campaign_cancelled",
      campaign.id,
      campaign.name,
      actor,
      "Cancelled campaign in shared demo state. Further execution is blocked; recipients, messages and conversations preserved.",
      reason,
      note
    );
    outcome = ok(
      "Campaign cancelled in shared demo state. Further execution is blocked; recipients, messages and conversations were preserved."
    );
  });
  return outcome;
}

function applyCampaignNote(
  campaignId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const campaign = state.campaigns.find((item) => item.id === campaignId);
    if (!campaign) {
      outcome = fail("Campaign not found in shared demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal campaign note cannot be empty.");
      return;
    }
    const notes = state.platformAdmin.campaignNotes[campaignId] ?? [];
    state.platformAdmin.campaignNotes[campaignId] = [
      addNote(actor, body),
      ...notes,
    ];
    recordAudit(
      state,
      "campaign",
      "campaign_note_added",
      campaign.id,
      campaign.name,
      actor,
      "Internal campaign note added (Admin-only)."
    );
    outcome = ok("Internal campaign note saved. It is never rendered in the customer application.");
  });
  return outcome;
}

function applySenderEnabled(
  senderId: string,
  actor: string,
  enabled: boolean,
  reasonInput?: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const sender = state.senderAccounts.find((item) => item.id === senderId);
    if (!sender) {
      outcome = fail("Sender account not found in shared demo state.");
      return;
    }
    const currentlyActive = sender.account_status === "active";
    if (currentlyActive === enabled) {
      outcome = fail(
        enabled
          ? "This demo sender account is already active."
          : "This demo sender account is already disabled."
      );
      return;
    }
    const reason = reasonInput?.trim() ?? "";
    if (!enabled && !reason) {
      outcome = fail("A reason is required to disable a sender account.");
      return;
    }
    const timestamp = stamp();
    sender.account_status = enabled ? "active" : "suspended";
    sender.updated_at = timestamp;
    const note = noteInput?.trim() || undefined;
    recordAudit(
      state,
      "sender",
      enabled ? "sender_enabled" : "sender_disabled",
      sender.id,
      sender.name,
      actor,
      enabled
        ? "Enabled sender account in shared demo state. No connectivity test was performed; sender identity remains not verified."
        : "Disabled/suspended sender account in shared demo state. Future simulated campaign execution using this sender is blocked; historical activity preserved. No real SMTP provider account was disconnected.",
      reason,
      note
    );
    outcome = ok(
      enabled
        ? "Sender account marked active in shared demo state. No connectivity test was performed and sender identity remains not verified."
        : "Sender account marked suspended/disabled in shared demo state. Future simulated use is blocked; historical records are preserved. No real provider account was disconnected."
    );
  });
  return outcome;
}

function applySenderReview(
  senderId: string,
  actor: string,
  marked: boolean,
  reasonInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const sender = state.senderAccounts.find((item) => item.id === senderId);
    if (!sender) {
      outcome = fail("Sender account not found in shared demo state.");
      return;
    }
    const existing = state.platformAdmin.senderReviews[senderId];
    if (marked) {
      const reason = reasonInput?.trim() ?? "";
      if (!reason) {
        outcome = fail("A reason is required to mark a sender for review.");
        return;
      }
      state.platformAdmin.senderReviews[senderId] = {
        marked: true,
        reason,
        markedAt: stamp(),
        markedBy: actor,
      };
      recordAudit(
        state,
        "sender",
        "sender_marked_for_review",
        sender.id,
        sender.name,
        actor,
        "Sender account marked for review (Admin-only operational flag).",
        reason
      );
      outcome = ok("Sender account marked for review in shared demo state.");
      return;
    }
    if (!existing?.marked) {
      outcome = fail("This sender account is not marked for review.");
      return;
    }
    state.platformAdmin.senderReviews[senderId] = {
      marked: false,
      reason: "",
      markedAt: existing.markedAt,
      markedBy: existing.markedBy,
    };
    recordAudit(
      state,
      "sender",
      "sender_review_cleared",
      sender.id,
      sender.name,
      actor,
      "Cleared sender review flag in shared demo state."
    );
    outcome = ok("Sender review flag cleared in shared demo state.");
  });
  return outcome;
}

function applySenderNote(
  senderId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const sender = state.senderAccounts.find((item) => item.id === senderId);
    if (!sender) {
      outcome = fail("Sender account not found in shared demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal sender note cannot be empty.");
      return;
    }
    const notes = state.platformAdmin.senderNotes[senderId] ?? [];
    state.platformAdmin.senderNotes[senderId] = [
      addNote(actor, body),
      ...notes,
    ];
    recordAudit(
      state,
      "sender",
      "sender_note_added",
      sender.id,
      sender.name,
      actor,
      "Internal sender note added (Admin-only)."
    );
    outcome = ok("Internal sender note saved. It is never rendered in the customer application.");
  });
  return outcome;
}

function applyEventReviewed(
  eventId: string,
  actor: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const event = state.platformAdmin.operationalEvents.find(
      (item) => item.id === eventId
    );
    if (!event) {
      outcome = fail("Operational event not found in demo state.");
      return;
    }
    if (event.status === "reviewed") {
      outcome = fail("This demo operational event is already marked reviewed.");
      return;
    }
    event.status = "reviewed";
    event.reviewedAt = stamp();
    event.reviewedBy = actor;
    recordAudit(
      state,
      "operational_event",
      "event_marked_reviewed",
      event.id,
      event.summary,
      actor,
      "Marked demo operational event reviewed. No live connection, provider or delivery was repaired."
    );
    outcome = ok(
      "Demo operational event marked reviewed. This does not repair or verify any real provider connection."
    );
  });
  return outcome;
}

function applyEventNote(
  eventId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const event = state.platformAdmin.operationalEvents.find(
      (item) => item.id === eventId
    );
    if (!event) {
      outcome = fail("Operational event not found in demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal event note cannot be empty.");
      return;
    }
    event.notes.unshift(addNote(actor, body));
    recordAudit(
      state,
      "operational_event",
      "event_note_added",
      event.id,
      event.summary,
      actor,
      "Internal operational event note added (Admin-only)."
    );
    outcome = ok("Internal event note saved. It is never rendered in the customer application.");
  });
  return outcome;
}

export const sourceOperations = {
  create: (actor: string, input: NewSourceInput): OperationResult =>
    applySourceCreate(actor, input),
  enable: (
    sourceId: string,
    actor: string,
    note?: string
  ): OperationResult => applySourceEnabled(sourceId, actor, true, undefined, note),
  disable: (
    sourceId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult => applySourceEnabled(sourceId, actor, false, reason, note),
  updateConfig: (
    sourceId: string,
    actor: string,
    input: SourceConfigInput
  ): OperationResult => applySourceConfig(sourceId, actor, input),
  addNote: (sourceId: string, actor: string, note: string): OperationResult =>
    applySourceNote(sourceId, actor, note),
  refreshStatus: (sourceId: string, actor: string): OperationResult =>
    applySourceRefresh(sourceId, actor),
};

export const campaignOperations = {
  pause: (
    campaignId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult => applyCampaignAction(campaignId, actor, "pause", reason, note),
  resume: (
    campaignId: string,
    actor: string,
    note?: string
  ): OperationResult => applyCampaignAction(campaignId, actor, "resume", undefined, note),
  cancel: (
    campaignId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult => applyCampaignAction(campaignId, actor, "cancel", reason, note),
  addNote: (campaignId: string, actor: string, note: string): OperationResult =>
    applyCampaignNote(campaignId, actor, note),
};

export const senderOperations = {
  disable: (
    senderId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult => applySenderEnabled(senderId, actor, false, reason, note),
  enable: (
    senderId: string,
    actor: string,
    note?: string
  ): OperationResult => applySenderEnabled(senderId, actor, true, undefined, note),
  markForReview: (
    senderId: string,
    actor: string,
    reason: string
  ): OperationResult => applySenderReview(senderId, actor, true, reason),
  clearReview: (senderId: string, actor: string): OperationResult =>
    applySenderReview(senderId, actor, false),
  addNote: (senderId: string, actor: string, note: string): OperationResult =>
    applySenderNote(senderId, actor, note),
};

export const operationalEventOperations = {
  markReviewed: (eventId: string, actor: string): OperationResult =>
    applyEventReviewed(eventId, actor),
  addNote: (eventId: string, actor: string, note: string): OperationResult =>
    applyEventNote(eventId, actor, note),
};
