import type { BusinessType } from "@/lib/business-types";

import {
  mutateDemoState,
  pauseWorkspaceJobs,
  type DemoStoreState,
} from "./demo-api";
import {
  getPlanCatalogItem,
  getRemainingCredits,
  PLATFORM_PLAN_CATALOG,
  type PlatformPlanName,
  type PlatformUserRecord,
} from "./platform-admin-data";

export interface OperationResult {
  ok: boolean;
  message?: string;
  error?: string;
  /** Optional created/affected record ID for composer flows. */
  id?: string;
}

export type WorkspaceAction =
  | "edit"
  | "activate"
  | "suspend"
  | "restrict"
  | "remove_restriction"
  | "note";

export type SubscriptionAction =
  | "change_plan"
  | "extend_trial"
  | "activate"
  | "mark_paid"
  | "mark_failed"
  | "cancel"
  | "renew"
  | "note";

export type CreditAction = "adjust_credits";

export interface WorkspaceEditInput {
  name: string;
  businessType: string;
  services: string;
  description: string;
  website: string;
}

const ok = (message: string): OperationResult => ({ ok: true, message });
const fail = (error: string): OperationResult => ({ ok: false, error });

function stamp(): string {
  return new Date().toISOString();
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatAction(
  action: WorkspaceAction | SubscriptionAction | CreditAction
): string {
  return action.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function recordAdminEvent(
  user: PlatformUserRecord,
  action: WorkspaceAction | SubscriptionAction | CreditAction,
  actor: string,
  detail: string,
  kind: "account" | "restriction" | "subscription" | "credit" = "account",
  resourceHref?: string
): void {
  const timestamp = stamp();
  user.auditEvents.unshift({
    id: uniqueId(`${user.id}-audit`),
    timestamp,
    kind,
    status: action,
    reason: detail,
    actor,
  });
  user.activity.unshift({
    id: uniqueId(`${user.id}-activity`),
    timestamp,
    description: `Admin action: ${formatAction(action)}`,
    resource: user.business.name,
    status: "Recorded",
    href: resourceHref,
  });
}

/**
 * The active `platform_user` demo identity maps to the primary customer workspace.
 * Keep its name, status and business profile aligned with the admin record so
 * both identities read the same underlying demo store.
 */
function syncSharedCustomerState(
  state: DemoStoreState,
  user: PlatformUserRecord
): void {
  if (user.demoAccountId !== "platform_user") return;
  const primary = state.workspaces[0];
  if (primary) {
    primary.name = user.business.name;
    primary.status = user.accountStatus === "suspended" ? "suspended" : "active";
  }
  state.businessProfile.display_name = user.business.name;
  state.businessProfile.business_type = mapBusinessType(user.business.type);
  state.businessProfile.primary_country = user.country;
  if (user.workspaceDescription !== null) {
    state.businessProfile.description = user.workspaceDescription;
  }
  if (user.workspaceWebsite !== null) {
    state.businessProfile.website_url = user.workspaceWebsite;
  }
}

function mapBusinessType(value: string): BusinessType {
  const normalized = value.toLowerCase();
  if (normalized.includes("agency")) return "agency";
  if (normalized.includes("consult") || normalized.includes("advisory"))
    return "consultant";
  if (normalized.includes("enterprise")) return "enterprise";
  if (
    normalized.includes("small") ||
    normalized.includes("sme") ||
    normalized.includes(" SMB")
  )
    return "sme";
  if (normalized.includes("freelance")) return "freelancer";
  if (normalized.includes("independent")) return "independent_professional";
  return "other";
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function addDays(iso: string, days: number): string {
  const date = new Date(iso);
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

function futureDate(days: number): string {
  return addDays(stamp(), days);
}

function applyWorkspaceAction(
  userId: string,
  actor: string,
  action: WorkspaceAction,
  input: {
    reason?: string;
    note?: string;
    edit?: WorkspaceEditInput;
  }
): OperationResult {
  let outcome: OperationResult = ok("");

  mutateDemoState((state) => {
    const user = state.platformAdmin.users.find((candidate) => candidate.id === userId);
    if (!user) {
      outcome = fail("Workspace record not found in demo state.");
      return;
    }
    const href = `/super-admin/workspaces?workspace=${user.workspaceId}`;
    const timestamp = stamp();

    if (action === "edit") {
      const edit = input.edit;
      if (!edit || !edit.name.trim()) {
        outcome = fail("Workspace name is required.");
        return;
      }
      const website = edit.website.trim();
      if (website && !/^https?:\/\/\S+$/i.test(website)) {
        outcome = fail("Website must start with http:// or https://.");
        return;
      }
      user.business.name = edit.name.trim();
      user.business.type = edit.businessType.trim() || "Other";
      user.business.services = splitList(edit.services);
      user.workspaceDescription = edit.description.trim() || null;
      user.workspaceWebsite = website || null;
      recordAdminEvent(
        user,
        action,
        actor,
        "Administrative workspace profile edit",
        "account",
        href
      );
      syncSharedCustomerState(state, user);
      outcome = ok("Workspace details updated in shared demo state and customer workspace.");
      return;
    }

    if (action === "suspend") {
      if (user.accountStatus === "suspended") {
        outcome = fail("This workspace is already suspended.");
        return;
      }
      const reason = input.reason?.trim();
      if (!reason) {
        outcome = fail("A suspension reason is required.");
        return;
      }
      user.accountStatus = "suspended";
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-status`),
        timestamp,
        kind: "account",
        status: "suspended",
        reason,
        note: input.note?.trim() || undefined,
        actor,
      });
      if (user.demoAccountId === "platform_user") {
        pauseWorkspaceJobs(state);
        syncSharedCustomerState(state, user);
      }
      recordAdminEvent(user, action, actor, `${reason}${input.note?.trim() ? ` · ${input.note.trim()}` : ""}`, "account", href);
      outcome = ok("Workspace suspended. Customer access and running demo jobs are paused.");
      return;
    }

    if (action === "activate") {
      if (user.accountStatus !== "suspended" && !user.restriction?.active) {
        outcome = fail("This workspace is already active or restricted.");
        return;
      }
      user.accountStatus = user.restriction?.active ? "restricted" : "active";
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-status`),
        timestamp,
        kind: "account",
        status: user.accountStatus,
        reason: "Workspace reactivated by administrator",
        actor,
      });
      syncSharedCustomerState(state, user);
      recordAdminEvent(
        user,
        action,
        actor,
        user.restriction?.active
          ? "Suspension removed; campaign and automation restriction remains active"
          : "Suspension removed",
        "account",
        href
      );
      outcome = ok(
        user.restriction?.active
          ? "Workspace reactivated, but its campaign and automation restriction remains active."
          : "Workspace reactivated in the customer demo experience."
      );
      return;
    }

    if (action === "restrict") {
      const reason = input.reason?.trim();
      if (!reason) {
        outcome = fail("A restriction reason is required.");
        return;
      }
      if (user.accountStatus === "suspended") {
        outcome = fail("Reactivate the suspended workspace before applying a restriction.");
        return;
      }
      if (user.restriction?.active) {
        outcome = fail("A campaign and automation restriction is already active.");
        return;
      }
      user.restriction = {
        active: true,
        reason,
        appliedAt: timestamp,
        removedAt: null,
      };
      user.accountStatus = "restricted";
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-restriction`),
        timestamp,
        kind: "restriction",
        status: "restricted",
        reason: `Campaign & automation execution paused: ${reason}`,
        actor,
      });
      if (user.demoAccountId === "platform_user") {
        pauseWorkspaceJobs(state);
        syncSharedCustomerState(state, user);
      }
      recordAdminEvent(
        user,
        action,
        actor,
        `Campaign & automation execution paused: ${reason}`,
        "restriction",
        href
      );
      outcome = ok("Campaign and automation restriction applied in demo state.");
      return;
    }

    if (action === "remove_restriction") {
      if (!user.restriction?.active) {
        outcome = fail("No active restriction to remove.");
        return;
      }
      const reason = input.reason?.trim() || "Restriction removed by administrator";
      user.restriction = {
        active: false,
        reason,
        appliedAt: user.restriction.appliedAt,
        removedAt: timestamp,
      };
      if (user.accountStatus === "restricted") user.accountStatus = "active";
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-restriction`),
        timestamp,
        kind: "restriction",
        status: "active",
        reason,
        actor,
      });
      syncSharedCustomerState(state, user);
      recordAdminEvent(user, action, actor, reason, "restriction", href);
      outcome = ok("Restriction removed. Campaign and automation capabilities are restored.");
      return;
    }

    if (action === "note") {
      const body = input.note?.trim();
      if (!body) {
        outcome = fail("An internal workspace note cannot be empty.");
        return;
      }
      user.workspaceNotes.unshift({
        id: uniqueId(`${user.id}-wsnote`),
        createdAt: timestamp,
        author: actor,
        body,
      });
      recordAdminEvent(user, action, actor, "Internal workspace note added (admin only)", "account", href);
      outcome = ok("Internal workspace note saved. It is never shown in the customer workspace.");
    }
  });

  return outcome;
}

