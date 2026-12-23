"use client";

import { useClerk } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  clearWorkspaceSelection,
  useWorkspace,
} from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatRole, getInitials } from "@/lib/display";

export default function WorkspacePage() {
  const router = useRouter();
  const { signOut } = useClerk();
  const {
    user,
    workspaces,
    workspace,
    isLoading,
    error,
    selectWorkspace,
    createWorkspace,
    refresh,
  } = useWorkspace();

  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || creating) return;

    setCreating(true);
    setCreateError(null);
    try {
      await createWorkspace({ name: name.trim() });
      router.replace("/onboarding");
    } catch (creationError) {
      setCreateError(
        creationError instanceof ApiError
          ? creationError.message
          : "Unable to create the workspace. Please try again."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleContinue = () => {
    if (workspace) {
      router.replace("/dashboard");
    }
  };

  const handleSignOut = async () => {
    clearWorkspaceSelection();
    await signOut({ redirectUrl: "/" });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="h-16 border-b border-outline-variant/20 bg-surface-container-lowest px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-lg" data-weight="fill">
              bolt
            </span>
          </div>
          <span className="font-extrabold tracking-tight text-base text-on-surface">
            Clientol
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right">
            <p className="text-xs font-bold text-on-surface">
              {user?.display_name ?? "Account"}
            </p>
            <p className="text-[10px] text-on-surface-variant">
              {user?.email ?? ""}
            </p>
          </div>
          <div className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center text-xs font-bold">
            {getInitials(user?.display_name)}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-2xl">
          <div className="text-center mb-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-[10px] font-bold uppercase tracking-wider text-primary">
              <span className="material-symbols-outlined text-[14px]">
                workspace_premium
              </span>
              Workspace access
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight mt-3">
              {workspaces.length === 0
                ? "Create your first workspace"
                : "Choose a workspace"}
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1.5">
              Workspace access is verified by Clientol. Your role and
              permissions are managed on the server.
            </p>
          </div>

          {isLoading && (
            <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-8 text-center">
              <span className="material-symbols-outlined text-primary text-2xl animate-spin inline-block">
                progress_activity
              </span>
              <p className="text-xs text-on-surface-variant mt-2">
                Loading your workspaces…
              </p>
            </div>
          )}

          {!isLoading && error && (
            <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-center">
              <span className="material-symbols-outlined text-error text-2xl">
                cloud_off
              </span>
              <p className="text-sm font-bold text-on-surface mt-2">
                Unable to load your account
              </p>
              <p className="text-xs text-on-surface-variant mt-1">{error}</p>
              <button
                type="button"
                onClick={() => void refresh()}
                className="mt-4 h-9 px-4 rounded-lg bg-primary text-on-primary text-xs font-bold"
              >
                Try again
              </button>
            </div>
          )}

          {!isLoading && !error && workspaces.length === 0 && (
            <form
              onSubmit={handleCreate}
              className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 sm:p-8 space-y-4"
            >
              <div>
                <label
                  htmlFor="workspace-name"
                  className="block text-xs font-bold text-on-surface mb-1.5"
                >
                  Workspace name
                </label>
                <input
                  id="workspace-name"
                  type="text"
                  required
                  maxLength={200}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Acme Growth Labs"
                  className="w-full h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-sm text-on-surface outline-hidden focus:border-primary"
                />
                <p className="text-[11px] text-outline mt-1.5">
                  You will become the Owner of this workspace.
                </p>
              </div>
              {createError && (
                <p className="text-xs text-error" role="alert">
                  {createError}
                </p>
              )}
              <button
                type="submit"
                disabled={creating || !name.trim()}
                className="w-full h-10 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-50 transition-colors"
              >
                {creating ? "Creating workspace…" : "Create workspace"}
              </button>
            </form>
          )}

          {!isLoading && !error && workspaces.length > 0 && (
            <div className="space-y-3">
              {workspaces.map((candidate) => {
                const selected = workspace?.id === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      selectWorkspace(candidate.id);
                      router.replace("/dashboard");
                    }}
                    className={`w-full flex items-center justify-between gap-4 rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? "border-primary bg-primary-fixed/30"
                        : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-secondary text-on-secondary flex items-center justify-center font-bold shrink-0">
                        {getInitials(candidate.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-on-surface truncate">
                          {candidate.name}
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {candidate.slug} · {formatRole(candidate.role)}
                        </p>
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-primary">
                      arrow_forward
                    </span>
                  </button>
                );
              })}

              {workspace && (
                <button
                  type="button"
                  onClick={handleContinue}
                  className="w-full h-10 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors"
                >
                  Continue to dashboard
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
