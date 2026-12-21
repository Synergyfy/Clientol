"use client";

import DashboardShell from "@/components/dashboard/DashboardShell";
import OpportunitiesManager from "@/components/opportunities/OpportunitiesManager";

export default function OpportunitiesPage() {
  return (
    <DashboardShell
      title="Opportunities"
      subtitle="Qualified Opportunities & Outcomes"
    >
      <OpportunitiesManager />
    </DashboardShell>
  );
}
