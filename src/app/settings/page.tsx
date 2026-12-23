import DashboardShell from "@/components/dashboard/DashboardShell";
import SettingsWorkspace from "@/components/settings/SettingsWorkspace";

export default function SettingsPage() {
  return (
    <DashboardShell
      title="Settings"
      subtitle="Account, subscription and connected services"
    >
      <SettingsWorkspace />
    </DashboardShell>
  );
}
