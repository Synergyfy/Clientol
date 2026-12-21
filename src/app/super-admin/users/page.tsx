"use client";

import { useMemo, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_INITIAL_USERS, type AdminUserRecord } from "@/lib/demo/admin-data";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRecord[]>(ADMIN_INITIAL_USERS);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (planFilter !== "all" && u.plan !== planFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.company.toLowerCase().includes(q)
      );
    });
  }, [planFilter, search, statusFilter, users]);

  const toggleSuspend = (id: string) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === id
          ? { ...u, status: u.status === "suspended" ? "active" : "suspended" }
          : u
      )
    );
  };

  return (
    <AdminShell
      title="User Management"
      subtitle="Registered Customers, Subscription Status & Account Controls (Demo)"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 flex flex-wrap gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user name, email, or company..."
            className="flex-1 min-w-[220px] h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="trial">Trial</option>
            <option value="suspended">Suspended</option>
          </select>
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          >
            <option value="all">All Plans</option>
            <option value="Starter">Starter</option>
            <option value="Growth">Growth</option>
            <option value="Scale">Scale</option>
            <option value="Trial">Trial</option>
          </select>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Workspace</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Credits Used</th>
                <th className="py-3 px-4">Registered</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Demo Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filtered.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#111827]">{user.name}</p>
                    <p className="text-[11px] text-[#64748B]">{user.email}</p>
                  </td>
                  <td className="py-3 px-4 text-[#111827]">{user.company}</td>
                  <td className="py-3 px-4 font-medium">{user.plan}</td>
                  <td className="py-3 px-4">{user.creditsUsed.toLocaleString()}</td>
                  <td className="py-3 px-4 text-[#64748B]">{user.registeredAt}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        user.status === "active"
                          ? "bg-emerald-50 text-[#16A34A]"
                          : user.status === "trial"
                          ? "bg-indigo-50 text-[#4F46E5]"
                          : "bg-red-50 text-[#DC2626]"
                      }`}
                    >
                      {user.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSuspend(user.id)}
                      className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] hover:bg-slate-100 font-semibold text-[11px] cursor-pointer"
                    >
                      {user.status === "suspended" ? "Reactivate" : "Suspend"}
                    </button>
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
