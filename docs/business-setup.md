# Business profile, services and ICP

Batch 0.6 adds persistent workspace setup data:

- One business/professional profile per workspace.
- Multiple services/offerings with activation status.
- One primary ideal customer profile (ICP), designed to allow multiple ICPs later.
- Acquisition goals stored on the ICP.

The setup screen is `/business`, linked from the existing application sidebar. It
uses the authenticated API client and the existing `DashboardShell` design.

## Data model

### `business_profiles`

| Field | Notes |
|---|---|
| `id` | UUID primary key |
| `workspace_id` | FK → `workspaces.id`, unique, `ON DELETE RESTRICT` |
| `display_name` | Required, 200 chars |
| `trading_name` | Optional, 200 chars |
| `business_type` | `independent_professional`, `freelancer`, `consultant`, `agency`, `sme`, `enterprise`, `other` |
| `description` | Optional, 2000 chars |
| `website_url` | Optional, normalised http/https URL |
| `primary_country` | ISO 3166-1 alpha-2 code, normalised uppercase |
| `operating_timezone` | Validated IANA timezone |
| `primary_email` | Optional, normalised email |
| `logo_url` | Optional external URL; no file upload infrastructure |
| `created_at`, `updated_at` | Timezone-aware |

One profile per workspace is enforced by `uq_business_profiles_workspace_id`.

### `services`

| Field | Notes |
|---|---|
| `id` | UUID primary key |
| `workspace_id` | FK → `workspaces.id`, `ON DELETE RESTRICT` |
| `name` | Required, 200 chars |
| `description` | Optional, 2000 chars |
| `categories` | PostgreSQL `varchar[]`, max 10 entries |
| `delivery_model` | `remote`, `on_site`, `hybrid`, `not_specified` |
| `coverage_regions` | PostgreSQL `varchar[]`, max 30 entries |
| `engagement_type` | `project`, `retainer`, `hourly`, `contract`, `product_subscription`, `other` |
| `min_price`, `max_price` | Optional numeric values, non-negative and ordered |
| `currency` | Three-letter ISO 4217 code, default `USD` |
| `is_active` | Defaults true; deactivate instead of deleting |
| `created_at`, `updated_at` | Timezone-aware |

Constraints enforce non-negative prices and `max_price >= min_price`.
There is no delete endpoint; services are archived with `PATCH {is_active:false}`.

### `icp_profiles`

The ICP uses typed columns plus flexible string arrays rather than one
unstructured text field.

Organisation criteria:
- `target_industries`, `target_countries`, `target_regions`
- `company_size_ranges` (supported ranges `1-10` through `1000+`)
- `company_types`
- `target_revenue_min`, `target_revenue_max`, `target_revenue_currency`

Decision-makers:
- `target_job_titles`, `target_departments`
- `target_seniority_levels`
- `buyer_characteristics`

Demand indicators:
- `intent_signals` (expansion, projects, hiring, technology adoption,
  operational challenges or custom values)

Commercial preferences:
- `preferred_engagement_types`
- `min_customer_budget`, `max_customer_budget`, `budget_currency`
- `project_preferences`

Exclusions:
- `excluded_industries`, `excluded_countries`, `excluded_regions`
- `excluded_company_types`, `excluded_company_size_ranges`
- `other_exclusions`

Acquisition goals:
- `desired_qualified_prospects`
- `desired_new_opportunities`
- `preferred_acquisition_markets`
- `acquisition_preferences`

Other fields:
- `is_primary` (true for the current primary ICP)
- `schema_version` (default 1)
- `created_at`, `updated_at`

A partial unique index, `uq_icp_profiles_workspace_primary`, allows only one
primary ICP per workspace while leaving the table ready for multiple
non-primary ICPs later.

## API endpoints

All endpoints require the existing workspace membership dependency. The
workspace ID is never trusted without an active membership check; a different
workspace or suspended membership returns 404.

| Method | Path | Permission |
|---|---|---|
| GET | `/api/v1/workspaces/{workspace_id}/business-profile` | `business_profile:read` |
| PUT | `/api/v1/workspaces/{workspace_id}/business-profile` | `business_profile:manage` |
| GET | `/api/v1/workspaces/{workspace_id}/services` | `services:read` |
| POST | `/api/v1/workspaces/{workspace_id}/services` | `services:manage` |
| GET | `/api/v1/workspaces/{workspace_id}/services/{service_id}` | `services:read` |
| PATCH | `/api/v1/workspaces/{workspace_id}/services/{service_id}` | `services:manage` |
| GET | `/api/v1/workspaces/{workspace_id}/icp` | `icp:read` |
| PUT | `/api/v1/workspaces/{workspace_id}/icp` | `icp:manage` |

`GET` profile/ICP returns 404 when not configured; the frontend treats that as
an empty setup state. Service IDs are always queried with the authorised
workspace ID.

Owner and Admin can manage all setup data. Campaign Manager, Sales
Representative and Analyst have read access. Viewer has read access to the
business profile and services but not the ICP.

## Validation

- Website and logo URLs accept only http/https, require a hostname, and add
  `https://` when no scheme is supplied.
- Country codes are normalised uppercase and must be two-letter ISO codes.
- Timezones must be valid IANA names.
- Emails use the existing normalisation rules.
- Currencies are uppercase three-letter codes.
- Prices and budgets must be non-negative and maximum ≥ minimum.
- Company sizes must use the supported range values.
- Arrays are trimmed, de-duplicated and limited per field.
- Service `PATCH` validates the combined existing + updated price range.
- Pydantic returns 422 with the existing error envelope for invalid input.

## Migration

- Revision: `0003_business_setup`
- Parent: `0002_identity_workspaces`
- Creates `business_profiles`, `services` and `icp_profiles`, with indexes,
  check constraints and the partial primary-ICP unique index.
- Downgrade drops the three tables and their indexes.

## Frontend

`/business` contains:
- Completion summary (profile, at least one active service, primary ICP).
- Business profile form.
- Services list, create/edit form and activate/deactivate controls.
- Structured primary ICP form grouped into target organisations,
  decision-makers, buying-intent signals, commercial preferences, exclusions
  and acquisition goals.

Completion is derived from persisted backend responses. It is not a button
flag. Reloading `/business` reloads the saved data. Loading, empty, success,
error and validation states are implemented.

## Known limitations

- One primary ICP only; multiple ICP management is not exposed yet.
- No service delete endpoint; inactive services remain for future references.
- No file upload for logos; external URLs only.
- No AI ICP generation or prospect scoring.
- No prospect discovery, enrichment, outreach or billing.
