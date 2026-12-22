import { Suspense } from "react";

import UserManagement from "@/components/admin/UserManagement";

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading user management…
        </div>
      }
    >
      <UserManagement />
    </Suspense>
  );
}
