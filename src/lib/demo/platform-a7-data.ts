export type PlatformFeatureKey =
  | "prospect_discovery"
  | "contact_intelligence"
  | "lead_management"
  | "outreach"
  | "automation_studio"
  | "conversations"
  | "opportunities"
  | "analytics"
  | "business_profile"
  | "acquisition_preferences"
  | "subscription_billing";

export interface PlatformFeatureDefinition {
  key: PlatformFeatureKey;
  label: string;
  description: string;
  effect: string;
  route: string;
  navLabel: string;
  defaultEnabled: boolean;
}

export const PLATFORM_FEATURE_DEFINITIONS: PlatformFeatureDefinition[] = [
  {
    key: "prospect_discovery",
    label: "Prospect Discovery",
    description: "Customer prospect and company discovery workspace.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /people-discovery. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/people-discovery",
    navLabel: "Prospect Discovery",
    defaultEnabled: true,
  },
  {
    key: "contact_intelligence",
    label: "Contact Intelligence",
    description: "Customer contact discovery and intelligence views.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /contact-intelligence. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/contact-intelligence",
    navLabel: "Contact Intelligence",
    defaultEnabled: true,
  },
  {
    key: "lead_management",
    label: "Lead Management",
    description: "Customer lead and saved-list management.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /leads. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/leads",
    navLabel: "Lead Management",
    defaultEnabled: true,
  },
  {
    key: "outreach",
    label: "Outreach",
    description: "Customer campaigns, sender accounts and delivery monitoring.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /outreach. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/outreach",
    navLabel: "Outreach",
    defaultEnabled: true,
  },
  {
    key: "automation_studio",
    label: "Automation Studio",
    description: "Customer workflow planning and automation execution views.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /automation-studio. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/automation-studio",
    navLabel: "Automation Studio",
    defaultEnabled: true,
  },
  {
    key: "conversations",
    label: "Conversations",
    description: "Customer inbox, replies and conversation management.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /conversations. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/conversations",
    navLabel: "Conversations",
    defaultEnabled: true,
  },
  {
    key: "opportunities",
    label: "Opportunities",
    description: "Customer opportunity pipeline and qualification views.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /opportunities. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/opportunities",
    navLabel: "Opportunities",
    defaultEnabled: true,
  },
  {
    key: "analytics",
    label: "Analytics",
    description: "Customer acquisition analytics and reporting views.",
    effect:
      "Hides the customer demo navigation entry and shows a feature-unavailable panel on /analytics. Frontend demo gating only; backend APIs remain authoritative.",
    route: "/analytics",
    navLabel: "Analytics",
    defaultEnabled: true,
  },
  {
    key: "business_profile",
    label: "Business Profile & Services",
    description: "Customer business profile, services and offering setup.",
    effect:
      "Hides the Business Profile & Services customer demo navigation entry and shows a feature-unavailable panel on /business (profile/services tabs). Frontend demo gating only.",
    route: "/business",
    navLabel: "Business Profile & Services",
    defaultEnabled: true,
  },
  {
    key: "acquisition_preferences",
    label: "Acquisition Preferences / ICP",
    description: "Customer ideal-customer-profile and acquisition preference setup.",
    effect:
      "Hides the Acquisition Preferences / ICP customer demo navigation entry and shows a feature-unavailable panel on /business?tab=icp. Frontend demo gating only.",
    route: "/business?tab=icp",
    navLabel: "Acquisition Preferences / ICP",
    defaultEnabled: true,
  },
  {
    key: "subscription_billing",
    label: "Subscription & Billing",
    description: "Customer subscription, credit allocation and billing views.",
    effect:
      "Hides the Subscription & Credits customer demo navigation entry and shows an unavailable notice in the demo customer Settings billing section. Plans, billing records and production entitlements are not changed.",
    route: "/settings#billing",
    navLabel: "Subscription & Credits",
    defaultEnabled: true,
  },
];

export const PLATFORM_FEATURE_KEYS = PLATFORM_FEATURE_DEFINITIONS.map(
  (feature) => feature.key
) as PlatformFeatureKey[];

export const PLATFORM_FEATURE_BY_KEY: Record<
  PlatformFeatureKey,
  PlatformFeatureDefinition
> = PLATFORM_FEATURE_DEFINITIONS.reduce(
  (acc, feature) => {
    acc[feature.key] = feature;
    return acc;
  },
  {} as Record<PlatformFeatureKey, PlatformFeatureDefinition>
);

