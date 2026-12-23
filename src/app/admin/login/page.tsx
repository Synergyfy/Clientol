"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignIn, useAuth } from "@clerk/nextjs";
import {
  getDemoAccountById,
  isDemoModeEnabled,
  setActiveDemoAccount,
} from "@/lib/demo/demo-accounts";

function AdminLoginContent() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const adminDemo = getDemoAccountById("super_admin");
  const demoEnabled = isDemoModeEnabled() && Boolean(adminDemo);

  const handleEnterAdminDemo = () => {
    if (!adminDemo) return;
    // Preserve browser-session demo changes shared with the customer demo
    // identity. Use Reset Demo in the Admin demo bar to restore seeded state.
    setActiveDemoAccount(adminDemo.id);
    router.push("/super-admin");
  };

  return (
    <div className="min-h-screen bg-[#0F172A] text-white flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto flex-1 flex flex-col justify-center">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-tertiary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-white text-[20px]">
                admin_panel_settings
              </span>
            </div>
            <div>
              <span className="text-base font-bold tracking-tight block leading-none">
                Clientol Admin
              </span>
              <span className="text-[11px] text-slate-400">
                Internal Platform Administration Portal
              </span>
            </div>
          </div>
          <Link
            href="/login"
            className="text-xs font-medium text-slate-300 hover:text-white underline"
          >
            Customer Login
          </Link>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-xl">
          <div className="mb-4">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-tertiary/20 text-purple-300 text-[10px] font-semibold uppercase tracking-wider mb-2">
              Restricted Access
            </span>
            <h1 className="text-xl font-bold text-white">
              Platform Administrator Sign In
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Authorised Clientol staff only. Production admin access is enforced by server-side identity and role verification.
            </p>
          </div>

          {isLoaded && isSignedIn ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                <span className="material-symbols-outlined text-[18px]">
                  gpp_bad
                </span>
                <span>Server-Side Admin Authorisation Required</span>
              </div>
              <p className="text-xs text-slate-300">
                You are signed in with a standard Clerk session, which does not automatically grant Platform Admin access. Backend admin role verification is required for production `/super-admin` access.
              </p>
              <div className="pt-1 flex gap-2">
                <Link
                  href="/dashboard"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                >
                  Go to Customer App
                </Link>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl p-2 text-on-surface">
              <SignIn
                routing="hash"
                fallbackRedirectUrl="/super-admin"
                signUpUrl="/login"
              />
            </div>
          )}

          {demoEnabled && adminDemo && (
            <div className="mt-5 pt-5 border-t border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-semibold uppercase tracking-wider">
                  Simulated Admin Demo
                </span>
                <span className="text-[11px] text-slate-400">
                  Frontend-only demo
                </span>
              </div>
              <button
                type="button"
                onClick={handleEnterAdminDemo}
                className="w-full text-left rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 hover:border-purple-400/50 p-3 transition-all flex items-center gap-3 cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-tertiary text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {adminDemo.initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {adminDemo.displayName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-tertiary/30 text-purple-200 text-[10px] font-semibold">
                      Admin Demo
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Explore the 14-module internal Admin console with simulated SaaS metrics.
                  </p>
                </div>
                <span className="material-symbols-outlined text-[18px] text-slate-400">
                  arrow_forward
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="text-center text-[11px] text-slate-500 mt-6">
        Clientol Internal Operations · Production access requires verified backend admin privileges.
      </p>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginContent />
    </Suspense>
  );
}
