# Platform Admin Batch A2 — Workspace & Subscription Management

Status: **frontend demo implemented**. No backend, database, billing provider, payment gateway, invoice service, email provider, or production account operation is connected. All figures and mutations described here are simulated in the browser-session demo store.

## Scope

Implemented routes:

- `/super-admin/workspaces` — Workspace Management
- `/super-admin/subscriptions` — Subscription & Billing Management

Related surfaces updated for shared-state consistency:

- `/super-admin` — Platform Overview global search now links to shared workspace/subscription detail drawers instead of the legacy static admin data.
- `/settings` — customer Subscription & Credit Allocation card reads the shared demo record for the active customer identity.
- `/super-admin/users` — unchanged from Batch A1; links between User Management, Workspace Management and Subscription Management use the shared `user`, `workspace` and `subscription` query parameters.

Out of scope and not implemented in A2: Credit & Usage, Platform Analytics, Platform Intelligence, Outreach Monitoring, AI & Automation Monitoring, Support Management, Announcements, Security & Audit, Platform Settings, Admin Account & Access. No customer module other than the existing Settings billing card was changed.

## Product model

Clientol has two account categories only:

- **Platform Admin** — internal Clientol staff operating the `/super-admin` console.
- **Platform User** — customers using Clientol to acquire foreign clients.

Workspace membership roles (`owner`, `admin`, `campaign_manager`, `sales_representative`, `analyst`, `viewer`) are internal workspace roles, not product account categories. A2 does not add a new product role.

## Shared demo-state architecture

All Admin and customer demo records continue to use the single browser-session store from Batch A1:

- Storage key: `clientol_demo_state_v1` (browser `sessionStorage`)
- Seed source: `src/lib/demo/platform-admin-data.ts`
- Store accessors: `src/lib/demo/demo-api.ts`
  - `useDemoStore()`
  - `refreshDemoStore()`
  - `resetDemoState()`
  - `getPlatformAdminState()`
  - `updatePlatformAdminState()`
  - `mutateDemoState()` — atomic mutation of the whole demo store, including customer workspace/profile records
  - `pauseWorkspaceJobs()` — pauses in-flight demo campaign/workflow executions when access is lost
- Admin operation helpers: `src/lib/demo/platform-admin-operations.ts`
  - `workspaceOperations` (`edit`, `activate`, `suspend`, `restrict`, `removeRestriction`, `addNote`)
  - `subscriptionOperations` (`changePlan`, `extendTrial`, `activate`, `markPaid`, `markFailed`, `cancel`, `renew`, `addNote`)

There is no second disconnected dataset. Each `PlatformUserRecord` in `platformAdmin.users` is the single source of truth for both the Admin console and the matching customer demo identity (`demoAccountId === "platform_user"` maps to the primary customer workspace). Workspace Management, Subscription Management, User Management and the customer environment read and write the same records. Switching between the two demo identities (`super_admin` / `platform_user`) preserves changes for the browser session; the explicit **Reset Demo** action in the Admin or customer demo bar restores seeded records.

The two demo identities remain unchanged:

- `super_admin` — Elena Vance, internal administrator, default route `/super-admin`
- `platform_user` — Marcus Sterling, customer demo account, default route `/dashboard`

Route protection remains in `src/proxy.ts` (`/super-admin(.*)` requires `super_admin` in demo mode; otherwise Clerk `auth.protect()`), and `AdminShell` additionally verifies `isDemoMode && demoAccount?.isSuperAdmin`. These are demo gates only; production authorisation must be enforced by a backend.

## Workspace Management

### Workspace record fields

Derived from `PlatformUserRecord`:

- Workspace name (`business.name`)
- Workspace ID (`workspaceId`, format `ws-adm-*`)
- Owner name and owner email (`name`, `email`)
- Country code and country name (`country`, `countryName`)
- Business type / industry (`business.type`)
- Services list (`business.services`)
- Business description and website (`workspaceDescription`, `workspaceWebsite`)
- Creation date (`registrationDate`)
- Plan (`subscriptionPlan`)
- Subscription status (`subscriptionStatus`)
- Workspace operational status (derived via `getWorkspaceStatus`)
- Member count (`memberCount`; demo seeds contain the owner record only — no fabricated team members)
- Last activity (latest `activity[0].timestamp` or registration date)
- Internal workspace notes (`workspaceNotes`, Admin-only)

