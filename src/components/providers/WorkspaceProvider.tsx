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
} from "react";

import { ApiError, createApiClient, type ApiClient } from "@/lib/api";
import type { MeResponse, WorkspaceSummary } from "@/lib/api-types";

const WORKSPACE_COOKIE = "clientol_workspace";
const APP_ROUTE_PREFIXES = [
  "/dashboard",
  "/people-discovery",
  "/settings",
  "/business",
  "/leads",
  "/workspace",
  "/onboarding",
  "/design-system",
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
  const api = useMemo(() => createApiClient(getToken), [getToken]);

  const [user, setUser] = useState<MeResponse | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;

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
        (availableWorkspaces.length === 1 ? availableWorkspaces[0] : null);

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
  }, [api, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !isAppPath(pathname)) {
      return;
    }
    // This effect synchronizes Clerk auth state with the Clientol API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [isLoaded, isSignedIn, load, pathname]);

  useEffect(() => {
    if (!hasLoaded || error) return;

    if (pathname === "/workspace") {
      if (workspaces.length === 1 && workspace) {
        router.replace("/dashboard");
      }
      return;
    }

    if (!workspace) {
      router.replace("/workspace");
    }
  }, [error, hasLoaded, pathname, router, workspace, workspaces.length]);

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
