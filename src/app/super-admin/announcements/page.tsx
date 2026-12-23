import { Suspense } from "react";

import AnnouncementManagement from "@/components/admin/AnnouncementManagement";

export default function AdminAnnouncementsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading announcements &amp; notifications…
        </div>
      }
    >
      <AnnouncementManagement />
    </Suspense>
  );
}
