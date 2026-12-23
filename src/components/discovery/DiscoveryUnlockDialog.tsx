"use client";

import { DEMO_DISCOVERY_UNLOCK_COST } from "@/lib/demo/platform-u2-constants";
import type { DiscoveryCompanyResult } from "@/lib/discovery-types";

interface DiscoveryUnlockDialogProps {
  target: DiscoveryCompanyResult | null;
  error: string | null;
  unlocking: boolean;
  creditBalance: number | null;
  onClose: () => void;
  onConfirm: () => void;
}

export default function DiscoveryUnlockDialog({
  target,
  error,
  unlocking,
  creditBalance,
  onClose,
  onConfirm,
}: DiscoveryUnlockDialogProps) {
  if (!target) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close unlock dialog"
        onClick={onClose}
        disabled={unlocking}
        className="absolute inset-0 bg-on-surface/50 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Unlock contact details"
        className="relative z-10 w-full max-w-md rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
              Simulated demo unlock
            </p>
            <h2 className="mt-0.5 text-base font-bold text-on-surface">
              Unlock contact details
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close unlock dialog"
            onClick={onClose}
            disabled={unlocking}
            className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
          Unlock contact intelligence for{" "}
          <strong className="text-on-surface">{target.legal_name}</strong>. This
          will reveal:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-on-surface-variant">
          <li>Decision-maker name and job title</li>
          <li>Direct email address</li>
          <li>Direct phone number</li>
        </ul>
        <div className="mt-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Demo credit cost</span>
            <strong className="text-on-surface">
              {DEMO_DISCOVERY_UNLOCK_COST} credits
            </strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">Available balance</span>
            <strong className="text-on-surface">
              {creditBalance !== null
                ? creditBalance.toLocaleString("en-US")
                : "Unavailable"}
            </strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-on-surface-variant">
              Balance after unlock
            </span>
            <strong className="text-on-surface">
              {creditBalance !== null
                ? Math.max(
                    0,
                    creditBalance - DEMO_DISCOVERY_UNLOCK_COST
                  ).toLocaleString("en-US")
                : "Unavailable"}
            </strong>
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-outline">
          Demo mode only: this uses the shared demo credit balance and simulated
          demo contact data. No real payment or production contact provider is
          called.
        </p>
        {error ? (
          <p
            role="alert"
            className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
          >
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={unlocking}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-4 text-xs font-bold text-on-surface disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={
              unlocking ||
              creditBalance === null ||
              creditBalance < DEMO_DISCOVERY_UNLOCK_COST
            }
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-on-primary disabled:cursor-default disabled:opacity-50"
          >
            {unlocking
              ? "Unlocking…"
              : `Unlock for ${DEMO_DISCOVERY_UNLOCK_COST} demo credits`}
          </button>
        </div>
      </div>
    </div>
  );
}
