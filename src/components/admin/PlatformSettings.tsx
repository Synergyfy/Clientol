"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useDemoStore } from "@/lib/demo/demo-api";
import {
  PLATFORM_APPEARANCE_LABELS,
  PLATFORM_BILLING_INTERVAL_LABELS,
  PLATFORM_CURRENCY_OPTIONS,
  PLATFORM_DATE_FORMAT_OPTIONS,
  PLATFORM_FEATURE_BY_KEY,
  PLATFORM_FEATURE_DEFINITIONS,
  PLATFORM_LANGUAGE_OPTIONS,
  PLATFORM_LOGO_REFERENCE_LABELS,
  PLATFORM_NOTIFICATION_CHANNEL_LABELS,
  PLATFORM_ONBOARDING_LABELS,
  PLATFORM_PAID_PLAN_OPTIONS,
  PLATFORM_REGION_OPTIONS,
  PLATFORM_SETTINGS_SECTION_BY_KEY,
  PLATFORM_SETTINGS_SECTIONS,
  PLATFORM_TIMEZONE_OPTIONS,
  PLATFORM_TIME_FORMAT_OPTIONS,
  PLATFORM_WORKSPACE_SETUP_LABELS,
  createInitialPlatformSettings,
  validatePlatformSettings,
  type PlatformSettings as PlatformSettingsRecord,
  type PlatformSettingsTab,
} from "@/lib/demo/platform-a7-data";
import { settingsOperations } from "@/lib/demo/platform-a7-operations";
import { PLATFORM_PLAN_CATALOG } from "@/lib/demo/platform-admin-data";
import {
  diffPlatformSettings,
  getOperationalConfiguration,
  getPlatformSettings,
  getSettingsAuditEntries,
} from "@/lib/demo/platform-settings";

