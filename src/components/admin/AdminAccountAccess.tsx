"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminDetailRow,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useDemoStore } from "@/lib/demo/demo-api";
import { DEMO_ACCOUNTS, type DemoAccountId } from "@/lib/demo/demo-accounts";
import { PLATFORM_SUPPORT_ADMINS } from "@/lib/demo/platform-a5-data";
import {
  PLATFORM_ADMIN_ACCOUNT_TABS,
  PLATFORM_ADMIN_ACCESS_MODULES,
  validateAdminProfile,
  type PlatformAdminAccountTab,
} from "@/lib/demo/platform-a7-data";
import { adminAccountOperations } from "@/lib/demo/platform-a7-operations";
import { getUnifiedAuditEvents } from "@/lib/demo/platform-security";
import {
  getAdminAccountAuditEntries,
  getAdminProfile,
} from "@/lib/demo/platform-settings";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((row) => row.map((cell) => csvCell(cell)).join(","))
    .join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function AdminAccountAccess() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const {
    demoAccount,
    isDemoMode,
    switchDemoAccount,
    exitDemoMode,
  } = useWorkspace();
  const { isSignedIn } = useAuth();
  const { openUserProfile } = useClerk();

  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const profile = getAdminProfile(store);
  const adminEmail =
    PLATFORM_SUPPORT_ADMINS.find(
      (admin) => admin.email.toLowerCase() === adminIdentity.toLowerCase()
    )?.email ?? adminIdentity;
  const adminStaffId =
    PLATFORM_SUPPORT_ADMINS.find(
      (admin) => admin.email.toLowerCase() === adminIdentity.toLowerCase()
    )?.id ?? "admin-elena-vance";

  const unifiedAudit = useMemo(
    () => getUnifiedAuditEvents(store),
    [store]
  );
  const adminActivity = useMemo(
    () =>
      unifiedAudit.filter(
        (event) =>
          event.actorType === "platform_admin" &&
          event.actor.toLowerCase() === adminEmail.toLowerCase()
      ),
    [adminEmail, unifiedAudit]
  );
  const accountChangeHistory = useMemo(
    () => getAdminAccountAuditEntries(store, adminEmail),
    [adminEmail, store]
  );
  const lastActivity = adminActivity[0]?.timestamp ?? null;

  const [profileDraftOverride, setProfileDraftOverride] = useState<{
    displayName: string;
    initials: string;
  } | null>(null);
  const profileDraft = profileDraftOverride ?? {
    displayName: profile.displayName,
    initials: profile.initials,
  };
  const profileDirty =
    profileDraft.displayName !== profile.displayName ||
    profileDraft.initials !== profile.initials;

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const rawTab = searchParams.get("tab") ?? "profile";
  const tab: PlatformAdminAccountTab = PLATFORM_ADMIN_ACCOUNT_TABS.some(
    (item) => item.key === rawTab
  )
    ? (rawTab as PlatformAdminAccountTab)
    : "profile";

  const switchTab = (next: PlatformAdminAccountTab) => {
    setErrorMessage(null);
    const params = new URLSearchParams(searchParams.toString());
    if (next === "profile") params.delete("tab");
    else params.set("tab", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const handleSaveProfile = () => {
    const validationError = validateAdminProfile(profileDraft);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    const result = adminAccountOperations.updateProfile(adminIdentity, profileDraft);
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to update demo Admin profile.");
      return;
    }
    setProfileDraftOverride(null);
    setErrorMessage(null);
    setToast(result.message ?? "Demo Admin profile updated.");
  };

  const handleCancelProfile = () => {
    setProfileDraftOverride(null);
    setErrorMessage(null);
    setToast("Unsaved Admin profile changes discarded.");
  };

  const handleExportSummary = () => {
    const rows: string[][] = [
      ["Safe Admin account summary (demo; no passwords, tokens or secrets included)"],
      ["Generated", new Date().toISOString()],
      ["Exported by", adminEmail],
      [],
      ["Admin profile"],
      ["Admin ID", adminStaffId],
      ["Display name", profile.displayName],
      ["Avatar initials", profile.initials],
      ["Email", adminEmail],
      ["Account category", "Platform Admin (internal Clientol staff)"],
      ["Account status", "Active (demo)"],
      ["Access level", "Super Admin — existing single Admin identity"],
      ["Workspace role label", demoAccount?.roleLabel ?? "Admin"],
      ["Is Super Admin", demoAccount?.isSuperAdmin ? "Yes" : "No"],
      ["Created date", "Not tracked — seeded demo Admin identity"],
      ["Last recorded Admin activity", lastActivity ?? "Not tracked"],
      [],
      ["Access and permission contract"],
      ["Contract", "Existing Super Admin demo gate + src/proxy.ts /super-admin protection; granular per-module Admin permission keys are not defined in the current frontend contract."],
      ["Group", "Admin module", "Route", "Availability"],
      ...PLATFORM_ADMIN_ACCESS_MODULES.map((module) => [
        module.group,
        module.label,
        module.route,
        module.availability,
      ]),
      [],
      ["Authentication and session information"],
      ["Authentication provider", "Clerk in production / simulated demo session in demo mode"],
      ["Password management", "Managed by Clerk in production; no password stored or changed in demo"],
      ["Password reset capability", "Clerk-managed in production; not available in demo mode"],
      ["MFA status", "Not tracked in demo mode — managed by Clerk in production"],
      ["Account verification", "Demo identity — no email verification flow in demo; Clerk-managed in production"],
      ["Session status", "Active simulated demo session (browser session); production Clerk session managed by Clerk"],
      ["IP address / device / login location / session history / failed login attempts", "Not tracked — not collected or fabricated in demo mode"],
      [],
      ["Demo identities (existing only)"],
      ["Identity ID", "Name", "Email", "Role", "Super Admin"],
      ...DEMO_ACCOUNTS.map((account) => [
        account.id,
        account.displayName,
        account.email,
        account.roleLabel,
        account.isSuperAdmin ? "Yes" : "No",
      ]),
      [],
      ["Recent Admin activity (unified audit, latest 10)"],
      ["Timestamp", "Action", "Category", "Resource", "Outcome"],
      ...adminActivity.slice(0, 10).map((event) => [
        event.timestamp,
        event.actionLabel,
        event.category,
        event.resourceLabel,
        event.outcome,
      ]),
    ];
    downloadCsv("clientol-demo-admin-account-summary.csv", rows);
    adminAccountOperations.recordExport(adminIdentity);
    setToast(
      "Exported safe Admin account summary. No passwords, tokens or secrets are included."
    );
  };

  const handleDemoIdentityChange = (target: string) => {
    if (target !== "super_admin" && target !== "platform_user") return;
    const targetId = target as DemoAccountId;
    if (targetId === demoAccount?.id) return;
    if (targetId === "platform_user") {
      adminAccountOperations.recordDemoIdentitySwitch(adminIdentity, "platform_user");
    }
    switchDemoAccount(targetId);
  };

  const handleOpenClerkSecurity = () => {
    if (isSignedIn) {
      openUserProfile();
      setToast("Opened the supported Clerk account security experience.");
      return;
    }
    setErrorMessage(null);
    setToast(
      "Clerk account security is available only in a production Clerk session. Demo mode uses a simulated Admin session with no real password, MFA or session history."
    );
  };

  const accessGroups = PLATFORM_ADMIN_ACCESS_MODULES.reduce(
    (acc, module) => {
      const existing = acc.find((group) => group.group === module.group);
      if (existing) existing.modules.push(module);
      else acc.push({ group: module.group, modules: [module] });
      return acc;
    },
    [] as { group: string; modules: typeof PLATFORM_ADMIN_ACCESS_MODULES }[]
  );

  const adminStaffRow = PLATFORM_SUPPORT_ADMINS[0];

  return (
    <AdminShell
      title="Admin Account & Access"
      subtitle="Internal Super Admin profile, supported access information, authentication dependencies and demo session controls."
    >
      <div className="space-y-5">
        {toast ? (
          <AdminToast message={toast} onDismiss={() => setToast(null)} />
        ) : null}
        {errorMessage ? (
          <AdminToast
            message={errorMessage}
            tone="error"
            onDismiss={() => setErrorMessage(null)}
          />
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-tertiary text-sm font-bold text-white">
                {profile.initials}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-[#111827]">
                    Admin Account &amp; Access
                  </h1>
                  <AdminStatusPill tone="indigo">Platform Admin</AdminStatusPill>
                  <AdminStatusPill tone="green">Active (demo)</AdminStatusPill>
                  <AdminStatusPill tone="slate">Super Admin</AdminStatusPill>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#111827]">
                  {profile.displayName} · {adminEmail}
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Internal Clientol staff identity — separate from customer
                  Platform User management.
                </p>
                <p className="mt-1 text-[11px] text-[#94A3B8]">
                  Access level: Super Admin (existing single Admin identity) ·
                  Last recorded Admin activity:{" "}
                  {lastActivity ? adminFormatDateTime(lastActivity) : "Not tracked"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => switchTab("profile")}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                View profile
              </button>
              <button
                type="button"
                onClick={() => switchTab("permissions")}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                View permissions
              </button>
              <button
                type="button"
                onClick={() => switchTab("security")}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                View authentication info
              </button>
              <button
                type="button"
                onClick={() => switchTab("activity")}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                View admin activity
              </button>
              <button
                type="button"
                onClick={handleExportSummary}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export summary
              </button>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
              <span className="block text-[10px] font-bold uppercase text-[#64748B]">
                Account status
              </span>
              Active demo Super Admin identity
            </div>
            <div className="rounded-lg bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
              <span className="block text-[10px] font-bold uppercase text-[#64748B]">
                Access / security summary
              </span>
              Single existing Super Admin · Clerk production auth required · MFA/session telemetry not tracked in demo
            </div>
            <div className="rounded-lg bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
              <span className="block text-[10px] font-bold uppercase text-[#64748B]">
                Created date
              </span>
              Not tracked — seeded demo Admin identity
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Admin account boundaries</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              This page manages the existing internal Super Admin identity only.
              Customer Platform Users are managed in User Management and are
              never treated as internal Admin staff.
            </li>
            <li>
              Demo profile edits persist in shared browser-session demo state.
              Production profile, password, MFA and session management remain
              with Clerk and server-side Admin RBAC.
            </li>
            <li>
              No passwords, tokens or secrets are stored or displayed. No fake
              password change, MFA enablement, session revocation, IP address,
              device fingerprint or login history is implemented.
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
          {PLATFORM_ADMIN_ACCOUNT_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => switchTab(item.key)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                tab === item.key
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "profile" ? (
          <>
            <AdminSection title="Current Admin profile">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-tertiary text-base font-bold text-white">
                      {profile.initials}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[#64748B]">{adminEmail}</p>
                      <p className="text-[10px] text-[#94A3B8]">
                        {demoAccount?.title ?? "Clientol Platform Administrator"}
                      </p>
                    </div>
                  </div>
                  <AdminDetailRow label="Admin name" value={profile.displayName} />
                  <AdminDetailRow label="Email address" value={adminEmail} />
                  <AdminDetailRow
                    label="Profile / avatar"
                    value={`Initials avatar reference: ${profile.initials}. Image upload/storage is not supported without a backend asset pipeline.`}
                  />
                  <AdminDetailRow
                    label="Internal Admin identity"
                    value="Platform Admin (internal Clientol staff)"
                  />
                  <AdminDetailRow label="Account status" value="Active (demo)" />
                  <AdminDetailRow
                    label="Admin access level"
                    value="Super Admin — existing single Admin identity"
                  />
                  <AdminDetailRow
                    label="Created date"
                    value={null}
                    unavailable="Not tracked — seeded demo Admin identity"
                  />
                  <AdminDetailRow
                    label="Last recorded Admin activity"
                    value={
                      lastActivity
                        ? adminFormatDateTime(lastActivity)
                        : null
                    }
                    unavailable="Not tracked"
                  />
                  <AdminDetailRow
                    label="Profile last updated"
                    value={
                      profile.updatedAt
                        ? `${adminFormatDateTime(profile.updatedAt)} by ${
                            profile.updatedBy ?? adminEmail
                          }`
                        : "Seeded default — no demo profile edits yet"
                    }
                  />
                </div>
                <div className="rounded-xl border border-[#F1F5F9] bg-white p-4">
                  <p className="text-xs font-bold text-[#111827]">
                    Edit supported demo profile fields
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#64748B]">
                    Demo mode allows editing the display name and initials avatar
                    reference in shared demo state. Email, account status and
                    access level are read-only. For Clerk-backed production
                    sessions, profile updates must use Clerk — this form does not
                    simulate a Clerk update.
                  </p>
                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        Display name *
                      </label>
                      <input
                        aria-label="Admin display name"
                        value={profileDraft.displayName}
                        onChange={(event) =>
                          setProfileDraftOverride({
                            ...profileDraft,
                            displayName: event.target.value,
                          })
                        }
                        className={adminInputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        Avatar initials (avatar reference) *
                      </label>
                      <input
                        aria-label="Admin avatar initials"
                        maxLength={2}
                        value={profileDraft.initials}
                        onChange={(event) =>
                          setProfileDraftOverride({
                            ...profileDraft,
                            initials: event.target.value.toUpperCase(),
                          })
                        }
                        className={adminInputClass}
                      />
                      <p className="mt-1 text-[10px] text-[#94A3B8]">
                        1–2 letters. Profile image upload is not supported; the
                        avatar is rendered from these initials.
                      </p>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                        Email address (read-only — managed by Clerk in production)
                      </label>
                      <input
                        aria-label="Admin email address read only"
                        value={adminEmail}
                        readOnly
                        className={`${adminInputClass} bg-slate-50 text-[#64748B]`}
                      />
                    </div>
                    {profileDirty ? (
                      <p className="rounded-lg bg-amber-50 p-2 text-[10px] text-[#B45309]">
                        Unsaved demo profile changes. Save profile to update
                        shared demo state and the Admin header, or Cancel to
                        discard.
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleSaveProfile}
                        disabled={!profileDirty}
                        className="rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] disabled:cursor-default disabled:opacity-50 cursor-pointer"
                      >
                        Save profile
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelProfile}
                        disabled={!profileDirty}
                        className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 disabled:cursor-default disabled:opacity-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </AdminSection>
          </>
        ) : null}

        {tab === "permissions" ? (
          <>
            <AdminSection title="Access level and permission contract">
              <AdminDetailRow
                label="Current Admin identity"
                value={`${profile.displayName} · ${adminEmail}`}
              />
              <AdminDetailRow
                label="Product account category"
                value="Platform Admin (internal Clientol staff)"
              />
              <AdminDetailRow
                label="Access level"
                value="Super Admin — existing single Admin identity"
              />
              <AdminDetailRow
                label="Existing demo contract"
                value={`isSuperAdmin: ${demoAccount?.isSuperAdmin ? "true" : "false"} · Workspace role label: ${
                  demoAccount?.roleLabel ?? "Admin"
                } (${demoAccount?.role ?? "owner"})`}
              />
              <AdminDetailRow
                label="Route protection"
                value="src/proxy.ts requires the super_admin demo cookie for /super-admin(.*); AdminShell also verifies isDemoMode && demoAccount.isSuperAdmin."
              />
              <div className="mt-2 rounded-lg bg-amber-50 p-3 text-[10px] leading-relaxed text-[#B45309]">
                The existing frontend permission contract
                (shared/permission-contract.json) defines customer WorkspaceRole
                permissions only. No granular per-module Platform Admin
                permission keys or multi-Admin roles exist in this codebase, so
                this page does not invent them. Production requires trusted
                server-side Clerk role claims and backend RBAC; frontend
                visibility is not security.
              </div>
            </AdminSection>
            <AdminSection title="Admin modules available to the existing Super Admin">
              <div className="space-y-3">
                {accessGroups.map((group) => (
                  <div
                    key={group.group}
                    className="rounded-xl border border-[#F1F5F9] bg-white p-3"
                  >
                    <p className="text-[11px] font-bold text-[#111827]">
                      {group.group}
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {group.modules.map((module) => (
                        <div
                          key={module.route}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] px-2.5 py-2"
                        >
                          <div>
                            <p className="text-[11px] font-semibold text-[#111827]">
                              {module.label}
                            </p>
                            <p className="font-mono text-[10px] text-[#94A3B8]">
                              {module.route}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-[#64748B]">
                              {module.availability}
                            </span>
                            <AdminStatusPill tone="green">Available</AdminStatusPill>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-[#94A3B8]">
                Availability reflects existing Admin routes/navigation and the
                existing Super Admin gate. It is not a claim of granular
                per-module production permissions.
              </p>
            </AdminSection>
          </>
        ) : null}

        {tab === "security" ? (
          <>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <AdminSection title="Authentication and account security">
                <AdminDetailRow
                  label="Authentication provider"
                  value="Clerk (production authentication provider) / simulated demo session in demo mode"
                />
                <AdminDetailRow
                  label="Password management route"
                  value="Managed by Clerk in production. No password is stored, displayed or changed in demo state."
                />
                <AdminDetailRow
                  label="Password reset capability"
                  value="Clerk-managed password recovery in production; not available in demo mode."
                />
                <AdminDetailRow
                  label="Multi-factor authentication (MFA) status"
                  value={null}
                  unavailable="Not tracked in demo mode — managed by Clerk in production; no MFA-enabled claim is made"
                />
                <AdminDetailRow
                  label="Account verification"
                  value="Demo Admin identity — no email verification flow in demo mode. Production verification is managed by Clerk."
                />
                <AdminDetailRow
                  label="Session status"
                  value="Active simulated demo session (browser sessionStorage). Production Clerk session policy is managed by Clerk."
                />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenClerkSecurity}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base">
                      open_in_new
                    </span>
                    Open Clerk account security
                  </button>
                  <span className="text-[10px] text-[#94A3B8]">
                    Available only in a production Clerk session. Demo mode uses
                    a simulated session.
                  </span>
                </div>
              </AdminSection>
              <AdminSection title="Session and access information">
                <AdminDetailRow
                  label="Current demo identity"
                  value={
                    demoAccount
                      ? `${demoAccount.displayName} · ${demoAccount.email} (${demoAccount.id})`
                      : "Not in demo mode"
                  }
                />
                <AdminDetailRow
                  label="Current account category"
                  value="Platform Admin (internal Clientol staff)"
                />
                <AdminDetailRow
                  label="Current environment"
                  value="Frontend demo environment (shared browser-session demo state)"
                />
                <AdminDetailRow
                  label="Demo mode status"
                  value={isDemoMode ? "Active — simulated demo Admin session" : "Inactive"}
                />
                <AdminDetailRow
                  label="Authentication provider"
                  value="Clerk in production; simulated demo identity in demo mode"
                />
                <AdminDetailRow
                  label="Access protection status"
                  value="src/proxy.ts /super-admin protection + AdminShell super_admin gate; production requires server-side Clerk verification"
                />
                <AdminDetailRow
                  label="IP address, device fingerprint, login location"
                  value={null}
                  unavailable="Not tracked — not collected or fabricated in demo mode"
                />
                <AdminDetailRow
                  label="Historical sessions and failed login attempts"
                  value={null}
                  unavailable="Not tracked — no login history exists in demo mode"
                />
                <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                  No fake session revocation, password change, MFA toggle or
                  login-history table is implemented. Production account
                  security must use the supported Clerk experience and
                  server-side RBAC.
                </p>
              </AdminSection>
            </div>
          </>
        ) : null}

        {tab === "staff" ? (
          <>
            <AdminSection title="Internal Admin staff">
              <div className="mb-3 rounded-lg bg-amber-50 p-3 text-[10px] leading-relaxed text-[#B45309]">
                The current architecture supports only the single existing Super
                Admin demo identity ({adminStaffRow?.name ?? "Elena Vance"}).
                Multi-Admin staff management requires backend account and RBAC
                support, so no additional Admin staff identities are invented and
                no invite/remove actions are provided.
              </div>
              <div className="overflow-x-auto rounded-xl border border-[#E5E7EB]">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2.5">Admin name</th>
                      <th className="px-3 py-2.5">Email</th>
                      <th className="px-3 py-2.5">Access level</th>
                      <th className="px-3 py-2.5">Account status</th>
                      <th className="px-3 py-2.5">Last activity</th>
                      <th className="px-3 py-2.5">Created date</th>
                      <th className="px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    <tr>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-tertiary text-[10px] font-bold text-white">
                            {profile.initials}
                          </span>
                          <div>
                            <p className="font-semibold text-[#111827]">
                              {profile.displayName}
                            </p>
                            <p className="text-[10px] text-[#64748B]">
                              {adminStaffRow?.name ?? "Elena Vance"} · existing
                              internal Admin identity
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[#475569]">
                        {adminStaffRow?.email ?? adminEmail}
                      </td>
                      <td className="px-3 py-2.5">
                        <AdminStatusPill tone="indigo">
                          Super Admin (single identity)
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-2.5">
                        <AdminStatusPill tone="green">Active (demo)</AdminStatusPill>
                      </td>
                      <td className="px-3 py-2.5 text-[#475569]">
                        {lastActivity
                          ? adminFormatDateTime(lastActivity)
                          : "Not tracked"}
                      </td>
                      <td className="px-3 py-2.5 text-[#475569]">
                        Not tracked
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => switchTab("profile")}
                          className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[10px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                        >
                          View current profile
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[10px] text-[#94A3B8]">
                Platform Users (customers) are never listed as internal Admin
                staff. Customer accounts remain in User Management.
              </p>
            </AdminSection>
          </>
        ) : null}

        {tab === "demo" ? (
          <>
            <AdminSection title="Demo session and identity controls">
              <div className="mb-3 rounded-lg bg-indigo-50 p-3 text-[10px] leading-relaxed text-[#4338CA]">
                Existing demo identities only: Super Admin (Elena Vance) and
                Platform User (Marcus Sterling). The current Admin page identity
                is the Super Admin. Demo switching uses the existing
                WorkspaceProvider demo controls; it does not grant production
                permissions. When a real Clerk session is active, Clerk takes
                precedence over demo mode.
              </div>
              <AdminDetailRow
                label="Current demo identity"
                value={
                  demoAccount
                    ? `${demoAccount.displayName} · ${demoAccount.email} (${demoAccount.id})`
                    : "Not in demo mode"
                }
              />
              <AdminDetailRow
                label="Demo mode status"
                value={isDemoMode ? "Active — simulated Admin demo" : "Inactive"}
              />
              <AdminDetailRow
                label="Account category"
                value="Platform Admin (internal Clientol staff)"
              />
              <AdminDetailRow
                label="Existing demo identities"
                value={DEMO_ACCOUNTS.map(
                  (account) =>
                    `${account.displayName} (${account.roleLabel}, ${account.email})`
                ).join(" · ")}
              />
              <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="rounded-xl border border-[#F1F5F9] bg-white p-4">
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Switch demo identity (existing demo account switcher)
                  </label>
                  <select
                    aria-label="Switch demo identity"
                    value={demoAccount?.id ?? "super_admin"}
                    onChange={(event) =>
                      handleDemoIdentityChange(event.target.value)
                    }
                    className={adminSelectClass}
                  >
                    {DEMO_ACCOUNTS.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.isSuperAdmin
                          ? `Admin — ${account.displayName}`
                          : `Platform User — ${account.displayName}`}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[10px] text-[#94A3B8]">
                    Switching to Platform User navigates to the customer demo
                    workspace through the existing WorkspaceProvider switcher.
                    No additional demo identities are created.
                  </p>
                </div>
                <div className="rounded-xl border border-[#F1F5F9] bg-white p-4">
                  <p className="text-[10px] font-bold uppercase text-[#64748B]">
                    Exit demo mode
                  </p>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#64748B]">
                    Exits the simulated demo session, clears demo identity state
                    and returns to the login page. This uses the existing
                    WorkspaceProvider exitDemoMode behaviour.
                  </p>
                  <button
                    type="button"
                    onClick={() => exitDemoMode()}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base">logout</span>
                    Exit demo mode
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href="/admin/login"
                  className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40"
                >
                  Admin login / Clerk sign-in
                </Link>
                <span className="text-[10px] text-[#94A3B8]">
                  Production Clerk authentication precedence is unchanged; demo
                  identity switching never grants production permissions.
                </span>
              </div>
            </AdminSection>
          </>
        ) : null}

        {tab === "activity" ? (
          <>
            <AdminSection title="Recent Admin activity (shared unified audit)">
              {adminActivity.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No Admin activity recorded for {adminEmail} yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {adminActivity.slice(0, 25).map((event) => (
                    <div
                      key={event.id}
                      className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-bold text-[#111827]">
                          {event.actionLabel}
                        </p>
                        <span className="text-[10px] text-[#94A3B8]">
                          {adminFormatDateTime(event.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-[#475569]">
                        {event.detail}
                      </p>
                      <p className="mt-1 text-[10px] text-[#94A3B8]">
                        {event.resourceLabel} · {adminFormatStatus(event.category)}{" "}
                        · {event.sourceLabel}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href={`/super-admin/security?tab=admin&search=${encodeURIComponent(
                    adminEmail
                  )}`}
                  className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  Open Admin Activity in Security &amp; Audit Logs
                </Link>
                <span className="text-[10px] text-[#94A3B8]">
                  Reuses the existing unified audit log; no separate audit
                  dataset exists.
                </span>
              </div>
            </AdminSection>
            <AdminSection title="Admin account change history">
              {accountChangeHistory.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No Admin account changes recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {accountChangeHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-bold text-[#111827]">
                          {adminFormatStatus(entry.action)}
                        </p>
                        <span className="text-[10px] text-[#94A3B8]">
                          {adminFormatDateTime(entry.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-[#475569]">
                        {entry.detail}
                      </p>
                      <p className="mt-1 text-[10px] text-[#94A3B8]">
                        Actor: {entry.actor}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
