import type { DemoStoreState } from "./demo-api";
import { PLATFORM_AI_SERVICES } from "./platform-a5-data";
import type { PlatformAdminAuditEvent } from "./platform-a4-data";
import {
  createInitialAdminProfile,
  createInitialPlatformSettings,
  PLATFORM_FEATURE_BY_KEY,
  PLATFORM_FEATURE_DEFINITIONS,
  type PlatformAdminProfile,
  type PlatformFeatureKey,
  type PlatformSettings,
} from "./platform-a7-data";

export function getPlatformSettings(state: DemoStoreState): PlatformSettings {
  return state.platformAdmin.settings ?? createInitialPlatformSettings();
}

export function getAdminProfile(state: DemoStoreState): PlatformAdminProfile {
  return state.platformAdmin.adminProfile ?? createInitialAdminProfile();
}

export function isPlatformFeatureEnabled(
  state: DemoStoreState,
  key: PlatformFeatureKey
): boolean {
  return getPlatformSettings(state).featureFlags[key] ?? true;
}

export interface SettingsDiff {
  fieldLabels: string[];
  featureChanges: {
    key: PlatformFeatureKey;
    label: string;
    enabled: boolean;
  }[];
}

export function diffPlatformSettings(
  before: PlatformSettings,
  after: PlatformSettings
): SettingsDiff {
  const fieldLabels: string[] = [];
  const check = (condition: boolean, label: string) => {
    if (condition) fieldLabels.push(label);
  };
  check(
    before.general.platformName !== after.general.platformName,
    "Platform name"
  );
  check(
    before.general.platformDescription !== after.general.platformDescription,
    "Platform description"
  );
  check(
    before.general.supportEmail !== after.general.supportEmail,
    "Support email"
  );
  check(
    before.general.defaultLanguage !== after.general.defaultLanguage,
    "Default platform language"
  );
  check(
    before.general.defaultTimezone !== after.general.defaultTimezone,
    "Default timezone"
  );
  check(before.general.dateFormat !== after.general.dateFormat, "Date format");
  check(before.general.timeFormat !== after.general.timeFormat, "Time format");
  check(
    before.general.defaultRegion !== after.general.defaultRegion,
    "Default region"
  );
  check(
    before.branding.displayName !== after.branding.displayName,
    "Brand display name"
  );
  check(
    before.branding.logoReference !== after.branding.logoReference,
    "Logo reference"
  );
  check(
    before.branding.primaryColor !== after.branding.primaryColor,
    "Primary brand colour"
  );
  check(
    before.branding.accentColor !== after.branding.accentColor,
    "Accent colour"
  );
  check(
    before.branding.defaultAppearance !== after.branding.defaultAppearance,
    "Default appearance preference"
  );
  check(
    before.preferences.defaultOnboardingMode !==
      after.preferences.defaultOnboardingMode,
    "Default onboarding behaviour"
  );
  check(
    before.preferences.defaultWorkspaceSetup !==
      after.preferences.defaultWorkspaceSetup,
    "Default workspace configuration"
  );
  check(
    before.preferences.defaultCurrency !== after.preferences.defaultCurrency,
    "Default currency"
  );
  check(
    before.preferences.defaultLocale !== after.preferences.defaultLocale,
    "Default customer locale"
  );
  check(
    before.preferences.defaultNotificationPreference !==
      after.preferences.defaultNotificationPreference,
    "Default notification preference"
  );
  check(
    before.notifications.defaultAnnouncementChannel !==
      after.notifications.defaultAnnouncementChannel,
    "Default announcement channel"
  );
  check(
    before.notifications.defaultEmailNotifications !==
      after.notifications.defaultEmailNotifications,
    "Default email notification preference"
  );
  check(
    before.notifications.maintenanceAnnouncementChannel !==
      after.notifications.maintenanceAnnouncementChannel,
    "Maintenance announcement channel"
  );
  check(
    before.notifications.securityAnnouncementChannel !==
      after.notifications.securityAnnouncementChannel,
    "Security announcement channel"
  );
  check(
    before.subscriptionDefaults.defaultTrialDays !==
      after.subscriptionDefaults.defaultTrialDays,
    "Default trial duration"
  );
  check(
    before.subscriptionDefaults.defaultPaidPlan !==
      after.subscriptionDefaults.defaultPaidPlan,
    "Default paid plan"
  );
  check(
    before.subscriptionDefaults.defaultBillingInterval !==
      after.subscriptionDefaults.defaultBillingInterval,
    "Default billing interval"
  );

  const featureChanges = PLATFORM_FEATURE_DEFINITIONS.filter(
    (feature) => before.featureFlags[feature.key] !== after.featureFlags[feature.key]
  ).map((feature) => ({
    key: feature.key,
    label: feature.label,
    enabled: after.featureFlags[feature.key],
  }));

  return { fieldLabels, featureChanges };
}

