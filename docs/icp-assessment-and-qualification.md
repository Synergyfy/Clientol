# ICP assessment, evidence confidence and qualification

Batch 0.9 adds a deterministic, explainable ICP assessment layer to approved-
source discovery and lead management. It does not add AI scoring, buying-intent
inference or automatic qualification.

## Core principles

1. **Automated assessment is separate from the user decision.**
   The assessment is computed on demand. It never changes a lead's
   `qualification_status`, reason, notes or criteria arrays.
2. **Unknown is not a match.**
   Missing data is reported as `unknown` or `unsupported`, never as positive
   evidence.
3. **Unsupported is not a mismatch.**
   A source limitation is not evidence that the company does not fit.
4. **No perfect score from missing data.**
   No numerical conversion score is produced. ICP fit is categorical.
5. **GLEIF is legal-entity data.**
   It is not verified sales-contact data, operational presence, company size,
   industry, revenue or buying intent.
6. **Buying intent is always unknown in this batch.**
   No approved buying-intent source is connected.

## ICP matching methodology

### Supported criteria

| Criterion | Expected ICP value | Observed evidence | Status behaviour |
|---|---|---|---|
| Country / jurisdiction | `target_countries` | GLEIF legal-address country and registered jurisdiction | `match` if either observed country code is targeted; `mismatch` if both are present and neither matches; `unknown` if neither is present; `unsupported` if the ICP has no target countries |
| Excluded countries | `excluded_countries` | Same country/jurisdiction evidence | `mismatch` if observed country is excluded; `match` if present and not excluded; `unknown` if absent |
| Industry | `target_industries` / `excluded_industries` | Only an evidence-backed organisation industry | Discovery: `unsupported` because GLEIF provides none. Lead: `unknown` if no evidence-backed industry; otherwise match/mismatch against exact case-insensitive values |
| Company size | `company_size_ranges` / `excluded_company_size_ranges` | Only an evidence-backed size range or employee count | Discovery: `unsupported` because GLEIF provides none. Lead: `unknown` without source evidence; otherwise match/mismatch |
| Company type | `company_types` / `excluded_company_types` | GLEIF legal-form code or workspace type | `unsupported`: GLEIF legal-form codes are not equivalent to free-text ICP company types |
| Region | `target_regions` / `excluded_regions` | Legal-address region code or workspace region | `unsupported`: GLEIF region codes are not sales-market regions |
| Revenue | `target_revenue_min/max` | None | `unsupported`: no approved revenue source |
| Decision-maker profile | job titles, departments, seniority, buyer characteristics | None from GLEIF | `unsupported`: requires a verified contact |
| Buying intent | `intent_signals` | None | `unsupported`; buying intent remains `unknown` |
| Commercial preferences | engagement, budget, project, acquisition preferences | None | `unsupported`: not observable from legal-entity data |

The country criterion uses the legal-address country and registered
jurisdiction. A matching country is **not** proof of operational location,
active trading or purchase intent.

### Criterion contract

Every criterion returns:

- `key` and human-readable `label`
- `expected` ICP value
- `observed` organisation value
- `status`: `match`, `mismatch`, `unknown` or `unsupported`
- `evidence`: source name, record ID, URL, retrieval/update dates, confidence
- `evidence_backed`: whether a source observation supports the value
- `explanation`: why the status was chosen

## ICP fit classification

No numerical score is produced. The categories are:

- `not_configured`: no primary ICP exists.
- `mismatch`: at least one supported criterion is an explicit mismatch.
- `limited_match`: at least one supported criterion matches and none mismatch.
- `insufficient_evidence`: no supported criterion matches or mismatches.

A `limited_match` is not a qualification. With GLEIF, country/jurisdiction is
often the only supported criterion, so most results should be treated as
requiring more evidence.

## Evidence confidence

Evidence confidence is separate from ICP fit.

### Identity confidence

