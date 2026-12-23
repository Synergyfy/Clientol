import { mutateDemoState, type DemoStoreState } from "./demo-api";
import type { OperationResult } from "./platform-admin-operations";
import type { PlatformAdminAuditKind } from "./platform-a4-data";
import {
  createInitialPlatformSettings,
  normalizePlatformSettings,
  validateAdminProfile,
  validatePlatformSettings,
  type PlatformAdminProfile,
  type PlatformFeatureKey,
  type PlatformSettings,
} from "./platform-a7-data";
import {
  diffPlatformSettings,
  getAdminProfile,
  getPlatformSettings,
} from "./platform-settings";

const ok = (message: string): OperationResult => ({ ok: true, message });
const fail = (error: string): OperationResult => ({ ok: false, error });

function stamp(): string {
  return new Date().toISOString();
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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

function applySaveSettings(
  actor: string,
  input: PlatformSettings
): OperationResult {
  const normalized = normalizePlatformSettings(input);
  const validationError = validatePlatformSettings(normalized);
  if (validationError) return fail(validationError);

  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const current = getPlatformSettings(state);
    const normalizedInput = normalizePlatformSettings(input);
    const diff = diffPlatformSettings(current, normalizedInput);
    if (diff.fieldLabels.length === 0 && diff.featureChanges.length === 0) {
      outcome = ok("No platform setting changes to save.");
      return;
    }
    const timestamp = stamp();
    state.platformAdmin.settings = {
      ...normalizedInput,
      lastUpdatedAt: timestamp,
      lastUpdatedBy: actor,
    };
    if (diff.fieldLabels.length > 0) {
      recordAudit(
        state,
        "settings",
        "platform_settings_updated",
        "platform-settings",
        "Platform Settings",
        actor,
        `Updated demo platform settings: ${diff.fieldLabels.join(", ")}. Frontend demo configuration only; no production environment variable or backend policy was changed.`
      );
    }
    diff.featureChanges.forEach((change) => {
      recordAudit(
        state,
        "settings",
        change.enabled ? "platform_feature_enabled" : "platform_feature_disabled",
        `feature:${change.key}`,
        change.label,
        actor,
        `${change.enabled ? "Enabled" : "Disabled"} demo feature availability for ${change.label}. Frontend demo navigation/page gating only; backend APIs remain authoritative and production entitlements require server-side enforcement.`
      );
    });
    const parts: string[] = [];
    if (diff.fieldLabels.length > 0)
      parts.push(`${diff.fieldLabels.length} setting field(s) updated`);
    if (diff.featureChanges.length > 0)
      parts.push(
        `${diff.featureChanges.length} feature flag(s) ${diff.featureChanges
          .map((change) => `${change.label}: ${change.enabled ? "enabled" : "disabled"}`)
          .join(", ")}`
      );
    outcome = ok(`Platform settings saved in shared demo state (${parts.join("; ")}).`);
  });
  return outcome;
}

function applyResetSettings(actor: string): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const timestamp = stamp();
    const defaults = createInitialPlatformSettings();
    state.platformAdmin.settings = {
      ...defaults,
      lastUpdatedAt: timestamp,
      lastUpdatedBy: actor,
    };
    recordAudit(
      state,
      "settings",
      "platform_settings_reset",
      "platform-settings",
      "Platform Settings",
      actor,
      "Reset supported demo platform settings to seeded defaults. Feature flags returned to enabled. No production configuration or customer records were changed."
    );
    outcome = ok(
      "Supported demo platform settings reset to defaults. Feature flags returned to enabled."
    );
  });
  return outcome;
}

function applySettingsExport(actor: string): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    recordAudit(
      state,
      "settings",
      "platform_settings_exported",
      "platform-settings",
      "Platform Settings",
      actor,
      "Exported safe platform configuration summary (CSV). No secrets, environment values or credentials are included."
    );
    outcome = ok(
      "Exported platform configuration summary. No secrets or environment values are included."
    );
  });
  return outcome;
}

function applyUpdateAdminProfile(
  actor: string,
  input: { displayName: string; initials: string }
): OperationResult {
  const normalized = {
    displayName: input.displayName.trim(),
    initials: input.initials.trim().toUpperCase(),
  };
  const validationError = validateAdminProfile(normalized);
  if (validationError) return fail(validationError);

  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const current = getAdminProfile(state);
    if (
      current.displayName === normalized.displayName &&
      current.initials === normalized.initials
    ) {
      outcome = ok("No Admin profile changes to save.");
      return;
    }
    const timestamp = stamp();
    const changedFields: string[] = [];
    if (current.displayName !== normalized.displayName)
      changedFields.push("display name");
    if (current.initials !== normalized.initials)
      changedFields.push("avatar initials");
    state.platformAdmin.adminProfile = {
      ...current,
      displayName: normalized.displayName,
      initials: normalized.initials,
      updatedAt: timestamp,
      updatedBy: actor,
    };
    recordAudit(
      state,
      "admin_account",
      "admin_profile_updated",
      "admin-elena-vance",
      normalized.displayName,
      actor,
      `Updated demo Super Admin profile ${changedFields.join(" and ")}. Demo session shared state only; production profile changes require Clerk.`
    );
    outcome = ok(
      `Demo Admin profile updated (${changedFields.join(", ")}). Production profile changes require Clerk.`
    );
  });
  return outcome;
}

function applyAdminAccountExport(actor: string): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    const profile = getAdminProfile(state);
    recordAudit(
      state,
      "admin_account",
      "admin_account_exported",
      "admin-elena-vance",
      profile.displayName,
      actor,
      "Exported safe Admin account summary (CSV). No passwords, tokens, secrets or session details are included."
    );
    outcome = ok(
      "Exported safe Admin account summary. No passwords, tokens or secrets are included."
    );
  });
  return outcome;
}

function applyDemoIdentitySwitch(
  actor: string,
  targetId: "super_admin" | "platform_user"
): OperationResult {
  let outcome: OperationResult = ok("");
  mutateDemoState((state) => {
    recordAudit(
      state,
      "admin_account",
      "demo_identity_switched",
      `demo:${targetId}`,
      targetId === "platform_user"
        ? "Platform User demo identity"
        : "Super Admin demo identity",
      actor,
      `Switched demo identity to ${targetId} using the existing demo account switcher. Demo session only; production Clerk sessions take precedence and no production permissions were granted.`
    );
    outcome = ok("Demo identity switched using existing demo controls.");
  });
  return outcome;
}

export const settingsOperations = {
  save: (actor: string, settings: PlatformSettings): OperationResult =>
    applySaveSettings(actor, settings),
  reset: (actor: string): OperationResult => applyResetSettings(actor),
  recordExport: (actor: string): OperationResult => applySettingsExport(actor),
};

export const adminAccountOperations = {
  updateProfile: (
    actor: string,
    input: { displayName: string; initials: string }
  ): OperationResult => applyUpdateAdminProfile(actor, input),
  recordExport: (actor: string): OperationResult => applyAdminAccountExport(actor),
  recordDemoIdentitySwitch: (
    actor: string,
    targetId: "super_admin" | "platform_user"
  ): OperationResult => applyDemoIdentitySwitch(actor, targetId),
};

export type { PlatformAdminProfile, PlatformFeatureKey };
