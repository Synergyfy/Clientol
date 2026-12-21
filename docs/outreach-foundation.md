# Outreach foundation

Batch 1.4.1 adds campaign preparation and approval only. It does not connect to
SMTP or IMAP, send email, schedule delivery, execute follow-ups or generate
message content.

## Data model

- `outreach_campaigns` — workspace-owned campaign, email channel only, revision
  counter, lifecycle status and safe timestamps.
- `campaign_recipients` — contact snapshot, optional workspace lead, email
  verification snapshot, consent status, eligibility notes and recipient state.
  A campaign cannot contain the same contact or normalised email twice.
- `campaign_message_drafts` — one draft per recipient, subject/body, plain-text
  or HTML format, and draft/ready status.
- `campaign_approvals` — immutable decision history tied to a campaign revision.
- `contact_suppressions` — workspace-scoped email suppression with a reason and
  optional contact reference. This is a minimal future-enforcement foundation,
  not a legal-compliance claim.

Workspace, campaign, contact and lead references are enforced by foreign keys
and service-level ownership checks. Campaign children cascade with the campaign;
workspace ownership uses cascade; contact references use `RESTRICT`.

## Lifecycle

Implemented transitions:

- `draft` → `in_review` on submit, after validation.
- `in_review` → `approved` by an authorised approver other than the creator.
- `in_review` → `draft` on reject; revision increments.
- `draft`, `in_review`, `approved` → `draft` on material change; revision
  increments and approved approvals are invalidated.
- Any non-terminal status → `cancelled`.
- `active` → `paused` is modelled and exposed, but no active transition or
  sending execution exists in this batch.
- `completed` and `cancelled` are terminal and cannot be reopened.

Submission requires at least one approved recipient and a non-empty message
draft for every approved recipient. Pending recipients block submission.
Approval revalidates the same content and records the current revision.

The campaign creator cannot approve their own campaign, even if they are a
workspace Owner. Approval also requires the explicit `campaigns:approve`
permission.

## Recipient eligibility

Eligibility is evaluated separately from campaign approval and email
verification:

- Contacts must be workspace-owned.
- Missing email and risky/invalid verification are excluded.
- Workspace email suppressions exclude the recipient.
- Contacts linked to a disabled, unapproved or non-commercial external source
  are excluded.
- Unverified/unknown verification is `pending_review`, not automatically
  approved and not treated as consent.
- Verified email becomes `approved` for preparation only.
- Consent is recorded as `not_recorded`; absence of suppression is not consent.
- No jurisdiction-specific legal decision automation exists.

## Permissions

- `campaigns:read` — Owner, Admin, Campaign Manager, Sales Representative,
  Analyst.
- `campaigns:manage` — Owner, Admin, Campaign Manager.
- `campaigns:approve` — Owner and Admin only.

Every campaign, recipient, draft, approval and suppression operation is
workspace-scoped.

## API

```text
GET/POST   /workspaces/{workspace_id}/campaigns
GET/PATCH  /workspaces/{workspace_id}/campaigns/{campaign_id}
GET/POST   /workspaces/{workspace_id}/campaigns/{campaign_id}/recipients
GET        .../recipients/{recipient_id}/eligibility
POST       .../recipients/{recipient_id}/review
DELETE     .../recipients/{recipient_id}
GET/PUT    .../recipients/{recipient_id}/message-draft
POST       .../campaigns/{campaign_id}/submit-review
POST       .../campaigns/{campaign_id}/approve
POST       .../campaigns/{campaign_id}/reject
POST       .../campaigns/{campaign_id}/pause
POST       .../campaigns/{campaign_id}/cancel
GET        .../campaigns/{campaign_id}/approvals
GET/POST   /workspaces/{workspace_id}/outreach-suppressions
DELETE     /workspaces/{workspace_id}/outreach-suppressions/{id}
```

No send, schedule, SMTP delivery, IMAP or delivery-worker endpoint exists in
batch 1.4.1. Workspace SMTP sender configuration and safe connectivity tests are
documented separately in [SMTP sender accounts](sender-accounts.md); the
approval-gated delivery engine is documented in
[Campaign email delivery](email-delivery.md).

## Audit

Campaign creation/update, submission, approval/rejection, approval invalidation,
cancellation, recipient add/review/remove, message-draft saves and suppression
changes record workspace-scoped audit events. Audit metadata excludes message
bodies, credentials and unnecessary personal data.

## Known gaps before campaign sending

The approval-gated delivery engine in batch 1.4.4 addresses sender selection,
per-send eligibility, durable attempts, idempotency, retry policy and worker
execution; see [Campaign email delivery](email-delivery.md). Remaining gaps:

- Sender identity/domain verification (production delivery stays blocked).
- IMAP retrieval threading and reply association.
- Bounce/complaint ingestion updating suppressions.
- Follow-up stop conditions and reply association are covered by
  [Conversation management and stop signals](conversations.md); finite
  approval-bound follow-up execution is covered by
  [Automated follow-up sequences](follow-ups.md).
- Consent capture and jurisdiction-specific legal review.
- Frontend suppression management and richer campaign editing.
