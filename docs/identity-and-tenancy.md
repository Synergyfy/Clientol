# Identity, workspaces and tenant isolation

Batch 0.4 introduces the provider-neutral identity layer, workspace
memberships, roles, audit events and the tenant-authorization boundary.

## Authentication-provider boundary

No identity provider has been selected. The backend therefore includes **no
login endpoint, no password authentication and no provider-specific SDK**.

- `app/auth/provider.py` defines `ExternalIdentityClaims` and the
  `IdentityProvider` protocol.
- The default `UnconfiguredIdentityProvider` never returns claims.
- Protected endpoints resolve the current principal through
  `get_current_principal`; when no valid identity exists they return **401**.
- Unknown provider identities are rejected. Client-supplied user IDs, emails,
  roles, workspace membership claims and workspace IDs are never trusted.
- External identity subjects are mapped to internal users through
  `external_identities`; email is not used to auto-link accounts.
- A future OIDC adapter must validate issuer, audience, signature, expiry,
  nonce/state where applicable and other provider requirements before
  returning claims. The adapter must not trust arbitrary request headers.

A production adapter can be introduced later by changing the dependency
returned by `get_identity_provider`. No development header-based or
password-based authentication adapter exists.

### Outstanding provider decisions

- Provider selection (Auth0, Clerk, Cognito, Supabase Auth or another managed
  OIDC/OAuth service)
- Issuer/discovery URL, client ID and client secret management
- Login/logout flow and redirect URIs
- Session strategy (HttpOnly cookie with BFF, server-side sessions, or
  short-lived access + rotating refresh tokens)
- Email verification and account-linking policy
- MFA and step-up authentication requirements
- Token revocation, logout propagation and JWKS caching
- User provisioning policy for first login
- Frontend session integration

These decisions must not be made implicitly by adding a second auth system.

## Data model

| Table | Purpose | Key constraints |
|---|---|---|
| `users` | Internal Clientol user | UUID PK, unique `normalized_email`, status |
| `external_identities` | Provider identity mapping | Unique `(provider, provider_subject)`, FK `user_id` |
| `workspaces` | Tenant/workspace | UUID PK, unique `slug`, status |
| `workspace_memberships` | User-to-workspace access | Unique `(workspace_id, user_id)`, role, status |
| `audit_events` | Security-relevant events | Append-only, optional workspace/actor FKs |

Important behaviour:

- Emails are normalized with Unicode NFKC, trimming and case folding. The
  original email is retained; `normalized_email` is the unique comparison key.
- A user can have multiple external identities.
- A provider subject is not an internal user ID and is never exposed in API
  responses.
- Users can be `active`, `suspended` or `deactivated`. Only active users pass
  authentication.
- Workspaces can be `active` or `suspended`.
- Memberships can be `active`, `invited` or `suspended`. Only active
  memberships authorise access. Invitation workflows are not exposed yet.
- Audit events store event type, target identifiers, actor/workspace IDs and
  minimal structured data. They never store passwords, tokens, provider
  subjects or unnecessary personal information.
- `last_login_at` exists but is not populated until a provider/session layer
  decides what constitutes a login.

## Roles and permissions

Defined centrally in `app/auth/permissions.py`.

| Permission | Owner | Admin | Campaign Manager | Sales Rep | Analyst | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `workspace:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `workspace:update` | ✓ | ✓ | | | | |
| `workspace:delete` | ✓ | | | | | |
| `workspace:transfer_ownership` | ✓ | | | | | |
| `members:read` | ✓ | ✓ | | | | |
| `members:invite` | ✓ | ✓ | | | | |
| `members:update_role` | ✓ | ✓ | | | | |
| `members:suspend` | ✓ | ✓ | | | | |
| `campaigns:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `campaigns:manage` | ✓ | ✓ | ✓ | | | |
| `prospects:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `prospects:manage` | ✓ | ✓ | | ✓ | | |
| `conversations:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `conversations:manage` | ✓ | ✓ | | ✓ | | |
| `opportunities:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `opportunities:manage` | ✓ | ✓ | | ✓ | | |
| `analytics:read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `audit:read` | ✓ | ✓ | | | | |

