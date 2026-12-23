# Platform Admin Batch A7 — Platform Settings + Admin Account & Access

Status: **frontend demo implemented**. No backend configuration service, production environment-variable management, real authentication changes, real RBAC, billing engine, feature-flag service or credential store is connected. Settings, feature flags and demo Admin profile changes persist only in the shared browser-session demo store.

## Scope

Implemented Admin routes:

- `/super-admin/settings` — Platform Settings (`src/components/admin/PlatformSettings.tsx`)
- `/super-admin/account` — Admin Account & Access (`src/components/admin/AdminAccountAccess.tsx`)

Supporting shared logic:

- `src/lib/demo/platform-a7-data.ts` — typed A7 settings/admin-profile models, defaults, option labels, feature definitions, validation, section metadata, existing Admin module access map
- `src/lib/demo/platform-a7-operations.ts` — shared settings and Admin account operations with audit logging
- `src/lib/demo/platform-settings.ts` — settings/profile selectors, settings diff helper, settings/account audit selectors, read-only operational configuration builder
- `src/lib/demo/platform-settings-hooks.ts` — demo-only customer feature-flag hook
- `src/components/dashboard/FeatureAvailabilityGate.tsx` — demo-only customer page gate for disabled feature flags
- `src/components/dashboard/Sidebar.tsx`, `src/components/dashboard/DashboardShell.tsx` — customer demo navigation/mobile module filtering and route gate for supported demo feature flags
- `src/app/settings/page.tsx` — minimal customer demo reflection of the `subscription_billing` demo flag in the Settings billing section (no customer settings redesign)
- `src/components/admin/AnnouncementManagement.tsx` — A6 new-announcement composer defaults channel from the platform notification default (minimal integration)
- `src/components/admin/AdminShell.tsx` — demo Admin display name/initials reflect the supported demo Admin profile override
- `src/lib/demo/platform-a4-data.ts` — `PlatformAdminAuditKind` extended with `settings`, `admin_account`
- `src/lib/demo/platform-admin-data.ts` — `PlatformAdminState` now includes `settings` and `adminProfile`, seeded with defaults
- `src/lib/demo/demo-api.ts` — A7 migration merges settings/adminProfile defaults into older A2–A6 sessions while preserving existing changes
- `src/lib/demo/platform-security.ts` — unified audit mapping/categories/resources for `settings` and `admin_account`
- `src/app/super-admin/settings/page.tsx` and `src/app/super-admin/account/page.tsx` — Suspense page wrappers replacing legacy static/session demo pages

Out of scope and not implemented in A7: backend services, production configuration management, real authentication/password/MFA/session systems, new product account categories, additional internal Admin staff identities, fake multi-Admin RBAC, production feature-flag enforcement, billing engine, credential editing, fake connection tests, or Git mutations.

## Product account model

Clientol has two product account categories only:

1. **Platform Admin** — internal Clientol staff operating `/super-admin`.
2. **Platform User** — customers using Clientol to discover and acquire foreign clients.

Internal Admin staff management remains separate from customer Platform User management. Customer accounts are never listed as internal Admin staff. Both A7 routes remain Admin-only through existing `src/proxy.ts` `/super-admin(.*)` protection and the `AdminShell` `isDemoMode && demoAccount?.isSuperAdmin` gate.

## Platform Settings

### Settings data structure

`PlatformSettings` in shared `platformAdmin.settings`:

- `general`: `platformName`, `platformDescription`, `supportEmail`, `defaultLanguage`, `defaultTimezone`, `dateFormat`, `timeFormat`, `defaultRegion`
- `branding`: `displayName`, `logoReference`, `primaryColor`, `accentColor`, `defaultAppearance`, read-only `darkAppearanceAvailable` capability flag
- `preferences`: `defaultOnboardingMode`, `defaultWorkspaceSetup`, `defaultCurrency`, `defaultLocale`, `defaultNotificationPreference`
- `notifications`: `defaultAnnouncementChannel`, `defaultEmailNotifications`, `maintenanceAnnouncementChannel`, `securityAnnouncementChannel`
- `subscriptionDefaults`: `defaultTrialDays`, `defaultPaidPlan`, `defaultBillingInterval`
- `featureFlags`: typed record for the supported demo feature keys
- `lastUpdatedAt`, `lastUpdatedBy`

