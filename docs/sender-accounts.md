# SMTP sender accounts

Batch 1.4.2 adds workspace-scoped SMTP sender-account configuration, encrypted
credentials and safe connectivity testing. It does not send email, schedule
delivery, run a delivery worker or implement IMAP.

## Data model

`sender_accounts` stores:

- workspace ownership;
- account label and From identity;
- SMTP host/port and STARTTLS, implicit TLS or restricted plaintext mode;
- no-auth or password-auth mode;
- username and encrypted credential envelope;
- credential key id;
- separate connection status (`pending_configuration`, `untested`, `connected`,
  `failed`);
- separate account status (`active`, `suspended`);
- sender identity status (`not_verified`);
- last test, last success, safe failure category/message;
- creator/updater membership and timestamps.

No SMTP password or credential envelope is returned by any API response.

## Credential encryption

- AES-256-GCM with a fresh 12-byte nonce per encryption.
- Key comes only from `EMAIL_CREDENTIAL_ENCRYPTION_KEY`, a base64url-encoded
  32-byte key. It is never stored in PostgreSQL or Git.
- Envelope metadata includes version and `EMAIL_CREDENTIAL_KEY_ID` for future
  rotation.
- Missing/invalid keys fail closed. Credentials are decrypted only in the
  server-side connection-test path.
- Generate a local development key with:

```powershell
python -c "import base64,secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

Production keys must come from a managed secret store. The current design uses
one active key id; multi-key rotation is a later capability.

## SMTP validation and SSRF

- Host syntax and port are validated.
- Hostnames are resolved and private, loopback, link-local, reserved,
  multicast and unspecified addresses are rejected by default.
- Private targets are permitted only when `SMTP_ALLOW_PRIVATE_HOSTS=true` and
  the environment is development or test.
- Plaintext SMTP is permitted only when `SMTP_ALLOW_PLAINTEXT=true`, the
  environment is development or test, and the target is local/private.
- STARTTLS and implicit TLS use the platform default TLS context with
  certificate validation.
- No automatic downgrade from TLS to plaintext is possible.
- Connection and socket operations use a bounded
  `SMTP_CONNECTION_TIMEOUT_SECONDS`.
- DNS rebinding and all network egress remain constrained by infrastructure
  firewall/egress policy; the application check is not a substitute for
  network-level restrictions.

## Connection testing

The test opens the configured SMTP connection, performs `EHLO`, STARTTLS when
configured, authenticates when configured, then closes the connection. It never
calls `sendmail`, submits message content or requests delivery.

Safe failure categories:

- `dns_resolution`
- `connection_refused`
- `connection_timeout`
- `tls_failure`
- `authentication_failure`
- `server_rejection`
- `invalid_configuration`
- `encryption_configuration`
- `connection_error`
- `unknown`

No raw SMTP transcript, credential, stack trace or certificate detail is
returned.

## Status rules

- A newly created account is not usable merely because it exists.
- A successful connection test sets `connected` but leaves sender identity
  `not_verified`.
- Configuration or credential changes reset connection status to `untested` or
  `pending_configuration`.
- Failed tests never activate an account.
- Suspended accounts cannot be used for future campaign execution.
- Reactivation validates configuration and decryptability but does not claim
  connectivity or sender identity ownership.

## Permissions

- `sender_accounts:read` — Owner, Admin, Campaign Manager.
- `sender_accounts:manage` — Owner, Admin.
- `sender_accounts:test` — Owner, Admin, Campaign Manager.

Sales Representatives, Analysts and Viewers have no sender-account access.

## API

```text
GET/POST   /workspaces/{workspace_id}/sender-accounts
GET/PATCH  /workspaces/{workspace_id}/sender-accounts/{account_id}
PUT        /workspaces/{workspace_id}/sender-accounts/{account_id}/credentials
POST       /workspaces/{workspace_id}/sender-accounts/{account_id}/test
POST       /workspaces/{workspace_id}/sender-accounts/{account_id}/suspend
POST       /workspaces/{workspace_id}/sender-accounts/{account_id}/reactivate
```

## Remaining gaps

- Sender-domain/From-address verification via DNS or provider evidence.
- Campaign selection of a connected sender account.
- Actual message delivery, delivery records and idempotency.
- Scheduling and worker execution.
- IMAP retrieval, threading and reply association.
- Credential key rotation across multiple active key ids.
- Network egress allow-listing at the infrastructure layer.