export type PlatformLanguage = "en-GB" | "en-US" | "de-DE" | "fr-FR";
export type PlatformTimezone =
  | "UTC"
  | "Europe/London"
  | "Europe/Berlin"
  | "America/New_York";
export type PlatformDateFormat = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type PlatformTimeFormat = "24h" | "12h";
export type PlatformRegion =
  | "Global"
  | "United Kingdom"
  | "European Union"
  | "United States"
  | "Canada";
export type PlatformCurrency = "USD" | "EUR" | "GBP";
export type PlatformAppearance = "light" | "system";
export type PlatformOnboardingMode = "guided" | "self_service";
export type PlatformWorkspaceSetup = "standard" | "empty";
export type PlatformNotificationChannel = "in_app" | "email" | "both";
export type PlatformPaidPlan = "Starter" | "Growth" | "Scale";
export type PlatformBillingInterval = "monthly" | "annual";
export type PlatformLogoReference = "bolt" | "admin_panel_settings";

export const PLATFORM_LANGUAGE_OPTIONS: {
  value: PlatformLanguage;
  label: string;
}[] = [
  { value: "en-GB", label: "English (United Kingdom)" },
  { value: "en-US", label: "English (United States)" },
  { value: "de-DE", label: "Deutsch" },
  { value: "fr-FR", label: "Français" },
];

export const PLATFORM_TIMEZONE_OPTIONS: PlatformTimezone[] = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
];

export const PLATFORM_DATE_FORMAT_OPTIONS: PlatformDateFormat[] = [
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "YYYY-MM-DD",
];

export const PLATFORM_TIME_FORMAT_OPTIONS: PlatformTimeFormat[] = [
  "24h",
  "12h",
];

export const PLATFORM_REGION_OPTIONS: PlatformRegion[] = [
  "Global",
  "United Kingdom",
  "European Union",
  "United States",
  "Canada",
];

export const PLATFORM_CURRENCY_OPTIONS: PlatformCurrency[] = [
  "USD",
  "EUR",
  "GBP",
];

export const PLATFORM_NOTIFICATION_CHANNEL_LABELS: Record<
  PlatformNotificationChannel,
  string
> = {
  in_app: "In-app only",
  email: "Email only (simulated / not delivered)",
  both: "In-app + Email (email simulated / not delivered)",
};

export const PLATFORM_APPEARANCE_LABELS: Record<PlatformAppearance, string> = {
  light: "Light",
  system: "Follow system (stored preference only)",
};

export const PLATFORM_ONBOARDING_LABELS: Record<PlatformOnboardingMode, string> =
  {
    guided: "Guided onboarding",
    self_service: "Self-service onboarding",
  };

export const PLATFORM_WORKSPACE_SETUP_LABELS: Record<
  PlatformWorkspaceSetup,
  string
> = {
  standard: "Standard workspace with sample setup guidance",
  empty: "Empty workspace",
};

export const PLATFORM_LOGO_REFERENCE_LABELS: Record<
  PlatformLogoReference,
  string
> = {
  bolt: "bolt (existing Clientol mark)",
  admin_panel_settings: "admin_panel_settings (existing Admin console mark)",
};

export const PLATFORM_PAID_PLAN_OPTIONS: PlatformPaidPlan[] = [
  "Starter",
  "Growth",
  "Scale",
];

export const PLATFORM_BILLING_INTERVAL_LABELS: Record<
  PlatformBillingInterval,
  string
> = {
  monthly: "Monthly",
  annual: "Annual",
};

export interface PlatformGeneralSettings {
  platformName: string;
  platformDescription: string;
  supportEmail: string;
  defaultLanguage: PlatformLanguage;
  defaultTimezone: PlatformTimezone;
  dateFormat: PlatformDateFormat;
  timeFormat: PlatformTimeFormat;
  defaultRegion: PlatformRegion;
}

export interface PlatformBrandingSettings {
  displayName: string;
  logoReference: PlatformLogoReference;
  primaryColor: string;
  accentColor: string;
  defaultAppearance: PlatformAppearance;
  /** Read-only capability status: the current frontend is light-theme only. */
  darkAppearanceAvailable: boolean;
}

export interface PlatformPreferenceSettings {
  defaultOnboardingMode: PlatformOnboardingMode;
  defaultWorkspaceSetup: PlatformWorkspaceSetup;
  defaultCurrency: PlatformCurrency;
  defaultLocale: PlatformLanguage;
  defaultNotificationPreference: PlatformNotificationChannel;
}

