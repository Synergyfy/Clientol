"use client";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { resolveCustomerAccountStatus, useDemoStore } from "./demo-api";
import type {
  PlatformAccountStatus,
  PlatformUserRecord,
} from "./platform-admin-data";

export function useCurrentPlatformUser(): {
  user: PlatformUserRecord | undefined;
  status: PlatformAccountStatus;
  isCustomerIdentity: boolean;
} {
  const { isDemoMode, demoAccount } = useWorkspace();
  const store = useDemoStore();
  const isCustomerIdentity = isDemoMode && demoAccount?.id === "platform_user";
  const user = isDemoMode
    ? store.platformAdmin.users.find(
        (candidate) => candidate.demoAccountId === demoAccount?.id
      )
    : undefined;

  return {
    user,
    status: resolveCustomerAccountStatus(user),
    isCustomerIdentity,
  };
}
