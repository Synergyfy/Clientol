import { Suspense } from "react";

import AutomationWorkspace from "@/components/automation/AutomationWorkspace";
import DashboardShell from "@/components/dashboard/DashboardShell";

function AutomationFallback() {
  return (
    <DashboardShell
      title="Automation Studio"
      subtitle="Guided workflow automation and campaign follow-ups"
    >
      <div className="space-y-3">
        <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    </DashboardShell>
  );
}

export default function AutomationStudioPage() {
  return (
    <Suspense fallback={<AutomationFallback />}>
      <DashboardShell
        title="Automation Studio"
        subtitle="Guided workflow automation and campaign follow-ups"
      >
        <AutomationWorkspace />
      </DashboardShell>
    </Suspense>
  );
}