- `high`: official source with legal name, registration number and jurisdiction.
- `medium`: official source with legal name and country/jurisdiction.
- `low`: limited identity evidence or no approved-source observation.
- `unknown`: no usable legal name.

High identity confidence means the company identity is well supported. It does
not mean the company is a suitable customer.

### Evidence completeness

- `sufficient`: at least two supported criteria evaluated and identity confidence
  is high or medium.
- `partial`: at least one supported criterion evaluated.
- `insufficient`: no supported criterion could be evaluated.
- `unknown`: no ICP configured.

### Source freshness

Based on source update date, falling back to retrieval date:

- `current`: 180 days or less
- `aging`: 181–365 days
- `stale`: more than 365 days
- `unknown`: no timestamp

### Buying intent

Always `unknown` in this batch. The assessment explicitly records:

> No approved buying-intent source is connected. GLEIF legal-entity data cannot
> establish commercial buying intent.

## Lead assessment API

`GET /api/v1/workspaces/{workspace_id}/leads/{lead_id}/assessment`

Permission: `leads:read`.

Returns:

- the primary ICP used
- all criteria with evidence and explanations
- matched/mismatched/unknown/unsupported counts
- categorical ICP fit
- identity confidence
- evidence completeness
- source freshness
- buying intent (unknown)
- recommended next review action
- assessment timestamp

The assessment is read-only. Re-request it after new evidence or organisation
changes.

## Qualification workflow

Existing `POST /leads/{lead_id}/qualify` remains the user decision endpoint.
Permissions are unchanged:

- Owner/Admin: full management.
- Campaign Manager: manage and qualify leads.
- Sales Representative: manage and qualify leads.
- Analyst: read-only.
- Viewer: no lead access.

The frontend shows the automated assessment and the user decision separately.
A “Copy assessment criteria into decision” action copies criterion labels into
the existing matched/unknown/mismatched fields, but the user must still save the
qualification.

Qualification audit events now include:

- previous and new status
- previous and new method
- ICP ID
- matched/unknown/mismatched counts

No automated assessment can silently change a user decision.

## Duplicate review

Duplicate candidates are read-only and conservative:

- exact registration identity (registration number + jurisdiction)
- normalised name + compatible country
- domain match when both records have a reliable domain

Discovery results expose all candidates with match basis, confidence, reason and
any existing workspace lead. Lead detail can inspect candidates through:

`GET /api/v1/workspaces/{workspace_id}/organisations/{organisation_id}/duplicate-candidates`

Permission: `organisations:read`.

Linking a lead to an existing organisation uses the existing lead update
endpoint. The update is rejected if another active lead already exists for that
organisation. No records are merged and no observations are overwritten.

## Saved searches

Saved searches are **not implemented** in this batch. The existing demo has
local-only saved-search state. A backend saved-search feature would require a
new workspace-scoped table, migration, CRUD endpoints and UI state, and is
recommended as a separately scoped follow-up.

## API summary

| Method | Path | Permission |
|---|---|---|
| GET | `/workspaces/{workspace_id}/leads/{lead_id}/assessment` | `leads:read` |
| GET | `/workspaces/{workspace_id}/organisations/{organisation_id}/duplicate-candidates` | `organisations:read` |
| GET | `/workspaces/{workspace_id}/discovery/sources` | `prospects:read` |
| POST | `/workspaces/{workspace_id}/discovery/search` | `prospects:read` |
| POST | `/workspaces/{workspace_id}/discovery/convert` | `leads:manage` |
| POST | `/workspaces/{workspace_id}/leads/{lead_id}/qualify` | `leads:qualify` |

## Known limitations

- GLEIF cannot provide industry, size, revenue, contacts or buying intent.
- Country/jurisdiction is legal/registered location, not operational presence.
- No numerical score, probability or conversion prediction.
- Lead assessments are computed on demand and not stored as history.
- Manual industry/size values are not treated as verified unless a source
  observation supports them.
- Duplicate matching is conservative; there is no merge workflow.
- No saved searches, scheduled discovery or bulk discovery.
