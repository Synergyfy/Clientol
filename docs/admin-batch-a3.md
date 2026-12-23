# Platform Admin Batch A3 — Credit & Usage Management + Platform Analytics

Status: **frontend demo implemented**. No backend, database, payment gateway, invoice provider, email/delivery provider or production telemetry is connected. All balances, events, replies, revenue indicators and analytics are simulated from the shared browser-session demo store.

## Scope

Implemented Admin routes:

- `/super-admin/usage` — Credit & Usage Management (`src/components/admin/UsageManagement.tsx`)
- `/super-admin/analytics` — Platform Analytics (`src/components/admin/PlatformAnalytics.tsx`)

Supporting shared logic:

- `src/lib/demo/platform-usage.ts` — credit/usage selectors, date range, usage/credit/admin history, summary calculations
- `src/lib/demo/platform-analytics.ts` — platform analytics range, selectors, insights and rankings
- `src/lib/demo/platform-admin-data.ts` — credit helper functions, initial allocation seed events, extended credit event metadata
- `src/lib/demo/platform-admin-operations.ts` — shared `creditOperations.adjustCredits`, plan-change credit allocation event and balance recalculation
- `src/components/admin/AdminUI.tsx` — optional chart point drill-down links/tooltips and metric card title tooltip

Out of scope and not implemented in A3: Platform Intelligence, Outreach & Delivery Monitoring, AI & Automation Monitoring, Support Management, Announcements & Notifications, Security & Audit Logs, Platform Settings, Admin Account & Access. No unrelated customer functionality, product account categories, billing integration or Git mutation was added.

## Product account model

Clientol has two product account categories only:

1. **Platform Admin** — internal Clientol staff operating `/super-admin`.
2. **Platform User** — customers using Clientol to discover and acquire foreign clients.

Workspace membership roles remain internal workspace roles. Admin routes are separate from the customer dashboard and customer Analytics page. Both new routes are protected by existing `src/proxy.ts` Admin route protection and the `AdminShell` `isDemoMode && demoAccount?.isSuperAdmin` gate. Production access still requires backend RBAC and object-level checks; frontend visibility is not a security boundary.

## Credit data fields

`PlatformUserRecord` (shared `platformAdmin.users`):

- `creditsAllocated` — current applicable plan credit allocation (e.g. Trial 500 seeded, Starter 600, Growth 2,500, Scale 10,000). Plan changes in A2 update this value from the plan catalogue.
- `creditsConsumed` — lifetime tracked consumption snapshot. Seeded demo values are not recalculated by Admin credit adjustments.
- `creditsBalance` — customer-visible remaining balance, kept in sync with the calculation below.
- `creditLimit` — plan credit limit, aligned with `creditsAllocated`.
- `creditEvents` — credit ledger events (`PlatformCreditEvent`):
  - `type: "allocated"` — initial plan allocation seed event or plan-change allocation delta (`actor`, `reason`).
  - `type: "consumed"` — simulated usage deductions.
  - `type: "adjustment"` — explicit Admin credit adjustment (`amount` signed, `reason`, optional `actor` and Admin-only `note`).
- `usage` — lifetime activity counters per `PlatformUsageMetric`.
- `usageEvents` — dated activity events (`metric`, `amount`, `timestamp`).

Credit cycle, purchased-credit ledger, reversals/refunds and per-usage-event credit deductions are **not** present in the demo model.

## Credit balance calculations

Reusable helpers in `platform-admin-data.ts`:

- `getCreditAdjustmentTotal(user)` = sum of `creditEvents` where `type === "adjustment"`. Plan allocation events and usage deductions are excluded so Admin adjustments remain distinguishable.
- `getRemainingCredits(user)` = `max(0, creditsAllocated − creditsConsumed + getCreditAdjustmentTotal(user))`. The demo model does not support negative balances.
- `getUsagePercent(user)` = `creditsConsumed / creditsAllocated × 100` when allocation > 0. If allocation ≤ 0, returns `100` when consumption > 0 else `0` (zero-allocation safe; no division by zero).
- `getOutreachActivityCount(usage)` = `emailActivity + campaignsCreated`.
- `getUsageStatus(user)` — see below.

On Admin plan changes (A2 `subscriptionOperations.changePlan`), `creditsAllocated` and `creditLimit` update to the new plan catalogue allocation, `creditsBalance` is recalculated with `getRemainingCredits` (preserving explicit adjustments), and an `allocated` credit event records the allocation delta and reason. On Admin credit adjustments, only the adjustment event and resulting `creditsBalance` change; `creditsAllocated` and `creditsConsumed` are not rewritten.

