# Platform Admin Batch A4 — Platform Intelligence + Outreach & Delivery Monitoring

Status: **frontend demo implemented**. No backend, live data-provider connector, real SMTP/IMAP connection, email delivery, bounce/complaint ingestion, provider credential or production operational telemetry is connected. All source records, statuses, campaigns, sender states, operational events and Admin mutations are simulated from the shared browser-session demo store.

## Scope

Implemented Admin routes:

- `/super-admin/data-sources` — Platform Intelligence (`src/components/admin/PlatformIntelligence.tsx`)
- `/super-admin/outreach` — Outreach & Delivery Monitoring (`src/components/admin/PlatformOutreach.tsx`)

Supporting shared logic:

- `src/lib/demo/platform-a4-data.ts` — A4 Admin types, source directory seed, operational-event seed, audit event types
- `src/lib/demo/platform-a4-operations.ts` — shared source/campaign/sender/operational-event Admin operations
- `src/lib/demo/platform-intelligence.ts` — source summary/activity selectors
- `src/lib/demo/platform-outreach.ts` — campaign/sender/operational-event monitoring selectors and delivery definitions
- `src/lib/demo/platform-admin-data.ts` — A4 fields added to `PlatformAdminState`
- `src/lib/demo/demo-api.ts` — A4 admin-state migration merge and customer-side simulated execution guards
- `src/app/super-admin/data-sources/page.tsx` and `src/app/super-admin/outreach/page.tsx` — Suspense page wrappers replacing legacy static demo pages

Out of scope and not implemented in A4: AI & Automation Monitoring, Support Management, Announcements & Notifications, Security & Audit Logs, Platform Settings, Admin Account & Access. No existing Admin page was redesigned, no product account category was added, no real provider/credential/email integration was created and no Git mutation was performed.

## Product account model

Clientol has two product account categories only:

1. **Platform Admin** — internal Clientol staff operating `/super-admin`.
2. **Platform User** — customers using Clientol to discover and acquire foreign clients.

Both A4 routes remain internal Admin routes protected by existing `src/proxy.ts` `/super-admin(.*)` protection and the `AdminShell` `isDemoMode && demoAccount?.isSuperAdmin` gate. Frontend visibility is not production security; backend RBAC/object-level authorisation is still required.

## Platform Intelligence

### Source records and categories

`PlatformDataSourceRecord` (shared `platformAdmin.dataSources`):

- `id`, `name`, `provider`, `category`, `sourceType` (existing `SourceType`: `official_api`, `licensed_provider`, `approved_public_directory`, `customer_integration`, `customer_import`, `manual`, `other`)
- `description`, `informationSupplied[]`, `coverageCountries[]`
- `integrationStatus`: `connected`, `simulated`, `not_connected`, `configuration_required`, `error`
- `baseOperationalStatus`: `operational`, `degraded`, `unavailable`, `not_connected`, `simulated`; `enabled` flag derives `disabled` operational status via `getSourceOperationalStatus`
- `capabilities[]`, `authenticationState` (non-secret description only; never credentials)
- `lastConnectionCheckAt` (unavailable in demo; no live health check), `recordsRetrieved`, `requestCount`, `failedRequests`
- `lastSuccessAt`, `lastErrorAt`, `lastError`, `lastUpdatedAt`
- `provenanceKind` (existing `ProvenanceKind`), `confidence`, `duplicateIndicators[]`, `qualityWarnings[]`, `restrictions[]`
- `recordsHref` (existing protected discovery/contact view), Admin-only `notes[]`, `activity[]`

Categories: Business registries, Company intelligence, Contact discovery, Email verification, Website & company information, Geographic & industry information, Customer-provided data, Other. Empty categories remain selectable and show the empty state; no source is fabricated to fill a category.

Seeded demo directory (evidence-aligned with existing repo/demo data and backend docs):

- **UK Companies House API** — Business registries, `official_api`; seeded demo observations exist (`src-companies-house`); integration/operational status `simulated`; warnings note demo observations only, no live API, and pending legal/commercial approval per backend docs.
- **EuroB2B Licensed Intelligence** — Company intelligence, `licensed_provider`; seeded demo observations exist (`src-licensed-b2b`); status `simulated`; licence/entitlement unverified; contact discovery is not email verification or outreach consent.
- **US Corporate Filings Feed** — Business registries, `approved_public_directory`; legacy Admin demo record; integration `not_connected`, operational `degraded`; simulated rate-limit warning; no live connection.
- **GLEIF LEI Records** — Business registries, `official_api`; backend docs describe approved/enabled GLEIF connector; not connected in frontend demo (`not_connected`); no contacts/emails/buying intent; CC0/rate-limit notes from docs.
- **People Data Labs (PDL)** — Contact discovery, `licensed_provider`; backend docs describe implemented PDL connector pending commercial/legal approval; not connected in frontend demo (`not_connected`); API key must remain server-side in production.
- **US SEC EDGAR** — Business registries, `official_api`; backend docs mark pending review; not connected in frontend demo (`not_connected`).
- **Customer File Import** — Customer-provided data, `customer_import`; `simulated`; customer-supplied records still require verification; no upload integration connected.
- **Manual Entry** — Customer-provided data, `manual`; `simulated`; manual data still requires verification; no provider verification implied.

