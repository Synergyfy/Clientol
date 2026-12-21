# External people discovery

Batch 1.3b.1 prepared Clientol for one approved external B2B people-data
provider. Batch 1.3b.2 implements a People Data Labs (PDL) connector and a
company-scoped search workflow. Batch 1.3b.3 adds review and save of selected
provider people as workspace-owned contacts, with explicit optional lead
creation. Batch 1.3b.4 hardens company matching, result transparency, provider
error handling and stale-token behaviour.

No provider account was created, no paid API call was made and no commercial
commitment exists. Live customer search and persistence remain disabled until
the activation and commercial-approval requirements below are met.

## Provider evaluation

Sources below are official provider documentation reviewed for this batch.
Pricing and contractual terms are subject to change and require commercial and
legal confirmation.

### Verified API facts

| Provider | Verified capability |
|---|---|
| **People Data Labs (PDL)** | `POST https://api.peopledatalabs.com/v5/person/search`; API key; per-record credits; default 10 requests/minute; `size` 1–100; `scroll_token` pagination; person fields include name, job title, title levels/role/class, current company name/id/website, location, emails, work email, phones and profile data. Official docs: <https://docs.peopledatalabs.com/docs/reference-person-search-api> and <https://docs.peopledatalabs.com/docs/fields>. |
| **Cognism** | `POST /persons/filter`, `/persons/filter/count` and `/persons/match`; OAuth 2.0 client credentials; explicit person filters for job title, seniority and department; dictionaries for departments, seniorities and countries; search tokens per record plus credits for first-time contact reveals; DNC/opt-out settings and compliance endpoints. Official docs: <https://docs.cognism.com/docs/endpoints> and <https://docs.cognism.com/reference/searchpersons>. |
| **Lusha** | `POST /v3/contacts/prospecting` returns previews and then `POST /v3/contacts/enrich` reveals full contact data; API key; filters include job title, seniority, location, industry, company size, technologies and signals; DNC exclusion option; credit-based reveal. Official docs: <https://docs.lusha.com/prospecting/overview>. |
| **Apollo** | `POST /api/v1/mixed_people/api_search`; API key or OAuth; search costs 0 credits and does **not** return email addresses or phone numbers; filters include titles, seniorities, person locations, organization IDs/domains, industries, headcount and technologies; enrichment is a separate call. Official docs: <https://docs.apollo.io/docs/people-api-search>. |

### Capability comparison

| Requirement | PDL | Cognism | Lusha | Apollo |
|---|---|---|---|---|
| Person search API | Verified | Verified | Verified | Verified |
| Company-specific search | Company name/id/website fields | Company filters | Company filters | Organization IDs/domains |
| Company matching identifiers | Provider company ID, name, website | Provider company filters | Provider company filters | Apollo organization ID/domain |
| Job title filter | Verified | Verified | Verified | Verified |
| Department filter | No direct department filter verified; title role/class can approximate | **Verified explicit department filter** | Not clearly verified in reviewed overview | Not clearly verified in reviewed people-search parameters |
| Seniority filter | Verified title levels | **Verified dictionary** | Verified | Verified |
| Geographic filter | Person/company location fields | Verified country/region filters | Verified location filters | Person and organization locations |
| Professional email | Yes, in person fields | Reveal via contacts segment | Enrich | Not in search; enrichment required |
| Email verification/quality | Provider email metadata; not Clientol verification | HIGH/MEDIUM quality; not Clientol verification | Verified reveal claims; confirm exact semantics | Search exposes availability/status; enrichment for value |
| Professional phone | Yes | Direct/mobile with DNC metadata | Enrich | Not in search; enrichment required |
| Current employment | Yes | Yes | Yes | Yes |
| Source provenance | Provider person ID and profiles | Person IDs, last-confirmed/quality fields | Preview/enrich IDs | Apollo person ID and refresh date |
| Authentication | API key | OAuth 2.0 client credentials | API key | API key or OAuth |
| Pagination | `size` + `scroll_token` | Cursor or offset | Paginated previews | Page/per-page |
| Public rate limits | Default 10 req/min | Per-operation rate limits and `Retry-After` | Confirm plan limits | Plan-based limits |
| Pricing model | Per returned record; free tier limited, Pro paid | Search tokens + reveal credits; quote-based packages | Credits; confirm current plan pricing | Search free; enrichment credits; plan-based |
| Commercial/retention terms | Internal business use, no resale/sublicence, cached-data and acceptable-use limits; confirm exact storage rights | API/MCP available on newer packages; existing packages may require upgrade; DPA/controller terms; confirm commercial rights | Lawful-purpose, no resale/spam, data-protection obligations; confirm retention | Internal-use API terms; no resale/competing service, LinkedIn automation or AI training; confirm integration rights |
| Lean SaaS implementation fit | **Strong self-service fit** | Strong compliance/department fit, slower commercial onboarding | Moderate; preview/enrich flow | Good for names/titles; weak for contact details without enrichment |

