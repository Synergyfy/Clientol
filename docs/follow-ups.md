# Automated follow-up sequences

Batch 1.4.6 adds finite, approval-bound follow-up sequences for email campaigns
and reply-aware cancellation. Follow-ups reuse the existing campaign approval,
sender account, recipient eligibility, delivery-attempt, pre-send safety gate
and SMTP submission engine; there is no second outbound-message store.

It does **not** add AI-generated replies or negotiation, contract acceptance,
conditional/branching or unbounded sequence builders, WhatsApp/SMS/LinkedIn
channels, new providers, CRM integrations or automatic bounce/complaint
mailbox ingestion. All verification uses fake SMTP/worker paths and workspace
fixtures; no real messages are sent.

## Sequence model and validation

`campaign_follow_up_steps` stores the ordered sequence owned by one campaign:

- `position` — contiguous, ordered from `1`; no gaps or duplicates.
- `delay_seconds` — delay after the previous message is accepted by SMTP for
  processing, bounded by `EMAIL_FOLLOWUP_MIN_DELAY_SECONDS` and
  `EMAIL_FOLLOWUP_MAX_DELAY_SECONDS`.
- `subject_template`, `body_template` — non-blank, bounded templates.
- `body_format` — `plain_text` or `html`.

A campaign has zero or more steps, up to `EMAIL_FOLLOWUP_MAX_STEPS` (default `5`,
configurable between `1` and `10`). Template validation accepts only
`{{recipient_name}}`, `{{organisation_name}}`, `{{campaign_name}}` and
`{{sender_name}}`. Unsupported or malformed placeholders are rejected with
`422`; supported variables with no stored value render as empty text and no
personal data is fabricated. Original campaign message drafts remain separate
from follow-up step templates.

The stored sequence is validated again before campaign readiness/submission and
during delivery gate evaluation.

## Approval and revision behavior

The entire follow-up sequence is part of campaign approval:

- Replacing the sequence with different content is a material campaign change.
  It increments `campaign.revision`, returns the campaign to `draft`, and
  invalidates a prior `in_review`/`approved` approval through the existing
  campaign material-change mechanism. The campaign must be approved again.
- Submitting the same sequence again is idempotent and does not bump the
  revision.
- Once any `campaign_follow_up_progressions` row exists for a campaign,
  replacing its sequence is refused (`409`). This prevents approved/scheduled
  recipient runs from silently pointing at changed templates.
- Existing sender, recipient and readiness approval rules remain unchanged.

## Durable scheduling and execution

Per-campaign-execution/recipient state is stored in:

- `campaign_follow_up_progressions` — one progression per execution and
  recipient with status, `next_step_position`, reason and completion time.
- `campaign_follow_up_runs` — one row per scheduled step with sequence step
  reference, `scheduled_at`, timezone-aware `due_at`, status, completion time
  and reason.
- `delivery_attempts.follow_up_run_id` — a unique, nullable link from the
  existing attempt table to the follow-up run it executes. The previous
  one-attempt-per-execution/recipient unique constraint is replaced because an
  initial attempt and follow-up attempts share the execution and recipient.
  Follow-up attempts keep deterministic idempotency keys
  (`campaign:<id>:execution:<id>:revision:<n>:recipient:<id>:followup:<position>`).

Behavior:

1. When the initial attempt is accepted by SMTP, the recipient moves to `sent`
   and one active progression is created if the campaign has steps. Only the
   first due step is scheduled, at `accepted_at + delay_seconds`, together with
   one pending follow-up attempt whose `next_retry_at` equals `due_at`.
2. When a follow-up attempt is accepted, the run becomes `accepted`. The next
   step in the same progression is then scheduled relative to that acceptance
   time, until the final step is accepted and the progression becomes
   `completed`.
3. Duplicate scheduling is guarded by progression/run uniqueness and nested
   transactions; replaying acceptance for an already accepted attempt does not
   create extra runs or attempts.
4. Celery beat runs the database-driven due sweep every 60 seconds and stale
   `sending` recovery every 300 seconds. Workers never rely on an in-memory
   countdown and futures steps are not selected before `next_retry_at`.
5. Claims are atomic conditional updates of both the attempt
   (`pending`/`retry_scheduled` → `sending`) and the run (`scheduled` →
   `sending`). A competing worker that loses the claim sends nothing.
6. SMTP acceptance means accepted for processing only. Connection errors and
   timeouts retry under the existing bounded backoff; rejected recipients,
   authentication/TLS/message failures are terminal; dropped/unconfirmed
   submissions become `uncertain` and are never retried automatically.
7. Interrupted `sending` attempts and runs recover as `uncertain` after
   `EMAIL_DELIVERY_STALE_SENDING_SECONDS`; an operator must review them.

Pause keeps scheduled runs and pending follow-up attempts in place but the gate
does not allow submission while the execution is paused. Resume makes due work
eligible again. Cancelling an execution cancels scheduled follow-up runs and
their pending/retry attempts. In-flight `sending` attempts are resolved by the
worker/recovery path rather than overwritten.

