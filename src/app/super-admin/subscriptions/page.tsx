"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  ADMIN_SUBSCRIPTIONS,
  type AdminSubscriptionRecord,
} from "@/lib/demo/admin-data";

export default function AdminSubscriptionsPage() {
  const [subs, setSubs] =
    useState<AdminSubscriptionRecord[]>(ADMIN_SUBSCRIPTIONS);

  const handleAction = (
    id: string,
    nextStatus: AdminSubscriptionRecord["status"]
  ) => {
    setSubs((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: nextStatus } : s))
    );
  };

  return (
    <AdminShell
      title="Subscription & Billing Management"
      subtitle="Plans, Active Subscriptions, Renewals & Payment Records (Demo)"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { name: "Starter Plan", price: "$49/mo", credits: "500 credits/mo" },
            { name: "Growth Plan", price: "$149/mo", credits: "2,500 credits/mo" },
            { name: "Scale Plan", price: "$399/mo", credits: "10,000 credits/mo" },
          ].map((plan) => (
            <div
              key={plan.name}
              className="rounded-2xl border border-[#E5E7EB] bg-white p-4"
            >
              <p className="text-sm font-bold text-[#111827]">{plan.name}</p>
              <p className="text-xl font-bold text-[#4F46E5] mt-1">
                {plan.price}
              </p>
              <p className="text-xs text-[#64748B] mt-0.5">{plan.credits}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
                <th className="py-3 px-4">Workspace</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">MRR</th>
                <th className="py-3 px-4">Next Renewal</th>
                <th className="py-3 px-4">Last Payment</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Demo Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {subs.map((sub) => (
                <tr key={sub.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold">
                    {sub.workspaceName}
                  </td>
                  <td className="py-3 px-4">{sub.plan}</td>
                  <td className="py-3 px-4">${sub.mrrUsd}</td>
                  <td className="py-3 px-4 text-[#64748B]">
                    {sub.nextRenewal}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        sub.lastPaymentStatus === "paid"
                          ? "bg-emerald-50 text-[#16A34A]"
                          : "bg-red-50 text-[#DC2626]"
                      }`}
                    >
                      {sub.lastPaymentStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-medium">{sub.status}</td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(
                          sub.id,
                          sub.status === "cancelled" ? "active" : "cancelled"
                        )
                      }
                      className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                    >
                      {sub.status === "cancelled" ? "Restore" : "Cancel"}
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
