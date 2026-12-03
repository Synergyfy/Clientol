# Backend local development

This guide covers the FastAPI foundation added in Phase 0, Batch 0.3. It does
not include business endpoints, authentication or domain tables.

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

`.env` is ignored by Git. `.env.example` contains placeholders only.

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

The baseline revision is empty by design. It establishes version history
without creating domain tables. Do not use `Base.metadata.create_all()` as a
schema-management mechanism.

Useful commands:

```bash
alembic history
alembic downgrade base
alembic upgrade head
alembic revision -m "describe change"   # creates a new revision
```

## 5. API

From `backend/`:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health: <http://127.0.0.1:8000/api/v1/health>
- Readiness: <http://127.0.0.1:8000/api/v1/ready>
- OpenAPI UI: <http://127.0.0.1:8000/docs>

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

## 8. Common issues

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

## 9. Security notes

- No authentication exists yet. Never expose this API publicly.
- PostgreSQL and Redis are not published by Compose.
- Local Redis has no password because it is network-isolated; production must
  use authentication/TLS.
- Secrets are read from the environment and are excluded from logs and Git.
- OpenAPI docs can be disabled with `OPENAPI_DOCS_ENABLED=false`; production
  defaults to disabled when the variable is unset.
- CORS defaults to `http://localhost:3000`.

## 10. Current limitations

- No domain tables or business endpoints
- No authentication or workspace tenancy
- No frontend API integration
- No SMTP/IMAP, AI, billing or AWS resources
- Docker Compose itself could not be executed in the Batch 0.3 environment
  because Docker is not installed there. PostgreSQL, API readiness, Redis
  protocol connectivity and Celery worker task execution were verified
  directly against local services. Run the Compose stack once Docker is
  available to confirm container networking and health checks.
