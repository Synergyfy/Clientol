# Platform Admin Batch A6 — Announcements & Notifications + Security & Audit Logs

Status: **frontend demo implemented**. No backend, real email/push notification delivery, background scheduler, authentication/session telemetry, real threat detection or security remediation system is connected. All announcement, notification read state, security-event review state and Admin audit mutations are simulated in the shared browser-session demo store.

## Scope

Implemented Admin routes:

- `/super-admin/announcements` — Announcements & Notifications (`src/components/admin/AnnouncementManagement.tsx`)
- `/super-admin/security` — Security & Audit Logs (`src/components/admin/SecurityAuditLogs.tsx`)

Supporting shared logic:

- `src/lib/demo/platform-a6-data.ts` — A6 announcement/security types and labels, 3 seeded announcements (`ANN-001` published, `ANN-002` draft, `ANN-003` scheduled), 4 seeded simulated security events (`sec-evt-001`…`sec-evt-004`), seeded A6 audit entries (`createInitialA6AuditLog`)
- `src/lib/demo/platform-a6-operations.ts` — shared announcement and security-event operations and audit logging
- `src/lib/demo/platform-announcements.ts` — audience resolution, audience snapshot/display, notification read/unread stats, announcement summary, announcement audit selector
- `src/lib/demo/platform-security.ts` — unified read-only audit selector combining `platformAdmin.auditLog` and per-user `auditEvents`, security summary, overview data, security-event rows and audit selectors
- `src/lib/demo/platform-admin-data.ts` — A6 fields added to `PlatformAdminState` (`announcements`, `securityEvents`), optional `announcementId`/`category` on `PlatformNotification`, seeding of `ANN-001` in-app notifications for all 12 Platform Users, A6 audit seed
- `src/lib/demo/platform-a4-data.ts` — `PlatformAdminAuditKind` extended with `announcement`, `notification`, `security`
- `src/lib/demo/platform-admin-operations.ts` — `OperationResult` extended with optional `id?: string`
- `src/lib/demo/demo-api.ts` — A6 migration merge for older A2–A5 sessions and `ANN-001` notification seeding for sessions without announcements
- `src/components/dashboard/DashboardHeader.tsx` — hardcoded fictional demo notifications gated behind `isDemoMode`; customer `markNotificationsRead` appends a `notifications_marked_read` audit entry
- `src/app/super-admin/announcements/page.tsx` and `src/app/super-admin/security/page.tsx` — Suspense page wrappers replacing legacy static/session demo pages

Out of scope and not implemented in A6: Platform Settings, Admin Account & Access, other remaining Admin batches, real email/push delivery, background scheduling, real authentication/session monitoring, real security remediation, and Git mutations. No existing Admin page was redesigned and no product account category was added.

## Product account model

Clientol has two product account categories only:

1. **Platform Admin** — internal Clientol staff operating `/super-admin`.
2. **Platform User** — customers using Clientol to discover and acquire foreign clients.

Announcement audiences contain **Platform Users only** (`accountType === "Platform User"`). Internal Admin accounts are never targeted as customers and cannot be selected as audience members. Both A6 routes remain internal Admin routes protected by existing `src/proxy.ts` `/super-admin(.*)` protection and the `AdminShell` `isDemoMode && demoAccount?.isSuperAdmin` gate. Frontend visibility is not production security; backend RBAC/object-level authorisation is still required.

## Announcements & Notifications

### Announcement data structure

`PlatformAnnouncement` (shared `platformAdmin.announcements`, seeded with 3 records):

- `id` (`ANN-###`), `title`, `summary`, `message`
- `category`: `product_updates`, `maintenance`, `billing`, `new_features`, `security`, `service_disruption`, `general_announcement`
- `audienceType`: `all_platform_users`, `selected_users`, `selected_workspaces`, `subscription_plan`
- `targetUserIds[]` (selected Platform Users), `targetWorkspaceIds[]` (selected workspaces), `targetPlan` (Trial/Starter/Growth/Scale for plan audiences)
- `channel`: `in_app`, `email`, `both`
- `status`: `draft`, `scheduled`, `published`, `archived`
- `createdBy`, `createdByEmail`, `createdAt`, `updatedAt`, `publishedAt`, `scheduledAt`, `archivedAt`
- `resolvedTargetUserIds`: audience snapshot captured at schedule/publish time; `null` for drafts (drafts resolve audience dynamically from current Platform User records)
- Admin-only `notes[]` (`PlatformAdminNote`) and `activity[]` (`PlatformAnnouncementActivityEvent`)

Seeded announcements:

