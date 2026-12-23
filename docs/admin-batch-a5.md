# Platform Admin Batch A5 — AI & Automation Monitoring + Support & Customer Requests

Status: **frontend demo implemented**. No backend, live AI provider, production workflow execution, real email/notification delivery, SLA engine or external support desk is connected. All workflow/execution/AI-service/issue/support records and Admin mutations are simulated in the shared browser-session demo store.

## Scope

Implemented Admin routes:

- `/super-admin/automation` — AI & Automation Monitoring (`src/components/admin/AutomationMonitoring.tsx`)
- `/super-admin/support` — Support & Customer Requests (`src/components/admin/SupportManagement.tsx`)

Supporting shared logic:

- `src/lib/demo/platform-a5-data.ts` — A5 types, AI service definitions, operational issue seed, support request seed, support status/priority/category labels, Admin assignee list
- `src/lib/demo/platform-a5-operations.ts` — shared workflow, automation issue and support operations
- `src/lib/demo/platform-automation.ts` — workflow/execution/AI-service/issue selectors and overview/summary calculations
- `src/lib/demo/platform-support.ts` — support summary, ticket helpers and resolution-time formatting
- `src/lib/demo/platform-admin-data.ts` — A5 fields added to `PlatformAdminState`, support ticket seed sync to existing `PlatformUserRecord.supportTickets`
- `src/lib/demo/demo-api.ts` — A5 state migration merge and customer-side simulated workflow execution guards
- `src/lib/demo/demo-data.ts` — added simulated workflow execution history for the existing workflow (no duplicate workflow records)
- `src/app/help/page.tsx` — minimal customer Help & Support integration: demo request submission to shared support state and customer-visible ticket/reply list
- `src/app/super-admin/automation/page.tsx` and `src/app/super-admin/support/page.tsx` — Suspense page wrappers replacing legacy static/session demo pages

Out of scope and not implemented in A5: Announcements & Notifications, Security & Audit Logs as a standalone Admin page, Platform Settings, Admin Account & Access, other remaining Admin batches. No existing Admin page was redesigned, no product account category was added, no real AI provider/request, workflow execution, email or notification was created and no Git mutation was performed.

## Product account model

Clientol has two product account categories only:

1. **Platform Admin** — internal Clientol staff operating `/super-admin`.
2. **Platform User** — customers using Clientol to discover and acquire foreign clients.

Both A5 routes remain internal Admin routes protected by existing `src/proxy.ts` `/super-admin(.*)` protection and the `AdminShell` `isDemoMode && demoAccount?.isSuperAdmin` gate. Frontend visibility is not production security; backend RBAC/object-level authorisation is still required.

## AI & Automation Monitoring

### Monitoring data structures

Workflows and executions are read from the existing shared Automation Studio records — no duplicate workflow/execution dataset:

- `state.workflows: Workflow[]` — existing `WorkflowStatus` values (`draft`, `pending_approval`, `approved`, `active`, `paused`, `archived`), `trigger_type` (`manual`, `campaign_approved`, `prospect_qualified`), `trigger_config`, `config`, `revision`, `approved_revision`, `steps`, timestamps.
- `state.workflowExecutions[workflowId]: WorkflowExecution[]` — existing `WorkflowExecutionStatus` values (`pending`, `running`, `paused`, `needs_review`, `blocked`, `failed`, `completed`, `cancelled`), trigger payload, step executions (`WorkflowStepStatus`), failure reason, timestamps.
- Added simulated execution history for existing `wf-demo-001` (completed, failed, running, blocked, paused, plus original needs_review) so execution monitoring can be demonstrated without inventing a disconnected dataset. These are shared demo records and also visible in the customer Automation Studio execution history.
- `state.workflowPlans` / `state.predictions` / `state.replyClassifications` — used as AI/deterministic service telemetry sources where supported.
- `platformAdmin.users[].usageEvents` metric `aiRequests` — shared demo AI request activity counters (simulated; not live provider telemetry).
- `platformAdmin.users[].creditEvents` — all-feature simulated credit consumption events (not split by AI/automation).
- `platformAdmin.automationIssues` — simulated automation/AI operational issues (A5 state).
- `platformAdmin.workflowNotes` — Admin-only notes keyed by workflow ID.
- `platformAdmin.auditLog` — Admin audit entries with `kind: "workflow" | "automation_issue"` for A5 actions.

