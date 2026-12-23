import { Suspense } from "react";

import PlatformAnalytics from "@/components/admin/PlatformAnalytics";

export default function AdminPlatformAnalyticsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading platform analytics…
        </div>
      }
    >
      <PlatformAnalytics />
    </Suspense>
  );
}
