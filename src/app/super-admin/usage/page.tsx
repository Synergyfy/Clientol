import { Suspense } from "react";

import UsageManagement from "@/components/admin/UsageManagement";

export default function AdminUsagePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading credit &amp; usage management…
        </div>
      }
    >
      <UsageManagement />
    </Suspense>
  );
}