A1 User Management's existing inline credit adjustment also adds an `adjustment` credit event and updates `creditsBalance`; because it is included in `getCreditAdjustmentTotal`, A1 and A3 remain consistent.

## Usage status definitions

Single usage status field per customer (`PlatformUsageStatus`), separate from workspace status and subscription status:

- `suspended` — workspace operational status is `suspended` (precedence over credit status).
- `restricted` — workspace operational status is `restricted` (precedence over credit status).
- `limit_reached` — remaining credits ≤ 0 or usage percentage ≥ 100%.
- `approaching_limit` — usage percentage ≥ 80% and remaining credits > 0.
- `normal` — otherwise.

Workspace status continues to be derived from account status/restriction (`getWorkspaceStatus`); subscription status remains `free_trial | active | past_due | cancelled | expired`.

## Usage categories and tracking limitations

The shared usage model tracks eight activity counters:

- Prospect discovery: `prospectSearches`, `organisationsDiscovered`
- Contact discovery: `contactsDiscovered`
- Lead management: `leadsCreated`
- Outreach: `campaignsCreated`, `emailActivity`
- Automation: `automationExecutions`
- AI usage: `aiRequests`

Limitations documented in the UI and this handover:

- Usage events are seeded as three dated activity events per metric per customer (roughly 2, 12 and 46 days before seed time). They record **activity counts**, not credits consumed per event, and do not include feature record references. Per-event credit deductions and references are shown as unavailable.
- Credit deductions are stored separately in `creditEvents`; credit history shows initial allocation, plan allocation changes, Admin adjustments and simulated usage deductions. Reversals/refunds are not supported.
- **Total Credits Purchased** is not supported; the UI shows `Not tracked` rather than inventing purchase transactions.
- **Current credit cycle** and **Reset Usage** are not supported; there is no cycle boundary or reset model. Usage and credit history are never deleted, and no Reset Usage mutation is implemented.
- Seeded demo workspace records (leads, campaigns, recipients, conversations, classifications, opportunities) are dated Jan–Mar 2026. Platform demo events (registrations, usage, credits, payments) are generated relative to demo seed time. Default Analytics range is Last 12 months so both sets are normally visible; narrower ranges can legitimately show zero demo workspace records and display an empty state.
- Outreach delivery receipts and bounce receipts are not stored; SMTP `accepted` is shown only as a demo technical status, not verified delivery. Replies/classifications are simulated demo records, not real customer responses.
- Opportunity estimated values are not presented as Clientol SaaS revenue.
- Trial-to-paid conversion is not measurable because no trial conversion event history is stored; the insight is labelled unavailable.

## Credit adjustment behaviour (Admin only)

UI: `UsageManagement` row `Adjust` or drawer `Adjust credits`; shared operation `creditOperations.adjustCredits` in `platform-admin-operations.ts`.

- Adjustment type: Add or Deduct.
- Amount: required positive whole number.
- Reason: required.
- Optional internal note: stored on the credit event and Admin audit reason; never rendered in the customer app.
- Confirmation dialog explains the exact effect: updates shared demo credit balance and customer-visible credit indicators; does **not** change subscription plan, pricing, billing status, or workspace suspension.
- Validation: rejects non-finite, non-integer, zero/negative amounts; rejects deduction greater than current remaining balance; rejects empty reason; rejects missing customer record. `creditsBalance` is recalculated from allocation − consumption + all adjustments and clamped at zero.
- On success:
  - adds a signed `adjustment` event to `creditEvents` with reason, actor, timestamp and optional note;
  - updates `creditsBalance`;
  - appends an `auditEvents` entry (`kind: "credit"`, `status: "adjust_credits"`, reason/note, actor, timestamp);
  - appends a customer `activity` entry (`Admin action: Adjust Credits`);
  - shows a success toast with new remaining balance.
- Suspended/restricted workspaces remain suspended/restricted; adding credits never makes them operational.
- Admin credit adjustment does not silently change plan pricing or subscription billing status.

## Customer-side effects

Customer surfaces read the same shared demo store (`useCurrentPlatformUser()`), so credit adjustments are visible without a second dataset:

- Dashboard header credit indicator (`DashboardHeader.tsx` reads `platformUser.creditsBalance`).
- Settings / Billing `Subscription & Credit Allocation` (`src/app/settings/page.tsx` reads `creditsBalance` and `creditsAllocated`).
- Customer Analytics credit summary (`src/app/analytics/page.tsx` reads `creditsBalance` and `creditsAllocated`).
- Any other existing feature-level credit display that reads the shared `PlatformUserRecord` credit fields.