### Commercial and legal sources

- PDL subscription terms and privacy center:
  <https://privacy.peopledatalabs.com/policies?name=services-subscription-agreement>
- Apollo API terms: <https://www.apollo.io/terms/api> and
  <https://www.apollo.io/terms>
- Lusha API terms: <https://www.lusha.com/api-terms> and
  <https://docs.lusha.com/legal/terms>
- Cognism DPA and privacy policy: <https://www.cognism.com/customer-terms/DPA>
  and <https://www.cognism.com/en/privacy-policy>

### Assumptions and items requiring provider confirmation

- Current pricing, free-tier limits and whether API access is included in the
  intended plan.
- Exact commercial rights to display, cache and retain provider data inside a
  multi-tenant SaaS product.
- Current coverage and fill rates for the target countries.
- Whether provider quality labels mean verification, deliverability or another
  signal.
- Exact department support for Lusha and Apollo person search.
- Data-processing terms, international-transfer terms and data-subject-request
  responsibilities.

### Recommendation

**Recommended initial provider: People Data Labs (PDL), conditional on accepting
that department filtering is not a native PDL search filter.**

Reasons:

- Self-service API and per-record pricing make a lean initial integration
  practical.
- Company name/id/website, title, seniority, location, email, phone and profile
  fields cover the core workflow.
- Provider person IDs and scroll pagination support exact fetch and normalized
  provenance.

**If department filtering is a hard v1 requirement, Cognism should be evaluated
first instead.** It documents explicit department and seniority filters,
DNC/opt-out handling and compliance settings, but API access is sales-led and
quote-based.

Apollo is not recommended as the sole initial provider because people search
omits email addresses and phone numbers. Lusha is a viable alternative but its
pricing, coverage and exact department support require confirmation.

No provider is legally approved by this document. All providers remain
**pending commercial and legal approval**.

## Implemented PDL connector

`backend/app/discovery/pdl.py` implements `PeopleDiscoveryConnector` for PDL
Person Search.

- Endpoint: `POST {PEOPLE_DISCOVERY_API_BASE_URL}/person/search`.
- Authentication: server-side `X-Api-Key` header only. The key is read from
  `PEOPLE_DISCOVERY_API_KEY` and is never returned, logged or sent to the
  browser.
- Request body: a bounded Elasticsearch-style `query.bool.must`, `size` and,
  for continuation requests, `scroll_token`.
- HTTP behaviour: bounded timeout, existing retry/backoff, `Retry-After`
  handling and shared Redis rate limiting. Redis failure fails closed.
- Errors: provider HTTP failures, timeouts, malformed responses and rate limits
  become structured `ConnectorError` values. Raw provider responses, stack
  traces and authorization headers are never exposed.

### Supported request filters

| Filter | Behaviour |
|---|---|
| Company domain | `term` on `job_company_website`; preferred anchor. |
| Company legal name | `match_phrase` on `job_company_name`; low-confidence fallback only. |
| Person name | `match_phrase` on `full_name`. |
| Job title | `match_phrase` on `job_title` using the supplied title. |
| Seniority | `terms` on `job_title_levels`; values validated against PDL's documented levels. |

### Explicitly unsupported filters

- **Department** is not a native PDL person-search filter. It is rejected with
  HTTP 422 and reported as unsupported in the capability response.
- **Location** is not exposed as a person filter in this batch even though PDL
  stores location fields, because the current connector does not construct a
  reviewed location clause.
- Unsupported filters are never silently ignored.

### Company matching

1. The organisation is resolved with the existing workspace-scoped lookup. A
   non-visible or missing organisation returns 404.