### Workflow and execution monitoring fields

Workflow table row: workflow name, ID, customer/workspace, owner (workspace owner from shared user/workspace context), workflow status, trigger type, execution count, successful executions (`completed`), failed executions (`failed`), running executions, last execution, last error, created, updated. Date range applies to workflows with created/updated/last-execution activity in range.

Execution table row: execution ID, workflow, customer/workspace, execution status, trigger type, start time, completion time, duration (calculated only when started+completed timestamps exist), steps completed/total, failed/blocked step, safe error summary, actions.

Overview: workflow execution activity over time, execution outcomes distribution, workflow usage by customer/workspace, AI request activity, all-feature credit consumption over time (AI/automation split not tracked), recent executions, recent failures, open operational issues.

### AI service status definitions

`PlatformAiServiceRecord` definitions are supported only where existing code/docs provide evidence:

- **Acquisition Plan Generator** — category AI plan generation; provider `demo-planner`, model `clientol-planner-v1` from seeded `WorkflowPlanProposal`; integration/operational status `simulated`; telemetry source `workflow_plans`; notes state simulated demo planner, no external AI provider/API call, plan approval creates draft workflow only.
- **Readiness & Fit Baseline** — category Lead qualification assistance; provider `Clientol deterministic baseline`, model `v1.0-deterministic`; `deterministic: true`; status `simulated`; telemetry source `predictions`; clearly distinguished from external AI generation.
- **Reply Classification** — category Reply classification; provider `Clientol rule/manual workflow`, model `rule-based / manual`; `deterministic: true`; status `simulated`; telemetry source `reply_classifications`.
- **Prospect Intelligence Assistance** — category Prospect intelligence assistance; provider/model `Not connected`; integration/operational status `not_connected`; no telemetry source; notes state discovery uses source-registry/deterministic ICP data only.
- **Outreach Personalisation** — category Outreach personalisation; provider/model `Not connected`; status `not_connected`; notes state seeded/template drafts only and legacy demo model labels do not establish provider integration.

Integration status labels: Connected, Simulated, Not connected, Configuration required, Error. Operational status labels: Operational, Degraded, Unavailable, Not connected, Simulated. No live AI vendor is connected in this frontend demo; deterministic baseline/rule services are distinguished from simulated AI-assisted planning.

Per-service display: service name, category, purpose, provider/model, deterministic vs simulated AI-assisted type, integration status, operational status, request count in selected range where tracked, success/failure counts where tracked (`Not tracked` otherwise), error rate (`Not available` — not calculable from demo telemetry), last activity, usage/credit consumption (`Not tracked`), notes/warnings. No provider credentials, API keys or model secrets are stored/displayed.

### AI & automation summary metrics

- Total Automation Workflows / Active Workflows / Paused Workflows — current shared workflow snapshot.
- Total Executions / Successful Executions (`completed`) / Failed Executions (`failed`) / Running Executions (`running`) — executions requested in selected range.
- AI Requests — shared `aiRequests` usage events in range (simulated counters).
- AI Processing Failures — simulated automation issue records in range with category `ai_request_failure` or `ai_provider_unavailable`; no production AI failure telemetry exists.
- Credits Consumed by AI/Automation — `Not tracked` (demo credit ledger does not attribute consumption to AI/automation; overview shows all-feature credits consumed in range separately).
- Customers Using Automation — customers with lifetime `usage.automationExecutions > 0` (demo counters).
- Operational Issues Requiring Attention — open simulated automation/AI issues in selected range.

### Operational event model