Owner has all permissions. Admin has all permissions except workspace deletion
and ownership transfer. Viewer is intentionally the most restricted role.

## Tenant isolation rules

1. Authentication establishes an internal user through a validated provider
   identity.
2. Workspace access is resolved from the authenticated user plus the path
   `workspace_id`; the client cannot substitute a user, role or membership.
3. `get_workspace_access` (in `app/auth/dependencies.py`) calls the canonical
   query in `app/services/workspace.py`, which requires:
   - active workspace,
   - active membership,
   - matching authenticated user.
4. A missing membership, suspended membership and suspended workspace return
   **404** so workspace existence is not disclosed.
5. Routes then require an explicit permission through
   `require_workspace_permission(...)` or `require_workspace_owner`.
6. Request state is not stored globally. The authenticated principal and
   workspace access object are request-scoped dependencies.
7. Services receive an authorised workspace/workspace ID; they never infer
   tenancy from global state.

### Required pattern for future workspace-scoped tables

Every workspace-owned table must include a non-null `workspace_id` foreign key
and an index suitable for tenant queries, for example:

```text
Index("ix_<table>_workspace_id", "workspace_id")
```

Every endpoint must resolve access before calling a service:

```python
access: WorkspaceAccess = Depends(
    require_workspace_permission(Permission.PROSPECTS_READ)
)
items = list_items(db, workspace_id=access.workspace.id)
```

Every service query must include `workspace_id == access.workspace.id`.
Never accept `workspace_id` from a request body, query string or client claim
as proof of access. For writes, use the authorised access object, not a
client-provided tenant identifier.

### Row-level security

PostgreSQL RLS was not introduced. The application currently uses one
database role, explicit service queries and request-scoped authorization
dependencies. This keeps migrations and local development simple.

RLS would add database-level defense in depth, but requires a separate
database role/session variable strategy, careful policy management and
testing for every table. It should be considered later as an additional
boundary, not as a replacement for the explicit checks above.

## API endpoints

| Method | Path | Authentication | Permission |
|---|---|---|---|
| GET | `/api/v1/me` | Required | Authenticated active user |
| GET | `/api/v1/workspaces` | Required | Active memberships only |
| POST | `/api/v1/workspaces` | Required | Authenticated active user |
| GET | `/api/v1/workspaces/{workspace_id}` | Required | `workspace:read` |
| GET | `/api/v1/workspaces/{workspace_id}/members` | Required | `members:read` |

With no provider configured, all protected endpoints return **401**. Health
and readiness remain public operational endpoints.

Workspace creation accepts only `name` and optional `slug`; unknown fields such
as `role` or `user_id` are rejected. The initial Owner membership and audit
events are committed in the same transaction as the workspace.

## Migrations

The existing baseline is preserved. The identity migration is:

```text
0001_baseline -> 0002_identity_workspaces (head)
```

Commands (from `backend/`):

```bash
alembic upgrade head
alembic current
alembic check
alembic downgrade base
alembic upgrade head
```

## Automated tests

Tests require a dedicated PostgreSQL database. They refuse to run when
`TEST_DATABASE_URL` is missing, when its database name does not contain
`test`, or when it equals `DATABASE_URL`.

Create a test database once:

```sql
CREATE DATABASE clientol_test OWNER clientol;
```

Run from the repository root:

```bash
backend\.venv\Scripts\pip install -r backend\requirements-dev.txt
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
cd backend
..\backend\.venv\Scripts\pytest -q
```

The test fixture applies Alembic migrations to the test database and truncates
identity/tenancy tables between tests. Tests do not use Redis, Celery or an
external identity provider. Authentication is supplied through a test-only
FastAPI dependency override; there is no HTTP development-auth adapter.

## Known limitations

- No production identity provider or session integration
- No login, registration, logout, password reset or email verification
- No invitation endpoints or ownership transfer
- No role-management or membership-suspension endpoints
- Internal membership mutation services do not yet enforce last-owner
  protection; no such endpoint is exposed
- `last_login_at` is not populated yet
- No rate limiting on workspace creation
- No PostgreSQL RLS
- No frontend authentication or API integration
- Concurrency races are handled by database uniqueness constraints, but the
  test suite does not include parallel stress tests