- `ANN-001` — published `all_platform_users` in-app product update; seeded as an unread in-app notification on all 12 Platform Users (no fabricated read receipts).
- `ANN-002` — draft maintenance announcement, channel `both`, with an internal Admin note; customer-invisible.
- `ANN-003` — scheduled `subscription_plan` (`Growth`) announcement, channel `both`, scheduled 3 days in the future; no notifications created until published.

### Audience and notification model

- Audiences resolve against existing `platformAdmin.users` records with `accountType === "Platform User"` only. Workspace audiences resolve via each user's `workspaceId` (`ws-adm-*`). Subscription-plan audiences resolve via `subscriptionPlan`.
- Publishing an announcement with channel `in_app` or `both` creates real shared demo in-app notifications on the targeted users' `PlatformUserRecord.notifications[]` (`source: "admin"`, `read: false`, linked via `announcementId` and `category`). These appear in the customer dashboard notification bell for targeted users only.
- Publishing with channel `email` creates **no** in-app notifications; email is simulated and not delivered for both `email` and `both` channels. No real email, push notification or delivery receipt exists.
- `Failed Deliveries` is displayed as `Not tracked` — no delivery-failure telemetry exists.
- Read/unread counts come only from actual `PlatformNotification.read` state in shared demo state. When a customer clicks **Mark read** in `DashboardHeader`, all their demo notifications are marked read and a `notifications_marked_read` audit entry is appended to `platformAdmin.auditLog` (`kind: "notification"`). No read state is fabricated.
- Drafts, scheduled announcements (until published) and archived announcements never create customer notifications. Archived announcements preserve historical notifications and audit records; nothing is deleted.
- Internal Admin notes are stored in `announcement.notes[]`, are Admin-only, are never written to customer notifications, are never shown in customer views, and are excluded from announcement CSV exports.
- Non-demo signed-in users do not see fictional demo notifications: `useCurrentPlatformUser` returns `undefined` outside demo mode and the hardcoded demo notification preview items in `DashboardHeader` are gated behind `isDemoMode`; the non-demo empty state shows “No notifications.”

### Announcements page features

- Header: title, description, demo scope note, date range (`Last 7/30/90 days`, `Last 12 months`, custom; default 30 days), search by title/summary/announcement ID, Refresh, Export, Create Announcement.
- Summary metrics: Total Announcements, Published, Draft, Scheduled, Archived, Total Targeted Users, In-App Notifications Created, Read Notifications, Unread Notifications, Failed Deliveries (`Not tracked`).
- Table: announcement ID, title/summary, category, audience, status, creator name/email, created, published, scheduled, target user count, channel, actions.
- Filters/sort/pagination: category, status, audience type, creator, search, sort (created/published/title asc/desc), 6 rows per page, Clear filters, empty state. URL query state: `search`, `category`, `status`, `audience`, `creator`, `sort`, `page`, `range`, `from`, `to`, `announcement`.
- Composer drawer (Create / Edit draft): title, short summary, full message, category, delivery channel (`in_app` / `email` simulated / `both` with email simulated), audience (all Platform Users / selected users with searchable Platform User picker / selected workspaces with searchable workspace picker / subscription plan selector), optional schedule date/time, draft in-app notification preview, live audience summary, validation errors, Save Draft, Schedule, Publish, Cancel. Status is Draft while composing; Schedule/Publish change it through the action buttons.
- Detail drawer tabs:
  - Overview: announcement details, audience summary, channel, status, creator, dates, targeted Platform Users, in-app created/read/unread counts, Failed Deliveries (`Not tracked`), targeted user list.
  - Activity: announcement activity history plus Admin audit entries (Admin-only).
  - Internal notes: Admin-only note form/list, never customer-visible.
- Announcement actions: View, Create, Edit Draft (draft only), Publish (draft/scheduled), Schedule (draft, future date required), Cancel Schedule (scheduled → draft), Archive (with confirmation/reason), Duplicate (new draft copy, not customer-visible), Add Internal Note, Export announcement (CSV of details, audience, activity and Admin audit, explicitly excluding internal notes). Header Export exports the filtered announcement table CSV (internal notes excluded).

### Announcement actions and effects