2. The connector prefers the organisation's stored normalized website domain.
   This is an exact-domain anchor, not a claim that the provider verified the
   website.
3. If no domain is present and the connector supports company name, the legal
   name is used with an explicit possible-match warning.
4. If multiple workspace-visible organisations share the same normalized name,
   search is blocked with `ambiguous_company_match`. The user must add a website
   domain or distinguish the organisations.
5. Each result is independently categorised against the selected organisation:

   | Category | Evidence |
   |---|---|
   | `exact_domain` | Provider-reported employer domain equals the selected organisation's stored domain. |
   | `strong_name` | Provider-reported employer name exactly matches after normalization; name-based only. |
   | `possible_name` | Employer names share a token subset (for example, a group/subsidiary style difference). |
   | `uncertain` | No usable employer domain or name evidence, or conflicting domain evidence. |

6. `uncertain` results are displayed with a warning, cannot be selected in the
   UI and are blocked by the save service. `possible_name` results can be
   reviewed and saved but retain a visible warning.
7. If no supported identifier exists, the API returns 422 with an actionable
   message. The client cannot supply an arbitrary company identifier or search
   the whole provider database.
8. GLEIF organisations without domains therefore use the name fallback, are
   blocked when names are ambiguous, and may produce `uncertain` per-result
   matches.

### Pagination

- PDL uses scroll tokens, not page numbers.
- Clientol wraps the provider token in an opaque, HMAC-signed cursor with a
  dedicated `PEOPLE_DISCOVERY_CURSOR_SECRET`.
- The cursor is bound to the provider key, workspace ID, organisation ID and a
  fingerprint of the applied filters.
- Cursors expire after `PEOPLE_DISCOVERY_CURSOR_TTL_SECONDS`.
- Tampered, expired or re-scoped cursors return 422 with the stable
  `invalid_cursor` code. A cursor cannot move a continuation request to another
  workspace, organisation, provider or filter set.
- The provider token is never exposed directly to the browser.

### Result confidence and unavailable fields

The search response separates:

- **company-match category** per result (`exact_domain`, `strong_name`,
  `possible_name`, `uncertain`), independent of any contact or email confidence;
- **provider-reported fields** present in the current page;
- **unavailable fields** that were not reported in the current page;
- provider email quality, which is never Clientol email verification;
- source attribution and retrieval timestamps.

The UI labels person fields as provider-reported and keeps company-match
confidence, employment evidence, email quality and outreach eligibility as
separate concepts. It does not infer missing departments, seniority, emails or
current employment.

### Provider errors and retries

Provider failures use stable codes and bounded behaviour:

| Condition | Code | Behaviour |
|---|---|---|
| Missing/invalid server credentials | `provider_authentication_error` | No retry; configuration action required. |
| Provider permission rejection | `provider_permission_error` | No retry; configuration action required. |
| Invalid/rejected request | `provider_request_rejected` | No retry. |
| Rate limit | `rate_limited` | Bounded retry, respecting `Retry-After`; then 429. |
| Provider 5xx | `provider_unavailable` | Bounded retry; then 502. |
| Timeout/network failure | `timeout` / `network_error` | Bounded retry; then 504/502. |
| Malformed response | `invalid_response` | No retry; 502. |
| Expired/tampered page cursor | `invalid_cursor` | 422; rerun the search. |
| Expired search evidence | `search_expired` / `stale_search` | 422; rerun the search. |

Raw provider response bodies, authentication headers and stack traces are never
returned. Redis-backed rate limiting remains fail-closed; no unbounded in-memory
fallback is used for multi-worker operation.

### Usage events and audit

Each successful search logs a provider-neutral usage event (operation, provider,
result count, page metadata, `has_more`, optional credit estimate) and records a
`discovery_searched` audit event scoped to the workspace and organisation. The
event data identifies whether the request was a pagination request and records
the success outcome.

Provider failures record `people_discovery_search_failed` with the stable error
code and pagination flag, without provider response bodies or personal data.
Review requests record `people_discovery_reviewed` with aggregate outcome counts.
Save attempts and conversions are covered in the save section below.

Credit consumption is only reported when the provider supplies it. No billing,
charging or monthly workspace limit is implemented in this batch.

## Saving decision-makers as contacts

### Signed selection tokens

Each search result includes an opaque `selection_token`, and the search response
includes a signed `search_token`. Both are signed with the same server-side
`PEOPLE_DISCOVERY_CURSOR_SECRET` and bind:

