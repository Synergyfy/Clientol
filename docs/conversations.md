# Conversation management, reply association and stop signals

Batch 1.4.5 adds workspace-scoped conversations over existing inbound-message
and delivery-attempt evidence. It performs evidence-based threading, preserves
ambiguous or unmatched messages for human review, supports manual reply
classification, and blocks follow-up when a reply or explicit no-contact signal
is recorded.

It does **not** generate AI replies or negotiation content, accept contracts or
attachments, classify replies with AI, or connect to real IMAP/SMTP providers.
All validation uses fakes and local fixtures. Batch 1.4.6 wires these stop
signals into finite follow-up execution; see
[Automated follow-up sequences](follow-ups.md).

## Data model

Batch 1.4.5 adds three tables and one nullable inbound reference:

- `conversations` — workspace-owned thread summary with optional contact,
  organisation, campaign, campaign recipient and mailbox account; subject,
  deduplicated participant addresses, workflow status, association status,
  review flag/notes and last message/inbound/outbound timestamps.
- `conversation_messages` — the evidence link between a conversation and an
  inbound message or delivery attempt. It stores direction, normalised and
  original Message-ID values, occurrence time and association status. It does
  **not** duplicate message content or create a second outbound-message store.
- `reply_classifications` — per-conversation/per-inbound-message reply category,
  source (`manual` or `rule`), optional confidence and notes, and reviewer
  membership. Re-classifying the same target corrects the existing record.
- `inbound_messages.conversation_id` — nullable link to the conversation that
  owns the inbound snapshot.

Message bodies and headers continue to come from `inbound_messages`; outbound
evidence and delivery status continue to come from `delivery_attempts`.
Responses mark missing source content as unavailable rather than inventing it.

### Conversation statuses

`open`, `awaiting_reply`, `replied`, `needs_review`, `closed`.

### Association statuses

`linked`, `unmatched`, `ambiguous`, `reviewed`.

## Inbound association

Inbound association runs inside the existing mailbox retrieval path, in the
same transaction as storing the inbound snapshot. It is idempotent for repeated
retrieval of the same inbound record.

Evidence is considered only when workspace-scoped:

1. `In-Reply-To` matching the Message-ID or SMTP Message-ID of an **accepted**
   delivery attempt, or an already-associated inbound message.
2. An exact Message-ID matching an already-stored inbound message.
3. `References` matching accepted outbound delivery attempts or associated
   inbound messages.
4. A single workspace contact conversation, used only when header evidence finds
   no match. Multiple contact conversations are treated as ambiguous.

Association rules:

- Matching outbound evidence links the inbound reply to the recipient's
  conversation (creating an `awaiting_reply` conversation when the outbound
  attempt was not linked first).
- Accepted outbound attempts are linked as outbound evidence when the
  conversation is associated. Non-accepted attempts (failed, blocked, uncertain,
  cancelled, pending) never create conversations and never change real attempt
  statuses.
- Several distinct plausible conversations, conflicting campaign evidence, or
  multiple contact-only candidates create a new conversation with
  `association_status=ambiguous`, `needs_review=true`, and no campaign/recipient
  applied. Existing recipients are left untouched.
- No reliable evidence creates a conversation with `association_status=unmatched`
  and `needs_review=true`, preserving the inbound message and its participants.
- Existing linked conversations are not merged or guessed. A manual resolution
  moves the conversation to `association_status=reviewed` and clears
  `needs_review`.

## Outbound evidence and SMTP wording

Only an SMTP-accepted attempt is evidence that a message was submitted. SMTP
acceptance means **accepted for processing**, not inbox delivery. Unaccepted
attempts can be linked only where reliable thread evidence already established a
conversation, and their actual status is preserved. The UI and API expose
failure/uncertain states as such; they are never shown as sent.

## Reply classification

Classification is manual or conservative rule-based only. No AI classifier is
used.

Rule classification currently detects explicit unsubscribe/no-contact language
in the subject or body (for example "unsubscribe", "opt out", "do not contact",
"remove me from", "no more emails", "never contact me") and records
`unsubscribe` with source `rule` and confidence `0.9`.

Manual classification records or corrects a classification for a conversation
or a specific inbound message belonging to it. Manual categories cover positive
interest, negative response, referral, request information, out of office,
unsubscribe, complaint, bounce/delivery failure and uncertain. Recording a
manual `uncertain` classification returns the conversation to `needs_review`.

## Stop signals and follow-up blocking

