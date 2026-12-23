"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminBarList,
  AdminLineChart,
  AdminStatusPill,
  adminSelectClass,
} from "@/components/admin/AdminUI";
import { useDemoStore, refreshDemoStore } from "@/lib/demo/demo-api";
import {
  DASHBOARD_RANGE_OPTIONS,
  computeDashboardMetrics,
  getDashboardRange,
  type DashboardRangeKey,
} from "@/lib/demo/platform-admin-metrics";
import {
  PLATFORM_USAGE_LABELS,
  type PlatformAdminAlert,
  type PlatformUsageMetric,
} from "@/lib/demo/platform-admin-data";

const currency = (value: number) => `$${value.toLocaleString("en-US")}`;
const number = (value: number) => value.toLocaleString("en-US");

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MetricCard({
  label,
  value,
  sub,
  href,
  trend,
  tone = "indigo",
}: {
  label: string;
  value: string;
  sub: string;
  href: string;
  trend?: number;
  tone?: "green" | "amber" | "red" | "indigo" | "slate";
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-[#E5E7EB] bg-white p-4 transition-all hover:border-[#4F46E5]/40 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">{label}</p>
        <AdminStatusPill tone={tone}>Demo</AdminStatusPill>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-[#111827]">{value}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-[#64748B]">{sub}</p>
        {typeof trend === "number" ? (
          <span
            className={`shrink-0 text-[10px] font-bold ${
              trend >= 0 ? "text-[#15803D]" : "text-[#B91C1C]"
            }`}
          >
            {trend >= 0 ? "+" : ""}
            {trend}% vs prior
          </span>
        ) : null}
      </div>
      <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-[#4F46E5] opacity-0 transition-opacity group-hover:opacity-100">
        Open records <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}

function AlertRow({ alert }: { alert: PlatformAdminAlert }) {
  const tone =
    alert.severity === "critical" || alert.severity === "high"
      ? "red"
      : alert.severity === "medium"
        ? "amber"
        : "slate";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC]/70 p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold text-[#111827]">{alert.title}</p>
          <AdminStatusPill tone={tone}>{alert.severity}</AdminStatusPill>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#64748B]">{alert.description}</p>
        <p className="mt-1 text-[10px] text-[#94A3B8]">
          {alert.resource} · {formatDateTime(alert.timestamp)}
        </p>
      </div>
      <Link
        href={alert.href}
        className="shrink-0 self-start rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
      >
        Investigate
      </Link>
    </div>
  );
}

const FALLBACK_NOW = new Date("2026-12-22T12:00:00.000Z");
let clientNow: Date | null = null;

function subscribeClientNow(onStoreChange: () => void): () => void {
  const timer = window.setTimeout(onStoreChange, 0);
  return () => window.clearTimeout(timer);
}

function getClientNow(): Date {
  if (!clientNow) clientNow = new Date();
  return clientNow;
}

function getServerNow(): Date {
  return FALLBACK_NOW;
}

export default function AdminDashboardPage() {
  const store = useDemoStore();
  const [rangeKey, setRangeKey] = useState<DashboardRangeKey>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const now = useSyncExternalStore(
    subscribeClientNow,
    getClientNow,
    getServerNow
  );
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [query, setQuery] = useState("");

  const range = useMemo(
    () => getDashboardRange(rangeKey, customFrom, customTo, now),
    [customFrom, customTo, now, rangeKey]
  );
  const metrics = useMemo(
    () => computeDashboardMetrics(store.platformAdmin, range),
    [range, store.platformAdmin]
  );

  const recentActivity = useMemo(() => {
    const activity = store.platformAdmin.users.flatMap((user) => [
      ...user.activity.map((item) => ({ ...item, user: user.name })),
      ...user.auditEvents.map((event) => ({
        id: event.id,
        timestamp: event.timestamp,
        description: `Admin action: ${event.status}`,
        resource: user.name,
        status: event.actor,
        href: `/super-admin/users?user=${user.id}`,
        user: "Admin audit",
      })),
    ]);
    return activity.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 8);
  }, [store.platformAdmin.users]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const users = store.platformAdmin.users
      .filter(
        (user) =>
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q) ||
          user.id.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .map((user) => ({
        id: user.id,
        kind: "User",
        label: user.name,
        detail: user.email,
        href: `/super-admin/users?user=${user.id}`,
      }));
    const workspaces = store.platformAdmin.users
      .filter(
        (user) =>
          user.business.name.toLowerCase().includes(q) ||
          user.workspaceId.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((user) => ({
        id: user.workspaceId,
        kind: "Workspace",
        label: user.business.name,
        detail: user.email,
        href: `/super-admin/workspaces?workspace=${user.workspaceId}`,
      }));
    const subscriptions = store.platformAdmin.users
      .filter(
        (user) =>
          user.business.name.toLowerCase().includes(q) ||
          user.subscriptionId.toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((user) => ({
        id: user.subscriptionId,
        kind: "Subscription",
        label: user.business.name,
        detail: `${user.subscriptionPlan} · ${user.subscriptionStatus}`,
        href: `/super-admin/subscriptions?subscription=${user.subscriptionId}`,
      }));
    return [...users, ...workspaces, ...subscriptions].slice(0, 8);
  }, [query, store.platformAdmin.users]);

  const handleRefresh = () => {
    refreshDemoStore();
    setRefreshedAt(new Date());
  };

  const usageItems = (Object.keys(PLATFORM_USAGE_LABELS) as PlatformUsageMetric[]).map(
    (metric) => ({
      label: PLATFORM_USAGE_LABELS[metric],
      value: metrics.usage[metric],
      display: number(metrics.usage[metric]),
    })
  );
  usageItems.push({
    label: "Credit consumption",
    value: metrics.creditsConsumed,
    display: number(metrics.creditsConsumed),
  });

  const systemHealth = [
    { name: "API status", status: "Demo/simulated", detail: "No live API probe in demo mode", tone: "indigo" as const },
    { name: "Database status", status: "Not connected", detail: "Frontend-only session state", tone: "slate" as const },
    { name: "Background worker status", status: "Demo/simulated", detail: "Queue state is illustrative", tone: "indigo" as const },
    { name: "Email infrastructure status", status: "Degraded", detail: "Simulated warmup warning on one sender pool", tone: "amber" as const },
    { name: "External data connector status", status: "Demo/simulated", detail: "Registry freshness is illustrative", tone: "indigo" as const },
    { name: "AI provider status", status: "Demo/simulated", detail: "No external inference call from this page", tone: "indigo" as const },
  ];

  return (
    <AdminShell
      title="Platform Overview"
      subtitle="Monitor and manage the Clientol platform."
    >
      <div className="space-y-6">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">Platform Overview</h1>
                <AdminStatusPill tone="indigo">Frontend demo data</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                {now.toLocaleDateString("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
                {" · "}
                {range.label}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Figures are simulated from {store.platformAdmin.users.length} coherent demo user records and are not actual platform revenue.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search users, workspaces, subscriptions"
                  aria-label="Search platform records"
                  className="w-56 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5] sm:w-72"
                />
                {query.trim() ? (
                  <div className="absolute right-0 top-full z-30 mt-1 w-80 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-lg">
                    {searchResults.length ? (
                      searchResults.map((result) => (
                        <Link
                          key={`${result.kind}-${result.id}`}
                          href={result.href}
                          onClick={() => setQuery("")}
                          className="block border-b border-[#F1F5F9] px-3 py-2 last:border-0 hover:bg-[#F8FAFC]"
                        >
                          <p className="text-[11px] font-bold text-[#111827]">
                            {result.kind}: {result.label}
                          </p>
                          <p className="truncate text-[10px] text-[#64748B]">{result.detail}</p>
                        </Link>
                      ))
                    ) : (
                      <p className="px-3 py-3 text-[11px] text-[#64748B]">
                        No demo records match that search.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              <select
                value={rangeKey}
                onChange={(event) => setRangeKey(event.target.value as DashboardRangeKey)}
                aria-label="Dashboard date range"
                className={`${adminSelectClass} w-auto min-w-40`}
              >
                {DASHBOARD_RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {rangeKey === "custom" ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(event) => setCustomFrom(event.target.value)}
                    aria-label="Custom range start"
                    className={`${adminSelectClass} w-36`}
                  />
                  <span className="text-[11px] text-[#94A3B8]">to</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(event) => setCustomTo(event.target.value)}
                    aria-label="Custom range end"
                    className={`${adminSelectClass} w-36`}
                  />
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((open) => !open)}
                  aria-label="Platform notifications"
                  className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">notifications</span>
                  Notifications
                  <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                    {store.platformAdmin.alerts.length}
                  </span>
                </button>
                {notificationsOpen ? (
                  <div className="absolute right-0 top-full z-30 mt-1 w-80 rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-lg">
                    <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                      Demo platform alerts
                    </p>
                    <div className="max-h-64 overflow-y-auto">
                      {store.platformAdmin.alerts.slice(0, 5).map((alert) => (
                        <Link
                          key={alert.id}
                          href={alert.href}
                          onClick={() => setNotificationsOpen(false)}
                          className="block rounded-lg px-2 py-2 hover:bg-[#F8FAFC]"
                        >
                          <p className="text-[11px] font-bold text-[#111827]">{alert.title}</p>
                          <p className="truncate text-[10px] text-[#64748B]">{alert.description}</p>
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          {refreshedAt ? (
            <p className="mt-3 text-[11px] font-semibold text-[#15803D]">
              Demo data refreshed at {refreshedAt.toLocaleTimeString("en-GB")}.
            </p>
          ) : null}
        </div>

        {/* Key platform metrics */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#111827]">Key platform metrics</h2>
            <span className="text-[10px] text-[#94A3B8]">All values derived from demo user records</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total Registered Users"
              value={number(metrics.totalUsers)}
              sub={`${number(metrics.activeUsers)} active in current status`}
              href="/super-admin/users"
            />
            <MetricCard
              label="Active Users"
              value={number(metrics.activeUsers)}
              sub={`${Math.round((metrics.activeUsers / Math.max(1, metrics.totalUsers)) * 100)}% of registered users`}
              href="/super-admin/users?status=active"
              trend={metrics.trends.activeUsers}
              tone="green"
            />
            <MetricCard
              label="New Registrations"
              value={number(metrics.newRegistrations)}
              sub={range.label}
              href="/super-admin/users?period=recent"
              trend={metrics.trends.newRegistrations}
              tone="indigo"
            />
            <MetricCard
              label="Paying Users"
              value={number(metrics.payingUsers)}
              sub="Active paid subscriptions"
              href="/super-admin/users?subscription=paid"
              trend={metrics.trends.payingUsers}
              tone="green"
            />
            <MetricCard
              label="Trial Users"
              value={number(metrics.trialUsers)}
              sub="Free-trial subscriptions"
              href="/super-admin/users?subscription=trial"
              tone="amber"
            />
            <MetricCard
              label="Suspended Users"
              value={number(metrics.suspendedUsers)}
              sub="Accounts currently suspended"
              href="/super-admin/users?status=suspended"
              tone="red"
            />
            <MetricCard
              label="Monthly Recurring Revenue"
              value={currency(metrics.mrrUsd)}
              sub="Simulated active paid plans"
              href="/super-admin/subscriptions"
              tone="indigo"
            />
            <MetricCard
              label="Annual Recurring Revenue"
              value={currency(metrics.arrUsd)}
              sub="MRR annualised · simulated"
              href="/super-admin/subscriptions"
              tone="indigo"
            />
          </div>
        </section>

        {/* Revenue overview */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 xl:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#111827]">Revenue overview</h2>
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Simulated subscription revenue for {range.label}. Not actual platform revenue.
                </p>
              </div>
              <Link
                href="/super-admin/subscriptions"
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                Subscription & Billing →
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "MRR", value: currency(metrics.mrrUsd) },
                { label: "ARR", value: currency(metrics.arrUsd) },
                { label: "Subscription revenue", value: currency(metrics.subscriptionRevenueUsd) },
                { label: "Failed payments", value: number(metrics.failedPayments) },
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-[#F8FAFC] p-3">
                  <p className="text-[10px] font-bold uppercase text-[#94A3B8]">{item.label}</p>
                  <p className="mt-1 text-base font-bold text-[#111827]">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-5">
              <p className="mb-2 text-[11px] font-bold text-[#475569]">Subscription revenue trend</p>
              <AdminLineChart points={metrics.series.revenue} label="Subscription revenue trend" />
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 xl:col-span-4">
            <h2 className="text-sm font-bold text-[#111827]">Subscription movements</h2>
            <p className="mt-1 text-[11px] text-[#64748B]">Events recorded in the selected range.</p>
            <div className="mt-4 space-y-2.5">
              {[
                { label: "New subscriptions", value: metrics.newSubscriptions, tone: "green" as const },
                { label: "Renewals", value: metrics.renewals, tone: "indigo" as const },
                { label: "Cancellations", value: metrics.cancellations, tone: "slate" as const },
                { label: "Failed payments", value: metrics.failedPayments, tone: "red" as const },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-xl border border-[#E5E7EB] px-3 py-2.5"
                >
                  <span className="text-xs font-medium text-[#475569]">{item.label}</span>
                  <AdminStatusPill tone={item.tone}>{number(item.value)}</AdminStatusPill>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Platform growth */}
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#111827]">Platform growth</h2>
              <p className="mt-1 text-[11px] text-[#64748B]">
                Time-based comparisons derived from demo registration and status history.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 text-[10px] text-[#64748B]">
              <span>Registrations {metrics.trends.newRegistrations >= 0 ? "+" : ""}{metrics.trends.newRegistrations}%</span>
              <span>Active {metrics.trends.activeUsers >= 0 ? "+" : ""}{metrics.trends.activeUsers}%</span>
              <span>Paying {metrics.trends.payingUsers >= 0 ? "+" : ""}{metrics.trends.payingUsers}%</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              {
                title: "New user registrations",
                points: metrics.series.registrations,
                accent: "#4F46E5",
              },
              { title: "Active users", points: metrics.series.activeUsers, accent: "#16A34A" },
              { title: "Paying user growth", points: metrics.series.payingUsers, accent: "#0891B2" },
              { title: "Subscription growth", points: metrics.series.subscriptions, accent: "#D97706" },
            ].map((chart) => (
              <div key={chart.title} className="rounded-xl border border-[#E5E7EB] p-3">
                <p className="mb-2 text-[11px] font-bold text-[#475569]">{chart.title}</p>
                <AdminLineChart
                  points={chart.points}
                  label={chart.title}
                  accent={chart.accent}
                  height={118}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Platform usage */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-bold text-[#111827]">Platform usage</h2>
            <p className="mt-1 text-[11px] text-[#64748B]">
              Platform-wide demo activity for {range.label}, not an individual customer workspace.
            </p>
            <div className="mt-5">
              <AdminBarList items={usageItems} />
            </div>
          </div>
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-bold text-[#111827]">Usage totals</h2>
            <p className="mt-1 text-[11px] text-[#64748B]">Aggregated across all demo platform users.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {usageItems.slice(0, 8).map((item) => (
                <div key={item.label} className="rounded-xl bg-[#F8FAFC] px-3 py-2.5">
                  <p className="text-[10px] text-[#94A3B8]">{item.label}</p>
                  <p className="mt-0.5 text-sm font-bold text-[#111827]">{item.display}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* System health */}
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#111827]">System health</h2>
              <p className="mt-1 text-[11px] text-[#64748B]">
                Demo status labels only. No production service is probed or claimed operational here.
              </p>
            </div>
            <AdminStatusPill tone="slate">Not connected to live infrastructure</AdminStatusPill>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {systemHealth.map((service) => (
              <div key={service.name} className="rounded-xl border border-[#E5E7EB] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#111827]">{service.name}</p>
                  <AdminStatusPill tone={service.tone}>{service.status}</AdminStatusPill>
                </div>
                <p className="mt-1 text-[10px] text-[#94A3B8]">{service.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Recent activity + attention required */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 xl:col-span-7">
            <h2 className="text-sm font-bold text-[#111827]">Recent platform activity</h2>
            <p className="mt-1 text-[11px] text-[#64748B]">Newest demo events first.</p>
            <div className="mt-4 divide-y divide-[#F1F5F9]">
              {recentActivity.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#111827]">{item.description}</p>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      {item.resource} · {item.user} · {formatDateTime(item.timestamp)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <AdminStatusPill tone="slate">{item.status}</AdminStatusPill>
                    <Link
                      href={item.href ?? "/super-admin/users"}
                      className="text-[10px] font-bold text-[#4F46E5] hover:underline"
                    >
                      View
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 xl:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#111827]">Attention required</h2>
              <AdminStatusPill tone="red">{store.platformAdmin.alerts.length} alerts</AdminStatusPill>
            </div>
            <p className="mt-1 text-[11px] text-[#64748B]">Simulated alerts generated from demo records.</p>
            <div className="mt-4 space-y-2.5">
              {store.platformAdmin.alerts.map((alert) => (
                <AlertRow key={alert.id} alert={alert} />
              ))}
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
