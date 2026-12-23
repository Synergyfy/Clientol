import { Suspense } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import ContactIntelligence from "@/components/intelligence/ContactIntelligence";

function ContactIntelligenceFallback() {
  return (
    <DashboardShell
      title="Prospect Review"
      subtitle="Review prospect intelligence and manage saved contacts"
    >
      <div className="space-y-3">
        <div className="h-14 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
        <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
      </div>
    </DashboardShell>
  );
}

export default function ContactIntelligencePage() {
  return (
    <Suspense fallback={<ContactIntelligenceFallback />}>
      <ContactIntelligence />
    </Suspense>
  );
}
