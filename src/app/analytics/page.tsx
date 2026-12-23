import AnalyticsWorkspace from "@/components/analytics/AnalyticsWorkspace";
import DashboardShell from "@/components/dashboard/DashboardShell";

export default function AnalyticsPage() {
  return (
    <DashboardShell
      title="Analytics"
      subtitle="Acquisition performance from recorded workspace activity"
    >
      <AnalyticsWorkspace />
    </DashboardShell>
  );
}