No live provider is marked **Operational** merely because demo data exists: seeded healthy feeds are **Simulated**, documented-but-unconnected providers are **Not connected**, and the legacy degraded feed is **Degraded**. **Unavailable** is supported by the model/filter and currently has 0 seeded records. **Disabled** is derived when an Admin disables a source.

### Status definitions

Integration status:

- `connected` — live provider connection (none in this frontend demo)
- `simulated` — seeded demo configuration/observations; no live provider
- `not_connected` — no connection configured in this frontend demo
- `configuration_required` — credentials/approval/configuration needed
- `error` — connection error

Operational status:

- `operational` — live healthy provider (none in demo)
- `degraded` — degraded/warning state (simulated legacy US feed)
- `unavailable` — provider unavailable
- `not_connected` — documented/pending provider with no live connection
- `simulated` — seeded demo feed/customer-provided source
- `disabled` — Admin-disabled demo configuration (`enabled === false`), derived rather than overwriting the base status

### Governance and quality

- Provenance (`external`, `customer_provided`, `manual`, `other`), confidence (`high`, `medium`, `low`, `unknown`), duplicate indicators (none recorded in demo data where empty), quality warnings and restrictions/usage rules are shown in the details drawer and included in source exports.
- The UI explicitly states: retrieval does not imply accuracy; contact discovery is not email verification; email verification is not permission to send outreach; no compliance certifications or provider agreements are fabricated.
- Credentials/secrets are never stored or displayed. Authentication state is a non-secret description only.

### Source controls and filters

- Header: title, description, search by source name/provider, Refresh, Add Source, Export; category/status filters in filter panel.
- Filters: category, integration status, operational status, source type; sort by name, last successful retrieval, records retrieved, request volume, failed requests; pagination (6 per page); Clear filters; empty state; URL query state (`search`, `category`, `integration`, `status`, `type`, `sort`, `page`, `source`).
- Summary metrics: Total, Operational, Degraded, Unavailable, Not Connected, Simulated, Disabled, Total Records Retrieved, Failed Source Requests. Metric cards link to matching status filters.
- Drawer tabs: Overview (Source Overview, Integration Information, Data Information, Quality and Governance, Recent Activity), Activity (Activity and Errors + Admin audit history), Internal Notes (Admin-only).
- CSV export: filtered directory export and selected-source export; excludes internal notes.

### Source Admin actions and effects

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| View Source | Opens details drawer; no data change. | None |
| Add Source | Creates a demo directory record with integration/operational status `Not connected`, warning "Demo configuration only — no live provider integration or credentials configured", and Admin audit entry. Never establishes a real integration. | None |
| Enable Source | Confirmation; sets `enabled=true`, restores base operational status, adds activity + audit entry. No live connection/credential/health check is created. | Source is eligible again for demo source selection where supported. |
| Disable Source | Requires reason + optional internal note + confirmation; sets `enabled=false` (derived operational status `Disabled`), adds activity + audit. Does not delete observations/provenance. | No customer workflow change today because customer discovery does not implement source-level selection; existing observations/provenance remain. Documented backend dependency. |
| Refresh Source Status | Reloads shared demo state and records a demo status-refresh activity/audit entry; explicitly performs no live network health check. | None |
| Edit Configuration | Confirmation dialog edits non-secret fields only: description, information supplied, coverage, restrictions/usage rules. Provider, source type, integration status and credentials are not editable. | None |
| View Source Records | Opens existing protected discovery/contact view (`/people-discovery` or `/contact-intelligence`) where appropriate; no dedicated Admin source-records route exists in demo. | None |
| Add Internal Note | Admin-only note with author/timestamp; never rendered in customer app or directory export. | None |
| View Source Activity | Activity tab shows simulated retrieval/error/admin/configuration events and Admin audit entries. | None |
| Export Source Information | Exports filtered directory or selected source CSV. | None |

### Customer-side source dependency

