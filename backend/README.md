# Clientol backend

FastAPI backend for Clientol. Batch 0.4 adds provider-neutral identity,
workspaces, memberships, roles and the tenant-authorization boundary.

**No production identity provider is configured and there are no business
domain endpoints yet.** Protected identity/workspace endpoints return 401
until a managed OIDC/OAuth adapter is implemented.

## Implemented

- FastAPI foundation with `/api/v1/health` and `/api/v1/ready`
- Typed environment configuration with actionable startup errors
- Structured JSON/text logging with request IDs
- Consistent JSON error responses
- SQLAlchemy 2.x models, sessions and explicit service transactions
- Alembic migrations: empty baseline and identity/tenancy revision
- Redis and Celery worker foundation with a harmless `system.ping` task
- Provider-neutral identity boundary and fail-closed authentication
- Users, external identities, workspaces, memberships and audit events
- Central role/permission matrix and tenant-scoped authorization dependencies
- Protected endpoints for `/me` and workspaces
- Focused pytest suite for identity, workspace and tenant isolation
- Dockerfile and local Docker Compose stack

## Structure

```text
backend/
  app/
    main.py                 # FastAPI app factory and lifespan
    core/                   # settings, logging, errors, middleware
    db/                     # engine, session, declarative base
    models/                 # identity, workspace and audit models
    schemas/                # API request/response models
    services/               # identity, workspace and audit business logic
    auth/                   # provider boundary, permissions, dependencies
    api/                    # health, me and workspace routers
    workers/                # Celery configuration and system task
  alembic/                  # baseline + identity/workspace migrations
  tests/                    # focused identity/tenancy tests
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

`/docs` is available when `OPENAPI_DOCS_ENABLED` is true.

## Identity and authorization

- `app/auth/provider.py` is the provider-neutral boundary.
- The default `UnconfiguredIdentityProvider` returns no claims, so protected
  routes fail closed.
- `app/auth/dependencies.py` resolves the principal, active workspace
  membership and permissions.
- `app/auth/permissions.py` contains the single role/permission matrix.
- Unknown external identities are rejected; email is never used to auto-link.
- The test suite injects a fake provider through FastAPI dependency overrides.
  There is no HTTP development-auth fallback.

## Tests

Tests require an isolated PostgreSQL database and refuse to run against a
database whose name does not contain `test` or that equals `DATABASE_URL`.

```bash
# From the repository root
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
cd backend
..\backend\.venv\Scripts\pytest -q
```

## Configuration

Required: `DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL` and
`CELERY_RESULT_BACKEND`. Database URLs must use `postgresql+psycopg://`; Redis
URLs must use `redis://` or `rediss://`. Credentials use secret types and are
never logged.

## Conventions

- Domain logic belongs in services, not routers or the frontend.
- Every workspace-owned table must have `workspace_id` and a tenant index.
- Authorisation comes from `get_workspace_access` /
  `require_workspace_permission`, never from client-supplied workspace IDs.
- Schema changes go through Alembic; `create_all()` is not used.
- Background jobs must be idempotent and safe to retry.
- No secrets in code, fixtures, logs or Compose files.
