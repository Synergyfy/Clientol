# Approved sources and prospect discovery

Batch 0.8 connects Clientol's existing prospect-intelligence models to a
controlled discovery workflow. It does not scrape websites, bypass access
controls, send outreach or generate contacts.

## Source governance

`data_sources` now separates operational status from licence eligibility.

### Operational status

- `active`: the connector may run if licence eligibility also passes.
- `disabled`: the source must not run.

### Licence status

- `pending_review`: permissions are unknown or not yet approved.
- `approved`: documented commercial-use permission exists.
- `restricted`: permission exists with restrictions that are not satisfied.
- `disabled`: the source must not run for licensing or contractual reasons.

A source is discovery-eligible only when **all** of these are true:

1. Operational status is `active`.
2. Licence status is `approved`.
3. `commercial_use_allowed` is true.
4. A connector is registered for `connector_key`.
5. The connector's configuration validates.

The existing `status` field remains the operational switch. A source is never
queried merely because its endpoint is publicly accessible.

### Governance fields

`data_sources` stores:

- name, source type/category and provider
- connector key and access method
- documentation URL and description
- operational status and licence status
- commercial-use permission
- permitted fields
- licence reference
- attribution requirements
- retention requirements
- known rate limits
- last reviewed date and review notes
- timestamps

Shared/system sources have `owner_workspace_id = NULL` and are read-only
through workspace endpoints. A workspace can register its own source, but the
workspace API forces it to `pending_review` with commercial use disabled.
Approval requires platform review; a workspace Owner/Admin cannot self-approve a
connector-backed source.

## Connector architecture

The connector foundation lives in `backend/app/discovery/`.

- `base.py`: typed query/result contracts, connector protocol and structured
  `ConnectorError`.
- `http.py`: bounded JSON HTTP client using the standard library.
- `gleif.py`: the approved GLEIF connector.
- `registry.py`: connector lookup by `connector_key`.
- `service.py`: eligibility checks, search orchestration, deduplication,
  provenance persistence and lead conversion.
- `schemas/discovery.py` and `api/discovery.py`: authenticated API surface.

Each connector declares:

- its key and display name
- supported provider-side filters
- permitted fields
- configuration validation
- search execution
- exact record retrieval
- normalisation into a shared company result
- structured errors

Connector failures are isolated. One failing source does not fail results from
another source.

## Approved source: GLEIF LEI Records

**State: approved and enabled for company/legal-entity discovery.**

Evidence:

- Official API: `https://api.gleif.org/api/v1`
- No registration or API key required.
- GLEIF's official LEI Data Terms of Use state that data available through the
  access service is provided under **CC0 1.0 Universal**.
- GLEIF documents a rate limit of **60 requests per minute**.
- API page size is capped at 200; Clientol uses a maximum of 50 per request.

What GLEIF provides:

- legal entity name and alternative names
- legal address and headquarters address
- jurisdiction and country
- LEI
- registration authority identifier (`registeredAt.id`)
- registration number (`registeredAs`)
- legal form code
- raw entity status and registration status
- normalised legal entity status where ACTIVE/INACTIVE maps cleanly
- a source record URL

What GLEIF does **not** provide:

- professional contact names or email addresses
- phone numbers
- industry classification suitable for sales filters
- company size or revenue
- buying-intent signals
- permission to contact anyone

### Verified GLEIF filter-support matrix

The following was verified against the live GLEIF API before implementation:

| Filter | Classification | Notes |
|---|---|---|
| Legal name | Provider-side search supported | `filter[entity.legalName]` |
| Legal-address country | Provider-side search supported | `filter[entity.legalAddress.country]`; ISO alpha-2 |
| Registered jurisdiction | Provider-side search supported | `filter[entity.jurisdiction]` |
| LEI | Provider-side search supported | `filter[lei]`; exact 20-character identifier |
| Registration number | Provider-side search supported | `filter[entity.registeredAs]` |
| Entity status | Provider-side search supported | `filter[entity.status]`; ACTIVE/INACTIVE exposed |
| Registration status | Provider-side search supported | `filter[registration.status]`; ISSUED/LAPSED/RETIRED/ANNULLED exposed |
| Region | Unsupported | GLEIF returned HTTP 400 for `filter[entity.legalAddress.region]` |
| City | Unsupported | GLEIF returned HTTP 400 for `filter[entity.legalAddress.city]` |
| Domain | Unsupported | GLEIF has no domain field |
| Industry / company size / revenue | Unsupported | Not supplied by GLEIF |
| Contact data / buying intent | Unsupported | Not supplied by GLEIF |