### Status definitions

Workspace operational status is kept separate from subscription status.

Workspace status (derived):

- `active` — normal operating state
- `suspended` — full access blocked until reactivated
- `restricted` — Campaign & Automation execution restriction active (not a full suspension)
- `pending_setup` — account is in `pending_verification`

Subscription status:

- `free_trial`
- `active`
- `past_due`
- `cancelled`
- `expired`

### Controls

- Search by workspace name, workspace ID, owner name or owner email
- Filters: workspace status, subscription status, plan, country, industry/business type, creation date (`30d`, `90d`, custom from/to)
- Sort: name A–Z/Z–A, newest/oldest created, most members, most recent activity
- Pagination, Clear filters, empty state
- URL query parameters: `search`, `status`, `subscription`, `paid`, `plan`, `country`, `industry`, `created`, `from`, `to`, `sort`, `page`, `workspace`
- Derived metric cards filter the table and link to the same URL query state: Total, Active, Suspended, Trial, Paid, Created Recently (30d)
- Header actions: Refresh (reloads shared demo store and shows timestamp), Export (CSV of filtered demo workspaces), Create Workspace shown disabled with tooltip because production workspace provisioning requires a backend and no fake workspace is created

### Detail drawer sections

Overview, Business Profile, Owner and Members, Subscription, Usage, Activity, and Admin-only Internal Notes. Only fields present in the shared demo record are shown; unsupported values display a clear unavailable state (for example, the demo has no separate team member records).

### Workspace actions and effects (demo only)

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| View | Opens the detail drawer; no data change. | None |
| Edit | Edits permitted admin fields (workspace/business name, industry/business type, services, description, website) with validation and confirmation feedback. Owner email, workspace ID, subscription and credits are not editable. | For the `platform_user` demo identity, primary workspace name/status and business profile (`display_name`, `business_type`, `primary_country`, description, website) sync in the shared store. |
| Activate | Requires confirmation. Removes suspension; if a restriction is still active, status returns to `restricted` rather than `active`. | Restores customer access. Paused jobs are not auto-resumed. |
| Suspend | Requires reason, optional internal note and confirmation. Sets account status `suspended`; records status history and admin audit event. | `DashboardShell` shows suspension notice; `demo-api.ts` blocks non-GET customer requests with `account_suspended`; running demo workflow executions are paused and active/scheduled demo campaigns paused. Records are preserved. |
| Restrict | Requires reason and confirmation. Applies the defined **Campaign & Automation execution restriction**: new outreach campaign changes and workflow changes are blocked; other workspace records remain readable. | Amber restriction notice in `DashboardShell`; `demo-api.ts` blocks non-GET `/campaigns` and `/workflows` requests with `account_restricted`; running demo jobs paused. |
| Remove Restriction | Optional internal reason + confirmation. Clears restriction and returns status to `active`. | Restores campaign and automation capabilities. |
| View Owner | Links to `/super-admin/users?user=<id>`. | None |
| View Subscription | Links to `/super-admin/subscriptions?subscription=<subscriptionId>`. | None |
| Add Internal Note | Adds an Admin-only note with author and timestamp. | Never rendered in the customer application. |
| View Activity | Chronological merge of admin audit events, status history and activity log. | None |

All workspace mutations append an entry to `auditEvents` and `activity` on the user record.

## Subscription & Billing Management

### Subscription record fields

- Customer / workspace name and workspace ID
- Owner name and owner email
- Subscription ID (`subscriptionId`, format `sub-adm-*`)
- Plan (`Trial`, `Starter`, `Growth`, `Scale`)
- Billing interval (`monthly`, `annual`)
- Amount and currency (`USD`; derived from `PLATFORM_PLAN_PRICES_USD` × 12 for annual)
- Subscription status (see lifecycle below)
- Payment status (separate field): `paid`, `pending`, `failed`, `not_applicable`
- Start date (`subscriptionStartDate`)
- Renewal date (`renewalDate`)
- Trial start and trial expiry (`trialStartDate`, `trialExpiresAt`)
- Cancellation date (`cancellationDate`)
- Payment failure reason (`paymentFailureReason`)
- Internal billing notes (`subscriptionNotes`, Admin-only)

