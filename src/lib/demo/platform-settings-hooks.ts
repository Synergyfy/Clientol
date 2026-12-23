"use client";

import { useMemo } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type { PlatformFeatureKey } from "./platform-a7-data";
import { useDemoStore } from "./demo-api";
import { isPlatformFeatureEnabled } from "./platform-settings";

/**
 * Demo-only platform feature flags. Non-demo sessions always treat features as
 * enabled; frontend flags are not production authorisation.
 */
export function usePlatformFeatureFlags() {
  const { isDemoMode } = useWorkspace();
  const store = useDemoStore();

  return useMemo(() => {
    const isEnabled = (key: PlatformFeatureKey): boolean => {
      if (!isDemoMode) return true;
      return isPlatformFeatureEnabled(store, key);
    };
    return { isDemoMode, isEnabled };
  }, [isDemoMode, store]);
}
