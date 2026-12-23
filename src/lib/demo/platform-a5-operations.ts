import {
  mutateDemoState,
  type DemoStoreState,
} from "./demo-api";
import type { PlatformAdminNote } from "./platform-admin-data";
import type { OperationResult } from "./platform-admin-operations";
import {
  PLATFORM_SUPPORT_ADMINS,
  PLATFORM_SUPPORT_CATEGORY_LABELS,
  PLATFORM_SUPPORT_PRIORITY_LABELS,
  PLATFORM_SUPPORT_STATUS_LABELS,
  getSupportAdminById,
  mapSupportStatusToLegacyTicket,
  type PlatformAutomationIssueSeverity,
  type PlatformSupportCategory,
  type PlatformSupportPriority,
  type PlatformSupportRequest,
  type PlatformSupportStatus,
} from "./platform-a5-data";
import type { PlatformAdminAuditKind } from "./platform-a4-data";

const ok = (message: string): OperationResult => ({ ok: true, message });
const fail = (error: string): OperationResult => ({ ok: false, error });

function stamp(): string {
  return new Date().toISOString();
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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

function adminNameForEmail(email: string): string {
  return (
    PLATFORM_SUPPORT_ADMINS.find((admin) => admin.email === email)?.name ??
    "Clientol Admin"
  );
}

function nextSupportTicketId(state: DemoStoreState): string {
  const max = state.platformAdmin.supportRequests.reduce((highest, ticket) => {
    const match = ticket.id.match(/^SUP-(\d+)$/);
    if (!match) return highest;
    return Math.max(highest, Number(match[1]));
  }, 400);
  return `SUP-${max + 1}`;
}

function syncLegacySupportTicket(
  state: DemoStoreState,
  ticket: PlatformSupportRequest
): void {
  const user = state.platformAdmin.users.find(
    (candidate) => candidate.id === ticket.platformUserId
  );
  if (!user) return;
  if (ticket.internalOnly) {
    user.supportTickets = user.supportTickets.filter(
      (entry) => entry.id !== ticket.id
    );
    return;
  }
  const summary = {
    id: ticket.id,
    subject: ticket.subject,
    status: mapSupportStatusToLegacyTicket(ticket.status),
    createdAt: ticket.createdAt,
  };
  const existingIndex = user.supportTickets.findIndex(
    (entry) => entry.id === ticket.id
  );
  if (existingIndex >= 0) {
    user.supportTickets[existingIndex] = summary;
  } else {
    user.supportTickets.unshift(summary);
  }
}

function applyWorkflowAction(
  workflowId: string,
  actor: string,
  action: "pause" | "resume" | "disable" | "enable",
  reasonInput?: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const workflow = state.workflows.find((item) => item.id === workflowId);
    if (!workflow) {
      outcome = fail("Workflow not found in shared demo state.");
      return;
    }
    const timestamp = stamp();
    const reason = reasonInput?.trim() ?? "";
    const note = noteInput?.trim() || undefined;

    if (action === "pause") {
      if (!reason) {
        outcome = fail("A reason is required to pause a workflow.");
        return;
      }
      if (workflow.status !== "active") {
        outcome = fail("Only active demo workflows can be paused.");
        return;
      }
      workflow.status = "paused";
      workflow.updated_at = timestamp;
      recordAudit(
        state,
        "workflow",
        "workflow_paused",
        workflow.id,
        workflow.name,
        actor,
        "Paused workflow in shared demo state. Future simulated execution is blocked; execution history preserved.",
        reason,
        note
      );
      outcome = ok(
        "Workflow paused in shared demo state. Future simulated execution is blocked; workflow definition and execution history are preserved."
      );
      return;
    }

    if (action === "resume") {
      if (workflow.status !== "paused") {
        outcome = fail("Only paused demo workflows can be resumed.");
        return;
      }
      workflow.status = "active";
      workflow.updated_at = timestamp;
      recordAudit(
        state,
        "workflow",
        "workflow_resumed",
        workflow.id,
        workflow.name,
        actor,
        "Resumed workflow in shared demo state. Simulated execution eligibility restored where workflow prerequisites are met.",
        undefined,
        note
      );
      outcome = ok(
        "Workflow resumed in shared demo state. Simulated execution eligibility is restored where workflow prerequisites are met."
      );
      return;
    }

    if (action === "disable") {
      if (!reason) {
        outcome = fail("A reason is required to disable a workflow.");
        return;
      }
      if (workflow.status === "archived") {
        outcome = fail("This demo workflow is already disabled/archived.");
        return;
      }
      workflow.status = "archived";
      workflow.updated_at = timestamp;
      recordAudit(
        state,
        "workflow",
        "workflow_disabled",
        workflow.id,
        workflow.name,
        actor,
        "Disabled workflow (archived status) in shared demo state. Definition and execution records preserved; future simulated execution is blocked.",
        reason,
        note
      );
      outcome = ok(
        "Workflow disabled (archived) in shared demo state. Definition and execution records are preserved; future simulated execution is blocked."
      );
      return;
    }

    if (workflow.status !== "archived") {
      outcome = fail("Only disabled/archived demo workflows can be enabled.");
      return;
    }
    workflow.status = "active";
    workflow.updated_at = timestamp;
    recordAudit(
      state,
      "workflow",
      "workflow_enabled",
      workflow.id,
      workflow.name,
      actor,
      "Enabled workflow in shared demo state. Simulated execution eligibility restored where workflow prerequisites are met.",
      undefined,
      note
    );
    outcome = ok(
      "Workflow enabled in shared demo state. Simulated execution eligibility is restored where workflow prerequisites are met."
    );
  });
  return outcome;
}

