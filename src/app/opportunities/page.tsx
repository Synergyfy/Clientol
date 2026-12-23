import { Suspense } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import OpportunitiesManager from "@/components/opportunities/OpportunitiesManager";

function OpportunitiesFallback() {
  return (
    <DashboardShell
      title="Opportunities"
      subtitle="Qualified opportunities and recorded outcomes"
    >
      <div className="space-y-3">
        <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-56 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    </DashboardShell>
  );
}

export default function OpportunitiesPage() {
  return (
    <Suspense fallback={<OpportunitiesFallback />}>
      <DashboardShell
        title="Opportunities"
        subtitle="Qualified opportunities and recorded outcomes"
      >
        <OpportunitiesManager />
      </DashboardShell>
    </Suspense>
  );
}