The current frontend discovery/contact modules use seeded observations for provenance display but do **not** implement source-level selection or a live discovery request. Disabling a source therefore updates Admin demo configuration and preserves historical records/provenance; it does not alter customer discovery results. Production source selection must call a backend discovery source registry and enforce operational/source governance server-side.

## Outreach & Delivery Monitoring

### Monitoring fields and definitions

Campaign monitoring derives from shared `state.campaigns`, `state.campaignRecipients`, `state.conversations`, `state.replyClassifications`, `state.senderAccounts` and `platformAdmin.operationalEvents`:

- Campaign: name, ID, customer/workspace, owner, sender account, campaign status (existing `CampaignStatus` values), recipients, attempted sends, SMTP accepted, confirmed deliveries, bounces, replies retrieved, failed operations, created date, last activity.
- **Attempted sends** = demo recipients with status `sent`, `replied`, `opted_out` or `failed` (simulated attempts).
- **SMTP accepted** = demo recipients with status `sent`, `replied` or `opted_out` (simulated SMTP acceptance; not confirmed delivery).
- **Confirmed deliveries** = **Not tracked** (no inbox delivery receipts in demo model).
- **Bounces** = **Not tracked** (no bounce receipts in demo model).
- **Failed sending operations** = failed recipient records + simulated operational events of type `send_failure`, `authentication_error`, `campaign_execution` or `delivery_failure` in range.
- **Replies retrieved** = demo conversations linked to the campaign with `last_inbound_at` set (simulated demo replies).
- **Positive / negative replies** = demo reply classifications (`positive_interest`; `negative_response`/`unsubscribe`/`complaint`).
- **Failed campaigns** = **Not tracked** because existing `CampaignStatus` has no failed value; failed operations are reported separately.
- **Last activity** = latest timestamp across campaign, recipients, linked conversations and linked operational events.

### Delivery state definitions

- **Attempted** — simulated recipient send attempt recorded in demo state.
- **SMTP accepted** — simulated acceptance (`sent`/`replied`/`opted_out` recipient status); not proof of inbox delivery.
- **Confirmed delivered** — not tracked in demo model; never fabricated.
- **Bounced** — not tracked in demo model; no bounce receipt ingestion exists.
- **Failed** — demo recipient status `failed` and/or linked simulated failure event.
- **Replies retrieved** — simulated conversations with inbound reply timestamps; replies are not real customer responses.

### Reply retrieval and conversation privacy

- Campaign drawer Reply Activity shows conversation reference, subject, conversation status, last inbound timestamp and classification summaries. Message bodies are not displayed in the Admin drawer.
- No dedicated Admin conversation route exists; the Admin page does **not** link to the customer `/conversations` module. Production would require a dedicated backend-authorised Admin read model if conversation detail is required.
- Reply retrieval failures are represented by simulated `reply_retrieval` operational events; no real IMAP retrieval occurs.

### Campaign monitoring UI and controls

- Header: title, description, demo/simulated labels, date range (`Last 7/30/90 days`, `Last 12 months` default, custom), search, Refresh, Export.
- Summary metrics: Total Campaigns, Active, Completed, Paused, Failed (`Not tracked`), Total Emails Sent (attempted), SMTP Accepted, Delivery Confirmations (`Not tracked`), Bounced Emails (`Not tracked`), Replies Retrieved, Failed Sending Operations, Open Operational Events.
- Tabs: Campaigns, Sender accounts, Operational events (`view` URL param).
- Campaign filters: search by campaign name/ID/customer/workspace/owner/sender; campaign status; customer/workspace; sender account; delivery/operation filter (failed/open events, replies, no sends); sort by created/activity/attempted/replies; pagination (6 per page); Clear filters; empty state; URL query state (`search`, `status`, `workspace`, `senderFilter`, `operation`, `sort`, `page`, `range`, `from`, `to`, `campaign`, `senderDrawer`, `event`).
- Campaign detail drawer: Overview (Campaign Overview, Sending Activity, Delivery Information, Reply Activity, Sender Information), Execution history (lifecycle timestamps, linked operational events, Admin intervention audit), Internal notes (Admin-only).
- Campaign actions: View; Pause (active/scheduled only; reason + optional note + confirmation); Resume (paused only; confirmation); Stop/Cancel (not cancelled/completed; reason + optional note + confirmation); View Customer; View Workspace; View Sender Account; Add Internal Note; Export Campaign Activity (CSV of campaign summary, recipients, reply references/classifications, operational events and audit excluding internal notes).
- All campaign Admin mutations append `platformAdmin.auditLog` entries (`kind: "campaign"`), set status/paused/cancelled timestamps and preserve recipients, messages and conversations.