function applyWorkflowNote(
  workflowId: string,
  actor: string,
  noteInput: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const workflow = state.workflows.find((item) => item.id === workflowId);
    if (!workflow) {
      outcome = fail("Workflow not found in shared demo state.");
      return;
    }
    const body = noteInput.trim();
    if (!body) {
      outcome = fail("An internal workflow note cannot be empty.");
      return;
    }
    const notes = state.platformAdmin.workflowNotes[workflowId] ?? [];
    state.platformAdmin.workflowNotes[workflowId] = [
      addNote(actor, body),
      ...notes,
    ];
    recordAudit(
      state,
      "workflow",
      "workflow_note_added",
      workflow.id,
      workflow.name,
      actor,
      "Internal workflow note added (Admin-only)."
    );
    outcome = ok(
      "Internal workflow note saved. It is never rendered in the customer application."
    );
  });
  return outcome;
}

function applyIssueAction(
  issueId: string,
  actor: string,
  action: "mark_reviewed" | "resolve" | "note",
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const issue = state.platformAdmin.automationIssues.find(
      (item) => item.id === issueId
    );
    if (!issue) {
      outcome = fail("Automation issue not found in demo state.");
      return;
    }
    const timestamp = stamp();
    if (action === "mark_reviewed") {
      if (issue.status === "resolved") {
        outcome = fail("This demo issue is already resolved.");
        return;
      }
      if (issue.status === "reviewed") {
        outcome = fail("This demo issue is already marked reviewed.");
        return;
      }
      issue.status = "reviewed";
      issue.reviewedAt = timestamp;
      issue.reviewedBy = actor;
      recordAudit(
        state,
        "automation_issue",
        "issue_marked_reviewed",
        issue.id,
        issue.summary,
        actor,
        "Marked automation/AI issue reviewed in demo state. No live workflow, AI service or provider was repaired."
      );
      outcome = ok(
        "Demo automation issue marked reviewed. This does not repair or verify any real AI service or workflow."
      );
      return;
    }
    if (action === "resolve") {
      if (issue.status === "resolved") {
        outcome = fail("This demo issue is already resolved.");
        return;
      }
      issue.status = "resolved";
      issue.resolvedAt = timestamp;
      issue.resolvedBy = actor;
      if (!issue.reviewedAt) {
        issue.reviewedAt = timestamp;
        issue.reviewedBy = actor;
      }
      recordAudit(
        state,
        "automation_issue",
        "issue_resolved",
        issue.id,
        issue.summary,
        actor,
        "Resolved/closed automation/AI issue in demo state. No live service, workflow or provider repair was performed.",
        undefined,
        noteInput
      );
      outcome = ok(
        "Demo automation issue marked resolved. No live workflow, AI service or provider was changed."
      );
      return;
    }
    const body = noteInput?.trim() ?? "";
    if (!body) {
      outcome = fail("An internal issue note cannot be empty.");
      return;
    }
    issue.notes.unshift(addNote(actor, body));
    recordAudit(
      state,
      "automation_issue",
      "issue_note_added",
      issue.id,
      issue.summary,
      actor,
      "Internal automation/AI issue note added (Admin-only)."
    );
    outcome = ok(
      "Internal issue note saved. It is never rendered in the customer application."
    );
  });
  return outcome;
}

