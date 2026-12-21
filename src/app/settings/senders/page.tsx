"use client";

import DashboardShell from "@/components/dashboard/DashboardShell";
import SenderAccountsManager from "@/components/settings/SenderAccountsManager";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

export default function SenderAccountsPage() {
  const { workspace, isLoading } = useWorkspace();

  if (!workspace && isLoading) {
    return (
      <DashboardShell
        title="Sender accounts"
        subtitle="SMTP connectivity and secure credential references"
      >
        <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
            progress_activity
          </span>
          <p className="mt-2 text-xs text-on-surface-variant">Loading workspace…</p>
        </div>
      </DashboardShell>
    );
  }

  if (!workspace) {
    return (
      <DashboardShell
        title="Sender accounts"
        subtitle="SMTP connectivity and secure credential references"
      >
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before managing sender accounts.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Sender accounts"
      subtitle="Workspace SMTP configuration, credentials and connectivity tests"
    >
      <div className="space-y-5">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
          <h1 className="text-lg font-extrabold tracking-tight text-on-surface">
            {workspace.name}
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-on-surface-variant">
            Sender accounts are workspace-scoped. Credentials are encrypted at
            rest and are never returned by the API. A connection test verifies
            SMTP reachability and authentication only; it does not send email or
            verify ownership of the From address.
          </p>
        </section>
        <SenderAccountsManager />
      </div>
    </DashboardShell>
  );
}
