# Inbound mailbox accounts and IMAP retrieval

Batch 1.4.3 adds workspace-scoped IMAP mailbox accounts, read-only connectivity
tests, bounded message retrieval and inbound-message snapshots.

It does not send email, schedule delivery, run background polling, download
attachments, classify replies with AI or execute follow-ups.

## Data model

### `mailbox_accounts`

- Workspace ownership and optional link to an SMTP `sender_accounts` row.
- Label, IMAP host/port, security and authentication modes.
- Username, AES-GCM encrypted credential envelope and key id.
- Mailbox/folder, default `INBOX`.
- Separate connectivity status, account status, last test/success/failure.
- Separate last-retrieval timestamp, message count and safe retrieval error.
- Creator/updater membership and timestamps.

### `inbound_messages`

- Workspace and mailbox ownership.
- `uidvalidity` and `uid`, unique per mailbox/UID generation.
- Message-ID, In-Reply-To and References.
- From/To/Cc snapshots.
- Subject, message date and bounded plain-text body.
- Size, processing status and safe parse-error category/message.
- Optional matched workspace contact and sender account.
- Retrieval timestamp.

Attachments, HTML bodies and raw IMAP transcripts are not stored.

## Credential and network security

The existing AES-GCM `CredentialCipher` is reused. The key comes only from
`EMAIL_CREDENTIAL_ENCRYPTION_KEY`; credentials are decrypted only inside the
server-side IMAP test/retrieval path. No API response contains credentials.

The existing destination-validation policy is reused:

- private, loopback, link-local, reserved, multicast and unspecified addresses
  are blocked by default;
- private targets require `SMTP_ALLOW_PRIVATE_HOSTS=true` and development/test;
- plaintext IMAP requires `IMAP_ALLOW_PLAINTEXT=true` and a local/private target
  in development/test;
- implicit TLS and STARTTLS use strict certificate validation;
- no downgrade to plaintext occurs.

DNS rebinding and infrastructure egress allow-listing remain residual
infrastructure risks.

## Connection test and retrieval

A connection test:

1. Validates configuration and destination.
2. Decrypts credentials server-side.
3. Connects using implicit TLS or STARTTLS.
4. Authenticates.
5. Selects the configured mailbox with `readonly=True`.
6. Disconnects.

It never sends email, changes flags, moves/deletes messages or retrieves message
bodies. A successful test does not imply retrieval has occurred.

Manual retrieval is explicit and bounded by:

- `IMAP_MAX_MESSAGES_PER_RETRIEVAL`
- `IMAP_MAX_MESSAGE_SIZE_BYTES`
- `IMAP_MAX_TEXT_CHARS`
- `IMAP_CONNECTION_TIMEOUT_SECONDS`

It selects read-only, uses `UIDVALIDITY` and UID, fetches headers/full content
with `BODY.PEEK`, extracts plain text only, skips attachments, and records
oversized or malformed messages as failed snapshots without aborting the run.
Repeated retrieval does not duplicate records. A changed UIDVALIDITY starts a
new identity generation; old UIDs are never reused as identifiers.

## Contact association

- Inbound From addresses are matched only to workspace-owned contacts.
- Recipient addresses may identify a linked/known SMTP sender account.
- Unmatched messages remain available for review.
- Retrieval also runs conversation association using threading headers and
  accepted delivery-attempt evidence; see
  [Conversation management and stop signals](conversations.md). Association
  never infers a campaign or contact without workspace-scoped evidence, and
  ambiguous/unmatched messages are preserved for human review.

## Permissions

- `mailbox_accounts:read` / `test` — Owner, Admin, Campaign Manager.
- `mailbox_accounts:manage` — Owner, Admin.
- `inbound_messages:read` — Owner, Admin, Campaign Manager, Sales Representative.
- `inbound_messages:retrieve` — Owner, Admin.

All records are workspace-scoped.

## API

```text
GET/POST   /workspaces/{workspace_id}/mailbox-accounts
GET/PATCH  /workspaces/{workspace_id}/mailbox-accounts/{account_id}
PUT        /workspaces/{workspace_id}/mailbox-accounts/{account_id}/credentials
POST       /workspaces/{workspace_id}/mailbox-accounts/{account_id}/test
POST       /workspaces/{workspace_id}/mailbox-accounts/{account_id}/suspend
POST       /workspaces/{workspace_id}/mailbox-accounts/{account_id}/reactivate
POST       /workspaces/{workspace_id}/mailbox-accounts/{account_id}/retrieve
GET        /workspaces/{workspace_id}/inbound-messages
GET        /workspaces/{workspace_id}/inbound-messages/{message_id}
```

## Remaining work

- Background polling schedules and mailbox workers.
- Policy-driven retention/deletion.
- Attachment download with explicit limits.
- Conservative rule-based reply classification and manual classification are
  covered by [Conversation management and stop signals](conversations.md).
- Campaign-recipient association and follow-up stop signals are recorded in
  conversations and block follow-up in the delivery gate.
- Sender-domain verification.
- Infrastructure egress allow-listing and DNS-pinning strategy.
