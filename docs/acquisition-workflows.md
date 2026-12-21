# Acquisition Workflows (Batch 1.5)

## Purpose

Batch 1.5 adds a workspace-scoped, auditable workflow foundation for Clientol acquisition operations. It provides editable workflow templates, an AI plan-generation foundation, and one shared durable execution engine.

This batch does **not** add a second campaign, delivery, or follow-up execution system. Workflow actions reuse existing internal services.

## What is implemented

### Workspace-scoped workflow records
- Workflow definitions are stored per workspace (workspace_workflows) with:
  - name/description/status/trigger/config
  - revision counter
  - approved revision marker
  - template key/version (when created from template)
  - creator/updater/approver lifecycle actor membership IDs
- Versioned step snapshots are stored in workspace_workflow_steps and tied to workflow revision.
- Revisions are recorded in workspace_workflow_revisions (including AI-plan provenance metadata when applicable).
- Executions and step executions are stored in workspace_workflow_executions / workspace_workflow_step_executions.
- AI plan proposals are stored in workspace_workflow_plan_proposals.

### Templates (editable starting points)
Five versioned templates are available from backend template service/API:
1. ind_and_qualify_prospects (manual)
2. discover_decision_makers (manual)
3. prepare_personalised_outreach (manual)
4. un_approved_campaign (campaign_approved trigger)
5. manage_replies_identify_interest (manual)

Templates are validated at import/load. Creating from template copies steps into a workflow draft; later template changes do not alter existing workflow revisions/running executions.

### Supported triggers
- manual
- campaign_approved
- prospect_qualified

Trigger payloads are validated. Trigger dispatch is workspace-scoped and only considers active workflows with matching trigger type.

### Supported actions (strict allowlist)
- discover_companies
- discover_people
- create_or_update_leads
- qualify_leads
- prepare_campaign_drafts
- submit_campaign
- execute_campaign
- lag_review

Unknown actions, unknown config keys, and invalid conditions are rejected by backend validation.

### Supported condition types (strict allowlist)
- has_email
- lead_status_in
- qualification_status_in
- campaign_approved
- 
o_active_suppression
- eply_received
- positive_signal
- 
egative_signal
- emergency_stop_inactive

Conditions are evaluated by the shared engine. Unsupported condition types fail validation.

### Lifecycle and approval rules
- Statuses: draft, pending_approval, pproved, ctive, paused, rchived.
- Workflow edits create a new revision and invalidate prior approval (pproved_revision cleared, status returns to draft when edited).
- Submit moves draft -> pending approval.
- Approve requires pending approval and records approver; self-approval by creator is blocked.
- Activate requires approved current revision.
- Pause/resume/archive are supported through service/API.
- Execution start is blocked when workflow is not active or approved revision is not current.

### AI plan generation foundation
- Endpoint/service generates a structured acquisition plan proposal (objective, target market, criteria, discovery/qualification/contact/outreach steps, approvals, missing info, assumptions, user facts, inferred suggestions).
- Provider abstraction:
  - UnavailableAIProvider returns explicit unavailable error when AI is not configured.
  - OpenAI-compatible JSON provider is supported via existing app settings.
  - Fake provider is used in tests.
- Grounding/safety checks:
  - only supported actions may be proposed
  - user_facts must be grounded in the supplied objective
  - missing info/assumptions are preserved as separate fields
- Review:
  - approving a plan creates a **draft workflow only** (not active, no sends)
  - rejecting records rejection
  - proposals remain proposed until explicit review

### Shared execution engine
Implemented in pp/services/workflow_engine.py (+ workflow_common.py, workflow_conditions.py, workflow_handlers.py, workflow_triggers.py).

Capabilities:
- snapshot workflow + revision steps into execution/step execution records
- manual start and trigger dispatch paths
- idempotency key reuse for same payload; payload mismatch on same key is rejected
- active execution limit per workflow (workflow_max_active_executions)
- atomic step claim (claimed_at/claim token / conditional update) before processing
- per-step condition evaluation and explicit blocked/failed/needs-review/completed outcomes
- bounded retries/backoff for retryable failures (workflow_retry_*, workflow_max_attempts)
- pause/cancel/resume execution handling
- stale running step/execution recovery (ecover_stale_workflows / ecover_stale_executions)
- due execution processing helper (process_due_executions)
- audit events for key lifecycle/execution outcomes

### Action handler safety boundaries
- Handlers call existing internal services (intelligence/leads/outreach/delivery) only; no public HTTP self-calls.
- execute_campaign requires existing campaign and checks campaign is approved/current before calling campaign execution service.
- submit_campaign uses existing outreach submit service (which enforces draft/ownership rules).
- prepare_campaign_drafts creates draft campaign records only (no send).
- discover_people requires configured people provider/discovery prerequisites (existing service behavior).
- lag_review creates explicit needs-review outcome.
- Campaign approval/recipient eligibility/suppression/delivery safeguards remain enforced by existing campaign/delivery services used by handlers.

