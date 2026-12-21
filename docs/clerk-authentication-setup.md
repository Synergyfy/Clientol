# Clerk authentication setup

Clientol uses Clerk as its sole managed identity provider. Clerk handles
registration, login, logout and sessions. The FastAPI backend verifies Clerk
session-token JWTs and authorizes workspace access from its own database.

No real Clerk credentials are committed to this repository.

## 1. Create the Clerk application

1. Create or sign in to a Clerk account at <https://dashboard.clerk.com>.
2. Create an application for Clientol.
3. Select the Next.js integration.
4. Use the development instance for local work and a separate production
   instance for deployment.

## 2. Obtain API keys

In the Clerk dashboard open **API keys**:

- **Publishable key** (`pk_test_...` or `pk_live_...`) → frontend
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- **Secret key** (`sk_test_...` or `sk_live_...`) → frontend server
  `CLERK_SECRET_KEY`

`CLERK_SECRET_KEY` must never be prefixed with `NEXT_PUBLIC_` and must never be
sent to the browser. The backend does not need this secret; it verifies JWTs
with the public JWKS.

## 3. Configure the session token claims

Clerk's default session token does not include the user's email. Clientol
requires verified email claims for first-time account provisioning.

In the Clerk dashboard open **Sessions → Customize session token**, then add
these claims in the Claims editor:

```json
{
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}",
  "name": "{{user.full_name}}"
}
```

- `email` is required for the first authenticated request.
- `email_verified` must resolve to boolean `true` (the backend also accepts the
  string `"true"` for compatibility).
- `name` is optional; the email local part is used when it is absent.

The backend never uses email to link an existing internal account. If a
verified email already belongs to another internal user, provisioning is
rejected with a generic 401 rather than attaching the identities.

> Verify the shortcode syntax against the current Clerk documentation for your
> instance. Clerk's shortcodes and dashboard labels may evolve.

## 4. Obtain issuer and JWKS values

In the Clerk dashboard, use the JWT issuer/JWKS values for the same instance:

- Development issuer commonly looks like
  `https://<your-instance>.clerk.accounts.dev`
- JWKS URL commonly looks like
  `https://<your-instance>.clerk.accounts.dev/.well-known/jwks.json`
- Production custom domains require the issuer and JWKS URL shown for that
  domain.

Set:

```dotenv
CLERK_ISSUER=https://<your-instance>.clerk.accounts.dev
CLERK_JWKS_URL=https://<your-instance>.clerk.accounts.dev/.well-known/jwks.json
CLERK_AUTHORIZED_PARTIES=http://localhost:3000
```

`CLERK_AUTHORIZED_PARTIES` is a comma-separated list of allowed frontend
origins. It is checked against the token's `azp` claim. Production requires an
explicit value and should contain only the deployed frontend origin(s).

`CLERK_AUDIENCE` is optional. Leave it blank for Clerk's default session token,
which does not normally emit an `aud` claim. Set it only when a custom token
profile explicitly emits and validates an audience.

## 5. Configure the frontend

Create the local environment file from the repository root:

```bash
cp .env.example .env
```

Set:

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/register
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/workspace
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/workspace
```

Run the frontend:

```bash
npm install
npm run dev
```

The root layout provides `ClerkProvider`. `src/proxy.ts` protects application
routes using Clerk middleware. The sign-in and sign-up pages use Clerk's
supported components inside the existing Clientol auth shell.

## 6. Configure the backend

The backend reads the root `.env` file. Set:

```dotenv
CLERK_ISSUER=https://<your-instance>.clerk.accounts.dev
CLERK_JWKS_URL=https://<your-instance>.clerk.accounts.dev/.well-known/jwks.json
CLERK_AUTHORIZED_PARTIES=http://localhost:3000
CLERK_AUDIENCE=
CLERK_JWKS_CACHE_SECONDS=300
CLERK_JWKS_TIMEOUT_SECONDS=5
```

Production startup fails if the issuer, JWKS URL or authorized parties are
missing. Development without Clerk config fails closed: protected endpoints
return 401 rather than allowing anonymous access.

Run migrations and the API:

```bash
cd backend
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

## 7. Registration and login flow

