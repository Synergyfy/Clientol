"use client";

import { useRouter } from "next/navigation";
import {
  getDemoAccountById,
  isDemoModeEnabled,
  setActiveDemoAccount,
} from "@/lib/demo/demo-accounts";

export default function DemoLoginPanel() {
  const router = useRouter();
  const platformUser = getDemoAccountById("platform_user");

  if (!isDemoModeEnabled() || !platformUser) {
    return null;
  }

  const handleEnterCustomerDemo = () => {
    // Preserve browser-session demo changes so Admin actions remain visible
    // after switching between the two demo identities. Use Reset Demo in the
    // demo banner to restore seeded state.
    setActiveDemoAccount(platformUser.id);
    router.push("/dashboard");
  };

  return (
    <section className="w-full max-w-md mt-6 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold text-[10px] uppercase tracking-wider">
            Demo Access
          </span>
          <h2 className="text-sm font-bold text-on-surface">
            Explore Graphic Designer Demo
          </h2>
        </div>
      </div>
      <p className="text-xs text-on-surface-variant mb-3">
        Launch Clientol as a graphic designer with seeded businesses, brand design services, outreach and replies. Demo state is isolated in your browser.
      </p>

      <button
        type="button"
        onClick={handleEnterCustomerDemo}
        className="w-full text-left rounded-xl border border-outline-variant/30 bg-surface hover:bg-surface-container-low hover:border-primary/40 p-3 transition-all flex items-start gap-3 cursor-pointer group"
      >
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${platformUser.accentColor}`}
        >
          {platformUser.initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-on-surface truncate">
              {platformUser.displayName}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-surface-container text-[10px] font-semibold text-primary shrink-0">
              {platformUser.roleLabel}
            </span>
          </div>
          <p className="text-[11px] text-on-surface-variant mt-0.5">
            {platformUser.description}
          </p>
        </div>
        <span className="material-symbols-outlined text-[16px] text-outline group-hover:text-primary self-center shrink-0">
          arrow_forward
        </span>
      </button>
    </section>
  );
}