Seeded defaults use existing Clientol identity: platform name `Clientol`, support email `support@clientol.io`, existing icon references (`bolt` / `admin_panel_settings`), existing Clientol primary colour `#3525CD`, accent `#6D28D9`, light appearance, `en-GB`/`UTC`/`DD/MM/YYYY`/`24h`/`Global`, guided onboarding, standard workspace setup, `USD`, in-app notification defaults, 14-day trial default, Starter monthly default, and all 11 demo feature flags enabled. `lastUpdatedAt`/`lastUpdatedBy` start `null` and display “Seeded defaults — no Admin changes recorded yet”.

### Supported configuration fields

Editable in demo (validated before save; trimmed/normalized):

- **General**: platform name (required ≤80), platform description (required ≤300), support email (required, valid email format), default platform language (`en-GB`/`en-US`/`de-DE`/`fr-FR`), default timezone (`UTC`/`Europe/London`/`Europe/Berlin`/`America/New_York`), date format (`DD/MM/YYYY`/`MM/DD/YYYY`/`YYYY-MM-DD`), time format (`24h`/`12h`), default region (`Global`/`United Kingdom`/`European Union`/`United States`/`Canada`).
- **Branding & Appearance**: brand display name (required ≤80), logo reference (existing icon mark only: `bolt` or `admin_panel_settings`; no image upload/storage), primary colour and accent colour (hex `#RRGGBB` validation), default appearance preference (`light`/`system`, stored demo preference only). Dark appearance availability is read-only `Not implemented — current customer/admin UI is light theme only`; no unrelated theme or global redesign was introduced. A configuration preview card shows the stored values.
- **Platform Preferences**: default onboarding behaviour (`guided`/`self_service`), default workspace configuration (`standard`/`empty`), default currency (`USD`/`EUR`/`GBP`), default customer locale, default notification preference (`in_app`/`email`/`both`). These are defaults only and never overwrite existing customer preferences or workspace records.
- **Notifications**: default announcement channel (used as the default channel for new A6 announcement drafts), default email notification toggle, maintenance announcement channel, security announcement channel. Email remains labelled simulated / not delivered; no real delivery is claimed and customer-specific preferences are not overwritten.
- **Subscription Defaults**: default trial duration (integer 7–90 days), default paid plan (`Starter`/`Growth`/`Scale`), default billing interval (`monthly`/`annual`). The existing `PLATFORM_PLAN_CATALOG` (Trial/Starter/Growth/Scale prices, monthly credits, features) is displayed read-only; no conflicting plan definitions or billing engine were created.
- **Feature Availability**: 11 demo flags with enable/disable controls, descriptions, routes and explicit effects; disabling requires confirmation on save.

### Feature flag behaviour

Supported demo feature keys: `prospect_discovery`, `contact_intelligence`, `lead_management`, `outreach`, `automation_studio`, `conversations`, `opportunities`, `analytics`, `business_profile`, `acquisition_preferences`, `subscription_billing`.

- Flags are stored in shared demo state and are applied **only in demo mode** (`usePlatformFeatureFlags` returns enabled for non-demo sessions).
- Customer demo Sidebar filters module navigation entries by flag; DashboardShell filters mobile “More” items and mobile tabs, and `FeatureAvailabilityGate` shows a clear “feature unavailable in this demo” panel for direct routes to disabled features (`/business?tab=icp` maps to `acquisition_preferences`; `/business` default maps to `business_profile`).
- `subscription_billing` hides the customer demo “Subscription & Credits” nav item and replaces the customer demo Settings billing section with an unavailable notice when disabled; it does not change plans, credits or production entitlements.
- No core Admin access is affected by customer feature flags. Frontend flags are explicitly documented as demo navigation/page gating only — not production authorisation or backend API enforcement.
- Disabling a feature requires an explicit confirmation dialog listing the affected feature effects; saving records a `platform_feature_disabled` audit entry per flag. Enabling records `platform_feature_enabled`.
- A6 announcement composer uses `notifications.defaultAnnouncementChannel` as the initial channel for new drafts (minimal integration; existing announcements and drafts are unchanged).

