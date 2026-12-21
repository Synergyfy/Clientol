# ADR 0006 — Approved sources and the discovery engine

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.8

## Context

Clientol needs a real discovery workflow without scraping, licence ambiguity or
tenant leakage. The existing source registry recorded attribution and an
operational status but did not explicitly decide whether commercial discovery
was permitted.

## Decisions

1. **Licence eligibility is explicit and separate from operational status.**
   A source must be `approved`, allow commercial use, be operationally active and
   have a valid registered connector before it can execute.
2. **Approved source first: GLEIF LEI Records.**
   GLEIF's official API is free, requires no key, and its LEI Data Terms of Use
   provide the data under CC0 1.0. Its documented limit is 60 requests/minute.
   GLEIF provides company/legal-entity data only.
3. **No scraping and no restricted-platform access.**
   Companies House, SEC EDGAR, Corporations Canada, CIPC/APIVerse, Nigeria CAC
   and Wikidata remain pending or deferred until access and reuse terms are
   explicitly reviewed and a connector is implemented.
4. **Connector contract over plugin framework.**
   A small typed protocol covers identity, configuration, supported filters,
   search, exact fetch, normalisation and structured errors.
5. **Discovery never persists automatically.**
   Search reads external records and returns normalised results. Conversion is a
   separate explicit action.
6. **Conversion re-fetches by source record ID.**
   The server does not trust client-supplied company attributes. It fetches the
   exact source record, then creates or reuses a workspace-owned organisation,
   writes provenance and creates a workspace lead.
7. **Conservative duplicate handling.**
   Registration number + jurisdiction is the strongest match, followed by
   normalised name + compatible country. No automatic merging.
8. **Global records stay read-only.**
   Workspace-created organisations, observations and leads are workspace-owned.
   Shared source records remain read-only through workspace endpoints.

## Consequences

- Discovery can be enabled for GLEIF without inventing licensing approval.
- Future connectors can be added by implementing the protocol and inserting a
  reviewed source row.
- Partial connector failure is safe and visible.
- Unsupported fields are reported rather than simulated.
- No contacts, outreach or AI scoring are introduced.

## Out of scope

- Scraping or restricted-platform automation
- Paid data-provider subscriptions
- AI qualification or scoring
- Outreach, email, campaigns, opportunities or billing
- Automatic merge/reconciliation workflows
