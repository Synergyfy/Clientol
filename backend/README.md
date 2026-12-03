# Clientol backend

This directory is reserved for the Clientol backend. **No backend functionality
exists yet.** It currently contains documentation only.

## Planned stack

- Python and FastAPI
- PostgreSQL (SQLAlchemy + Alembic migrations)
- Celery workers with Redis as broker/result backend
- Modular monolith with separate background workers

## Planned layout

```text
backend/
  app/
    main.py            # FastAPI application factory
    core/              # settings, security, logging, error handling
    db/                # engine, session, base model
    models/            # SQLAlchemy models
    schemas/           # Pydantic request/response schemas
    api/v1/            # versioned routers
    services/          # business logic and tenant-aware services
    workers/           # Celery application and tasks
    integrations/      # email, AI and data-provider adapters
  alembic/             # database migrations
  tests/
```

This structure will be introduced in later Phase 0 batches. Authentication,
database models, endpoints and workers are intentionally out of scope for
Batch 0.2.

## Conventions

- All tenant-owned data must be scoped by `workspace_id`.
- Secrets come from environment variables; real values are never committed.
- Business logic belongs in `services/`, not API routers or the frontend.
- Background jobs must be idempotent and safe to retry.

See `../docs/adr/0001-technology-stack-and-repository-layout.md` for the
approved architecture decisions.