function applySubscriptionAction(
  userId: string,
  actor: string,
  action: SubscriptionAction,
  input: {
    plan?: PlatformPlanName;
    days?: number;
    reason?: string;
    note?: string;
    timing?: "immediate" | "period_end";
  }
): OperationResult {
  let outcome: OperationResult = ok("");

  mutateDemoState((state) => {
    const user = state.platformAdmin.users.find((candidate) => candidate.id === userId);
    if (!user) {
      outcome = fail("Subscription record not found in demo state.");
      return;
    }
    const timestamp = stamp();
    const href = `/super-admin/subscriptions?subscription=${user.subscriptionId}`;

    if (action === "change_plan") {
      const nextPlan = input.plan;
      if (!nextPlan || !PLATFORM_PLAN_CATALOG.some((plan) => plan.name === nextPlan)) {
        outcome = fail("Select a valid existing plan.");
        return;
      }
      if (nextPlan === user.subscriptionPlan) {
        outcome = fail("The selected plan is already assigned.");
        return;
      }
      const oldEntitlement = getPlanCatalogItem(user.subscriptionPlan);
      const newEntitlement = getPlanCatalogItem(nextPlan);
      user.subscriptionPlan = nextPlan;
      user.creditsAllocated = newEntitlement.creditsPerMonth;
      user.creditLimit = newEntitlement.creditsPerMonth;
      user.creditsBalance = getRemainingCredits(user);
      user.creditEvents.unshift({
        id: uniqueId(`${user.id}-credit-plan`),
        timestamp,
        type: "allocated",
        amount: newEntitlement.creditsPerMonth - oldEntitlement.creditsPerMonth,
        reason: `Plan change ${oldEntitlement.name} → ${newEntitlement.name} · allocation ${oldEntitlement.creditsPerMonth.toLocaleString("en-US")} → ${newEntitlement.creditsPerMonth.toLocaleString("en-US")} (demo)`,
        actor,
      });
      if (user.subscriptionStatus === "free_trial") {
        user.subscriptionStatus = "active";
        user.paymentStatus = "paid";
        user.trialExpiresAt = null;
      }
      if (user.subscriptionStatus === "active") {
        user.renewalDate = user.renewalDate ?? futureDate(30);
      }
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-subplan`),
        timestamp,
        kind: "subscription",
        status: `plan_changed_to_${nextPlan}`,
        reason: `Demo plan change from ${oldEntitlement.name} to ${newEntitlement.name}. Simulated only; no payment or invoice was processed.`,
        note: input.note?.trim() || undefined,
        actor,
      });
      recordAdminEvent(
        user,
        action,
        actor,
        `${oldEntitlement.name} → ${newEntitlement.name}; credits ${oldEntitlement.creditsPerMonth} → ${newEntitlement.creditsPerMonth} (simulated, no payment processed)`,
        "subscription",
        href
      );
      outcome = ok(
        `Demo plan changed to ${nextPlan}. Customer plan and credit allocation updated; no payment was processed.`
      );
      return;
    }

    if (action === "extend_trial") {
      const days = Number(input.days);
      const reason = input.reason?.trim();
      if (!reason) {
        outcome = fail("A trial extension reason is required.");
        return;
      }
      if (!Number.isInteger(days) || days <= 0 || days > 365) {
        outcome = fail("Enter a whole number of days between 1 and 365.");
        return;
      }
      if (user.subscriptionStatus !== "free_trial" || !user.trialExpiresAt) {
        outcome = fail("Only an active free trial with a trial expiry can be extended.");
        return;
      }
      const base = Math.max(Date.now(), new Date(user.trialExpiresAt).getTime());
      user.trialExpiresAt = new Date(base + days * 24 * 60 * 60 * 1000).toISOString();
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-trial`),
        timestamp,
        kind: "subscription",
        status: "trial_extended",
        reason: `Extended ${days} days · ${reason}`,
        actor,
      });
      recordAdminEvent(user, action, actor, `${days} days · ${reason}`, "subscription", href);
      outcome = ok(`Demo trial extended by ${days} days.`);
      return;
    }

    if (action === "activate") {
      if (
        !["past_due", "cancelled", "expired"].includes(user.subscriptionStatus)
      ) {
        outcome = fail("Activation is only available for past due, cancelled or expired demo subscriptions.");
        return;
      }
      if (user.subscriptionPlan === "Trial") {
        outcome = fail("Change the plan from Trial before activating a paid subscription.");
        return;
      }
      user.subscriptionStatus = "active";
      user.paymentStatus = "paid";
      user.paymentFailureReason = null;
      user.cancellationDate = null;
      user.renewalDate = futureDate(30);
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-subactivate`),
        timestamp,
        kind: "subscription",
        status: "active",
        reason: input.reason?.trim() || "Subscription activated by administrator (simulated demo action)",
        actor,
      });
      recordAdminEvent(user, action, actor, "Simulated subscription activation; no payment processed", "subscription", href);
      outcome = ok("Demo subscription activated. Workspace suspension is unchanged.");
      return;
    }

    if (action === "mark_paid") {
      if (!["paid", "pending", "failed"].includes(user.paymentStatus)) {
        outcome = fail("This subscription does not have a payable demo payment state.");
        return;
      }
      user.paymentStatus = "paid";
      user.paymentFailureReason = null;
      if (user.subscriptionStatus === "past_due") {
        user.subscriptionStatus = "active";
        user.renewalDate = futureDate(30);
      }
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-simpaid`),
        timestamp,
        kind: "subscription",
        status: "simulated_payment_paid",
        reason:
          input.note?.trim() ||
          "Simulated admin payment status update; no money was received.",
        actor,
      });
      recordAdminEvent(user, action, actor, "Simulated payment marked as paid; no money received", "subscription", href);
      outcome = ok("Simulated payment status set to Paid. No real payment was collected.");
      return;
    }

    if (action === "mark_failed") {
      const reason = input.reason?.trim();
      if (!reason) {
        outcome = fail("A failed payment reason is required.");
        return;
      }
      if (user.subscriptionStatus === "free_trial") {
        outcome = fail("Payment failure does not apply to a free trial.");
        return;
      }
      user.paymentStatus = "failed";
      user.paymentFailureReason = reason;
      if (user.subscriptionStatus === "active") {
        user.subscriptionStatus = "past_due";
      }
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-simfailed`),
        timestamp,
        kind: "subscription",
        status: "simulated_payment_failed",
        reason,
        actor,
      });
      recordAdminEvent(user, action, actor, `Simulated payment failure: ${reason}`, "subscription", href);
      outcome = ok("Simulated payment marked as Failed. Customer billing notice updated.");
      return;
    }

    if (action === "cancel") {
      const reason = input.reason?.trim();
      if (!reason) {
        outcome = fail("A cancellation reason is required.");
        return;
      }
      if (["cancelled", "expired", "free_trial"].includes(user.subscriptionStatus)) {
        outcome = fail("This demo subscription is not eligible for cancellation.");
        return;
      }
      const timing = input.timing ?? "immediate";
      user.subscriptionStatus = "cancelled";
      user.cancellationDate = timing === "period_end" ? user.renewalDate ?? futureDate(30) : timestamp;
      if (timing === "immediate") {
        user.renewalDate = null;
        user.paymentStatus = "not_applicable";
      } else {
        user.paymentStatus = "paid";
      }
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-subcancel`),
        timestamp,
        kind: "subscription",
        status: "cancelled",
        reason: `${reason} · ${timing === "period_end" ? "Effective at period end" : "Effective immediately"} (simulated)`,
        actor,
      });
      recordAdminEvent(
        user,
        action,
        actor,
        `${reason} · ${timing === "period_end" ? "Period end" : "Immediate"}`,
        "subscription",
        href
      );
      outcome = ok("Demo subscription cancelled. Customer and workspace records are preserved.");
      return;
    }

    if (action === "renew") {
      if (user.subscriptionPlan === "Trial") {
        outcome = fail("A free trial cannot be renewed; change plan or extend trial instead.");
        return;
      }
      if (!["active", "past_due", "cancelled", "expired"].includes(user.subscriptionStatus)) {
        outcome = fail("This demo subscription is not eligible for renewal.");
        return;
      }
      const base = Math.max(Date.now(), user.renewalDate ? new Date(user.renewalDate).getTime() : 0);
      user.subscriptionStatus = "active";
      user.paymentStatus = "paid";
      user.paymentFailureReason = null;
      user.cancellationDate = null;
      user.renewalDate = new Date(base + 30 * 24 * 60 * 60 * 1000).toISOString();
      user.statusHistory.unshift({
        id: uniqueId(`${user.id}-subrenew`),
        timestamp,
        kind: "subscription",
        status: "renewed",
        reason: "Simulated admin renewal; no billing provider or payment was involved.",
        actor,
      });
      recordAdminEvent(user, action, actor, "Simulated renewal; no payment processed", "subscription", href);
      outcome = ok("Demo renewal date advanced and subscription set to Active (simulated).");
      return;
    }

    if (action === "note") {
      const body = input.note?.trim();
      if (!body) {
        outcome = fail("An internal billing note cannot be empty.");
        return;
      }
      user.subscriptionNotes.unshift({
        id: uniqueId(`${user.id}-billnote`),
        createdAt: timestamp,
        author: actor,
        body,
      });
      recordAdminEvent(user, action, actor, "Internal billing note added (admin only)", "subscription", href);
      outcome = ok("Internal billing note saved. It is never shown in the customer app.");
    }
  });

  return outcome;
}