Clientol does not simulate provider-side region, city, industry or size
filtering. Those capabilities are reported as unsupported.

### Company identity fields

The organisation record stores:

- `lei` (separate from source observations)
- `registration_authority`
- `registration_number`
- `registration_jurisdiction`
- `registration_status`
- raw `organisation_status`
- normalized `legal_entity_status` (`active`, `inactive`, `unknown`)

LEI uniqueness is enforced within a workspace and for shared records
separately. This permits legitimate shared and workspace-owned records without
allowing duplicate LEI values in the same ownership scope.

Existing records are backfilled from the latest valid GLEIF observation. Raw
provider status is preserved and normalized status is only mapped where
defensible. No missing identity values are invented.

Attribution is not required by CC0, but Clientol records GLEIF and the retrieval
date as good practice.

## Sources investigated but not enabled

| Source | Findings | State |
|---|---|---|
| UK Companies House | Official free API, API key required; documented limit is 600 requests per five minutes. Licensing/commercial-use terms need explicit legal sign-off before automated commercial discovery. | `pending_review` |
| US SEC EDGAR | Public filing data, no key, descriptive User-Agent required, 10 requests/second fair-access limit. Covers SEC filers rather than a general company directory. | `pending_review` |
| Corporations Canada | Federal Corporations open data is published under the Open Government Licence – Canada. Official API access/account scope still needs confirmation. | `pending_review` |
| CIPC / APIVerse (South Africa) | OAuth developer portal with application/approval; pricing and terms are not public. | `pending_review` |
| Nigeria CAC | Public search portal exists, but no documented public API or automation permission was established. | `pending_review` |
| Wikidata | Official API, structured data under CC0. Useful as supplementary data, not a reliable company discovery registry. | `deferred` |

No connector for these sources is implemented in this batch. Their rows are
not seeded as approved.

## Discovery API

All routes require an authenticated workspace membership.

| Method | Path | Permission |
|---|---|---|
| GET | `/api/v1/workspaces/{workspace_id}/discovery/sources` | `prospects:read` |
| POST | `/api/v1/workspaces/{workspace_id}/discovery/search` | `prospects:read` |
| POST | `/api/v1/workspaces/{workspace_id}/discovery/convert` | `leads:manage` |

### Search request

At least one identity filter is required: company name, LEI or registration
number.

```json
{
  "company_name": "Acme Holdings",
  "country": "GB",
  "lei": null,
  "registration_number": null,
  "jurisdiction": null,
  "entity_status": null,
  "registration_status": null,
  "page": 1,
  "page_size": 20,
  "use_icp_context": false
}
```

Validation:

- `company_name`: 2–200 characters when supplied.
- `country`: ISO 3166-1 alpha-2; validated against the known country set.
- `lei`: exactly 20 uppercase letters/digits.
- `jurisdiction`: `GB` or ISO 3166-2 style such as `US-CA`.
- `entity_status`: `active` or `inactive`.
- `registration_status`: `issued`, `lapsed`, `retired` or `annulled`.
- `page`: 1–100; `page_size`: 1–50.

Company search examples:

```json
{"company_name": "Tesco", "country": "GB"}
```

```json
{"lei": "2138002P5RNKC5W2JZ46"}
```

```json
{"registration_number": "00445790", "jurisdiction": "GB"}
```

### ICP search context