type ConfirmMode = "save_features" | "reset" | null;

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((row) => row.map((cell) => csvCell(cell)).join(","))
    .join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function sectionRows(
  tab: PlatformSettingsTab,
  settings: PlatformSettingsRecord,
  defaults: PlatformSettingsRecord
): { label: string; value: string; defaultValue: string }[] {
  if (tab === "general") {
    return [
      { label: "Platform name", value: settings.general.platformName, defaultValue: defaults.general.platformName },
      { label: "Platform description", value: settings.general.platformDescription, defaultValue: defaults.general.platformDescription },
      { label: "Support email", value: settings.general.supportEmail, defaultValue: defaults.general.supportEmail },
      { label: "Default platform language", value: settings.general.defaultLanguage, defaultValue: defaults.general.defaultLanguage },
      { label: "Default timezone", value: settings.general.defaultTimezone, defaultValue: defaults.general.defaultTimezone },
      { label: "Date format", value: settings.general.dateFormat, defaultValue: defaults.general.dateFormat },
      { label: "Time format", value: settings.general.timeFormat, defaultValue: defaults.general.timeFormat },
      { label: "Default region", value: settings.general.defaultRegion, defaultValue: defaults.general.defaultRegion },
    ];
  }
  if (tab === "branding") {
    return [
      { label: "Brand display name", value: settings.branding.displayName, defaultValue: defaults.branding.displayName },
      { label: "Logo reference", value: PLATFORM_LOGO_REFERENCE_LABELS[settings.branding.logoReference], defaultValue: PLATFORM_LOGO_REFERENCE_LABELS[defaults.branding.logoReference] },
      { label: "Primary brand colour", value: settings.branding.primaryColor, defaultValue: defaults.branding.primaryColor },
      { label: "Accent colour", value: settings.branding.accentColor, defaultValue: defaults.branding.accentColor },
      { label: "Default appearance preference", value: PLATFORM_APPEARANCE_LABELS[settings.branding.defaultAppearance], defaultValue: PLATFORM_APPEARANCE_LABELS[defaults.branding.defaultAppearance] },
      { label: "Dark appearance availability", value: "Not implemented — light theme only", defaultValue: "Not implemented — light theme only" },
    ];
  }
  if (tab === "preferences") {
    return [
      { label: "Default onboarding behaviour", value: PLATFORM_ONBOARDING_LABELS[settings.preferences.defaultOnboardingMode], defaultValue: PLATFORM_ONBOARDING_LABELS[defaults.preferences.defaultOnboardingMode] },
      { label: "Default workspace configuration", value: PLATFORM_WORKSPACE_SETUP_LABELS[settings.preferences.defaultWorkspaceSetup], defaultValue: PLATFORM_WORKSPACE_SETUP_LABELS[defaults.preferences.defaultWorkspaceSetup] },
      { label: "Default currency display", value: settings.preferences.defaultCurrency, defaultValue: defaults.preferences.defaultCurrency },
      { label: "Default customer locale", value: settings.preferences.defaultLocale, defaultValue: defaults.preferences.defaultLocale },
      { label: "Default notification preference", value: PLATFORM_NOTIFICATION_CHANNEL_LABELS[settings.preferences.defaultNotificationPreference], defaultValue: PLATFORM_NOTIFICATION_CHANNEL_LABELS[defaults.preferences.defaultNotificationPreference] },
    ];
  }
  if (tab === "notifications") {
    return [
      { label: "Default announcement channel", value: PLATFORM_NOTIFICATION_CHANNEL_LABELS[settings.notifications.defaultAnnouncementChannel], defaultValue: PLATFORM_NOTIFICATION_CHANNEL_LABELS[defaults.notifications.defaultAnnouncementChannel] },
      { label: "Default email notifications", value: settings.notifications.defaultEmailNotifications ? "Enabled" : "Disabled", defaultValue: defaults.notifications.defaultEmailNotifications ? "Enabled" : "Disabled" },
      { label: "Maintenance announcement channel", value: PLATFORM_NOTIFICATION_CHANNEL_LABELS[settings.notifications.maintenanceAnnouncementChannel], defaultValue: PLATFORM_NOTIFICATION_CHANNEL_LABELS[defaults.notifications.maintenanceAnnouncementChannel] },
      { label: "Security announcement channel", value: PLATFORM_NOTIFICATION_CHANNEL_LABELS[settings.notifications.securityAnnouncementChannel], defaultValue: PLATFORM_NOTIFICATION_CHANNEL_LABELS[defaults.notifications.securityAnnouncementChannel] },
    ];
  }
  if (tab === "subscriptions") {
    return [
      { label: "Default trial duration (days)", value: String(settings.subscriptionDefaults.defaultTrialDays), defaultValue: String(defaults.subscriptionDefaults.defaultTrialDays) },
      { label: "Default paid plan", value: settings.subscriptionDefaults.defaultPaidPlan, defaultValue: defaults.subscriptionDefaults.defaultPaidPlan },
      { label: "Default billing interval", value: PLATFORM_BILLING_INTERVAL_LABELS[settings.subscriptionDefaults.defaultBillingInterval], defaultValue: PLATFORM_BILLING_INTERVAL_LABELS[defaults.subscriptionDefaults.defaultBillingInterval] },
      { label: "Plan catalogue", value: `${PLATFORM_PLAN_CATALOG.length} existing plans (read-only)`, defaultValue: `${PLATFORM_PLAN_CATALOG.length} existing plans (read-only)` },
    ];
  }
  if (tab === "features") {
    return PLATFORM_FEATURE_DEFINITIONS.map((feature) => ({
      label: feature.label,
      value: settings.featureFlags[feature.key] ? "Enabled (demo)" : "Disabled (demo)",
      defaultValue: feature.defaultEnabled ? "Enabled (demo)" : "Disabled (demo)",
    }));
  }
  return [];
}