### Customer-side campaign effects

- `demo-api.ts` `execution/process` now rejects simulated processing with `campaign_paused`, `campaign_cancelled` or `campaign_completed` when Admin (or customer) state has those statuses, and with `sender_disabled` when the assigned sender account is suspended/disabled.
- Pausing/cancelling a campaign changes the shared campaign status displayed in the customer Outreach view; resuming restores active status where valid.
- No message content or historical recipient records are deleted or rewritten.

### Sender account monitoring

Sender rows derive from existing `SenderAccount` (`state.senderAccounts`) plus Admin review flags/notes/audit:

- Fields: sender account name, customer/workspace, owner, from email, provider (`SMTP` + host/port), connection status (`connected`, `failed`, `untested`, `pending_configuration`), account status (`active`/`suspended`), identity verification (`not_verified`), auth/security mode, credential state (stored yes/no only — no secret), last tested, last successful connection, last failure category/message (safe), last send activity, failed send count, open operational event count, operational status, review flag.
- Operational status mapping (`getSenderOperationalStatus`): suspended account → `disabled`; connected connection → `connected`; failed authentication → `authentication_required`; other failed connection → `degraded`; untested/pending → `not_connected`. Every sender row is labelled a simulated demo record; no live connection is claimed.
- Never displayed: SMTP passwords, app passwords, OAuth tokens, API keys, credential key IDs or secret connection configuration.
- Sender drawer tabs: Overview (Sender Overview, Connection and Configuration, Sending Activity and Review), Activity (operational events + Admin audit), Internal notes (Admin-only).
- Sender actions: View; Disable Sender (reason + optional note + confirmation; sets `account_status: "suspended"` in shared demo state; audit); Enable Sender (confirmation; sets `account_status: "active"`; does not claim connectivity or identity verification); Mark for Review (reason + confirmation; sets Admin-only `senderReviews` flag); Clear review flag; View Sender Activity; Add Internal Note. All mutations append audit entries; no real provider account is disconnected.

### Customer-side sender effects

- Customer Settings → Sender accounts reads `state.senderAccounts` and displays the `suspended` account status badge after Admin disable.
- `demo-api.ts` simulated execution guard blocks campaign processing when the assigned sender is suspended/disabled.
- No credentials or secret fields are exposed to Admin or customer UI beyond existing non-secret `has_credentials` state.

### Operational and delivery failure events

`PlatformOperationalEvent` (shared `platformAdmin.operationalEvents`) is a clearly labelled **simulated demo event model** because no backend operational telemetry exists. Fields: `id`, `type`, `severity` (`critical`/`high`/`medium`/`low`), `status` (`open`/`reviewed`), `timestamp`, `workspaceId`, optional `campaignId`/`senderAccountId`, `summary`, `safeError`, Admin-only `notes[]`, `reviewedAt`, `reviewedBy`.

Event types: `send_failure`, `authentication_error`, `sender_connection`, `campaign_execution`, `reply_retrieval`, `rate_limit`, `delivery_failure`.

Seeded simulated events: sender warmup warning, campaign execution blocked awaiting approval, reply retrieval timeout, enrichment rate-limit backoff, and a sender connection failure for Beacon Growth Partners. Events are labelled simulated; no fake recovery operation exists.

Operational events tab:

- Filters: search, event status, severity; date range; empty state; URL query state (`search`, `eventStatus`, `eventSeverity`, `range`, `from`, `to`, `view`).
- Table fields: event type, customer/workspace, campaign/sender reference, severity, status, timestamp, safe error summary, actions.
- Event drawer: full event details, related Customer/Workspace/Campaign/Sender links, Mark reviewed (open only; confirmation not required but state-changing audit; explicitly does not repair real infrastructure), Admin-only internal note form/list, Admin audit.
- No fake reconnect/retry/repair actions are shown.

### Sender/operational event limitations

- No live provider health checks, SMTP/IMAP connectivity tests, delivery receipts, bounce/complaint mailbox ingestion, rate-limit telemetry or automatic recovery exist in this frontend demo.
- Seeded demo campaigns/recipients/conversations are dated Feb–Mar 2026; narrower date ranges may show empty campaign/event tables with explanatory empty states. Default range is Last 12 months.
- Only the seeded demo workspace has a sender account/campaigns; platform-wide provider telemetry would require backend aggregation.

## Shared demo-state changes

`PlatformAdminState` now additionally contains:

