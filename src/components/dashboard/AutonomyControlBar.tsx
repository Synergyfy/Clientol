"use client";

import { useState } from "react";

export type AutonomyMode = "assisted" | "supervised" | "high_autonomy";
export type ExecutionStatus = "active" | "paused" | "needs_attention";

interface AutonomyControlBarProps {
  mode: AutonomyMode;
  onModeChange: (mode: AutonomyMode) => void;
  status: ExecutionStatus;
  onTogglePause: () => void;
  onEmergencyStop: () => void;
  onReviewControls?: () => void;
}

const MODE_META: Record<
  AutonomyMode,
  {
    label: string;
    shortDesc: string;
    safeguards: string[];
  }
> = {
  assisted: {
    label: "Assisted",
    shortDesc: "Clientol prepares drafts & prospects; you approve every outreach action.",
    safeguards: ["100% manual send approval", "Suppression rules enforced", "Zero autonomous sends"],
  },
  supervised: {
    label: "Supervised",
    shortDesc: "Executes approved workflows and pauses at configured human checkpoints.",
    safeguards: ["150/day send cap", "2 human checkpoints", "Auto-escalates replies"],
  },
  high_autonomy: {
    label: "High Autonomy",
    shortDesc: "Runs authorised workflows automatically within strict rules and limits.",
    safeguards: ["150/day hard cap", "Suppression & opt-out lock", "Human escalation for deals"],
  },
};

export default function AutonomyControlBar({
  mode,
  onModeChange,
  status,
  onTogglePause,
  onEmergencyStop,
  onReviewControls,
}: AutonomyControlBarProps) {
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);

  const meta = MODE_META[mode];

  const statusConfig = {
    active: {
      label: "Active",
      dot: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
    },
    paused: {
      label: "Paused",
      dot: "bg-amber-500",
      pill: "bg-amber-50 text-amber-800 border-amber-200",
    },
    needs_attention: {
      label: "Needs Attention",
      dot: "bg-error",
      pill: "bg-error-container text-on-error-container border-error/20",
    },
  }[status];

  return (
    <>
      <section className="rounded-xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Mode Switcher & Status */}
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-on-surface">
                <span className="material-symbols-outlined text-secondary text-[18px]" data-weight="fill">
                  smart_toy
                </span>
                <span>Autonomy &amp; Execution Control</span>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusConfig.pill}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusConfig.dot}`} />
                {statusConfig.label}
              </span>

              {/* Mode Selector */}
              <div className="inline-flex bg-surface-container-low p-0.5 rounded-lg border border-outline-variant/25">
                {(["assisted", "supervised", "high_autonomy"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onModeChange(m)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                      mode === m
                        ? "bg-surface-container-lowest text-primary shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {MODE_META[m].label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-on-surface-variant leading-snug">
              {meta.shortDesc}
            </p>

            {/* Safeguards row */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-outline mr-1">
                Safeguards:
              </span>
              {meta.safeguards.map((rule) => (
                <span
                  key={rule}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-low text-[11px] font-medium text-on-surface border border-outline-variant/20"
                >
                  <span className="material-symbols-outlined text-[12px] text-primary">
                    verified_user
                  </span>
                  {rule}
                </span>
              ))}
              {mode === "high_autonomy" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary-fixed/60 text-[11px] font-semibold text-on-secondary-fixed-variant">
                  <span className="material-symbols-outlined text-[12px]">gavel</span>
                  Contracts &amp; pricing always require human takeover
                </span>
              )}
            </div>
          </div>

          {/* Right: Pause & Emergency Stop Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onReviewControls && (
              <button
                type="button"
                onClick={onReviewControls}
                className="h-8 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface border border-outline-variant/25 transition-colors cursor-pointer"
              >
                Review Rules
              </button>
            )}

            <button
              type="button"
              onClick={onTogglePause}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                status === "paused"
                  ? "bg-primary text-on-primary border-primary hover:bg-primary-container"
                  : "bg-surface-container-lowest text-on-surface border-outline-variant/40 hover:bg-surface-container-low"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">
                {status === "paused" ? "play_arrow" : "pause"}
              </span>
              <span>{status === "paused" ? "Resume Automation" : "Pause Automation"}</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmStopOpen(true)}
              className="h-8 px-3 rounded-lg bg-error-container hover:bg-error text-on-error-container hover:text-on-error text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">stop_circle</span>
              <span>Emergency Stop</span>
            </button>
          </div>
        </div>
      </section>

      {/* Separately Confirmed Emergency Stop Modal */}
      {confirmStopOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl border border-outline-variant/25 p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-error-container text-error flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">warning</span>
              </div>
              <div>
                <h3 className="text-base font-bold text-on-surface">
                  Confirm Emergency Stop?
                </h3>
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                  This will immediately halt all active outbound sequences and autonomous follow-ups across your workspace.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 text-xs text-on-surface-variant space-y-1">
              <p className="font-semibold text-on-surface">Safeguards preserved:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>No prospects, lists, or conversation history will be deleted.</li>
                <li>Suppression lists and account settings remain unchanged.</li>
                <li>You can resume execution when ready from Automation Studio.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmStopOpen(false)}
                className="h-9 px-4 rounded-lg bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onEmergencyStop();
                  setConfirmStopOpen(false);
                }}
                className="h-9 px-4 rounded-lg bg-error hover:bg-on-error-container text-on-error text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">stop_circle</span>
                <span>Halt Outbound Execution</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