### Read-only operational configuration

Operational Configuration tab is read-only and shows status labels `Configured`, `Not configured`, `Simulated`, `Not connected`, `Not tracked` with backend dependency notes; no secrets, environment values, credential editing, health claims or fake connection tests:

- Database configuration — `Not connected` (frontend demo uses browser sessionStorage; no DB configuration read/displayed)
- API configuration — `Simulated` (DemoApiClient; live backend connectivity not verified)
- AI provider configuration — `Simulated` (5 documented AI/deterministic service definitions: 3 simulated, 2 not connected from A5 monitoring; no external provider credential)
- Email infrastructure — `Simulated` (email simulated/not delivered; SMTP/IMAP not connected)
- Background worker status — `Simulated` (workflow/campaign/scheduling simulated; no Celery worker connected)
- Redis / queue status — `Not tracked` (no queue telemetry in frontend demo)
- External data connector status — `Simulated` (uses existing seeded `platformAdmin.dataSources` count; seeded observations only, no live connector calls)

### Settings page features and actions

- Header: title, description, demo configuration/shared-state badges, last updated info, Setting details, Change history, Export summary, Reset to defaults, Cancel, Save changes.
- Section navigation/tabs with URL state `?tab=general|branding|preferences|features|operations|notifications|subscriptions`.
- **View Setting Details**: drawer for the active section showing description, scope/effect, editable/read-only status, backend dependency, last updated, and current vs seeded-default values (or operational statuses).
- **Edit Supported Setting / Save Changes / Cancel Unsaved Changes**: staged draft edits; validation errors displayed; Cancel discards; Save validates, detects changes, confirms feature disabling when needed, persists via shared demo state and records audit entries.
- **Reset Supported Demo Setting**: confirmation; restores all supported demo settings/feature flags to seeded defaults (A1–A6 records/customer data preserved); records `platform_settings_reset`.
- **Enable/Disable Supported Demo Feature Flag**: toggles staged; Save confirmation for disabling; records `platform_feature_enabled`/`platform_feature_disabled`.
- **View Setting Change History**: drawer listing shared audit entries with `kind: "settings"` (no separate audit system).
- **Export Configuration Summary**: CSV download with toast feedback; includes settings, defaults, feature flags, operational statuses and read-only plan catalogue; excludes secrets/environment values; records `platform_settings_exported`.

### Settings audit and validation

- `settingsOperations.save` validates/normalizes before mutation, computes field/flag diffs, updates `lastUpdatedAt`/`lastUpdatedBy`, and records `platform_settings_updated` when non-flag fields changed plus one audit entry per changed feature flag.
- `settingsOperations.reset` records `platform_settings_reset`; `settingsOperations.recordExport` records `platform_settings_exported`.
- All entries use existing `platformAdmin.auditLog` with new kinds `settings`; they appear in Security & Audit Logs / Admin Activity with category `Platform settings` and resource type `platform_settings` or `feature_flag`.
- Frontend settings never override production secrets, environment variables or server-enforced policies. Production configuration and feature enforcement require backend services.

## Admin Account & Access

### Internal Admin identity model

The existing architecture has one internal Admin identity:

- `DEMO_ACCOUNTS` Super Admin: Elena Vance, `elena.vance@clientol.io`, `isSuperAdmin: true`, role label `Admin` (workspace role `owner`), default route `/super-admin`.
- `PLATFORM_SUPPORT_ADMINS` (A5) contains the same single internal Admin identity (`admin-elena-vance`).
- Customer `platformAdmin.users` contains 12 Platform User records and no internal Admin records; customers are never treated as internal Admin staff.

