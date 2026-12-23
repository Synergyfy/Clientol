import { Suspense } from "react";

import SubscriptionManagement from "@/components/admin/SubscriptionManagement";

export default function AdminSubscriptionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
          Loading subscription management…
        </div>
      }
    >
      <SubscriptionManagement />
    </Suspense>
  );
}
