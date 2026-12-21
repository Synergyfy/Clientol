# Backend local development

This guide covers the backend foundation (Batch 0.3), identity/tenancy
(Batch 0.4) and Clerk JWT verification/provisioning (Batch 0.5). See
[Clerk authentication setup](clerk-authentication-setup.md) for provider and
token-claim configuration.

## Prerequisites

- Python 3.11 or newer
- PostgreSQL 17 (local service or Compose)
- Redis 7 (local service or Compose)
- Docker with Compose for the containerised option

## 1. Configuration

From the repository root:

```bash
cp .env.example .env
```

Set at least:

- `POSTGRES_PASSWORD` (local value; never commit it)
- `DATABASE_URL` (host-based development)
- `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`
- `CLERK_ISSUER`, `CLERK_JWKS_URL`, `CLERK_AUTHORIZED_PARTIES` for protected
  backend requests

Clerk session tokens must include `email` and verified `email_verified` claims
for first-time provisioning. `.env` is ignored by Git. `.env.example` contains
placeholders only.

The backend loads `<repo>/.env` and then `<repo>/backend/.env`, with the latter
taking precedence. Docker Compose supplies environment variables directly and
overrides database/Redis hostnames for the container network.

## 2. Python environment

From the repository root:

```bash
py -m venv backend/.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
```

On POSIX:

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
```

Activate the environment if preferred. The virtual environment is ignored by
Git.

## 3. PostgreSQL

Create a local role and database if they do not exist:

```sql
CREATE USER clientol WITH PASSWORD 'replace-with-a-local-development-password';
CREATE DATABASE clientol OWNER clientol;
```

The placeholder password must be replaced. If it contains URL-reserved
characters (`@`, `:`, `/`, `#`, `%`), percent-encode it in `DATABASE_URL`.

## 4. Migrations

Run from `backend/`:

```bash
alembic upgrade head
alembic current
```

The baseline revision is empty by design. The identity migration creates
users, external identities, workspaces, memberships and audit events. The
business setup migration creates business profiles, services and ICP profiles.
The prospect intelligence migration creates organisations, contacts, employment
relationships, data sources, source observations and workspace leads. The
discovery migration adds source-governance fields, organisation registration
fields and the approved GLEIF source seed. The company identity migration adds
LEI, registration authority, registration status and normalized legal entity
status with backfill from existing GLEIF observations.
Do not use `Base.metadata.create_all()` as a schema-management mechanism.

Useful commands:

```bash
alembic history
alembic upgrade head
alembic check
alembic downgrade base
alembic upgrade head
alembic revision --autogenerate -m "describe change"
```

The test suite applies migrations to `TEST_DATABASE_URL` automatically. It
never uses `DATABASE_URL` as the test database.

## 5. API

From `backend/`:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health: <http://127.0.0.1:8000/api/v1/health>
- Readiness: <http://127.0.0.1:8000/api/v1/ready>
- OpenAPI UI: <http://127.0.0.1:8000/docs>

Protected endpoints require a valid Clerk bearer token:

- `GET /api/v1/me`
- `GET /api/v1/workspaces`
- `POST /api/v1/workspaces`
- `GET /api/v1/workspaces/{workspace_id}`
- `GET /api/v1/workspaces/{workspace_id}/members`
- `/business-profile`, `/services` and `/icp` business setup endpoints
- `/organisations`, `/contacts`, `/employments`, `/data-sources`,
  `/source-observations` and `/leads` prospect intelligence endpoints
- `/discovery/sources`, `/discovery/search` and `/discovery/convert` endpoints

If Clerk is not configured in development, these endpoints fail closed with
**401**. Production startup requires Clerk issuer/JWKS/authorized-party
configuration. See [Clerk authentication setup](clerk-authentication-setup.md)
and [identity and tenancy](identity-and-tenancy.md).

Readiness returns HTTP 503 when PostgreSQL or Redis is unavailable. The health
endpoint does not check dependencies.

```bash
curl -i http://127.0.0.1:8000/api/v1/health
curl -i http://127.0.0.1:8000/api/v1/ready
```

Every response includes `X-Request-ID`. Errors use this shape:

```json
{
  "error": {
    "code": "not_found",
    "message": "Not Found"
  },
  "request_id": "..."
}
```

## 6. Celery worker

From `backend/`:

```bash
celery -A app.workers.celery_app:celery_app worker --loglevel=INFO
```

On Windows, Celery's prefork pool is unsupported; use:

```bash
celery -A app.workers.celery_app:celery_app worker --loglevel=INFO --pool=solo
```

Verify the harmless system task:

```bash
python -c "from app.workers.tasks.system import system_ping; result = system_ping.delay(); print(result.get(timeout=10))"
```

Expected result contains `"status": "ok"`, the task ID and a timestamp.

## 7. Docker Compose

From the repository root:

```bash
docker compose --env-file .env -f infra/docker-compose.yml up --build -d
docker compose --env-file .env -f infra/docker-compose.yml run --rm api alembic upgrade head
docker compose --env-file .env -f infra/docker-compose.yml ps
```

