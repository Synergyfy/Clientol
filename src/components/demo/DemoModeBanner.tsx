"use client";

import Link from "next/link";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { DEMO_ACCOUNTS, type DemoAccountId } from "@/lib/demo/demo-accounts";
import { resetDemoState } from "@/lib/demo/demo-api";

export default function DemoModeBanner() {
  const {
    isDemoMode,
    demoAccount,
    switchDemoAccount,
    exitDemoMode,
    refresh,
  } = useWorkspace();

  if (!isDemoMode || !demoAccount) {
    return null;
  }

  const handleReset = () => {
    resetDemoState();
    void refresh();
  };

  return (
    <div
      className={`border-b px-3 sm:px-5 lg:px-8 py-2 text-xs ${
        demoAccount.isSuperAdmin
          ? "bg-tertiary-fixed/40 border-tertiary/25 text-on-surface"
          : "bg-amber-50 border-amber-200 text-amber-950"
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold uppercase tracking-wider text-[10px] shrink-0 ${
              demoAccount.isSuperAdmin
                ? "bg-tertiary text-on-tertiary"
                : "bg-amber-200/80 text-amber-950"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                demoAccount.isSuperAdmin ? "bg-white" : "bg-amber-700"
              }`}
            />
            {demoAccount.isSuperAdmin ? "Admin Demo" : "Demo Mode"}
          </span>
          <span className="font-semibold truncate">
            {demoAccount.displayName}
          </span>
          <span className="opacity-50 hidden sm:inline">·</span>
          <span className="px-1.5 py-0.5 rounded bg-white/80 border border-outline-variant/40 font-medium text-[11px] shrink-0">
            {demoAccount.roleLabel}
          </span>
          <span className="opacity-80 hidden md:inline truncate">
            {demoAccount.isSuperAdmin
              ? "Internal Platform Administration Environment (Simulated)"
              : "Isolated frontend demo state — not connected to production data"}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {demoAccount.isSuperAdmin && (
            <Link
              href="/super-admin"
              className="px-2.5 py-1 rounded-lg bg-tertiary text-on-tertiary font-semibold text-[11px] hover:opacity-90 transition-opacity"
            >
              Super Admin Console
            </Link>
          )}

          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium opacity-85 hidden sm:inline">
              Switch account:
            </span>
            <select
              aria-label="Switch demo account"
              value={demoAccount.id}
              onChange={(e) =>
                switchDemoAccount(e.target.value as DemoAccountId)
              }
              className="h-7 rounded-lg border border-outline-variant/50 bg-white px-2 text-[11px] font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {DEMO_ACCOUNTS.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.roleLabel} — {acc.displayName}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleReset}
            className="h-7 px-2.5 rounded-lg border border-outline-variant/50 bg-white hover:bg-surface-container-low font-medium text-[11px] text-on-surface transition-colors cursor-pointer"
          >
            Reset Demo
          </button>

          <button
            type="button"
            onClick={exitDemoMode}
            className="h-7 px-2.5 rounded-lg bg-on-surface text-white hover:opacity-90 font-semibold text-[11px] transition-opacity cursor-pointer"
          >
            Exit Demo
          </button>
        </div>
      </div>
    </div>
  );
}
