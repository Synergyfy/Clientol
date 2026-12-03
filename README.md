# Clientol

Clientol is a B2B prospecting, sales intelligence and autonomous
client-acquisition platform. It is intended to let a team configure its
business, services and ideal customer profile; discover companies and
decision-makers; qualify and organise leads; connect outgoing and incoming
email; generate personalised sales emails; approve campaigns; send approved
emails and follow-ups; detect replies; and manage conversations and
opportunities.

## Current status

**The repository currently contains the frontend prototype only.**
Backend functionality is not implemented yet.

What works today:

- Marketing, pricing, product, about and contact pages.
- Authentication, registration, password-reset and onboarding **screens**.
- Dashboard, prospect discovery and settings **screens**.
- Client-side prospect discovery over a small, clearly labelled sample dataset:
  filtering, sorting, selection, saved searches, lead lists, detail drawers and
  CSV export.
- An internal design-system reference at `/design-system`.

What does not work yet:

- No backend, API, database or persistence.
- Authentication is simulated; any credentials reach the demo dashboard.
- No sessions, route protection, users, workspaces or tenant isolation.
- No SMTP/IMAP, AI, prospect-data or payment integrations.
- No background workers, email sending or reply detection.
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
```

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
stable. Local development will use Docker Compose before any AWS provisioning.

See [ADR 0001](docs/adr/0001-technology-stack-and-repository-layout.md) for the
approved technology and repository decisions, and the
[Phase 0 audit summary](docs/phase-0-audit-summary.md) for the current-state
assessment.

## Technology stack

| Area | Current | Planned |
|---|---|---|
| Frontend | Next.js 16.4.6, React 19, TypeScript 5, Tailwind CSS 4 | Keep; add server components and a typed API client |
| Backend | None | Python, FastAPI |
| Database | None | PostgreSQL, SQLAlchemy, Alembic |
| Background jobs | None | Celery, Redis |
| Deployment | None | Docker Compose locally; AWS ECS/Fargate later |
| Auth | Simulated UI | Secure server-side sessions and workspace membership |

## Repository structure

```text
.
├── src/                  # Next.js application (App Router)
│   ├── app/              # routes: marketing, auth, dashboard, discovery, settings
│   └── components/       # dashboard, discovery, auth and shared components
├── public/               # static assets
├── backend/              # reserved for FastAPI (documentation only today)
├── infra/                # reserved for Docker Compose and deployment (documentation only today)
├── docs/                 # architecture decision records and audit summary
├── .env.example          # documented environment template (placeholders only)
├── next.config.ts
├── package.json
└── tsconfig.json
```

The Next.js application intentionally stays at the repository root. Backend and
infrastructure directories were added alongside it to avoid a disruptive
frontend move.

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

## Environment configuration

Copy the example file and replace the placeholders:

```bash
cp .env.example .env.local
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
authentication/session, AI, email and logging settings. Most of these are not
consumed yet; they document the intended configuration surface.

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
