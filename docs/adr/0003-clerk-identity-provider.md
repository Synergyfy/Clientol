# ADR 0003 — Clerk as the managed identity provider

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.5

## Context

The identity boundary from Batch 0.4 was provider-neutral and intentionally
unconfigured. Clientol now needs a managed identity provider, browser sessions,
a working registration/login/logout flow, protected frontend routes and
verified frontend-to-backend requests.

## Decision

Use **Clerk** as the sole managed identity provider.

- Next.js uses `@clerk/nextjs` with `ClerkProvider` and `clerkMiddleware` in
  Next.js 16's `src/proxy.ts`.
- Clerk owns registration, login, logout and session management.
- The FastAPI backend verifies Clerk session-token JWTs using Clerk's JWKS.
- Provider identity is `provider="clerk"` plus the verified JWT `sub`.
- Internal users are provisioned only from verified Clerk email claims, never
  by matching an existing account's email.
- Workspace authorization remains entirely in the existing FastAPI workspace
  and membership model. Clerk organizations are not used as the Clientol
  workspace model.
- The frontend attaches Clerk-issued bearer tokens to protected API requests;
  workspace IDs and roles from the browser are never trusted.

### Token profile

The accepted Clerk session token requires:

- `RS256` signature
- exact `CLERK_ISSUER`
- `exp`, `iat` and `sub`
- `nbf` when present
- `azp` matching `CLERK_AUTHORIZED_PARTIES`
- optional `aud` matching `CLERK_AUDIENCE` when configured
- `email` and verified `email_verified` claims for first-time provisioning

Clerk's session token must be customized to include `email`,
`email_verified` and optionally `name`. This is documented in
[`../clerk-authentication-setup.md`](../clerk-authentication-setup.md).

## Consequences

- Clerk credentials and issuer/JWKS values are required for a functional
  authenticated environment.
- Production startup fails if backend Clerk configuration is missing.
- Development without Clerk configuration fails closed; protected endpoints
  return 401.
- A Clerk user with a valid session is still denied if the internal Clientol
  user is suspended/deactivated or lacks an active workspace membership.
- Tests do not depend on a live Clerk instance; JWT verification is tested with
  generated keys and a fake JWKS client.
- No password database or second session system is introduced.

## Out of scope

- Clerk Organizations as Clientol workspaces
- Billing, invitations, ownership transfer, MFA policy and enterprise SSO
- Frontend redesign
- Business-domain features

## References

- [Clerk authentication setup](../clerk-authentication-setup.md)
- [Identity, workspaces and tenant isolation](../identity-and-tenancy.md)
- [ADR 0002 — Identity-provider boundary](0002-identity-provider-boundary.md)
