"use client";

import { useMemo, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_WORKSPACES } from "@/lib/demo/admin-data";

export default function AdminWorkspacesPage() {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ADMIN_WORKSPACES;
    return ADMIN_WORKSPACES.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.ownerName.toLowerCase().includes(q) ||
        w.ownerEmail.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <AdminShell
      title="Workspace Management"
      subtitle="Customer Workspaces, Ownership, Business Profiles & Plan Association (Demo)"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workspace name or owner..."
            className="w-full max-w-md h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
                <th className="py-3 px-4">Workspace</th>
                <th className="py-3 px-4">Owner</th>
                <th className="py-3 px-4">Business Type</th>
                <th className="py-3 px-4">Members</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filtered.map((ws) => (
                <tr key={ws.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-[#111827]">
                    {ws.name} ({ws.country})
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium">{ws.ownerName}</p>
                    <p className="text-[11px] text-[#64748B]">{ws.ownerEmail}</p>
                  </td>
                  <td className="py-3 px-4 text-[#64748B]">{ws.businessType}</td>
                  <td className="py-3 px-4">{ws.membersCount}</td>
                  <td className="py-3 px-4 font-medium">{ws.plan}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        ws.status === "active"
                          ? "bg-emerald-50 text-[#16A34A]"
                          : "bg-amber-50 text-[#D97706]"
                      }`}
                    >
                      {ws.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
