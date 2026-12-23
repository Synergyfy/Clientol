"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useClerk } from "@clerk/nextjs";

import {
  clearWorkspaceSelection,
  useWorkspace,
} from "@/components/providers/WorkspaceProvider";
import type { PlatformFeatureKey } from "@/lib/demo/platform-a7-data";
import { usePlatformFeatureFlags } from "@/lib/demo/platform-settings-hooks";
import { formatRole, getInitials } from "@/lib/display";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  badge?: string | null;
  badgeColor?: string;
  implemented: boolean;
  /** Demo-only platform feature flag key; non-demo sessions ignore flags. */
  featureKey?: PlatformFeatureKey;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  {
    label: "Home",
    href: "/dashboard",
    icon: "home",
    badge: null,
    implemented: true,
  },
  {
    label: "Find Clients",
    href: "/people-discovery",
    icon: "person_search",
    badge: null,
    implemented: true,
    featureKey: "prospect_discovery",
  },
  {
    label: "Leads",
    href: "/leads",
    icon: "folder_shared",
    badge: null,
    implemented: true,
    featureKey: "lead_management",
  },
  {
    label: "Outreach",
    href: "/outreach",
    icon: "forward_to_inbox",
    badge: null,
    implemented: true,
    featureKey: "outreach",
  },
  {
    label: "Inbox",
    href: "/conversations",
    icon: "forum",
    badge: null,
    implemented: true,
    featureKey: "conversations",
  },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  {
    label: "Opportunities",
    href: "/opportunities",
    icon: "track_changes",
    badge: null,
    implemented: true,
    featureKey: "opportunities",
  },
  {
    label: "Automation Studio",
    href: "/automation",
    icon: "smart_toy",
    badge: null,
    implemented: true,
    featureKey: "automation_studio",
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: "bar_chart",
    badge: null,
    implemented: true,
    featureKey: "analytics",
  },
  {
    label: "Contact Intelligence",
    href: "/contact-intelligence",
    icon: "verified_user",
    badge: null,
    implemented: true,
    featureKey: "contact_intelligence",
  },
  {
    label: "Business Profile & Services",
    href: "/business",
    icon: "business_center",
    badge: null,
    implemented: true,
    featureKey: "business_profile",
  },
  {
    label: "Acquisition Preferences / ICP",
    href: "/business?tab=icp",
    icon: "tune",
    badge: null,
    implemented: true,
    featureKey: "acquisition_preferences",
  },
  {
    label: "Connected Accounts",
    href: "/settings/senders",
    icon: "hub",
    badge: null,
    implemented: true,
  },
  {
    label: "Subscription & Credits",
    href: "/settings#billing",
    icon: "credit_card",
    badge: null,
    implemented: true,
    featureKey: "subscription_billing",
  },
  {
    label: "Settings & Security",
    href: "/settings",
    icon: "settings",
    badge: null,
    implemented: true,
  },
  {
    label: "Help & Support",
    href: "/help",
    icon: "help",
    badge: null,
    implemented: true,
  },
];

export const TEN_MODULES_GROUPS: { group: string; items: NavItem[] }[] = [
  { group: "Acquire", items: PRIMARY_NAV_ITEMS },
  { group: "More", items: SECONDARY_NAV_ITEMS },
];

export function isNavItemActive(
  href: string,
  pathname: string,
  searchParams: Pick<URLSearchParams, "get"> | null
): boolean {
  const [hrefPath, hrefQuery] = href.split("?");
  if (hrefPath !== pathname) return false;
  if (!hrefQuery) {
    // /business defaults to the profile tab; don't mark it active when ?tab=icp/services is open.
    if (hrefPath === "/business") {
      const tab = searchParams?.get("tab");
      return !tab || tab === "profile";
    }
    return true;
  }
  if (!searchParams) return false;

  const expected = new URLSearchParams(hrefQuery);
  for (const [key, value] of expected.entries()) {
    if (searchParams.get(key) !== value) return false;
  }
  return true;
}

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onSelectUnimplemented?: (moduleName: string) => void;
}

