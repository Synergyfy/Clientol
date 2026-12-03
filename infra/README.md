# Clientol infrastructure

Local Docker Compose stack for the backend foundation. **No AWS resources are
defined or provisioned in this batch.**

## Services

| Service | Image / build | Host port | Notes |
|---|---|---|---|
| `postgres` | `postgres:17-alpine` | none | Persistent named volume, `pg_isready` health check |
| `redis` | `redis:7-alpine` | none | Append-only persistence, `redis-cli ping` health check |
| `api` | `../backend/Dockerfile` | `127.0.0.1:8000` | FastAPI, depends on healthy Postgres and Redis |
| `worker` | `../backend/Dockerfile` | none | Celery worker, same environment as the API |

PostgreSQL and Redis are intentionally **not published to the host**. They are
reachable only on the Compose network. Use `docker compose exec` for local
inspection.

The Next.js frontend is not part of this stack and remains independent.

## Usage

From the repository root:

```bash
cp .env.example .env
docker compose --env-file .env -f infra/docker-compose.yml up --build -d
docker compose --env-file .env -f infra/docker-compose.yml ps
docker compose --env-file .env -f infra/docker-compose.yml run --rm api alembic upgrade head
```

Check the API:

```bash
curl http://127.0.0.1:8000/api/v1/health
curl http://127.0.0.1:8000/api/v1/ready
```

Useful commands:

```bash
# Logs
docker compose --env-file .env -f infra/docker-compose.yml logs -f api worker

# Execute a task
docker compose --env-file .env -f infra/docker-compose.yml exec worker \
  python -c "from app.workers.tasks.system import system_ping; print(system_ping.delay().get(timeout=10))"

# Stop (keeps volumes)
docker compose --env-file .env -f infra/docker-compose.yml down

# Stop and delete local database/Redis data
docker compose --env-file .env -f infra/docker-compose.yml down -v
```

## Configuration rules

- Credentials come from the root `.env` file, which is ignored by Git.
- `POSTGRES_*` values are interpolated into the API/worker `DATABASE_URL`.
- Clerk issuer/JWKS/authorized-party variables are loaded from the root `.env`
  through `env_file`; no Clerk secret is placed in this Compose file.
- The Compose file overrides database, Redis and Celery hostnames for the
  container network.
- Use a URL-safe local password or percent-encode it in `DATABASE_URL`.
- Redis has no password in local Compose because it is not exposed; production
  Redis must use authentication and TLS where supported.
- The API binds to `127.0.0.1` only. Do not expose this unauthenticated
  foundation publicly.

## Later batches

- Container image publishing and CI
- AWS ECS/Fargate task definitions and service configuration
- Managed PostgreSQL/Redis and secret injection
- Migration job as an explicit deployment step
- TLS, load balancing and observability
