"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  ADMIN_CREDITS,
  type AdminCreditLedgerItem,
} from "@/lib/demo/admin-data";

export default function AdminUsagePage() {
  const [ledger, setLedger] = useState<AdminCreditLedgerItem[]>(ADMIN_CREDITS);

  const adjustCredits = (id: string, delta: number) => {
    setLedger((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, balance: Math.max(0, item.balance + delta) }
          : item
      )
    );
  };

  return (
    <AdminShell
      title="Credit & Usage Management"
      subtitle="Customer Credit Balances, Consumption & Demo Adjustments"
    >
      <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
              <th className="py-3 px-4">Workspace</th>
              <th className="py-3 px-4">Remaining Balance</th>
              <th className="py-3 px-4">Consumed (30d)</th>
              <th className="py-3 px-4">Monthly Limit</th>
              <th className="py-3 px-4">Anomaly</th>
              <th className="py-3 px-4 text-right">Demo Adjustment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB]">
            {ledger.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50">
                <td className="py-3 px-4 font-semibold">{row.workspaceName}</td>
                <td className="py-3 px-4 font-bold text-[#4F46E5]">
                  {row.balance.toLocaleString()}
                </td>
                <td className="py-3 px-4">{row.consumed30d.toLocaleString()}</td>
                <td className="py-3 px-4">{row.monthlyLimit.toLocaleString()}</td>
                <td className="py-3 px-4">
                  {row.anomalyFlag ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-[#D97706] text-[11px] font-semibold">
                      Spike Detected
                    </span>
                  ) : (
                    <span className="text-[#64748B]">Normal</span>
                  )}
                </td>
                <td className="py-3 px-4 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => adjustCredits(row.id, 500)}
                    className="px-2.5 py-1 rounded-lg bg-[#4F46E5] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    +500 Credits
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
