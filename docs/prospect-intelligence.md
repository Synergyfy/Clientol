# Prospect intelligence data foundation

Batch 0.7 adds the durable data model and management APIs that future prospect
discovery, contact intelligence, lead management and outreach features will use.
It does **not** add discovery, scraping, enrichment, email or AI behaviour.

The approved-source discovery workflow built on this foundation is documented in
[prospect-discovery.md](prospect-discovery.md). Deterministic ICP assessment,
evidence confidence and the lead qualification workflow are documented in
[icp-assessment-and-qualification.md](icp-assessment-and-qualification.md).

## Global versus workspace-owned data

The schema deliberately separates shared intelligence from workspace records.

### Shared/global records

- `organisations`
- `contacts`
- `contact_organisations` (employment relationships)
- `data_sources`
- `source_observations`

A global record has `owner_workspace_id = NULL`. It is readable by every
workspace that has the relevant permission, but it is **read-only through
workspace endpoints**. A record created through a workspace endpoint has
`owner_workspace_id` set to that workspace and is visible only to that
workspace.

Visibility rule used by every read query:

```text
owner_workspace_id IS NULL OR owner_workspace_id = <authorised workspace>
```

Mutations additionally require `owner_workspace_id = <authorised workspace>`.
This prevents workspace A from editing a shared record or another workspace's
private record.

### Workspace-specific records

- `workspace_leads`

Leads contain the workspace's status, priority, assignment, private notes,
qualification decision and acquisition context. A global organisation or
contact never becomes a lead automatically, and no workspace lead data is
visible through organisation/contact endpoints.

When a source observation contains customer-provided information, the
observation itself has `owner_workspace_id` set to the customer workspace, so
another workspace cannot read it even though it references a shared entity.

## Entity model

### Organisations

`organisations` stores company/organisation facts:

- name and `normalized_name`
- trading name
- website URL and `normalized_domain`
- description, industry, sub-industry, organisation type
- country, region, city, address
- company size range, employee count, revenue range
- public business phone, general business email
- company profile URL
- LEI, registration authority, registration number, registration jurisdiction
- raw organisation status and normalized legal entity status
- registration status
- first/last observed timestamps
- `archived_at`
- timestamps

All fields except `name` are optional. Unknown values stay `NULL`; the system
never fabricates company information. `employee_count` must be non-negative.
Country codes are two-letter ISO codes.

### Contacts

`contacts` stores individual professional facts:

- first name, last name and full name plus `normalized_name`
- professional title, job title, department, seniority
- professional email and `normalized_email`
- explicit `email_verification_status` (`unknown`, `unverified`, `verified`,
  `risky`, `invalid`)
- professional phone, profile URL and normalised profile URL
- country, region, city
- professional status
- first/last observed timestamps
- `archived_at`
- timestamps

A valid email format is not treated as verification. Unless a source explicitly
supplies a verification result, the status remains `unknown`.

When a contact's normalized professional email changes:

- a different non-null address resets `email_verification_status` to
  `unverified`;
- clearing the email resets it to `unknown`;
- a formatting-only change that normalizes to the same address does not reset
  it;
- unrelated contact updates do not change it.

The reset is deterministic and is recorded as a new manual observation. Existing
email and verification observations remain in history; the previous status is
not presented as valid for the new address. The reset takes precedence over a
verification status submitted in the same email-change update.

### Contact search filters

`GET /api/v1/workspaces/{workspace_id}/contacts` searches contacts already
stored in Clientol. It does not call an external people-data source. It accepts
optional, composable query parameters:

| Parameter | Semantics |
|---|---|
| `search` | Case-insensitive contains match on full name, normalised name or normalised email |
| `organisation_id` | Matches contacts with an employment relationship at the visible organisation |
| `title` | Case-insensitive contains match on the employment `job_title`, not `contacts.title` |
| `department` | Case-insensitive contains match on the employment department |
| `seniority` | Case-insensitive contains match on the employment seniority |
| `has_email` | `true` requires a stored email; `false` requires no stored email |
| `email_verification_status` | Exact `EmailVerificationStatus` value |
| `employment_status` | Exact `EmploymentStatus` value: `current`, `former` or `unknown` |
| `include_archived` | Include soft-archived contacts when `true` |
| `limit` / `offset` | Existing pagination convention: 1–200 per page, zero-based offset |