`PlatformAutomationIssue` (shared `platformAdmin.automationIssues`, seeded with 5 simulated records):

- `id`, `category` (`workflow_failure`, `repeated_failure`, `invalid_configuration`, `ai_request_failure`, `ai_provider_unavailable`, `timeout`, `credit_limit`, `integration_unavailable`), `severity` (`critical`/`high`/`medium`/`low`), `status` (`open`/`reviewed`/`resolved`), `timestamp`
- `workspaceId`, optional `workflowId`, `executionId`, `serviceId`
- `summary`, `safeError`, Admin-only `notes[]`, `reviewedAt`/`reviewedBy`, `resolvedAt`/`resolvedBy`

Seeded issues cover simulated workflow failure, repeated failure, AI request failure, invalid configuration/blocked execution, and AI provider unavailable. They are explicitly labelled simulated; no stack traces, provider credentials or production AI responses are exposed.

### AI & Automation Admin actions and effects

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| View Workflow | Opens drawer with overview, owner/workspace, trigger config, steps, execution statistics, recent executions, last error, Admin audit/notes. | None |
| Pause Workflow | Active only; reason + optional note + confirmation; sets workflow status `paused`, updates `updated_at`, records audit `workflow_paused`; preserves executions/definition. | Visible in customer Automation Studio status; `demo-api.ts` rejects simulated `execute` with `workflow_paused`. |
| Resume Workflow | Paused only; confirmation; sets status `active`, updates timestamp/audit `workflow_resumed`. | Restores simulated execution eligibility where workflow prerequisites are met. |
| Disable Workflow | Reason + optional note + confirmation; sets existing status `archived` (disabled), preserves definition and execution history, audit `workflow_disabled`. | Visible in customer Automation Studio; `demo-api.ts` rejects simulated `execute` with `workflow_disabled`. |
| Enable Workflow | Archived only; confirmation; restores status `active`, audit `workflow_enabled`. | Restores simulated execution eligibility where prerequisites are met. |
| View Execution | Opens execution drawer with summary, workflow reference, trigger info, step-by-step history, failure info, timestamps, safe errors, related Admin activity. | None |
| Mark Operational Issue Reviewed | Open → reviewed, sets reviewer/timestamp, audit `issue_marked_reviewed`; explicitly no repair claim. | None |
| Resolve / Close Issue | Open/reviewed → resolved, confirmation + optional note, sets resolver/timestamp, audit `issue_resolved`; explicitly no repair claim. | None |
| Add Internal Note | Admin-only workflow note or issue note; never shown in customer app. | None |
| Export | Filtered CSV for active tab (overview summary/recent records, workflows, executions, AI services, issues). | None |

No Admin action triggers a real AI request or production workflow execution.

### AI & automation customer-side effects

- Workflow status is the shared `state.workflows` record used by customer Automation Studio; pause/disable is visible in the customer workflow view (verified in browser for paused status).
- `demo-api.ts` workflow `execute` action now rejects paused workflows with `workflow_paused` and archived/disabled workflows with `workflow_disabled`; existing execution history and workflow definition are preserved.
- Resuming/enabling restores active status and simulated execution eligibility where prerequisites are met.
- Admin notes remain private; Admin actions appear in shared `platformAdmin.auditLog` and are shown only in Admin drawers.
- Existing A1–A4 demo records/changes are not reset or discarded by A5 migration.

## Support & Customer Requests

### Ticket data structure

`PlatformSupportRequest` (shared `platformAdmin.supportRequests`, seeded with 8 tickets aligned to existing demo users/workspaces and existing ticket IDs SUP-418, SUP-417, SUP-415 plus SUP-419–SUP-423):

