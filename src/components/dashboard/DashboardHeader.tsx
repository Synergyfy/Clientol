"use client";

import Link from "next/link";
import { useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { getInitials } from "@/lib/display";
import { updatePlatformAdminState } from "@/lib/demo/demo-api";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";

interface DashboardHeaderProps {
  title?: string;
  subtitle?: string;
  onOpenMore?: () => void;
}

export default function DashboardHeader({
  title = "Overview",
  subtitle = "Live Prospecting & Data Intelligence",
  onOpenMore,
}: DashboardHeaderProps) {
  const { user, workspace, isDemoMode } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const adminNotifications = platformUser?.notifications ?? [];
  const unreadCount = adminNotifications.filter((notification) => !notification.read).length;
  const creditBalance = platformUser?.creditsBalance ?? null;
  const insufficientCredits = creditBalance !== null && creditBalance <= 0;

  const markNotificationsRead = () => {
    if (!platformUser || unreadCount === 0) return;
    updatePlatformAdminState((state) => {
      const target = state.users.find((candidate) => candidate.id === platformUser.id);
      if (target) {
        target.notifications = target.notifications.map((notification) => ({
          ...notification,
          read: true,
        }));
        state.auditLog.unshift({
          id: `notification-read-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
          kind: "notification",
          action: "notifications_marked_read",
          targetId: target.id,
          targetName: target.business.name,
          actor: target.email,
          detail: `Marked ${unreadCount} demo in-app notification(s) as read.`,
        });
      }
    });
  };

  return (
    <header className="sticky top-0 z-30 h-13 sm:h-16 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant/20 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
      {/* Mobile Top Header (Opay/Palmpay Compact Style) — no hamburger, logo only */}
      <div className="flex items-center gap-1.5 lg:hidden min-w-0">
        <Link href="/dashboard" className="flex items-center gap-1.5 min-w-0">
          <div className="w-6 h-6 rounded-md bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-xs">
            <span className="material-symbols-outlined text-sm" data-weight="fill">
              bolt
            </span>
          </div>
          <span className="font-extrabold tracking-tight text-sm text-on-surface truncate">
            Clientol
          </span>
        </Link>
      </div>

      {/* Desktop Breadcrumb Header */}
      <div className="hidden lg:flex items-center gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-outline">
            <span>{workspace?.name ?? "Workspace"}</span>
            <span>/</span>
            <span className="text-on-surface font-semibold truncate">{title}</span>
          </div>
          <h1 className="text-sm sm:text-base font-extrabold text-on-surface truncate">
            {subtitle}
          </h1>
        </div>
      </div>

      {/* Center: Command / Omnibox Search (Desktop only) */}
      <div className="hidden md:flex items-center flex-1 max-w-md mx-4">
        <div
          className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-surface-container-low border text-xs transition-all ${
            searchFocused
              ? "border-primary ring-2 ring-primary/10 bg-white"
              : "border-outline-variant/30 hover:border-outline-variant"
          }`}
        >
          <span className="material-symbols-outlined text-outline text-lg">search</span>
          <input
            type="text"
            placeholder="Search leads, companies, verified emails..."
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            className="w-full bg-transparent border-none outline-hidden text-on-surface placeholder:text-outline text-xs"
          />
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-surface-container border border-outline-variant/40 text-[10px] font-mono font-medium text-outline">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Right Actions: Compact Credit Pill & Profile Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Mobile secondary navigation trigger */}
        {onOpenMore ? (
          <button
            type="button"
            onClick={onOpenMore}
            className="md:hidden w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
            title="More navigation"
            aria-label="Open more navigation"
          >
            <span className="material-symbols-outlined text-xl">apps</span>
          </button>
        ) : (
          <Link
            href="/people-discovery"
            className="md:hidden w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
            title="Find clients"
          >
            <span className="material-symbols-outlined text-xl">person_search</span>
          </Link>
        )}

        {/* Compact Credit Pill */}
        <Link
          href="/settings#billing"
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border hover:bg-surface-container transition-colors text-[11px] font-bold shadow-2xs ${
            insufficientCredits
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-surface-container-low border-outline-variant/30 text-primary"
          }`}
          title={
            creditBalance !== null
              ? "Available credits from shared workspace state"
              : "View subscription and credits"
          }
        >
          <span
            className={`material-symbols-outlined text-[13px] ${
              insufficientCredits ? "text-red-600" : "text-primary"
            }`}
            data-weight="fill"
          >
            bolt
          </span>
          <span>
            {creditBalance !== null
              ? creditBalance.toLocaleString("en-US")
              : "Credits"}
          </span>
        </Link>

        {/* Desktop Quick Action */}
        <Link
          href="/people-discovery"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-xs transition-all active:scale-98"
        >
          <span className="material-symbols-outlined text-sm">person_add</span>
          <span>Reveal Leads</span>
        </Link>

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface transition-colors relative"
            aria-label="Notifications"
          >
            <span className="material-symbols-outlined text-xl">notifications</span>
            {unreadCount > 0 ? (
              <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-error ring-2 ring-white" />
            ) : null}
          </button>

          {/* Notifications Dropdown Preview */}
          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-lg p-3 z-50 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20">
                <span className="text-xs font-bold text-on-surface">Live Intelligence</span>
                <button
                  type="button"
                  onClick={markNotificationsRead}
                  disabled={unreadCount === 0}
                  className="text-[10px] font-semibold text-primary hover:underline disabled:text-outline disabled:no-underline disabled:cursor-default cursor-pointer"
                >
                  Mark read
                </button>
              </div>
              <div className="divide-y divide-outline-variant/10 max-h-60 overflow-y-auto mt-1">
                {adminNotifications.map((notification) => (
                  <div key={notification.id} className="py-2 flex items-start gap-2">
                    <div className="w-5 h-5 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center shrink-0 mt-0.5">
                      <span className="material-symbols-outlined text-[11px]">mail</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-on-surface truncate">
                        {notification.subject}
                        {!notification.read ? (
                          <span className="ml-1 text-[9px] font-bold text-primary">NEW</span>
                        ) : null}
                      </p>
                      <p className="text-[10px] text-on-surface-variant line-clamp-2">
                        {notification.message}
                      </p>
                      <p className="text-[9px] text-outline">
                        Demo notification · {new Date(notification.createdAt).toLocaleString("en-GB")}
                      </p>
                    </div>
                  </div>
                ))}
                {isDemoMode ? (
                  <>
                    <div className="py-2 flex items-start gap-2">
                      <div className="w-5 h-5 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0 mt-0.5">
                        <span className="material-symbols-outlined text-[11px]" data-weight="fill">
                          check_circle
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">
                          Elena Rostova dial revealed
                        </p>
                        <p className="text-[10px] text-on-surface-variant truncate">
                          VP Engineering at FinScale (+44 20 7946 0912)
                        </p>
                      </div>
                    </div>
                    <div className="py-2 flex items-start gap-2">
                      <div className="w-5 h-5 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center shrink-0 mt-0.5">
                        <span className="material-symbols-outlined text-[11px]">mark_email_read</span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">
                          Marcus Vance replied
                        </p>
                        <p className="text-[10px] text-on-surface-variant truncate">
                          Responded to Q4 Engineering Scalability
                        </p>
                      </div>
                    </div>
                  </>
                ) : null}
                {!isDemoMode && adminNotifications.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-on-surface-variant">
                    No notifications.
                  </p>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar */}
        <Link
          href="/settings"
          className="flex items-center p-0.5 rounded-full hover:ring-2 hover:ring-primary/20 transition-all"
          title={user?.display_name ?? "Account settings"}
        >
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs shadow-2xs">
            {getInitials(user?.display_name)}
          </div>
        </Link>
      </div>
    </header>
  );
}