Employment filters are evaluated against `contact_organisations`, never against
the legacy `contacts.title` field. All employment filters in one request apply
to the same employment record. Only visible employment records at visible
organisations are considered. If any of `organisation_id`, `title`,
`department` or `seniority` is supplied without `employment_status`, only
`current` employment is considered. Pass `employment_status=former` to search
former relationships explicitly. This prevents a former title from being
presented as a current role.

An `organisation_id` must identify an organisation visible to the workspace.
Invisible or unknown IDs match no records; they do not reveal whether the
organisation exists elsewhere. Contact, employment and organisation visibility
are checked independently.

The contact list remains a JSON array. Pagination metadata is returned in
headers without changing the response body:

- `X-Total-Count` — total matching contacts
- `X-Limit` — applied page size
- `X-Offset` — applied offset

Contact search requires `contacts:read`. Contact creation and modification
remain `contacts:manage`. The permission matrix is unchanged: Viewer has no
contact access and Analyst remains read-only.

### Current employment in contact responses

`ContactResponse` includes a nullable `current_employment` object:

```json
{
  "organisation_id": "…",
  "organisation_name": "Example Ltd",
  "job_title": "VP Sales",
  "department": "Sales",
  "seniority": "vp",
  "employment_status": "current",
  "start_date": "2023-01-01"
}
```

Only a workspace-visible current employment and a workspace-visible
organisation are returned. A contact with no visible current employment
returns `null`. Current employment is never inferred from an email domain,
company name or profile URL.

`contact.country`, `contact.region` and `contact.city` describe the person's
location. They are not the organisation's legal, headquarters or operating
location. Use the organisation record for company location.

### Employment relationships

`contact_organisations` connects a contact to an organisation and stores:

- job title, department, seniority
- `employment_status` (`current`, `former`, `unknown`)
- start and end dates
- first/last observed timestamps
- timestamps

A contact can have many historical relationships. A partial unique index on
`contact_id` where `employment_status = 'current'` prevents contradictory
current-employer records. To change employer, end the existing current
relationship first, then create the new one. The API returns HTTP 409 when a
second current relationship is attempted.

### Data sources

`data_sources` records the approved origin of data:

- name, description
- `source_type`
  (`official_api`, `licensed_provider`, `approved_public_directory`,
  `customer_integration`, `customer_import`, `manual`, `other`)
- `status` (`active`, `disabled`)
- licence/permission reference
- attribution requirements
- optional connector key
- timestamps

Disabling a source prevents new observations from that source. No source
connector or scraping infrastructure exists in this batch.

### Source observations

`source_observations` preserves each retrieval instead of overwriting values:

- data source
- entity type and exactly one of organisation, contact or employment ID
- source record identifier and original record URL
- access method
- retrieval timestamp and last verified timestamp
- confidence level
- field name and field value
- attribution
- workspace ownership where the observation is private
- timestamps

Multiple observations for the same field are preserved. Updating an observation
only allows verification timestamp, confidence and attribution changes; the
original value is not silently replaced. Creating an observation advances the
entity's `last_observed_at` when the retrieval is newer.

Source-observation retrieval is bounded and paginated:

- `limit`: 1-200, default 50.
- `offset`: zero-based.
- Response headers: `X-Total-Count`, `X-Limit`, `X-Offset`.
- Stable order: `retrieved_at` descending, then `created_at` descending, then
  observation ID descending.
- `include_employment=true` with `contact_id` combines contact and visible
  employment observations under one total count. Pages do not omit or duplicate
  employment observations.

### Contact and employment provenance

#### Manual entry convention

Direct workspace entry uses or reuses a workspace-owned manual data source. If
no active workspace-owned manual source exists, Clientol creates one named
`Clientol manual entry`. The source has:

- `source_type = manual`
- `access_method = manual`
- `status = active`
- `licence_status = approved` — internal workspace entry, not a third-party
  licence
- `commercial_use_allowed = false`
- no connector key

Manual observations are workspace-owned. Their `source_record_id` is
`manual:<entity_type>:<entity_id>`; `record_url` is null; `retrieved_at` is the
contact or employment write time; `last_verified_at` is null; `confidence` is
`unknown`; and attribution is null. The contact or employment audit event
records the actor; the observation records the timestamp.

Recorded contact fields, when supplied:

- `full_name`
- `email`
- `email_verification_status`
- `phone`
- `profile_url`
- `title`
- `job_title`
- `department`
- `seniority`

Recorded employment fields, when supplied:

- `organisation_id`
- `job_title`
- `department`
- `seniority`
- `employment_status`
- `start_date`
- `end_date`