- provider key;
- workspace ID;
- organisation ID;
- source ID;
- a query fingerprint of the applied filters;
- a per-search identifier;
- an expiry (`PEOPLE_DISCOVERY_SELECTION_TTL_SECONDS`, default 30 minutes);
- for selection tokens, the normalized person fields returned after source-field
  gating.

The payloads are readable by the browser (they contain only fields already shown
in the search result) but cannot be modified without invalidating the signature.
Review and save require the `search_token`. A selection token from an earlier
search is rejected when paired with a newer search token, and cross-workspace or
cross-organisation search tokens return `stale_search`. Expired search tokens
return `search_expired`. No write occurs for stale evidence.

### Review and save endpoints

`POST .../people-discovery/review` accepts a `search_token` and 1–25 selection
tokens and returns per-person duplicate, company-match and governance warnings
without writing contacts. `POST .../people-discovery/save` applies the same
checks and then saves each ready person independently so one duplicate, stale or
invalid selection cannot discard unrelated valid selections.

Both routes require authentication, workspace membership, organisation
visibility and `contacts:manage`. Lead creation is additionally checked against
`leads:manage` on the server; a contact can still be saved when the role cannot
create leads.

### Save-time governance

Source governance is re-evaluated at save time, not trusted from the search
response or the browser. Persistence is blocked unless:

1. the feature flag is enabled;
2. the configured provider and registered connector match the token;
3. the source is visible to the workspace;
4. the source is active;
5. the licence is approved;
6. commercial use is allowed;
7. the source permits the required `full_name` and `source_record_id` fields;
8. the connector configuration is valid.

Optional fields are intersected with the source's current `permitted_fields`.
A field that is removed from the source after search is not persisted. PDL email
quality is stored only as observation metadata and never promoted to Clientol's
`email_verification_status`, which remains `unknown` for saved provider data.

### Contact, employment and provenance mapping

For each newly saved person:

- a workspace-owned `Contact` is created (never a global contact);
- a current `ContactOrganisation` links it to the selected workspace-visible
  organisation;
- permitted fields are recorded as append-only `SourceObservation` rows with the
  provider record ID, retrieval time, access method and attribution;
- the contact retains unknown email verification status;
- no outreach eligibility, campaign, qualification or enrichment is set.

Existing contacts are never overwritten. If the provider record is already
linked to a workspace contact, the result is `already_exists`. If email or
profile URL matches an existing contact, the result is `duplicate` with the
existing contact and reason, and no merge occurs. Repeated requests are
idempotent through the provider-record observation lookup. A name-only match is
not treated as a duplicate by itself, because it would produce false positives;
the existing email/profile matching convention is reused.

### Partial success and lead creation

Each selected person returns one outcome:

- `saved`: contact and employment created;
- `already_exists`: this provider record is already saved;
- `duplicate`: a likely existing contact was found;
- `blocked`: governance or permitted fields prevent persistence;
- `failed`: invalid/expired token or invalid provider data.

When the user explicitly selects it, a successfully saved contact can create a
workspace lead through the existing contact-to-lead service. Lead creation
reuses the existing duplicate check and can return `created`, `duplicate`,
`not_permitted` or `failed` without undoing the contact save. Leads start as
`new` / `unreviewed`, are not assigned and are never automatically qualified or
opted into outreach.

### Usage and audit

Save attempts record a workspace-scoped `people_discovery_save_attempted` audit
event. Successful conversions also record `discovery_result_converted`, while
the existing contact, employment and lead services record their normal creation
audits. A provider-neutral save usage event logs requested, saved,
already-existing, duplicate, blocked, failed and lead-created counts. No credits
are deducted, priced or charged.

No migration is required: audit event types are stored as strings, and the
existing contact, employment, observation and lead tables are reused.

## Architecture

New provider-neutral modules:

- `backend/app/discovery/people_base.py`
  - `PeopleDiscoveryQuery`
  - `NormalisedPerson`
  - `PeopleConnectorPage`
  - `PeopleDiscoveryConnector`
  - `validate_people_query`
- `backend/app/discovery/people_registry.py`
  - separate people connector registry
- `backend/app/discovery/people_governance.py`
  - independent source eligibility evaluation
