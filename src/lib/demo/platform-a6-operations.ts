import {
  mutateDemoState,
  type DemoStoreState,
} from "./demo-api";
import { resolveAnnouncementTargetUsers } from "./platform-announcements";
import type { PlatformAdminNote } from "./platform-admin-data";
import { PLATFORM_PLAN_PRICES_USD } from "./platform-admin-data";
import type { OperationResult } from "./platform-admin-operations";
import type { PlatformAdminAuditKind } from "./platform-a4-data";
import { PLATFORM_SUPPORT_ADMINS } from "./platform-a5-data";
import {
  PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS,
  PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS,
  PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS,
  type PlatformAnnouncement,
  type PlatformAnnouncementAudienceType,
  type PlatformAnnouncementCategory,
  type PlatformAnnouncementChannel,
} from "./platform-a6-data";
import type { PlatformPlanName } from "./platform-admin-data";

const ok = (message: string): OperationResult => ({ ok: true, message });
const fail = (error: string): OperationResult => ({ ok: false, error });

function stamp(): string {
  return new Date().toISOString();
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function adminNameForEmail(email: string): string {
  return (
    PLATFORM_SUPPORT_ADMINS.find((admin) => admin.email === email)?.name ??
    "Clientol Admin"
  );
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

export interface AnnouncementInput {
  title: string;
  summary: string;
  message: string;
  category: PlatformAnnouncementCategory;
  audienceType: PlatformAnnouncementAudienceType;
  targetUserIds: string[];
  targetWorkspaceIds: string[];
  targetPlan: PlatformPlanName | null;
  channel: PlatformAnnouncementChannel;
}

function validateAnnouncementInput(
  state: DemoStoreState,
  input: AnnouncementInput
): string | null {
  if (!input.title.trim()) return "Announcement title is required.";
  if (!input.summary.trim()) return "Short summary is required.";
  if (!input.message.trim()) return "Full message is required.";
  if (!PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[input.category]) {
    return "Select a valid announcement category.";
  }
  if (!PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS[input.audienceType]) {
    return "Select a valid audience.";
  }
  if (!PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[input.channel]) {
    return "Select a valid delivery channel.";
  }
  const platformUsers = state.platformAdmin.users.filter(
    (user) => user.accountType === "Platform User"
  );
  if (input.audienceType === "selected_users") {
    const validIds = new Set(platformUsers.map((user) => user.id));
    const invalid = input.targetUserIds.filter((id) => !validIds.has(id));
    if (invalid.length > 0) {
      return "Selected users must be existing Platform Users (internal Admins cannot be targeted).";
    }
    if (input.targetUserIds.length === 0) {
      return "Select at least one Platform User for this audience.";
    }
  }
  if (input.audienceType === "selected_workspaces") {
    const validWorkspaces = new Set(
      platformUsers.map((user) => user.workspaceId)
    );
    const invalid = input.targetWorkspaceIds.filter(
      (id) => !validWorkspaces.has(id)
    );
    if (invalid.length > 0) {
      return "Selected workspaces must belong to existing Platform Users.";
    }
    if (input.targetWorkspaceIds.length === 0) {
      return "Select at least one workspace for this audience.";
    }
  }
  if (input.audienceType === "subscription_plan") {
    if (!input.targetPlan || !(input.targetPlan in PLATFORM_PLAN_PRICES_USD)) {
      return "Select a valid subscription plan for this audience.";
    }
  }
  return null;
}

function nextAnnouncementId(state: DemoStoreState): string {
  const max = state.platformAdmin.announcements.reduce((highest, item) => {
    const match = item.id.match(/^ANN-(\d+)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `ANN-${String(max + 1).padStart(3, "0")}`;
}

function applySaveDraft(
  announcementId: string | null,
  actor: string,
  input: AnnouncementInput
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const validationError = validateAnnouncementInput(state, input);
    if (validationError) {
      outcome = fail(validationError);
      return;
    }
    const timestamp = stamp();
    const normalizedUserIds =
      input.audienceType === "selected_users"
        ? [...new Set(input.targetUserIds)]
        : [];
    const normalizedWorkspaceIds =
      input.audienceType === "selected_workspaces"
        ? [...new Set(input.targetWorkspaceIds)]
        : [];
    const normalizedPlan =
      input.audienceType === "subscription_plan" ? input.targetPlan : null;

    if (announcementId) {
      const existing = state.platformAdmin.announcements.find(
        (item) => item.id === announcementId
      );
      if (!existing) {
        outcome = fail("Announcement not found in shared demo state.");
        return;
      }
      if (existing.status !== "draft") {
        outcome = fail(
          "Only draft announcements can be edited. Published announcements are historical and cannot be silently rewritten."
        );
        return;
      }
      existing.title = input.title.trim();
      existing.summary = input.summary.trim();
      existing.message = input.message.trim();
      existing.category = input.category;
      existing.audienceType = input.audienceType;
      existing.targetUserIds = normalizedUserIds;
      existing.targetWorkspaceIds = normalizedWorkspaceIds;
      existing.targetPlan = normalizedPlan;
      existing.channel = input.channel;
      existing.updatedAt = timestamp;
      existing.resolvedTargetUserIds = null;
      existing.activity.unshift({
        id: uniqueId(`${existing.id}-act`),
        timestamp,
        type: "updated",
        actor,
        detail: "Draft announcement updated (demo).",
      });
      recordAudit(
        state,
        "announcement",
        "announcement_updated",
        existing.id,
        existing.title,
        actor,
        "Updated draft announcement in shared demo state. Not customer-visible until published."
      );
      outcome = {
        ...ok(
          `Draft ${existing.id} updated. Draft announcements are never customer-visible until published.`
        ),
        id: existing.id,
      };
      return;
    }

    const id = nextAnnouncementId(state);
    const announcement: PlatformAnnouncement = {
      id,
      title: input.title.trim(),
      summary: input.summary.trim(),
      message: input.message.trim(),
      category: input.category,
      audienceType: input.audienceType,
      targetUserIds: normalizedUserIds,
      targetWorkspaceIds: normalizedWorkspaceIds,
      targetPlan: normalizedPlan,
      channel: input.channel,
      status: "draft",
      createdBy: adminNameForEmail(actor),
      createdByEmail: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
      publishedAt: null,
      scheduledAt: null,
      archivedAt: null,
      resolvedTargetUserIds: null,
      notes: [],
      activity: [
        {
          id: uniqueId(`${id}-act`),
          timestamp,
          type: "created",
          actor,
          detail: "Draft announcement created (demo).",
        },
      ],
    };
    state.platformAdmin.announcements.unshift(announcement);
    recordAudit(
      state,
      "announcement",
      "announcement_created",
      announcement.id,
      announcement.title,
      actor,
      "Created draft announcement in shared demo state. Not customer-visible until published."
    );
    outcome = {
      ...ok(
        `Draft ${announcement.id} created. It is not customer-visible until published.`
      ),
      id: announcement.id,
    };
  });
  return outcome;
}

function applySchedule(
  announcementId: string,
  actor: string,
  scheduledAtInput: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const announcement = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!announcement) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    if (announcement.status !== "draft") {
      outcome = fail("Only draft announcements can be scheduled.");
      return;
    }
    const validationError = validateAnnouncementInput(state, {
      title: announcement.title,
      summary: announcement.summary,
      message: announcement.message,
      category: announcement.category,
      audienceType: announcement.audienceType,
      targetUserIds: announcement.targetUserIds,
      targetWorkspaceIds: announcement.targetWorkspaceIds,
      targetPlan: announcement.targetPlan,
      channel: announcement.channel,
    });
    if (validationError) {
      outcome = fail(validationError);
      return;
    }
    if (!scheduledAtInput) {
      outcome = fail("Select a schedule date and time.");
      return;
    }
    const scheduledDate = new Date(scheduledAtInput);
    if (Number.isNaN(scheduledDate.getTime())) {
      outcome = fail("Enter a valid schedule date and time.");
      return;
    }
    if (scheduledDate.getTime() <= Date.now()) {
      outcome = fail("Schedule date must be in the future.");
      return;
    }
    const targets = resolveAnnouncementTargetUsers(state, announcement);
    if (targets.length === 0) {
      outcome = fail(
        "Audience resolves to 0 Platform Users. Update the audience before scheduling."
      );
      return;
    }
    const timestamp = stamp();
    announcement.status = "scheduled";
    announcement.scheduledAt = scheduledDate.toISOString();
    announcement.resolvedTargetUserIds = targets.map((user) => user.id);
    announcement.updatedAt = timestamp;
    const note = noteInput?.trim() || undefined;
    if (note) announcement.notes.unshift(addNote(actor, note));
    announcement.activity.unshift({
      id: uniqueId(`${announcement.id}-act`),
      timestamp,
      type: "scheduled",
      actor,
      detail: `Scheduled for ${scheduledDate.toLocaleString("en-GB")} for ${targets.length} Platform User(s). Demo state only; no background scheduler exists.`,
    });
    recordAudit(
      state,
      "announcement",
      "announcement_scheduled",
      announcement.id,
      announcement.title,
      actor,
      `Scheduled announcement for ${targets.length} Platform User(s) in demo state only. No background scheduler or email delivery is connected.`,
      undefined,
      note
    );
    outcome = ok(
      `Announcement ${announcement.id} scheduled in demo state for ${scheduledDate.toLocaleString("en-GB")}. No background scheduler exists; publish or cancel it manually.`
    );
  });
  return outcome;
}