`PlatformAdminProfile` in shared `platformAdmin.adminProfile` stores only safe demo profile fields: `displayName`, `initials` (avatar reference rendered as initials), `updatedAt`, `updatedBy`. Email, account status and access level are read-only. No personal information is invented; created date is shown as `Not tracked — seeded demo Admin identity`; last activity is derived from the latest recorded unified audit event for the Admin actor (not fabricated).

### Current profile and editing

- Profile tab shows Admin name, email, initials avatar reference, internal Admin identity, account status `Active (demo)`, access level `Super Admin — existing single Admin identity`, created date (`Not tracked`), last recorded Admin activity and profile last updated.
- Supported demo edit fields: display name (required ≤80) and avatar initials (1–2 letters). Email is read-only and explained as Clerk-managed in production. Image upload/avatar storage is not supported without a backend asset pipeline.
- Validation errors are shown; Save persists to shared demo state and updates the AdminShell header/bar for the current demo Admin identity; Cancel discards unsaved edits.
- Audit entry: `admin_profile_updated` (`kind: "admin_account"`). Production profile changes require Clerk — the demo form does not simulate a successful Clerk update.

### Access and permissions

- Existing permission contracts inspected:
  - `shared/permission-contract.json` / `src/lib/permissions.ts` define customer **WorkspaceRole** permissions (`owner`, `admin`, `campaign_manager`, `sales_representative`, `analyst`, `viewer`) — not Platform Admin permission keys.
  - Platform Admin access is currently represented by the demo `isSuperAdmin` flag plus `src/proxy.ts` `/super-admin(.*)` protection and `AdminShell` authorization; production requires trusted server-side Clerk role claims and backend RBAC.
- Permissions tab displays the current Admin access level (`Super Admin — existing single Admin identity`), existing demo contract values (`isSuperAdmin`, workspace role label), route protection summary, and the existing Admin modules grouped meaningfully (Dashboard access, User management, Workspace management, Subscription and billing management, Credit and usage management, Platform analytics, Platform intelligence, Outreach monitoring, Automation monitoring, Support management, Announcements, Security and audit, Platform settings, Admin account management) with availability `Available to existing Super Admin identity`.
- Explicit limitation: only one Super Admin identity exists; no granular per-module Admin permission names or multi-Admin roles are invented; frontend visibility is not security.

### Internal Admin staff

- Internal Admin Staff tab shows a single existing Admin row (current demo profile name, `elena.vance@clientol.io`, Super Admin single identity, Active demo, last recorded activity, created date `Not tracked`, action to view current profile).
- Clear explanation that multi-Admin staff management (invite/remove/role assignment/status changes) requires backend account and RBAC support; no additional staff identities are invented and no invite/remove/delete controls exist.
- Platform Users are never listed as internal Admin staff.

### Password, authentication and session security

- Authentication & Security tab displays supported information only:
  - Authentication provider: Clerk in production / simulated demo session in demo mode
  - Password management route: managed by Clerk in production; no password stored, displayed or changed in demo state
  - Password reset capability: Clerk-managed in production; not available in demo mode
  - MFA status: `Not tracked in demo mode` — managed by Clerk in production; no MFA-enabled claim
  - Account verification: demo Admin identity, no email verification flow in demo; Clerk-managed in production
  - Session status: active simulated demo session (browser sessionStorage); production Clerk session managed by Clerk
  - Session/access info: current demo identity, Platform Admin category, frontend demo environment, demo mode status, authentication provider, access protection status
  - Explicit `Not tracked`: IP address, device fingerprint, login location, historical sessions, failed login attempts — not collected or fabricated; no fake session revocation
- **Open Clerk account security** action: uses Clerk `openUserProfile()` only if a real Clerk session is signed in; in demo mode shows an honest dependency toast explaining that Clerk account security is available only in a production Clerk session.
- No fake password-change form, password/token storage, MFA toggle, session revocation or login-history table exists.

