"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  badge?: string | null;
  badgeColor?: string;
  implemented: boolean;
}

export const TEN_MODULES_GROUPS: { group: string; items: NavItem[] }[] = [
  {
    group: "Intelligence",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: "dashboard",
        badge: null,
        implemented: true,
      },
      {
        label: "Prospect Discovery",
        href: "/people-discovery",
        icon: "person_search",
        badge: null,
        implemented: true,
      },
      {
        label: "Contact Intelligence",
        href: "#contact-intelligence",
        icon: "verified_user",
        badge: "Soon",
        badgeColor: "bg-surface-container-high text-on-surface-variant",
        implemented: false,
      },
      {
        label: "Lead Management",
        href: "/people-discovery?view=saved",
        icon: "folder_shared",
        badge: "14",
        badgeColor: "bg-surface-container-high text-on-surface-variant",
        implemented: true,
      },
    ],
  },
  {
    group: "Execution",
    items: [
      {
        label: "Outreach",
        href: "#outreach",
        icon: "forward_to_inbox",
        badge: "Soon",
        badgeColor: "bg-surface-container-high text-on-surface-variant",
        implemented: false,
      },
      {
        label: "Automation Studio",
        href: "#automation-studio",
        icon: "smart_toy",
        badge: "Soon",
        badgeColor: "bg-secondary-fixed text-on-secondary-fixed-variant",
        implemented: false,
      },
      {
        label: "Conversations",
        href: "#conversations",
        icon: "forum",
        badge: "Soon",
        badgeColor: "bg-primary-fixed text-on-primary-fixed-variant",
        implemented: false,
      },
      {
        label: "Opportunities",
        href: "#opportunities",
        icon: "track_changes",
        badge: "Soon",
        badgeColor: "bg-surface-container-high text-on-surface-variant",
        implemented: false,
      },
    ],
  },
  {
    group: "Insights & Control",
    items: [
      {
        label: "Analytics",
        href: "#analytics",
        icon: "bar_chart",
        badge: "Soon",
        badgeColor: "bg-surface-container-high text-on-surface-variant",
        implemented: false,
      },
      {
        label: "Settings & Billing",
        href: "/settings",
        icon: "settings",
        badge: null,
        implemented: true,
      },
    ],
  },
];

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
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState<"team" | "personal">("team");

  const workspaces = {
    team: {
      name: "Acme Growth Labs",
      meta: "4 members · Pro",
      initial: "A",
      badge: "TEAM",
    },
    personal: {
      name: "Alex Rivera",
      meta: "Personal · Solo",
      initial: "AR",
      badge: "SOLO",
    },
  };

  const currentWs = workspaces[activeWorkspace];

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
        className={`fixed top-0 bottom-0 left-0 z-50 bg-surface-container-lowest border-r border-outline-variant/25 flex flex-col transition-all duration-200 ease-in-out lg:translate-x-0 ${
          collapsed ? "w-[72px]" : "w-64"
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
            title={collapsed ? `${currentWs.name} (${currentWs.meta})` : undefined}
            className={`w-full flex items-center ${
              collapsed ? "justify-center p-1.5" : "justify-between px-2.5 py-2"
            } rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors text-left border border-outline-variant/25 cursor-pointer`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-md bg-secondary text-on-secondary flex items-center justify-center font-bold text-xs shrink-0">
                {currentWs.initial}
              </div>
              {!collapsed && (
                <div className="truncate">
                  <p className="text-xs font-bold text-on-surface truncate">
                    {currentWs.name}
                  </p>
                  <p className="text-[10px] text-on-surface-variant truncate">
                    {currentWs.meta}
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
              {(["team", "personal"] as const).map((wsKey) => {
                const ws = workspaces[wsKey];
                const selected = activeWorkspace === wsKey;
                return (
                  <button
                    key={wsKey}
                    type="button"
                    onClick={() => {
                      setActiveWorkspace(wsKey);
                      setWorkspaceMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      selected ? "bg-primary-fixed/50 text-on-primary-fixed" : "hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-on-surface truncate">{ws.name}</p>
                      <p className="text-[10px] text-on-surface-variant">{ws.meta}</p>
                    </div>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant">
                      {ws.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 10-Module Navigation */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {TEN_MODULES_GROUPS.map((section) => (
            <div key={section.group}>
              {!collapsed && (
                <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-outline">
                  {section.group}
                </div>
              )}
              <nav className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive =
                    item.href === "/dashboard" && pathname === "/dashboard"
                      ? true
                      : item.href === "/people-discovery" && pathname === "/people-discovery"
                      ? true
                      : item.href === pathname;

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
                        className={`w-full flex items-center ${
                          collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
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
                      className={`flex items-center ${
                        collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                      } rounded-lg text-xs font-semibold transition-all ${
                        isActive
                          ? "bg-primary text-on-primary shadow-xs"
                          : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`material-symbols-outlined text-[18px] shrink-0 ${
                            isActive ? "text-on-primary" : "text-outline"
                          }`}
                          data-weight={isActive ? "fill" : undefined}
                        >
                          {item.icon}
                        </span>
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </div>
                      {!collapsed && item.badge && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                            isActive ? "bg-white/20 text-white" : item.badgeColor
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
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
              title={collapsed ? "Alex Rivera · Settings" : undefined}
            >
              <div className="relative shrink-0">
                <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-xs ring-2 ring-white">
                  AR
                </div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-1 ring-white" />
              </div>
              {!collapsed && (
                <div className="truncate">
                  <p className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                    Alex Rivera
                  </p>
                  <p className="text-[10px] text-on-surface-variant truncate">
                    alex.rivera@acmegrowth.io
                  </p>
                </div>
              )}
            </Link>

            {!collapsed && (
              <Link
                href="/settings"
                className="p-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
                title="Settings & Billing"
              >
                <span className="material-symbols-outlined text-base">settings</span>
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