function applySupportCreate(
  platformUserId: string,
  subjectInput: string,
  detailsInput: string,
  categoryInput?: PlatformSupportCategory
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const user = state.platformAdmin.users.find(
      (candidate) => candidate.id === platformUserId
    );
    if (!user) {
      outcome = fail("Customer record not found in demo state.");
      return;
    }
    const subject = subjectInput.trim();
    const details = detailsInput.trim();
    if (!subject || !details) {
      outcome = fail("Subject and request details are required.");
      return;
    }
    const category: PlatformSupportCategory =
      categoryInput && PLATFORM_SUPPORT_CATEGORY_LABELS[categoryInput]
        ? categoryInput
        : "general_enquiry";
    const timestamp = stamp();
    const id = nextSupportTicketId(state);
    const ticket: PlatformSupportRequest = {
      id,
      subject,
      platformUserId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      workspaceId: user.workspaceId,
      workspaceName: user.business.name,
      category,
      priority: "normal",
      status: "new",
      assignedAdminId: null,
      assignedAdminName: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      lastResponseAt: null,
      resolvedAt: null,
      closedAt: null,
      reopenedAt: null,
      relatedCampaignId: null,
      relatedWorkflowId: null,
      internalOnly: false,
      messages: [
        {
          id: uniqueId(`${id}-msg`),
          authorType: "customer",
          authorName: user.name,
          authorEmail: user.email,
          body: details,
          createdAt: timestamp,
        },
      ],
      internalNotes: [],
      activity: [
        {
          id: uniqueId(`${id}-act`),
          timestamp,
          type: "created",
          actor: `${user.name} (customer demo)`,
          detail: "Support request submitted via customer help form.",
        },
      ],
    };
    state.platformAdmin.supportRequests.unshift(ticket);
    syncLegacySupportTicket(state, ticket);
    recordAudit(
      state,
      "support",
      "support_request_submitted",
      ticket.id,
      ticket.subject,
      `${user.name} (customer)`,
      "Customer submitted support request via demo help form. No real email or external notification was sent."
    );
    outcome = ok(
      `Support request ${ticket.id} saved to shared demo state. No email or external notification was sent.`
    );
  });
  return outcome;
}