### Demo account management

- Demo Session tab shows current demo identity is Super Admin (Elena Vance), demo mode status, existing demo identities only (`super_admin` Elena Vance and `platform_user` Marcus Sterling), and uses the existing `WorkspaceProvider.switchDemoAccount` / `exitDemoMode` controls.
- Switching via the existing demo identity selector records `demo_identity_switched` (`kind: "admin_account"`) and navigates through the existing WorkspaceProvider behaviour (Platform User → `/dashboard`).
- Exit demo mode uses existing `exitDemoMode()` (clears demo account cookie/storage, resets demo state and navigates to `/login`).
- No additional demo identities are created; production Clerk session precedence (`WorkspaceProvider` clears demo account when Clerk signed in) and demo security boundaries are unchanged. Demo switching never grants production permissions.

### Admin account actions

- View Profile (tab/section)
- Edit Supported Demo Profile Fields + Save profile / Cancel
- View Permissions
- View Authentication Information
- Open Supported Clerk Account Security Experience (supported in production Clerk session; dependency toast in demo)
- View Admin Activity (unified audit list for current Admin actor; link to Security & Audit Logs Admin Activity)
- Switch Demo Identity through existing demo controls
- Exit Demo Mode
- Export Safe Admin Account Summary (CSV: profile, access/permission summary, auth/session statuses, existing demo identities, latest Admin activity; no passwords/tokens/secrets; records `admin_account_exported`)
- No destructive Admin self-service actions (no delete/suspend/role-removal/password/MFA/session-revocation controls) exist.

### Admin account audit

- `adminAccountOperations.updateProfile` records `admin_profile_updated` (`kind: "admin_account"`, target `admin-elena-vance`).
- `adminAccountOperations.recordExport` records `admin_account_exported`.
- `adminAccountOperations.recordDemoIdentitySwitch` records `demo_identity_switched`.
- All entries append to existing `platformAdmin.auditLog`; Security & Audit Logs shows category `Admin account` and resource type `admin_account` (or `Admin Account` target for demo identity switch). No separate audit system exists.

## Shared demo-state changes

`PlatformAdminState` now additionally contains:

- `settings: PlatformSettings`
- `adminProfile: PlatformAdminProfile`

`PlatformAdminAuditKind` extended with `settings`, `admin_account`. `demo-api.ts` migration merges A7 defaults (`mergePlatformSettings`, `mergeAdminProfile`) into older A2–A6 sessions while preserving existing user/subscription/credit/workspace/source/campaign/sender/support/workflow/announcement/security changes and existing audit history. All A7 mutations use `mutateDemoState`; no credentials or secrets are stored in shared demo state.

## Implemented frontend/demo vs existing backend capabilities vs backend still required

**Implemented frontend/demo**

- Both Admin routes, typed settings/admin profile shared state, settings tabs with URL state, validation, staged Save/Cancel, reset to defaults, setting details drawer, settings change history, settings export, 11 demo feature flags with disable confirmation and audit entries, read-only operational status view, read-only plan catalogue + safe subscription defaults, notification defaults with A6 composer default channel integration, Admin profile demo editing reflected in AdminShell, permissions/contract display, single-Admin staff table with limitation explanation, authentication/session information with explicit `Not tracked` states and honest Clerk dependency, existing demo identity switch/exit controls, Admin account activity view and safe export, customer demo sidebar/mobile/route gating for supported feature flags (including subscription billing notice in customer settings), unified A7 audit entries in Security page.

**Existing backend capabilities referenced (not connected to this frontend demo)**

- Existing demo account/session architecture (`demo-accounts.ts`, `WorkspaceProvider`, `demo-api.ts`), existing Admin layout/route protection (`AdminShell`, `src/proxy.ts`), ClerkProvider/Clerk auth integration, existing customer WorkspaceRole permission contract (`shared/permission-contract.json`, `src/lib/permissions.ts`), existing `PlatformAdminState`/`auditLog`, existing plan catalogue (`PLATFORM_PLAN_CATALOG`), existing A4 data sources / A5 AI services monitoring definitions, existing customer Sidebar/DashboardShell/settings pages.