- The primary ICP's target countries are exposed to the UI as explicit choices.
- Selecting an ICP country sets the country filter and marks the context.
- A manual country selection is a deliberate override and disables ICP context.
- If an API client enables `use_icp_context` with multiple target countries and
  does not supply a country, the service does **not** silently choose the first.
  It records `target_country_selection_required` and applies no country filter.
- With exactly one ICP target country, that country may be applied.
- ICP industries, size ranges, regions, exclusions and intent signals are
  assessment criteria, not GLEIF search filters. They are not silently applied.

The response includes:

- normalised results
- per-source eligibility/status and per-source page/provider-total data
- provider-side filters applied, client-side filters (none in this batch) and
  unsupported filters
- provider totals explicitly marked as a summed provider count, not a unique
  company count
- retrieval timestamp
- duplicate indicators, all duplicate candidates and existing workspace lead IDs
- a deterministic ICP assessment per result
- attribution and source record URLs

Each result assessment includes matched/mismatched/unknown/unsupported criteria,
evidence references, identity confidence, evidence completeness, source
freshness, buying intent (always unknown) and a recommended review action.
See [ICP assessment and qualification](icp-assessment-and-qualification.md).

### Conversion request

```json
{
  "source_id": "…",
  "source_record_id": "549300…",
  "organisation_id": null,
  "notes": "Optional workspace note"
}
```

Conversion re-fetches the exact source record by source record ID. Client
company fields are not trusted.

Conversion:

1. Validates the source is eligible.
2. Fetches the record from the connector.
3. Uses an existing visible organisation if `organisation_id` is provided;
   otherwise checks for duplicates and creates a workspace-owned organisation.
4. Writes a record-level `source_observations` anchor plus field-level
   observations for the actual GLEIF values (legal name, trading name, country,
   region, city, address, jurisdiction, LEI, registration authority,
   registration number, registration/entity status, legal form and normalized
   legal entity status).
5. Reuses existing identical field observations on repeated conversion rather
   than creating duplicates; conflicting values remain separate observations.
6. Creates a `workspace_leads` row with status `new`, priority `medium`,
   optional notes and the workspace's primary ICP reference.
7. Rejects an existing active lead for the same organisation.
8. Records audit events for the organisation, observation, lead and conversion.

Shared/global records remain read-only. Workspace-created records are owned by
the workspace.

## Deduplication and provenance

- Organisations match first on registration jurisdiction + registration number.
- Otherwise they match on normalised legal name with a compatible country.
- Domain matching is used when both records have a reliable domain.
- Search returns all visible candidates with match basis, confidence and reason.
- No automatic merge occurs.
- Conversion without `organisation_id` returns HTTP 409 when a duplicate exists.
- Conversion with `organisation_id` links the lead to the existing record.
- Lead detail can inspect duplicates through the organisation duplicate-candidate
  endpoint and link the lead only when no other active lead exists.
- Every conversion preserves the original LEI, registration authority, source
  URL, retrieval time, confidence and attribution in `source_observations`.
- LEI is also stored on the organisation identity, with uniqueness scoped to the
  workspace owner (and globally for shared records).
- Existing records are backfilled from the latest GLEIF source observation where
  a valid 20-character LEI is available. No values are invented.
- Lower-confidence or conflicting observations are not written over existing
  organisation fields.

## Frontend

`/people-discovery` defaults to **Live approved sources**.

Live mode provides:

- company-name, LEI and registration-number search
- ISO country selector plus verified jurisdiction/entity/registration-status filters
- explicit ICP target-country choices rather than a silent default
- source eligibility panel with licence state and documentation link
- company results with legal name, location, LEI, registration authority,
  registration number, legal form, raw entity status, normalized legal entity
  status and registration status
- source attribution and retrieval date
- deterministic ICP assessment with matched/mismatched/unknown/unsupported
  criteria, evidence confidence, freshness, buying intent unknown and a
  recommended review action
- duplicate indicators, all candidate count and existing-lead indicators
- result selection and add-to-leads conversion
- loading, empty, error and partial-source-failure states
- explicit unsupported-filter and no-contact-data messaging

