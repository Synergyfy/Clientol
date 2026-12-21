"use client";

import AdminShell from "@/components/admin/AdminShell";

export default function AdminOutreachMonitoringPage() {
  return (
    <AdminShell
      title="Outreach & Delivery Monitoring"
      subtitle="Platform-Wide Email Infrastructure, Bounce & Suppression Monitoring (Demo)"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Emails Sent (30d)", value: "94,100", sub: "Across all workspaces (demo)" },
            { label: "Avg. Bounce Rate", value: "1.4%", sub: "Threshold: 2.5%" },
            { label: "Spam Complaints", value: "0.02%", sub: "Within compliance limit" },
            { label: "Global Suppressions", value: "1,284", sub: "Opt-outs & hard bounces" },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <p className="text-[11px] font-semibold text-[#64748B] uppercase">{m.label}</p>
              <p className="text-2xl font-bold text-[#111827] mt-1">{m.value}</p>
              <p className="text-xs text-[#64748B] mt-0.5">{m.sub}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-[#111827]">
            Sender Infrastructure Health
          </h2>
          <p className="text-[#64748B]">
            Platform monitoring tracks aggregate SMTP acceptance, bounce rates, and suppression compliance without exposing individual customer campaign copy.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {[
              { pool: "EU-West Relay Pool", status: "Healthy", bounce: "1.1%" },
              { pool: "US-East Relay Pool", status: "Healthy", bounce: "1.3%" },
              { pool: "Warmup Watch Pool", status: "Watch", bounce: "2.3%" },
            ].map((p) => (
              <div key={p.pool} className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <div className="flex justify-between font-semibold">
                  <span>{p.pool}</span>
                  <span className={p.status === "Healthy" ? "text-[#16A34A]" : "text-[#D97706]"}>
                    {p.status}
                  </span>
                </div>
                <p className="text-[#64748B] mt-1">Bounce rate: {p.bounce}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
