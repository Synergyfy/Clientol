"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: string;
}

export interface AdminNavGroup {
  group: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    group: "Operations",
    items: [
      { label: "Admin Dashboard", href: "/super-admin", icon: "monitoring" },
      { label: "User Management", href: "/super-admin/users", icon: "group" },
      { label: "Workspace Management", href: "/super-admin/workspaces", icon: "domain" },
    ],
  },
  {
    group: "Revenue & Usage",
    items: [
      { label: "Subscription & Billing", href: "/super-admin/subscriptions", icon: "credit_card" },
      { label: "Credit & Usage", href: "/super-admin/usage", icon: "toll" },
      { label: "Platform Analytics", href: "/super-admin/analytics", icon: "query_stats" },
    ],
  },
  {
    group: "Infrastructure",
    items: [
      { label: "Business Data Library", href: "/super-admin/data-library", icon: "database" },
      { label: "Platform Intelligence", href: "/super-admin/data-sources", icon: "database" },
      { label: "Outreach & Delivery", href: "/super-admin/outreach", icon: "mark_email_read" },
      { label: "AI & Automation", href: "/super-admin/automation", icon: "memory" },
    ],
  },
  {
    group: "Communications",
    items: [
      { label: "Support & Requests", href: "/super-admin/support", icon: "support_agent" },
      { label: "Announcements", href: "/super-admin/announcements", icon: "campaign" },
    ],
  },
  {
    group: "Governance",
    items: [
      { label: "Security & Audit Logs", href: "/super-admin/security", icon: "shield_lock" },
      { label: "Platform Settings", href: "/super-admin/settings", icon: "tune" },
      { label: "Admin Account & Access", href: "/super-admin/account", icon: "admin_panel_settings" },
    ],
  },
];

interface AdminSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onExit: () => void;
}

export default function AdminSidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onExit,
}: AdminSidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 bg-[#0F172A] text-slate-200 border-r border-slate-800 flex flex-col transition-all duration-200 lg:translate-x-0 ${
          collapsed ? "w-[72px]" : "w-64"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        {/* Brand */}
        <div className="h-16 px-3.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <Link
            href="/super-admin"
            className={`flex items-center gap-2.5 min-w-0 ${
              collapsed ? "justify-center w-full" : ""
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-tertiary text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">
                admin_panel_settings
              </span>
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-bold tracking-tight text-sm text-white block leading-tight">
                  Clientol Admin
                </span>
                <span className="text-[10px] font-semibold text-purple-300 uppercase tracking-wider block">
                  Platform Ops
                </span>
              </div>
            )}
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:flex w-7 h-7 rounded-md items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="Collapse admin sidebar"
            >
              <span className="material-symbols-outlined text-[18px]">
                left_panel_close
              </span>
            </button>
          )}
        </div>

        {/* Navigation */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="hidden lg:flex w-full justify-center py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Expand admin sidebar"
            >
              <span className="material-symbols-outlined text-[18px]">
                left_panel_open
              </span>
            </button>
          )}

          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.group}>
              {!collapsed && (
                <p className="px-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  {group.group}
                </p>
              )}
              <nav className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/super-admin"
                      ? pathname === "/super-admin"
                      : pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center ${
                        collapsed ? "justify-center px-2 py-2.5" : "gap-2.5 px-2.5 py-2"
                      } rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-tertiary text-white shadow-xs"
                          : "text-slate-300 hover:text-white hover:bg-slate-800/80"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px] shrink-0">
                        {item.icon}
                      </span>
                      {!collapsed && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onExit}
            className={`w-full flex items-center ${
              collapsed ? "justify-center" : "gap-2 px-2.5"
            } py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer`}
          >
            <span className="material-symbols-outlined text-[18px]">
              logout
            </span>
            {!collapsed && <span>Exit Admin Portal</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