- `id` (`SUP-###`), `subject`
- `platformUserId`, `customerName`, `customerEmail`, `workspaceId`, `workspaceName`
- `category`: `account_access`, `billing_subscriptions`, `credits_usage`, `prospect_discovery`, `contact_intelligence`, `outreach_delivery`, `automation`, `data_quality`, `technical_issue`, `general_enquiry`
- `priority`: `low`, `normal`, `high`, `urgent`
- `status`: `new`, `open`, `in_progress`, `waiting_customer`, `resolved`, `closed`
- `assignedAdminId`, `assignedAdminName` (null = Unassigned)
- `createdAt`, `updatedAt`, `lastResponseAt`, `resolvedAt`, `closedAt`, `reopenedAt`
- optional `relatedCampaignId`, `relatedWorkflowId`
- `internalOnly` (reserved; internal-only tickets are excluded from customer view; no New Internal Request UI is implemented in this batch)
- `messages[]` (customer-visible conversation), `internalNotes[]` (Admin-only), `activity[]` (ticket history)

Existing `PlatformUserRecord.supportTickets` summaries are synchronized from shared support requests on seed/migration and on ticket create/status changes so User Management support history stays consistent.

### Conversation / message structure

`PlatformSupportMessage`: `id`, `authorType` (`customer` | `admin`), `authorName`, `authorEmail`, `body`, `createdAt`. Messages are customer-visible and shown in the customer Help & Support demo view. Attachments are not supported in the demo model (documented in UI). No message bodies are exposed on unprotected routes.

`PlatformAdminNote` internal notes: `id`, `author`, `createdAt`, `body`. Stored separately in `ticket.internalNotes`; never included in `messages`, customer Help & Support view, or customer-visible ticket export.

`PlatformSupportActivityEvent`: `id`, `timestamp`, `type` (`created`, `status_changed`, `priority_changed`, `assigned`, `admin_reply`, `internal_note`, `resolved`, `reopened`, `closed`), `actor`, `detail`. Activity plus Admin audit entries (`platformAdmin.auditLog` kind `support`) provide ticket history.

### Status, priority and assignment model

- Status values reuse the requested A5 support workflow: New, Open, In Progress, Waiting for Customer, Resolved, Closed. Legacy `PlatformSupportTicket` status (`open`/`in_progress`/`resolved`) is derived for User Management compatibility.
- Priority values: Low, Normal, High, Urgent.
- Assignee model: existing internal Admin account(s) in the demo model only (`PLATFORM_SUPPORT_ADMINS` contains Elena Vance) plus Unassigned. No additional Admin identities are invented. Assignment changes are recorded in ticket activity and Admin audit.
- Overdue Requests — `Not tracked` because no SLA/due-date rules exist in the demo data.
- Average Resolution Time — calculated only from tickets with `resolvedAt` and `createdAt` timestamps; displayed in hours/days; `Not available` when no resolved timestamps exist.
- No SLA compliance percentages or invented resolution statistics are shown.

### Support page features

- Header: title, description, date range (`Last 7/30/90 days`, `Last 12 months`, custom; default 30 days), search by ticket ID/subject/customer/email/workspace, Refresh, Export. No New Internal Request button (no meaningful internal-only ticket workflow implemented; documented).
- Summary metrics: Total, Open, New, In Progress, Waiting for Customer, Resolved, Closed, High-Priority (high or urgent), Unassigned, Overdue (`Not tracked`), Average Resolution Time, Assigned to Me.
- Table: ticket/reference ID, subject, customer name/email, workspace name/ID, category, priority, status, assigned Admin, created, last updated, last response, actions.
- Filters/search/sort: search ticket/subject/customer/workspace; status, priority, category, assigned Admin (including Unassigned); sort newest/oldest/priority/last updated; pagination (6 per page); Clear filters; empty state; URL query state (`search`, `status`, `priority`, `category`, `assignee`, `sort`, `page`, `range`, `from`, `to`, `ticket`).
- Detail drawer tabs:
  - Overview: Ticket Overview, Assignment + assignment history, Related Records (Customer profile, Workspace, Subscription, related Campaign/Workflow links where present), Admin actions.
  - Conversation: customer-visible message timeline (distinct customer vs Admin styling), reply form, no internal notes, attachments unsupported note.
  - Internal Notes: Admin-only note form/list, never customer-visible.
  - Activity: ticket activity history + Admin audit entries.
