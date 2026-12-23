import { Suspense } from "react";

import BusinessDataLibrary from "@/components/admin/BusinessDataLibrary";

export default function AdminBusinessDataLibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading Business Data Library...
        </div>
      }
    >
      <BusinessDataLibrary />
    </Suspense>
  );
}
