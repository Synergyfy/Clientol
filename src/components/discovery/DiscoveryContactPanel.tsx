"use client";

import Link from "next/link";

import { DEMO_DISCOVERY_UNLOCK_COST } from "@/lib/demo/platform-u2-constants";
import type {
  DiscoveryCompanyResult,
  DiscoveryContactDetails,
} from "@/lib/discovery-types";

interface DiscoveryContactPanelProps {
  result: DiscoveryCompanyResult;
  unlockedContact: DiscoveryContactDetails | null;
  isDemoMode: boolean;
  creditBalance: number | null;
  unlockingKey: string | null;
  onRequestUnlock: (result: DiscoveryCompanyResult) => void;
}

export default function DiscoveryContactPanel({
  result,
  unlockedContact,
  isDemoMode,
  creditBalance,
  unlockingKey,
  onRequestUnlock,
}: DiscoveryContactPanelProps) {
  const canAfford =
    creditBalance !== null && creditBalance >= DEMO_DISCOVERY_UNLOCK_COST;
  const shortfall =
    creditBalance !== null && creditBalance < DEMO_DISCOVERY_UNLOCK_COST
      ? DEMO_DISCOVERY_UNLOCK_COST - creditBalance
      : 0;

  return (
    <div className="rounded-xl border border-outline-variant/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
          <span className="material-symbols-outlined text-[16px] text-primary">
            contact_page
          </span>
          Contact intelligence
        </p>
        {isDemoMode ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
            Simulated demo unlock
          </span>
        ) : null}
      </div>

      {unlockedContact ? (
        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs font-bold text-emerald-900">
            {unlockedContact.full_name}
          </p>
          <p className="text-[11px] text-emerald-800">
            {unlockedContact.job_title ?? "Job title not supplied"}
          </p>
          <p className="mt-1 break-all text-[11px] text-emerald-900">
            {unlockedContact.email ?? "Email not supplied"}
          </p>
          <p className="break-all text-[11px] text-emerald-900">
            {unlockedContact.phone ?? "Phone not supplied"}
          </p>
          <p className="mt-1.5 text-[10px] text-emerald-700">
            {isDemoMode
              ? "Unlocked simulated demo contact. Not verified for production outreach."
              : "Unlocked contact details. Confirm outreach eligibility separately."}
          </p>
        </div>
      ) : isDemoMode ? (
        result.contact_available ? (
          <div className="mt-2 rounded-lg border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-xs font-semibold text-on-surface">
              Decision-maker contact is locked
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
              Unlock to reveal the decision-maker name, job title, direct email
              address and phone number.
            </p>
            <p className="mt-2 text-[11px] font-semibold text-on-surface">
              Simulated demo cost: {DEMO_DISCOVERY_UNLOCK_COST} demo credits
            </p>
            {creditBalance !== null ? (
              <p className="mt-0.5 text-[11px] text-on-surface-variant">
                Available demo balance:{" "}
                {creditBalance.toLocaleString("en-US")}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-amber-800">
                Credit balance is unavailable in this session; unlocking is
                unavailable.
              </p>
            )}
            {creditBalance !== null && !canAfford ? (
              <p className="mt-1 text-[11px] font-semibold text-red-700">
                You need {shortfall} more demo credit{shortfall === 1 ? "" : "s"}.
              </p>
            ) : null}
            <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={
                  !canAfford || unlockingKey !== null || creditBalance === null
                }
                onClick={() => onRequestUnlock(result)}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">
                  lock_open
                </span>
                Unlock contact
              </button>
              {creditBalance !== null && !canAfford ? (
                <Link
                  href="/settings#billing"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
                >
                  View plans &amp; credits
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-on-surface-variant">
            No contact preview is available for this business in the demo
            dataset.
          </p>
        )
      ) : (
        <p className="mt-2 rounded-lg border border-outline-variant/20 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
          Preview only. Contact intelligence unlocking is not available in this
          environment until credit and entitlement APIs are connected.
        </p>
      )}

      <p className="mt-2 text-[10px] text-outline">
        Preview information from {result.source_name}. Contact details are only
        shown after a successful unlock.
      </p>
    </div>
  );
}