- Ticket export: customer-visible details, conversation and activity; explicitly excludes internal notes and is labelled as such. Header Export exports filtered ticket table CSV without internal notes/conversation.

### Support Admin actions and effects

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| View Ticket | Opens details drawer; no mutation. | None |
| Assign Ticket | Select existing internal Admin (Elena Vance) or Unassigned; confirmation; updates assignee, activity, audit. | Customer Help view does not display assignee. |
| Change Priority | Low/Normal/High/Urgent; confirmation; activity + audit. | Customer Help view shows priority (existing customer demo support view). |
| Change Status | New/Open/In Progress/Waiting for Customer/Resolved/Closed; confirmation; sets resolved/closed/reopened timestamps appropriately; activity + audit; syncs legacy `supportTickets` summary. | Customer Help view shows updated status. |
| Reply to Customer | Saves Admin message to customer-visible `messages[]`, updates `updatedAt`/`lastResponseAt`, activity + audit. No real email/notification. | Reply appears in customer Help & Support ticket conversation (verified in browser). |
| Add Internal Note | Saves to `internalNotes[]` with author/timestamp; activity + audit. | Never shown in customer conversation/help view or customer-visible export. |
| Resolve Ticket | Confirmation + optional internal note; status resolved, `resolvedAt` set, history preserved; audit; syncs legacy summary. | Customer Help view shows Resolved status. |
| Reopen Ticket | Only resolved/closed; optional reason; status open, clears resolved/closed timestamps, sets `reopenedAt`, audit; syncs legacy summary. | Customer Help view shows Open status. |
| Close Ticket | Confirmation + optional internal note; status closed, `closedAt` set (resolvedAt preserved/set), history preserved; audit; syncs legacy summary. | Customer Help view shows Closed status. |
| Export Ticket | CSV of ticket details, customer-visible conversation, activity and Admin audit excluding internal notes; clearly labelled. | None |

### Customer-side support effects (minimal existing Help page integration)

- Existing customer `/help` demo form now persists requests through `supportOperations.createCustomerRequest` into shared `platformAdmin.supportRequests` when in the demo customer environment; subject/details/category validation; no real email or external notification.
- Customer Help page lists the current Platform User's non-internal tickets with status, priority, customer-visible messages and Admin replies; internal notes are never rendered.
- Admin status changes and replies update the same shared ticket and are reflected in the customer view (verified in browser).
- Real Clerk signed-in mode without demo platform user retains preview-only behavior; no large new customer support module was built.
- Required backend/frontend dependency: production customer support portal, ticket attachment support, real email/notification delivery, SLA engine and authentication-scoped customer ticket APIs remain backend work.

## Shared demo-state changes

`PlatformAdminState` now additionally contains:

- `workflowNotes: Record<string, PlatformAdminNote[]>`
- `supportRequests: PlatformSupportRequest[]` — 8 seeded shared tickets aligned with existing users/workspaces
- `automationIssues: PlatformAutomationIssue[]` — 5 simulated issues

`PlatformAdminAuditKind` extended with `workflow`, `support`, `automation_issue`. `demo-data.ts` existing `DEMO_WORKFLOW_EXECUTIONS` now includes 6 simulated execution records for the existing `wf-demo-001` (no duplicate workflow record). `platform-admin-data.ts` syncs `PlatformUserRecord.supportTickets` from seeded support requests. `demo-api.ts` migration merges A5 defaults into existing A2–A4 sessions while preserving existing user/subscription/credit/workspace/source/campaign/sender changes, and adds simulated workflow execution guards for paused/archived workflows.

All A5 mutations use `mutateDemoState` and notify the shared store; no duplicate workflow/user/support dataset was created.

## Implemented frontend/demo vs existing backend capabilities vs backend still required

**Implemented frontend/demo**