- `backend/app/discovery/people_usage.py`
  - provider-neutral usage event foundation
- `backend/app/discovery/people_cursor.py`
  - HMAC-signed opaque pagination cursors bound to workspace, organisation,
    provider and filters
- `backend/app/discovery/pdl.py`
  - PDL connector implementation
- `backend/app/discovery/people_selection.py`
  - signed, expiring review/save selection tokens
- `backend/app/discovery/people_service.py`
  - company-scoped capability and search orchestration
- `backend/app/discovery/people_save_service.py`
  - save-time governance, duplicate review, contact/employment/provenance
    creation and optional lead creation
- `backend/app/api/people_discovery.py`
  - authenticated workspace and organisation routes
- `backend/app/schemas/people_discovery.py`
  - capability, request and normalized-result schemas
- `backend/app/discovery/http.py`
  - bounded JSON `POST` support for provider search APIs; existing GET
    behaviour, retry/backoff and `Retry-After` handling are preserved

The PDL connector is registered lazily only when
`PEOPLE_DISCOVERY_PROVIDER=pdl`. Registration still fails closed unless the
feature flag, credentials, source governance and connector configuration all
pass. The existing company `DiscoveryConnector`, GLEIF connector and company
registry are unchanged.

### API routes

```text
GET  /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/people-discovery
POST /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/people-discovery/search
POST /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/people-discovery/review
POST /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/people-discovery/save
```

Both routes require authentication and `prospects:read`. The search route also
requires the feature flag, a registered connector, an eligible provider source,
a visible organisation and a supported company anchor. Secrets and raw provider
internals are never returned.

Status codes:

- 200: capability or normalized results.
- 403: missing workspace permission.
- 404: organisation not visible in this workspace.
- 422: unsupported filter, no reliable company identifier, invalid page size or
  invalid/re-scoped cursor.
- 429: provider rate limit reached.
- 502: provider or malformed-response failure.
- 503: feature disabled, source not approved or connector not configured.

## Provider capability declarations

Every people connector must declare:

- `key` and `name`.
- `supported_filters`.
- `permitted_fields`.
- `max_page_size`.
- `supports_exact_fetch`.
- `validate_configuration()`.
- `search(query)`.
- `fetch(source_record_id)`.

`validate_people_query()` rejects:

- a query without a company anchor;
- an invalid page or page size;
- any active filter the provider has not declared.

Unsupported filters are never silently discarded.

## Company-scoped discovery rules

People discovery is restricted to an organisation already visible to the active
workspace.

- The API verifies the organisation through the existing workspace-scoped
  organisation lookup before any provider call.
- Shared/global organisations may be searched when visible.
- Private organisations remain inaccessible to other workspaces.
- The client cannot supply an arbitrary provider company ID to bypass
  organisation visibility.
- The service builds the provider query only from validated organisation
  identity: a normalized domain first, then the legal name when the connector
  supports it.
- GLEIF does not provide a domain, industry, employee count or contact data.
- Ambiguous or unavailable company matches are exposed to the user rather than
  silently selecting an unrelated company. Name-only matches are labelled
  low-confidence and require verification.

## Configuration and secrets

Configuration is server-side only:

```text
PEOPLE_DISCOVERY_ENABLED=false
PEOPLE_DISCOVERY_PROVIDER=
PEOPLE_DISCOVERY_API_BASE_URL=
PEOPLE_DISCOVERY_API_KEY=
PEOPLE_DISCOVERY_CURSOR_SECRET=
PEOPLE_DISCOVERY_CURSOR_TTL_SECONDS=1800
PEOPLE_DISCOVERY_SELECTION_TTL_SECONDS=1800
PEOPLE_DISCOVERY_HTTP_TIMEOUT_SECONDS=8
PEOPLE_DISCOVERY_MAX_RETRIES=2
PEOPLE_DISCOVERY_MAX_RETRY_DELAY_SECONDS=2
PEOPLE_DISCOVERY_RATE_LIMIT_PER_MINUTE=10
PEOPLE_DISCOVERY_RATE_LIMIT_WINDOW_SECONDS=60
PEOPLE_DISCOVERY_RATE_LIMIT_REDIS_TIMEOUT_SECONDS=1
PEOPLE_DISCOVERY_MAX_PAGE_SIZE=50
```