function applyCancelSchedule(
  announcementId: string,
  actor: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const announcement = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!announcement) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    if (announcement.status !== "scheduled") {
      outcome = fail("Only scheduled announcements can be cancelled.");
      return;
    }
    const timestamp = stamp();
    announcement.status = "draft";
    announcement.scheduledAt = null;
    announcement.resolvedTargetUserIds = null;
    announcement.updatedAt = timestamp;
    announcement.activity.unshift({
      id: uniqueId(`${announcement.id}-act`),
      timestamp,
      type: "schedule_cancelled",
      actor,
      detail: "Scheduled publication cancelled; returned to Draft.",
    });
    recordAudit(
      state,
      "announcement",
      "announcement_schedule_cancelled",
      announcement.id,
      announcement.title,
      actor,
      "Cancelled scheduled announcement and returned it to Draft in shared demo state."
    );
    outcome = ok(
      "Scheduled publication cancelled. Announcement returned to Draft and remains customer-invisible."
    );
  });
  return outcome;
}

function applyPublish(
  announcementId: string,
  actor: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const announcement = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!announcement) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    if (!["draft", "scheduled"].includes(announcement.status)) {
      outcome = fail(
        "Only draft or scheduled announcements can be published. Published announcements are historical records."
      );
      return;
    }
    const validationError = validateAnnouncementInput(state, {
      title: announcement.title,
      summary: announcement.summary,
      message: announcement.message,
      category: announcement.category,
      audienceType: announcement.audienceType,
      targetUserIds: announcement.targetUserIds,
      targetWorkspaceIds: announcement.targetWorkspaceIds,
      targetPlan: announcement.targetPlan,
      channel: announcement.channel,
    });
    if (validationError) {
      outcome = fail(validationError);
      return;
    }
    const targets = resolveAnnouncementTargetUsers(state, announcement);
    if (targets.length === 0) {
      outcome = fail(
        "Audience resolves to 0 Platform Users. Update the audience before publishing."
      );
      return;
    }
    const timestamp = stamp();
    let notificationsCreated = 0;
    if (announcement.channel !== "email") {
      targets.forEach((user) => {
        user.notifications.unshift({
          id: uniqueId(`${user.id}-ann`),
          createdAt: timestamp,
          subject: announcement.title,
          message: `${announcement.summary}\n\n${announcement.message}`,
          source: "admin",
          read: false,
          announcementId: announcement.id,
          category: announcement.category,
        });
        notificationsCreated += 1;
      });
    }
    const emailSimulated = announcement.channel !== "in_app";
    announcement.status = "published";
    announcement.publishedAt = timestamp;
    announcement.scheduledAt = null;
    announcement.archivedAt = null;
    announcement.updatedAt = timestamp;
    announcement.resolvedTargetUserIds = targets.map((user) => user.id);
    const note = noteInput?.trim() || undefined;
    if (note) announcement.notes.unshift(addNote(actor, note));
    const emailDetail = emailSimulated
      ? " Email channel is simulated and not delivered."
      : " In-app notification channel only.";
    announcement.activity.unshift({
      id: uniqueId(`${announcement.id}-act`),
      timestamp,
      type: "published",
      actor,
      detail: `Published to ${targets.length} targeted Platform User(s); created ${notificationsCreated} in-app demo notification(s).${emailDetail}`,
    });
    recordAudit(
      state,
      "announcement",
      "announcement_published",
      announcement.id,
      announcement.title,
      actor,
      `Published announcement to ${targets.length} targeted Platform User(s); created ${notificationsCreated} in-app demo notification(s).${emailDetail}`,
      undefined,
      note
    );
    if (notificationsCreated > 0) {
      recordAudit(
        state,
        "notification",
        "in_app_notifications_created",
        announcement.id,
        announcement.title,
        actor,
        `Created ${notificationsCreated} in-app demo notification(s) for ${targets.length} targeted Platform User(s).`
      );
    }
    outcome = ok(
      `Announcement ${announcement.id} published to ${targets.length} Platform User(s); ${notificationsCreated} in-app demo notification(s) created.${emailDetail}`
    );
  });
  return outcome;
}

