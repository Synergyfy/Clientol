import { Suspense } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import LeadManagement from "@/components/leads/LeadManagement";

function LeadManagementFallback() {
  return (
    <DashboardShell
      title="Leads"
      subtitle="Review, qualify and manage your saved leads"
    >
      <div className="space-y-3">
        <div className="h-28 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    </DashboardShell>
  );
}

export default function LeadManagementPage() {
  return (
    <Suspense fallback={<LeadManagementFallback />}>
      <LeadManagement />
    </Suspense>
  );
}