`PEOPLE_DISCOVERY_API_KEY` and `PEOPLE_DISCOVERY_CURSOR_SECRET` use `SecretStr`.
Credentials must never be returned to the frontend, logged or placed in
examples. The cursor secret must be a long random value and must be stable
across API workers so pagination continues to validate.

Configuration alone does not enable people discovery. A provider source must
also be visible, active, licence-approved, commercial-use allowed, backed by a
registered connector and pass connector configuration validation.

## Source approval lifecycle

The following remain separate:

1. Provider configured.
2. Provider operational.
3. Licence approved.
4. Commercial use permitted.
5. Permitted fields established.
6. Connector registered.
7. Feature enabled.

A newly introduced provider source must default to:

- `status=active` only if explicitly intended;
- `licence_status=pending_review`;
- `commercial_use_allowed=false`;
- no assumed caching or retention rights;
- no customer discovery until reviewed.

Workspace owners/admins must not self-approve external provider sources.

## Normalization contract

`NormalisedPerson` maps to existing models without creating a new people
directory:

| Normalized field | Clientol mapping |
|---|---|
| `source_record_id` | `SourceObservation.source_record_id` |
| `full_name`, `first_name`, `last_name` | `Contact.full_name`, `first_name`, `last_name` |
| `job_title`, `department`, `seniority` | `ContactOrganisation` fields |
| `employment_status` | `ContactOrganisation.employment_status` |
| `provider_company_id`, `provider_company_name`, `company_domain`, `company_lei` | Company-match evidence/provenance |
| `email` | `Contact.email` |
| `provider_email_quality` | Observation metadata; not `email_verification_status` by itself |
| `email_verification_status` | Only when the provider explicitly supplies verification semantics |
| `phone` | `Contact.phone`, only when permitted |
| `profile_url` | `Contact.profile_url` |
| `country`, `region`, `city` | Contact location fields |
| `source_url` | `SourceObservation.record_url` |
| `source_updated_at` | Provider-reported freshness evidence; omitted when absent |
| `retrieved_at` | `SourceObservation.retrieved_at` |
| `confidence`, `attribution` | Observation metadata |

The search response returns only normalized fields needed for review. Optional
fields are intersected with the source's `permitted_fields`; a field that is not
permitted is returned as unknown rather than silently exposed. `full_name` and
`source_record_id` are required permissions, and the source fails closed with
503 when either is missing. Full provider responses are not persisted or
returned. PDL email quality is provider-reported metadata and is never mapped to
Clientol's independently verified email status.

Rules:

- Provider quality is not Clientol verification.
- A profile URL does not prove current employment.
- Provider seniority classification is not independently verified.
- Missing values remain unknown.
- Do not infer personal email, home address, date of birth or other sensitive
  data.
- No automatic global contact creation.

## Usage-accounting foundation

`PeopleUsageEvent` records:

- workspace ID;
- provider key;
- operation (`search` or `fetch`);
- result count;
- page and page size;
- total and `has_more`;
- estimated credit units, where supplied;
- provider request ID, where available;
- error code.

No billing, charging or credit purchasing is implemented. Future accounting
should aggregate search requests, returned records, reveal/enrichment operations,
failures, retries and monthly limits per workspace.

## Frontend workflow

The organisation detail page exposes an expandable **Find decision-makers**
panel. It:

- loads provider availability and the company-match category for the visible
  organisation;
- shows which organisation the search is anchored to;
- explains when discovery is disabled, the source is not approved, or the
  company name is ambiguous;
- lists supported filters and explicitly states that department filtering is
  unavailable with PDL;
- distinguishes exact-domain, strong-name, possible-name and uncertain matches;
- disables selection for uncertain matches and blocks them server-side;
- supports person name, job title and seniority filters;
- shows loading, empty, error and results states;
- labels provider-reported fields and email quality, and states that Clientol has
  not independently verified them;
- displays unavailable fields, provider attribution, retrieval timestamp and
  provider record ID;
- explains whether a provider error is temporary or requires configuration
  action;
- prompts the user to rerun the search when search or pagination evidence has
  expired;
- uses opaque signed cursors for Previous/Next navigation;
- supports per-result selection and select-all for the current result page;
- shows a review step with duplicate warnings and governance blocks;
- saves only after an explicit action and shows per-person outcomes;
- offers an explicit, permission-checked option to create a workspace lead;
- links successfully saved or already-existing contacts to the existing contact
  drawer;
