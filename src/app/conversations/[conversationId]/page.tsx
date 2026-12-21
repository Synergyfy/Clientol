import ConversationsManager from "@/components/conversations/ConversationsManager";
import DashboardShell from "@/components/dashboard/DashboardShell";

export default async function ConversationDetailPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = await params;
  return (
    <DashboardShell
      title="Conversation"
      subtitle="Evidence-based reply association and human review"
    >
      <ConversationsManager focusConversationId={conversationId} />
    </DashboardShell>
  );
}
