# ADR 0007 — ICP assessment and qualification separation

- **Status:** Accepted
- **Date:** 2026-12-04
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.9

## Context

Batch 0.8 added approved-source discovery but did not explain ICP fit, evidence
quality or what should be verified next. Existing lead qualification stored a
manual decision but had no structured assessment contract.

## Decisions

1. **Assessments are computed on demand, not persisted.**
   The assessment is derived from the primary ICP, organisation attributes and
   visible source observations. This avoids a second qualification model and
   keeps automated recommendations separate from user decisions.
2. **No numerical score.**
   ICP fit is categorical: `not_configured`, `mismatch`, `limited_match` or
   `insufficient_evidence`. This avoids false precision and “perfect” results
   from missing data.
3. **Unknown and unsupported are distinct.**
   Missing data is `unknown`; a source that cannot provide a criterion is
   `unsupported`. Neither is a positive match or a mismatch.
4. **Evidence confidence is separate from ICP fit.**
   Identity confidence, evidence completeness and source freshness are reported
   independently. High identity confidence does not mean commercial suitability.
5. **Buying intent remains unknown.**
   GLEIF is a legal-entity registry. No buying-intent source is approved, so no
   positive intent classification can be produced.
6. **Country matching is explicitly limited.**
   Legal-address country and registered jurisdiction do not prove operational
   presence or active trading.
7. **User qualification remains authoritative.**
   `POST /leads/{id}/qualify` is the only operation that changes qualification
   status. Assessments never write to qualification fields.
8. **Duplicate review is conservative and read-only.**
   Candidates expose reasons and match basis. Linking uses the existing lead
   update path. No automatic merge.
9. **Saved searches are deferred.**
   They would add a new model, migration, API and UI state, and are not required
   for this batch's assessment objective.

## Consequences

- The same organisation can be reassessed after evidence changes without a
  migration or stale snapshot.
- Analysts can distinguish fit from evidence quality and buying intent.
- The frontend can explain exactly why a result needs review.
- Qualification audit history remains the record of human decisions.
- Future persisted assessment history can be added separately if needed.

## Out of scope

- AI scoring, conversion probability or buying-intent inference
- Automatic qualification or automatic merging
- Saved searches, scheduled crawling or bulk discovery
- Contacts, outreach, email, campaigns or billing