export function getSettingsAuditEntries(
  state: DemoStoreState
): PlatformAdminAuditEvent[] {
  return state.platformAdmin.auditLog
    .filter((entry) => entry.kind === "settings")
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function getAdminAccountAuditEntries(
  state: DemoStoreState,
  actorEmail?: string
): PlatformAdminAuditEvent[] {
  const normalized = actorEmail?.trim().toLowerCase();
  return state.platformAdmin.auditLog
    .filter(
      (entry) =>
        entry.kind === "admin_account" &&
        (!normalized || entry.actor.toLowerCase() === normalized)
    )
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export type PlatformOperationalConfigStatus =
  | "configured"
  | "not_configured"
  | "simulated"
  | "not_connected"
  | "not_tracked";

export const PLATFORM_OPERATIONAL_CONFIG_STATUS_LABELS: Record<
  PlatformOperationalConfigStatus,
  string
> = {
  configured: "Configured",
  not_configured: "Not configured",
  simulated: "Simulated",
  not_connected: "Not connected",
  not_tracked: "Not tracked",
};

export interface PlatformOperationalConfigItem {
  id: string;
  label: string;
  status: PlatformOperationalConfigStatus;
  statusLabel: string;
  detail: string;
  dependency: string;
  readOnly: true;
}

export function getOperationalConfiguration(
  state: DemoStoreState
): PlatformOperationalConfigItem[] {
  const dataSources = state.platformAdmin.dataSources ?? [];
  const simulatedSources = dataSources.filter(
    (source) => source.integrationStatus === "simulated"
  ).length;
  const aiServices = PLATFORM_AI_SERVICES;
  const simulatedAi = aiServices.filter(
    (service) => service.integrationStatus === "simulated"
  ).length;
  const notConnectedAi = aiServices.filter(
    (service) => service.integrationStatus === "not_connected"
  ).length;

  const items: Omit<PlatformOperationalConfigItem, "statusLabel">[] = [
    {
      id: "database",
      label: "Database configuration",
      status: "not_connected",
      detail:
        "This frontend demo stores state in browser sessionStorage. Production database configuration is not connected to or read from this page, and no connection string or credential is displayed.",
      dependency:
        "Server-side database configuration and migration/health APIs.",
      readOnly: true,
    },
    {
      id: "api",
      label: "API configuration",
      status: "simulated",
      detail:
        "Demo mode uses the simulated DemoApiClient. Live backend API connectivity, base URLs and secrets are not verified or exposed by the frontend.",
      dependency: "Backend API deployment and server-side environment configuration.",
      readOnly: true,
    },
    {
      id: "ai_provider",
      label: "AI provider configuration",
      status: "simulated",
      detail: `${aiServices.length} documented AI/deterministic service definitions exist: ${simulatedAi} simulated and ${notConnectedAi} not connected. No external AI provider credential or live request is connected.`,
      dependency:
        "Server-side AI provider configuration, credentials and telemetry ingestion.",
      readOnly: true,
    },
    {
      id: "email",
      label: "Email infrastructure",
      status: "simulated",
      detail:
        "Announcement email and outreach email delivery are simulated and not delivered in this frontend demo. SMTP/IMAP credentials are not configured or displayed here.",
      dependency:
        "Email provider integration, verified sender/domain configuration and delivery webhooks.",
      readOnly: true,
    },
    {
      id: "background_worker",
      label: "Background worker status",
      status: "simulated",
      detail:
        "Workflow, campaign and scheduling activity is simulated in shared demo state. No Celery/background worker is connected, so no live worker health is claimed.",
      dependency: "Server-side worker deployment, queue broker and monitoring.",
      readOnly: true,
    },
    {
      id: "redis_queue",
      label: "Redis / queue status",
      status: "not_tracked",
      detail:
        "No Redis or queue telemetry exists in the frontend demo. Queue health is not tracked and cannot be inferred from the page loading.",
      dependency: "Queue/Redis configuration and server-side health telemetry.",
      readOnly: true,
    },
    {
      id: "external_connectors",
      label: "External data connector status",
      status: "simulated",
      detail: `${dataSources.length} source registry record(s) exist in demo monitoring (${simulatedSources} marked simulated). Records are seeded demo observations; no live external API call or credential is used.`,
      dependency:
        "Server-side connector configuration, API credentials, rate-limit handling and live health checks.",
      readOnly: true,
    },
  ];

  return items.map((item) => ({
    ...item,
    statusLabel: PLATFORM_OPERATIONAL_CONFIG_STATUS_LABELS[item.status],
  }));
}

export function getFeatureLabel(key: PlatformFeatureKey): string {
  return PLATFORM_FEATURE_BY_KEY[key]?.label ?? key;
}