export default function Sidebar({
  mobileOpen = false,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  onSelectUnimplemented,
}: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { signOut } = useClerk();
  const {
    user,
    workspaces,
    workspace,
    selectWorkspace,
    isLoading,
    isDemoMode,
    exitDemoMode,
  } = useWorkspace();
  const { isEnabled } = usePlatformFeatureFlags();
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [moreOpenOverride, setMoreOpenOverride] = useState<boolean | null>(null);
  const visiblePrimary = PRIMARY_NAV_ITEMS.filter(
    (item) => !item.featureKey || isEnabled(item.featureKey)
  );
  const visibleSecondary = SECONDARY_NAV_ITEMS.filter(
    (item) => !item.featureKey || isEnabled(item.featureKey)
  );
  const secondaryActive = visibleSecondary.some((item) =>
    isNavItemActive(item.href, pathname, searchParams)
  );
  const moreOpen = moreOpenOverride ?? secondaryActive;

  const currentInitial = workspace?.name.charAt(0).toUpperCase() ?? "?";
  const currentMeta = workspace
    ? `${formatRole(workspace.role)} · ${workspace.status}`
    : isLoading
      ? "Loading workspace…"
      : "No workspace";

  const handleSignOut = async () => {
    clearWorkspaceSelection();
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    await signOut({ redirectUrl: "/" });
  };

  const renderNavItem = (item: NavItem) => {
    const isActive = isNavItemActive(item.href, pathname, searchParams);
    if (!item.implemented) {
      return (
        <button
          key={item.label}
          type="button"
          onClick={() => {
            onSelectUnimplemented?.(item.label);
            onCloseMobile?.();
          }}
          title={collapsed ? `${item.label} (Upcoming module)` : "Module scheduled for upcoming phase"}
          className={`w-full flex items-center ${collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
            } rounded-lg text-xs font-medium text-on-surface-variant/85 hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-[18px] text-outline shrink-0">
              {item.icon}
            </span>
            {!collapsed && <span className="truncate">{item.label}</span>}
          </div>
          {!collapsed && item.badge && (
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${item.badgeColor}`}>
              {item.badge}
            </span>
          )}
        </button>
      );
    }
    return (
      <Link
        key={item.label}
        href={item.href}
        onClick={onCloseMobile}
        title={collapsed ? item.label : undefined}
        className={`flex items-center ${collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
          } rounded-lg text-xs font-semibold transition-all ${isActive
            ? "bg-primary text-on-primary shadow-xs"
            : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
          }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 ${isActive ? "text-on-primary" : "text-outline"
              }`}
            data-weight={isActive ? "fill" : undefined}
          >
            {item.icon}
          </span>
          {!collapsed && <span className="truncate">{item.label}</span>}
        </div>
        {!collapsed && item.badge && (
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${isActive ? "bg-white/20 text-white" : item.badgeColor
              }`}
          >
            {item.badge}
          </span>
        )}
      </Link>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-on-surface/40 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Desktop & Drawer Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 bg-surface-container-lowest border-r border-outline-variant/25 flex flex-col transition-all duration-200 ease-in-out lg:translate-x-0 ${collapsed ? "w-[72px]" : "w-64"
          } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Brand Header + Collapse Toggle */}
        <div className="h-16 px-3.5 border-b border-outline-variant/20 flex items-center justify-between gap-2 shrink-0">
          <Link
            href="/dashboard"
            className={`flex items-center gap-2.5 min-w-0 ${collapsed ? "justify-center w-full" : ""}`}
            title="Clientol"
          >
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-xs shrink-0">
              <span className="material-symbols-outlined text-lg" data-weight="fill">
                bolt
              </span>
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-extrabold tracking-tight text-base text-on-surface block leading-tight">
                  Clientol
                </span>
                <span className="text-[10px] font-semibold text-outline uppercase tracking-wider block">
                  Acquisition OS
                </span>
              </div>
            )}
          </Link>

          {!collapsed && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:flex w-7 h-7 rounded-md items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer shrink-0"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <span className="material-symbols-outlined text-[18px]">
                left_panel_close
              </span>
            </button>
          )}
        </div>

        {/* Expand button when collapsed */}
        {collapsed && onToggleCollapse && (
          <div className="hidden lg:flex justify-center py-2 border-b border-outline-variant/15">
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-8 h-8 rounded-md flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <span className="material-symbols-outlined text-[18px]">
                left_panel_open
              </span>
            </button>
          </div>
        )}

        {/* Workspace Switcher (Team vs Personal) */}
        <div className="px-3 py-2.5 border-b border-outline-variant/20 relative">
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen(!workspaceMenuOpen)}
            title={collapsed ? `${workspace?.name ?? "Workspace"} (${currentMeta})` : undefined}
            className={`w-full flex items-center ${collapsed ? "justify-center p-1.5" : "justify-between px-2.5 py-2"
              } rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors text-left border border-outline-variant/25 cursor-pointer`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-md bg-secondary text-on-secondary flex items-center justify-center font-bold text-xs shrink-0">
                {currentInitial}
              </div>
              {!collapsed && (
                <div className="truncate">
                  <p className="text-xs font-bold text-on-surface truncate">
                    {workspace?.name ?? (isLoading ? "Loadingâ€¦" : "Select workspace")}
                  </p>
                  <p className="text-[10px] text-on-surface-variant truncate">
                    {currentMeta}
                  </p>
                </div>
              )}
            </div>
            {!collapsed && (
              <span className="material-symbols-outlined text-on-surface-variant text-base shrink-0">
                unfold_more
              </span>
            )}
          </button>

          {workspaceMenuOpen && !collapsed && (
            <div className="absolute left-3 right-3 top-full mt-1 bg-surface-container-lowest border border-outline-variant/30 rounded-xl shadow-lg p-1.5 z-50">
              {workspaces.map((candidate) => {
                const selected = workspace?.id === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      selectWorkspace(candidate.id);
                      setWorkspaceMenuOpen(false);
                      onCloseMobile?.();
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${selected
                      ? "bg-primary-fixed/50 text-on-primary-fixed"
                      : "hover:bg-surface-container-low"
                      }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-on-surface truncate">
                        {candidate.name}
                      </p>
                      <p className="text-[10px] text-on-surface-variant">
                        {formatRole(candidate.role)} Â· {candidate.status}
                      </p>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">
                      {formatRole(candidate.role)}
                    </span>
                  </button>
                );
              })}

              {workspaces.length === 0 && (
                <div className="px-2.5 py-3">
                  <p className="text-[11px] text-on-surface-variant">
                    No workspaces yet.
                  </p>
                  <Link
                    href="/workspace"
                    onClick={() => setWorkspaceMenuOpen(false)}
                    className="mt-1 inline-flex text-[11px] font-bold text-primary hover:underline"
                  >
                    Create a workspace
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Primary acquisition navigation + secondary More menu */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          <div>
            {!collapsed && (
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-outline">
                Acquire
              </div>
            )}
            <nav className="space-y-0.5">
              {visiblePrimary.map((item) => renderNavItem(item))}
            </nav>
          </div>

          {visibleSecondary.length > 0 ? (
            <div>
              <button
                type="button"
                onClick={() => setMoreOpenOverride(!moreOpen)}
                aria-expanded={moreOpen}
                title={collapsed ? "More" : undefined}
                className={`w-full flex items-center ${collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                  } rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    secondaryActive
                      ? "bg-primary-fixed/40 text-on-primary-fixed-variant"
                      : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                  }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="material-symbols-outlined text-[18px] shrink-0">
                    more_horiz
                  </span>
                  {!collapsed && <span>More</span>}
                </span>
                {!collapsed && (
                  <span className="material-symbols-outlined text-[16px] text-outline">
                    {moreOpen ? "expand_less" : "expand_more"}
                  </span>
                )}
              </button>
              {moreOpen ? (
                <nav className="mt-1 space-y-0.5 border-l border-outline-variant/20 pl-1.5">
                  {visibleSecondary.map((item) => renderNavItem(item))}
                </nav>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Bottom User Profile & Quick Design System Link */}
        <div className="p-3 border-t border-outline-variant/20 bg-surface-container-lowest flex flex-col gap-2 shrink-0">
          {!collapsed && (
            <Link
              href="/design-system"
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
            >
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px] text-outline">palette</span>
                <span>UI Design System</span>
              </span>
              <span className="text-[10px] font-mono text-outline">v1.0</span>
            </Link>
          )}

          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between"} pt-1`}>
            <Link
              href="/settings"
              className="flex items-center gap-2.5 min-w-0 group"
              title={collapsed ? `${user?.display_name ?? "Account"} Â· Settings` : undefined}
            >
              <div className="relative shrink-0">
                <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-xs ring-2 ring-white">
                  {getInitials(user?.display_name)}
                </div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-1 ring-white" />
              </div>
              {!collapsed && (
                <div className="truncate">
                  <p className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                    {user?.display_name ?? "Account"}
                  </p>
                  <p className="text-[10px] text-on-surface-variant truncate">
                    {user?.email ?? "Loading accountâ€¦"}
                  </p>
                </div>
              )}
            </Link>

            {!collapsed && (
              <div className="flex items-center gap-0.5 shrink-0">
                <Link
                  href="/settings"
                  className="p-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors"
                  title="Settings"
                >
                  <span className="material-symbols-outlined text-base">settings</span>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="p-1 rounded-md text-outline hover:text-error hover:bg-error-container/20 transition-colors"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <span className="material-symbols-outlined text-base">logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

