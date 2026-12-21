"use client";

import { useMemo } from "react";

import ConversationsManager from "@/components/conversations/ConversationsManager";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { canReadConversations } from "@/lib/permissions";

export default function ConversationsPage() {
  const { workspace } = useWorkspace();
  const allowed = useMemo(
    () => canReadConversations(workspace?.role),
    [workspace?.role]
  );

  return (
    <DashboardShell
      title="Conversations"
      subtitle="Evidence-based reply association and human review"
    >
      {!allowed ? (
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Your role does not include conversation access. Ask a workspace Owner
          or Admin.
        </div>
      ) : (
        <ConversationsManager />
      )}
    </DashboardShell>
  );
}
