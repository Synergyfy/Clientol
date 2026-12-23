import type { MailboxAccount } from "@/lib/mailbox-types";
import type { SenderAccount } from "@/lib/sender-account-types";

export type ManagedEmailStatus = "ready" | "preparing" | "restricted";

export interface ManagedEmailReadiness {
  status: ManagedEmailStatus;
  label: "Ready" | "Preparing" | "Restricted";
  headline: string;
  description: string;
  identityLabel: string | null;
  canSend: boolean;
}

export function formatSenderIdentity(account: SenderAccount | null): string | null {
  if (!account) return null;
  return account.from_name
    ? `${account.from_name} · ${account.from_email}`
    : account.from_email;
}

export function getManagedSenderReadiness(
  accounts: SenderAccount[],
  isDemoMode: boolean
): ManagedEmailReadiness {
  const active = accounts.filter((account) => account.account_status === "active");
  const connected = active.filter(
    (account) => account.connection_status === "connected"
  );
  const preferred =
    connected.find(
      (account) => isDemoMode || String(account.identity_status) === "verified"
    ) ??
    connected[0] ??
    active[0] ??
    null;
  const identityLabel = formatSenderIdentity(preferred);

  if (accounts.length === 0) {
    return {
      status: "preparing",
      label: "Preparing",
      headline: "Preparing your sending setup",
      description:
        "Clientol is still setting up managed email for this workspace. You can prepare a campaign, but sending stays unavailable until setup is ready.",
      identityLabel: null,
      canSend: false,
    };
  }

  if (
    connected.length > 0 &&
    (isDemoMode ||
      connected.some(
        (account) => String(account.identity_status) === "verified"
      ))
  ) {
    return {
      status: "ready",
      label: "Ready",
      headline: "Ready — Clientol can send approved campaigns",
      description: isDemoMode
        ? "Demo mode: Clientol simulates sending and delivery processing. No real email is sent."
        : "Clientol manages the sending identity, email infrastructure and follow-ups for approved campaigns.",
      identityLabel,
      canSend: true,
    };
  }

  const restricted = accounts.some(
    (account) =>
      account.account_status === "suspended" ||
      account.connection_status === "failed"
  );
  if (restricted) {
    return {
      status: "restricted",
      label: "Restricted",
      headline: "Sending is unavailable right now",
      description:
        "Clientol has paused sending for this workspace while the sending setup is reviewed. You can still review leads, messages and replies.",
      identityLabel,
      canSend: false,
    };
  }

  return {
    status: "preparing",
    label: "Preparing",
    headline: "Preparing your sending setup",
    description:
      "Clientol is still completing the managed sending identity. Sending stays unavailable until setup is ready.",
    identityLabel,
    canSend: false,
  };
}

export function getManagedReplyReadiness(
  accounts: MailboxAccount[],
  isDemoMode: boolean
): ManagedEmailReadiness {
  const active = accounts.filter((account) => account.account_status === "active");
  const connected = active.filter(
    (account) => account.connection_status === "connected"
  );
  const preferred = connected[0] ?? active[0] ?? null;
  const identityLabel = preferred
    ? `${preferred.name} · ${preferred.username ?? preferred.mailbox}`
    : null;

  if (accounts.length === 0) {
    return {
      status: "preparing",
      label: "Preparing",
      headline: "Preparing reply routing",
      description:
        "Clientol is still setting up reply routing for this workspace. Replies will appear in Messages once it is ready.",
      identityLabel: null,
      canSend: false,
    };
  }

  if (connected.length > 0) {
    return {
      status: "ready",
      label: "Ready",
      headline: "Replies are routed to Messages",
      description: isDemoMode
        ? "Demo mode: retrieved replies are simulated and clearly marked in Messages."
        : "Clientol checks the managed reply inbox and places campaign replies in Messages for you.",
      identityLabel,
      canSend: true,
    };
  }

  if (
    accounts.some(
      (account) =>
        account.account_status === "suspended" ||
        account.connection_status === "failed"
    )
  ) {
    return {
      status: "restricted",
      label: "Restricted",
      headline: "Reply routing is unavailable right now",
      description:
        "Clientol has paused reply routing for this workspace while the setup is reviewed. Existing conversations remain available in Messages.",
      identityLabel,
      canSend: false,
    };
  }

  return {
    status: "preparing",
    label: "Preparing",
    headline: "Preparing reply routing",
    description:
      "Clientol is still setting up reply routing. Replies will appear in Messages once it is ready.",
    identityLabel,
    canSend: false,
  };
}

export function managedStatusClasses(status: ManagedEmailStatus): string {
  if (status === "ready") {
    return "border-emerald-200 bg-emerald-50 text-emerald-900";
  }
  if (status === "restricted") {
    return "border-error/25 bg-error-container/20 text-error";
  }
  return "border-amber-200 bg-amber-50 text-amber-900";
}

export function managedStatusDot(status: ManagedEmailStatus): string {
  if (status === "ready") return "bg-emerald-500";
  if (status === "restricted") return "bg-error";
  return "bg-amber-500";
}
