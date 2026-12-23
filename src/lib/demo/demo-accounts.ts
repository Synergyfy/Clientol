import type { WorkspaceRole } from "@/lib/api-types";

export const DEMO_ACCOUNT_COOKIE = "clientol_demo_account";
export const DEMO_ACCOUNT_STORAGE_KEY = "clientol_demo_account_id";

export type DemoAccountId = "super_admin" | "platform_user";

export interface DemoAccount {
  id: DemoAccountId;
  displayName: string;
  email: string;
  initials: string;
  role: WorkspaceRole;
  roleLabel: string;
  isSuperAdmin: boolean;
  title: string;
  description: string;
  defaultRoute: string;
  accentColor: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    id: "super_admin",
    displayName: "Elena Vance",
    email: "elena.vance@clientol.io",
    initials: "EV",
    role: "owner",
    roleLabel: "Admin",
    isSuperAdmin: true,
    title: "Clientol Platform Administrator",
    description:
      "Internal Super Admin environment for managing platform users, workspaces, subscriptions, compliance telemetry, and governance.",
    defaultRoute: "/super-admin",
    accentColor: "bg-tertiary text-on-tertiary",
  },
  {
    id: "platform_user",
    displayName: "Maya Chen",
    email: "maya@mayachen.design",
    initials: "MC",
    role: "owner",
    roleLabel: "Graphic Designer",
    isSuperAdmin: false,
    title: "Graphic Designer / Design Studio Owner",
    description:
      "Graphic designer demo workspace showing how Clientol finds businesses that need branding, logos and marketing design, then prepares outreach and manages replies.",
    defaultRoute: "/dashboard",
    accentColor: "bg-primary text-on-primary",
  },
] as const;

const VALID_DEMO_IDS = new Set<string>(DEMO_ACCOUNTS.map((a) => a.id));

export function isDemoModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE !== "false";
}

export function isValidDemoAccountId(
  value: string | null | undefined
): value is DemoAccountId {
  return Boolean(value && VALID_DEMO_IDS.has(value));
}

export function getDemoAccountById(
  id: string | null | undefined
): DemoAccount | null {
  if (!isValidDemoAccountId(id)) return null;
  return DEMO_ACCOUNTS.find((a) => a.id === id) ?? null;
}

export function getActiveDemoAccountId(): DemoAccountId | null {
  if (typeof window === "undefined" || !isDemoModeEnabled()) return null;

  try {
    const stored = window.sessionStorage.getItem(DEMO_ACCOUNT_STORAGE_KEY);
    if (isValidDemoAccountId(stored)) return stored;
  } catch {
    // Ignore storage access failures
  }

  const cookieMatch = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${DEMO_ACCOUNT_COOKIE}=`));
  const cookieVal = cookieMatch?.split("=")[1];
  if (isValidDemoAccountId(cookieVal)) return cookieVal;

  return null;
}

const demoListeners = new Set<() => void>();

export function subscribeDemoAccount(listener: () => void): () => void {
  demoListeners.add(listener);
  return () => {
    demoListeners.delete(listener);
  };
}

function notifyDemoListeners(): void {
  for (const listener of demoListeners) {
    listener();
  }
}

export function setActiveDemoAccount(id: DemoAccountId): void {
  if (typeof window === "undefined" || !isDemoModeEnabled()) return;

  try {
    window.sessionStorage.setItem(DEMO_ACCOUNT_STORAGE_KEY, id);
  } catch {
    // Ignore storage access failures
  }

  document.cookie = `${DEMO_ACCOUNT_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=86400; SameSite=Lax`;
  notifyDemoListeners();
}

export function clearActiveDemoAccount(): void {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(DEMO_ACCOUNT_STORAGE_KEY);
  } catch {
    // Ignore storage access failures
  }

  document.cookie = `${DEMO_ACCOUNT_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
  notifyDemoListeners();
}
