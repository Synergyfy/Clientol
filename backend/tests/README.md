# Backend tests

Focused tests for identity, workspaces, roles and tenant isolation live here.

Run from `backend/` with an isolated PostgreSQL database:

```bash
$env:TEST_DATABASE_URL="postgresql+psycopg://clientol:password@localhost:5432/clientol_test"
..\backend\.venv\Scripts\pytest -q
```

The suite requires `TEST_DATABASE_URL`; it refuses to run when the database
name does not contain `test` or when it equals `DATABASE_URL`. It applies
Alembic migrations automatically and truncates identity/tenancy tables between
tests.

Authentication is injected through FastAPI dependency overrides. There is no
HTTP development-auth adapter, no external identity provider and no Redis
dependency in the test suite.
