import { Suspense } from "react";

import PlatformOutreach from "@/components/admin/PlatformOutreach";

export default function AdminOutreachMonitoringPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading outreach &amp; delivery monitoring…
        </div>
      }
    >
      <PlatformOutreach />
    </Suspense>
  );
}
