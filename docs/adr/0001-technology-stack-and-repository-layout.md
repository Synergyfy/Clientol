# ADR 0001 — Technology stack and repository layout

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.2

## Context

Clientol is a B2B prospecting, sales intelligence and autonomous
client-acquisition platform. The first release must support a complete
workflow: configure a business and ideal customer profile, discover companies
and decision-makers, organise leads, connect SMTP/IMAP, generate personalised
outreach, approve campaigns, send approved emails and follow-ups, detect
replies and manage conversations and opportunities.

An audit (Phase 0, Batch 0.1) found a polished but entirely frontend-only
Next.js prototype: no backend, database, authentication, persistence,
background workers, integrations or deployment configuration. The existing
screens are valuable and must be preserved.

## Decisions

### 1. Keep the existing frontend stack

- Next.js 16 (App Router) at the repository root
- React 19
- TypeScript (strict)
- Tailwind CSS 4

No framework replacement is justified. Existing screens and components remain
in place and are connected to real data incrementally.

### 2. Add a Python backend

- FastAPI
- PostgreSQL with SQLAlchemy and Alembic migrations
- Celery workers with Redis
- Modular monolith with separate background workers

Business logic lives in backend services, not in page components. Tenant-owned
records are scoped by `workspace_id`.

### 3. Repository layout

Keep the Next.js application where it is and add backend and infrastructure
directories alongside it:

```text
.
├── src/            # Next.js application (existing)
├── public/         # static assets (existing)
├── backend/        # FastAPI application (planned)
├── infra/          # Docker Compose and deployment definitions (planned)
├── docs/           # architecture and process documentation
├── .env.example    # documented environment template (no secrets)
└── ...
```

This avoids a disruptive frontend move while the application is still being
connected to its backend. A monorepo split can be reconsidered later if build
or deployment needs justify it.

### 4. Local infrastructure first

Local development uses Docker Compose for PostgreSQL, Redis, the API and the
worker. AWS ECS on Fargate is a later target, not a Batch 0.2 deliverable.
Database migrations are explicit deployment steps.

### 5. Identity and tenancy before domain data

Secure identity and workspace membership are implemented before companies,
contacts, leads or campaigns. The client never supplies a trusted workspace
identifier on its own; membership is resolved from the authenticated session.

### 6. Secrets and environment files

Configuration is supplied through environment variables. Real environment files
are ignored by Git. `.env.example` contains placeholders only. Browser-visible
values use the `NEXT_PUBLIC_` prefix and never contain secrets.

### 7. Sample data and internal tooling

Existing sample records remain as clearly labelled development fixtures until
real persistence exists. The design-system route is an internal tool and must
not be exposed as a public production feature.

### 8. Phased delivery

Capabilities are delivered in small, verifiable batches. No email sending,
scraping, advanced AI automation, billing or complex collaboration is built
until the foundation is stable.

## Consequences

- The frontend prototype is preserved and committed before backend work begins.
- The API, database and workers are greenfield additions.
- Authentication, schema and API contracts must be established before the
  existing screens are wired to real data.
- Two runtimes (Node.js and Python) must be supported in local development and
  CI; Docker Compose provides a consistent baseline.
- The current all-client rendering model will gradually move to server
  components and a BFF/API boundary without a visual redesign.

## Out of scope for this decision

- Choice of cloud region, domain or TLS provider
- Payment provider
- AI or prospect-data vendor selection
- Final SMTP/IMAP provider and deliverability tooling
- Detailed database schema

These are separate decisions to be recorded when they are made.