- never saves automatically, never creates leads automatically and never shows
  fake results.

No sample provider records are introduced. The panel renders a clear
unavailable state when configuration or governance does not permit search.

## Mocked development and tests

Focused tests use a fake `PeopleConnector` and fake HTTP POST client. They do
not call PDL or any paid API. Coverage includes:

- request construction and API-key header handling;
- response normalization, missing fields and malformed records;
- exact-domain, strong-name, possible-name and uncertain company matching;
- ambiguous company names requiring refinement;
- unsupported department and invalid seniority values;
- signed cursor round-trip, tampering, re-scoping and expiry;
- search-token and selection-token expiry, search binding and stale rejection;
- provider authentication, rate-limit, timeout, unavailable and malformed
  response codes;
- non-retryable authentication errors and bounded transient retries;
- provider-reported field labelling and unavailable fields;
- Redis fail-closed behaviour and safe logging;
- workspace isolation, permission checks, feature flags and source governance;
- audit and usage metadata;
- save-time governance re-evaluation for pending, restricted, disabled and
  commercially unapproved sources;
- field-level permitted-field enforcement and email-quality separation;
- duplicate review, manual-field preservation and idempotent repeated saves;
- partial success across multi-select saves;
- explicit, unqualified lead creation and lead duplicate handling;
- tampered and expired selection tokens;
- cross-workspace and cross-organisation save rejection.

Run only the focused people-discovery tests while iterating:

```powershell
backend\.venv\Scripts\python.exe -m pytest `
  backend\tests\test_pdl_connector.py `
  backend\tests\test_people_discovery.py `
  backend\tests\test_people_discovery_api.py `
  backend\tests\test_http_rate_limit.py -q
```

A local PostgreSQL test database is required by the API tests. To try the UI
without a provider, keep `PEOPLE_DISCOVERY_ENABLED=false`; the panel will show
the unavailable state. To exercise mocked search end-to-end, register a fake
connector in a test only. Do not point development at a paid provider without
commercial approval.

## Activation requirements

Real customer search stays unavailable until **all** of the following are true:

1. `PEOPLE_DISCOVERY_ENABLED=true`.
2. `PEOPLE_DISCOVERY_PROVIDER=pdl`.
3. `PEOPLE_DISCOVERY_API_BASE_URL` and `PEOPLE_DISCOVERY_API_KEY` are set
   server-side.
4. `PEOPLE_DISCOVERY_CURSOR_SECRET` is set and stable across workers.
5. A visible PDL `DataSource` exists with `connector_key=pdl`.
6. The source is `status=active`.
7. `licence_status=approved`.
8. `commercial_use_allowed=true`.
9. `permitted_fields` contains the fields to be displayed.
10. Commercial, DPA, retention and international-transfer approval is recorded.
11. Storage and display rights explicitly cover the fields intended for
    persistence and `permitted_fields` matches that approval.
12. Per-workspace usage limits and provider spend controls are in place.

A source must not be seeded as production-approved. Until approval, keep it at
`licence_status=pending_review` and `commercial_use_allowed=false`. Approval is
a separate administrative action, not something a workspace owner can grant
through the product.

## Outstanding decisions before live integration

1. Complete commercial and legal approval for PDL.
2. Confirm commercial rights, caching, retention, DPA and international-transfer
   terms.
3. Confirm target-country coverage, fill rates and pricing.
4. Decide how GLEIF organisations without domains should be matched, including
   whether to collect a website during onboarding.
5. Approve the provider source row and permitted fields.
6. Add per-workspace usage limits and spend alerts before enabling paid calls.
7. Decide whether department filtering is a hard requirement; if so, evaluate
   Cognism before relying on PDL.

## Recommended Batch 1.3b.5 scope

Keep the provider boundary stable and prepare controlled activation:

- validate the connector and save mapping against an approved PDL sandbox
  response shape;
- decide whether GLEIF organisations must collect a website domain before
  people discovery is enabled;
- add durable per-workspace search/save/credit usage persistence and limits only
  after commercial approval;
- seed the PDL source as pending review in a reversible migration when approval
  is recorded;
- add an explicit provider-observation review inside the saved-contact drawer;
- keep enrichment, outreach, scoring, campaigns and automatic conversion out of
  scope.
