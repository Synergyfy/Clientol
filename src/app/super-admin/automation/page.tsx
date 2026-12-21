"use client";

import AdminShell from "@/components/admin/AdminShell";

export default function AdminAutomationMonitoringPage() {
  return (
    <AdminShell
      title="AI & Automation Monitoring"
      subtitle="Model Availability, Workflow Executions & Cost Estimates (Demo)"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Workflow Runs (30d)", value: "11,450", sub: "Supervised + Assisted" },
            { label: "Failed Jobs (24h)", value: "19", sub: "0.16% failure rate (demo)" },
            { label: "AI Cost Est. (30d)", value: "$642", sub: "Personalisation & planning" },
            { label: "Primary Model Status", value: "Online", sub: "Fallback ready (demo)" },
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
            Recent Failed / Blocked Executions (Simulated)
          </h2>
          <div className="divide-y divide-[#E5E7EB]">
            <div className="py-2.5 flex justify-between">
              <span>ws-adm-03 · Checkpoint paused awaiting human approval</span>
              <span className="text-[#D97706] font-semibold">Needs Review</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>ws-adm-09 · Connector rate-limit retry scheduled</span>
              <span className="text-[#DC2626] font-semibold">Retry Queued</span>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
