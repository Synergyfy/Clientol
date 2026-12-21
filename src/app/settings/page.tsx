"use client";

import Link from "next/link";
import { useState } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type { MeResponse, WorkspaceSummary } from "@/lib/api-types";
import { formatRole, getInitials } from "@/lib/display";

type SettingsTab =
  | "general"
  | "workspace"
  | "billing"
  | "notifications"
  | "security"
  | "api";

function splitDisplayName(displayName?: string | null): string[] {
  return (displayName ?? "").trim().split(/\s+/).filter(Boolean);
}

export default function SettingsPage() {
  const { user, workspace } = useWorkspace();

  return (
    <SettingsContent
      key={`${user?.id ?? "loading"}:${workspace?.id ?? "none"}`}
      user={user}
      workspace={workspace}
    />
  );
}

function SettingsContent({
  user,
  workspace,
}: {
  user: MeResponse | null;
  workspace: WorkspaceSummary | null;
}) {
  const initials = getInitials(user?.display_name);
  const currentWorkspaceName = workspace?.name ?? "Workspace";
  const initialNameParts = splitDisplayName(user?.display_name);

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");

  // Form states
  const [firstName, setFirstName] = useState(initialNameParts[0] ?? "");
  const [lastName, setLastName] = useState(initialNameParts.slice(1).join(" "));
  const [jobTitle, setJobTitle] = useState("Head of Outbound Sales");
  const [timezone, setTimezone] = useState("America/New_York (EST, GMT-5)");
  const [language, setLanguage] = useState("English (United States)");
  const [workspaceName, setWorkspaceName] = useState(workspace?.name ?? "");
  const [lowCreditAlert, setLowCreditAlert] = useState(true);

  // Unsaved changes simulation
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleFieldChange = <T,>(setter: (value: T) => void, val: T) => {
    setter(val);
    setHasUnsavedChanges(true);
  };

  const handleSave = () => {
    setHasUnsavedChanges(false);
    showToast("Preview only: settings persistence is not implemented yet.");
  };

  const handleDiscard = () => {
    const parts = splitDisplayName(user?.display_name);
    setFirstName(parts[0] ?? "");
    setLastName(parts.slice(1).join(" "));
    setJobTitle("Head of Outbound Sales");
    setWorkspaceName(workspace?.name ?? "");
    setHasUnsavedChanges(false);
    showToast("Unsaved changes discarded");
  };

  return (
    <DashboardShell
      title="Settings"
      subtitle="Workspace, Personal Credentials & Preferences"
    >
      <div className="mb-4 rounded-xl border border-outline-variant/25 bg-surface-container-lowest px-4 py-2.5 text-[11px] text-on-surface-variant flex items-center gap-2">
        <span className="material-symbols-outlined text-primary text-[16px]">
          info
        </span>
        <span>
          Preview settings: profile and security changes are not persisted yet.
          Billing, quota and session figures are demo data; account identity is
          loaded from Clerk.
        </span>
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-14 left-4 right-4 md:left-auto md:right-8 z-50 p-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface text-xs font-semibold shadow-lg flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary text-sm" data-weight="fill">
              check_circle
            </span>
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-outline text-xs">
            ✕
          </button>
        </div>
      )}

      {/* =========================================================================
          1. DESKTOP VIEW (Visible on md+ screens - Full Pro Layout as original)
          ========================================================================= */}
      <div className="hidden md:flex flex-col gap-6 max-w-4xl pb-24">
        {/* Desktop Header */}
        <div>
          <h2 className="text-2xl font-extrabold text-on-surface">
            Profile & Account Settings
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Manage your personal credentials, workspace preferences, credit allocations, and security keys.
          </p>
        </div>

        {/* Desktop Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-outline-variant/20 overflow-x-auto whitespace-nowrap">
          {[
            { key: "general", label: "General & Profile", icon: "person" },
            { key: "workspace", label: "Workspace & Team", icon: "domain" },
            { key: "billing", label: "Credit & Billing", icon: "credit_card" },
            { key: "notifications", label: "Notifications & Alerts", icon: "notifications" },
            { key: "security", label: "Security & MFA", icon: "shield" },
            { key: "api", label: "Integrations & API", icon: "key" },
          ].map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as SettingsTab)}
                className={`pb-3 px-2 text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors ${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-outline hover:text-on-surface"
                }`}
              >
                <span className="material-symbols-outlined text-base">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Section 1: Personal Information */}
        {(activeTab === "general" || activeTab === "workspace") && (
          <section className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-on-surface">
                Personal Information
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Update your account details and profile picture shown across Clientol workspace.
              </p>
            </div>

            {/* Avatar Uploader */}
            <div className="flex items-center gap-4 pt-2">
              <div className="w-16 h-16 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-extrabold text-xl shadow-xs ring-4 ring-primary-fixed-dim/30">
                {initials}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => showToast("Avatar upload window opened")}
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors border border-outline-variant/30"
                  >
                    Change Avatar
                  </button>
                  <button
                    onClick={() => showToast("Avatar removed")}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-error hover:bg-error-container/20 transition-colors"
                  >
                    Remove
                  </button>
                </div>
                <p className="text-[11px] text-outline mt-1.5">
                  Recommended size: 400x400px (JPG or PNG up to 5MB).
                </p>
              </div>
            </div>

            {/* Form inputs */}
            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-outline-variant/20">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  First Name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => handleFieldChange(setFirstName, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 outline-hidden transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Last Name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => handleFieldChange(setLastName, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 outline-hidden transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Work Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    disabled
                    value={user?.email ?? ""}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container border border-outline-variant/30 text-xs text-outline cursor-not-allowed"
                  />
                  <span className="absolute right-2.5 top-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-secondary-container text-on-secondary-container flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-xs" data-weight="fill">
                      verified
                    </span>
                    Verified
                  </span>
                </div>
                <p className="text-[11px] text-outline mt-1">
                  Primary email is managed and verified by Clerk.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Job Title / Function
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => handleFieldChange(setJobTitle, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 outline-hidden transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Primary Timezone
                </label>
                <select
                  value={timezone}
                  onChange={(e) => handleFieldChange(setTimezone, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary outline-hidden"
                >
                  <option>America/New_York (EST, GMT-5)</option>
                  <option>America/Los_Angeles (PST, GMT-8)</option>
                  <option>Europe/London (GMT+0)</option>
                  <option>Europe/Berlin (CET+1)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  Interface Language
                </label>
                <select
                  value={language}
                  onChange={(e) => handleFieldChange(setLanguage, e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary outline-hidden"
                >
                  <option>English (United States)</option>
                  <option>English (United Kingdom)</option>
                  <option>Deutsch</option>
                  <option>Français</option>
                </select>
              </div>
            </div>
          </section>
        )}

        {/* Section 2: Workspace Preferences */}
        {(activeTab === "workspace" || activeTab === "general") && (
          <section className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-on-surface">
                Workspace & Account Preferences
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Settings and team quota allocation for {currentWorkspaceName}.
              </p>
            </div>

            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1.5">
                    Workspace Name
                  </label>
                  <input
                    type="text"
                    value={workspaceName}
                    onChange={(e) => handleFieldChange(setWorkspaceName, e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:bg-white focus:border-primary outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1.5">
                    Default Sending Mailbox
                  </label>
                  <select className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface outline-hidden">
                    <option>No sending mailbox connected</option>
                  </select>
                </div>
              </div>

              {/* Quota Gauge */}
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-on-surface">Daily Lead Reveal Quota</span>
                  <span className="font-semibold text-primary">184 / 250 used today</span>
                </div>
                <div className="w-full h-2 rounded-full bg-outline-variant/40 overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: "73.6%" }} />
                </div>
                <p className="text-[11px] text-outline">
                  Protects your credit balance and maintains high mailbox deliverability. Resets at midnight UTC.
                </p>
              </div>

              {/* Low Credit Warning Switch */}
              <div className="flex items-center justify-between p-3 rounded-xl border border-outline-variant/20 hover:bg-surface-container-low/50 transition-colors">
                <div>
                  <p className="text-xs font-bold text-on-surface">Low Credit Balance Warning</p>
                  <p className="text-[11px] text-on-surface-variant">
                    Send an automatic alert when credit balance drops below 500 reveals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleFieldChange(setLowCreditAlert, !lowCreditAlert)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                    lowCreditAlert ? "bg-primary" : "bg-outline-variant"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                      lowCreditAlert ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Section 3: Billing */}
        {(activeTab === "billing" || activeTab === "general") && (
          <section className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-on-surface">Subscription & Credit Allocation</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Currently on the <strong>Growth Pro Plan</strong> billed annually.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-primary-fixed text-on-primary-fixed-variant">
                $95 / month
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30">
                <span className="text-[10px] font-bold uppercase tracking-wider text-outline block mb-1">
                  Available Credits
                </span>
                <span className="text-2xl font-extrabold text-on-surface">4,250</span>
                <p className="text-[11px] text-on-surface-variant mt-1">of 5,000 monthly quota</p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30">
                <span className="text-[10px] font-bold uppercase tracking-wider text-outline block mb-1">
                  Team Seats
                </span>
                <span className="text-2xl font-extrabold text-on-surface">4 / 5</span>
                <p className="text-[11px] text-on-surface-variant mt-1">1 unassigned seat remaining</p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30">
                <span className="text-[10px] font-bold uppercase tracking-wider text-outline block mb-1">
                  Renewal Date
                </span>
                <span className="text-2xl font-extrabold text-secondary">12 Days</span>
                <p className="text-[11px] text-on-surface-variant mt-1">December 10, 2026</p>
              </div>
            </div>
          </section>
        )}

        {/* Section 4: Security & Authentication */}
        {(activeTab === "security" || activeTab === "general") && (
          <section className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-on-surface">Security & Authentication</h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Clerk manages authentication, MFA and session policy for this account.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-secondary-container/30 border border-secondary/30">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-secondary text-on-secondary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl" data-weight="fill">
                    verified_user
                  </span>
                </div>
                <div>
                  <p className="text-xs font-bold text-on-surface">
                    Authentication is managed by Clerk
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    MFA, password recovery and session management are configured
                    in Clerk. Provider session details are not exposed by this
                    preview.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Section 5: API Keys & Integrations */}
        {(activeTab === "api" || activeTab === "general") && (
          <section className="p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs space-y-6">
            <div>
              <h3 className="text-base font-bold text-on-surface">API Keys & Developer Access</h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Use your live API token to query the Clientol B2B data intelligence graph programmatically.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/30">
              <p className="text-xs font-bold text-on-surface">
                API access is not enabled yet.
              </p>
              <p className="text-[11px] text-on-surface-variant mt-1">
                Keys will be generated and shown once by the backend when the
                API access feature is implemented. No production secret is
                stored in the frontend.
              </p>
            </div>

            <Link
              href="/settings/senders"
              className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary-fixed/20 px-4 py-3 transition-colors hover:bg-primary-fixed/30"
            >
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Workspace sending accounts
                </p>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  Manage encrypted SMTP sender credentials and run safe
                  connectivity tests.
                </p>
              </div>
              <span className="material-symbols-outlined text-primary">
                arrow_forward
              </span>
            </Link>

            <Link
              href="/settings/mailboxes"
              className="flex items-center justify-between rounded-xl border border-secondary/25 bg-secondary-container/20 px-4 py-3 transition-colors hover:bg-secondary-container/30"
            >
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Inbound mailbox accounts
                </p>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  Manage read-only IMAP connectivity and bounded inbound message
                  retrieval.
                </p>
              </div>
              <span className="material-symbols-outlined text-secondary">
                arrow_forward
              </span>
            </Link>
          </section>
        )}

        {/* Desktop Sticky Bottom Changes Bar */}
        {hasUnsavedChanges && (
          <div className="fixed bottom-4 left-4 right-4 lg:left-72 lg:right-12 z-40 p-4 rounded-xl bg-inverse-surface text-inverse-on-surface shadow-xl flex items-center justify-between gap-4 animate-in fade-in slide-in-from-bottom-2 border border-white/10">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-pulse" />
              <span className="text-xs font-semibold">
                Unsaved changes detected in your workspace settings
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleDiscard}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-inverse-on-surface/80 hover:text-white transition-colors"
              >
                Discard
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-xs transition-all flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-sm">save</span>
                <span>Save Changes (⌘S)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          2. MOBILE VIEW (Visible on < md screens - Opay/PalmPay Mobile Pattern)
          ========================================================================= */}
      <div className="flex flex-col gap-3 pb-20 md:hidden">
        {/* Header & Role Pill */}
        <div className="flex items-center justify-between pt-0.5">
          <div>
            <h1 className="text-sm font-bold text-on-surface tracking-tight">Settings</h1>
            <p className="text-[10px] text-on-surface-variant">Manage your account and workspace</p>
          </div>
          <span className="inline-flex items-center gap-1 bg-secondary-fixed text-on-secondary-fixed px-2 py-0.5 rounded-full text-[10px] font-bold shadow-2xs">
            <span className="material-symbols-outlined text-[12px]">verified_user</span>
            <span>
              {workspace
                ? `${formatRole(workspace.role)} · ${workspace.status}`
                : "Workspace pending"}
            </span>
          </span>
        </div>

        {/* Horizontally Scrollable Segmented Tab Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3 pb-0.5 whitespace-nowrap text-xs">
          {[
            { key: "general", label: "General & Profile", icon: "account_circle" },
            { key: "workspace", label: "Workspace & Team", icon: "domain" },
            { key: "billing", label: "Billing", icon: "credit_card" },
            { key: "notifications", label: "Notifications", icon: "notifications" },
            { key: "security", label: "Security", icon: "shield" },
          ].map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as SettingsTab)}
                className={`flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold transition-all active:scale-95 ${isActive
                  ? "bg-primary-container text-on-primary shadow-2xs"
                  : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
                  }`}
              >
                <span className="material-symbols-outlined text-[14px]">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Profile Header Card */}
        <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/25 shadow-2xs flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-extrabold text-sm shadow-xs">
                {initials}
              </div>
              <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-primary-container rounded-full flex items-center justify-center shadow-xs">
                <span className="material-symbols-outlined text-on-primary text-[9px]" data-weight="fill">
                  check
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="text-xs font-bold text-on-surface truncate">
                {user?.display_name ?? "Account"}
              </h2>
              <p className="text-[10px] text-on-surface-variant truncate">
                Clientol workspace member
              </p>
              <div className="flex items-center gap-1 mt-0.5 text-primary text-[10px] font-bold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[12px]">business</span>
                <span className="truncate">{currentWorkspaceName}</span>
              </div>
            </div>
          </div>

          <div className="flex gap-1.5 pt-1 border-t border-outline-variant/15 text-xs">
            <button
              onClick={() => showToast("Avatar upload window opened")}
              className="flex-1 flex items-center justify-center gap-1 py-1 px-2 bg-surface-container-low hover:bg-surface-container text-on-surface rounded-lg text-[10px] font-semibold transition-colors active:scale-95"
            >
              <span className="material-symbols-outlined text-[13px] text-primary">photo_camera</span>
              <span>Change Photo</span>
            </button>

            <button
              onClick={() => showToast("Avatar removed")}
              className="w-8 h-7 flex items-center justify-center bg-surface-container-low text-on-surface-variant rounded-lg text-[10px] active:scale-95"
              title="Remove"
            >
              <span className="material-symbols-outlined text-[14px]">delete</span>
            </button>
          </div>
        </div>

        {/* Personal Details Section */}
        {(activeTab === "general" || activeTab === "workspace") && (
          <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/25 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 text-xs font-bold text-on-surface">
                <span className="material-symbols-outlined text-primary text-sm">badge</span>
                <span>Personal Details</span>
              </div>
              <span className="text-[10px] font-mono text-outline">ID: {user?.id.slice(0, 8) ?? "—"}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-outline mb-1">
                  First Name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface font-medium outline-hidden focus:bg-white focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-outline mb-1">
                  Last Name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface font-medium outline-hidden focus:bg-white focus:border-primary"
                />
              </div>
            </div>

            {/* Email Field */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-outline">
                  Work Email
                </label>
                <span className="inline-flex items-center gap-0.5 text-primary text-[9px] font-bold bg-surface-container px-1.5 py-0.2 rounded-full">
                  <span className="material-symbols-outlined text-[10px]">lock</span>
                  Clerk verified
                </span>
              </div>
              <div className="h-8 px-2.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/30 flex items-center justify-between text-xs text-on-surface-variant font-medium">
                <span className="truncate">{user?.email ?? ""}</span>
                <span className="material-symbols-outlined text-primary text-sm" data-weight="fill">
                  check_circle
                </span>
              </div>
            </div>
          </div>
        )}

        {(activeTab === "workspace" || activeTab === "general") && (
          <>
            <Link
              href="/settings/senders"
              className="bg-surface-container-lowest rounded-xl p-3 border border-primary/25 shadow-2xs flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Workspace sending accounts
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Manage encrypted SMTP credentials and connectivity tests.
                </p>
              </div>
              <span className="material-symbols-outlined text-primary">
                arrow_forward
              </span>
            </Link>
            <Link
              href="/settings/mailboxes"
              className="bg-surface-container-lowest rounded-xl p-3 border border-secondary/25 shadow-2xs flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Inbound mailbox accounts
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  Manage IMAP connectivity and bounded message retrieval.
                </p>
              </div>
              <span className="material-symbols-outlined text-secondary">
                arrow_forward
              </span>
            </Link>
          </>
        )}

        {/* Workspace Quota */}
        {(activeTab === "workspace" || activeTab === "general") && (
          <div className="bg-surface-container-lowest rounded-xl p-3 border border-outline-variant/25 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1 text-xs font-bold text-on-surface">
                <span className="material-symbols-outlined text-primary text-sm">corporate_fare</span>
                <span>Workspace Quota</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-outline">
                {currentWorkspaceName}
              </span>
            </div>

            <div className="bg-surface-container-low rounded-lg p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-primary">electric_bolt</span>
                  <span className="font-semibold text-on-surface text-[11px]">Daily Quota</span>
                </div>
                <span className="text-[10px] font-mono font-bold text-primary">
                  184 / 250 consumed
                </span>
              </div>
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                <div className="h-full bg-primary-container rounded-full" style={{ width: "73.6%" }} />
              </div>
              <div className="flex justify-between items-center text-outline text-[9px]">
                <span>74% allocated</span>
                <span>Resets in 6h 14m</span>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Sticky Bottom Action Bar */}
        <div className="sticky bottom-14 -mx-3 px-3 py-2 bg-surface/95 backdrop-blur-xl border-t border-outline-variant/20 shadow-lg flex items-center gap-2 z-30">
          <button
            onClick={() => showToast("Changes discarded")}
            className="flex-1 h-8 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-bold transition-colors active:scale-95"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="flex-[2] h-8 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-xs font-bold shadow-xs flex items-center justify-center gap-1 transition-all active:scale-95"
          >
            <span className="material-symbols-outlined text-sm">save</span>
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </DashboardShell>
  );
}