| Action | Demo behaviour | Customer-side effect |
| --- | --- | --- |
| Create / Save Draft | Validates title, summary, message, category, channel, audience selection and plan; stores draft with creator/timestamp/activity/audit; returns announcement ID. | None — draft is customer-invisible. |
| Edit Draft | Draft only; updates fields/audience/channel, resets audience snapshot, adds activity and audit `announcement_updated`. Published/scheduled/archived announcements are rejected. | None. |
| Schedule | Draft only; future schedule date required; audience must resolve to ≥1 Platform User; sets `scheduled`, `scheduledAt`, audience snapshot, activity and audit `announcement_scheduled`. Demo state only — no background scheduler exists; Admin must Publish now or Cancel schedule manually. | None until published. |
| Cancel Schedule | Scheduled only; confirmation; returns to `draft`, clears `scheduledAt`/snapshot, activity + audit `announcement_schedule_cancelled`. | None — no notifications were created. |
| Publish | Draft/scheduled; confirmation + optional Admin-only note; validates audience resolves to ≥1 Platform User; sets `published`/`publishedAt`, clears schedule/archive fields, captures audience snapshot; creates unread in-app notifications for targeted Platform Users when channel is `in_app`/`both`; records activity and audit (`announcement_published`, plus `in_app_notifications_created` when notifications are created). Published announcements cannot be edited. | Targeted Platform Users see a new unread in-app notification in the dashboard bell; non-targeted users do not. Email channel is simulated/not delivered. |
| Archive | Confirmation + optional reason; sets `archived`/`archivedAt`, preserves notifications and audit history; activity + audit `announcement_archived`. | Historical notification remains; no new notification. |
| Duplicate | Creates a new draft copy with new ID/title suffix, cleared publish/schedule/archive fields and notes, fresh activity/audit `announcement_duplicated`. | None until the copy is published. |
| Add Internal Note | Saves Admin-only note with author/timestamp, activity + audit `announcement_note_added`. | Never customer-visible. |
| Export | CSV download with toast feedback; header exports filtered list, drawer exports selected announcement details/audience/activity/audit excluding internal notes. | None. |

## Security & Audit Logs

### Unified read-only audit model

No duplicate independent audit system was created. `getUnifiedAuditEvents` combines read-only:

1. `platformAdmin.auditLog` — A4/A5/A6 Admin actions (`PlatformAdminAuditEvent`), and
2. per-user `platformUser.auditEvents` — existing A1–A3 account/restriction/subscription/credit history, derived read-only into the unified view.

Unified audit event fields: event ID, timestamp, actor, actor type (`Platform Admin` / `Platform User` / `System`), action/action label, category (Account, Access control, Billing & subscriptions, Credits & usage, Workspace, Platform intelligence, Outreach, AI & automation, Operations, Support, Announcements, Notifications, Security), resource type/ID/label, related customer/workspace, outcome (`success`/`failed`), severity (`info`/`low`/`medium`/`high`/`critical`), source (`Platform Admin audit log` or `User audit history (A1–A3)`), detail, reason, internal note, safe metadata, related-resource link and immutable flag. Audit records are read-only: no edit or delete action exists. No passwords, tokens or secrets are stored or displayed.

A6 actions append to the same shared `platformAdmin.auditLog` via `mutateDemoState`, so announcement, notification and security review actions appear immediately in Audit Logs, Admin Activity, Overview and the related announcement/security-event drawers. Existing A1–A5 audit entries are preserved and reflected.

### Security summary metrics

- Total Audit Events — unified audit events in selected date range
- Admin Actions — audit events with `actorType === "platform_admin"`
- User / Workspace Changes — account, access control, workspace, credits and billing category audit events
- Authentication Events — `Not tracked` (no authentication/session telemetry exists in the demo model; no login history invented)
- Failed Access Attempts — simulated security events in categories `unauthorised_route_access` / `admin_access_denied`
- Security Alerts — simulated demo security events in range
- Unreviewed Security Events — simulated events with `reviewStatus === "unreviewed"`
- Sensitive Administrative Actions — audit events matching sensitive action tokens (publish/archive/disable/suspend/restrict/cancel/credit/resolve/security event/scheduled announcement)
- Successful Actions — audit events with `success` outcome
- Failed Actions — audit events with `failed` outcome (no failed Admin audit actions are seeded)

### Tabs and URL state

