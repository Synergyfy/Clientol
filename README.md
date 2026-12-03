# Clientol

Clientol is a B2B prospecting, sales intelligence and autonomous
client-acquisition platform. It is intended to let a team configure its
business, services and ideal customer profile; discover companies and
decision-makers; qualify and organise leads; connect outgoing and incoming
email; generate personalised sales emails; approve campaigns; send approved
emails and follow-ups; detect replies; and manage conversations and
opportunities.

## Current status

**The repository contains the frontend prototype plus a backend foundation.**
There are no business endpoints, authentication or domain tables yet.

What works today:

- Marketing, pricing, product, about and contact pages.
- Authentication, registration, password-reset and onboarding **screens**.
- Dashboard, prospect discovery and settings **screens**.
- Client-side prospect discovery over a small, clearly labelled sample dataset:
  filtering, sorting, selection, saved searches, lead lists, detail drawers and
  CSV export.
- An internal design-system reference at `/design-system`.
- FastAPI foundation with process health, dependency readiness and OpenAPI docs.
- PostgreSQL connection foundation, SQLAlchemy session setup and an empty
  Alembic baseline migration.
- Redis and Celery worker foundation with a harmless `system.ping` task.
- A local Docker Compose stack for PostgreSQL, Redis, the API and the worker.

What does not work yet:

- No business endpoints, domain tables or persistence of product data.
- Authentication is simulated; any credentials reach the demo dashboard.
- No sessions, route protection, users, workspaces or tenant isolation.
- No frontend-to-backend API integration.
- No SMTP/IMAP, AI, prospect-data or payment integrations.
- No email sending or reply detection.
- Settings, onboarding, saved items and campaigns are lost on page reload.

All dashboard metrics, campaigns, conversations, quotas, credits and
prospect records are sample data for product development. They are not real
customer data and must not be treated as such.

## Architecture

### Current

```text
Browser
  └── Next.js 16 App Router (client components, mock state)
        ├── Marketing and auth screens
        ├── Dashboard and settings (mock data)
        └── Prospect Discovery (sample fixtures, client-side filtering)

FastAPI foundation (no business endpoints)
  ├── /api/v1/health and /api/v1/ready
  ├── PostgreSQL (Alembic baseline, no domain tables)
  └── Redis + Celery worker (system.ping only)
```

The frontend does not call the backend yet.

### Planned

```text
Browser
  └── Next.js frontend (server components + BFF/API calls)
        └── FastAPI /api/v1
              ├── PostgreSQL
              ├── Redis + Celery workers
              └── External services (SMTP/IMAP, AI, data providers)
```

AWS ECS on Fargate is the intended deployment target after the local stack is
stable. Local development uses Docker Compose before any AWS provisioning.

See [ADR 0001](docs/adr/0001-technology-stack-and-repository-layout.md) for the
approved technology and repository decisions, and the
[Phase 0 audit summary](docs/phase-0-audit-summary.md) for the original
current-state assessment.

## Technology stack

| Area | Current | Planned |
|---|---|---|
| Frontend | Next.js 16.4.6, React 19, TypeScript 5, Tailwind CSS 4 | Keep; add server components and a typed API client |
| Backend | Python 3.11+, FastAPI foundation (health/readiness only) | Business services and versioned API endpoints |
| Database | PostgreSQL 17, SQLAlchemy 2.x, empty Alembic baseline | Domain tables and migrations |
| Background jobs | Celery worker + Redis, `system.ping` only | Email, enrichment and automation tasks |
| Deployment | Docker Compose stack defined locally | AWS ECS/Fargate later |
| Auth | Simulated UI | Secure server-side sessions and workspace membership |

## Repository structure

```text
.
├── src/                  # Next.js application (App Router)
│   ├── app/              # routes: marketing, auth, dashboard, discovery, settings
│   └── components/       # dashboard, discovery, auth and shared components
├── public/               # static assets
├── backend/              # FastAPI foundation, Alembic, Celery, tests
│   ├── app/              # core, db, api and workers
│   ├── alembic/          # migration environment and empty baseline
│   ├── requirements.txt
│   └── Dockerfile
├── infra/                # Docker Compose stack (no AWS resources yet)
├── docs/                 # ADR, audit summary and backend setup guide
├── .env.example          # documented environment template (placeholders only)
├── next.config.ts
├── package.json
└── tsconfig.json
```

The Next.js application intentionally stays at the repository root. Backend and
infrastructure live alongside it to avoid a disruptive frontend move.

## Local frontend setup

Requirements: a current Node.js LTS release and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

Useful commands:

```bash
npm run dev      # development server
npm run lint     # ESLint
npm run build    # production build
npm run start    # serve a production build
```

No backend is required to view the prototype. The app does not currently make
network requests.

## Local backend setup

The backend requires Python 3.11+, PostgreSQL and Redis. The full guide,
including Docker Compose and troubleshooting, is in
[docs/backend-local-development.md](docs/backend-local-development.md).

```bash
cp .env.example .env
py -m venv backend/.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt

cd backend
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Endpoints:

- <http://127.0.0.1:8000/api/v1/health>
- <http://127.0.0.1:8000/api/v1/ready>
- <http://127.0.0.1:8000/docs> (when enabled)

Start the worker from `backend/` with:

```bash
celery -A app.workers.celery_app:celery_app worker --loglevel=INFO
# Windows: add --pool=solo
```

Or run the full local stack from the repository root:

```bash
docker compose --env-file .env -f infra/docker-compose.yml up --build -d
docker compose --env-file .env -f infra/docker-compose.yml run --rm api alembic upgrade head
```

## Environment configuration

Copy the example file and replace the placeholders:

```bash
cp .env.example .env
```

`.env.example` is committed and contains placeholders only. Real environment
files (`.env`, `.env.local`, `.env.*`) are ignored by Git. Never commit
credentials, API keys, mailbox passwords or session secrets.

Guidelines:

- Values prefixed with `NEXT_PUBLIC_` are exposed to the browser and must not
  contain secrets.
- Server-side secrets belong only in the backend environment.
- SMTP/IMAP credentials must be encrypted at rest and never returned to the
  frontend.
- Use a dedicated secret store or deployment environment for production.

The example is grouped into application, frontend/API, PostgreSQL, Redis,
authentication/session, AI, email and logging settings. The backend foundation
currently consumes application, PostgreSQL, Redis, Celery, CORS and logging
values; the remaining groups document the intended configuration surface.

## Development approach

Clientol is delivered in small, verifiable phases:

1. **Phase 0 — Foundation:** repository safety, backend/database foundation,
   identity, workspaces, business profile, and the first persisted vertical
   slice.
2. **Phase 1 — Core workflow:** lead management, email accounts, campaign
   approval and controlled sending, reply detection and conversations.
3. **Phase 2 — Automation and scale:** sequences, AI-assisted drafting,
   enrichment, analytics, billing and team collaboration.

Not in scope for the current foundation work: email sending, prospect scraping,
advanced AI automation, billing, complex team collaboration, screen redesigns
and AWS provisioning.

The internal design-system route is a development tool. It must be removed from
public navigation or protected before a production launch.
