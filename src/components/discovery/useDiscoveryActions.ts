"use client";

import { useCallback, useRef, useState } from "react";

import { ApiError, type ApiClient } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import { DEMO_DISCOVERY_UNLOCK_COST } from "@/lib/demo/platform-u2-constants";
import type {
  DiscoveryCompanyResult,
  DiscoveryContactDetails,
  DiscoveryContactUnlockResponse,
  DiscoveryConversionResponse,
} from "@/lib/discovery-types";
import { resultKey } from "@/lib/discovery-types";

interface DiscoveryActionBaseOptions {
  api: ApiClient;
  workspaceId: string | null;
  onNotice?: (message: string) => void;
}

interface UseDiscoveryContactUnlockOptions extends DiscoveryActionBaseOptions {
  isDemoMode: boolean;
  creditBalance: number | null;
}

export function useDiscoveryContactUnlock({
  api,
  workspaceId,
  isDemoMode,
  creditBalance,
  onNotice,
}: UseDiscoveryContactUnlockOptions) {
  const [unlockedContacts, setUnlockedContacts] = useState<
    Record<string, DiscoveryContactDetails>
  >({});
  const [unlockTarget, setUnlockTarget] =
    useState<DiscoveryCompanyResult | null>(null);
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const unlockingRef = useRef(false);

  const ingestUnlockedContacts = useCallback(
    (results: DiscoveryCompanyResult[]) => {
      const next: Record<string, DiscoveryContactDetails> = {};
      results.forEach((item) => {
        if (item.unlocked_contact) {
          next[resultKey(item)] = item.unlocked_contact;
        }
      });
      if (Object.keys(next).length === 0) return;
      setUnlockedContacts((current) => ({ ...current, ...next }));
    },
    []
  );

  const openUnlock = useCallback((result: DiscoveryCompanyResult) => {
    setUnlockError(null);
    setUnlockTarget(result);
  }, []);

  const closeUnlock = useCallback(() => {
    if (unlockingRef.current) return;
    setUnlockTarget(null);
    setUnlockError(null);
  }, []);

  const confirmUnlock = useCallback(async () => {
    if (!workspaceId || !unlockTarget || unlockingRef.current) return;
    const target = unlockTarget;
    const key = resultKey(target);
    if (!isDemoMode) {
      setUnlockError(
        "Contact unlocking is unavailable until credit and entitlement APIs are connected."
      );
      return;
    }
    if (unlockedContacts[key]) {
      setUnlockTarget(null);
      setUnlockError(null);
      return;
    }
    unlockingRef.current = true;
    setUnlockingKey(key);
    setUnlockError(null);
    try {
      const result = await api.post<DiscoveryContactUnlockResponse>(
        `/workspaces/${workspaceId}/discovery/unlock`,
        {
          source_id: target.source_id,
          source_record_id: target.source_record_id,
        }
      );
      setUnlockedContacts((current) => ({
        ...current,
        [key]: result.contact,
      }));
      setUnlockTarget(null);
      if (result.cost > 0) {
        onNotice?.(
          `Contact unlocked for ${target.legal_name}. ${result.cost.toLocaleString(
            "en-US"
          )} demo credit${result.cost === 1 ? "" : "s"} deducted. Remaining demo balance: ${result.credits_remaining.toLocaleString(
            "en-US"
          )}.`
        );
      } else {
        onNotice?.(
          `Contact already unlocked for ${target.legal_name}. No demo credits were deducted.`
        );
      }
    } catch (error) {
      setUnlockError(formatApiError(error, "Unable to unlock contact details."));
    } finally {
      unlockingRef.current = false;
      setUnlockingKey(null);
    }
  }, [
    api,
    isDemoMode,
    onNotice,
    unlockTarget,
    unlockedContacts,
    workspaceId,
  ]);

  const unlockShortfall =
    creditBalance !== null && creditBalance < DEMO_DISCOVERY_UNLOCK_COST
      ? DEMO_DISCOVERY_UNLOCK_COST - creditBalance
      : 0;

  return {
    unlockedContacts,
    ingestUnlockedContacts,
    unlockTarget,
    unlockingKey,
    unlockError,
    unlockShortfall,
    openUnlock,
    closeUnlock,
    confirmUnlock,
  };
}

type UseDiscoveryLeadConversionOptions = DiscoveryActionBaseOptions;

export function useDiscoveryLeadConversion({
  api,
  workspaceId,
  onNotice,
}: UseDiscoveryLeadConversionOptions) {
  const [savingLeadKey, setSavingLeadKey] = useState<string | null>(null);
  const [convertedLeads, setConvertedLeads] = useState<Record<string, string>>(
    {}
  );
  const [alreadySavedKeys, setAlreadySavedKeys] = useState<
    Record<string, boolean>
  >({});
  const [leadError, setLeadError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const clearLeadError = useCallback(() => setLeadError(null), []);

  const saveLead = useCallback(
    async (result: DiscoveryCompanyResult) => {
      if (!workspaceId || savingRef.current) return;
      const key = resultKey(result);
      if (
        result.existing_lead_id ||
        convertedLeads[key] ||
        alreadySavedKeys[key]
      ) {
        setLeadError("This business is already saved in My Leads.");
        return;
      }
      savingRef.current = true;
      setSavingLeadKey(key);
      setLeadError(null);
      try {
        const converted = await api.post<DiscoveryConversionResponse>(
          `/workspaces/${workspaceId}/discovery/convert`,
          {
            source_id: result.source_id,
            source_record_id: result.source_record_id,
            organisation_id:
              result.duplicate?.organisation_id ?? result.organisation_id ?? null,
          }
        );
        setConvertedLeads((current) => ({
          ...current,
          [key]: converted.lead.id,
        }));
        onNotice?.(`Saved to My Leads: ${result.legal_name}.`);
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 409 || error.code === "duplicate_record")
        ) {
          setAlreadySavedKeys((current) => ({ ...current, [key]: true }));
          setLeadError(error.message);
        } else {
          setLeadError(
            formatApiError(error, "Unable to save this business to My Leads.")
          );
        }
      } finally {
        savingRef.current = false;
        setSavingLeadKey(null);
      }
    },
    [alreadySavedKeys, api, convertedLeads, onNotice, workspaceId]
  );

  return {
    savingLeadKey,
    convertedLeads,
    alreadySavedKeys,
    leadError,
    clearLeadError,
    saveLead,
  };
}
