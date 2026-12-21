# Clientol

Clientol is a B2B prospecting, sales intelligence and autonomous
client-acquisition platform. It is intended to let a team configure its
business, services and ideal customer profile; discover companies and
decision-makers; qualify and organise leads; connect outgoing and incoming
email; generate personalised sales emails; approve campaigns; send approved
emails and follow-ups; detect replies; and manage conversations and
opportunities.

## Current status

**The repository contains the frontend prototype, Clerk authentication, and a
backend identity/tenancy foundation.** No business domain endpoints exist yet.

What works today:

- Marketing, pricing, product, about and contact pages.
- Clerk-backed registration, login, logout and managed sessions.
- Protected application routes through Next.js 16 `proxy.ts`.
- Authenticated frontend-to-backend requests with Clerk bearer tokens.
- Backend Clerk JWT verification using Clerk JWKS, issuer and authorized parties.
- Internal user provisioning from verified Clerk identities.
- Real authenticated user and workspace identity in the existing dashboard shell.
- Workspace onboarding, creation and selection using the protected backend.
- Persistent business/professional profile, services and primary ICP at `/business`.
- Setup completion derived from saved profile, active services and ICP.
- Persistent prospect intelligence foundation: organisations, contacts,
  employment history, data sources, source observations and workspace leads.
- Functional Lead Management screen at `/leads` for organisation/contact/lead
  creation, status and notes updates, and explicit qualification.
- Approved-source prospect discovery at `/people-discovery` using GLEIF LEI
  Records (CC0 1.0), with source eligibility, attribution, LEI/registration
  identity, verified name/country/jurisdiction/LEI/registration/status filters,
  conservative duplicate detection and conversion into workspace leads.
- Deterministic ICP assessment with match/mismatch/unknown/unsupported criteria,
  evidence confidence, source freshness, buying-intent-unknown disclosure and a
  separate user qualification decision in Lead Management.
- A clearly labelled client-side demo dataset remains available in the same
  screen for comparison.
- Dashboard and settings **screens**.
- FastAPI health/readiness, PostgreSQL, SQLAlchemy, Alembic and service transactions.
- Users, external identities, workspaces, memberships and audit events.
- Central role/permission matrix and tenant-isolation dependencies.
- Focused backend tests for Clerk verification, identity, workspaces, business
  setup, prospect intelligence, discovery and tenant isolation.

What does not work yet:

- No live Clerk application credentials are configured in this repository, so
  live registration/login has not been verified here.
- Only GLEIF company/legal-entity discovery is enabled. Other reviewed sources
  remain pending licensing/access approval; there is no scraping, bulk
  ingestion or contact enrichment.
- GLEIF provides no contact, email, industry, company-size, revenue or
  buying-intent data. ICP assessment is categorical, not a conversion score.
- No campaign, outreach, email, opportunity or billing tables/endpoints yet.
- No workspace invitations, ownership transfer, role-management endpoints or
  custom email-verification workflow.
- No enrichment, outreach, email, AI scoring or billing features.
- Settings persistence is not implemented; settings screens remain preview-only.

Dashboard metrics, campaigns, conversations, quotas, credits and the labelled
demo prospect dataset remain sample data. Business setup, organisations,
contacts, leads and GLEIF discovery results are persisted/real API data.

## Architecture

### Current

```text
Browser
  └── Next.js 16 App Router
        ├── ClerkProvider + Clerk session
        ├── src/proxy.ts route protection
        ├── Authenticated API client / workspace provider
        ├── Marketing pages
        └── Dashboard, live approved-source discovery and settings

FastAPI backend
  ├── Clerk JWT verification via cached Clerk JWKS
  ├── /api/v1/health and /api/v1/ready
  ├── PostgreSQL identity/tenancy tables
  ├── /api/v1/me and workspace endpoints
  ├── Business profile, services and ICP endpoints
  ├── Organisation, contact, provenance and lead endpoints
  └── Approved-source discovery and GLEIF connector
```

The frontend calls `/api/v1/me`, workspace endpoints, business setup endpoints,
lead-management endpoints and approved-source discovery endpoints with Clerk
bearer tokens. The labelled demo table remains client-side sample data.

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

See [ADR 0001](docs/adr/0001-technology-stack-and-repository-layout.md),
[ADR 0002](docs/adr/0002-identity-provider-boundary.md) and
[ADR 0003](docs/adr/0003-clerk-identity-provider.md) for approved technology
and identity decisions, and the
[Clerk setup guide](docs/clerk-authentication-setup.md).