function applySupportAction(
  ticketId: string,
  actor: string,
  action:
    | "assign"
    | "priority"
    | "status"
    | "reply"
    | "internal_note"
    | "resolve"
    | "reopen"
    | "close",
  input: {
    adminId?: string | null;
    priority?: PlatformSupportPriority;
    status?: PlatformSupportStatus;
    body?: string;
    reason?: string;
    note?: string;
  }
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const ticket = state.platformAdmin.supportRequests.find(
      (item) => item.id === ticketId
    );
    if (!ticket) {
      outcome = fail("Support ticket not found in shared demo state.");
      return;
    }
    const timestamp = stamp();
    const pushActivity = (
      type: PlatformSupportRequest["activity"][number]["type"],
      detail: string
    ) => {
      ticket.activity.unshift({
        id: uniqueId(`${ticket.id}-act`),
        timestamp,
        type,
        actor,
        detail,
      });
    };

    if (action === "assign") {
      const adminId = input.adminId ?? null;
      const admin = getSupportAdminById(adminId);
      if (adminId && !admin) {
        outcome = fail("Selected Admin assignee was not found.");
        return;
      }
      if (ticket.assignedAdminId === adminId) {
        outcome = fail(
          adminId
            ? "This ticket is already assigned to that Admin."
            : "This ticket is already unassigned."
        );
        return;
      }
      ticket.assignedAdminId = admin?.id ?? null;
      ticket.assignedAdminName = admin?.name ?? null;
      ticket.updatedAt = timestamp;
      const detail = admin
        ? `Assigned to ${admin.name}.`
        : "Assignment removed (Unassigned).";
      pushActivity("assigned", detail);
      recordAudit(
        state,
        "support",
        adminId ? "support_assigned" : "support_unassigned",
        ticket.id,
        ticket.subject,
        actor,
        detail
      );
      outcome = ok(
        admin
          ? `Ticket assigned to ${admin.name} in shared demo state.`
          : "Ticket assignment cleared (Unassigned) in shared demo state."
      );
      return;
    }

    if (action === "priority") {
      const priority = input.priority;
      if (!priority || !PLATFORM_SUPPORT_PRIORITY_LABELS[priority]) {
        outcome = fail("Select a valid support priority.");
        return;
      }
      if (ticket.priority === priority) {
        outcome = fail("This ticket already has that priority.");
        return;
      }
      const previous = ticket.priority;
      ticket.priority = priority;
      ticket.updatedAt = timestamp;
      pushActivity(
        "priority_changed",
        `Priority changed from ${PLATFORM_SUPPORT_PRIORITY_LABELS[previous]} to ${PLATFORM_SUPPORT_PRIORITY_LABELS[priority]}.`
      );
      recordAudit(
        state,
        "support",
        "support_priority_changed",
        ticket.id,
        ticket.subject,
        actor,
        `Priority changed from ${PLATFORM_SUPPORT_PRIORITY_LABELS[previous]} to ${PLATFORM_SUPPORT_PRIORITY_LABELS[priority]}.`
      );
      outcome = ok(
        `Ticket priority changed to ${PLATFORM_SUPPORT_PRIORITY_LABELS[priority]}.`
      );
      return;
    }

    if (action === "status") {
      const status = input.status;
      if (!status || !PLATFORM_SUPPORT_STATUS_LABELS[status]) {
        outcome = fail("Select a valid support status.");
        return;
      }
      if (ticket.status === status) {
        outcome = fail("This ticket already has that status.");
        return;
      }
      const previous = ticket.status;
      const wasResolvedOrClosed = ["resolved", "closed"].includes(previous);
      ticket.status = status;
      if (status === "resolved") {
        ticket.resolvedAt = timestamp;
        ticket.closedAt = null;
      } else if (status === "closed") {
        ticket.closedAt = timestamp;
        ticket.resolvedAt = ticket.resolvedAt ?? timestamp;
      } else if (wasResolvedOrClosed) {
        ticket.reopenedAt = timestamp;
        ticket.resolvedAt = null;
        ticket.closedAt = null;
      }
      ticket.updatedAt = timestamp;
      pushActivity(
        "status_changed",
        `Status changed from ${PLATFORM_SUPPORT_STATUS_LABELS[previous]} to ${PLATFORM_SUPPORT_STATUS_LABELS[status]}.`
      );
      recordAudit(
        state,
        "support",
        "support_status_changed",
        ticket.id,
        ticket.subject,
        actor,
        `Status changed from ${PLATFORM_SUPPORT_STATUS_LABELS[previous]} to ${PLATFORM_SUPPORT_STATUS_LABELS[status]}.`
      );
      syncLegacySupportTicket(state, ticket);
      outcome = ok(
        `Ticket status changed to ${PLATFORM_SUPPORT_STATUS_LABELS[status]}.`
      );
      return;
    }

    if (action === "reply") {
      const body = input.body?.trim() ?? "";
      if (!body) {
        outcome = fail("A customer reply cannot be empty.");
        return;
      }
      ticket.messages.push({
        id: uniqueId(`${ticket.id}-msg`),
        authorType: "admin",
        authorName: adminNameForEmail(actor),
        authorEmail: actor,
        body,
        createdAt: timestamp,
      });
      ticket.updatedAt = timestamp;
      ticket.lastResponseAt = timestamp;
      pushActivity(
        "admin_reply",
        "Admin replied to customer (saved to demo conversation; no email sent)."
      );
      recordAudit(
        state,
        "support",
        "support_reply_sent",
        ticket.id,
        ticket.subject,
        actor,
        "Customer-visible reply saved to shared demo state. No real email or external notification was sent."
      );
      syncLegacySupportTicket(state, ticket);
      outcome = ok(
        "Reply saved to the customer-visible conversation in shared demo state. No real email or notification was sent."
      );
      return;
    }

    if (action === "internal_note") {
      const body = input.body?.trim() ?? "";
      if (!body) {
        outcome = fail("An internal note cannot be empty.");
        return;
      }
      ticket.internalNotes.unshift(addNote(actor, body));
      ticket.updatedAt = timestamp;
      pushActivity("internal_note", "Internal Admin note added (Admin-only).");
      recordAudit(
        state,
        "support",
        "support_internal_note_added",
        ticket.id,
        ticket.subject,
        actor,
        "Internal support note added (Admin-only; never customer-visible)."
      );
      outcome = ok(
        "Internal note saved. It is never rendered in customer-visible conversation or customer exports."
      );
      return;
    }

    if (action === "resolve") {
      if (["resolved", "closed"].includes(ticket.status)) {
        outcome = fail("This ticket is already resolved or closed.");
        return;
      }
      ticket.status = "resolved";
      ticket.resolvedAt = timestamp;
      ticket.closedAt = null;
      ticket.updatedAt = timestamp;
      pushActivity("resolved", "Ticket marked resolved in demo state.");
      recordAudit(
        state,
        "support",
        "support_ticket_resolved",
        ticket.id,
        ticket.subject,
        actor,
        "Ticket marked resolved in shared demo state. Conversation and history preserved.",
        undefined,
        input.note
      );
      syncLegacySupportTicket(state, ticket);
      outcome = ok(
        "Ticket marked resolved in shared demo state. Conversation and history are preserved."
      );
      return;
    }

    if (action === "reopen") {
      if (!["resolved", "closed"].includes(ticket.status)) {
        outcome = fail("Only resolved or closed tickets can be reopened.");
        return;
      }
      ticket.status = "open";
      ticket.resolvedAt = null;
      ticket.closedAt = null;
      ticket.reopenedAt = timestamp;
      ticket.updatedAt = timestamp;
      pushActivity(
        "reopened",
        `Ticket reopened${input.reason?.trim() ? ` · ${input.reason.trim()}` : ""}.`
      );
      recordAudit(
        state,
        "support",
        "support_ticket_reopened",
        ticket.id,
        ticket.subject,
        actor,
        "Ticket reopened to Open in shared demo state. Conversation and history preserved.",
        input.reason
      );
      syncLegacySupportTicket(state, ticket);
      outcome = ok("Ticket reopened in shared demo state.");
      return;
    }

    if (ticket.status === "closed") {
      outcome = fail("This demo ticket is already closed.");
      return;
    }
    ticket.status = "closed";
    ticket.closedAt = timestamp;
    ticket.resolvedAt = ticket.resolvedAt ?? timestamp;
    ticket.updatedAt = timestamp;
    pushActivity("closed", "Ticket closed in demo state.");
    recordAudit(
      state,
      "support",
      "support_ticket_closed",
      ticket.id,
      ticket.subject,
      actor,
      "Ticket closed in shared demo state. Conversation and history preserved.",
      undefined,
      input.note
    );
    syncLegacySupportTicket(state, ticket);
    outcome = ok(
      "Ticket closed in shared demo state. Conversation and history are preserved."
    );
  });
  return outcome;
}

