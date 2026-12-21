# Campaign email delivery

Batch 1.4.4 adds the approved-campaign delivery engine: explicit sender
assignment, durable executions and attempts, a central pre-send safety gate,
bounded processing/worker tasks and workspace execution controls. Batch 1.4.6
extends the same engine with finite follow-up sequences; see
[Automated follow-up sequences](follow-ups.md).

It sends only through mock/fake SMTP in tests. No real credentials, live
mailboxes or provider calls are part of this batch.

## Execution prerequisites

A campaign can be activated only when all of the following hold:

- the campaign status is `approved`;
- an active, connected SMTP sender account is assigned to the campaign;
- the latest approval matches the campaign revision **and** the assigned sender
  account;
- the campaign still has approved recipients and ready message drafts;
- every approved recipient is currently eligible.

Sender assignment is a material change. Assigning or changing the sender
increments the campaign revision, returns it to `draft` and invalidates any
approval. The campaign must be reviewed and approved again.

## Data model

`campaign_executions` stores one execution per campaign, revision/sender
binding, status, lifecycle timestamps, actor membership and aggregate attempt
counts.

`delivery_attempts` stores the initial durable attempt per execution and
campaign recipient plus one attempt per scheduled follow-up run (`follow_up_run_id`),
with:

- a deterministic idempotency key (initial:
  `campaign:<id>:execution:<id>:revision:<n>:recipient:<id>`; follow-up adds
  `:followup:<position>`);
- a status (`pending`, `sending`, `accepted`, `retry_scheduled`, `failed`,
  `blocked`, `uncertain`, `cancelled`);
- attempt number, timestamps, next retry, safe failure category/message;
- SMTP response category and Message-ID headers.

`workspace_delivery_settings` stores the workspace emergency stop, hourly
sending limits, quiet hours and quiet-hours timezone.

## Pre-send safety gate

Every submission rechecks, immediately before opening SMTP:

1. execution is active;
2. campaign exists, is active and still matches the execution revision;
3. the current revision and sender still have an approved approval;
4. the execution, attempt and campaign all reference the same sender;
5. the sender account is active and its latest SMTP test succeeded;
6. the sender identity permits production delivery;
7. the recipient belongs to the campaign and workspace and is still approved
   or queued;
8. current recipient eligibility (contact ownership, archive state, email,
   suppression, verification and source governance);
9. follow-up attempts also validate run/progression linkage, step position and
   rendering against the stored sequence;
10. global and workspace emergency stops are clear;
11. quiet hours and per-sender/per-campaign hourly limits allow the send.

Failures are either permanently blocked (approval/sender/recipient problems) or
deferred with a retry time (quiet hours, rate limits). Deferrals do not consume
the retry budget.

## SMTP semantics

- Success means the SMTP server **accepted the message for processing**. It is
  not proof of inbox delivery, reading or a reply.
- Authentication, TLS, message and recipient rejections are terminal failures.
- Connection errors and timeouts may be retried with exponential backoff plus
  jitter, up to `EMAIL_DELIVERY_MAX_ATTEMPTS`.
- A dropped connection or unconfirmed submission becomes `uncertain`. Uncertain
  attempts are never retried automatically, to avoid duplicate email.
- A worker interrupted while an attempt is `sending` is recovered as `uncertain`
  after `EMAIL_DELIVERY_STALE_SENDING_SECONDS`; a human must review it.

## Identity verification boundary

SMTP authentication is not ownership verification of the From address or
domain. Sender accounts remain `not_verified` until a DNS/domain verification
foundation exists.

Production delivery therefore stays blocked for unverified sender identities.
`EMAIL_DELIVERY_ALLOW_UNVERIFIED_SENDERS=true` is a development/test-only
override and is additionally gated on `APP_ENV` being `development` or `test`.

## Controls and APIs

```
GET/PUT    /workspaces/{workspace_id}/delivery-settings
PUT        /workspaces/{workspace_id}/campaigns/{campaign_id}/sender-account
POST       /workspaces/{workspace_id}/campaigns/{campaign_id}/activate
GET        /workspaces/{workspace_id}/campaigns/{campaign_id}/execution
POST       .../execution/pause
POST       .../execution/resume
POST       .../execution/cancel
POST       .../execution/process
POST       .../execution/recover
GET        .../campaigns/{campaign_id}/delivery-attempts
GET        /workspaces/{workspace_id}/delivery-attempts/{attempt_id}
```

Follow-up sequence/progress endpoints and stop-signal integration are documented
in [Automated follow-up sequences](follow-ups.md).

Permissions: `campaigns:activate`, `campaigns:pause`, `campaigns:resume`,
`campaigns:cancel`, `deliveries:read` and `deliveries:manage`.

Processing is bounded by `EMAIL_DELIVERY_BATCH_SIZE`. Celery beat runs a due
delivery sweep every 60 seconds and stale-`sending` recovery every 300 seconds;
workers never bypass the gate. The same operations are available through the
processing and recovery API endpoints for manual/local operation.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `EMAIL_DELIVERY_ALLOW_UNVERIFIED_SENDERS` | `false` | Dev/test-only override |
| `EMAIL_DELIVERY_GLOBAL_STOP` | `false` | Global delivery stop |
| `EMAIL_DELIVERY_BATCH_SIZE` | `20` | Attempts per processing batch |
| `EMAIL_DELIVERY_MAX_ATTEMPTS` | `3` | Maximum delivery attempts |
| `EMAIL_DELIVERY_RETRY_BASE_SECONDS` | `60` | Backoff base |
| `EMAIL_DELIVERY_RETRY_MAX_SECONDS` | `3600` | Backoff cap |
| `EMAIL_DELIVERY_STALE_SENDING_SECONDS` | `600` | Stale `sending` recovery |
| `EMAIL_DELIVERY_MAX_MESSAGE_BYTES` | `1000000` | Prepared message size cap |
| `EMAIL_FOLLOWUP_MAX_STEPS` | `5` | Follow-up steps per campaign |
| `EMAIL_FOLLOWUP_MIN_DELAY_SECONDS` | `300` | Minimum follow-up delay |
| `EMAIL_FOLLOWUP_MAX_DELAY_SECONDS` | `2592000` | Maximum follow-up delay |

## Known gaps

- Sender identity/domain verification.
- Reply association, conversation threading and follow-up stop conditions are
  covered by [Conversation management and stop signals](conversations.md);
  finite follow-up execution is covered by
  [Automated follow-up sequences](follow-ups.md).
- Automatic bounce/complaint mailbox ingestion updating suppressions.
- Explicit retry of `blocked`, `failed` or `uncertain` attempts from the UI.
- Delivery scheduling windows beyond quiet hours.
- Consent capture and jurisdiction-specific legal review.
