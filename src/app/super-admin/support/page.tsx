"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  ADMIN_SUPPORT_TICKETS,
  type AdminSupportTicket,
} from "@/lib/demo/admin-data";

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>(
    ADMIN_SUPPORT_TICKETS
  );

  const cycleStatus = (id: string) => {
    setTickets((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next: AdminSupportTicket["status"] =
          t.status === "open"
            ? "in_progress"
            : t.status === "in_progress"
            ? "resolved"
            : "open";
        return { ...t, status: next };
      })
    );
  };

  return (
    <AdminShell
      title="Support & Customer Requests"
      subtitle="Customer Enquiries, Priority Queue & Resolution (Demo)"
    >
      <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
              <th className="py-3 px-4">Ticket</th>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">Subject</th>
              <th className="py-3 px-4">Priority</th>
              <th className="py-3 px-4">Assignee</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Demo Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {tickets.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-mono font-semibold">{t.id}</td>
                <td className="py-3 px-4">
                  <p className="font-semibold">{t.customerName}</p>
                  <p className="text-[11px] text-[#64748B]">{t.workspaceName}</p>
                </td>
                <td className="py-3 px-4">{t.subject}</td>
                <td className="py-3 px-4 capitalize font-medium">{t.priority}</td>
                <td className="py-3 px-4 text-[#64748B]">{t.assignee}</td>
                <td className="py-3 px-4">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[#111827] text-[11px] font-semibold">
                    {t.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => cycleStatus(t.id)}
                    className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                  >
                    Advance Status
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
