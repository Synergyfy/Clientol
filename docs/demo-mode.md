# Clientol Frontend Demo Mode

Clientol provides a frontend-only demonstration environment with **two** user categories so the entire platform can be explored without running PostgreSQL, Docker, FastAPI, or Clerk authentication.

## 1. Available Demo Accounts

Defined in `src/lib/demo/demo-accounts.ts`:

| ID | Display Name | Category | Default Route | Access Scope |
| --- | --- | --- | --- | --- |
| `super_admin` | Elena Vance | **Admin** (`isSuperAdmin: true`) | `/super-admin` | Separate internal Super Admin environment for managing platform users, workspaces, subscriptions, compliance telemetry, and governance |
| `platform_user` | Marcus Sterling | **Platform User** (`isSuperAdmin: false`) | `/dashboard` | Complete customer application for discovering foreign prospects, inspecting contact intelligence, managing leads, running outreach, and closing opportunities |

- **Access Boundaries:**
  - `Admin` routes to `/super-admin` and sees a distinct Admin Demo banner and Platform Admin navigation.
  - `Platform User` routes to `/dashboard` and cannot access `/super-admin` (the page blocks access and offers a clear boundary notice).
  - Internally, `Platform User` maps to `WorkspaceRole = "owner"` so existing `shared/permission-contract.json` checks remain intact without exposing extra role choices in the customer UI.

## 2. Entering, Switching, Resetting, and Exiting Demo Mode

- **Entering:** Visit `/login` and choose **Admin** or **Platform User** in the **Explore without credentials** card (`src/components/demo/DemoLoginPanel.tsx`).
- **Switching:** Use the **Switch account** dropdown in `DemoModeBanner` (`src/components/demo/DemoModeBanner.tsx`).
- **Resetting:** Click **Reset Demo** in `DemoModeBanner` to restore all seeded records to their initial state.
- **Exiting:** Click **Exit Demo** in `DemoModeBanner` or **Sign out** in `Sidebar` to clear the demo cookie and `sessionStorage` state and return to `/login`.
- **Production Isolation:**
  - Can be disabled globally via `NEXT_PUBLIC_ENABLE_DEMO_MODE=false`.
  - In `WorkspaceProvider`, if a real Clerk session is active (`isSignedIn === true`), demo mode is automatically cleared and production Clerk auth + `ApiClient` take precedence.
  - `src/proxy.ts` only bypasses `clerkMiddleware` `auth.protect()` when `NEXT_PUBLIC_ENABLE_DEMO_MODE !== "false"` and `clientol_demo_account` matches `super_admin` or `platform_user`.

## 3. Seeded Data, Contact Intelligence & Analytics

- **Seeded Fixtures (`src/lib/demo/demo-data.ts`):** Fictional B2B organisations, contacts, workspace leads, ICPs, source observations, Stage 0 readiness/fit baselines, sender/mailbox accounts, campaigns, recipients, drafts, conversations, reply classifications, opportunities, workflows/executions, and Super Admin platform metrics.
- **Stateful Demo API (`src/lib/demo/demo-api.ts`):** Implements `ApiClient` backed by `sessionStorage` (`clientol_demo_state_v1`).
- **Contact Intelligence (`/contact-intelligence`):** Search and filter contacts by verification status, seniority, and country; inspect source provenance, data completeness, decision-maker relevance, and associated leads/opportunities; edit permitted demo fields; and add contacts directly to Lead Management.
- **Analytics (`/analytics`):** Dynamically computes discovery, lead qualification, outreach-eligibility, campaign reply breakdown, pipeline value, won/lost outcomes, and credit usage from the live demo state.

## 4. End-to-End Demo Journey

1. **Discover** a fictional foreign company/contact in `/people-discovery` and save it to workspace leads.
2. **Inspect Contact Intelligence** in `/contact-intelligence` (provenance, verification vs outreach eligibility) and add/edit details.
3. **Review Qualification & Readiness** in `/leads`.
4. **Prepare & Simulate Outreach** in `/outreach` (add recipient, save draft, approve/activate campaign, and process deliveries to simulate a send and inbound reply).
5. **Review Reply** in `/conversations` and classify/escalate it.
6. **Manage Opportunity** in `/opportunities` (create from conversation/lead, move stage, mark won/lost).
7. **Observe Live Metrics** reflected in `/analytics` and `/dashboard`.

## 5. Simulated vs. Backend-Connected Requirements

- **Simulated in Demo Mode:** All API reads/writes under `/workspaces/*`, `/me`, `/workspaces`, SMTP outbound sends, IMAP inbound reply retrieval, workflow checkpoint execution, and Super Admin telemetry.
- **Backend Handover Requirements:** Live PostgreSQL persistence, Alembic migrations, Clerk JWT verification, real SMTP/IMAP workers, external licensed/official data connectors, and offline ML training/calibration pipelines.
