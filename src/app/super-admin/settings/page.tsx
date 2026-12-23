import { Suspense } from "react";

import PlatformSettings from "@/components/admin/PlatformSettings";

export default function AdminPlatformSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading platform settings…
        </div>
      }
    >
      <PlatformSettings />
    </Suspense>
  );
}