Creation records supplied non-null values. Updates record the fields explicitly
changed, including explicit nulls where a value is cleared. A manual
`email_verification_status` is a user-entered field, not independent
verification; the presence of an observation does not make it verified.

#### Customer-provided convention

Customer-provided information uses the existing source types
`customer_import` with `file_import`, or `customer_integration` with
`integration`, and a workspace-owned source. No customer import or integration
is implemented in this batch.

#### External-source convention

External observations use `official_api`, `licensed_provider`,
`approved_public_directory` or `other`. The source must be visible, active,
licence-approved and permitted for commercial use. Observations are still
workspace-owned, so a shared source or shared contact does not expose one
workspace's evidence to another.

#### Ownership and visibility

Observation visibility is workspace ownership plus `NULL` for shared records.
The referenced data source must also be visible. Entity lookups for
organisation, contact and employment filters independently enforce visibility.
A shared/global contact may be readable while its evidence remains private to
the workspace that recorded it.

#### Verification and confidence semantics

- `confidence` describes evidence quality, not verification.
- `last_verified_at` is set only when a source or caller explicitly supplies a
  verification timestamp.
- Manual observations use `confidence = unknown` and `last_verified_at = null`.
- An observation is evidence that a value was observed, not proof that the value
  is correct, current or verified.
- Conflicting values remain separate observations. Nothing is merged or silently
  replaced.

#### API retrieval

Existing endpoint:

```text
GET /api/v1/workspaces/{workspace_id}/source-observations
```

Supported filters include `entity_type`, `organisation_id`, `contact_id`,
`contact_organisation_id`, `limit` and `offset`. When `contact_id` is supplied,
`include_employment=true` returns observations for both the contact and its
visible employment relationships. `include_employment` requires `contact_id`
and otherwise returns HTTP 422.

The response retains the observation fields and adds a nested `data_source`
object:

```json
{
  "data_source": {
    "id": "…",
    "name": "Clientol manual entry",
    "source_type": "manual",
    "provenance_kind": "manual"
  }
}
```

`provenance_kind` is one of `manual`, `customer_provided`, `external` or
`other`. The contact evidence drawer uses it to distinguish manual/customer
evidence from external evidence without interpreting the source-type enum
itself.

Reading observations requires `sources:read`; writing or updating them requires
`sources:manage`. The permission matrix is unchanged.

#### Duplicate handling and history

When a stable `source_record_id` and `field_name` are present, a repeated
submission whose latest value is identical returns the existing observation
instead of creating a duplicate. A changed value creates a new observation.
Without a stable source record ID, observations are always appended. Historical
values are never overwritten.

## Deduplication

Normalisation helpers live in `app/core/normalisation.py`:

- organisation names: lowercase, ASCII-folded, punctuation removed, legal
  suffixes such as Ltd/Inc/LLC/GmbH removed
- person names: lowercase, ASCII-folded, punctuation removed
- domains: scheme/path stripped, lowercased, `www.` removed, IDNA encoded
- HTTP URLs: scheme/host normalised, default ports removed, trailing slash
  removed
- country codes and currencies normalised

Duplicate detection is evidence-based and non-destructive:

- organisations match on the same normalised domain, or the same normalised
  name with a compatible/unknown country
- contacts match on the same normalised professional email or profile URL
- leads match on an active lead for the same organisation or contact in the same
  workspace

When a likely duplicate exists, the API returns HTTP 409 with the existing
record IDs. The client must explicitly resend with `allow_duplicate=true` to
create a separate record. Nothing is merged automatically, no fuzzy matching
engine exists, and a domain is never treated as a universal organisation
identity key.

Safe database constraints:

- unique `(owner_workspace_id, normalized_profile_url)` for contacts
- one current employment per contact
- source observations require exactly one entity reference
- employee counts, dates, prices and enum values are constrained

## Lead status and qualification

`workspace_leads` supports:

- workspace ID
- optional organisation ID and optional contact ID
- display label
- lead source label
- status: `new`, `researching`, `qualified`, `unqualified`, `contacted`,
  `engaged`, `converted`, `archived`
- priority: `low`, `medium`, `high`
- optional assigned workspace member
- workspace notes
- last activity timestamp
- `archived_at`
- timestamps

Qualification is stored separately from lead status:

- `qualification_status`: `unreviewed`, `needs_review`, `qualified`,
  `unqualified`
- `qualification_method`: `manual`, `rule_based` (`ai_assisted` is reserved but
  rejected in this release)
