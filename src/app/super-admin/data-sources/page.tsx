"use client";

import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_DATA_SOURCES } from "@/lib/demo/admin-data";

export default function AdminDataSourcesPage() {
  return (
    <AdminShell
      title="Platform Intelligence"
      subtitle="Registered Prospect Data Sources, Connector Health & Governance (Demo)"
    >
      <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
              <th className="py-3 px-4">Data Source</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Freshness</th>
              <th className="py-3 px-4">Enrichments (24h)</th>
              <th className="py-3 px-4">Governance / Licence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {ADMIN_DATA_SOURCES.map((src) => (
              <tr key={src.id} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-semibold">{src.name}</td>
                <td className="py-3 px-4 text-[#64748B]">{src.category}</td>
                <td className="py-3 px-4">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      src.status === "healthy"
                        ? "bg-emerald-50 text-[#16A34A]"
                        : "bg-amber-50 text-[#D97706]"
                    }`}
                  >
                    {src.status}
                  </span>
                </td>
                <td className="py-3 px-4">{src.freshness}</td>
                <td className="py-3 px-4">{src.enrichments24h.toLocaleString()}</td>
                <td className="py-3 px-4 text-[#64748B]">{src.governance}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
