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

## Batch 0.8 update

- Source governance added with explicit licence status, commercial-use
  permission, permitted fields, documentation, retention and review metadata.
- Discovery eligibility is enforced before any connector executes.
- Connector contract and registry added; approved GLEIF LEI Records connector
  integrated for company/legal-entity search.
- GLEIF is approved under CC0 1.0, requires no key and is limited to 60
  requests/minute; no contact data is provided.
- Other investigated sources remain pending or deferred.
- Authenticated workspace discovery API added with source status, partial
  connector failure handling, provenance, conservative duplicate detection and
  conversion into workspace leads.
- `/people-discovery` now defaults to live approved-source discovery, while the
  original sample experience remains explicitly labelled and accessible.
- Migration `0005_discovery_sources` adds governance/registration fields and
  seeds the shared approved GLEIF source.
- Backend tests, TypeScript, lint/build and a browser flow were exercised at the
  milestone; no commit or push was performed without approval.

## Batch 0.9 update

- Deterministic ICP assessment added with match, mismatch, unknown and
  unsupported criterion states.
- Categorical ICP fit and separate identity confidence, evidence completeness,
  source freshness and buying-intent fields added. No numerical conversion score.
- Buying intent remains unknown because no approved buying-intent source exists.
- Discovery results now carry a full assessment and all duplicate candidates.
- Lead detail receives a read-only assessment endpoint and a duplicate-review
  endpoint; automated assessment never changes user qualification decisions.
- Qualification audit data now records previous/new status and criterion counts.
- Frontend discovery and lead detail explain ICP fit, evidence, unknowns,
  unsupported criteria, buying intent unknown, duplicate review and recommended
  next review action.
- Saved searches remain deferred as a separately scoped recommendation.

## Phase 1, Batch 1.2 update

- Organisation identity now stores LEI, registration authority, registration
  status and normalized legal entity status, with migration and backfill from
  existing GLEIF observations.
- GLEIF search supports verified legal-name, country, jurisdiction, LEI,
  registration-number, entity-status and registration-status filters. Region and
  city remain unsupported because GLEIF rejects them.
- Country codes are validated against ISO 3166-1 alpha-2 and selected explicitly
  in the UI; ICP target countries are visible choices rather than a silent
  default.
- Conversion writes a record-level provenance anchor plus field-level
  observations and avoids duplicate observations on repeated conversion.
- Pagination exposes provider totals and per-source page state, explicitly
  avoiding a unique-company claim.
- Provider 429/5xx retries are bounded and respect Retry-After.
- GLEIF rate limiting uses an atomic Redis sliding window shared across workers
  and fails closed when Redis is unavailable.
- No additional data source, people discovery, outreach or saved-search feature
  was added.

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
