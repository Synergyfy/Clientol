import { Suspense } from "react";

import PlatformIntelligence from "@/components/admin/PlatformIntelligence";

export default function AdminDataSourcesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading platform intelligence…
        </div>
      }
    >
      <PlatformIntelligence />
    </Suspense>
  );
}
