# Clientol backend

FastAPI backend for Clientol. Batch 0.4 added identity, workspaces, memberships,
roles and tenant isolation; Batch 0.5 added Clerk JWT verification and
provisioning; Batch 0.6 added business profile, services and ICP persistence;
Batch 0.7 adds the prospect intelligence data foundation and workspace leads;
Batch 0.8 adds source governance, the connector foundation and approved-source
discovery; Batch 0.9 adds deterministic ICP assessment, evidence confidence and
duplicate review.

**Only GLEIF company/legal-entity discovery is enabled. There are no scraping,
contact-enrichment, outreach, email or billing endpoints.** Clerk configuration
is required for protected endpoints to work; without it they fail closed with
401.

## Implemented

- FastAPI foundation with `/api/v1/health` and `/api/v1/ready`
- Typed environment configuration with actionable startup errors
- Structured JSON/text logging with request IDs
- Consistent JSON error responses
- SQLAlchemy 2.x models, sessions and explicit service transactions
- Alembic migrations: baseline, identity/tenancy, business setup, intelligence, discovery and company identity revisions
- Redis and Celery worker foundation with a harmless `system.ping` task
- Clerk JWT verification using cached Clerk JWKS, issuer and authorized parties
- Internal user/identity provisioning from verified Clerk email claims
- Users, external identities, workspaces, memberships and audit events
- Business profiles, services and primary ICP persistence
- Organisations, contacts, employment history, data sources and source observations
- Workspace-scoped leads with status, priority, assignment, notes and qualification
- Explicit source licence/commercial-use governance and eligibility enforcement
- Connector contract with an approved GLEIF LEI Records connector
- Approved-source discovery search and conversion into workspace leads
- Deterministic ICP assessment with match/mismatch/unknown/unsupported criteria
- Separate identity confidence, evidence completeness, source freshness and buying-intent-unknown reporting
- Conservative duplicate review with exact/likely match basis and existing-lead detection
- Central role/permission matrix and tenant-scoped authorization dependencies
- Protected endpoints for `/me`, workspaces, business setup, lead management, assessment and discovery
- Focused pytest suite for Clerk verification, identity, workspaces, tenant isolation, business setup, prospect intelligence, assessment, duplicates and discovery
- Dockerfile and local Docker Compose stack

## Structure

```text
backend/
  app/
    main.py                 # FastAPI app factory and lifespan
    core/                   # settings, logging, errors, middleware
    db/                     # engine, session, declarative base
    models/                 # identity, workspace, business, intelligence and lead models
    schemas/                # API request/response models
    services/               # identity, workspace, business, intelligence, assessment, duplicate and lead logic
    discovery/              # connector contract, registry, GLEIF connector and service
    auth/                   # Clerk adapter, permissions, dependencies
    api/                    # health, me, workspace, business, intelligence, lead and discovery routers
    workers/                # Celery configuration and system task
  alembic/                  # baseline, identity, business, intelligence, discovery and company identity migrations
  tests/                    # focused identity/tenancy/intelligence/discovery tests
  requirements.txt
  requirements-dev.txt
  Dockerfile
  alembic.ini
```

## Local commands

Run from the repository root unless noted. See
[`docs/backend-local-development.md`](../docs/backend-local-development.md) and
[`docs/identity-and-tenancy.md`](../docs/identity-and-tenancy.md) for details.

```bash
# Install runtime and test dependencies
py -m venv backend/.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
backend\.venv\Scripts\pip install -r backend\requirements-dev.txt

# Configure (once, from the repository root)
cp .env.example .env

# Migrate and run (from backend/)
cd backend
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# Worker (from backend/)
celery -A app.workers.celery_app:celery_app worker --loglevel=INFO
# Windows: add --pool=solo
```

## Endpoints

| Method | Path | Access |
|---|---|---|
| GET | `/api/v1/health` | Public process health |
| GET | `/api/v1/ready` | Public PostgreSQL/Redis readiness |
| GET | `/api/v1/me` | Authenticated active user |
| GET | `/api/v1/workspaces` | Active workspace memberships |
| POST | `/api/v1/workspaces` | Authenticated active user |
| GET | `/api/v1/workspaces/{workspace_id}` | `workspace:read` |
| GET | `/api/v1/workspaces/{workspace_id}/members` | `members:read` |
| GET/PUT | `/api/v1/workspaces/{workspace_id}/business-profile` | `business_profile:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/services` | `services:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/services/{service_id}` | `services:read` / `manage` |
| GET/PUT | `/api/v1/workspaces/{workspace_id}/icp` | `icp:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/organisations` | `organisations:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/organisations/{organisation_id}` | `organisations:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/contacts` | `contacts:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/contacts/{contact_id}` | `contacts:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/contacts/{contact_id}/employments` | `contacts:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/data-sources` | `sources:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/source-observations` | `sources:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/leads` | `leads:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/leads/{lead_id}` | `leads:read` / `manage` |
| POST | `/api/v1/workspaces/{workspace_id}/leads/{lead_id}/qualify` | `leads:qualify` |
| GET | `/api/v1/workspaces/{workspace_id}/leads/{lead_id}/assessment` | `leads:read` |
| GET | `/api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/duplicate-candidates` | `organisations:read` |
| GET | `/api/v1/workspaces/{workspace_id}/discovery/sources` | `prospects:read` |
| POST | `/api/v1/workspaces/{workspace_id}/discovery/search` | `prospects:read` |
| POST | `/api/v1/workspaces/{workspace_id}/discovery/convert` | `leads:manage` |