Plan changes made in A2 continue to update the customer plan, `creditsAllocated` and `creditsBalance`, and A3 Usage/Analytics reflect those changes immediately.

Existing customer credit entitlement enforcement: the demo application displays zero/remaining credits but does not implement credit-based feature blocking. No new customer-facing restriction was invented; production credit gating depends on backend entitlement enforcement (documented below).

## Platform Analytics metrics and definitions

All analytics are computed in `src/lib/demo/platform-analytics.ts` from the shared store (`DemoStoreState`) via pure selectors. No hardcoded analytics numbers exist on the page. Date-range selectors drive metrics, charts, tables and insights.

### Growth overview

- **Total registered Platform Users** — count of shared `platformAdmin.users` (12 demo records).
- **New registrations** — users whose `registrationDate` falls in the selected range.
- **Active Platform Users** — `accountStatus === "active"`.
- **Active workspaces** — derived workspace operational status `active` (`getWorkspaceStatus`).
- **Trial subscriptions** — `subscriptionStatus === "free_trial"`.
- **Paying customers** — `subscriptionStatus === "active"`, plan ≠ Trial, account not suspended.
- **Suspended accounts** — `accountStatus === "suspended"`.
- **Customer growth rate** — percent change in new registrations vs the immediately preceding equal-length period; `No baseline` when prior period is 0.
- Charts: user registrations per bucket; active users at bucket end (existing `computeDashboardMetrics` history logic); cumulative workspaces created by bucket end; paid/past-due non-trial subscriptions by bucket end.

### Prospect discovery analytics

Source: shared platform usage counters (`usageEvents` in range).

- Total prospect searches = sum `prospectSearches`.
- Organisations discovered = sum `organisationsDiscovered` (demo activity count, not verified prospects).
- Contacts discovered = sum `contactsDiscovered`.
- Discovery activity over time = searches + organisations + contacts per bucket.
- Prospect discovery trend = `prospectSearches` per bucket.
- Countries represented = customer countries with discovery activity in range (explicitly labelled customer country, not prospect country).
- Top discovery activity by customer = ranked from period discovery activity.

### Lead management analytics

- **Platform-wide leads created** = sum `usageEvents.leadsCreated` in range; platform lead trend and top users/rankings use the same counters.
- **Demo workspace lead status records** = seeded `store.leads` filtered by `created_at` in range; uses existing lead statuses (`new`, `researching`, `qualified`, `unqualified`, `contacted`, `engaged`, `converted`, `archived`) and existing `qualification_status`.
  - New leads = status `new`.
  - Qualified = `qualification_status === "qualified"`.
  - Unqualified = `qualification_status === "unqualified"`.
  - Qualified share = qualified / seeded leads in period (only when denominator > 0).
  - Converted share = status `converted` / seeded leads in period (only when denominator > 0).
  - Leads by status = existing lead status counts; no new funnel invented.
  - Lead creation trend = seeded leads created per bucket.
- Empty state and scope note explain that platform-wide lead status history is not stored; only seeded demo workspace records have statuses and dates Jan–Mar 2026.

### Outreach analytics

Platform-wide counters (shared `usageEvents` in range):

- Campaigns created = sum `campaignsCreated`.
- Email activity = sum `emailActivity` (simulated).
- Automation executions = sum `automationExecutions` (simulated).
- Outreach activity trend = `emailActivity + campaignsCreated` per bucket.

Demo workspace records (shared seeded demo store, labelled simulated demo activity):

- Campaigns created = seeded campaigns with `created_at` in range.
- Campaigns executed = seeded campaigns whose approval/execution date (`approved_at`, or `updated_at` for active/paused/completed) falls in range.
- Emails sent = seeded recipients with status `sent`, `replied` or `opted_out` and `updated_at` in range.
- Emails delivered = **Not tracked** (no delivery receipts); SMTP `accepted` count is shown as a technical demo hint only, not delivery.
- Bounces = **Not tracked** (no bounce receipts); failed recipient records shown separately.
- Replies = seeded conversations with `last_inbound_at` in range (simulated demo replies).
- Positive replies = seeded classifications `positive_interest` in range.
- Negative replies = seeded classifications `negative_response`, `unsubscribe` or `complaint` in range.
- Reply rate = replies ÷ demo emails sent, only when emails sent > 0; otherwise `Not available`. Labelled simulated demo records.
- Campaign status distribution = seeded campaigns created in range.
- Demo emails sent trend = sent/replied/opted-out recipients by `updated_at` per bucket.

