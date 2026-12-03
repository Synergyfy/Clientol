# Phase 0 audit summary

Audit completed: 2026-12-03 (Batch 0.1)

## What exists today

- A Next.js 16 / React 19 / TypeScript / Tailwind CSS 4 frontend with 13 routes.
- Marketing pages, authentication UI, onboarding UI, dashboard, prospect
  discovery, settings and an internal design-system reference.
- Prospect Discovery supports client-side filtering, sorting, selection, saved
  searches, lead lists and CSV export over a small, clearly labelled sample
  dataset.
- Dashboard, campaign, conversation, KPI, credit and settings values are mock
  data held in component state.

## What does not exist

- Backend or API layer
- Database, ORM, migrations or persistence of any kind
- Authentication, sessions, route protection, users or workspaces
- SMTP/IMAP, AI, prospect-data or payment integrations
- Celery/Redis workers or any background processing
- Environment management, logging, error handling, tests, CI/CD or deployment
  configuration
- Tenant isolation

All application state is lost on page reload. Authentication is simulated and
any credentials are accepted.

## Known frontend issues to address during integration

- Duplicate header/footer and nested `<main>` elements on auth and app routes.
- Monolithic page components and duplicated desktop/mobile markup.
- Cosmetic pagination and a CSV export path that does not handle signals.
- Hardcoded user, workspace, membership, quota and API-key placeholders.
- No shared UI primitives, loading states, error boundaries or accessibility
  handling for overlays.

## Batch 0.2 outcome

- Existing frontend secured in Git before further changes.
- `backend/`, `infra/` and `docs/` established with documentation only.
- `.env.example` added with placeholders; real environment files ignored.
- Root README rewritten; architecture decision recorded.

No backend functionality, database, authentication, integrations or
infrastructure were implemented in this batch.

## Batch 0.3 update

- FastAPI foundation added with health, readiness, JSON errors, request IDs and
  development OpenAPI docs.
- PostgreSQL, SQLAlchemy and Alembic configured with an empty baseline
  migration; no domain tables.
- Redis and Celery configured with a harmless `system.ping` task.
- Docker Compose stack defined for PostgreSQL, Redis, API and worker.
- No authentication, business endpoints, frontend integration, email, AI,
  billing or AWS resources were added.

## Batch 0.4 update

- Provider-neutral identity boundary added; no OIDC provider selected and no
  password or development HTTP authentication fallback.
- Users, external identities, workspaces, memberships and append-only audit
  events added with Alembic migration `0002_identity_workspaces`.
- Central role/permission matrix and tenant-scoped authorization dependencies.
- `/api/v1/me` and workspace list/create/detail/member endpoints added; all
  protected routes fail closed with 401 until a provider is configured.
- Focused identity, workspace and tenant-isolation test suite added.

## Batch 0.5 update

- Clerk selected as the sole managed identity provider.
- Next.js root layout uses ClerkProvider; `src/proxy.ts` protects application
  routes; sign-in/sign-up use Clerk components.
- Authenticated API client and workspace provider attach Clerk bearer tokens and
  load real user/workspace identity into the existing dashboard shell.
- Workspace creation/selection onboarding added at `/workspace`.
- Backend Clerk JWT verification added with cached Clerk JWKS, exact issuer,
  authorized-party checks and optional audience validation.
- First-time Clerk identities are provisioned transactionally from verified
  email claims; existing accounts are never auto-linked by email.
- No live Clerk application credentials were available, so live sign-in was not
  verified. JWT verification and provisioning are covered with generated keys
  and a local JWKS server in tests/integration checks.
- No business-domain features, invitations, billing or AWS work was added.

## Batch 0.6 update

- Business/professional profiles, services and primary ICP persistence added.
- Migration `0003_business_setup` adds business_profiles, services and
  icp_profiles with workspace constraints and a partial primary-ICP index.
- Authenticated `/business` setup screen added with profile, services and
  structured ICP forms, derived completion status and persisted data.
- New permissions separate read and manage access for profile, services and ICP.
- Backend tests, TypeScript, lint/build and a browser flow were exercised with
  accountless Clerk development keys and a seeded test identity.

## Batch 0.7 update

- Prospect intelligence foundation added: organisations, contacts, employment
  history, data sources and source observations.
- Workspace-scoped leads added with status, priority, assignment, private notes,
  explicit qualification criteria and an optional ICP reference.
- Shared/global records are readable but read-only through workspace endpoints;
  workspace-created records stay private and leads are always workspace-scoped.
- Migration `0004_prospect_intelligence` adds the six tables, indexes,
  constraints and the partial one-current-employment index.
- Normalisation and evidence-based duplicate detection added; no automatic
  merging and no fuzzy-matching engine.
- Append-only source observations preserve retrieval and field values, with
  licensable/disableable sources and no scraping or connectors.
- New organisation, contact, source and lead permissions added to the existing
  role matrix.
- Functional `/leads` screen added for lead, organisation and contact management,
  with status/notes updates, qualification and persisted reload.
- Backend tests, TypeScript, lint/build and a browser flow were exercised with
  temporary Clerk development keys and a seeded test identity.

## Planned progression

1. Backend foundation: FastAPI, PostgreSQL, Redis, Celery, local Docker Compose.
2. Identity, workspaces, memberships and tenant isolation.
3. Frontend session integration and route protection.
4. Business profiles, services and ideal customer profiles with onboarding
   persistence.
5. Companies, contacts, leads and lead lists; server-side discovery.
6. Email accounts and compliance foundations (no sending).
7. Campaign skeleton with approval state transitions (no sending).
8. Observability, containers, deployment readiness and staging.

Email delivery, reply ingestion, AI drafting, enrichment and billing remain
later-phase work.