**Backend work still required**

- Platform settings backend: persistent configuration store with validation/versioning, server-side environment/secret management (never exposed to frontend), configuration audit history and rollback, safe config export, feature entitlement service with API enforcement, server-side plan/billing catalogue and subscription provisioning, real email/notification provider preferences, real branding asset storage/CDN and theme delivery if global branding/theme changes are desired.
- Admin account backend: trusted Clerk session and platform-admin role claim verification server-side, multi-Admin staff directory/invitation/suspension/role management, server-side RBAC with granular per-module Admin permissions and object-level checks, real profile update endpoints (or supported Clerk profile flows), password/MFA/session policy via Clerk, real auth/session telemetry only if legally collected and safely stored, immutable server-side audit log for settings and Admin account actions, safe account export endpoint.
- Frontend feature flags are not production authorisation; production must enforce entitlements and RBAC in backend APIs.

## Required backend APIs (suggested)

Platform settings:

- `GET /admin/platform-settings`, `PATCH /admin/platform-settings`
- `POST /admin/platform-settings/reset` (demo/safe reset or explicit admin reset policy)
- `GET /admin/platform-settings/history`, `GET /admin/platform-settings/export`
- `GET /admin/platform-settings/operational-status` (secret-safe statuses only)
- `GET /admin/platform-settings/plans` (read-only catalogue), `PATCH /admin/platform-settings/subscription-defaults`
- `GET /admin/feature-entitlements`, `PATCH /admin/feature-entitlements/:feature`
- Server-side feature enforcement in customer APIs/route handlers; never rely on frontend hiding only.

Admin account & access:

- `GET /admin/account/me`, `PATCH /admin/account/me` (or Clerk-managed profile flow)
- `GET /admin/account/permissions` (server-derived role/permission matrix)
- `GET /admin/admin-staff`, `POST /admin/admin-staff/invite`, `PATCH /admin/admin-staff/:id` (future backend/RBAC; not implemented in A7)
- `GET /admin/account/security-status` (provider-safe statuses; no secrets)
- `GET /admin/account/activity`, `GET /admin/account/export`
- Server-side immutable audit ingestion for settings changes, feature flag changes, Admin profile changes, demo/session-related events where applicable, and exports.

Permissions: trusted Clerk session with server-verified platform-admin claim; granular server-side RBAC for settings read/manage, feature entitlement manage, audit read/export, Admin account read/manage; Platform Users must never access Admin endpoints; secrets/config credentials only server-side.

## Audit requirements

Every meaningful A7 action appends to existing `platformAdmin.auditLog` in demo and must write an immutable server audit record in production: platform settings updated/reset/exported, feature enabled/disabled, Admin profile updated, Admin account exported, demo identity switched (where appropriate), and future multi-Admin role/staff changes. Audit records include actor, timestamp, action, target, detail and reason/note where supplied, and never contain passwords, tokens, secrets or environment variable values.

## Checks performed

- Focused TypeScript check limited to A7 files and touched imports (temporary tsconfig outside the repo).
- Focused ESLint on all A7 added/changed files and touched customer/Admin integration files.
- Focused browser verification of both routes: settings tabs/URL state, validation (empty/invalid email), edit/save persistence, Cancel unsaved changes, setting details drawer, change history, export summary toast/audit, reset to defaults, feature flag disable confirmation/audit and customer demo sidebar/route gating; Admin account identity display, profile edit validation/save/cancel, AdminShell header update, permissions contract display, authentication/session `Not tracked` states and Clerk dependency toast, single Admin staff limitation, Admin activity and account change history, export summary, demo identity switch through existing controls, customer demo reflection, exit demo mode and Reset Demo seed restoration; Admin-only 307/200 route checks; Security page shows A7 audit entries. See completion report for exact results.