### Opportunity analytics

Source: existing seeded `store.opportunities` filtered by `created_at` in range; existing statuses (`open`, `qualified`, `won`, `lost`, `disqualified`).

- Total = filtered opportunity count.
- Open = status `open` or `qualified`.
- Won = status `won`.
- Lost = status `lost` or `disqualified`.
- Closed = won + lost.
- Won share of closed demo opportunities = won ÷ closed when closed > 0, else `Not available`.
- Status distribution, creation trend per bucket and top workspace ranking use the same records.
- No customer opportunity monetary value is presented as Clientol revenue.

### Subscription & revenue analytics

Reuses Batch A2 shared subscription records (`platformAdmin.users`):

- Total, active, trial, past due, cancelled, expired = counts by `subscriptionStatus`.
- **MRR (Simulated)** = sum of monthly plan prices (`getMonthlyPriceUsd`) for subscriptions with `subscriptionStatus === "active"` and plan ≠ Trial. Annual billing is normalized to its monthly equivalent (annual price is monthly × 12 in the demo catalogue). Trial, past-due, cancelled and expired subscriptions are excluded.
- **ARR (Simulated)** = MRR × 12.
- New subscription records = `paymentHistory` events `type === "payment"` in range.
- Renewals = `paymentHistory` events `type === "renewal"` in range.
- Cancellations = `paymentHistory` events `type === "cancellation"` in range.
- Failed payment records = `paymentHistory` events `type === "failed_payment"` in range.
- Subscription status distribution = counts by status.
- MRR/ARR are plan-price run-rate simulations, not money collected. Payment records are simulated; no provider webhook/invoice reconciliation exists.

### Credit & usage analytics

Reuses A3 shared credit/usage model:

- Credits allocated = sum `creditsAllocated`.
- Credits consumed = sum `creditsConsumed` (lifetime tracked snapshot).
- Credits remaining = sum `getRemainingCredits` (allocated − consumed + explicit adjustments).
- Credits consumed in period = sum of `creditEvents` type `consumed` in range.
- Approaching limit = count with usage status `approaching_limit`.
- Exhausted credits = count with remaining ≤ 0 or usage percentage ≥ 100%.
- Usage by feature = sum of `usageEvents` per metric in range (activity counts, not credits).
- Credit consumption trend = simulated consumed credit events per bucket.
- Highest usage customers = ranked by period credit consumption then period activity; shows period activity, period credits, usage % and links.
- Customers approaching/at credit limit = list with usage status and links.

### Platform performance insights

Derived only from available calculations; no AI-generated business conclusions:

- Customer registration growth (new vs prior period).
- Trial-to-paid conversion — `Not measurable` (no conversion event history).
- Subscription cancellations — current cancelled accounts and cancellation records in range plus past-due count.
- Customers with high usage — approaching + exhausted credit counts.
- Low platform engagement — customers with zero recorded usage events in selected period.
- Outreach adoption — customers with lifetime `campaignsCreated > 0` ÷ total customers.
- Automation adoption — customers with lifetime `automationExecutions > 0` ÷ total customers.
- Features with highest usage — top two usage metrics by period activity.

### Rankings

Ranked only where comparable values exist; each row links to Workspace Management, Credit & Usage detail and/or User Management:

- Most active workspaces — period activity total (all usage counters).
- Highest prospect discovery activity — searches + organisations + contacts.
- Highest lead creation — period `leadsCreated` usage counter.
- Highest outreach activity — email activity + campaigns created.
- Highest credit consumption — period credit consumption events.
- Highest opportunity creation — seeded demo workspace opportunity records in period only; platform-wide opportunity counters are not stored, and an empty state documents this limitation.

## Date-range calculations

- **Analytics**: options Last 7 days, Last 30 days, Last 90 days, Last 12 months (default) and Custom range. `to` is end-of-day for the client date; `from` is start-of-day `(days − 1)` earlier for preset ranges; previous period is the immediately preceding equal-length window. Buckets: 7 buckets for ≤7 days, 5 buckets for ≤35 days, 12 buckets otherwise (month labels for >180 days). All range-dependent metrics, charts, tables and insights recompute via `useMemo`; custom range uses inclusive from/to dates with safe fallback if reversed or empty.
- **Usage**: options Last 7 days, Last 30 days (default), Last 90 days and Custom range. Activity summary cards and table activity columns use `usageEvents` in range; table rows are filtered to customers with usage activity in range; credit snapshot columns and credit summary remain current values. `Clear filters` resets URL query state (Usage to default 30 days, Analytics to default 12 months).
- Client time is read via `useAdminClientNow()` (`useSyncExternalStore` snapshot) to keep render calculations pure; Refresh reloads the shared store and shows a timestamp.

