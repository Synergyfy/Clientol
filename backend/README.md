# Clientol backend

FastAPI foundation for Clientol. **No business endpoints, authentication,
domain tables or integrations exist yet.**

## Implemented in Batch 0.3

- FastAPI application factory with `/api/v1/health` and `/api/v1/ready`
- Typed environment configuration with actionable startup errors
- Structured JSON/text logging with request IDs
- Consistent JSON error responses
- SQLAlchemy 2.x engine/session and shared declarative base
- Alembic with an empty baseline migration (no domain tables)
- Redis and Celery worker foundation with a harmless `system.ping` task
- Dockerfile and local Docker Compose stack

## Structure

```text
backend/
  app/
    main.py                 # FastAPI app factory and lifespan
    core/
      config.py             # typed settings and validation
      logging.py            # structured logging and request IDs
      errors.py             # consistent JSON error handlers
      middleware.py         # request ID, timing and access logging
    db/
      base.py               # declarative base and naming conventions
      session.py            # engine, session factory and get_db
    api/
      health.py             # /health and /ready
      router.py             # versioned API router
    workers/
      celery_app.py         # Celery configuration
      tasks/system.py       # harmless system.ping task
  alembic/                  # migration environment and baseline revision
  tests/                    # test suite (starts in a later batch)
  alembic.ini
  requirements.txt
  Dockerfile
```

## Local commands

Run from the repository root unless noted. See
[`docs/backend-local-development.md`](../docs/backend-local-development.md) for
full setup and troubleshooting.

```bash
# Install
py -m venv backend/.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt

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

Endpoints:

- `GET /api/v1/health` — process health, no dependency checks
- `GET /api/v1/ready` — PostgreSQL and Redis readiness (503 when unavailable)
- `GET /docs` — OpenAPI UI when `OPENAPI_DOCS_ENABLED` is true

## Configuration

Required: `DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL` and
`CELERY_RESULT_BACKEND`. Application, logging and CORS values have local
defaults. See the root `.env.example`.

Database URLs must use the `postgresql+psycopg://` scheme. Redis URLs must use
`redis://` or `rediss://`. Credentials are stored as secret types and are not
logged.

## Conventions

- Domain logic belongs in services, not routers or the frontend.
- Tenant-owned data must be scoped by `workspace_id`.
- Schema changes go through Alembic; `create_all()` is not used.
- Background jobs must be idempotent and safe to retry.
- No secrets in code, fixtures, logs or Compose files.