## Technology stack

| Area | Current | Planned |
|---|---|---|
| Frontend | Next.js 16.4.6, React 19, TypeScript 5, Tailwind CSS 4, Clerk SDK | Keep; continue server/BFF integration |
| Backend | Python 3.11+, FastAPI, Clerk JWT verification, identity/tenancy | Business services and versioned API endpoints |
| Database | PostgreSQL 17, SQLAlchemy 2.x, identity/workspace migrations | Domain tables and migrations |
| Background jobs | Celery worker + Redis, `system.ping` only | Email, enrichment and automation tasks |
| Deployment | Docker Compose stack defined locally | AWS ECS/Fargate later |
| Auth | Clerk sessions; backend JWT/JWKS verification; frontend route protection | Production Clerk instance and policy hardening |

## Repository structure

```text
.
├── src/                  # Next.js application (App Router)
│   ├── app/              # routes: marketing, auth, workspace, dashboard, settings
│   ├── components/       # dashboard, discovery, auth, providers
│   ├── lib/              # API client, types and display helpers
│   └── proxy.ts          # Clerk route protection (Next.js 16)
├── public/               # static assets
├── backend/              # FastAPI, Alembic, Celery, Clerk verification, tests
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

Requirements: a current Node.js LTS release and npm, plus Clerk keys for
authenticated pages. See
[Clerk authentication setup](docs/clerk-authentication-setup.md).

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

No backend is required to view marketing pages, but authenticated pages need
Clerk configuration and the FastAPI backend. See
[Clerk authentication setup](docs/clerk-authentication-setup.md).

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
- `GET/PUT /api/v1/workspaces/{workspace_id}/business-profile` — business profile
- `GET/POST /api/v1/workspaces/{workspace_id}/services` — services
- `GET/PATCH /api/v1/workspaces/{workspace_id}/services/{service_id}` — service detail
- `GET/PUT /api/v1/workspaces/{workspace_id}/icp` — primary ICP
- `GET/POST /api/v1/workspaces/{workspace_id}/organisations` — organisations
- `GET/PATCH /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}` — organisation detail
- `GET/POST /api/v1/workspaces/{workspace_id}/contacts` — contacts
- `GET/PATCH /api/v1/workspaces/{workspace_id}/contacts/{contact_id}` — contact detail
- `GET/POST /api/v1/workspaces/{workspace_id}/contacts/{contact_id}/employments` — employment history
- `GET/POST /api/v1/workspaces/{workspace_id}/data-sources` — permitted sources
- `GET/POST /api/v1/workspaces/{workspace_id}/source-observations` — provenance observations
- `GET/POST /api/v1/workspaces/{workspace_id}/leads` — workspace leads
- `GET/PATCH /api/v1/workspaces/{workspace_id}/leads/{lead_id}` — lead detail
- `POST /api/v1/workspaces/{workspace_id}/leads/{lead_id}/qualify` — qualification
- `GET /api/v1/workspaces/{workspace_id}/discovery/sources` — source eligibility
- `POST /api/v1/workspaces/{workspace_id}/discovery/search` — approved-source search
- `POST /api/v1/workspaces/{workspace_id}/discovery/convert` — convert result to lead
- `GET /api/v1/workspaces/{workspace_id}/leads/{lead_id}/assessment` — ICP assessment
- `GET /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/duplicate-candidates` — duplicate review
- `/docs` — OpenAPI UI when enabled

Protected endpoints require a valid Clerk session token. Without backend Clerk
configuration in development they fail closed with **401**. See
[Clerk authentication setup](docs/clerk-authentication-setup.md) and
[identity and tenancy](docs/identity-and-tenancy.md).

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
- `CLERK_SECRET_KEY` is server-side only and must never be publicly prefixed.
- Backend Clerk issuer/JWKS/authorized-party values are required in production.
- Server-side secrets belong only in the backend environment.
- SMTP/IMAP credentials must be encrypted at rest and never returned to the
  frontend.
- Use a dedicated secret store or deployment environment for production.

The example is grouped into application, frontend/API, Clerk, PostgreSQL,
Redis, AI, email and logging settings. The frontend consumes Clerk public/sign
URL values; the backend consumes Clerk issuer/JWKS/authorized-party values plus
application, PostgreSQL, Redis, Celery, CORS and logging values.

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
