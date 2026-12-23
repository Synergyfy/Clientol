import DashboardShell from "@/components/dashboard/DashboardShell";
import ManagedEmailStatus from "@/components/settings/ManagedEmailStatus";

export default function SenderAccountsPage() {
  return (
    <DashboardShell
      title="Sending"
      subtitle="Clientol manages email sending for approved campaigns"
    >
      <ManagedEmailStatus section="sending" />
    </DashboardShell>
  );
}