1. A visitor selects **Sign up** and completes Clerk's registration flow.
2. Clerk establishes a session and redirects to `/workspace`.
3. The frontend obtains a short-lived Clerk session token and calls
   `GET /api/v1/me` and `GET /api/v1/workspaces` with a bearer token.
4. On the first request the backend verifies the JWT, provisions the internal
   user and Clerk identity mapping, and records an audit event.
5. If the user has no workspace, `/workspace` shows the creation form. The
   backend creates the workspace and initial Owner membership atomically.
6. If there is one workspace it is selected automatically. With multiple
   workspaces, the user selects one.
7. Signing out is handled by Clerk from the application sidebar. The selected
   workspace UI cookie is cleared.

## 8. JWT verification process

`app/auth/provider.py` implements `ClerkIdentityProvider`:

- Extracts exactly one bearer token from `Authorization`.
- Resolves the signing key through a cached `PyJWKClient`.
- Restricts algorithms to `RS256`.
- Verifies signature, issuer, expiry, issued-at, not-before (when present) and
  subject.
- Optionally verifies audience when `CLERK_AUDIENCE` is configured.
- Requires `azp` to match `CLERK_AUTHORIZED_PARTIES`.
- Rejects malformed, expired, unsigned or incorrectly signed tokens.
- Fails closed if JWKS retrieval or verification cannot complete.
- Never logs bearer tokens or claims.

JWKS keys are cached for `CLERK_JWKS_CACHE_SECONDS`; PyJWKClient refreshes when
the cache expires or an unknown key ID needs a refresh. Network requests use
`CLERK_JWKS_TIMEOUT_SECONDS`.

## 9. Internal user provisioning

- External identity key: `provider="clerk"` + JWT `sub`.
- Existing identities resolve the associated internal user.
- First-time identities require a verified email claim.
- User creation, identity mapping and audit event are one transaction.
- Concurrent first requests rely on database uniqueness constraints; a losing
  request re-reads the winning identity.
- Existing internal accounts are never auto-linked by matching email.
- A verified email conflict returns a generic 401.
- Suspended/deactivated internal users remain blocked even with a valid Clerk
  session.
- `last_login_at` is updated at most once every five minutes.

## 10. Workspace onboarding

The frontend retrieves only active workspaces from the protected backend. The
selected workspace ID is stored in a non-sensitive UI cookie and is always
revalidated against the backend. It is not an authorization mechanism.

The backend creates the initial Owner membership. The frontend never sends a
role, user ID or membership claim. Suspended workspaces and memberships are
excluded by the backend.

## 11. Troubleshooting

**Frontend crashes with a missing publishable key**
: Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env` and restart Next.js.

**Backend returns 401 for every protected request**
: Check `CLERK_ISSUER`, `CLERK_JWKS_URL` and that the token's `azp` matches
  `CLERK_AUTHORIZED_PARTIES`. A first-time user also needs `email` and
  `email_verified: true` claims.

**Backend returns 401 only on first login**
: The session token is missing the custom email claims, or the email is already
  attached to another internal user. Existing linked identities do not need the
  claims.

**Audience validation fails**
: Leave `CLERK_AUDIENCE` blank unless your token profile explicitly emits the
  matching `aud` claim.

**JWKS timeout**
: Confirm the JWKS URL is reachable from the backend. Increase
  `CLERK_JWKS_TIMEOUT_SECONDS` only after checking network access.

**CORS or redirect loop**
: Confirm the frontend origin is in `CORS_ALLOWED_ORIGINS` and
  `CLERK_AUTHORIZED_PARTIES`, and that sign-in/up URLs point to `/login` and
  `/register`.

**Email conflict**
: Do not auto-link. Decide operationally whether the existing account should be
  linked by an approved admin process in a later batch.

## 12. Production considerations

- Use a production Clerk instance and live keys.
- Use HTTPS everywhere.
- Set the exact production issuer, JWKS URL and authorized frontend origin.
- Keep `CLERK_SECRET_KEY` in the server-side secret store; never expose it.
- Disable OpenAPI docs or restrict access.
- Configure Clerk email verification and MFA policy.
- Monitor 401 rates, JWKS failures and provisioning conflicts.
- Do not add a development authentication bypass or fallback provider.
- Verify the custom session-token claims after any Clerk instance migration.
