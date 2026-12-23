import { Suspense } from "react";

import SecurityAuditLogs from "@/components/admin/SecurityAuditLogs";

export default function AdminSecurityPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading security &amp; audit logs…
        </div>
      }
    >
      <SecurityAuditLogs />
    </Suspense>
  );
}