Lead Management shows the same assessment separately from the user’s
qualification decision, plus duplicate review and link-to-existing-organisation
controls.

The original sample experience remains available behind **View demo dataset**
and is still labelled as sample/client-side data.

## Environment variables

```text
GLEIF_API_BASE_URL=https://api.gleif.org/api/v1
DISCOVERY_HTTP_TIMEOUT_SECONDS=8
DISCOVERY_USER_AGENT=Clientol/0.1 (+https://clientol.example/contact)
DISCOVERY_MAX_RETRIES=2
DISCOVERY_MAX_RETRY_DELAY_SECONDS=2
DISCOVERY_RATE_LIMIT_PER_MINUTE=60
DISCOVERY_RATE_LIMIT_WINDOW_SECONDS=60
DISCOVERY_RATE_LIMIT_REDIS_TIMEOUT_SECONDS=1
```

No GLEIF API key is required. No secrets are stored in source records or
returned by the API.

## Pagination, retries and shared rate limiting

Pagination:

- `page` is limited to 1–100 and `page_size` to 1–50.
- Each response includes the current page, page size, per-source provider total,
  per-source `has_more`, and overall `has_more`.
- Overall `total` is a sum of provider totals and is explicitly labelled
  `total_kind=provider_sum`. It is not a unique-company count.
- Unsatisfiable page requests are rejected by validation.

Retries:

- Provider 429 and 5xx responses are retried a bounded number of times.
- `Retry-After` is respected but capped by
  `DISCOVERY_MAX_RETRY_DELAY_SECONDS`.
- Retry count is capped by `DISCOVERY_MAX_RETRIES`.
- Exhausted retries return structured connector errors, never internal provider
  details.

Shared rate limiting:

- The GLEIF connector uses a Redis-backed atomic sliding-window limiter.
- The limit is shared across API workers through Redis, not held in process
  memory.
- If Redis is unavailable, discovery fails closed with a safe
  `rate_limiter_unavailable` error rather than bypassing the provider limit.
- The Redis client uses bounded connection/socket timeouts.

## Security and reliability

- Every discovery request uses the existing workspace membership dependency.
- Client-supplied workspace IDs cannot bypass membership checks.
- Viewer role has no discovery access.
- Analyst can search but not convert; Sales/Campaign Manager/Owner/Admin with
  `leads:manage` can convert.
- Suspended memberships receive 404.
- Pending, restricted and disabled sources never execute.
- External HTTP requests have a bounded timeout and structured errors.
- Search page size is limited to 50 and page number to 100.
- No scraping, LinkedIn/Google Maps/Nominatim sourcing or restricted-platform
  access exists.
- No outreach, email or campaign action is triggered by discovery or conversion.

## Migration

- Revision: `0006_company_identity`
- Parent: `0005_discovery_sources`
- Adds `lei`, `registration_authority`, `registration_status` and
  `legal_entity_status` to organisations.
- Adds workspace/global partial unique LEI indexes.
- Backfills LEI from the latest GLEIF observation where a valid 20-character
  identifier is available.
- Backfills normalized legal entity status from raw ACTIVE/INACTIVE values.
- Extends the GLEIF source's permitted-field list.
- Downgrade removes the added organisation fields and indexes. It does not alter
  source observations or other tables.

## Known limitations

- Only GLEIF company/legal-entity discovery is enabled.
- GLEIF has no contacts, emails, industry, company size, revenue or buying intent.
- GLEIF does not support region or city search filters; those return HTTP 400.
- GLEIF legal-address country and registered jurisdiction are not proof of
  operational presence or active trading.
- ICP fit is categorical, not a probability or conversion score.
- Lead assessments are computed on demand and not stored as history.
- No automatic merge or reconciliation workflow.
- No saved discovery searches, background bulk discovery or scheduled crawling.
- No external connectors for Companies House, SEC EDGAR, Corporations Canada,
  CIPC, CAC or Wikidata.
- No AI scoring, outreach eligibility or email sending.
- The demo prospect-discovery dataset remains sample data and must not be
  treated as live.
