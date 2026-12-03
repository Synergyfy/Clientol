# ADR 0004 — Business setup data model

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.6

## Context

Clientol needs a small, durable description of what a workspace sells and who
it wants to sell to before discovery and outreach can be useful. The data must
support independent professionals as well as larger organisations and must not
require company-registration data.

## Decisions

1. **One business profile per workspace.** A unique `workspace_id` keeps the
   first implementation simple. The profile contains no registration or legal
   identifiers.
2. **Services are independent, workspace-scoped records.** Services use an
   activation flag rather than deletion so future campaigns and leads retain a
   stable reference.
3. **Typed ICP columns plus flexible arrays.** The ICP is not stored as one
   text blob. Arrays cover categories, countries, regions, titles, signals and
   exclusions; typed numeric fields cover revenue and budget ranges.
4. **One primary ICP now, multiple later.** A partial unique index enforces one
   `is_primary` ICP per workspace without making `workspace_id` globally unique.
5. **Reuse the existing workspace authorization.** All routes use
   `require_workspace_permission` and service queries include the authorised
   `workspace_id`.
6. **No new upload infrastructure.** Logo URLs are external URLs only.
7. **No separate onboarding flag.** Completion is derived from the persisted
   profile, at least one active service, and a saved primary ICP.

## Consequences

- The frontend can show truthful setup completion from backend data.
- Future work can add multiple ICPs without a destructive migration.
- Service archival preserves referential integrity.
- Profile and ICP changes are workspace configuration, not prospect or
  campaign data.

## Out of scope

- Prospective customer ingestion
- AI-generated ICPs or lead scoring
- Campaigns, email, billing or analytics