- A reliably associated reply marks the campaign recipient `replied`, sets
  `follow_up_blocked` with a reason and timestamp, and cancels that recipient's
  scheduled follow-up runs and pending/retry-scheduled follow-up attempts.
- Explicit unsubscribe/no-contact language marks the recipient `opted_out`,
  blocks follow-up, creates a workspace contact suppression and stops scheduled
  follow-ups. The conversation is flagged `needs_review` for confirmation.
- A manual no-contact decision records a manual `unsubscribe` classification,
  marks the recipient `opted_out`, blocks follow-up, creates a workspace
  suppression, closes the conversation and stops scheduled follow-ups. When
  there is no campaign recipient or contact, the first preserved participant
  address is suppressed.
- Manual classification of `unsubscribe`/`complaint` blocks follow-up as
  `opted_out` and creates a suppression; `bounce_delivery_failure` blocks as
  `excluded`; other confirmed non-`uncertain` categories block as `replied`.
  `uncertain` keeps `needs_review` and does not stop follow-ups.
- Resolving an ambiguous/unmatched conversation to a recipient blocks that
  recipient's follow-ups when the conversation already carries inbound
  evidence. Ambiguous/unmatched associations with no recipient applied never
  stop a recipient.
- An in-flight `sending` follow-up attempt is not overwritten; its outcome is
  resolved by the delivery worker/recovery path.
- The pre-send delivery gate checks follow-up blocking before general recipient
  eligibility. Blocked recipients are permanently rejected; unsubscribe/
  no-contact/suppression causes map to the `suppressed` failure category.
  Finite follow-up scheduling and gate details are in
  [Automated follow-up sequences](follow-ups.md).

## Workflow operations

- Update status (`open`, `awaiting_reply`, `replied`, `needs_review`). A closed
  conversation can only be reopened to `open`; other status transitions from
  `closed` conflict.
- Mark for review with an optional note. Review, resolve, classify and no-contact
  operations are rejected with `409` for closed conversations.
- Resolve association by selecting workspace-owned contact, campaign and/or
  campaign recipient. Campaign/recipient/contact mismatches return `422`; closed
  conversations return `409`.
- Unknown or cross-workspace conversation IDs return `404`.

## API

```text
GET    /workspaces/{workspace_id}/conversations
GET    /workspaces/{workspace_id}/conversations/{conversation_id}
GET    /workspaces/{workspace_id}/conversations/{conversation_id}/messages
GET    /workspaces/{workspace_id}/conversations/{conversation_id}/classifications
GET    /workspaces/{workspace_id}/conversations/{conversation_id}/audit
PATCH  /workspaces/{workspace_id}/conversations/{conversation_id}/status
POST   /workspaces/{workspace_id}/conversations/{conversation_id}/review
POST   /workspaces/{workspace_id}/conversations/{conversation_id}/resolve-association
POST   /workspaces/{workspace_id}/conversations/{conversation_id}/classifications
POST   /workspaces/{workspace_id}/conversations/{conversation_id}/no-contact
```

List filters: `status`, `association_status`, `contact_id`, `campaign_id`,
`organisation_id`, `needs_review`, plus `limit`/`offset`. List responses expose
`X-Total-Count`, `X-Limit` and `X-Offset` headers.

## Permissions

- `conversations:read` — Owner, Admin, Campaign Manager, Sales Representative,
  Analyst.
- `conversations:manage` — Owner, Admin, Sales Representative.

Viewer has no conversation access. All records, filters and lookups are
workspace-scoped.

## Audit

Conversation creation, status changes, review marking, association resolution,
classification recording/correction and manual no-contact decisions record
workspace-scoped audit events. Audit payloads exclude conversation message
bodies, headers and credentials.

## Frontend

The `/conversations` workspace route lists conversations with status,
association, priority and message counts, supports filters, and shows a detail
panel with messages, classifications, review/resolve actions, status changes,
manual classification and no-contact confirmation. Navigation exposes
Conversations to roles with `conversations:read`; proxy and route protection
enforce the same permission.

Response content for a follow-up-linked outbound attempt renders the step's
template instead of repeating the initial campaign draft.

## Remaining gaps

- Whole-sequence replacement is refused once follow-ups are scheduled; there
  is no in-place migration of scheduled templates.
- Sender identity/domain verification still blocks production delivery.
- Automatic bounce/complaint mailbox ingestion and classification refinement.
- Attachment parsing/retention and advanced mailbox-client features.
- No AI-generated replies, negotiation or contract acceptance.