- Both Admin routes, shared-state selectors, workflow/execution/AI-service/issue monitoring, tabs/filters/URL state, drawers, notes, exports, workflow pause/resume/disable/enable, issue review/resolve, support ticket assignment/priority/status/reply/internal-note/resolve/reopen/close/export, customer Help demo submission + customer-visible ticket/reply view, audit entries, simulated execution guards.
- Customer Automation Studio reflects shared workflow status; customer Help view reflects replies/status.

**Existing backend capabilities referenced (not connected to this frontend demo)**

- Workflow/Automation Studio API/model (`Workflow`, `WorkflowExecution`, `WorkflowPlanProposal` with `provider`/`model`), workflow plan proposal/review and execution API in `demo-api.ts` and workflow types.
- Backend docs describe AI plan proposals and deterministic prediction baselines; no external AI provider integration exists in the frontend demo.
- Existing `PlatformSupportTicket` summaries and User Management support history; customer Help form previously had no persistence.

**Backend work still required**

- AI provider telemetry ingestion (requests, latency, failures, token/credit usage), provider health/availability, deterministic vs AI service registry, workflow execution event ingestion, retry/failure telemetry, credit/usage reconciliation by feature, server-side workflow control APIs with authorisation/audit, real AI provider credentials kept server-side (never exposed).
- Support backend: persistent ticket store with conversations/messages, attachments if supported, Admin assignment model, priority/status transitions, SLA/due dates and overdue calculation, real email/notification delivery to customers/admins, authentication-scoped customer ticket APIs and safe internal-note separation.
- Server-side Admin RBAC/object-level permissions and immutable audit log for all workflow/issue/support actions.

## Required backend monitoring and support APIs (suggested)

AI & Automation:

- `GET /admin/automation/workflows`, `GET /admin/automation/workflows/:id`
- `POST /admin/automation/workflows/:id/pause`, `/resume`, `/disable`, `/enable`, `/notes`
- `GET /admin/automation/executions`, `GET /admin/automation/executions/:id`
- `GET /admin/automation/ai-services`, `GET /admin/automation/ai-services/:id/telemetry`
- `GET /admin/automation/issues`, `POST /admin/automation/issues/:id/review`, `/resolve`, `/notes`
- `GET /admin/automation/export` (optional server-side export)

Support:

- `GET /admin/support/tickets`, `GET /admin/support/tickets/:id`
- `POST /admin/support/tickets/:id/assign`, `/priority`, `/status`, `/resolve`, `/reopen`, `/close`
- `POST /admin/support/tickets/:id/replies` (customer-visible, notification delivery async)
- `POST /admin/support/tickets/:id/internal-notes`
- `GET /admin/support/tickets/:id/export` (customer-visible export excluding internal notes; optional explicitly labelled internal export)
- Customer endpoints: `GET /support/tickets` (own tickets), `POST /support/tickets` (create), `POST /support/tickets/:id/messages` (customer reply if supported)

Permissions: trusted Clerk session with server-verified platform-admin claim; distinct permissions for automation read/control, AI telemetry read, issue review, support read/manage/reply/export; object-level checks; Platform Users must never access Admin endpoints; secrets/provider credentials only server-side.

## Audit requirements

Every A5 Admin action records actor, timestamp, action, target workflow/issue/ticket, detail and reason/note where supplied (`platformAdmin.auditLog` in demo; immutable server audit log required in production). Required production audit events include workflow pause/resume/disable/enable/note, issue review/resolve/note, ticket assign/priority/status/reply/internal-note/resolve/reopen/close/export, and any AI provider telemetry access. Internal support notes remain Admin-only and excluded from customer APIs/screens/exports.

## Checks performed

- Focused ESLint on changed files.
- Focused TypeScript check limited to changed files and imports.
- Focused browser verification of both routes, Admin-only access, workflow pause/resume/disable/enable, execution drawer, issue review, support assignment/priority/status/resolve/reopen, customer-visible reply vs private internal note, customer help ticket submission/visibility, customer Automation Studio workflow status, no console errors and Reset Demo. See completion report for exact results.