export const workspaceOperations = {
  edit: (
    userId: string,
    actor: string,
    edit: WorkspaceEditInput
  ): OperationResult =>
    applyWorkspaceAction(userId, actor, "edit", { edit }),
  activate: (userId: string, actor: string): OperationResult =>
    applyWorkspaceAction(userId, actor, "activate", {}),
  suspend: (
    userId: string,
    actor: string,
    reason: string,
    note?: string
  ): OperationResult =>
    applyWorkspaceAction(userId, actor, "suspend", { reason, note }),
  restrict: (
    userId: string,
    actor: string,
    reason: string
  ): OperationResult =>
    applyWorkspaceAction(userId, actor, "restrict", { reason }),
  removeRestriction: (
    userId: string,
    actor: string,
    reason?: string
  ): OperationResult =>
    applyWorkspaceAction(userId, actor, "remove_restriction", { reason }),
  addNote: (userId: string, actor: string, note: string): OperationResult =>
    applyWorkspaceAction(userId, actor, "note", { note }),
};

export const subscriptionOperations = {
  changePlan: (
    userId: string,
    actor: string,
    plan: PlatformPlanName,
    note?: string
  ): OperationResult =>
    applySubscriptionAction(userId, actor, "change_plan", { plan, note }),
  extendTrial: (
    userId: string,
    actor: string,
    days: number,
    reason: string
  ): OperationResult =>
    applySubscriptionAction(userId, actor, "extend_trial", { days, reason }),
  activate: (
    userId: string,
    actor: string,
    reason?: string
  ): OperationResult =>
    applySubscriptionAction(userId, actor, "activate", { reason }),
  markPaid: (userId: string, actor: string, note?: string): OperationResult =>
    applySubscriptionAction(userId, actor, "mark_paid", { note }),
  markFailed: (
    userId: string,
    actor: string,
    reason: string
  ): OperationResult =>
    applySubscriptionAction(userId, actor, "mark_failed", { reason }),
  cancel: (
    userId: string,
    actor: string,
    reason: string,
    timing: "immediate" | "period_end"
  ): OperationResult =>
    applySubscriptionAction(userId, actor, "cancel", { reason, timing }),
  renew: (userId: string, actor: string): OperationResult =>
    applySubscriptionAction(userId, actor, "renew", {}),
  addNote: (userId: string, actor: string, note: string): OperationResult =>
    applySubscriptionAction(userId, actor, "note", { note }),
};

