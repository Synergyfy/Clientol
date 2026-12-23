import { Suspense } from "react";

import ConversationsManager from "@/components/conversations/ConversationsManager";
import DashboardShell from "@/components/dashboard/DashboardShell";

export const instant = false;

function ConversationDetailFallback() {
  return (
    <div
      className="space-y-3"
      aria-label="Loading conversation"
    >
      <div className="h-20 animate-pulse rounded-2xl bg-surface-container-low" />
      <div className="h-36 animate-pulse rounded-2xl bg-surface-container-low" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface-container-low" />
    </div>
  );
}

async function ConversationDetail({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return <ConversationsManager focusConversationId={conversationId} />;
}

export default function ConversationDetailPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  return (
    <DashboardShell
      title="Conversation"
      subtitle="Evidence-based reply review and association"
    >
      <Suspense fallback={<ConversationDetailFallback />}>
        <ConversationDetail params={params} />
      </Suspense>
    </DashboardShell>
  );
}
