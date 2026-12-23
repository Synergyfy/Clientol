"use client";

import Link from "next/link";

import AuthLayout from "@/components/auth/AuthLayout";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

const STEPS = [
  {
    icon: "storefront",
    title: "Tell us about your business",
    description:
      "Share the services you offer, where you work and the kinds of clients you want.",
  },
  {
    icon: "person_search",
    title: "Review potential clients",
    description:
      "See matching businesses and individuals, then save the strongest prospects.",
  },
  {
    icon: "forward_to_inbox",
    title: "Reach out when you are ready",
    description:
      "Approve personalised outreach and manage replies in one simple place.",
  },
];

export default function OnboardingPage() {
  const { workspace } = useWorkspace();
  const nextHref = workspace ? "/business" : "/workspace";

  return (
    <AuthLayout>
      <main className="mx-auto flex w-full max-w-3xl flex-col py-4">
        <section className="overflow-hidden rounded-2xl border border-outline-variant/25 bg-surface-container-lowest shadow-xs">
          <div className="border-b border-outline-variant/20 bg-primary px-5 py-6 text-on-primary sm:px-8 sm:py-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest">
              <span
                className="material-symbols-outlined text-[15px]"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              Welcome to Clientol
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Find your next client without the busywork.
            </h1>
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-on-primary/90 sm:text-sm">
              Clientol helps you find businesses and individuals that may need
              what you offer, then prepares outreach for you to review and
              approve.
            </p>
          </div>

          <div className="px-5 py-5 sm:px-8 sm:py-7">
            <ol className="space-y-2.5">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="flex items-start gap-3 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 sm:p-4"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-fixed text-on-primary-fixed-variant">
                    <span
                      className="material-symbols-outlined text-[19px]"
                      aria-hidden="true"
                    >
                      {step.icon}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                      Step {index + 1}
                    </p>
                    <h2 className="text-sm font-extrabold text-on-surface">
                      {step.title}
                    </h2>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-5 flex flex-col gap-3 border-t border-outline-variant/20 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-on-surface-variant">
                No complicated setup. Start with your business details and
                Clientol will guide the next step.
              </p>
              <Link
                href={nextHref}
                className="inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-5 py-3 text-xs font-bold text-on-primary transition-colors hover:bg-primary-container sm:w-auto sm:text-sm"
              >
                Get started
                <span
                  className="material-symbols-outlined text-[18px]"
                  aria-hidden="true"
                >
                  arrow_forward
                </span>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </AuthLayout>
  );
}
