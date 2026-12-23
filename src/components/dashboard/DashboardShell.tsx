"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import Sidebar, {
  isNavItemActive,
  PRIMARY_NAV_ITEMS,
  SECONDARY_NAV_ITEMS,
  type NavItem,
} from "./Sidebar";
import DashboardHeader from "./DashboardHeader";
import FeatureAvailabilityGate from "./FeatureAvailabilityGate";
import DemoModeBanner from "@/components/demo/DemoModeBanner";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import { usePlatformFeatureFlags } from "@/lib/demo/platform-settings-hooks";

interface DashboardShellProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}

export default function DashboardShell({
  children,
  title = "Overview",
  subtitle = "Client-Acquisition Operating Platform",
}: DashboardShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [upcomingNotice, setUpcomingNotice] = useState<string | null>(null);
  const pathname = usePathname();
  const { error: accountError, refresh } = useWorkspace();
  const { user: platformUser, status: accountStatus, isCustomerIdentity } =
    useCurrentPlatformUser();
  const { isEnabled } = usePlatformFeatureFlags();
  const isSuspendedDemoAccount = isCustomerIdentity && accountStatus === "suspended";
  const activeRestriction = isCustomerIdentity ? platformUser?.restriction?.active : false;

  // Primary mobile destinations: Home, Find Clients, My Leads, Messages, plus More.
  const primaryTabs = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.featureKey || isEnabled(item.featureKey)
  );
  // Secondary tools and account pages live in More.
  const secondaryModules = SECONDARY_NAV_ITEMS.filter(
    (item) => !item.featureKey || isEnabled(item.featureKey)
  );
  const secondaryRouteActive = secondaryModules.some((item) => {
    const basePath = item.href.split("?")[0].split("#")[0];
    return pathname === basePath || pathname.startsWith(`${basePath}/`);
  });

  const handleUnimplementedClick = (moduleName: string) => {
    setUpcomingNotice(moduleName);
    setMoreSheetOpen(false);
  };

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans">
      {/* Collapsible Desktop Sidebar */}
      <Suspense fallback={<div className={sidebarCollapsed ? "hidden lg:block lg:w-[72px] shrink-0" : "hidden lg:block lg:w-64 shrink-0"} />}>
        <Sidebar
          mobileOpen={false}
          onCloseMobile={() => {}}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onSelectUnimplemented={handleUnimplementedClick}
        />
      </Suspense>

      {/* Main Content Area offset dynamically by Sidebar width on lg+ screens */}
      <div
        className={`${
          sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-64"
        } flex flex-col min-h-screen pb-16 lg:pb-0 transition-all duration-200`}
      >
        <DemoModeBanner />

        {activeRestriction && !isSuspendedDemoAccount ? (
          <div className="mx-3 sm:mx-5 lg:mx-8 mt-3 max-w-7xl rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 flex items-start gap-2.5">
            <span className="material-symbols-outlined text-amber-600 text-[18px] shrink-0">
              lock
            </span>
            <div>
              <p className="text-xs font-bold text-amber-900">Account restriction active (demo)</p>
              <p className="text-[11px] text-amber-800">
                {platformUser?.restriction?.reason ?? "Some actions are paused by an administrator."}
                New campaigns and automation changes are blocked; existing records remain available.
              </p>
            </div>
          </div>
        ) : null}

        {isSuspendedDemoAccount ? (
          <div className="mx-3 sm:mx-5 lg:mx-8 mt-3 max-w-7xl rounded-xl border border-red-300/60 bg-red-50 px-4 py-2.5 flex items-start gap-2.5">
            <span className="material-symbols-outlined text-red-600 text-[18px] shrink-0">
              block
            </span>
            <div>
              <p className="text-xs font-bold text-red-900">Account suspended (demo)</p>
              <p className="text-[11px] text-red-800">
                Normal customer actions are disabled until an administrator reactivates this account. Existing records remain intact.
              </p>
            </div>
          </div>
        ) : null}

        <DashboardHeader
          title={title}
          subtitle={subtitle}
          onOpenMore={() => setMoreSheetOpen(true)}
        />

        {accountError && (
          <div className="mx-3 sm:mx-5 lg:mx-8 mt-3 max-w-7xl w-auto rounded-xl bg-error-container/30 border border-error/20 px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-error text-[18px] shrink-0">
                cloud_off
              </span>
              <p className="text-xs text-on-surface truncate">{accountError}</p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="text-xs font-semibold text-primary hover:underline shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Clean non-404 notice when clicking a module scheduled for a later phase */}
        {upcomingNotice && (
          <div className="mx-3 sm:mx-5 lg:mx-8 mt-3 max-w-7xl w-auto rounded-xl bg-primary-fixed/60 border border-primary/20 px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
                construction
              </span>
              <p className="text-xs text-on-surface truncate">
                <strong className="font-bold">{upcomingNotice}</strong> is part of the 10-module Clientol roadmap and will be built in an upcoming phase.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUpcomingNotice(null)}
              className="text-xs font-semibold text-primary hover:underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-5 lg:p-8 max-w-7xl w-full mx-auto">
          {isSuspendedDemoAccount ? (
            <div className="rounded-2xl border border-red-200 bg-white p-6 sm:p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                <span className="material-symbols-outlined text-2xl">lock</span>
              </div>
              <h1 className="mt-4 text-lg font-bold text-on-surface">
                Customer access is suspended
              </h1>
              <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-on-surface-variant">
                This demo account was suspended from the Clientol Platform Admin environment. Prospect discovery, outreach, automation and other new customer actions are blocked. Your saved records have not been deleted.
              </p>
              <p className="mt-4 text-[11px] font-semibold text-red-600">
                Ask the platform administrator to reactivate this demo account.
              </p>
            </div>
          ) : (
            <Suspense fallback={children}>
              <FeatureAvailabilityGate>{children}</FeatureAvailabilityGate>
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar — primary destinations only */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-surface-container-lowest/95 backdrop-blur-xl border-t border-outline-variant/20 shadow-[0_-1px_10px_rgba(0,0,0,0.04)] lg:hidden">
        <div className="flex justify-around items-center h-14 px-1 max-w-lg mx-auto">
          {primaryTabs.map((tab) => {
            const isActive =
              tab.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.label}
                href={tab.href}
                className={`flex min-h-12 flex-1 flex-col items-center justify-center px-1 py-1 transition-all active:scale-95 ${
                  isActive
                    ? "text-primary font-bold"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span
                  className="material-symbols-outlined text-[20px]"
                  data-weight={isActive ? "fill" : undefined}
                >
                  {tab.icon}
                </span>
                <span className="text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">
                  {tab.label}
                </span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreSheetOpen}
            aria-label="Open More menu"
            className={`flex min-h-12 flex-1 flex-col items-center justify-center px-1 py-1 transition-all active:scale-95 ${
              moreSheetOpen || secondaryRouteActive
                ? "text-primary font-bold"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span
              className="material-symbols-outlined text-[20px]"
              data-weight={moreSheetOpen ? "fill" : undefined}
            >
              more_horiz
            </span>
            <span className="text-[10px] tracking-tight leading-none mt-1 truncate max-w-full">
              More
            </span>
          </button>
        </div>
      </nav>

      {/* More Bottom Sheet — secondary tools and account pages */}
      {moreSheetOpen && (
        <Suspense fallback={null}>
          <MobileMoreSheet
            items={secondaryModules}
            onClose={() => setMoreSheetOpen(false)}
            onSelectUnimplemented={handleUnimplementedClick}
          />
        </Suspense>
      )}
    </div>
  );
}

function MobileMoreSheet({
  items,
  onClose,
  onSelectUnimplemented,
}: {
  items: NavItem[];
  onClose: () => void;
  onSelectUnimplemented: (moduleName: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
      <div
        onClick={onClose}
        className="absolute inset-0 bg-on-surface/40 backdrop-blur-xs"
      />

      <div className="relative bg-surface-container-lowest rounded-t-2xl shadow-2xl z-10 overflow-hidden max-h-[82vh] flex flex-col">
        <div className="flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-9 h-1 rounded-full bg-outline-variant/50" />
        </div>

        <div className="flex items-center justify-between px-4 pb-2.5 border-b border-outline-variant/15 shrink-0">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[18px]" data-weight="fill">
              apps
            </span>
            <div>
              <span className="text-sm font-bold text-on-surface">More</span>
              <p className="text-[10px] text-on-surface-variant">
                More tools and account settings
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close More menu"
            className="w-7 h-7 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant active:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>

        <div className="p-3 grid grid-cols-2 gap-2 overflow-y-auto pb-6">
          {items.map((item) => {
            const isActive =
              item.implemented &&
              isNavItemActive(item.href, pathname, searchParams);

            if (!item.implemented) {
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSelectUnimplemented(item.label)}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-container-low text-left active:scale-98 transition-all"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-surface-container-lowest text-outline flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-on-surface truncate">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-surface-container text-outline shrink-0">
                    Soon
                  </span>
                </button>
              );
            }

            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={onClose}
                className={`flex items-center gap-2 p-2.5 rounded-xl transition-all active:scale-98 ${
                  isActive
                    ? "bg-primary-fixed text-on-primary-fixed-variant"
                    : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isActive
                      ? "bg-primary text-on-primary shadow-xs"
                      : "bg-surface-container-lowest text-primary shadow-2xs"
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[18px]"
                    data-weight={isActive ? "fill" : undefined}
                  >
                    {item.icon}
                  </span>
                </div>
                <span className="text-[11px] font-bold leading-tight truncate">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
