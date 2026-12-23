"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { resetDemoState, useDemoStore } from "@/lib/demo/demo-api";
import AdminSidebar from "./AdminSidebar";

interface AdminShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /**
   * Allows the Clerk-authenticated Admin API console to render without demo
   * mode. The backend still enforces PLATFORM_ADMIN_EMAILS on every request.
   */
  allowAuthenticatedBackend?: boolean;
}

export default function AdminShell({
  title,
  subtitle = "Internal Platform Operations",
  children,
  allowAuthenticatedBackend = false,
}: AdminShellProps) {
  const router = useRouter();
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const { isDemoMode, demoAccount, exitDemoMode } = useWorkspace();
  const store = useDemoStore();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDemoAdmin = Boolean(isDemoMode && demoAccount?.isSuperAdmin);
  const isBackendAdmin = Boolean(
    allowAuthenticatedBackend && authLoaded && isSignedIn && !isDemoMode
  );
  const isAuthorizedAdmin = isDemoAdmin || isBackendAdmin;
  const adminProfile = store.platformAdmin.adminProfile;
  const adminDisplayName =
    (isDemoMode ? adminProfile?.displayName : null) ||
    demoAccount?.displayName ||
    "Admin";
  const adminInitials =
    (isDemoMode ? adminProfile?.initials : null) ||
    demoAccount?.initials ||
    "AD";

  const handleExit = () => {
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    router.push("/admin/login");
  };

  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-300 flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-2xl">gpp_bad</span>
          </div>
          <h1 className="text-lg font-bold">Platform Admin Access Denied</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            The `/super-admin` console is strictly isolated from the customer workspace. Production access requires server-side administrator verification; in demo mode, sign in via the Admin Login portal.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href="/admin/login"
              className="px-4 py-2 rounded-xl bg-tertiary text-white text-xs font-semibold hover:opacity-90"
            >
              Go to Admin Login
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Customer Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827] flex flex-col">
      <AdminSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onExit={handleExit}
      />

      <div
        className={`${
          collapsed ? "lg:pl-[72px]" : "lg:pl-64"
        } flex flex-col min-h-screen transition-all duration-200`}
      >
        {/* Admin environment bar */}
        <div className="bg-slate-900 text-slate-100 border-b border-slate-800 px-4 sm:px-6 lg:px-8 py-2 text-xs">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 font-semibold text-[10px] uppercase tracking-wider">
                {isDemoAdmin ? "Simulated Admin Demo" : "Platform Admin API"}
              </span>
              <span className="text-slate-300">
                {isDemoAdmin ? (
                  <>
                    Signed in as <strong>{adminDisplayName}</strong> - Operational data is illustrative only
                  </>
                ) : (
                  <>Verified Clerk session. Backend APIs enforce the server-side platform administrator allowlist.</>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
              >
                Customer Login
              </Link>
              <button
                type="button"
                onClick={() => resetDemoState()}
                title="Restore seeded demo data in this browser session"
                className="px-2.5 py-1 rounded-lg border border-slate-700 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                Reset Demo
              </button>
              <button
                type="button"
                onClick={handleExit}
                className="px-2.5 py-1 rounded-lg bg-white text-slate-900 font-semibold text-[11px] cursor-pointer hover:bg-slate-200"
              >
                Exit Admin Demo
              </button>
            </div>
          </div>
        </div>

        {/* Admin Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-[#E5E7EB] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg border border-[#E5E7EB] flex items-center justify-center text-[#111827]"
              aria-label="Open admin menu"
            >
              <span className="material-symbols-outlined text-[20px]">menu</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#111827] truncate">
                {title}
              </h1>
              <p className="text-xs text-[#64748B] truncate">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              Platform Ops
            </span>
            <Link
              href="/super-admin/account"
              className="flex items-center gap-2 pl-2 pr-3 py-1 rounded-full border border-[#E5E7EB] hover:bg-slate-50"
            >
              <div className="w-7 h-7 rounded-full bg-tertiary text-white flex items-center justify-center text-[11px] font-bold">
                {adminInitials}
              </div>
              <span className="text-xs font-semibold text-[#111827] hidden sm:inline">
                {adminDisplayName}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