export const workflowOperations = {
  pause: (
    workflowId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult =>
    applyWorkflowAction(workflowId, actor, "pause", reason, note),
  resume: (
    workflowId: string,
    actor: string,
    note?: string
  ): OperationResult =>
    applyWorkflowAction(workflowId, actor, "resume", undefined, note),
  disable: (
    workflowId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult =>
    applyWorkflowAction(workflowId, actor, "disable", reason, note),
  enable: (
    workflowId: string,
    actor: string,
    note?: string
  ): OperationResult =>
    applyWorkflowAction(workflowId, actor, "enable", undefined, note),
  addNote: (workflowId: string, actor: string, note: string): OperationResult =>
    applyWorkflowNote(workflowId, actor, note),
};

export const automationIssueOperations = {
  markReviewed: (issueId: string, actor: string): OperationResult =>
    applyIssueAction(issueId, actor, "mark_reviewed"),
  resolve: (
    issueId: string,
    actor: string,
    note?: string
  ): OperationResult => applyIssueAction(issueId, actor, "resolve", note),
  addNote: (issueId: string, actor: string, note: string): OperationResult =>
    applyIssueAction(issueId, actor, "note", note),
};

export const supportOperations = {
  createCustomerRequest: (
    platformUserId: string,
    subject: string,
    details: string,
    category?: PlatformSupportCategory
  ): OperationResult =>
    applySupportCreate(platformUserId, subject, details, category),
  assign: (
    ticketId: string,
    actor: string,
    adminId: string | null
  ): OperationResult =>
    applySupportAction(ticketId, actor, "assign", { adminId }),
  changePriority: (
    ticketId: string,
    actor: string,
    priority: PlatformSupportPriority
  ): OperationResult =>
    applySupportAction(ticketId, actor, "priority", { priority }),
  changeStatus: (
    ticketId: string,
    actor: string,
    status: PlatformSupportStatus
  ): OperationResult =>
    applySupportAction(ticketId, actor, "status", { status }),
  reply: (ticketId: string, actor: string, body: string): OperationResult =>
    applySupportAction(ticketId, actor, "reply", { body }),
  addInternalNote: (
    ticketId: string,
    actor: string,
    body: string
  ): OperationResult =>
    applySupportAction(ticketId, actor, "internal_note", { body }),
  resolve: (
    ticketId: string,
    actor: string,
    note?: string
  ): OperationResult =>
    applySupportAction(ticketId, actor, "resolve", { note }),
  reopen: (
    ticketId: string,
    actor: string,
    reason?: string
  ): OperationResult =>
    applySupportAction(ticketId, actor, "reopen", { reason }),
  close: (
    ticketId: string,
    actor: string,
    note?: string
  ): OperationResult =>
    applySupportAction(ticketId, actor, "close", { note }),
};

// Reserved for future severity typing in issue operations.
export type { PlatformAutomationIssueSeverity };
