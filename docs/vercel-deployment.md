# Vercel deployment (frontend only)

`vercel.json` deploys the Next.js frontend at the repository root. It does not
deploy or connect the FastAPI backend, PostgreSQL, Redis, or Celery workers.

## Configuration

| Setting | Value | Purpose |
|---|---|---|
| `framework` | `nextjs` | Vercel auto-detects the Next.js app |
| `installCommand` | `npm ci` | Install from `package-lock.json` |
| `buildCommand` | `npm run build` | Run the production Next.js build |
| `outputDirectory` | `.next` | Next.js build output |

There are no `services`, backend `rewrites`, or service bindings in this setup.

## Environment variables

Clerk is part of the frontend, so these keys are **required even for a
frontend-only deployment**. Without them, every request fails with a 500 and
the runtime log says `@clerk/nextjs: Clerk keys are missing from your
environment`.

Required in Vercel Project Settings → Environment Variables:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY` (store it as a Vercel Secret)

Optional/recommended:

- `CLERK_AUTHORIZED_PARTIES` (include the Vercel domain)
- `NEXT_PUBLIC_APP_URL` (the Vercel deployment URL)
- `NEXT_PUBLIC_API_BASE_URL` only if you later point the UI at a hosted API;
  the current demo-focused frontend can be explored without it

Because `NEXT_PUBLIC_` values are inlined at build time, adding or changing
Clerk keys requires a redeploy.

Demo mode is enabled by default (`NEXT_PUBLIC_ENABLE_DEMO_MODE` only disables
it when set to `false`). Protected demo routes still require the
`clientol_demo_account` cookie, which is set from the demo account picker on
`/login`. Without a session or demo cookie, Clerk middleware returns 404 for
routes such as `/dashboard`.

## Verification

```bash
npm run build
```

The build was verified locally: compilation, TypeScript checks, and static
generation complete successfully.

## Limits

- This deploys only what Vercel builds from the repository root.
- API-backed actions will not work until a backend is hosted and configured.
- Database migrations, background workers, and delivery jobs are out of scope.
