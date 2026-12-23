import { Suspense } from "react";

import AutomationMonitoring from "@/components/admin/AutomationMonitoring";

export default function AdminAutomationMonitoringPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading AI &amp; automation monitoring…
        </div>
      }
    >
      <AutomationMonitoring />
    </Suspense>
  );
}
