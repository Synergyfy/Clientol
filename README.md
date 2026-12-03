# Clientol

Clientol is a B2B prospecting, sales intelligence and autonomous
client-acquisition platform. It is intended to let a team configure its
business, services and ideal customer profile; discover companies and
decision-makers; qualify and organise leads; connect outgoing and incoming
email; generate personalised sales emails; approve campaigns; send approved
emails and follow-ups; detect replies; and manage conversations and
opportunities.

## Current status

**The repository contains the frontend prototype plus a backend identity and
tenancy foundation.** No production identity provider is configured and there
are no business domain endpoints yet.

What works today:

- Marketing, pricing, product, about and contact pages.
- Authentication, registration, password-reset and onboarding **screens**.
- Dashboard, prospect discovery and settings **screens**.
- Client-side prospect discovery over a small, clearly labelled sample dataset:
  filtering, sorting, selection, saved searches, lead lists, detail drawers and
  CSV export.
- An internal design-system reference at `/design-system`.
- FastAPI foundation with process health, dependency readiness and OpenAPI docs.
- PostgreSQL, SQLAlchemy, Alembic and explicit service transactions.
- Provider-neutral identity boundary with fail-closed protected endpoints.
- Users, external identities, workspaces, memberships and audit events.
- Central role/permission matrix and tenant-isolation dependencies.
- A local Docker Compose stack for PostgreSQL, Redis, the API and the worker.
- Focused backend tests for identity, workspaces and tenant isolation.

What does not work yet:

- No production OIDC/OAuth provider or login/session flow. Protected backend
  endpoints return 401 until one is configured.
- No frontend-to-backend authentication or API integration.
- No business domain tables or endpoints (profiles, prospects, campaigns, etc.).
- Authentication in the frontend is simulated; any credentials reach the demo
  dashboard.
- No workspace invitations, ownership transfer, role-management endpoints or
  email verification.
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

FastAPI backend foundation
  ├── /api/v1/health and /api/v1/ready
  ├── PostgreSQL identity/tenancy tables
  ├── Provider-neutral authentication boundary (unconfigured)
  ├── /api/v1/me and workspace endpoints (fail closed without a provider)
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

See [ADR 0001](docs/adr/0001-technology-stack-and-repository-layout.md) and
[ADR 0002](docs/adr/0002-identity-provider-boundary.md) for approved technology
and identity-boundary decisions, and the
[Phase 0 audit summary](docs/phase-0-audit-summary.md) for the original
current-state assessment.

## Technology stack

| Area | Current | Planned |
|---|---|---|
| Frontend | Next.js 16.4.6, React 19, TypeScript 5, Tailwind CSS 4 | Keep; add server components and a typed API client |
| Backend | Python 3.11+, FastAPI, identity/tenancy foundation | Business services and versioned API endpoints |
| Database | PostgreSQL 17, SQLAlchemy 2.x, users/workspaces/memberships/audit migrations | Domain tables and migrations |
| Background jobs | Celery worker + Redis, `system.ping` only | Email, enrichment and automation tasks |
| Deployment | Docker Compose stack defined locally | AWS ECS/Fargate later |
| Auth | Provider-neutral backend boundary; frontend still simulated | Managed OIDC/OAuth, sessions and frontend integration |

## Repository structure

```text
.
├── src/                  # Next.js application (App Router)
│   ├── app/              # routes: marketing, auth, dashboard, discovery, settings
│   └── components/       # dashboard, discovery, auth and shared components
├── public/               # static assets
├── backend/              # FastAPI, Alembic, Celery, identity/tenancy, tests
│   ├── app/              # core, db, models, schemas, services, auth, api, workers
│   ├── alembic/          # baseline + identity/workspace migrations
│   ├── tests/            # identity, workspace and tenant-isolation tests
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── Dockerfile
├── infra/                # Docker Compose stack (no AWS resources yet)
├── docs/                 # ADRs, audit summary, backend and tenancy guides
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

- `GET /api/v1/health` — process health
- `GET /api/v1/ready` — PostgreSQL and Redis readiness
- `GET /api/v1/me` — current internal user (authentication required)
- `GET /api/v1/workspaces` — active workspace memberships
- `POST /api/v1/workspaces` — create a workspace and initial Owner
- `GET /api/v1/workspaces/{workspace_id}/members` — requires `members:read`
- `/docs` — OpenAPI UI when enabled

Protected endpoints return **401** until a managed identity provider is
configured. See [identity and tenancy](docs/identity-and-tenancy.md).

Start the worker from `backend/` with:

```bash
celery -A app.workers.celery_app:celery_app worker --loglevel=INFO
# Windows: add --pool=solo
```

Run the backend tests against an isolated PostgreSQL test database:

```bash
backend\.venv\Scripts\pip install -r backend\requirements-dev.txt
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
cd backend
..\backend\.venv\Scripts\pytest -q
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