### Billing and payment definitions

- **MRR (Simulated)** — sum of monthly plan prices for records with subscription status `active` and a non-Trial plan. Not collected revenue.
- **ARR (Simulated)** — MRR × 12. Annualised simulation only.
- **Failed Payments** — records whose separate payment status is `failed`.
- **Upcoming Renewals (30d)** — active subscriptions whose renewal date falls within 30 days of the client clock.
- Subscription status and payment status are independent. Marking a payment as failed sets payment status `failed` and moves an `active` subscription to `past_due`; it does not automatically suspend the workspace.
- No card details, invoice references or transaction IDs are stored or fabricated. Payment history uses simulated amounts labelled as demo records.
- The client clock is read through `useAdminClientNow()` (a `useSyncExternalStore` snapshot) so date filters and metric counts are deterministic during render.

### Controls

- Search by workspace name, owner name, owner email, subscription ID or workspace ID
- Filters: subscription status, plan, billing interval, payment status, country, renewal date (`30d`, `90d`, `overdue`)
- Sort: customer A–Z/Z–A, amount low/high, start date old/new, renewal nearest/latest
- Pagination, Clear filters, empty state
- URL query parameters: `search`, `status`, `plan`, `interval`, `payment`, `country`, `renewal`, `sort`, `page`, `subscription`
- Derived metric cards link to filtered views: Total, Active, Free Trials, Past Due, Cancelled, Expired, Failed Payments, Upcoming Renewals (30d). MRR and ARR are display-only demo figures.
- Header actions: Refresh, Export (CSV of filtered demo subscriptions), Plan configuration toggle

### Plan configuration

Shows the existing plan catalogue read-only: plan name, simulated monthly price, included monthly credits, feature entitlement labels and active subscriber count. Editing plan definitions is intentionally unsupported in the frontend demo; a backend plan catalogue service is required.

### Subscription lifecycle

`free_trial` → `active` → `past_due` / `cancelled` / `expired`

Payment status runs alongside it: `paid`, `pending`, `failed`, `not_applicable`.

### Detail drawer sections

Customer and Workspace, Plan Information, Subscription Lifecycle, Payment Information (no sensitive data), Usage and Entitlements, Admin Activity, Billing History, and Admin-only Internal Billing Notes.

### Subscription actions and effects (demo only)

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| View | Opens detail drawer; no data change. | None |
| Change Plan | Shows current plan, new plan, current/new price, interval, credit/entitlement differences before confirmation; validates plan change; records lifecycle history and admin audit event. Simulated only — no payment or invoice. | Updates `subscriptionPlan` and credit allocation/balance; `free_trial` records move to `active`/`paid`; Settings billing card and header/analytics credit figures reflect the new plan and credits. |
| Extend Trial | Available only for `free_trial` with a trial expiry; requires whole days (1–365) and reason + confirmation. | Advances `trialExpiresAt`; Settings billing card reflects updated record data. |
| Activate Subscription | Available for `past_due`, `cancelled` or `expired` non-Trial plans; requires confirmation. Does not change workspace suspension. | Sets subscription `active`, payment `paid`, clears failure/cancellation, schedules renewal in 30 days. |
| Mark Payment as Paid | Explicitly labelled simulated. Optional internal note + confirmation; no claim money was received. | Sets payment `paid`; clears `past_due` to `active` with a new renewal date where applicable. |
| Mark Payment as Failed | Requires reason + confirmation; simulated. | Sets payment `failed`, records reason, moves `active` subscription to `past_due`; does not suspend workspace. |
| Cancel Subscription | Requires reason, effective timing (`immediate` or `period_end`) and confirmation; preserves customer/workspace records; no invented fees/refunds. | Sets subscription `cancelled`, records cancellation date, clears renewal for immediate cancellation; Settings shows the cancelled state. |
| Renew Subscription | Simulated renewal for eligible paid plans; confirmation; no billing provider involved. | Sets subscription `active`, payment `paid`, advances renewal date 30 days. |
| View Workspace | Links to `/super-admin/workspaces?workspace=<workspaceId>`. | None |
| View Customer | Links to `/super-admin/users?user=<id>`. | None |
| Add Internal Billing Note | Adds an Admin-only note with author and timestamp. | Never rendered in the customer application. |
| View Billing History | Chronological view of subscription lifecycle events, simulated payment history and admin audit entries. | None |

