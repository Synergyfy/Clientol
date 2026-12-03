# ADR 0002 — Identity-provider boundary and tenant authorization

- **Status:** Accepted
- **Date:** 2026-12-03
- **Decision owners:** Clientol engineering
- **Phase:** Phase 0, Batch 0.4

> Provider selection was deferred in this ADR. Clerk was selected in
> [ADR 0003](0003-clerk-identity-provider.md); the provider-neutral boundary and
> tenant authorization decisions here remain in force.

## Context

Clientol needs users, workspaces and multi-tenant authorization before domain
data can be stored. The approved architecture calls for managed identity using
OIDC/OAuth, but no provider has been selected. Introducing a temporary
password system or provider-specific integration now would create a second
authentication system that must later be removed.

## Decisions

1. **Provider-neutral identity boundary.** Authentication adapters return
   validated `ExternalIdentityClaims` (provider, subject and optional profile
   claims). The default adapter returns no claims, so protected endpoints fail
   closed.
2. **Separate external and internal identity.** Provider subjects are stored in
   `external_identities`, unique per `(provider, provider_subject)`, and mapped
   to internal `users`. A user may have multiple linked identities. Email is
   not used to auto-link an account.
3. **No password authentication and no development HTTP auth fallback.** Tests
   inject a fake provider through FastAPI dependency overrides. A future
   production adapter must validate provider credentials before returning
   claims.
4. **Workspace authorization is explicit.** Every protected workspace operation
   resolves an active membership from the authenticated user and the path
   workspace ID. Suspended users, workspaces and memberships are denied.
5. **Central role matrix.** Roles and permissions live in one module and are
   enforced through reusable dependencies, not scattered endpoint checks.
6. **Minimal append-only audit foundation.** Security-relevant events store
   identifiers and minimal structured data, never credentials or tokens.
7. **Application-level isolation first.** PostgreSQL RLS is deferred. It may be
   added later as defense in depth, but it does not replace explicit
   tenant-scoped queries and authorization dependencies.

## Consequences

- Protected endpoints are unusable until a provider adapter is configured;
  this is intentional and fail-closed.
- Provider selection and session design remain outstanding decisions.
- Workspace creation and the initial Owner membership are transactional.
- Future workspace-owned tables must include `workspace_id`, tenant-scoped
  indexes and service queries filtered by authorised workspace access.
- Test authentication is isolated to the test suite and cannot be enabled in
  production through configuration.

## Out of scope

- Provider selection or credentials
- Login/logout/session implementation
- Invitations, ownership transfer, email verification or password reset
- Frontend authentication
- PostgreSQL RLS

## References

- [Identity, workspaces and tenant isolation](../identity-and-tenancy.md)
- [ADR 0001 — Technology stack and repository layout](0001-technology-stack-and-repository-layout.md)
