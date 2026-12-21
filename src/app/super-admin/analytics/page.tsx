"use client";

import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_DASHBOARD_METRICS } from "@/lib/demo/admin-data";

export default function AdminPlatformAnalyticsPage() {
  const { revenue, overview, usage } = ADMIN_DASHBOARD_METRICS;
  return (
    <AdminShell
      title="Platform Analytics"
      subtitle="SaaS Revenue, Retention, Churn & Operational Cost Metrics (Illustrative Demo)"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "MRR", value: `$${revenue.mrrUsd.toLocaleString()}`, sub: "+11.4% MoM (demo)" },
            { label: "ARR", value: `$${revenue.arrUsd.toLocaleString()}`, sub: "Annualised run rate" },
            { label: "Net Retention", value: "104.2%", sub: "Monthly logo churn: 2.1%" },
            { label: "Gross Margin Est.", value: "82.5%", sub: `AI + infra cost: $${usage.aiTokensCostUsd}/mo` },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#64748B] uppercase">{m.label}</p>
              <p className="text-2xl font-bold text-[#111827] mt-1">{m.value}</p>
              <p className="text-xs text-[#64748B] mt-0.5">{m.sub}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 text-xs space-y-2">
          <h2 className="text-sm font-bold text-[#111827]">
            Subscription & Growth Summary (Demo)
          </h2>
          <p className="text-[#64748B]">
            Total registered users: {overview.registeredUsers.toLocaleString()} · Active paid subscriptions: {overview.activeSubscriptions.toLocaleString()} · Trial conversion window: 14 days.
          </p>
        </div>
      </div>
    </AdminShell>
  );
}
