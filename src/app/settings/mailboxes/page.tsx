"use client";

import DashboardShell from "@/components/dashboard/DashboardShell";
import MailboxAccountsManager from "@/components/settings/MailboxAccountsManager";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

export default function MailboxAccountsPage() {
  const { workspace, isLoading } = useWorkspace();

  if (!workspace && isLoading) {
    return (
      <DashboardShell
        title="Inbound mailboxes"
        subtitle="IMAP connectivity and bounded message retrieval"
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
        title="Inbound mailboxes"
        subtitle="IMAP connectivity and bounded message retrieval"
      >
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before managing inbound mailboxes.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Inbound mailboxes"
      subtitle="Read-only IMAP connectivity, retrieval and inbound message snapshots"
    >
      <div className="space-y-5">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
          <h1 className="text-lg font-extrabold tracking-tight text-on-surface">
            {workspace.name}
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-on-surface-variant">
            IMAP credentials are encrypted at rest and never returned. Connection
            tests select the mailbox read-only. Retrieval is explicit, bounded and
            does not mark messages as read, delete them or download attachments.
          </p>
        </section>
        <MailboxAccountsManager />
      </div>
    </DashboardShell>
  );
}
