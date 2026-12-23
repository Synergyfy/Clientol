import { Suspense } from "react";

import WorkspaceManagement from "@/components/admin/WorkspaceManagement";

export default function AdminWorkspacesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading workspace management…
        </div>
      }
    >
      <WorkspaceManagement />
    </Suspense>
  );
}
