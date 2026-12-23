"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useClerk } from "@clerk/nextjs";

import {
  clearWorkspaceSelection,
  useWorkspace,
} from "@/components/providers/WorkspaceProvider";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import { usePlatformFeatureFlags } from "@/lib/demo/platform-settings-hooks";
import {
  getMonthlyPriceUsd,
  getPlanCatalogItem,
  PLATFORM_USAGE_LABELS,
  type PlatformCreditEvent,
  type PlatformPaymentEvent,
  type PlatformSubscriptionStatus,
  type PlatformUserRecord,
  type PlatformPaymentStatus,
} from "@/lib/demo/platform-admin-data";
import type { MeResponse, WorkspaceSummary } from "@/lib/api-types";
import { formatRole, getInitials } from "@/lib/display";
import type { MailboxAccount } from "@/lib/mailbox-types";
import {
  canReadMailboxAccounts,
  canReadSenderAccounts,
} from "@/lib/permissions";
import type { SenderAccount } from "@/lib/sender-account-types";

type SettingsSection = "overview" | "billing" | "profile" | "security";

const SECTIONS: Array<{
  value: SettingsSection;
  label: string;
  shortLabel: string;
  icon: string;
}> = [
  {
    value: "overview",
    label: "Overview",
    shortLabel: "Overview",
    icon: "dashboard",
  },
  {
    value: "billing",
    label: "Subscription & Credits",
    shortLabel: "Subscription",
    icon: "payments",
  },
  {
    value: "profile",
    label: "Account Profile",
    shortLabel: "Profile",
    icon: "account_circle",
  },
  {
    value: "security",
    label: "Security & Connected Accounts",
    shortLabel: "Security",
    icon: "shield",
  },
];

const SUBSCRIPTION_STATUS_LABELS: Record<PlatformSubscriptionStatus, string> = {
  free_trial: "Free trial",
  active: "Active",
  past_due: "Past due",
  cancelled: "Cancelled",
  expired: "Expired",
};

const SUBSCRIPTION_STATUS_STYLES: Record<PlatformSubscriptionStatus, string> = {
  free_trial: "bg-primary-fixed text-on-primary-fixed-variant",
  active: "bg-secondary-fixed text-on-secondary-fixed-variant",
  past_due: "bg-error-container/40 text-error",
  cancelled: "bg-surface-container-high text-on-surface-variant",
  expired: "bg-surface-container text-on-surface-variant",
};

const PAYMENT_STATUS_LABELS: Record<PlatformPaymentStatus, string> = {
  paid: "Paid",
  pending: "Pending - not completed",
  failed: "Failed",
  not_applicable: "Not applicable",
};

const PAYMENT_STATUS_STYLES: Record<PlatformPaymentStatus, string> = {
  paid: "bg-secondary-fixed text-on-secondary-fixed-variant",
  pending: "bg-amber-50 text-amber-900",
  failed: "bg-error-container/40 text-error",
  not_applicable: "bg-surface-container text-on-surface-variant",
};

const CREDIT_EVENT_LABELS: Record<PlatformCreditEvent["type"], string> = {
  consumed: "Consumed",
  allocated: "Allocated",
  adjustment: "Adjustment",
};

const CREDIT_EVENT_STYLES: Record<PlatformCreditEvent["type"], string> = {
  consumed: "bg-surface-container-high text-on-surface-variant",
  allocated: "bg-secondary-fixed text-on-secondary-fixed-variant",
  adjustment: "bg-primary-fixed text-on-primary-fixed-variant",
};

const PAYMENT_EVENT_LABELS: Record<PlatformPaymentEvent["status"], string> = {
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

const PAYMENT_EVENT_STYLES: Record<PlatformPaymentEvent["status"], string> = {
  paid: "bg-secondary-fixed text-on-secondary-fixed-variant",
  failed: "bg-error-container/40 text-error",
  cancelled: "bg-surface-container-high text-on-surface-variant",
};

function formatDate(
  value: string | null | undefined,
  fallback = "Not recorded"
): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
}

