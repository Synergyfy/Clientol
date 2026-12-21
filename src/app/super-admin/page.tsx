"use client";

import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";
import { ADMIN_DASHBOARD_METRICS } from "@/lib/demo/admin-data";

export default function AdminDashboardPage() {
  const { overview, revenue, usage, systemHealth, recentActivity, alerts } =
    ADMIN_DASHBOARD_METRICS;

  return (
    <AdminShell
      title="Admin Dashboard"
      subtitle="Clientol SaaS Operations, Revenue, Usage & System Health (Illustrative Demo)"
    >
      <div className="space-y-6">
        {/* Top 4 Executive SaaS KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: "Registered Users",
              value: overview.registeredUsers.toLocaleString(),
              sub: `${overview.activeUsers.toLocaleString()} active · +${overview.newRegistrations30d} (30d)`,
              href: "/super-admin/users",
            },
            {
              label: "Monthly Recurring Revenue",
              value: `$${revenue.mrrUsd.toLocaleString()}`,
              sub: `$${revenue.arrUsd.toLocaleString()} ARR · ${revenue.failedPayments} failed payments`,
              href: "/super-admin/subscriptions",
            },
            {
              label: "Platform Availability",
              value: "96.8%",
              sub: "Illustrative demo SLA metric",
              href: "/super-admin/outreach",
            },
            {
              label: "Credits Consumed",
              value: usage.creditsConsumed.toLocaleString(),
              sub: `${usage.automationRuns30d.toLocaleString()} automation runs (30d)`,
              href: "/super-admin/usage",
            },
          ].map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-2xl border border-[#E5E7EB] bg-white p-5 hover:border-[#4F46E5]/40 transition-colors block"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  {card.label}
                </p>
                <span className="text-[10px] font-medium text-[#7C3AED] bg-purple-50 px-2 py-0.5 rounded-full">
                  Demo
                </span>
              </div>
              <p className="text-2xl font-bold text-[#111827] mt-1.5">
                {card.value}
              </p>
              <p className="text-xs text-[#64748B] mt-1">{card.sub}</p>
            </Link>
          ))}
        </div>

        {/* Platform Overview + Revenue Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#111827]">
              Platform Overview (Illustrative Demo)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">Active Subscriptions</p>
                <p className="text-lg font-bold text-[#111827] mt-0.5">
                  {overview.activeSubscriptions.toLocaleString()}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">Trial Accounts</p>
                <p className="text-lg font-bold text-[#111827] mt-0.5">
                  {overview.trialAccounts}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">Suspended Accounts</p>
                <p className="text-lg font-bold text-[#DC2626] mt-0.5">
                  {overview.suspendedAccounts}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">Total Workspaces</p>
                <p className="text-lg font-bold text-[#111827] mt-0.5">
                  {overview.totalWorkspaces.toLocaleString()}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">Renewals (7d)</p>
                <p className="text-lg font-bold text-[#111827] mt-0.5">
                  {revenue.upcomingRenewals7d}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E5E7EB]">
                <p className="text-[#64748B]">AI Cost Est. (30d)</p>
                <p className="text-lg font-bold text-[#111827] mt-0.5">
                  ${usage.aiTokensCostUsd}
                </p>
              </div>
            </div>
          </div>

          {/* Operational Alerts */}
          <div className="lg:col-span-6 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#111827]">
                Operational Alerts
              </h2>
              <Link
                href="/super-admin/security"
                className="text-xs font-semibold text-[#4F46E5] hover:underline"
              >
                Audit Logs
              </Link>
            </div>
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`rounded-xl p-3 border text-xs ${
                    alert.severity === "high"
                      ? "bg-red-50 border-red-200 text-red-950"
                      : "bg-amber-50 border-amber-200 text-amber-950"
                  }`}
                >
                  <p className="font-semibold">{alert.title}</p>
                  <p className="text-[11px] opacity-85 mt-0.5">
                    {alert.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* System Health + Customer Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#111827]">
              System Health (Demo Status)
            </h2>
            <div className="divide-y divide-[#E5E7EB]">
              {systemHealth.map((item) => (
                <div
                  key={item.name}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#111827]">{item.name}</p>
                    <p className="text-[11px] text-[#64748B]">{item.detail}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                      item.status === "Operational"
                        ? "bg-emerald-50 text-[#16A34A]"
                        : item.status === "Degraded Watch"
                        ? "bg-amber-50 text-[#D97706]"
                        : "bg-slate-100 text-[#64748B]"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#111827]">
              Recent Customer Activity
            </h2>
            <ul className="space-y-2.5">
              {recentActivity.map((act) => (
                <li
                  key={act.id}
                  className="rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] p-3 text-xs flex items-start justify-between gap-2"
                >
                  <span className="text-[#111827]">{act.text}</span>
                  <span className="text-[11px] text-[#64748B] shrink-0">
                    {act.time}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
