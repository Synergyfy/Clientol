import DashboardShell from "@/components/dashboard/DashboardShell";
import ManagedEmailStatus from "@/components/settings/ManagedEmailStatus";

export default function MailboxAccountsPage() {
  return (
    <DashboardShell
      title="Reply inbox"
      subtitle="Clientol routes campaign replies to Messages"
    >
      <ManagedEmailStatus section="inbox" />
    </DashboardShell>
  );
}