### API and worker wiring
- Workflow router: ackend/app/api/workflows.py mounted under workspace API.
- Endpoints include templates, workflow CRUD/list/detail, submit/approve/reject/activate/pause/resume/archive, execute, executions list/detail, execution pause/resume/cancel, AI plan propose/list/get/review.
- Celery tasks: ackend/app/workers/tasks/workflows.py (process_due_workflows, ecover_stale_workflows).
- Beat schedule (ackend/app/workers/celery_app.py) includes due/recovery workflow tasks (configurable seconds).
- Best-effort non-breaking in-process trigger hooks:
  - outreach campaign approval path dispatches campaign_approved workflows
  - lead qualification path dispatches prospect_qualified workflows

### Frontend (Automation Studio)
- Existing sidebar entry "Automation Studio" is implemented and routed to /automation-studio.
- Page uses existing workspace provider/API client and permission contract.
- Supports:
  - AI objective input -> plan proposal generation
  - plan review (approve creates draft workflow / reject)
  - template selection + create workflow draft
  - workflow detail/edit (name/description/steps JSON) and save
  - submit/approve/reject/activate/pause/resume/archive/run actions
  - execution history with step statuses/reasons and pause/resume/cancel controls
- UI shows real backend statuses/errors; no drag-and-drop builder.

## Safety/operational limits (important)

- **No autonomous sending:** AI plan approval does not activate workflows and does not send outreach. Campaign execution still requires approved/active workflow path and existing campaign/delivery safeguards.
- **Sender identity/domain verification remains unresolved by this batch** (existing Batch 1.4.6 limitation still applies).
- **Production delivery remains blocked for unverified sender identities** by existing delivery controls.
- **People discovery may be unavailable** if provider/config/prerequisites are missing; workflow step will fail/block according to service/engine outcome.
- **AI may be unavailable** when not configured; API returns explicit unavailable error.
- **No live credentials used in tests**; no real SMTP/IMAP/AI calls in focused tests.
- Trigger dispatch hooks are best-effort and non-breaking; durable due/recovery processing is also available via Celery tasks/beat.
- This is a Batch 1.5 foundation: not a full autonomous growth engine, no enrichment waterfall, no broad scraping, no auto-send without explicit approvals/safeguards.

## Verification performed

### Static / compile
- Backend compile check passed:
  - python -m py_compile app\api\workflows.py app\services\workflows.py app\services\workflow_ai.py app\services\workflow_engine.py app\services\workflow_handlers.py app\services\workflow_conditions.py app\services\workflow_common.py app\workers\tasks\workflows.py app\models\workflow.py app\schemas\workflow.py

### Focused pytest (isolated test DB only)
Command run from ackend/ with isolated DB env:
- TEST_DATABASE_URL=postgresql+psycopg://postgres@127.0.0.1:5433/clientol_test
- DATABASE_URL=postgresql+psycopg://postgres@127.0.0.1:5433/clientol_dev
- APP_ENV=test

Result:
- 11 passed in 5.40s (	ests/test_workflows.py)

Covered by tests (focused):
- permissions/contract role checks for workflow actions
- template presence + template validation
- create from template + workspace isolation (service-level)
- validation rejects unknown action / unknown config key / bad condition
- revision + approval invalidation on edit
- creator cannot approve own workflow
- AI unavailable state and grounded-facts rejection
- manual execution idempotency and payload mismatch rejection
- pause/cancel and blocked execute when campaign not approved
- trigger scoping safety and campaign-approved trigger dispatch does not cross workspace/campaign in invalid cases
- pause/resume/cancel path and stale-recovery invocation path

### Migration validation
- Alembic checked on isolated test DB:
  - lembic current =>  013_acquisition_workflows (head)
- lembic upgrade head was also run against isolated test DB (no-op/already at head). Existing pytest conftest also upgrades test DB to head.

### Frontend checks
- 
px tsc --noEmit --project tsconfig.json passed.

## Not run / not claimed
- No full backend test suite.
- No full frontend build/lint suite beyond TS project check.
- No real SMTP/IMAP/AI/provider credential tests.
- No live end-to-end browser/manual UI run recorded here.

## Known defects / limitations
- Workflow step editor in UI is JSON-based (intentional; no drag-and-drop builder). Backend validation is the source of truth.
- Focused tests do not exhaustively cover every engine branch (atomic claim contention, every action handler success path, recipient eligibility/suppression permutations, and full API permission matrix). Existing delivery/campaign services retain their own safeguards/tests from prior batches.
- Trigger dispatch for campaign approval / prospect qualification is best-effort (exceptions swallowed/logged) to avoid breaking primary flows.
- AI planning quality depends on configured provider/model; unavailable/misconfigured providers return explicit errors.
- People discovery/contact enrichment remains limited to existing Batch 1.4.5 capabilities and provider availability.