- **Overview** — Admin actions over time chart, activity by action category, recent audit activity, recent simulated security events, unreviewed simulated security alerts and sensitive administrative operations. Search filters overview lists.
- **Audit Logs** — full unified audit table with columns Event ID, timestamp, actor, actor type, action, category, resource type, resource ID, customer/workspace, outcome, severity, source and actions. Filters: search, actor, actor type, action, category, resource type, outcome, severity, sort newest/oldest, pagination (8 per page), Clear filters, empty state. URL params include `search`, `actor`, `actorType`, `action`, `category`, `resourceType`, `outcome`, `severity`, `auditSort`, `page`, `event`, `range`, `from`, `to`, `tab`.
- **Authentication & Access** — shows supported Admin identity/access-protection information (current demo Admin identity, Platform Admin category, demo mode active, `src/proxy.ts` protection, production server-side requirement, existing Admin identities) and explicitly marks authentication events, failed login attempts, MFA status, session/device/IP/geolocation as `Not tracked`. No IP addresses, device fingerprints, login histories or session-revocation events are invented. Lists clearly labelled simulated access-related security events.
- **Security Events** — table of simulated demo security events with Event ID, category, severity, actor, affected user/workspace, timestamp, review status, safe description and actions. Filters: search, review status, category, severity, Clear filters, empty state. URL params include `eventStatus`, `eventCategory`, `eventSeverity`, `securityEvent`.
- **Admin Activity** — reuses the same unified audit data filtered to `actorType === "platform_admin"` (no separate dataset); filters by search, Admin actor, action category, sort newest/oldest, pagination (8 per page), Clear filters, empty state. URL params include `adminActor`, `adminCategory`, `adminSort`, `adminPage`.

### Audit event details (read-only)

Audit details drawer shows event ID, timestamp, actor identity/type, action, category, resource type/ID/label, related customer/workspace, outcome, severity, source/environment, detail, Admin-supplied reason, internal context/note, previous/new values (or `Not recorded in demo audit entry`), metadata rows and an immutable notice. Only actions are **Export event** (CSV with toast feedback) and **Open related resource** where available. No edit or delete controls exist.

### Security events model

`PlatformSecurityEvent` (shared `platformAdmin.securityEvents`, seeded with 4 clearly labelled simulated demo events derived from seeded demo alerts/account history):

- `sec-evt-001` — unauthorised route access attempt (medium, unreviewed), seeded from the existing demo security alert
- `sec-evt-002` — account suspension (high, reviewed), derived from demo account history
- `sec-evt-003` — privilege/access change (medium, unreviewed), derived from demo account history
- `sec-evt-004` — suspicious activity/credit spike (medium, unreviewed), seeded from demo monitoring alert

Fields: `id`, `category`, `severity`, `reviewStatus` (`unreviewed`/`reviewed`/`resolved`), `timestamp`, `actor`, `affectedUserId`, `workspaceId`, `resourceLabel`, `safeDescription`, `simulated`, `sourceLabel`, Admin-only `notes[]`, `reviewedAt`/`reviewedBy`, `resolvedAt`/`resolvedBy`.

Security-event actions:

| Action | Demo behaviour | Real remediation claim |
| --- | --- | --- |
| Mark Reviewed | Unreviewed → reviewed; sets reviewer/timestamp; audit `security_event_reviewed` (`kind: "security"`). | None; explicitly states no real security remediation/authentication change. |
| Add Internal Note | Saves Admin-only note; audit `security_event_note_added`. | None; note never customer-visible. |
| Resolve / Close Review | Confirmation + optional Admin-only note; sets resolved, resolver/timestamp, reviewer if needed; audit `security_event_resolved` with note. | None; explicitly states demo review state only, no real remediation or access-control change. |
| Export Event | CSV of event details, notes and Admin audit with toast feedback. | None. |

Header Export exports filtered CSV for the active tab: filtered audit logs, filtered Admin activity, filtered/access simulated security events, with toast feedback. All exports are Admin-only and contain no passwords, tokens or secrets.

## Shared demo-state changes

`PlatformAdminState` now additionally contains:

- `announcements: PlatformAnnouncement[]`
- `securityEvents: PlatformSecurityEvent[]`

`PlatformNotification` now supports optional `announcementId` and `category` to link in-app notifications to announcements. `PlatformAdminAuditKind` was extended with `announcement`, `notification` and `security`. `OperationResult` gained optional `id` so composer save-draft flows can return the new ID for follow-up schedule/publish.

Seed/migration behaviour:

- Fresh demo state seeds 3 announcements, 4 simulated security events, seeded A6 audit entries and `ANN-001` unread in-app notifications on all 12 Platform Users.
- `demo-api.ts` migration merges A6 defaults into older A2–A5 sessions, preserves existing user/subscription/credit/workspace/source/campaign/sender/support/workflow changes, and seeds `ANN-001` notifications into older sessions lacking announcements.
- All A6 mutations use `mutateDemoState` and notify the shared store; no duplicate user/announcement/security/audit dataset was created.

## Implemented frontend/demo vs existing backend capabilities vs backend still required

**Implemented frontend/demo**