function formatDateOnly(
  value: string | null | undefined,
  fallback = "Not scheduled"
): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function resolveSection(): SettingsSection {
  if (typeof window === "undefined") return "overview";
  const hash = window.location.hash.replace("#", "").trim().toLowerCase();
  const query = new URLSearchParams(window.location.search)
    .get("tab")
    ?.trim()
    .toLowerCase();
  const requested = hash || query || "overview";
  if (requested === "billing") return "billing";
  if (requested === "profile" || requested === "general" || requested === "account")
    return "profile";
  if (requested === "security" || requested === "connected")
    return "security";
  return "overview";
}

function connectionLabel(status: string): string {
  switch (status) {
    case "connected":
      return "Connected";
    case "pending_configuration":
      return "Pending configuration";
    case "failed":
      return "Failed";
    case "untested":
      return "Untested";
    default:
      return status;
  }
}

function connectionStyle(status: string): string {
  if (status === "connected")
    return "bg-secondary-fixed text-on-secondary-fixed-variant";
  if (status === "failed" || status === "pending_configuration")
    return "bg-error-container/40 text-error";
  return "bg-surface-container-high text-on-surface-variant";
}

export default function SettingsWorkspace() {
  const {
    api,
    user,
    workspace,
    workspaces,
    isDemoMode,
    exitDemoMode,
  } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();
  const { isEnabled } = usePlatformFeatureFlags();
  const { signOut } = useClerk();
  const billingEnabled = isEnabled("subscription_billing");
  const demoUser = isDemoMode ? platformUser : undefined;

  const role = workspace?.role;
  const canReadSenders = canReadSenderAccounts(role);
  const canReadMailboxes = canReadMailboxAccounts(role);

  const [section, setSection] = useState<SettingsSection>("overview");
  const [senderAccounts, setSenderAccounts] = useState<SenderAccount[]>([]);
  const [mailboxAccounts, setMailboxAccounts] = useState<MailboxAccount[]>([]);
  const [connectedLoading, setConnectedLoading] = useState(true);
  const [connectedError, setConnectedError] = useState<string | null>(null);

  useEffect(() => {
    // Deep links such as /settings#billing open the matching section.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSection(resolveSection());
    const handler = () => setSection(resolveSection());
    window.addEventListener("hashchange", handler);
    window.addEventListener("popstate", handler);
    return () => {
      window.removeEventListener("hashchange", handler);
      window.removeEventListener("popstate", handler);
    };
  }, []);

  const selectSection = (next: SettingsSection) => {
    setSection(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}#${next}`
      );
    }
  };

  const loadConnectedAccounts = useCallback(async () => {
    if (!workspace) {
      setConnectedLoading(false);
      return;
    }
    setConnectedLoading(true);
    setConnectedError(null);
    const base = `/workspaces/${workspace.id}`;
    const results = await Promise.allSettled([
      canReadSenders
        ? api.get<SenderAccount[]>(`${base}/sender-accounts`)
        : Promise.resolve(null),
      canReadMailboxes
        ? api.get<MailboxAccount[]>(`${base}/mailbox-accounts`)
        : Promise.resolve(null),
    ]);
    const failures: string[] = [];
    if (results[0].status === "fulfilled") {
      setSenderAccounts(results[0].value ?? []);
    } else {
      setSenderAccounts([]);
      failures.push("sender accounts");
    }
    if (results[1].status === "fulfilled") {
      setMailboxAccounts(results[1].value ?? []);
    } else {
      setMailboxAccounts([]);
      failures.push("inbound mailboxes");
    }
    if (failures.length > 0) {
      setConnectedError(
        `Unable to load ${failures.join(" and ")} metadata.`
      );
    }
    setConnectedLoading(false);
  }, [api, canReadMailboxes, canReadSenders, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadConnectedAccounts();
  }, [loadConnectedAccounts]);

  const handleSignOut = async () => {
    clearWorkspaceSelection();
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    await signOut({ redirectUrl: "/" });
  };

  if (!user && !workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-sm text-on-surface-variant">
        Select or create a workspace to manage your account settings.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
              Settings
            </p>
            <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
              Account, subscription and connected services
            </h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
              Manage your account details, review subscription and credit
              records where available, and inspect connected sending identities
              and mailboxes.
            </p>
          </div>
          {isDemoMode ? (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700">
              Shared demo state
            </span>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-container-low p-1.5 sm:grid-cols-4"
        >
          {SECTIONS.map((item) => {
            const active = section === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectSection(item.value)}
                className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11px] font-bold transition-colors ${
                  active
                    ? "bg-surface-container-lowest text-on-surface shadow-sm"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {section === "overview" ? (
        <OverviewSection
          user={user}
          workspace={workspace}
          workspaces={workspaces}
          demoUser={demoUser}
          isDemoMode={isDemoMode}
          billingEnabled={billingEnabled}
          senderCount={senderAccounts.length}
          mailboxCount={mailboxAccounts.length}
          connectedLoading={connectedLoading}
          connectedError={connectedError}
          canReadSenders={canReadSenders}
          canReadMailboxes={canReadMailboxes}
          onSection={selectSection}
          onRetryConnected={() => void loadConnectedAccounts()}
        />
      ) : null}

      {section === "billing" ? (
        <BillingSection
          demoUser={demoUser}
          isDemoMode={isDemoMode}
          billingEnabled={billingEnabled}
        />
      ) : null}

      {section === "profile" ? (
        <ProfileSection
          user={user}
          workspace={workspace}
          workspaces={workspaces}
        />
      ) : null}

      {section === "security" ? (
        <SecuritySection
          user={user}
          workspace={workspace}
          demoUser={demoUser}
          isDemoMode={isDemoMode}
          canReadSenders={canReadSenders}
          canReadMailboxes={canReadMailboxes}
          senderAccounts={senderAccounts}
          mailboxAccounts={mailboxAccounts}
          connectedLoading={connectedLoading}
          connectedError={connectedError}
          onRetry={() => void loadConnectedAccounts()}
          onSignOut={() => void handleSignOut()}
        />
      ) : null}
    </div>
  );
}

function OverviewSection({
  user,
  workspace,
  workspaces,
  demoUser,
  isDemoMode,
  billingEnabled,
  senderCount,
  mailboxCount,
  connectedLoading,
  connectedError,
  canReadSenders,
  canReadMailboxes,
  onSection,
  onRetryConnected,
}: {
  user: MeResponse | null;
  workspace: WorkspaceSummary | null;
  workspaces: WorkspaceSummary[];
  demoUser?: PlatformUserRecord;
  isDemoMode: boolean;
  billingEnabled: boolean;
  senderCount: number;
  mailboxCount: number;
  connectedLoading: boolean;
  connectedError: string | null;
  canReadSenders: boolean;
  canReadMailboxes: boolean;
  onSection: (section: SettingsSection) => void;
  onRetryConnected: () => void;
}) {
  const plan = demoUser ? getPlanCatalogItem(demoUser.subscriptionPlan) : null;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-fixed text-sm font-extrabold text-on-primary-fixed-variant">
              {getInitials(user?.display_name)}
            </div>
            <div className="min-w-0">
              <p className="break-words text-sm font-extrabold text-on-surface">
                {user?.display_name ?? "Account"}
              </p>
              <p className="break-all text-[11px] text-on-surface-variant">
                {user?.email ?? "Email not available"}
              </p>
              <p className="mt-0.5 text-[10px] text-on-surface-variant">
                {workspace
                  ? `${workspace.name} - ${formatRole(workspace.role)}`
                  : "No active workspace"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSection("profile")}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            View profile
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-on-surface">
                Subscription &amp; credits
              </h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Shared plan and credit record where available.
              </p>
            </div>
            <span
              className="material-symbols-outlined text-[20px] text-primary"
              aria-hidden="true"
            >
              payments
            </span>
          </div>
          {!billingEnabled && isDemoMode ? (
            <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
              Subscription and billing views are disabled for this demo
              customer by a platform demo feature setting.
            </p>
          ) : demoUser ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface">
                  {demoUser.subscriptionPlan} plan
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${SUBSCRIPTION_STATUS_STYLES[demoUser.subscriptionStatus]}`}
                >
                  {SUBSCRIPTION_STATUS_LABELS[demoUser.subscriptionStatus]}
                </span>
              </div>
              <p className="mt-2 text-lg font-extrabold text-on-surface">
                {demoUser.creditsBalance.toLocaleString("en-US")}{" "}
                <span className="text-[11px] font-semibold text-on-surface-variant">
                  credits available
                </span>
              </p>
              <p className="text-[10px] text-on-surface-variant">
                {demoUser.creditsConsumed.toLocaleString("en-US")} consumed of{" "}
                {demoUser.creditsAllocated.toLocaleString("en-US")} allocated
                (demo record)
              </p>
              {plan ? (
                <p className="mt-1 text-[10px] text-on-surface-variant">
                  Plan catalog: {plan.features.slice(0, 2).join(", ")}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
              The current API does not expose a subscription or credit balance
              record for this session. No plan or balance is estimated here.
            </p>
          )}
          <button
            type="button"
            onClick={() => onSection("billing")}
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Open subscription &amp; credits
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </button>
        </section>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-on-surface">
                Security &amp; connected accounts
              </h3>
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Sending identities, mailboxes and sign-in status.
              </p>
            </div>
            <span
              className="material-symbols-outlined text-[20px] text-primary"
              aria-hidden="true"
            >
              shield
            </span>
          </div>
          {connectedLoading ? (
            <div className="mt-3 space-y-2">
              <div className="h-8 animate-pulse rounded-lg bg-surface-container-low" />
              <div className="h-8 animate-pulse rounded-lg bg-surface-container-low" />
            </div>
          ) : connectedError ? (
            <div className="mt-3 space-y-2 text-[11px] text-error">
              <p>{connectedError}</p>
              <button
                type="button"
                onClick={onRetryConnected}
                className="min-h-8 rounded-lg border border-outline-variant/35 px-2.5 font-semibold text-on-surface"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-1.5 text-[11px] text-on-surface-variant">
              <p>
                Sender accounts:{" "}
                <strong className="text-on-surface">
                  {canReadSenders ? senderCount : "Not visible for your role"}
                </strong>
              </p>
              <p>
                Inbound mailboxes:{" "}
                <strong className="text-on-surface">
                  {canReadMailboxes ? mailboxCount : "Not visible for your role"}
                </strong>
              </p>
              <p className="text-[10px]">
                Connection status and tests are available from the connected
                account pages.
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => onSection("security")}
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Open security &amp; connections
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </button>
        </section>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:col-span-2">
          <h3 className="text-sm font-extrabold text-on-surface">
            Workspace &amp; business settings
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
            Business details and Ideal Customer Profile settings stay in their
            existing customer experiences and are not duplicated here.
            {workspaces.length > 1
              ? ` You have access to ${workspaces.length} workspaces.`
              : ""}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Link
              href="/business"
              className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
            >
              Business Profile &amp; Services
              <span className="mt-0.5 block text-[10px] font-normal text-on-surface-variant">
                Profile, services and offering details
              </span>
            </Link>
            <Link
              href="/business?tab=icp"
              className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
            >
              Ideal Clients / ICP
              <span className="mt-0.5 block text-[10px] font-normal text-on-surface-variant">
                Target industries, countries and sizes
              </span>
            </Link>
            <Link
              href="/workspace"
              className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
            >
              Workspace selection
              <span className="mt-0.5 block text-[10px] font-normal text-on-surface-variant">
                Switch or create a workspace
              </span>
            </Link>
          </div>
        </section>
      </div>

      <p className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
        {isDemoMode
          ? "Demo workspace: subscription, credit, usage and payment records come from the shared demo dataset used by discovery unlock, dashboard and header. No purchase checkout is connected."
          : "The current API exposes read-only account identity and connected account metadata. Subscription, credit purchase and profile update endpoints are not connected in this environment, so no values are fabricated."}
      </p>
    </div>
  );
}

function BillingSection({
  demoUser,
  isDemoMode,
  billingEnabled,
}: {
  demoUser?: PlatformUserRecord;
  isDemoMode: boolean;
  billingEnabled: boolean;
}) {
  if (!billingEnabled && isDemoMode) {
    return (
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Subscription &amp; credits unavailable
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
          Subscription and billing views are disabled for this demo customer
          workspace by a Platform Admin demo feature setting. This is a
          frontend display gate only; it does not change plans, credits or
          entitlements.
        </p>
      </section>
    );
  }

  if (!demoUser) {
    return (
      <section className="space-y-3 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Subscription &amp; credits are not available from the current API
        </h3>
        <p className="text-[11px] leading-relaxed text-on-surface-variant">
          This environment does not expose subscription status, plan
          entitlements, credit balance, usage history, invoices or payment
          events through the customer API. To avoid misleading information, no
          plan, balance, package or checkout is shown here.
        </p>
        <p className="text-[11px] leading-relaxed text-on-surface-variant">
          {isDemoMode
            ? "No demo subscription record is linked to the current demo account."
            : "For billing or plan questions, use the Help & Support area."}
        </p>
        <Link
          href="/help"
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary"
        >
          Open Help &amp; Support
        </Link>
      </section>
    );
  }

  const plan = getPlanCatalogItem(demoUser.subscriptionPlan);
  const price = getMonthlyPriceUsd(demoUser);
  const usagePercent =
    demoUser.creditsAllocated > 0
      ? Math.min(
          100,
          Math.round(
            (demoUser.creditsConsumed / demoUser.creditsAllocated) * 100
          )
        )
      : 0;
  const creditEvents = [...(demoUser.creditEvents ?? [])].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const paymentHistory = [...(demoUser.paymentHistory ?? [])].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const usageEvents = [...(demoUser.usageEvents ?? [])].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const usageEntries = Object.entries(demoUser.usage) as Array<
    [keyof typeof demoUser.usage, number]
  >;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-extrabold text-on-surface">
                Subscription
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${SUBSCRIPTION_STATUS_STYLES[demoUser.subscriptionStatus]}`}
              >
                {SUBSCRIPTION_STATUS_LABELS[demoUser.subscriptionStatus]}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${PAYMENT_STATUS_STYLES[demoUser.paymentStatus]}`}
              >
                Payment: {PAYMENT_STATUS_LABELS[demoUser.paymentStatus]}
              </span>
            </div>
            <p className="mt-1 text-lg font-extrabold text-on-surface">
              {demoUser.subscriptionPlan} plan
            </p>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              {demoUser.billingInterval === "annual" ? "Annual" : "Monthly"}{" "}
              billing interval - {demoUser.currency ?? "USD"}
            </p>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant">
              {plan.description}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Demo catalog price
            </p>
            <p className="text-sm font-extrabold text-on-surface">
              {demoUser.currency ?? "USD"} {price.toLocaleString("en-US")}
              <span className="text-[10px] font-normal text-on-surface-variant">
                {" "}
                / month
              </span>
            </p>
          </div>
        </div>

        {demoUser.paymentFailureReason ? (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-error/25 bg-error-container/25 px-3 py-2.5 text-[11px] text-on-error-container"
          >
            Payment attention: {demoUser.paymentFailureReason}
          </p>
        ) : null}

        <dl className="mt-3 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Renewal
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {formatDateOnly(demoUser.renewalDate, "Not scheduled")}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Subscription start
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {formatDateOnly(demoUser.subscriptionStartDate)}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Trial / cancellation
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {demoUser.trialExpiresAt
                ? `Trial ends ${formatDateOnly(demoUser.trialExpiresAt)}`
                : demoUser.cancellationDate
                  ? `Cancelled ${formatDateOnly(demoUser.cancellationDate)}`
                  : "Not recorded"}
            </dd>
          </div>
        </dl>

        <div className="mt-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Recorded plan features (demo catalog)
          </p>
          <ul className="mt-1.5 grid grid-cols-1 gap-1 text-[11px] text-on-surface-variant sm:grid-cols-2">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-start gap-1.5">
                <span
                  className="material-symbols-outlined mt-0.5 text-[14px] text-primary"
                  aria-hidden="true"
                >
                  check_circle
                </span>
                {feature}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Credits and usage
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Shared demo credit balance used by discovery unlock, the dashboard
              and the header. Purchases are not available here.
            </p>
          </div>
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            Demo record
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Available
            </p>
            <p className="mt-1 text-2xl font-extrabold text-on-surface">
              {demoUser.creditsBalance.toLocaleString("en-US")}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Consumed
            </p>
            <p className="mt-1 text-2xl font-extrabold text-on-surface">
              {demoUser.creditsConsumed.toLocaleString("en-US")}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Allocated
            </p>
            <p className="mt-1 text-2xl font-extrabold text-on-surface">
              {demoUser.creditsAllocated.toLocaleString("en-US")}
            </p>
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-[10px] font-semibold text-on-surface-variant">
            <span>Consumed share of allocation</span>
            <span>
              {demoUser.creditsConsumed.toLocaleString("en-US")} /{" "}
              {demoUser.creditsAllocated.toLocaleString("en-US")} (
              {usagePercent}%)
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-container">
            <div
              className={`h-full rounded-full ${
                usagePercent >= 100 ? "bg-error" : "bg-primary"
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>

        <div className="mt-3 space-y-2">
          <h4 className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Credit history
          </h4>
          {creditEvents.length === 0 ? (
            <p className="rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
              No credit transactions are recorded in the shared demo state.
            </p>
          ) : (
            <ul className="space-y-2">
              {creditEvents.map((event) => {
                const signedAmount =
                  event.type === "consumed"
                    ? `-${Math.abs(event.amount).toLocaleString("en-US")}`
                    : event.amount >= 0
                      ? `+${event.amount.toLocaleString("en-US")}`
                      : event.amount.toLocaleString("en-US");
                return (
                  <li
                    key={event.id}
                    className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-on-surface">
                          {event.reason ??
                            CREDIT_EVENT_LABELS[event.type]}
                        </p>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          {formatDate(event.timestamp)}
                          {event.actor ? ` - ${event.actor}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CREDIT_EVENT_STYLES[event.type]}`}
                        >
                          {CREDIT_EVENT_LABELS[event.type]}
                        </span>
                        <p className="mt-1 text-xs font-extrabold text-on-surface">
                          {signedAmount}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-4">
          <h4 className="text-[10px] font-bold uppercase tracking-wide text-outline">
            Usage by category (recorded demo counts)
          </h4>
          <p className="mt-0.5 text-[10px] leading-relaxed text-on-surface-variant">
            These are recorded activity counts, not a per-action credit cost
            table. Different actions are not assumed to have the same cost.
          </p>
          <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {usageEntries.map(([metric, count]) => (
              <li
                key={metric}
                className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant/20 bg-surface-container-low px-2.5 py-2 text-[11px]"
              >
                <span className="text-on-surface-variant">
                  {PLATFORM_USAGE_LABELS[metric]}
                </span>
                <span className="font-bold text-on-surface">
                  {count.toLocaleString("en-US")}
                </span>
              </li>
            ))}
          </ul>
          {usageEvents.length > 0 ? (
            <details className="group mt-2 rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
              <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 text-[11px] font-bold text-on-surface [&::-webkit-details-marker]:hidden">
                Recent usage events ({usageEvents.length})
                <span
                  className="material-symbols-outlined text-[17px] text-outline transition-transform group-open:rotate-180"
                  aria-hidden="true"
                >
                  expand_more
                </span>
              </summary>
              <ul className="space-y-1.5 border-t border-outline-variant/20 p-3">
                {usageEvents.slice(0, 12).map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-1.5 text-[10px]"
                  >
                    <span className="font-semibold text-on-surface">
                      {PLATFORM_USAGE_LABELS[event.metric]}: +{event.amount}
                    </span>
                    <span className="text-on-surface-variant">
                      {formatDate(event.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Buy credits and plan changes
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
          Credit purchase, checkout and subscription plan change are not
          available in this environment. No payment provider or checkout
          endpoint is connected and no packages, prices or purchase actions are
          simulated. No credits are deducted or granted here.
        </p>
        <Link
          href="/help"
          className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
        >
          Contact billing support
        </Link>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Billing history
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          Recorded demo payment events only. Pending payments are not labelled
          as completed.
        </p>
        {paymentHistory.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
            No payment events are recorded.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {paymentHistory.map((event) => (
              <li
                key={event.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-on-surface">
                      {event.description}
                    </p>
                    <p className="mt-0.5 text-[10px] text-on-surface-variant">
                      {formatDate(event.timestamp)}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${PAYMENT_EVENT_STYLES[event.status]}`}
                    >
                      {PAYMENT_EVENT_LABELS[event.status]}
                    </span>
                    <p className="mt-1 text-xs font-extrabold text-on-surface">
                      {demoUser.currency ?? "USD"}{" "}
                      {event.amountUsd.toLocaleString("en-US")}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ProfileSection({
  user,
  workspace,
  workspaces,
}: {
  user: MeResponse | null;
  workspace: WorkspaceSummary | null;
  workspaces: WorkspaceSummary[];
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary-fixed text-base font-extrabold text-on-primary-fixed-variant">
              {getInitials(user?.display_name)}
            </div>
            <div className="min-w-0">
              <h3 className="break-words text-base font-extrabold text-on-surface">
                {user?.display_name ?? "Account"}
              </h3>
              <p className="break-all text-[11px] text-on-surface-variant">
                {user?.email ?? "Email not available"}
              </p>
              <span className="mt-1 inline-flex rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                Account status: {user?.status ?? "Not available"}
              </span>
            </div>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Display name
            </dt>
            <dd className="mt-1 break-words font-semibold text-on-surface">
              {user?.display_name || "Not recorded"}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Account email
            </dt>
            <dd className="mt-1 break-all font-semibold text-on-surface">
              {user?.email || "Not recorded"}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Account created
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {formatDate(user?.created_at)}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Last recorded sign-in
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {formatDate(user?.last_login_at)}
            </dd>
          </div>
        </dl>

        <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
          Profile editing is not available: the current backend exposes a
          read-only account identity endpoint. No profile name, email or
          preference changes are faked or stored only in the browser.
        </p>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Business and workspace association
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          Your account belongs to the active workspace below. Workspace and
          business details are managed in their existing customer areas.
        </p>
        {workspace ? (
          <dl className="mt-3 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-3">
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                Workspace
              </dt>
              <dd className="mt-1 break-words font-semibold text-on-surface">
                {workspace.name}
              </dd>
            </div>
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                Your role
              </dt>
              <dd className="mt-1 font-semibold text-on-surface">
                {formatRole(workspace.role)}
              </dd>
            </div>
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                Workspace status
              </dt>
              <dd className="mt-1 font-semibold text-on-surface">
                {workspace.status}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-[11px] text-on-surface-variant">
            No active workspace is selected.
          </p>
        )}
        <p className="mt-2 text-[10px] text-on-surface-variant">
          {workspaces.length} accessible workspace
          {workspaces.length === 1 ? "" : "s"} in this session.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/workspace"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Manage workspace selection
          </Link>
          <Link
            href="/business"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Business Profile &amp; Services
          </Link>
          <Link
            href="/business?tab=icp"
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Ideal Clients / ICP
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-extrabold text-on-surface">
          Preferences
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
          The current customer API does not expose profile preference fields.
          No fake controls are shown.
        </p>
        <ul className="mt-3 space-y-2 text-[11px]">
          {[
            ["Time zone", "Not available from the current API"],
            ["Language / locale", "Not available from the current API"],
            [
              "Notification preferences",
              "Not available from the current API; no email notification settings are simulated",
            ],
          ].map(([label, detail]) => (
            <li
              key={label}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-3 py-2.5"
            >
              <span className="font-semibold text-on-surface">{label}</span>
              <span className="text-[10px] text-on-surface-variant">
                {detail}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SecuritySection({
  user,
  workspace,
  demoUser,
  isDemoMode,
  canReadSenders,
  canReadMailboxes,
  senderAccounts,
  mailboxAccounts,
  connectedLoading,
  connectedError,
  onRetry,
  onSignOut,
}: {
  user: MeResponse | null;
  workspace: WorkspaceSummary | null;
  demoUser?: PlatformUserRecord;
  isDemoMode: boolean;
  canReadSenders: boolean;
  canReadMailboxes: boolean;
  senderAccounts: SenderAccount[];
  mailboxAccounts: MailboxAccount[];
  connectedLoading: boolean;
  connectedError: string | null;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Security &amp; authentication
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Account authentication follows the existing Clerk-managed sign-in
              architecture for the customer workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-error/30 px-3.5 text-[11px] font-bold text-error hover:bg-error-container/20"
          >
            <span
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              logout
            </span>
            Sign out
          </button>
        </div>

        <dl className="mt-3 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Account
            </dt>
            <dd className="mt-1 break-all font-semibold text-on-surface">
              {user?.email || "Not available"}
            </dd>
            <dd className="text-[10px] text-on-surface-variant">
              Status: {user?.status ?? demoUser?.accountStatus ?? "Not available"}
            </dd>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Last recorded sign-in
            </dt>
            <dd className="mt-1 font-semibold text-on-surface">
              {formatDate(user?.last_login_at)}
            </dd>
          </div>
          {isDemoMode && demoUser ? (
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                Demo authentication record
              </dt>
              <dd className="mt-1 text-on-surface">
                Provider: {demoUser.authProvider}
              </dd>
              <dd className="text-[10px] text-on-surface-variant">
                Email verification:{" "}
                {demoUser.emailVerified ? "Verified in demo record" : "Not verified"}
              </dd>
            </div>
          ) : null}
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Workspace
            </dt>
            <dd className="mt-1 break-words font-semibold text-on-surface">
              {workspace?.name ?? "No active workspace"}
            </dd>
            <dd className="text-[10px] text-on-surface-variant">
              Role: {workspace ? formatRole(workspace.role) : "Not available"}
            </dd>
          </div>
        </dl>

        <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
          Password changes, multi-factor authentication and active-session
          management are handled by the identity provider. They are not exposed
          through the current Clientol customer API, so no MFA or session
          controls are shown here. Sign out is available above.
        </p>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Workspace sending accounts
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Managed outbound sender identities. Credentials and provider
              secrets are never returned by the API or shown here.
            </p>
          </div>
          <Link
            href="/settings/senders"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Manage senders
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </Link>
        </div>
        {!canReadSenders ? (
          <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
            Your role cannot view sender account metadata.
          </p>
        ) : connectedLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-surface-container-low" />
        ) : connectedError && senderAccounts.length === 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-error/25 bg-error-container/20 p-3 text-[11px] text-error">
            <span>Unable to load sender accounts.</span>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-8 rounded-lg border border-error/25 px-2.5 font-semibold"
            >
              Retry
            </button>
          </div>
        ) : senderAccounts.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
            No workspace sending accounts are configured. Add a managed sender
            account from Connected Accounts when you are ready to prepare
            outreach.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {senderAccounts.map((account) => (
              <li
                key={account.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-on-surface">
                      {account.name}
                    </p>
                    <p className="break-all text-[11px] text-on-surface-variant">
                      {account.from_email}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${connectionStyle(account.connection_status)}`}
                    >
                      {connectionLabel(account.connection_status)}
                    </span>
                    <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                      Account: {account.account_status}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-[10px] text-on-surface-variant">
                  Last tested: {formatDate(account.last_tested_at)}
                  {account.last_failure_message
                    ? ` - ${account.last_failure_message}`
                    : ""}
                </p>
                <p className="mt-0.5 text-[10px] text-on-surface-variant">
                  From address identity status:{" "}
                  {account.identity_status.replaceAll("_", " ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Inbound mailboxes
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Read-only inbound mailbox connections and recorded retrieval
              metadata. No mailbox credentials are shown.
            </p>
          </div>
          <Link
            href="/settings/mailboxes"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            Manage mailboxes
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </Link>
        </div>
        {!canReadMailboxes ? (
          <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
            Your role cannot view inbound mailbox metadata.
          </p>
        ) : connectedLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-surface-container-low" />
        ) : connectedError && mailboxAccounts.length === 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-error/25 bg-error-container/20 p-3 text-[11px] text-error">
            <span>Unable to load inbound mailboxes.</span>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-8 rounded-lg border border-error/25 px-2.5 font-semibold"
            >
              Retry
            </button>
          </div>
        ) : mailboxAccounts.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
            No inbound mailbox accounts are configured. Add a read-only mailbox
            connection from Connected Accounts to retrieve replies.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mailboxAccounts.map((account) => (
              <li
                key={account.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-on-surface">
                      {account.name}
                    </p>
                    <p className="break-all text-[11px] text-on-surface-variant">
                      Mailbox: {account.mailbox} - {account.imap_host}:
                      {account.imap_port}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${connectionStyle(account.connection_status)}`}
                    >
                      {connectionLabel(account.connection_status)}
                    </span>
                    <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                      Account: {account.account_status}
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-[10px] text-on-surface-variant">
                  Last tested: {formatDate(account.last_tested_at)}
                  {account.last_retrieval_at
                    ? ` - Last retrieval: ${formatDate(
                        account.last_retrieval_at
                      )} (${account.last_retrieval_message_count} message${
                        account.last_retrieval_message_count === 1 ? "" : "s"
                      })`
                    : " - No retrieval recorded"}
                </p>
                {account.last_retrieval_error_message ? (
                  <p className="mt-1 text-[10px] text-error">
                    Last retrieval error:{" "}
                    {account.last_retrieval_error_message}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
        Customer SMTP configuration is not introduced here; sender and inbound
        mailbox management remains in the existing managed Connected Accounts
        pages. API key management, OAuth app connections and account deletion
        are not exposed by the current customer API and are not simulated.
        {workspace ? ` Workspace: ${workspace.name}.` : ""}
      </section>
    </div>
  );
}
