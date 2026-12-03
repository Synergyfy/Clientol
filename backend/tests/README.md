# Backend tests

Test coverage begins with identity and tenancy in a later Phase 0 batch.
Batch 0.3 is verified with process startup, migration, readiness and worker
checks documented in `../../docs/backend-local-development.md`.

When tests are added:

- Use pytest.
- Prefer service-level tests with a real PostgreSQL database.
- Prove tenant isolation before domain endpoints are exposed.
- Never point tests at a shared or production database.