- reason and notes
- matched, unknown and mismatched criteria arrays
- optional ICP reference and qualification timestamp

Qualification is explicit. A lead is never auto-qualified because an industry
or size filter matches, and a qualified lead is not automatically authorised
for outreach.

## API endpoints

Workspace-scoped routes reuse the existing membership and permission
dependencies:

| Method | Path | Permission |
|---|---|---|
| GET/POST | `/api/v1/workspaces/{workspace_id}/organisations` | `organisations:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/organisations/{organisation_id}` | `organisations:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/contacts` | `contacts:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/contacts/{contact_id}` | `contacts:read` / `manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/contacts/{contact_id}/employments` | `contacts:read` / `manage` |
| PATCH | `/api/v1/workspaces/{workspace_id}/employments/{employment_id}` | `contacts:manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/data-sources` | `sources:read` / `manage` |
| PATCH | `/api/v1/workspaces/{workspace_id}/data-sources/{source_id}` | `sources:manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/source-observations` | `sources:read` / `manage` |
| PATCH | `/api/v1/workspaces/{workspace_id}/source-observations/{observation_id}` | `sources:manage` |
| GET/POST | `/api/v1/workspaces/{workspace_id}/leads` | `leads:read` / `manage` |
| GET/PATCH | `/api/v1/workspaces/{workspace_id}/leads/{lead_id}` | `leads:read` / `manage` |
| POST | `/api/v1/workspaces/{workspace_id}/leads/{lead_id}/qualify` | `leads:qualify` |

The prompt's suggested global `/api/v1/organisations` routes were adapted to
workspace-scoped routes. This avoids unrestricted global search and makes the
tenant check unavoidable. There are no bulk ingestion or connector endpoints.

## Permissions

