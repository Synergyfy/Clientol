import { Suspense } from "react";

import BusinessSetup from "@/components/business/BusinessSetup";
import DashboardShell from "@/components/dashboard/DashboardShell";

function BusinessSetupFallback() {
  return (
    <DashboardShell title="Business Setup" subtitle="Profile, services and ICP">
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
        <span className="material-symbols-outlined text-2xl text-primary animate-spin inline-block">
          progress_activity
        </span>
        <p className="text-xs text-on-surface-variant mt-2">Loading business setup…</p>
      </div>
    </DashboardShell>
  );
}

export default function BusinessSetupPage() {
  return (
    <Suspense fallback={<BusinessSetupFallback />}>
      <BusinessSetup />
    </Suspense>
  );
}
