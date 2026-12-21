"use client";

import { useMemo, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_AUDIT_LOGS } from "@/lib/demo/admin-data";

export default function AdminSecurityPage() {
  const [category, setCategory] = useState("all");
  const filtered = useMemo(
    () =>
      category === "all"
        ? ADMIN_AUDIT_LOGS
        : ADMIN_AUDIT_LOGS.filter((l) => l.category === category),
    [category]
  );

  return (
    <AdminShell
      title="Security & Audit Logs"
      subtitle="Administrator Actions, Access History & Security Events (Demo)"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 flex items-center gap-3">
          <span className="text-xs font-semibold text-[#64748B]">Filter:</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          >
            <option value="all">All Categories</option>
            <option value="security">Security</option>
            <option value="governance">Governance</option>
            <option value="billing">Billing</option>
          </select>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filtered.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-4 text-[#64748B]">{log.timestamp}</td>
                  <td className="py-3 px-4 font-medium">{log.actor}</td>
                  <td className="py-3 px-4 uppercase text-[10px] font-bold text-[#4F46E5]">
                    {log.category}
                  </td>
                  <td className="py-3 px-4">{log.action}</td>
                  <td className="py-3 px-4 text-[#64748B]">{log.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
