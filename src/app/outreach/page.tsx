import { Suspense } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import OutreachWorkspace from "@/components/outreach/OutreachWorkspace";

function OutreachFallback() {
  return (
    <DashboardShell
      title="Outreach"
      subtitle="Prepare campaigns and launch when ready"
    >
      <div className="space-y-3">
        <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    </DashboardShell>
  );
}

export default function OutreachPage() {
  return (
    <Suspense fallback={<OutreachFallback />}>
      <OutreachWorkspace />
    </Suspense>
  );
}