The API is available at <http://127.0.0.1:8000>. PostgreSQL and Redis are
internal to the Compose network and are not published to the host.

Stop the stack with:

```bash
docker compose --env-file .env -f infra/docker-compose.yml down
```

Add `-v` only when you intend to delete local database and Redis data.

## 8. Backend tests

Tests require a dedicated PostgreSQL database. They refuse to run when:

- `TEST_DATABASE_URL` is not set,
- the database name does not contain `test`, or
- it is identical to `DATABASE_URL`.

Create the test database once:

```sql
CREATE DATABASE clientol_test OWNER clientol;
```

Install test dependencies and run from the repository root:

```bash
backend\.venv\Scripts\pip install -r backend\requirements-dev.txt
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
cd backend
..\backend\.venv\Scripts\pytest -q
```

The fixture applies Alembic migrations to the test database and truncates the
identity/tenancy tables between tests. Redis, Celery and an external identity
provider are not required. Authentication is supplied only through FastAPI
dependency overrides inside the test suite; there is no HTTP development-auth
fallback.

### Permission contract check

`shared/permission-contract.json` is the canonical role and permission contract
used by the frontend visibility helper. The backend contract test compares it
with `backend/app/auth/permissions.py` and fails on missing roles, missing or
unexpected permissions, or duplicate entries:

```powershell
cd backend
..\backend\.venv\Scripts\python.exe -m pytest tests\test_permission_contract.py -q
```

The frontend helper is only for UI state. Backend authorization remains the
security authority.

## 9. Common issues

**"Backend configuration is invalid"**
: A required environment variable is missing or malformed. Copy `.env.example`
  to `.env` and set `DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL` and
  `CELERY_RESULT_BACKEND`.

**Readiness returns 503**
: Check PostgreSQL and Redis. Read the `checks` object in the response and the
  structured API logs. The health endpoint should still return 200.

**PostgreSQL authentication failed**
: Verify the role, password and database. Check `POSTGRES_HOST`/`POSTGRES_PORT`
  and `DATABASE_URL`. If the password has special characters, percent-encode it.

**Redis connection refused**
: Start Redis or confirm the URL/port. Compose uses the `redis` service name
  internally; host-based runs use `localhost`.

**Compose says the env file is missing**
: Run the command from the repository root and pass `--env-file .env` as shown
  above. Compose also loads `../.env` into the API/worker containers.

**Port 8000 already in use**
: Stop the other process or change the published port in
  `infra/docker-compose.yml`. Do not change application defaults just for one
  machine.

**Alembic cannot import `app`**
: Run Alembic from `backend/`. `prepend_sys_path` is set to that directory.

**Celery exits immediately on Windows**
: Add `--pool=solo`. The default prefork pool is not supported on Windows.

**Logs are hard to read locally**
: Set `LOG_FORMAT=text` in `.env`. JSON is the default for structured logs.

**Protected endpoints return 401**
: Check `CLERK_ISSUER`, `CLERK_JWKS_URL` and that the token's `azp` matches
  `CLERK_AUTHORIZED_PARTIES`. First-time users also need `email` and
  `email_verified: true` session-token claims. If Clerk is intentionally
  unconfigured in development, 401 is expected fail-closed behaviour. See
  [Clerk authentication setup](clerk-authentication-setup.md).

**Tests refuse to run**
: Set `TEST_DATABASE_URL` to an isolated database whose name contains `test`,
  and make sure it differs from `DATABASE_URL`. The suite will not run against
  a production-looking database.

## 10. Security notes

- Clerk is the sole identity provider. Do not expose this API without valid
  Clerk issuer/JWKS/authorized-party configuration.
- `CLERK_SECRET_KEY` is frontend-server-only and must never use a
  `NEXT_PUBLIC_` prefix. The backend verifies JWTs with public JWKS.
- Protected endpoints fail closed; do not add header-based or password-based
  authentication as a shortcut.
- Test authentication exists only as a FastAPI dependency override in the test
  suite and cannot be enabled through application configuration.
- Client-supplied user IDs, roles and workspace membership claims are never
  trusted.
- PostgreSQL and Redis are not published by Compose.
- Local Redis has no password because it is network-isolated; production must
  use authentication/TLS.
- Secrets are read from the environment and are excluded from logs and Git.
- OpenAPI docs can be disabled with `OPENAPI_DOCS_ENABLED=false`; production
  defaults to disabled when the variable is unset.
- CORS defaults to `http://localhost:3000`.

## 11. Current limitations

- Live Clerk authentication was not verified without real Clerk credentials.
- No invitations, ownership transfer, custom role-management endpoints or
  custom email-verification workflow
- No business domain tables or endpoints
- Settings persistence is not implemented
- SMTP sender-account configuration/testing and read-only IMAP mailbox
  configuration/retrieval exist, but SMTP sending, delivery workers, background
  mailbox polling, AI, billing and AWS resources are not implemented
- Docker Compose itself could not be executed in the Batch 0.3 environment
  because Docker is not installed there. PostgreSQL, API readiness, Redis
  protocol connectivity and Celery worker task execution were verified
  directly against local services. Run the Compose stack once Docker is
  available to confirm container networking and health checks.