function applyArchive(
  announcementId: string,
  actor: string,
  reasonInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const announcement = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!announcement) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    if (announcement.status === "archived") {
      outcome = fail("This announcement is already archived.");
      return;
    }
    const timestamp = stamp();
    const reason = reasonInput?.trim() || undefined;
    announcement.status = "archived";
    announcement.archivedAt = timestamp;
    announcement.updatedAt = timestamp;
    announcement.activity.unshift({
      id: uniqueId(`${announcement.id}-act`),
      timestamp,
      type: "archived",
      actor,
      detail: `Announcement archived${reason ? ` · ${reason}` : ""}. Historical notifications and audit records preserved.`,
    });
    recordAudit(
      state,
      "announcement",
      "announcement_archived",
      announcement.id,
      announcement.title,
      actor,
      "Archived announcement in shared demo state. Historical notifications and audit records preserved; nothing deleted.",
      reason
    );
    outcome = ok(
      "Announcement archived. Historical notifications and audit records are preserved; no customer records were deleted."
    );
  });
  return outcome;
}

function applyDuplicate(
  announcementId: string,
  actor: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const source = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!source) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    const timestamp = stamp();
    const id = nextAnnouncementId(state);
    const copy: PlatformAnnouncement = {
      ...source,
      id,
      title: `${source.title} (Copy)`,
      status: "draft",
      createdBy: adminNameForEmail(actor),
      createdByEmail: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
      publishedAt: null,
      scheduledAt: null,
      archivedAt: null,
      resolvedTargetUserIds: null,
      targetUserIds: [...source.targetUserIds],
      targetWorkspaceIds: [...source.targetWorkspaceIds],
      notes: [],
      activity: [
        {
          id: uniqueId(`${id}-act`),
          timestamp,
          type: "created",
          actor,
          detail: `Duplicated from ${source.id} as a new draft.`,
        },
      ],
    };
    state.platformAdmin.announcements.unshift(copy);
    recordAudit(
      state,
      "announcement",
      "announcement_duplicated",
      copy.id,
      copy.title,
      actor,
      `Duplicated announcement ${source.id} as new draft ${copy.id}.`
    );
    outcome = {
      ...ok(
        `Announcement duplicated as draft ${copy.id}. It is not customer-visible until published.`
      ),
      id: copy.id,
    };
  });
  return outcome;
}

