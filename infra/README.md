# Clientol infrastructure

This directory is reserved for local and cloud infrastructure definitions.
**No infrastructure has been implemented yet.** It currently contains
documentation only.

## Plan

1. Local development with Docker Compose (PostgreSQL, Redis, API, worker).
2. Container images for the FastAPI API and Celery worker.
3. AWS ECS on Fargate only after the backend runs reliably locally.
4. Database migrations executed as an explicit deployment step.
5. Secrets supplied by the deployment environment or a managed secret store —
   never committed to this repository.

## Expected future contents

```text
infra/
  docker-compose.yml     # local PostgreSQL, Redis, API and worker
  Dockerfile.api
  Dockerfile.worker
  ecs/                   # task definitions and service configuration
```

Do not provision cloud resources from this repository until the local stack is
stable and a deployment batch has been approved.