- `dataSources: PlatformDataSourceRecord[]` — seeded with 8 evidence-aligned demo sources
- `operationalEvents: PlatformOperationalEvent[]` — seeded with 5 clearly labelled simulated events
- `auditLog: PlatformAdminAuditEvent[]` — Admin-only A4 action audit (`source`, `campaign`, `sender`, `operational_event`)
- `campaignNotes: Record<string, PlatformAdminNote[]>`
- `senderNotes: Record<string, PlatformAdminNote[]>`
- `senderReviews: Record<string, PlatformSenderReview>`

`demo-api.ts` load migration merges these A4 defaults into existing A2/A3 browser-session state without discarding existing user/subscription/credit changes. Campaigns, recipients, messages, conversations, classifications, sender accounts and source observations remain the existing shared records — no duplicate campaign/sender/source dataset was created. All A4 mutations use `mutateDemoState` and notify the shared store so Admin and customer views stay consistent.

## Implemented frontend/demo vs existing backend capabilities vs backend still required

**Implemented frontend/demo**

- Both Admin routes, shared-state source directory/governance/drawers/filters/export, source demo configuration actions, campaign/sender/event monitoring, campaign pause/resume/cancel, sender disable/enable/review, event review/notes, internal notes, audit entries and simulated execution guards.
- Existing customer screens reflect shared sender/campaign state where already implemented (sender status badge, customer Outreach statuses, demo-api execution guard).

**Existing backend capabilities referenced by docs (not connected to this frontend demo)**

- Backend discovery source registry/connector contracts (`docs/prospect-discovery.md`), approved GLEIF connector, pending sources (UK Companies House, US SEC EDGAR, etc.).
- Backend PDL people-discovery connector pending commercial/legal approval (`docs/people-discovery.md`).
- Backend sender-account SMTP configuration/encryption/connection testing (`docs/sender-accounts.md`) and campaign delivery engine with mock/fake SMTP only (`docs/email-delivery.md`).
- None of these backend services is called by the A4 frontend pages; the repository's Vercel demo is frontend-only.

**Backend work still required**

- Real platform source registry/admin API, connector health checks, source governance/licence approvals, server-side credential/secret storage (env/secret manager, never returned), provider rate-limit/error telemetry and source-level discovery selection.
- Real provider connectors (e.g. GLEIF/PDL/others only after legal/commercial approval), server-side API keys/OAuth tokens, provider entitlement and data-retention controls.
- Platform-wide campaign/sender aggregation, real SMTP send/acceptance, delivery receipts, bounce/complaint ingestion, IMAP retrieval/threading, provider webhooks and operational failure telemetry.
- Server-side Admin RBAC/permissions, object-level authorisation, immutable audit log, safe error handling and credential redaction.

## Required backend endpoints and permissions (suggested)

- `GET /admin/data-sources`, `GET /admin/data-sources/:id`
- `POST /admin/data-sources` (demo/config only; production registration requires review)
- `PATCH /admin/data-sources/:id` (non-secret config fields)
- `POST /admin/data-sources/:id/enable`, `/disable`
- `POST /admin/data-sources/:id/refresh-status` (server-side health/status check)
- `POST /admin/data-sources/:id/notes`
- `GET /admin/outreach/campaigns`, `GET /admin/outreach/campaigns/:id`
- `POST /admin/outreach/campaigns/:id/pause`, `/resume`, `/cancel`
- `POST /admin/outreach/campaigns/:id/notes`
- `GET /admin/outreach/senders`, `POST /admin/outreach/senders/:id/disable`, `/enable`, `/review`, `/review/clear`, `/notes`
- `GET /admin/outreach/events`, `POST /admin/outreach/events/:id/review`, `/notes`
- `GET /admin/outreach/export` (optional server-side report export)

Permissions: trusted Clerk session with server-verified platform-admin claim; distinct permissions for source read/manage, source config, campaign read/pause/resume/cancel, sender read/manage, operational event read/review and internal notes. Object-level checks; Platform Users must never access Admin endpoints; secrets must be handled only server-side.

## Audit requirements

Every A4 Admin action records actor, timestamp, action, target source/campaign/sender/event, detail and reason/note where supplied (`platformAdmin.auditLog` in demo; immutable server audit log required in production). Required production audit events include source create/enable/disable/config/note/refresh, campaign pause/resume/cancel/note, sender disable/enable/review/note, operational event review/note and any export of sensitive operational data. Internal notes remain Admin-only and are excluded from customer APIs/screens and operational campaign export.

## Checks performed

- Focused ESLint on changed files.
- Focused TypeScript check limited to changed files and imports.
- Focused browser verification of both routes, Admin-only access, source disable/enable/add, campaign pause/resume/cancel, sender disable reflection, operational event review, no console errors, and Reset Demo. See completion report for exact results.