export default function PlatformSettings() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";

  const settings = getPlatformSettings(store);
  const defaults = useMemo(() => createInitialPlatformSettings(), []);
  const operationalItems = useMemo(
    () => getOperationalConfiguration(store),
    [store]
  );
  const settingsAudit = useMemo(
    () => getSettingsAuditEntries(store),
    [store]
  );

  const [draftOverride, setDraftOverride] = useState<PlatformSettingsRecord | null>(
    null
  );
  const draft = draftOverride ?? settings;
  const diff = useMemo(
    () => diffPlatformSettings(settings, draft),
    [draft, settings]
  );
  const dirty = diff.fieldLabels.length > 0 || diff.featureChanges.length > 0;

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const rawTab = searchParams.get("tab") ?? "general";
  const tab: PlatformSettingsTab = PLATFORM_SETTINGS_SECTIONS.some(
    (section) => section.key === rawTab
  )
    ? (rawTab as PlatformSettingsTab)
    : "general";
  const sectionMeta = PLATFORM_SETTINGS_SECTION_BY_KEY[tab];

  const switchTab = (next: PlatformSettingsTab) => {
    setErrorMessage(null);
    setDetailsOpen(false);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "general") params.delete("tab");
    else params.set("tab", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const updateDraft = (
    mutator: (current: PlatformSettingsRecord) => PlatformSettingsRecord
  ) => {
    setDraftOverride((previous) =>
      mutator(structuredClone(previous ?? settings))
    );
  };

  const handleCancel = () => {
    setDraftOverride(null);
    setErrorMessage(null);
    setToast("Unsaved platform setting changes discarded.");
  };

  const commitSave = () => {
    const result = settingsOperations.save(adminIdentity, draft);
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save platform settings.");
      setConfirmMode(null);
      return;
    }
    setDraftOverride(null);
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Platform settings saved.");
  };

  const handleSaveClick = () => {
    const validationError = validatePlatformSettings(draft);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    if (!dirty) {
      setErrorMessage(null);
      setToast("No platform setting changes to save.");
      return;
    }
    const disabledFlags = diff.featureChanges.filter((change) => !change.enabled);
    if (disabledFlags.length > 0) {
      setErrorMessage(null);
      setConfirmMode("save_features");
      return;
    }
    commitSave();
  };

  const handleResetConfirm = () => {
    const result = settingsOperations.reset(adminIdentity);
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to reset platform settings.");
      setConfirmMode(null);
      return;
    }
    setDraftOverride(null);
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Platform settings reset to defaults.");
  };

  const handleExport = () => {
    const rows: string[][] = [
      ["Platform configuration summary (demo; no secrets or environment values included)"],
      ["Generated", new Date().toISOString()],
      ["Exported by", adminIdentity],
      ["Last updated", settings.lastUpdatedAt ?? "Seeded defaults — no Admin changes yet"],
      ["Last updated by", settings.lastUpdatedBy ?? ""],
      [],
      ["Section", "Setting", "Value", "Default"],
      ...sectionRows("general", settings, defaults).map((row) => ["General", row.label, row.value, row.defaultValue]),
      ...sectionRows("branding", settings, defaults).map((row) => ["Branding & Appearance", row.label, row.value, row.defaultValue]),
      ...sectionRows("preferences", settings, defaults).map((row) => ["Platform Preferences", row.label, row.value, row.defaultValue]),
      ...sectionRows("notifications", settings, defaults).map((row) => ["Notifications", row.label, row.value, row.defaultValue]),
      ...sectionRows("subscriptions", settings, defaults).map((row) => ["Subscription Defaults", row.label, row.value, row.defaultValue]),
      ...sectionRows("features", settings, defaults).map((row) => ["Feature Availability", row.label, row.value, row.defaultValue]),
      [],
      ["Operational configuration (read-only)"],
      ["Item", "Status", "Detail", "Backend dependency"],
      ...operationalItems.map((item) => [
        item.label,
        item.statusLabel,
        item.detail,
        item.dependency,
      ]),
      [],
      ["Existing plan catalogue (read-only)"],
      ["Plan", "Price USD / month", "Credits / month", "Description"],
      ...PLATFORM_PLAN_CATALOG.map((plan) => [
        plan.name,
        String(plan.priceUsd),
        String(plan.creditsPerMonth),
        plan.description,
      ]),
    ];
    downloadCsv("clientol-demo-platform-settings.csv", rows);
    settingsOperations.recordExport(adminIdentity);
    setToast(
      "Exported platform configuration summary. No secrets or environment values are included."
    );
  };

  const sectionDetails = sectionRows(tab, draft, defaults);

  return (
    <AdminShell
      title="Platform Settings"
      subtitle="Safe demo configuration for Clientol platform defaults, feature availability and operational status."
    >
      <div className="space-y-5">
        {toast ? (
          <AdminToast message={toast} onDismiss={() => setToast(null)} />
        ) : null}
        {errorMessage && !confirmMode ? (
          <AdminToast
            message={errorMessage}
            tone="error"
            onDismiss={() => setErrorMessage(null)}
          />
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  Platform Settings
                </h1>
                <AdminStatusPill tone="indigo">Demo configuration</AdminStatusPill>
                <AdminStatusPill tone="slate">Shared demo state</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Central configuration view for safe platform-level demo settings ·
                frontend demo only, not production environment or policy control.
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Last updated:{" "}
                {settings.lastUpdatedAt
                  ? `${adminFormatDateTime(settings.lastUpdatedAt)} by ${
                      settings.lastUpdatedBy ?? "Admin"
                    }`
                  : "Seeded defaults — no Admin changes recorded yet"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">info</span>
                Setting details
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">history</span>
                Change history
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export summary
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setConfirmMode("reset");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-[#B45309] hover:bg-amber-50 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">restart_alt</span>
                Reset to defaults
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={!dirty}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 disabled:cursor-default disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveClick}
                disabled={!dirty}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] disabled:cursor-default disabled:opacity-50 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">save</span>
                Save changes
              </button>
            </div>
          </div>
          {dirty ? (
            <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[11px] font-semibold text-[#B45309]">
              You have unsaved demo setting changes. Save changes to persist them
              in shared demo state or Cancel to discard.
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo configuration boundaries</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              These settings persist only in shared browser-session demo state.
              They do not modify production environment variables, secrets,
              backend policy, billing records or customer subscriptions.
            </li>
            <li>
              Platform defaults apply only as demo defaults and never silently
              overwrite existing customer preferences or workspace records.
            </li>
            <li>
              Feature availability flags reflect in the customer demo navigation
              and demo page gating only; production authorisation must be
              enforced server-side.
            </li>
            <li>
              No secrets, credentials, environment variable values or fake
              connection tests are displayed or editable.
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
          {PLATFORM_SETTINGS_SECTIONS.map((section) => (
            <button
              key={section.key}
              type="button"
              onClick={() => switchTab(section.key)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                tab === section.key
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
              }`}
            >
              {section.label}
            </button>
          ))}
        </div>

        <AdminSection title={sectionMeta.label}>
          <p className="-mt-1 mb-3 text-[11px] text-[#64748B]">
            {sectionMeta.description}
          </p>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <AdminStatusPill tone={sectionMeta.editable ? "green" : "slate"}>
              {sectionMeta.editable ? "Editable demo configuration" : "Read-only"}
            </AdminStatusPill>
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              className="text-[11px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
            >
              View setting details
            </button>
          </div>

          {tab === "general" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Platform name *
                </label>
                <input
                  aria-label="Platform name"
                  value={draft.general.platformName}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: { ...current.general, platformName: event.target.value },
                    }))
                  }
                  className={adminInputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Support email address *
                </label>
                <input
                  type="email"
                  aria-label="Support email address"
                  value={draft.general.supportEmail}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: { ...current.general, supportEmail: event.target.value },
                    }))
                  }
                  className={adminInputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Platform description *
                </label>
                <textarea
                  rows={2}
                  aria-label="Platform description"
                  value={draft.general.platformDescription}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        platformDescription: event.target.value,
                      },
                    }))
                  }
                  className={adminInputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default platform language
                </label>
                <select
                  aria-label="Default platform language"
                  value={draft.general.defaultLanguage}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        defaultLanguage: event.target
                          .value as PlatformSettingsRecord["general"]["defaultLanguage"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default timezone
                </label>
                <select
                  aria-label="Default timezone"
                  value={draft.general.defaultTimezone}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        defaultTimezone: event.target
                          .value as PlatformSettingsRecord["general"]["defaultTimezone"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_TIMEZONE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Date format
                </label>
                <select
                  aria-label="Date format"
                  value={draft.general.dateFormat}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        dateFormat: event.target
                          .value as PlatformSettingsRecord["general"]["dateFormat"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_DATE_FORMAT_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Time format
                </label>
                <select
                  aria-label="Time format"
                  value={draft.general.timeFormat}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        timeFormat: event.target
                          .value as PlatformSettingsRecord["general"]["timeFormat"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_TIME_FORMAT_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default country / region
                </label>
                <select
                  aria-label="Default region"
                  value={draft.general.defaultRegion}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      general: {
                        ...current.general,
                        defaultRegion: event.target
                          .value as PlatformSettingsRecord["general"]["defaultRegion"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_REGION_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <p className="sm:col-span-2 text-[10px] leading-relaxed text-[#94A3B8]">
                {sectionMeta.scope}
              </p>
            </div>
          ) : null}

          {tab === "branding" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Brand display name *
                  </label>
                  <input
                    aria-label="Brand display name"
                    value={draft.branding.displayName}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        branding: { ...current.branding, displayName: event.target.value },
                      }))
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Logo reference *
                  </label>
                  <select
                    aria-label="Logo reference"
                    value={draft.branding.logoReference}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        branding: {
                          ...current.branding,
                          logoReference: event.target
                            .value as PlatformSettingsRecord["branding"]["logoReference"],
                        },
                      }))
                    }
                    className={adminSelectClass}
                  >
                    {Object.entries(PLATFORM_LOGO_REFERENCE_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                  <p className="mt-1 text-[10px] text-[#94A3B8]">
                    Logo image upload/storage is not supported without a backend
                    asset pipeline; this safe reference selects an existing icon
                    mark only.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Primary brand colour *
                  </label>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-8 w-8 shrink-0 rounded-lg border border-[#E5E7EB]"
                      style={{ backgroundColor: draft.branding.primaryColor }}
                    />
                    <input
                      aria-label="Primary brand colour"
                      value={draft.branding.primaryColor}
                      onChange={(event) =>
                        updateDraft((current) => ({
                          ...current,
                          branding: { ...current.branding, primaryColor: event.target.value },
                        }))
                      }
                      className={adminInputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Accent colour *
                  </label>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-8 w-8 shrink-0 rounded-lg border border-[#E5E7EB]"
                      style={{ backgroundColor: draft.branding.accentColor }}
                    />
                    <input
                      aria-label="Accent colour"
                      value={draft.branding.accentColor}
                      onChange={(event) =>
                        updateDraft((current) => ({
                          ...current,
                          branding: { ...current.branding, accentColor: event.target.value },
                        }))
                      }
                      className={adminInputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Default appearance preference
                  </label>
                  <select
                    aria-label="Default appearance preference"
                    value={draft.branding.defaultAppearance}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        branding: {
                          ...current.branding,
                          defaultAppearance: event.target
                            .value as PlatformSettingsRecord["branding"]["defaultAppearance"],
                        },
                      }))
                    }
                    className={adminSelectClass}
                  >
                    {Object.entries(PLATFORM_APPEARANCE_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Dark appearance availability
                  </label>
                  <div className="rounded-lg border border-[#E5E7EB] bg-slate-50 px-2.5 py-2 text-xs text-[#475569]">
                    Not implemented — current customer/admin UI is light theme only
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-[#F1F5F9] bg-white p-4">
                <p className="text-[10px] font-bold uppercase text-[#64748B]">
                  Brand preview (configuration preview only)
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: draft.branding.primaryColor }}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {draft.branding.logoReference}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#111827]">
                      {draft.branding.displayName || "Platform display name"}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      Primary {draft.branding.primaryColor} · Accent{" "}
                      {draft.branding.accentColor} · Appearance:{" "}
                      {PLATFORM_APPEARANCE_LABELS[draft.branding.defaultAppearance]}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#94A3B8]">
                  {sectionMeta.scope}
                </p>
              </div>
            </div>
          ) : null}

          {tab === "preferences" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default customer onboarding behaviour
                </label>
                <select
                  aria-label="Default onboarding behaviour"
                  value={draft.preferences.defaultOnboardingMode}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      preferences: {
                        ...current.preferences,
                        defaultOnboardingMode: event.target
                          .value as PlatformSettingsRecord["preferences"]["defaultOnboardingMode"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_ONBOARDING_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default workspace configuration
                </label>
                <select
                  aria-label="Default workspace configuration"
                  value={draft.preferences.defaultWorkspaceSetup}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      preferences: {
                        ...current.preferences,
                        defaultWorkspaceSetup: event.target
                          .value as PlatformSettingsRecord["preferences"]["defaultWorkspaceSetup"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_WORKSPACE_SETUP_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default currency display
                </label>
                <select
                  aria-label="Default currency display"
                  value={draft.preferences.defaultCurrency}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      preferences: {
                        ...current.preferences,
                        defaultCurrency: event.target
                          .value as PlatformSettingsRecord["preferences"]["defaultCurrency"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_CURRENCY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default customer locale
                </label>
                <select
                  aria-label="Default customer locale"
                  value={draft.preferences.defaultLocale}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      preferences: {
                        ...current.preferences,
                        defaultLocale: event.target
                          .value as PlatformSettingsRecord["preferences"]["defaultLocale"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {PLATFORM_LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default notification preference
                </label>
                <select
                  aria-label="Default notification preference"
                  value={draft.preferences.defaultNotificationPreference}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      preferences: {
                        ...current.preferences,
                        defaultNotificationPreference: event.target
                          .value as PlatformSettingsRecord["preferences"]["defaultNotificationPreference"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_NOTIFICATION_CHANNEL_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <p className="sm:col-span-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                Platform defaults only. Existing customer preferences and
                workspaces are not overwritten. Default date/time conventions are
                configured in the General section.
              </p>
            </div>
          ) : null}

          {tab === "features" ? (
            <div className="space-y-3">
              <p className="rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                Demo feature flags are applied only to the customer demo
                navigation and demo page gating (non-demo sessions ignore them).
                Disabling a feature requires confirmation when saving. No core
                Admin access is affected and frontend flags are not production
                authorisation.
              </p>
              {PLATFORM_FEATURE_DEFINITIONS.map((feature) => {
                const storedEnabled = settings.featureFlags[feature.key];
                const draftEnabled = draft.featureFlags[feature.key];
                const pendingDisable = storedEnabled && !draftEnabled;
                return (
                  <div
                    key={feature.key}
                    className="rounded-xl border border-[#F1F5F9] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-bold text-[#111827]">
                            {feature.label}
                          </p>
                          <AdminStatusPill
                            tone={draftEnabled ? "green" : pendingDisable ? "amber" : "slate"}
                          >
                            {draftEnabled
                              ? "Enabled"
                              : pendingDisable
                                ? "Pending disable"
                                : "Disabled"}
                          </AdminStatusPill>
                          <span className="font-mono text-[10px] text-[#94A3B8]">
                            {feature.route}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {feature.description}
                        </p>
                        <p className="mt-1 text-[10px] leading-relaxed text-[#64748B]">
                          Effect: {feature.effect}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={draftEnabled}
                        aria-label={`Toggle ${feature.label} feature availability`}
                        onClick={() =>
                          updateDraft((current) => ({
                            ...current,
                            featureFlags: {
                              ...current.featureFlags,
                              [feature.key]: !current.featureFlags[feature.key],
                            },
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          draftEnabled ? "bg-[#4F46E5]" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                            draftEnabled ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
              <p className="text-[10px] text-[#94A3B8]">
                Current saved state:{" "}
                {
                  PLATFORM_FEATURE_DEFINITIONS.filter(
                    (feature) => settings.featureFlags[feature.key]
                  ).length
                }{" "}
                of {PLATFORM_FEATURE_DEFINITIONS.length} demo features enabled.
              </p>
            </div>
          ) : null}

          {tab === "operations" ? (
            <div className="space-y-3">
              <p className="rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                Read-only operational status. No secrets, environment variable
                values, live connection tests or credential editing exist. A
                status of Simulated or Not connected is not a health claim.
              </p>
              {operationalItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#F1F5F9] bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#111827]">{item.label}</p>
                    <AdminStatusPill
                      tone={
                        item.status === "configured"
                          ? "green"
                          : item.status === "simulated"
                            ? "indigo"
                            : item.status === "not_tracked"
                              ? "slate"
                              : "amber"
                      }
                    >
                      {item.statusLabel}
                    </AdminStatusPill>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#475569]">
                    {item.detail}
                  </p>
                  <p className="mt-1 text-[10px] text-[#94A3B8]">
                    Backend dependency: {item.dependency}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {tab === "notifications" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default announcement channel
                </label>
                <select
                  aria-label="Default announcement channel"
                  value={draft.notifications.defaultAnnouncementChannel}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      notifications: {
                        ...current.notifications,
                        defaultAnnouncementChannel: event.target
                          .value as PlatformSettingsRecord["notifications"]["defaultAnnouncementChannel"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_NOTIFICATION_CHANNEL_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Used as the default channel when creating a new announcement in
                  the A6 Announcements composer.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Default email notification preference
                </label>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.notifications.defaultEmailNotifications}
                  aria-label="Default email notification preference"
                  onClick={() =>
                    updateDraft((current) => ({
                      ...current,
                      notifications: {
                        ...current.notifications,
                        defaultEmailNotifications:
                          !current.notifications.defaultEmailNotifications,
                      },
                    }))
                  }
                  className={`flex w-full items-center justify-between rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                    draft.notifications.defaultEmailNotifications
                      ? "text-[#15803D]"
                      : "text-[#475569]"
                  }`}
                >
                  <span>
                    {draft.notifications.defaultEmailNotifications
                      ? "Email notifications enabled by default"
                      : "Email notifications disabled by default"}
                  </span>
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                      draft.notifications.defaultEmailNotifications
                        ? "bg-[#4F46E5]"
                        : "bg-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition ${
                        draft.notifications.defaultEmailNotifications
                          ? "translate-x-4"
                          : "translate-x-0"
                      } mt-0.5 ml-0.5`}
                    />
                  </span>
                </button>
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Email delivery remains simulated and not delivered in this
                  demo. No real email is sent.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Maintenance announcement preference
                </label>
                <select
                  aria-label="Maintenance announcement channel"
                  value={draft.notifications.maintenanceAnnouncementChannel}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      notifications: {
                        ...current.notifications,
                        maintenanceAnnouncementChannel: event.target
                          .value as PlatformSettingsRecord["notifications"]["maintenanceAnnouncementChannel"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_NOTIFICATION_CHANNEL_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Security announcement preference
                </label>
                <select
                  aria-label="Security announcement channel"
                  value={draft.notifications.securityAnnouncementChannel}
                  onChange={(event) =>
                    updateDraft((current) => ({
                      ...current,
                      notifications: {
                        ...current.notifications,
                        securityAnnouncementChannel: event.target
                          .value as PlatformSettingsRecord["notifications"]["securityAnnouncementChannel"],
                      },
                    }))
                  }
                  className={adminSelectClass}
                >
                  {Object.entries(PLATFORM_NOTIFICATION_CHANNEL_LABELS).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <p className="sm:col-span-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                Platform-wide notification defaults only. Existing customer
                notification preferences are not overwritten. Email channel
                labels remain simulated / not delivered.
              </p>
            </div>
          ) : null}

          {tab === "subscriptions" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Default trial duration (days) *
                  </label>
                  <input
                    type="number"
                    min={7}
                    max={90}
                    aria-label="Default trial duration days"
                    value={draft.subscriptionDefaults.defaultTrialDays}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        subscriptionDefaults: {
                          ...current.subscriptionDefaults,
                          defaultTrialDays: Number(event.target.value),
                        },
                      }))
                    }
                    className={adminInputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Default paid plan
                  </label>
                  <select
                    aria-label="Default paid plan"
                    value={draft.subscriptionDefaults.defaultPaidPlan}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        subscriptionDefaults: {
                          ...current.subscriptionDefaults,
                          defaultPaidPlan: event.target
                            .value as PlatformSettingsRecord["subscriptionDefaults"]["defaultPaidPlan"],
                        },
                      }))
                    }
                    className={adminSelectClass}
                  >
                    {PLATFORM_PAID_PLAN_OPTIONS.map((plan) => (
                      <option key={plan} value={plan}>
                        {plan}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Default billing interval
                  </label>
                  <select
                    aria-label="Default billing interval"
                    value={draft.subscriptionDefaults.defaultBillingInterval}
                    onChange={(event) =>
                      updateDraft((current) => ({
                        ...current,
                        subscriptionDefaults: {
                          ...current.subscriptionDefaults,
                          defaultBillingInterval: event.target
                            .value as PlatformSettingsRecord["subscriptionDefaults"]["defaultBillingInterval"],
                        },
                      }))
                    }
                    className={adminSelectClass}
                  >
                    {Object.entries(PLATFORM_BILLING_INTERVAL_LABELS).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[#E5E7EB]">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2.5">Existing plan (read-only)</th>
                      <th className="px-3 py-2.5">Price / month</th>
                      <th className="px-3 py-2.5">Credits / month</th>
                      <th className="px-3 py-2.5">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {PLATFORM_PLAN_CATALOG.map((plan) => (
                      <tr key={plan.name}>
                        <td className="px-3 py-2.5 font-semibold text-[#111827]">
                          {plan.name}
                        </td>
                        <td className="px-3 py-2.5 text-[#475569]">
                          ${plan.priceUsd}
                        </td>
                        <td className="px-3 py-2.5 text-[#475569]">
                          {plan.creditsPerMonth.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-[10px] text-[#64748B]">
                          {plan.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                Plan prices, credit allocations and features come from the
                existing read-only plan catalogue and are not edited here. No
                billing engine, payment provider configuration or customer
                subscription is changed. Editing plan definitions requires a
                backend catalogue service.
              </p>
            </div>
          ) : null}
        </AdminSection>
      </div>

      {detailsOpen ? (
        <AdminDrawer
          title={`${sectionMeta.label} — setting details`}
          subtitle="Read-only explanation of the selected settings section"
          onClose={() => setDetailsOpen(false)}
        >
          <AdminSection title="Scope and dependency">
            <AdminDetailRow label="Section" value={sectionMeta.label} />
            <AdminDetailRow label="Description" value={sectionMeta.description} />
            <AdminDetailRow
              label="Editable in demo"
              value={sectionMeta.editable ? "Yes — safe demo configuration" : "No — read-only"}
            />
            <AdminDetailRow label="Scope / effect" value={sectionMeta.scope} />
            <AdminDetailRow
              label="Backend dependency"
              value={sectionMeta.backendDependency}
            />
            <AdminDetailRow
              label="Last updated"
              value={
                settings.lastUpdatedAt
                  ? `${adminFormatDateTime(settings.lastUpdatedAt)} by ${
                      settings.lastUpdatedBy ?? "Admin"
                    }`
                  : "Seeded defaults — no Admin changes recorded yet"
              }
            />
          </AdminSection>
          {tab === "operations" ? (
            <AdminSection title="Operational status (read-only)">
              {operationalItems.map((item) => (
                <div
                  key={item.id}
                  className="border-b border-[#F1F5F9] py-2 last:border-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-[#111827]">
                      {item.label}
                    </p>
                    <AdminStatusPill tone="slate">{item.statusLabel}</AdminStatusPill>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#475569]">{item.detail}</p>
                </div>
              ))}
            </AdminSection>
          ) : (
            <AdminSection title="Current value and seeded default">
              {sectionDetails.map((row) => (
                <div
                  key={row.label}
                  className="border-b border-[#F1F5F9] py-2 last:border-0"
                >
                  <p className="text-[11px] font-bold text-[#111827]">
                    {row.label}
                  </p>
                  <p className="text-[10px] text-[#475569]">
                    Current: {row.value}
                  </p>
                  <p className="text-[10px] text-[#94A3B8]">
                    Default: {row.defaultValue}
                  </p>
                </div>
              ))}
            </AdminSection>
          )}
        </AdminDrawer>
      ) : null}

      {historyOpen ? (
        <AdminDrawer
          title="Platform setting change history"
          subtitle="Admin audit entries for platform settings and feature availability (shared audit log)"
          onClose={() => setHistoryOpen(false)}
        >
          <AdminSection title="Settings audit history">
            {settingsAudit.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No platform settings changes recorded yet. Seeded defaults are in
                use.
              </p>
            ) : (
              <div className="space-y-2">
                {settingsAudit.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-[#111827]">
                        {adminFormatStatus(entry.action)}
                      </p>
                      <span className="text-[10px] text-[#94A3B8]">
                        {adminFormatDateTime(entry.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-[#475569]">
                      {entry.detail}
                    </p>
                    <p className="mt-1 text-[10px] text-[#94A3B8]">
                      Actor: {entry.actor} · Target: {entry.targetName}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </AdminSection>
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={confirmMode === "save_features"}
        title="Save platform feature changes"
        description="One or more customer demo features will be disabled. Disabling hides the customer demo navigation entry and shows a feature-unavailable panel on that demo route. No core Admin access or backend authorisation is changed."
        confirmLabel="Save changes"
        tone="danger"
        onCancel={() => setConfirmMode(null)}
        onConfirm={commitSave}
      >
        <div className="space-y-1.5">
          {diff.featureChanges
            .filter((change) => !change.enabled)
            .map((change) => (
              <p
                key={change.key}
                className="rounded-lg bg-amber-50 p-2.5 text-[11px] text-[#B45309]"
              >
                <strong>{change.label}</strong>:{" "}
                {PLATFORM_FEATURE_BY_KEY[change.key].effect}
              </p>
            ))}
          {diff.fieldLabels.length > 0 ? (
            <p className="text-[11px] text-[#64748B]">
              Other setting fields will also be saved:{" "}
              {diff.fieldLabels.join(", ")}.
            </p>
          ) : null}
          {errorMessage && confirmMode ? (
            <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </AdminConfirmDialog>

      <AdminConfirmDialog
        open={confirmMode === "reset"}
        title="Reset platform settings to defaults"
        description="All supported demo settings and feature flags will return to seeded defaults. Existing A1–A6 demo records and customer data are not deleted or changed. Production configuration is not affected."
        confirmLabel="Reset to defaults"
        tone="danger"
        onCancel={() => setConfirmMode(null)}
        onConfirm={handleResetConfirm}
      />
    </AdminShell>
  );
}
