import { Suspense } from "react";

import AdminAccountAccess from "@/components/admin/AdminAccountAccess";

export default function AdminAccountPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading admin account &amp; access…
        </div>
      }
    >
      <AdminAccountAccess />
    </Suspense>
  );
}