`/docs` is available when `OPENAPI_DOCS_ENABLED` is true.

## Identity and authorization

- `app/auth/provider.py` contains `ClerkIdentityProvider`, the provider-neutral
  claims type and the fail-closed `UnconfiguredIdentityProvider`.
- Clerk session tokens are verified with cached Clerk JWKS, exact issuer,
  `RS256`, expiry/subject checks and configured authorized parties.
- `app/auth/dependencies.py` resolves the principal, provisions first-time
  identities, updates `last_login_at`, and resolves active workspace access.
- `app/auth/permissions.py` contains the single role/permission matrix.
- First-time provisioning requires verified `email` and `email_verified` claims.
- Existing accounts are never auto-linked by matching email; conflicts return 401.
- Suspended/deactivated users remain blocked even with a valid Clerk session.
- Tests generate RSA keys and use a fake JWKS client; they never require live
  Clerk credentials. There is no HTTP development-auth adapter.

## Tests

Tests require an isolated PostgreSQL database and refuse to run against a
database whose name does not contain `test` or that equals `DATABASE_URL`.

```bash
# From the repository root
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
cd backend
..\backend\.venv\Scripts\pytest -q
```

## Business Data Library (Admin)

The persistent Business Data Library APIs are mounted under
`/api/v1/admin/business-data-library` and require a verified Clerk principal
whose email is listed in `PLATFORM_ADMIN_EMAILS`. The allowlist is enforced
server-side and fails closed when empty.

- UTF-8 (BOM-tolerant) CSV and `.xlsx` uploads are stored privately under
  `BUSINESS_DATA_STORAGE_DIR` (default `backend/var/business-data-library`).
- Upload, mapping, validation, confirmation, retry, records, provenance,
  source governance and sync history endpoints are implemented in
  `app/api/business_library.py`.
- Celery tasks `business_library.process_import` and
  `business_library.process_due_source_syncs` are registered with beat.
- Approved-source sync configuration, pause/resume, manual runs and schedule
  sweeps record honest history. Connectors that are not implemented record an
  unavailable failed run; no scraping or unlicensed directory redistribution
  connector is included.

## Prospect discovery and the Business Data Library

Customer `POST /api/v1/workspaces/{workspace_id}/discovery/search` searches
prospecting-allowed Business Data Library records first, applies supported ICP
preferences and freshness ordering, and only invokes approved external
connectors when stored results are insufficient. All-in-one PostgreSQL
`to_tsvector` GIN indexes and structured filters support the lookup.
Workspace-scoped `prospect_search_logs` record filters, internal/external
result counts, duration and source failures; Admin monitoring is available at
`GET /api/v1/admin/business-data-library/search-activity`. Library results
convert through the existing `/discovery/convert` contract and reuse the
central organisation record, lead duplicate checks and source observations.
No personal contact information is returned in search previews; existing
contact-unlock restrictions remain unchanged.

## Configuration

Required: `DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL` and
`CELERY_RESULT_BACKEND`. Database URLs must use `postgresql+psycopg://`; Redis
URLs must use `redis://` or `rediss://`.

For authenticated requests, configure:

- `CLERK_ISSUER`
- `CLERK_JWKS_URL`
- `CLERK_AUTHORIZED_PARTIES`
- optional `CLERK_AUDIENCE`
- `CLERK_JWKS_CACHE_SECONDS` / `CLERK_JWKS_TIMEOUT_SECONDS`

Production startup fails if issuer, JWKS or authorized parties are missing.
See [Clerk setup](../docs/clerk-authentication-setup.md). Credentials use secret
types and are never logged.

Discovery configuration:

- `GLEIF_API_BASE_URL` (default `https://api.gleif.org/api/v1`)
- `DISCOVERY_HTTP_TIMEOUT_SECONDS` (default `8`, maximum `30`)
- `DISCOVERY_USER_AGENT` (identifies Clientol to approved sources)
- `DISCOVERY_MAX_RETRIES` (default `2`, maximum `5`)
- `DISCOVERY_MAX_RETRY_DELAY_SECONDS` (default `2`)
- `DISCOVERY_RATE_LIMIT_PER_MINUTE` (default `60`)
- `DISCOVERY_RATE_LIMIT_WINDOW_SECONDS` (default `60`)
- `DISCOVERY_RATE_LIMIT_REDIS_TIMEOUT_SECONDS` (default `1`)

Shared rate limiting uses the existing Redis infrastructure. If Redis is
unavailable, discovery fails closed rather than bypassing the provider limit.
GLEIF requires no API key. Pending/disabled sources never execute.

## Conventions

- Domain logic belongs in services, not routers or the frontend.
- Every workspace-owned table must have `workspace_id` and a tenant index.
- Authorisation comes from `get_workspace_access` /
  `require_workspace_permission`, never from client-supplied workspace IDs.
- Schema changes go through Alembic; `create_all()` is not used.
- Background jobs must be idempotent and safe to retry.
- No secrets in code, fixtures, logs or Compose files.
