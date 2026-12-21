# ADR 0005 — Prospect intelligence ownership, provenance and deduplication

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.7

## Context

Future discovery, contact intelligence, lead management and outreach need
organisations, contacts and source evidence. The system must not leak one
customer's private lead information to another, and it must not treat publicly
accessible information as automatically reusable.

## Decisions

1. **Separate global intelligence from workspace records.**
   Organisations, contacts, employment relationships, data sources and source
   observations can be shared (`owner_workspace_id = NULL`) or workspace-private.
   Leads are always workspace-scoped.
2. **Visibility is explicit, not inferred.**
   Reads allow shared records or records owned by the authorised workspace.
   Writes require workspace ownership; shared records are read-only through
   workspace endpoints.
3. **Workspace-scoped APIs, not unrestricted global search.**
   Routes live under `/workspaces/{workspace_id}` so membership resolution is
   mandatory.
4. **Provenance is append-only by default.**
   Source observations preserve each retrieval and field value. Updates only
   change verification/confidence/attribution so conflicting source values are
   never silently overwritten.
5. **Sources are disableable.**
   Every data source has a status and licence/attribution metadata. Disabled
   sources cannot produce new observations.
6. **Deduplication is evidence-based and non-destructive.**
   Normalised names, domains, emails and profile URLs produce candidate
   matches. The API returns 409 and requires an explicit `allow_duplicate=true`
   override. No automatic or fuzzy merging.
7. **Qualification is separate from lead status and outreach.**
   A lead stores an explicit qualification decision, method, reason, criteria
   and timestamp. Matching an ICP rule never auto-qualifies a lead, and a
   qualified lead is not automatically contactable.
8. **One current employment per contact.**
   A partial unique index prevents contradictory current employers; historical
   relationships remain available.

## Consequences

- Workspace A cannot read or modify Workspace B's leads, notes, assignment or
  qualification.
- Customer-provided observations can reference shared entities without leaking
  between workspaces.
- Future connectors can register a source, observe fields and disable access if
  licensing is uncertain.
- Duplicate review can be added later without a destructive migration.
- The global record model can later add a controlled sharing/merge workflow.

## Out of scope

- Scraping, LinkedIn/Google Maps collection, social scraping
- Bulk ingestion and external provider connectors
- AI scoring or AI qualification
- Outreach, email, SMTP/IMAP, campaigns and opportunities
- Merge/reconciliation UI and review queue