function applyCreditAction(
  userId: string,
  actor: string,
  type: "add" | "deduct",
  amountInput: number,
  reasonInput: string,
  noteInput?: string
): OperationResult {
  let outcome: OperationResult = ok("");

  mutateDemoState((state) => {
    const user = state.platformAdmin.users.find((candidate) => candidate.id === userId);
    if (!user) {
      outcome = fail("Customer credit record not found in demo state.");
      return;
    }
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
      outcome = fail("Enter a positive whole credit amount.");
      return;
    }
    const reason = reasonInput.trim();
    if (!reason) {
      outcome = fail("A credit adjustment reason is required.");
      return;
    }
    const currentBalance = getRemainingCredits(user);
    if (type === "deduct" && amount > currentBalance) {
      outcome = fail(
        `Cannot deduct more than the current remaining balance (${currentBalance.toLocaleString("en-US")} credits).`
      );
      return;
    }
    const timestamp = stamp();
    const delta = type === "add" ? amount : -amount;
    const note = noteInput?.trim() || undefined;
    user.creditEvents.unshift({
      id: uniqueId(`${user.id}-credit-adjust`),
      timestamp,
      type: "adjustment",
      amount: delta,
      reason,
      actor,
      note,
    });
    // Recalculate from allocation - consumption + all adjustments so the
    // balance can never drift into a negative or contradictory state.
    user.creditsBalance = getRemainingCredits(user);
    recordAdminEvent(
      user,
      "adjust_credits",
      actor,
      `${type === "add" ? "Added" : "Deducted"} ${amount.toLocaleString("en-US")} credits · ${reason}${note ? ` · ${note}` : ""}`,
      "credit",
      `/super-admin/usage?customer=${user.workspaceId}`
    );
    outcome = ok(
      `${type === "add" ? "Added" : "Deducted"} ${amount.toLocaleString("en-US")} demo credits. New remaining balance: ${user.creditsBalance.toLocaleString("en-US")}. Subscription plan and workspace status were not changed.`
    );
  });

  return outcome;
}

export const creditOperations = {
  adjustCredits: (
    userId: string,
    actor: string,
    type: "add" | "deduct",
    amount: number,
    reason: string,
    note?: string
  ): OperationResult =>
    applyCreditAction(userId, actor, type, amount, reason, note),
};
