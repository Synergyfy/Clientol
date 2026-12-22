# Platform Admin Batch A1 — Dashboard Overview & User Management

Status: **frontend demo implemented**. No backend, database, billing provider, mail provider, or production account action is connected.

## Scope

Implemented routes:

- `/super-admin` — Platform Overview
- `/super-admin/users` — User Management, including URL-linked user detail drawer

No other Admin page was added or changed in this batch. The customer acquisition dashboard remains a separate surface.

## Demo data and state

All platform-admin records live in the existing shared browser-session demo store:

- Storage key: `clientol_demo_state_v1`
- State field: `platformAdmin`
- Seed source: `src/lib/demo/platform-admin-data.ts`
- Store accessors and mutation helper: `src/lib/demo/demo-api.ts`
  - `useDemoStore()`
  - `getPlatformAdminState()`
  - `updatePlatformAdminState()`
  - `refreshDemoStore()`
  - `resetDemoState()`

There is no second demo database. Admin changes and customer-side demo reads use the same store, so switching between the `super_admin` and `platform_user` demo identities preserves suspension, restriction, credit, notification and audit changes for the browser session.

The two demo identities remain:

- `super_admin` — internal Clientol administrator, default route `/super-admin`
- `platform_user` — customer demo account, default route `/dashboard`

Route protection remains in `src/proxy.ts`; the Admin shell additionally checks `isDemoMode && demoAccount?.isSuperAdmin`. Hiding navigation is not the security boundary. Production authorisation still requires server-side trusted identity and role checks.

## Dashboard metric definitions

Metrics are derived from the seeded platform users and their dated records. They are **not actual platform revenue or production telemetry**.

- **Total Registered Users** — count of demo platform-user records.
- **Active Users** — records with account status `active`.
- **New Registrations** — registration dates inside the selected range.
- **Paying Users** — non-trial records with subscription status `active` and account status not suspended.
- **Trial Users** — subscription status `free_trial`.
- **Suspended Users** — account status `suspended`.
- **MRR** — sum of plan prices for paying users; simulated.
- **ARR** — MRR × 12; annualised simulation.
- **Subscription revenue** — paid payment/renewal events inside the selected range.
- **New subscriptions / renewals / cancellations / failed payments** — payment event counts inside the selected range.
- **Platform usage** — sum of dated usage events across all users, including credit consumption.
- **Trends** — current window compared with the immediately preceding equal-length window.

Date ranges: last 7 days, last 30 days, last 90 days, and custom from/to dates. Changing the range recomputes all range-dependent metrics and charts. Refresh reloads the shared demo store and shows a timestamp only after the reload occurs.

## User Management fields and behaviour

The directory supports search by name, email and user ID; filters for account status, plan, subscription status, country, registration date and last activity; sorting; pagination; clear filters; and an empty state. Filter state can be initialised from query parameters including `status`, `subscription`, `plan`, `country`, `registered`, `period`, `lastActivity`, `from`, `to`, `sort`, `page` and `user`.

Account status and subscription status are separate fields:

- Account: `active`, `suspended`, `pending_verification`, `restricted`
- Subscription: `free_trial`, `active`, `past_due`, `cancelled`, `expired`

`Export Users` produces a CSV from the currently filtered demo records. No Add User action is shown because frontend-only account creation is not supported; production provisioning requires a backend operation.

The detail drawer includes account information, business information, subscription information, credit and usage, platform activity, and support/admin history. Fields not available in the demo data are labelled rather than invented. Internal admin notes are only rendered in the Admin drawer.

## Administrative actions (demo only)

| Action | Demo behaviour |
| --- | --- |
| View user | Opens the detail drawer; no data change. |
| Edit user | Edits permitted profile fields with validation, save/cancel and feedback. Email, user ID and auth provider are not editable. |
| Suspend user | Requires reason and optional internal note; confirmation sets account status to suspended and records history/audit. |
| Reactivate user | Requires confirmation; restores non-suspended access and retains history. |
| Restrict account | Apply/remove a campaign-and-automation restriction with reason and confirmation. Kept distinct from full suspension. |
| Subscription view | Opens subscription details in the drawer and links to the existing Subscription & Billing page. No billing mutation. |
| Credit adjustment | Add/remove whole credits with type, amount, reason and confirmation. Removes are blocked when they would make the balance negative. |
| Send notification | Adds a simulated notification to the customer demo notification area with subject, message, preview and confirmation. No real email is sent. |
| Admin note | Adds an internal-only note with creation date and administrator identity. |
| View user activity | Shows available activity chronologically in the drawer. |

All mutations record a demo audit event in the user's `auditEvents` and a corresponding entry in `activity`.

## Customer-side demo effects

- **Suspension** — `DashboardShell` replaces normal customer content with a suspension notice; `demo-api.ts` blocks non-GET customer requests with `account_suspended`.
- **Reactivation** — normal customer content and mutations resume; records and suspension history remain.
- **Restriction** — an amber notice appears in the customer shell and non-GET campaign/workflow requests are blocked with `account_restricted`.
- **Credit adjustment** — the customer header credit pill and Analytics credit summary read the shared demo balance.
- **Admin notification** — appears in the customer notification dropdown and is markable as read.
- **Admin notes** — never appear in the customer application.

`GET /me` reflects suspension status from the shared store. Existing customer records remain readable while suspended.

## Production backend handover

Expected API operations when a real backend exists:

- `GET /admin/users` with server-side filtering, sorting and pagination
- `GET /admin/users/:id`
- `PATCH /admin/users/:id` for permitted profile fields only
- `POST /admin/users/:id/suspend` and `/reactivate`
- `POST /admin/users/:id/restriction` and `DELETE /admin/users/:id/restriction`
- `GET /admin/users/:id/activity`
- `POST /admin/users/:id/credits/adjustments`
- `POST /admin/users/:id/notifications`
- `POST /admin/users/:id/internal-notes`
- `GET /admin/dashboard` for metrics, charts, activity and alerts

Required backend authorisation:

- Trusted Clerk session or service identity
- Server-side platform-admin role/claim verification on every admin endpoint
- No privilege decisions based on hidden UI links or demo cookies
- Object-level checks for user and workspace access

Required audit events:

- administrator identity, action, target user, timestamp, reason/note and request ID
- suspension, reactivation, restriction apply/remove, credit adjustment, notification preparation, internal note creation, profile edit

Outstanding integrations:

- Billing provider subscriptions, renewals, cancellations and failed-payment webhooks
- Real notification delivery (email/push/in-app) with delivery status
- Real credit ledger, usage metering and limits
- Live infrastructure health probes and connector status
- Server-enforced suspension and restrictions across all customer API routes

## Checks performed

- Focused ESLint on changed files.
- Focused browser verification of the two Admin routes.
- See the completion report in the chat transcript for exact results.