## Pre-send safety gate for follow-ups

Every follow-up passes the existing gate immediately before SMTP, including
after the attempt and run are claimed:

- existing approval/revision/sender/identity/recipient/eligibility checks;
- follow-up run, progression, execution, campaign and recipient must belong
  together and match the workspace;
- the run must be `scheduled` before claim or `sending` after claim;
- the progression must be `active` with `next_step_position` equal to this
  step, and no later step may already exist;
- the referenced step must still belong to the campaign/workspace at the same
  position, the stored sequence must validate, and the step template must
  render;
- the recipient must still be eligible; `sent` is accepted in addition to
  `approved`/`queued` for follow-up attempts only;
- global/workspace emergency stop, quiet hours and hourly limits apply as for
  initial attempts.

Stale or orphaned follow-up state (for example a run/progression already
resolved, cancelled or stopped) cancels the orphaned attempt without opening
SMTP and without excluding the recipient. Approval/configuration/template
failures block permanently. Quiet hours and rate limits defer with a retry time
and update the run's due time; deferrals do not consume the retry budget.

## Reply and stop-signal behavior

Conversation evidence from Batch 1.4.5 is wired into the follow-up engine:

- A reliably associated inbound reply marks the recipient `replied` and blocks
  follow-up, cancelling scheduled runs and pending/retry attempts for that
  recipient only.
- Explicit unsubscribe/no-contact language marks the recipient `opted_out`,
  creates a workspace suppression and stops follow-ups. Manual no-contact does
  the same and closes the conversation.
- Manual/rule classification of `unsubscribe` or `complaint` marks the
  recipient `opted_out`, creates a suppression and stops follow-ups.
- `bounce_delivery_failure` marks the recipient `excluded` and stops
  follow-ups.
- Other confirmed non-`uncertain` reply categories mark the recipient
  `replied` and stop follow-ups. `uncertain` preserves `needs_review` without
  attaching a stop.
- Manually resolving an ambiguous/unmatched conversation to a recipient stops
  that recipient's follow-ups as a reply when the conversation contains
  inbound evidence.
- Ambiguous or unmatched conversations keep campaign/recipient unset and never
  stop or modify any recipient's follow-up schedule.
- Stopping marks pending progressions `stopped` (or `cancelled` for execution
  cancellation) and does not overwrite an in-flight `sending` attempt.

Outbound conversation presentation uses the follow-up step's rendered template
rather than the initial campaign draft when a conversation message is linked to
a follow-up attempt.

## APIs and permissions

```text
GET /workspaces/{workspace_id}/campaigns/{campaign_id}/follow-up-sequence   campaigns:read
PUT /workspaces/{workspace_id}/campaigns/{campaign_id}/follow-up-sequence   campaigns:manage
GET /workspaces/{workspace_id}/campaigns/{campaign_id}/follow-up-progress   campaigns:read
```

The sequence response includes the campaign revision, configured bounds and
ordered steps. Progress responses list each progression with recipient identity,
status, next step, reason, timestamps and runs including due time, run status,
linked attempt status, failure category/message and reason. All lookups are
workspace-scoped; cross-workspace campaign IDs return `404`.

## Frontend

The existing Outreach workspace view adds:

- a follow-up sequence editor within editable campaign statuses, showing
  configured bounds/limits, step order controls, delay seconds, subject/body
  templates and format, with supported-variable guidance;
- revision and latest approval status feedback next to the campaign header and
  explicit warnings that saving a changed sequence advances the revision and
  invalidates prior approval;
- per-recipient progression status, next step, cancellation/block reasons and
  scheduled/due/completed run details with linked attempt statuses
  (`accepted`, `skipped`, `blocked`, `failed`, `uncertain`, `cancelled`).

Editing uses the existing campaign permissions and API conventions; no
navigation redesign is introduced.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `EMAIL_FOLLOWUP_MAX_STEPS` | `5` | Maximum steps per sequence (`1`–`10`) |
| `EMAIL_FOLLOWUP_MIN_DELAY_SECONDS` | `300` | Minimum per-step delay |
| `EMAIL_FOLLOWUP_MAX_DELAY_SECONDS` | `2592000` | Maximum per-step delay (30 days) |

## Known limitations

- The sequence is locked once follow-ups have been scheduled for any recipient;
  there is no in-place migration of a scheduled sequence to a new template.
- Sequences are linear and finite; no branching, conditions or unbounded drip
  steps exist.
- Follow-ups are email-only and require the original initial attempt to be
  accepted; there is no separate schedule trigger.
- Sender identity/domain verification remains unresolved, so production
  delivery stays blocked for unverified sender identities.
- There is no UI action to manually retry `failed`, `blocked` or `uncertain`
  attempts; uncertain attempts are never retried automatically.
- Bounce/complaint ingestion from a mailbox is not automated; stop behavior
  applies to recorded conversation evidence/classifications.
- Paused executions preserve scheduled due times; resuming does not shift delays
  forward by the pause duration.