All subscription mutations append an entry to `statusHistory` (for subscription changes), `auditEvents` and `activity`.

## Customer-side effects summary

- Workspace edit for the `platform_user` demo identity updates the primary demo workspace name/status and business profile in the shared store; customer business/settings screens reading that data reflect it.
- Workspace suspend blocks non-GET customer requests and shows the suspension notice; running demo jobs are paused.
- Workspace restrict blocks non-GET `/campaigns` and `/workflows` requests and shows the restriction notice; running demo jobs are paused.
- Subscription plan, credit, status, payment and renewal changes are read by the customer Settings billing card (`/settings`), the dashboard header credit pill, and the Analytics credit summary.
- Internal workspace and billing notes remain Admin-only and are never included in customer views.

## Implemented frontend/demo vs backend status

**Implemented in this repository (frontend demo only):**

- Shared-store-backed Workspace Management and Subscription & Billing Management pages, drawers, filters, URL state, CSV export and plan catalogue view
- Demo workspace and subscription operations with validation, confirmations, feedback and audit/activity entries
- Shared-store customer sync for the `platform_user` demo identity

**Existing backend capabilities relied on:** none for A2. The repository contains no connected backend for Admin workspace/subscription management.

**Backend work still required:**

- Server-side Admin API, database schema and authoritative workspace/subscription records
- Server-enforced role/permission checks on every admin endpoint
- Server-side suspension/restriction enforcement across all customer APIs, plus safe job cancellation/pausing
- Plan catalogue service, entitlement evaluation and credit ledger
- Billing provider integration for subscriptions, invoices, payment methods, renewals, refunds, proration, taxes and webhooks
- Immutable server-side audit log and request tracing

## Required future endpoints and permissions

Suggested endpoints (to be designed against the real backend):

- `GET /admin/workspaces` with server-side search/filter/sort/pagination
- `GET /admin/workspaces/:id`
- `PATCH /admin/workspaces/:id` for permitted admin fields
- `POST /admin/workspaces/:id/suspend`, `/activate`, `/restrict`, `/restriction/remove`
- `POST /admin/workspaces/:id/internal-notes`
- `GET /admin/subscriptions` with server-side search/filter/sort/pagination
- `GET /admin/subscriptions/:id`
- `PATCH /admin/subscriptions/:id/plan`
- `POST /admin/subscriptions/:id/trial/extend`, `/activate`, `/cancel`, `/renew`
- `POST /admin/subscriptions/:id/payments/mark-paid`, `/payments/mark-failed` (or provider-backed payment reconciliation endpoints)
- `POST /admin/subscriptions/:id/internal-notes`
- `GET /admin/plans` (read-only catalogue; editing requires a dedicated plan-management permission)
- `GET /admin/workspaces/:id/activity` and `GET /admin/subscriptions/:id/history`

Permissions:

- Trusted Clerk session or service identity with a server-verified platform-admin claim
- Distinct permissions for workspace read/manage, subscription read/manage, plan catalogue management and internal note access
- Object-level authorisation checks; no reliance on hidden UI or demo cookies
- Platform Users must never be granted Admin endpoints

## Audit-log requirements

Every Admin mutation must be recorded server-side with:

- administrator identity, action, target workspace/subscription/user, timestamp, reason/optional note, request ID and before/after values where applicable
- workspace: edit, activate, suspend, restrict, remove restriction, internal note
- subscription: change plan, extend trial, activate, mark payment paid/failed, cancel, renew, internal note
- Internal notes must remain accessible only to authorised Admin users and excluded from customer APIs and exports unless explicitly permitted

## Checks performed

- Focused ESLint on changed files.
- Focused TypeScript check limited to changed files and their imports.
- Focused browser verification of both Admin routes, shared-store mutation, customer-side reflection and demo-state reset. See the completion report for exact results.
