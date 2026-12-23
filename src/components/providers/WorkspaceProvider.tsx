"use client";

import { useAuth } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { ApiError, createApiClient, type ApiClient } from "@/lib/api";
import type { MeResponse, WorkspaceSummary } from "@/lib/api-types";
import {
  clearActiveDemoAccount,
  getActiveDemoAccountId,
  getDemoAccountById,
  isDemoModeEnabled,
  setActiveDemoAccount,
  subscribeDemoAccount,
  type DemoAccount,
  type DemoAccountId,
} from "@/lib/demo/demo-accounts";
import { createDemoApiClient, resetDemoState } from "@/lib/demo/demo-api";

const WORKSPACE_COOKIE = "clientol_workspace";
const APP_ROUTE_PREFIXES = [
  "/dashboard",
  "/people-discovery",
  "/contact-intelligence",
  "/analytics",
  "/settings",
  "/business",
  "/leads",
  "/outreach",
  "/conversations",
  "/opportunities",
  "/help",
  "/super-admin",
  "/workspace",
  "/onboarding",
  "/design-system",
  "/automation",
  "/automation-studio",
];

function isAppPath(pathname: string): boolean {
  return APP_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function readWorkspaceCookie(): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${WORKSPACE_COOKIE}=`;
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice(prefix.length));
  } catch {
    return null;
  }
}

function writeWorkspaceCookie(workspaceId: string): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${WORKSPACE_COOKIE}=${encodeURIComponent(
    workspaceId
  )}; Path=/; Max-Age=2592000; SameSite=Lax${secure}`;
}

export function clearWorkspaceSelection(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${WORKSPACE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function displayError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    if (error.status === 403) {
      return "Your account is not permitted to access this workspace.";
    }
    return error.message;
  }
  return "Unable to reach the Clientol API. Please try again.";
}

interface WorkspaceContextValue {
  api: ApiClient;
  user: MeResponse | null;
  workspaces: WorkspaceSummary[];
  workspace: WorkspaceSummary | null;
  isLoading: boolean;
  error: string | null;
  selectWorkspace: (workspaceId: string) => void;
  createWorkspace: (input: {
    name: string;
    slug?: string;
  }) => Promise<WorkspaceSummary>;
  refresh: () => Promise<void>;
  isDemoMode: boolean;
  demoAccount: DemoAccount | null;
  switchDemoAccount: (id: DemoAccountId) => void;
  exitDemoMode: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export default function WorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const demoAccountId = useSyncExternalStore(
    subscribeDemoAccount,
    getActiveDemoAccountId,
    () => null
  );

  const isDemoMode = Boolean(
    isDemoModeEnabled() && (!isLoaded || !isSignedIn) && demoAccountId
  );
  const demoAccount = useMemo(
    () => (isDemoMode ? getDemoAccountById(demoAccountId) : null),
    [demoAccountId, isDemoMode]
  );

  const realApi = useMemo(() => createApiClient(getToken), [getToken]);
  const demoApi = useMemo(
    () => (demoAccount ? createDemoApiClient(demoAccount) : null),
    [demoAccount]
  );
  const api = demoApi ?? realApi;

  const [user, setUser] = useState<MeResponse | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const load = useCallback(async () => {
    const canLoadReal = isLoaded && isSignedIn;
    const canLoadDemo = Boolean(demoAccount && (!isLoaded || !isSignedIn));
    if (!canLoadReal && !canLoadDemo) return;

    setIsLoading(true);
    setError(null);
    try {
      const [me, availableWorkspaces] = await Promise.all([
        api.get<MeResponse>("/me"),
        api.get<WorkspaceSummary[]>("/workspaces"),
      ]);

      const storedWorkspaceId = readWorkspaceCookie();
      const selected =
        availableWorkspaces.find(
          (candidate) => candidate.id === storedWorkspaceId
        ) ??
        (canLoadDemo || availableWorkspaces.length === 1
          ? (availableWorkspaces[0] ?? null)
          : null);

      setUser(me);
      setWorkspaces(availableWorkspaces);
      setWorkspace(selected);
      setHasLoaded(true);
      if (selected) {
        writeWorkspaceCookie(selected.id);
      }
    } catch (loadError) {
      setUser(null);
      setWorkspaces([]);
      setWorkspace(null);
      setHasLoaded(false);
      setError(displayError(loadError));
    } finally {
      setIsLoading(false);
    }
  }, [api, demoAccount, isLoaded, isSignedIn]);

  useEffect(() => {
    if (isLoaded && isSignedIn && demoAccountId) {
      // Production Clerk session always takes precedence over demo mode.
      clearActiveDemoAccount();
      return;
    }

    const canLoad =
      (isLoaded && isSignedIn) || Boolean(demoAccount && (!isLoaded || !isSignedIn));
    if (!canLoad || !isAppPath(pathname)) {
      return;
    }
    // Synchronizes auth/demo session state with Clientol API or DemoApiClient.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [demoAccount, demoAccountId, isLoaded, isSignedIn, load, pathname]);

  useEffect(() => {
    if (!hasLoaded || error) return;

    if (pathname === "/workspace") {
      if (workspaces.length === 1 && workspace) {
        router.replace("/dashboard");
      }
      return;
    }

    if (!workspace && !isDemoMode) {
      router.replace("/workspace");
    }
  }, [error, hasLoaded, isDemoMode, pathname, router, workspace, workspaces.length]);

  const selectWorkspace = useCallback(
    (workspaceId: string) => {
      const selected = workspaces.find((candidate) => candidate.id === workspaceId);
      if (!selected) return;
      setWorkspace(selected);
      writeWorkspaceCookie(selected.id);
    },
    [workspaces]
  );

  const createWorkspace = useCallback(
    async (input: { name: string; slug?: string }) => {
      const created = await api.post<WorkspaceSummary>("/workspaces", input);
      setWorkspaces((current) => [...current, created]);
      setWorkspace(created);
      writeWorkspaceCookie(created.id);
      return created;
    },
    [api]
  );

  const switchDemoAccount = useCallback(
    (id: DemoAccountId) => {
      if (!isDemoModeEnabled() || isSignedIn) return;
      setActiveDemoAccount(id);
      setHasLoaded(false);
      const target = getDemoAccountById(id);
      if (target?.isSuperAdmin) {
        router.push("/super-admin");
      } else if (pathname.startsWith("/super-admin")) {
        router.push("/dashboard");
      }
    },
    [isSignedIn, pathname, router]
  );

  const exitDemoMode = useCallback(() => {
    clearActiveDemoAccount();
    resetDemoState();
    setUser(null);
    setWorkspaces([]);
    setWorkspace(null);
    setHasLoaded(false);
    router.push("/login");
  }, [router]);

  const value: WorkspaceContextValue = {
    api,
    user,
    workspaces,
    workspace,
    isLoading,
    error,
    selectWorkspace,
    createWorkspace,
    refresh: load,
    isDemoMode,
    demoAccount,
    switchDemoAccount,
    exitDemoMode,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider");
  }
  return context;
}

