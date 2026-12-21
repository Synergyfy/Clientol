"use client";

import { useState } from "react";
import Link from "next/link";

import {
  DEFAULT_ONBOARDING_PROGRESS,
  getNextStep,
  ONBOARDING_STEPS,
  ONBOARDING_STORAGE_KEY,
  type OnboardingStepId,
} from "@/lib/demo/onboarding";
import { useSessionState } from "@/lib/demo/session-state";

export default function OnboardingGuide() {
  const [progress, setProgress, hydrated, resetProgress] = useSessionState(
    ONBOARDING_STORAGE_KEY,
    DEFAULT_ONBOARDING_PROGRESS
  );
  const [welcomeManuallyOpen, setWelcomeManuallyOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(true);
  const [dismissedTips, setDismissedTips] = useState<OnboardingStepId[]>([]);

  const currentStep = getNextStep(progress);
  const completedCount = progress.completed.length;
  const progressPercent = Math.round(
    (completedCount / ONBOARDING_STEPS.length) * 100
  );
  const showWelcome =
    hydrated && (welcomeManuallyOpen || !progress.welcomeDismissed);
  const tipStep =
    hydrated &&
    !progress.guideHidden &&
    currentStep &&
    !dismissedTips.includes(currentStep.id)
      ? currentStep
      : null;

  const dismissWelcome = (startGuide: boolean) => {
    setProgress((prev) => ({
      ...prev,
      welcomeDismissed: true,
      guideHidden: !startGuide,
    }));
    setWelcomeManuallyOpen(false);
    if (startGuide) setChecklistOpen(true);
  };

  const markComplete = (id: OnboardingStepId) => {
    setProgress((prev) =>
      prev.completed.includes(id)
        ? prev
        : { ...prev, completed: [...prev.completed, id] }
    );
    setDismissedTips((prev) => prev.filter((stepId) => stepId !== id));
  };

  const reopenGuide = () => {
    setProgress((prev) => ({ ...prev, guideHidden: false, welcomeDismissed: true }));
    setChecklistOpen(true);
  };

  return (
    <>
      {showWelcome && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close welcome message"
            onClick={() => dismissWelcome(false)}
            className="absolute inset-0 bg-on-surface/50 backdrop-blur-sm cursor-pointer"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Welcome to Clientol"
            className="relative z-10 w-full max-w-2xl rounded-2xl bg-surface-container-lowest border border-outline-variant/20 shadow-2xl overflow-hidden"
          >
            <div className="bg-primary px-6 py-5 text-on-primary">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest opacity-90">
                <span className="material-symbols-outlined text-[18px]">
                  auto_awesome
                </span>
                Your setup path
              </div>
              <h2 className="mt-2 text-2xl font-bold tracking-tight">
                Welcome to Clientol
              </h2>
              <p className="mt-1 text-sm text-on-primary/90 leading-relaxed">
                We&apos;ll take you from an empty workspace to your first
                qualified conversation in six guided steps. You can leave any
                step and come back — your progress stays here for this session.
              </p>
            </div>

            <div className="px-6 py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ONBOARDING_STEPS.map((step, index) => (
                  <div
                    key={step.id}
                    className="rounded-xl border border-outline-variant/15 bg-surface-container-low px-3 py-2.5 flex items-start gap-2.5"
                  >
                    <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-on-surface">
                        {step.shortTitle}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-on-surface-variant max-w-sm">
                  Demo mode: you can mark steps complete manually after trying
                  each module.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => dismissWelcome(false)}
                    className="h-9 px-3.5 rounded-lg border border-outline-variant/30 text-xs font-semibold text-on-surface hover:bg-surface-container-low cursor-pointer"
                  >
                    I&apos;ll explore myself
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissWelcome(true)}
                    className="h-9 px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                  >
                    Start step 1
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {hydrated && (
        <section className="mb-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-outline-variant/15 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">
                  checklist
                </span>
              </div>
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Get set up in 6 steps
                </h2>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Follow this path in order. Each step unlocks the next.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                {completedCount}/{ONBOARDING_STEPS.length} complete
              </span>
              <button
                type="button"
                onClick={() => setChecklistOpen((prev) => !prev)}
                className="px-2.5 py-1.5 rounded-lg border border-outline-variant/25 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low cursor-pointer"
              >
                {checklistOpen ? "Hide" : "Show"} steps
              </button>
              {!progress.guideHidden && (
                <button
                  type="button"
                  onClick={() =>
                    setProgress((prev) => ({ ...prev, guideHidden: true }))
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-outline hover:text-on-surface cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>

          <div className="px-4 sm:px-5 pb-3 pt-3">
            <div className="h-1.5 w-full rounded-full bg-surface-container overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {!progress.guideHidden && checklistOpen && (
            <div className="px-4 sm:px-5 pb-4 grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {ONBOARDING_STEPS.map((step, index) => {
                const done = progress.completed.includes(step.id);
                const isCurrent = currentStep?.id === step.id;
                return (
                  <div
                    key={step.id}
                    className={`rounded-xl border px-3 py-3 flex items-start gap-3 ${
                      isCurrent
                        ? "border-primary/40 bg-primary-fixed/25 shadow-xs"
                        : done
                        ? "border-emerald-500/25 bg-emerald-500/5"
                        : "border-outline-variant/15 bg-surface-container-low"
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
                        done
                          ? "bg-emerald-600 text-white"
                          : isCurrent
                          ? "bg-primary text-on-primary"
                          : "bg-surface-container text-on-surface-variant"
                      }`}
                    >
                      {done ? (
                        <span className="material-symbols-outlined text-[16px]">
                          check
                        </span>
                      ) : (
                        index + 1
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={`text-xs font-bold ${
                            done
                              ? "text-on-surface-variant line-through"
                              : "text-on-surface"
                          }`}
                        >
                          {step.title}
                        </p>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[9px] font-bold uppercase tracking-wider">
                            Next
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                        {step.description}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <Link
                          href={step.href}
                          className="text-[11px] font-bold text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            {step.icon}
                          </span>
                          {done ? "Open again" : step.actionLabel}
                        </Link>
                        {!done && (
                          <button
                            type="button"
                            onClick={() => markComplete(step.id)}
                            className="text-[11px] font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
                          >
                            Mark done
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tipStep && (
            <div className="mx-4 sm:mx-5 mb-4 rounded-xl border border-primary/25 bg-primary-fixed/20 p-4 relative">
              <span className="absolute -top-2 left-6 w-3 h-3 rotate-45 bg-primary-fixed/20 border-l border-t border-primary/25" />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-primary text-[20px]">
                    lightbulb
                  </span>
                  <div className="max-w-2xl">
                    <p className="text-xs font-bold text-on-surface">
                      Why this step matters
                    </p>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                      {tipStep.why}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={tipStep.href}
                    className="h-8 px-3 rounded-lg bg-primary text-on-primary text-[11px] font-bold inline-flex items-center cursor-pointer"
                  >
                    Go to step
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedTips((prev) => [...prev, tipStep.id])
                    }
                    className="h-8 px-2.5 rounded-lg text-[11px] font-semibold text-outline hover:text-on-surface cursor-pointer"
                  >
                    Got it
                  </button>
                </div>
              </div>
            </div>
          )}

          {progress.guideHidden && (
            <div className="px-4 sm:px-5 pb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-on-surface-variant">
                {completedCount === ONBOARDING_STEPS.length
                  ? "Setup complete. You can now use the full dashboard below."
                  : "You can bring the guided setup back at any time."}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={reopenGuide}
                  className="px-3 py-1.5 rounded-lg border border-outline-variant/25 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low cursor-pointer"
                >
                  Show setup steps
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetProgress();
                    setDismissedTips([]);
                    setChecklistOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-outline hover:text-on-surface cursor-pointer"
                >
                  Restart guide
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