function applyAnnouncementNote(
  announcementId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const announcement = state.platformAdmin.announcements.find(
      (item) => item.id === announcementId
    );
    if (!announcement) {
      outcome = fail("Announcement not found in shared demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal announcement note cannot be empty.");
      return;
    }
    const timestamp = stamp();
    announcement.notes.unshift(addNote(actor, body));
    announcement.activity.unshift({
      id: uniqueId(`${announcement.id}-act`),
      timestamp,
      type: "note_added",
      actor,
      detail: "Internal Admin note added (Admin-only).",
    });
    recordAudit(
      state,
      "announcement",
      "announcement_note_added",
      announcement.id,
      announcement.title,
      actor,
      "Internal announcement note added (Admin-only)."
    );
    outcome = ok(
      "Internal announcement note saved. It is never customer-visible."
    );
  });
  return outcome;
}

function applySecurityEventAction(
  eventId: string,
  actor: string,
  action: "review" | "resolve" | "note",
  bodyInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const event = state.platformAdmin.securityEvents.find(
      (item) => item.id === eventId
    );
    if (!event) {
      outcome = fail("Security event not found in demo state.");
      return;
    }
    const timestamp = stamp();
    if (action === "review") {
      if (event.reviewStatus === "resolved") {
        outcome = fail("This demo security event is already resolved.");
        return;
      }
      if (event.reviewStatus === "reviewed") {
        outcome = fail("This demo security event is already marked reviewed.");
        return;
      }
      event.reviewStatus = "reviewed";
      event.reviewedAt = timestamp;
      event.reviewedBy = actor;
      recordAudit(
        state,
        "security",
        "security_event_reviewed",
        event.id,
        event.resourceLabel,
        actor,
        "Marked simulated security event reviewed. This does not resolve a real security vulnerability or change authentication systems."
      );
      outcome = ok(
        "Simulated security event marked reviewed. This does not remediate a real security issue."
      );
      return;
    }
    if (action === "resolve") {
      if (event.reviewStatus === "resolved") {
        outcome = fail("This demo security event is already resolved.");
        return;
      }
      event.reviewStatus = "resolved";
      event.resolvedAt = timestamp;
      event.resolvedBy = actor;
      if (!event.reviewedAt) {
        event.reviewedAt = timestamp;
        event.reviewedBy = actor;
      }
      recordAudit(
        state,
        "security",
        "security_event_resolved",
        event.id,
        event.resourceLabel,
        actor,
        "Resolved review state for simulated security event. No real security remediation or access-control change was performed.",
        undefined,
        bodyInput
      );
      outcome = ok(
        "Simulated security event resolved. No real security remediation or access-control change was performed."
      );
      return;
    }
    const body = bodyInput?.trim() ?? "";
    if (!body) {
      outcome = fail("An internal security event note cannot be empty.");
      return;
    }
    event.notes.unshift(addNote(actor, body));
    recordAudit(
      state,
      "security",
      "security_event_note_added",
      event.id,
      event.resourceLabel,
      actor,
      "Internal security event note added (Admin-only)."
    );
    outcome = ok(
      "Internal security event note saved. It is Admin-only and never customer-visible."
    );
  });
  return outcome;
}