| Permission | Owner | Admin | Campaign Manager | Sales Rep | Analyst | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `organisations:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `organisations:manage` | ✓ | ✓ | | ✓ | | |
| `contacts:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `contacts:manage` | ✓ | ✓ | | ✓ | | |
| `sources:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `sources:manage` | ✓ | ✓ | | | | |
| `leads:read` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `leads:manage` | ✓ | ✓ | ✓ | ✓ | | |
| `leads:qualify` | ✓ | ✓ | ✓ | ✓ | | |

Suspended memberships, non-members and suspended workspaces receive 404 so
workspace existence is not revealed. Missing permissions return 403.

### Permission contract check

`shared/permission-contract.json` is the canonical machine-readable role and
permission contract. The frontend `src/lib/permissions.ts` helper derives its
UI-only capability checks from that file. The backend remains the security
authority.

`backend/tests/test_permission_contract.py` compares the shared contract with
`backend/app/auth/permissions.py` and fails on missing roles, missing
permissions, unexpected permissions or duplicate entries.

Run it from `backend` with the normal test database environment:

```bash
backend\.venv\Scripts\python.exe -m pytest tests\test_permission_contract.py -q
```

Writes record existing audit events: organisation/contact/employment creation
and updates, lead creation/update/qualification, data-source changes and source
observation creation.

## Migration

- Revision: `0004_prospect_intelligence`
- Parent: `0003_business_setup`
- Creates `organisations`, `contacts`, `contact_organisations`, `data_sources`,
  `workspace_leads` and `source_observations`, with indexes, foreign keys,
  check constraints and the partial current-employment unique index.
- Downgrade drops the six tables in dependency order.

## Frontend

`/leads` is a protected route using the existing `DashboardShell` and design
system. It provides three tabs:

- **Leads** — list, create from an existing organisation/contact, edit status,
  priority, source and workspace notes, view and save qualification, archive.
- **Organisations** — list, create and archive workspace-owned organisations,
  with links to the organisation detail view.
- **Contacts** — list, create and archive contacts, optionally creating the
  initial current employment relationship, and open a contact evidence drawer.

Organisation detail is available at
`/leads/organisations/{organisation_id}`. It shows legal identity and company
details, server-side filtered contacts for that organisation, current employment,
pagination metadata, contact provenance, manual contact creation with review,
and explicit contact-to-lead creation. Creating a lead never auto-qualifies it
or grants outreach permission.

The organisation page includes a disabled **Find decision-makers** entry point
explaining that external people discovery requires provider approval, commercial
clearance and server-side credentials. See
[external people discovery](people-discovery.md).

The contact evidence drawer uses the paginated source-observation endpoint with
a page size of 20. It shows the current page, total observation count, and
working Previous/Next controls, including empty-page, loading and error states.
Employment-history organisation names are resolved with targeted
`GET /organisations/{id}` lookups and a small drawer-local cache rather than a
first-200 organisation list. Archived organisations remain resolvable;
inaccessible or missing organisations display a safe unavailable label.

Loading, empty, success, error, validation, duplicate-conflict and read-only
states are implemented. Manage actions are hidden or disabled for roles without
the corresponding permission, while the backend remains authoritative. No sample
prospects are shown as live data. The sidebar's Lead Management link now points
to `/leads` and the previous fake count badge was removed.

## Batch 1.3a.5 pre-provider hardening

- Contact email changes reset verification deterministically while preserving
  historical observations and audit events.
- Source-observation retrieval is paginated with total-count headers and stable
  ordering; the evidence drawer uses server-side pages rather than a first-200
  snapshot.
- Employment history resolves organisation names through targeted,
  tenant-safe organisation-by-ID lookups.
- `shared/permission-contract.json` is validated against the backend matrix and
  is the source for frontend capability visibility.

## Batch 1.3a.4 workflow review

Verified with focused PostgreSQL-backed tests:

- GLEIF-style discovery conversion creates an organisation, legal identity fields,
  source observations and a workspace lead.
- Repeated conversion reuses identical observations and blocks duplicate leads.
- Organisation contact filters, current employment, pagination headers and
  current/former semantics behave as documented.
- Manual contacts and employments write workspace-owned manual provenance.
- Contact and employment evidence retrieval is workspace-scoped.
- Shared contacts remain readable while evidence remains workspace-private.
- Lead creation, duplicate conflicts and role permissions are enforced by the
  backend.

Not verified in this review:

- No browser end-to-end run was performed: Clerk test configuration and local
  environment files were not available, Playwright was not installed, and Redis
  was not running.
- No full frontend build or full TypeScript check was run.
- No live GLEIF request was made.

Environment observed:

- PostgreSQL 17 was available and used for focused tests.
- Redis was not running; the selected contact/provenance tests do not require it.
- Docker was not available.
- Node and npm were available; the frontend dependency tree was present.
- Clerk runtime configuration was absent.

Review fixes applied:

- A contact save where the contact succeeds but employment association fails now
  leaves the warning visible instead of opening the contact drawer over it.
- The contact evidence drawer was subsequently updated in Batch 1.3a.5 to use
  server-side pagination; the interim 200-observation cap warning has been
  replaced by page controls and total counts.

### Limitation classification

| Limitation | Status |
|---|---|
| Evidence retrieval capped at 200 observations | Resolved in Batch 1.3a.5: paginated with total-count headers and drawer Previous/Next controls. 200 is now only the maximum page size. |
| Employment organisation names resolve from the first 200 visible organisations | Resolved in Batch 1.3a.5: targeted organisation-by-ID lookup with a local cache. |
| Duplicate lead conflict does not link to the existing lead | Later hardening; duplicate creation is correctly blocked. |
| Email verification status may remain unchanged after an email change | Resolved in Batch 1.3a.5: normalized email changes reset verification. |
| Concurrent first manual writes could create duplicate manual sources | Later hardening; observations remain correctly scoped. |
| Existing contacts have no retroactive manual provenance | Acceptable temporary limitation; new writes are covered. |
| UI role helper could drift from the backend matrix | Resolved in Batch 1.3a.5: shared JSON contract plus backend contract test. |
| Leads resolve linked contact/organisation names from the first 50 records loaded by the page | Later hardening; lead display names and IDs remain correct. |

## Known limitations and deferred work

- No external people-provider discovery, scraping or bulk ingestion.
- No automatic or fuzzy merging; duplicate candidates are returned for manual
  review and `allow_duplicate=true` is the explicit override.
- No merge/reconciliation workflow or manual review queue yet.
- Contact provenance is displayed, but there is no field-level conflict
  resolution or merge UI. Evidence is paginated at 20 observations per page;
  200 is the maximum page size.
- No AI-assisted qualification (`ai_assisted` is reserved and rejected).
- No opportunity, campaign, outreach, email, billing or credit behaviour.
- Shared/global records can be read but not edited through workspace APIs.
- Organisation and contact archive is a soft archive; no hard delete endpoint.
- Employment history is exposed through the API but only the initial
  relationship is created in the current frontend.
- The Leads page resolves linked contact and organisation names from the first
  50 contacts and organisations it loads. A lead outside those lists still keeps
  its display name and IDs, but the linked-name line may be incomplete.