## Simulated vs real data distinctions

- **Simulated/demo**: all credits, usage events, credit adjustments, subscriptions, payments, MRR/ARR, replies/classifications, SMTP acceptance, campaign/opportunity/lead records, insights and rankings.
- **Not real**: no payment collection, invoices, refunds, delivery confirmation, bounce telemetry, email sending, AI inference, backend telemetry or production customer responses.
- **UI labelling**: `Demo records`, `Demo / simulated data`, `Simulated`, `Not tracked`, empty-state notes, scope notes and chart/tooltip descriptions identify simulated metrics and limitations.
- **Internal-only**: Admin audit events, internal notes (credit adjustment notes, subscription/workspace notes) and one customer's private usage details are rendered only in Admin drawers; customer-facing screens only receive their own credit fields.

## Implemented frontend/demo vs existing backend vs backend still required

**Frontend/demo implemented**

- `/super-admin/usage`: shared-state table, filters, URL query state, date range, summary metrics, detail drawer (overview, usage breakdown, usage history, credit history, admin activity), Adjust Credits add/deduct with validation/confirmation/feedback, CSV export, links to User/Workspace/Subscription Management.
- `/super-admin/analytics`: shared-state analytics across growth, discovery, leads, outreach, opportunities, subscriptions/revenue, credits/usage, derived insights and rankings; date range; refresh; CSV report export; clickable metric cards and chart points; clear filters; cross-page links.
- Shared credit operations, initial allocation seed events, plan-change credit allocation events, balance helpers and reusable selectors.

**Existing backend capabilities relied on**: none for A3. The repository is frontend-only for these Admin pages.

**Backend work still required**

- Authoritative credit ledger with allocation cycles, purchases, consumption events linked to features/records, reversals/refunds and atomic balance enforcement.
- Server-side credit gating/entitlements for customer features when credits reach zero; currently no customer feature-blocking behaviour exists to mirror.
- Platform-wide usage, lead status, outreach delivery/bounce, opportunity and analytics event warehouse/API; currently seeded demo records only cover a demo workspace for status/reply/opportunity analytics.
- Billing provider integration for real payments, invoices, renewals, cancellations, refunds, proration, taxes and webhooks.
- Immutable audit log, server-side RBAC and object-level authorisation.

## Required backend data and API endpoints

Suggested endpoints (to be designed against the real backend):

- `GET /admin/usage` with server-side search/filter/sort/pagination/date range
- `GET /admin/usage/:workspaceId` (credit summary, usage breakdown, usage history, credit history, admin activity)
- `POST /admin/usage/:workspaceId/credit-adjustments` (add/deduct, amount, reason, internal note, idempotency key)
- `GET /admin/usage/:workspaceId/credit-history` and `/usage-history`
- `POST /admin/usage/:workspaceId/reset-cycle` only if a real credit cycle model exists
- `GET /admin/analytics?from=&to=` for growth, discovery, lead, outreach, opportunity, subscription/revenue and credit aggregates
- `GET /admin/analytics/rankings?from=&to=&metric=` (or embedded aggregates)
- `GET /admin/analytics/export?from=&to=` if server-side report generation is desired
- `GET /admin/plans` for plan catalogue/allocation entitlements (existing A2 requirement)

Permissions:

- Trusted Clerk session/service identity with server-verified platform-admin claim.
- Distinct permissions for usage read, credit adjust, analytics read and export.
- Object-level checks; Platform Users must never access Admin endpoints; frontend visibility/demo cookies are not production security.
- Internal notes/audit fields restricted to Admin roles.

## Required audit and permissions

Every Admin credit adjustment and related usage intervention must be recorded server-side with:

- administrator identity, action (`adjust_credits`), target workspace/customer, adjustment type, amount, reason, optional internal note, timestamp, request ID, before/after balance, and idempotency key.
- Plan-change allocation changes, credit consumption, cycle resets (if ever supported), and exports of customer usage/analytics data.
- Immutable audit retention; internal notes excluded from customer APIs and customer-facing screens.

## Checks performed

- Focused ESLint on changed files.
- Focused TypeScript check limited to changed files and their imports.
- Focused browser verification of both routes, Admin-only access, date-range response, credit add/deduct validation, shared-state persistence, customer credit display reflection, plan-change credit consistency and reset. See the completion report for exact results.
