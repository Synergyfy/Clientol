# Prospect intelligence data foundation

Batch 0.7 adds the durable data model and management APIs that future prospect
discovery, contact intelligence, lead management and outreach features will use.
It does **not** add discovery, scraping, enrichment, email or AI behaviour.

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
- **Organisations** — list, create and archive workspace-owned organisations.
- **Contacts** — list, create and archive contacts, optionally creating the
  initial current employment relationship.

Loading, empty, success, error and validation states are implemented. No sample
prospects are shown as live data. The sidebar's Lead Management link now points
to `/leads` and the previous fake count badge was removed.

## Known limitations and deferred work

- No prospect discovery, external connectors, scraping or bulk ingestion.
- No automatic or fuzzy merging; duplicate candidates are returned for manual
  review and `allow_duplicate=true` is the explicit override.
- No merge/reconciliation workflow or manual review queue yet.
- No field-level conflict resolution UI; observations are visible through the
  API but not yet displayed in the frontend.
- No AI-assisted qualification (`ai_assisted` is reserved and rejected).
- No opportunity, campaign, outreach, email, billing or credit behaviour.
- Shared/global records can be read but not edited through workspace APIs.
- Organisation and contact archive is a soft archive; no hard delete endpoint.
- Employment history is exposed through the API but only the initial
  relationship is created in the current frontend.
