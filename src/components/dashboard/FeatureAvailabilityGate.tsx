"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import {
  PLATFORM_FEATURE_BY_KEY,
  type PlatformFeatureKey,
} from "@/lib/demo/platform-a7-data";
import { usePlatformFeatureFlags } from "@/lib/demo/platform-settings-hooks";

export function featureKeyForPath(
  pathname: string,
  tab: string | null
): PlatformFeatureKey | null {
  if (pathname === "/people-discovery" || pathname.startsWith("/people-discovery/"))
    return "prospect_discovery";
  if (
    pathname === "/contact-intelligence" ||
    pathname.startsWith("/contact-intelligence/")
  )
    return "contact_intelligence";
  if (pathname === "/leads" || pathname.startsWith("/leads/"))
    return "lead_management";
  if (pathname === "/outreach" || pathname.startsWith("/outreach/"))
    return "outreach";
  if (
    pathname === "/automation" ||
    pathname.startsWith("/automation/") ||
    pathname === "/automation-studio" ||
    pathname.startsWith("/automation-studio/")
  )
    return "automation_studio";
  if (pathname === "/conversations" || pathname.startsWith("/conversations/"))
    return "conversations";
  if (pathname === "/opportunities" || pathname.startsWith("/opportunities/"))
    return "opportunities";
  if (pathname === "/analytics" || pathname.startsWith("/analytics/"))
    return "analytics";
  if (pathname === "/business" || pathname.startsWith("/business/")) {
    return tab === "icp" ? "acquisition_preferences" : "business_profile";
  }
  return null;
}

export default function FeatureAvailabilityGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isDemoMode, isEnabled } = usePlatformFeatureFlags();
  const featureKey = featureKeyForPath(pathname, searchParams.get("tab"));

  if (featureKey && isDemoMode && !isEnabled(featureKey)) {
    const feature = PLATFORM_FEATURE_BY_KEY[featureKey];
    return (
      <div className="rounded-2xl border border-amber-200 bg-white p-6 sm:p-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <span className="material-symbols-outlined text-2xl">toggle_off</span>
        </div>
        <h1 className="mt-4 text-lg font-bold text-on-surface">
          {feature.label} is unavailable in this demo
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-on-surface-variant">
          A Platform Admin has disabled this feature in the shared demo platform
          settings. This is a frontend demo navigation/page gate only — it does
          not represent production authorisation or backend API enforcement.
        </p>
        <p className="mx-auto mt-2 max-w-xl text-[11px] text-outline">
          {feature.description} The demo customer workspace can still use other
          enabled modules and Dashboard.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary"
        >
          <span className="material-symbols-outlined text-base">dashboard</span>
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