- Both Admin routes, announcement composer/list/filters/sort/pagination/URL state/drawers, audience resolution for all four audience types, draft/schedule/cancel/publish/archive/duplicate/note/export actions, confirmation dialogs, in-app notification creation on targeted Platform Users only, shared read/unread stats, email simulated labelling, `Failed Deliveries` `Not tracked`, internal note privacy, published immutability, customer dashboard notification visibility and Mark read with audit entry, non-demo fictional notification gate.
- Unified read-only audit view combining existing A4–A6 `auditLog` and A1–A3 per-user `auditEvents`, five Security tabs with URL state, audit/security filters/sort/pagination/empty states, read-only audit details, Admin Activity reuse, explicit Authentication & Access `Not tracked` states, simulated security-event review/note/resolve, CSV exports with feedback, A6 audit entries, Admin-only route protection.

**Existing backend capabilities referenced (not connected to this frontend demo)**

- Shared demo store (`demo-api.ts`, `mutateDemoState`, sessionStorage persistence), existing Admin layout/permissions (`AdminShell`, `src/proxy.ts`), existing customer dashboard notification bell (`DashboardHeader.tsx`), existing `platformAdmin.auditLog` (A4/A5) and per-user `auditEvents` (A1–A3), existing seeded demo alerts/account history, existing customer Help/workspace/outreach/automation records.

**Backend work still required**

- Announcement backend: persistent announcements/audiences/schedule store, real in-app notification service and customer-scoped notification APIs, real email provider integration/delivery/bounce/failure telemetry, background scheduler with timezone-safe execution and cancellation, immutable published announcement snapshots, server-side authorisation/audit and export endpoints, push notification channels if desired.
- Security backend: real authentication/session event ingestion (login/logout/failed login/MFA/session revocation/device/IP only if legally collected), real threat detection and security-alert sources, persistent security-event review workflow with assignment/notes/resolution, real remediation integrations, immutable append-only server audit log with tamper protection, retention/export controls, and server-side Admin RBAC/object-level permissions.
- No secrets, tokens or credentials may be stored in audit metadata or exposed to the frontend.

## Required backend APIs (suggested)

Announcements & notifications:

- `GET /admin/announcements`, `GET /admin/announcements/:id`, `POST /admin/announcements`
- `PATCH /admin/announcements/:id` (draft only), `POST /admin/announcements/:id/publish`, `/schedule`, `/cancel-schedule`, `/archive`, `/duplicate`, `/notes`
- `GET /admin/announcements/:id/audience`, `GET /admin/announcements/:id/stats`, `GET /admin/announcements/export`
- Customer endpoints: `GET /notifications` (own notifications only), `POST /notifications/mark-read`

Security & audit:

- `GET /admin/audit-events`, `GET /admin/audit-events/:id`, `GET /admin/audit-events/export`
- `GET /admin/admin-activity`, `GET /admin/admin-activity/export`
- `GET /admin/security/events`, `GET /admin/security/events/:id`, `POST /admin/security/events/:id/review`, `/resolve`, `/notes`, `GET /admin/security/events/export`
- `GET /admin/security/auth-telemetry` (or explicit `not_tracked` response until real telemetry exists)
- Immutable server-side audit ingestion for all Admin actions; A6 actions must write server audit records with actor/timestamp/action/target/reason/note and safe metadata only.

Permissions: trusted Clerk session with server-verified platform-admin claim; distinct permissions for announcements read/manage/publish/export, notifications read, audit read/export, security events read/review/note/export; object-level checks; Platform Users must never access Admin endpoints or other users' notifications; secrets/provider credentials only server-side.

## Audit requirements

Every A6 Admin action records actor, timestamp, action, target announcement/security event, detail and reason/note where supplied (`platformAdmin.auditLog` in demo; immutable server audit log required in production). Required production audit events include announcement create/update/schedule/cancel-schedule/publish/archive/duplicate/note/export, notification creation/mark-read, security event review/note/resolve/export, and audit/security data exports. Internal notes remain Admin-only and excluded from customer APIs/screens; audit records are immutable and contain no secrets.

## Checks performed

- Focused TypeScript check limited to A6 files and imports (temporary tsconfig outside the repo).
- Focused ESLint on all changed/added A6 files and shared demo/header files.
- Focused browser verification of both routes: announcement composer validation/create draft/edit draft/publish/schedule/cancel schedule/archive/duplicate/internal note, audience targeting (selected Platform User only), customer dashboard notification visibility and read/unread state, `notifications_marked_read` audit entry, published immutability, `Not tracked` labels and email-simulated labels, Security metrics/tabs/URL state, audit filters/details read-only, Admin Activity reuse, Authentication `Not tracked` states, security event review/note/resolve, CSV export feedback, Admin-only 307/200 route checks, and Reset Demo. See completion report for exact results.