export const announcementOperations = {
  saveDraft: (
    announcementId: string | null,
    actor: string,
    input: AnnouncementInput
  ): OperationResult => applySaveDraft(announcementId, actor, input),
  schedule: (
    announcementId: string,
    actor: string,
    scheduledAt: string,
    note?: string
  ): OperationResult => applySchedule(announcementId, actor, scheduledAt, note),
  cancelSchedule: (
    announcementId: string,
    actor: string
  ): OperationResult => applyCancelSchedule(announcementId, actor),
  publish: (
    announcementId: string,
    actor: string,
    note?: string
  ): OperationResult => applyPublish(announcementId, actor, note),
  archive: (
    announcementId: string,
    actor: string,
    reason?: string
  ): OperationResult => applyArchive(announcementId, actor, reason),
  duplicate: (announcementId: string, actor: string): OperationResult =>
    applyDuplicate(announcementId, actor),
  addNote: (
    announcementId: string,
    actor: string,
    note: string
  ): OperationResult => applyAnnouncementNote(announcementId, actor, note),
};

export const securityEventOperations = {
  markReviewed: (eventId: string, actor: string): OperationResult =>
    applySecurityEventAction(eventId, actor, "review"),
  resolve: (
    eventId: string,
    actor: string,
    note?: string
  ): OperationResult => applySecurityEventAction(eventId, actor, "resolve", note),
  addNote: (
    eventId: string,
    actor: string,
    note: string
  ): OperationResult => applySecurityEventAction(eventId, actor, "note", note),
};
