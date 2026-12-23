import { Suspense } from "react";

import SupportManagement from "@/components/admin/SupportManagement";

export default function AdminSupportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading support &amp; customer requests…
        </div>
      }
    >
      <SupportManagement />
    </Suspense>
  );
}