export interface PlatformNotificationSettings {
  defaultAnnouncementChannel: PlatformNotificationChannel;
  defaultEmailNotifications: boolean;
  maintenanceAnnouncementChannel: PlatformNotificationChannel;
  securityAnnouncementChannel: PlatformNotificationChannel;
}

export interface PlatformSubscriptionDefaultSettings {
  defaultTrialDays: number;
  defaultPaidPlan: PlatformPaidPlan;
  defaultBillingInterval: PlatformBillingInterval;
}

export interface PlatformSettings {
  general: PlatformGeneralSettings;
  branding: PlatformBrandingSettings;
  preferences: PlatformPreferenceSettings;
  notifications: PlatformNotificationSettings;
  subscriptionDefaults: PlatformSubscriptionDefaultSettings;
  featureFlags: Record<PlatformFeatureKey, boolean>;
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
}

export interface PlatformAdminProfile {
  displayName: string;
  /** Avatar reference supported by the current frontend: initials rendered as the avatar. */
  initials: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_PLATFORM_ADMIN_PROFILE: PlatformAdminProfile = {
  displayName: "Elena Vance",
  initials: "EV",
  updatedAt: null,
  updatedBy: null,
};

export function createInitialPlatformSettings(): PlatformSettings {
  const featureFlags = PLATFORM_FEATURE_DEFINITIONS.reduce(
    (acc, feature) => {
      acc[feature.key] = feature.defaultEnabled;
      return acc;
    },
    {} as Record<PlatformFeatureKey, boolean>
  );
  return {
    general: {
      platformName: "Clientol",
      platformDescription:
        "Global B2B sales intelligence, prospecting and outreach platform.",
      supportEmail: "support@clientol.io",
      defaultLanguage: "en-GB",
      defaultTimezone: "UTC",
      dateFormat: "DD/MM/YYYY",
      timeFormat: "24h",
      defaultRegion: "Global",
    },
    branding: {
      displayName: "Clientol",
      logoReference: "bolt",
      primaryColor: "#3525CD",
      accentColor: "#6D28D9",
      defaultAppearance: "light",
      darkAppearanceAvailable: false,
    },
    preferences: {
      defaultOnboardingMode: "guided",
      defaultWorkspaceSetup: "standard",
      defaultCurrency: "USD",
      defaultLocale: "en-GB",
      defaultNotificationPreference: "in_app",
    },
    notifications: {
      defaultAnnouncementChannel: "in_app",
      defaultEmailNotifications: true,
      maintenanceAnnouncementChannel: "in_app",
      securityAnnouncementChannel: "in_app",
    },
    subscriptionDefaults: {
      defaultTrialDays: 14,
      defaultPaidPlan: "Starter",
      defaultBillingInterval: "monthly",
    },
    featureFlags,
    lastUpdatedAt: null,
    lastUpdatedBy: null,
  };
}

export function createInitialAdminProfile(): PlatformAdminProfile {
  return { ...DEFAULT_PLATFORM_ADMIN_PROFILE };
}

export function mergePlatformSettings(
  stored: Partial<PlatformSettings> | null | undefined,
  defaults: PlatformSettings
): PlatformSettings {
  const storedFlags = stored?.featureFlags ?? {};
  return {
    ...defaults,
    ...(stored ?? {}),
    general: { ...defaults.general, ...(stored?.general ?? {}) },
    branding: { ...defaults.branding, ...(stored?.branding ?? {}) },
    preferences: { ...defaults.preferences, ...(stored?.preferences ?? {}) },
    notifications: { ...defaults.notifications, ...(stored?.notifications ?? {}) },
    subscriptionDefaults: {
      ...defaults.subscriptionDefaults,
      ...(stored?.subscriptionDefaults ?? {}),
    },
    featureFlags: { ...defaults.featureFlags, ...storedFlags },
    lastUpdatedAt: stored?.lastUpdatedAt ?? defaults.lastUpdatedAt,
    lastUpdatedBy: stored?.lastUpdatedBy ?? defaults.lastUpdatedBy,
  };
}

export function mergeAdminProfile(
  stored: Partial<PlatformAdminProfile> | null | undefined,
  defaults: PlatformAdminProfile
): PlatformAdminProfile {
  return {
    ...defaults,
    ...(stored ?? {}),
    displayName: stored?.displayName ?? defaults.displayName,
    initials: stored?.initials ?? defaults.initials,
    updatedAt: stored?.updatedAt ?? defaults.updatedAt,
    updatedBy: stored?.updatedBy ?? defaults.updatedBy,
  };
}

export function normalizePlatformSettings(
  input: PlatformSettings
): PlatformSettings {
  const defaults = createInitialPlatformSettings();
  const flags = PLATFORM_FEATURE_DEFINITIONS.reduce(
    (acc, feature) => {
      acc[feature.key] =
        typeof input.featureFlags?.[feature.key] === "boolean"
          ? input.featureFlags[feature.key]
          : feature.defaultEnabled;
      return acc;
    },
    {} as Record<PlatformFeatureKey, boolean>
  );
  return {
    general: {
      platformName: input.general.platformName.trim(),
      platformDescription: input.general.platformDescription.trim(),
      supportEmail: input.general.supportEmail.trim(),
      defaultLanguage: input.general.defaultLanguage,
      defaultTimezone: input.general.defaultTimezone,
      dateFormat: input.general.dateFormat,
      timeFormat: input.general.timeFormat,
      defaultRegion: input.general.defaultRegion,
    },
    branding: {
      displayName: input.branding.displayName.trim(),
      logoReference: input.branding.logoReference,
      primaryColor: input.branding.primaryColor.trim().toUpperCase(),
      accentColor: input.branding.accentColor.trim().toUpperCase(),
      defaultAppearance: input.branding.defaultAppearance,
      darkAppearanceAvailable: false,
    },
    preferences: {
      defaultOnboardingMode: input.preferences.defaultOnboardingMode,
      defaultWorkspaceSetup: input.preferences.defaultWorkspaceSetup,
      defaultCurrency: input.preferences.defaultCurrency,
      defaultLocale: input.preferences.defaultLocale,
      defaultNotificationPreference:
        input.preferences.defaultNotificationPreference,
    },
    notifications: {
      defaultAnnouncementChannel:
        input.notifications.defaultAnnouncementChannel,
      defaultEmailNotifications: Boolean(
        input.notifications.defaultEmailNotifications
      ),
      maintenanceAnnouncementChannel:
        input.notifications.maintenanceAnnouncementChannel,
      securityAnnouncementChannel:
        input.notifications.securityAnnouncementChannel,
    },
    subscriptionDefaults: {
      defaultTrialDays: Number(input.subscriptionDefaults.defaultTrialDays),
      defaultPaidPlan: input.subscriptionDefaults.defaultPaidPlan,
      defaultBillingInterval: input.subscriptionDefaults.defaultBillingInterval,
    },
    featureFlags: flags,
    lastUpdatedAt: input.lastUpdatedAt ?? defaults.lastUpdatedAt,
    lastUpdatedBy: input.lastUpdatedBy ?? defaults.lastUpdatedBy,
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export function validatePlatformSettings(settings: PlatformSettings): string | null {
  const general = settings.general;
  if (!general.platformName.trim()) return "Platform name is required.";
  if (general.platformName.trim().length > 80)
    return "Platform name must be 80 characters or fewer.";
  if (!general.platformDescription.trim())
    return "Platform description is required.";
  if (general.platformDescription.trim().length > 300)
    return "Platform description must be 300 characters or fewer.";
  if (!general.supportEmail.trim())
    return "Support email address is required.";
  if (!EMAIL_PATTERN.test(general.supportEmail.trim()))
    return "Enter a valid support email address.";
  if (!PLATFORM_LANGUAGE_OPTIONS.some((item) => item.value === general.defaultLanguage))
    return "Select a valid default platform language.";
  if (!PLATFORM_TIMEZONE_OPTIONS.includes(general.defaultTimezone))
    return "Select a valid default timezone.";
  if (!PLATFORM_DATE_FORMAT_OPTIONS.includes(general.dateFormat))
    return "Select a valid date format.";
  if (!PLATFORM_TIME_FORMAT_OPTIONS.includes(general.timeFormat))
    return "Select a valid time format.";
  if (!PLATFORM_REGION_OPTIONS.includes(general.defaultRegion))
    return "Select a valid default region.";

  const branding = settings.branding;
  if (!branding.displayName.trim()) return "Brand display name is required.";
  if (branding.displayName.trim().length > 80)
    return "Brand display name must be 80 characters or fewer.";
  if (!(branding.logoReference in PLATFORM_LOGO_REFERENCE_LABELS))
    return "Select a valid logo reference.";
  if (!HEX_COLOR_PATTERN.test(branding.primaryColor.trim()))
    return "Primary brand colour must be a valid hex colour (for example #3525CD).";
  if (!HEX_COLOR_PATTERN.test(branding.accentColor.trim()))
    return "Accent colour must be a valid hex colour (for example #6D28D9).";
  if (!(branding.defaultAppearance in PLATFORM_APPEARANCE_LABELS))
    return "Select a valid default appearance preference.";

  const preferences = settings.preferences;
  if (!(preferences.defaultOnboardingMode in PLATFORM_ONBOARDING_LABELS))
    return "Select a valid default onboarding behaviour.";
  if (!(preferences.defaultWorkspaceSetup in PLATFORM_WORKSPACE_SETUP_LABELS))
    return "Select a valid default workspace configuration.";
  if (!PLATFORM_CURRENCY_OPTIONS.includes(preferences.defaultCurrency))
    return "Select a valid default currency.";
  if (!PLATFORM_LANGUAGE_OPTIONS.some((item) => item.value === preferences.defaultLocale))
    return "Select a valid default customer locale.";
  if (
    !(preferences.defaultNotificationPreference in
      PLATFORM_NOTIFICATION_CHANNEL_LABELS)
  )
    return "Select a valid default notification preference.";

  const notifications = settings.notifications;
  if (!(notifications.defaultAnnouncementChannel in PLATFORM_NOTIFICATION_CHANNEL_LABELS))
    return "Select a valid default announcement channel.";
  if (!(notifications.maintenanceAnnouncementChannel in PLATFORM_NOTIFICATION_CHANNEL_LABELS))
    return "Select a valid maintenance announcement channel.";
  if (!(notifications.securityAnnouncementChannel in PLATFORM_NOTIFICATION_CHANNEL_LABELS))
    return "Select a valid security announcement channel.";
  if (typeof notifications.defaultEmailNotifications !== "boolean")
    return "Default email notification preference must be enabled or disabled.";

  const subscriptionDefaults = settings.subscriptionDefaults;
  const trialDays = Number(subscriptionDefaults.defaultTrialDays);
  if (!Number.isInteger(trialDays) || trialDays < 7 || trialDays > 90)
    return "Default trial duration must be a whole number between 7 and 90 days.";
  if (!PLATFORM_PAID_PLAN_OPTIONS.includes(subscriptionDefaults.defaultPaidPlan))
    return "Select a valid default paid plan.";
  if (
    !(subscriptionDefaults.defaultBillingInterval in
      PLATFORM_BILLING_INTERVAL_LABELS)
  )
    return "Select a valid default billing interval.";

  for (const feature of PLATFORM_FEATURE_DEFINITIONS) {
    if (typeof settings.featureFlags?.[feature.key] !== "boolean")
      return `Feature availability for ${feature.label} must be enabled or disabled.`;
  }
  return null;
}

export function validateAdminProfile(profile: {
  displayName: string;
  initials: string;
}): string | null {
  const displayName = profile.displayName.trim();
  if (!displayName) return "Admin display name is required.";
  if (displayName.length > 80)
    return "Admin display name must be 80 characters or fewer.";
  const initials = profile.initials.trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(initials))
    return "Avatar initials must be 1–2 letters.";
  return null;
}

export type PlatformSettingsTab =
  | "general"
  | "branding"
  | "preferences"
  | "features"
  | "operations"
  | "notifications"
  | "subscriptions";

export interface PlatformSettingsSectionMeta {
  key: PlatformSettingsTab;
  label: string;
  description: string;
  scope: string;
  backendDependency: string;
  editable: boolean;
}

export const PLATFORM_SETTINGS_SECTIONS: PlatformSettingsSectionMeta[] = [
  {
    key: "general",
    label: "General",
    description: "Platform identity, support contact and default locale conventions.",
    scope:
      "Defaults for future configuration and onboarding display; does not overwrite existing customer settings or environment variables.",
    backendDependency:
      "Production platform configuration service; environment variables and secrets are server-side only.",
    editable: true,
  },
  {
    key: "branding",
    label: "Branding & Appearance",
    description: "Safe demo branding references and colour preferences.",
    scope:
      "Stored demo configuration and preview only. The current customer/admin UI keeps its existing brand and light theme; global theme application requires frontend design work.",
    backendDependency:
      "Logo/image storage and CDN pipeline, theme delivery service and design-system update.",
    editable: true,
  },
  {
    key: "preferences",
    label: "Platform Preferences",
    description: "Platform-wide defaults for new customers and workspaces.",
    scope:
      "Defaults only; never silently overwrites existing customer preferences or workspace records.",
    backendDependency:
      "Onboarding/workspace provisioning service and customer preference storage.",
    editable: true,
  },
  {
    key: "features",
    label: "Feature Availability",
    description: "Demo feature availability flags for customer-facing modules.",
    scope:
      "Reflected in the customer demo navigation and demo page gating only. Not production authorisation or backend API enforcement.",
    backendDependency:
      "Server-side entitlement/feature-flag service and API authorisation checks.",
    editable: true,
  },
  {
    key: "operations",
    label: "Operational Configuration",
    description: "Read-only status of documented platform dependencies.",
    scope:
      "No credentials, environment variable values, health checks or connection tests are displayed or editable.",
    backendDependency:
      "Server-side configuration and observability APIs with secret-safe status reporting.",
    editable: false,
  },
  {
    key: "notifications",
    label: "Notifications",
    description: "Platform-wide defaults for announcement and notification channels.",
    scope:
      "Defaults only; does not overwrite customer-specific notification preferences. Email remains simulated/not delivered in this demo.",
    backendDependency:
      "Notification preference service, real email provider and delivery telemetry.",
    editable: true,
  },
  {
    key: "subscriptions",
    label: "Subscription Defaults",
    description: "Existing plan catalogue reference and safe default trial settings.",
    scope:
      "Existing plan catalogue is read-only; default trial/plan preferences do not modify plan definitions, payments or customer subscriptions.",
    backendDependency:
      "Billing catalogue service, payment provider and subscription provisioning backend.",
    editable: true,
  },
];

export const PLATFORM_SETTINGS_SECTION_BY_KEY: Record<
  PlatformSettingsTab,
  PlatformSettingsSectionMeta
> = PLATFORM_SETTINGS_SECTIONS.reduce(
  (acc, section) => {
    acc[section.key] = section;
    return acc;
  },
  {} as Record<PlatformSettingsTab, PlatformSettingsSectionMeta>
);

export type PlatformAdminAccountTab =
  | "profile"
  | "permissions"
  | "security"
  | "staff"
  | "demo"
  | "activity";

export const PLATFORM_ADMIN_ACCOUNT_TABS: {
  key: PlatformAdminAccountTab;
  label: string;
}[] = [
  { key: "profile", label: "Profile" },
  { key: "permissions", label: "Permissions" },
  { key: "security", label: "Authentication & Security" },
  { key: "staff", label: "Internal Admin Staff" },
  { key: "demo", label: "Demo Session" },
  { key: "activity", label: "Admin Activity" },
];

export interface AdminAccessModule {
  group: string;
  label: string;
  route: string;
  availability: string;
}

/**
 * Display-only map of the existing Admin navigation/routes. These are not new
 * permission keys: access is governed by the existing Super Admin demo gate
 * and server-side Admin role verification in production.
 */
export const PLATFORM_ADMIN_ACCESS_MODULES: AdminAccessModule[] = [
  {
    group: "Dashboard access",
    label: "Admin Dashboard",
    route: "/super-admin",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "User management",
    label: "User Management",
    route: "/super-admin/users",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Workspace management",
    label: "Workspace Management",
    route: "/super-admin/workspaces",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Subscription and billing management",
    label: "Subscription & Billing",
    route: "/super-admin/subscriptions",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Credit and usage management",
    label: "Credit & Usage",
    route: "/super-admin/usage",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Platform analytics",
    label: "Platform Analytics",
    route: "/super-admin/analytics",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Platform intelligence",
    label: "Platform Intelligence",
    route: "/super-admin/data-sources",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Outreach monitoring",
    label: "Outreach & Delivery",
    route: "/super-admin/outreach",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Automation monitoring",
    label: "AI & Automation",
    route: "/super-admin/automation",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Support management",
    label: "Support & Requests",
    route: "/super-admin/support",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Announcements",
    label: "Announcements",
    route: "/super-admin/announcements",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Security and audit",
    label: "Security & Audit Logs",
    route: "/super-admin/security",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Platform settings",
    label: "Platform Settings",
    route: "/super-admin/settings",
    availability: "Available to existing Super Admin identity",
  },
  {
    group: "Admin account management",
    label: "Admin Account & Access",
    route: "/super-admin/account",
    availability: "Available to existing Super Admin identity",
  },
];
