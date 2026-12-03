"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthLayout from "@/components/auth/AuthLayout";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { getInitials } from "@/lib/display";

interface GoalOption {
  id: string;
  icon: string;
  title: string;
  description: string;
}

const GOAL_OPTIONS: GoalOption[] = [
  {
    id: "decision-makers",
    icon: "badge",
    title: "Discover Decision-Makers",
    description: "Target VP, C-Suite, and Directors categorized by verified job seniority.",
  },
  {
    id: "contact-info",
    icon: "contact_mail",
    title: "Find Contact Information",
    description: "Enrich accounts with direct dials and validated corporate email addresses.",
  },
  {
    id: "prospect-lists",
    icon: "view_timeline",
    title: "Build Prospect Lists",
    description: "Segment leads by company headcount, revenue run-rate, and regional geography.",
  },
  {
    id: "automate-outreach",
    icon: "send",
    title: "Automate Email Outreach",
    description: "Connect mailboxes to schedule hyper-personalized multi-touch sequences.",
  },
  {
    id: "new-customers",
    icon: "travel_explore",
    title: "Find New Customers",
    description: "Explore high-velocity accounts with active hiring and tech stack change signals.",
  },
  {
    id: "grow-pipeline",
    icon: "trending_up",
    title: "Grow Sales Pipeline",
    description: "Track outbound pipeline health, reply ratios, and scheduled discovery demos.",
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { user, workspace } = useWorkspace();
  const workspaceName = workspace?.name ?? "your workspace";
  const [selectedGoals, setSelectedGoals] = useState<string[]>([
    "decision-makers",
    "contact-info",
    "prospect-lists",
    "automate-outreach",
  ]);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const toggleGoal = (id: string) => {
    setSelectedGoals((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <AuthLayout>
      <div className="flex flex-col w-full max-w-4xl mx-auto py-2">
        {/* Progress Stepper Header */}
        <div className="w-full bg-surface-container-lowest rounded-xl p-3 sm:p-4 shadow-sm border border-outline-variant/20 mb-5">
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 sm:pb-0">
            {/* Step 1: Completed */}
            <div className="flex items-center gap-2 flex-1 min-w-[100px]">
              <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[16px]">check</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-semibold uppercase text-outline">Step 01</span>
                <span className="text-xs text-on-surface font-semibold truncate">Welcome</span>
              </div>
            </div>
            <div className="h-0.5 flex-1 bg-primary-container max-w-[36px] hidden sm:block" />

            {/* Step 2: Completed */}
            <div className="flex items-center gap-2 flex-1 min-w-[100px]">
              <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[16px]">check</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-semibold uppercase text-outline">Step 02</span>
                <span className="text-xs text-on-surface font-semibold truncate">About You</span>
              </div>
            </div>
            <div className="h-0.5 flex-1 bg-primary-container max-w-[36px] hidden sm:block" />

            {/* Step 3: Completed */}
            <div className="flex items-center gap-2 flex-1 min-w-[100px]">
              <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[16px]">check</span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-semibold uppercase text-outline">Step 03</span>
                <span className="text-xs text-on-surface font-semibold truncate">Business</span>
              </div>
            </div>
            <div className="h-0.5 flex-1 bg-primary-container max-w-[36px] hidden sm:block" />

            {/* Step 4: Active */}
            <div className="flex items-center gap-2 flex-1 min-w-[130px] bg-primary-fixed/40 px-2.5 py-1.5 rounded-lg">
              <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0 text-xs font-semibold">
                4
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase text-primary font-bold">Step 04 / 05</span>
                <span className="text-xs text-primary font-semibold truncate">Your Goals</span>
              </div>
            </div>
            <div className="h-0.5 flex-1 bg-surface-container max-w-[36px] hidden sm:block" />

            {/* Step 5: Upcoming */}
            <div className="flex items-center gap-2 flex-1 min-w-[100px] opacity-60">
              <div className="w-7 h-7 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0 text-xs font-medium">
                5
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-semibold uppercase text-outline">Step 05</span>
                <span className="text-xs text-on-surface-variant truncate">Completion</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Flow: Step 4 Options (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="bg-surface-container-lowest rounded-xl p-5 sm:p-6 shadow-sm border border-outline-variant/20">
              {/* Header Text */}
              <div className="flex flex-col gap-1 mb-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase text-primary tracking-wider">
                    Objectives &amp; Scope
                  </span>
                  <span className="bg-surface-container text-on-surface text-[11px] font-mono px-2 py-0.5 rounded font-medium">
                    {selectedGoals.length} of {GOAL_OPTIONS.length} selected
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
                  What are your primary goals with Clientol?
                </h1>
                <p className="text-[13px] text-on-surface-variant">
                  Select all that apply. We&apos;ll tailor your discovery algorithms, default filter presets, and campaign templates to your workflow.
                </p>
              </div>

              {/* Goals Multi-Select Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GOAL_OPTIONS.map((goal) => {
                  const isSelected = selectedGoals.includes(goal.id);
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      onClick={() => toggleGoal(goal.id)}
                      className={`group text-left flex flex-col p-4 rounded-xl cursor-pointer shadow-2xs transition-all duration-150 border ${
                        isSelected
                          ? "bg-primary-fixed/30 hover:bg-primary-fixed/50 border-primary/30"
                          : "bg-surface-container-low hover:bg-surface-container border-transparent"
                      }`}
                    >
                      <div className="flex items-start justify-between mb-2.5 w-full">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                            isSelected
                              ? "bg-primary-container text-on-primary"
                              : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            {goal.icon}
                          </span>
                        </div>
                        <div
                          className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                            isSelected
                              ? "bg-primary-container text-on-primary"
                              : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined text-[14px] transition-opacity ${
                              isSelected ? "opacity-100" : "opacity-0"
                            }`}
                          >
                            check
                          </span>
                        </div>
                      </div>
                      <span className="text-[15px] text-on-surface font-semibold mb-1">
                        {goal.title}
                      </span>
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        {goal.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Action Navigation Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 pt-5 border-t border-outline-variant/15">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <Link
                    href="/register"
                    className="flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface py-2 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      arrow_back
                    </span>
                    <span>Back</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => router.push("/dashboard")}
                    className="text-xs font-medium text-outline hover:text-on-surface transition-colors py-2 px-2 cursor-pointer"
                  >
                    Skip for now
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSummaryOpen(true)}
                  className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-primary-container text-on-primary hover:bg-primary text-xs px-5 py-2.5 rounded-lg shadow-sm hover:shadow transition-all duration-150 font-semibold cursor-pointer"
                >
                  <span>Continue to Setup Summary</span>
                  <span className="material-symbols-outlined text-[16px]">
                    arrow_forward
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Inspector / Profile Context Summary (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            {/* Account Overview Card */}
            <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-outline-variant/10">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary text-[18px]">
                    verified_user
                  </span>
                  <span className="text-[11px] uppercase text-on-surface font-bold tracking-wider">
                    Profile Identity
                  </span>
                </div>
                <span className="text-[11px] font-mono text-primary bg-primary-fixed/40 px-2 py-0.5 rounded-full font-semibold">
                  Active
                </span>
              </div>

              <div className="flex items-center gap-3 mb-4">
                <div className="w-11 h-11 rounded-xl bg-surface-container flex items-center justify-center text-primary font-bold text-sm">
                  {getInitials(user?.display_name)}
                </div>
                <div className="flex flex-col">
                  <span className="text-sm text-on-surface font-semibold">
                    {user?.display_name ?? "Clientol user"}
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    {user?.email ?? "Managed account"}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 bg-surface-container-low p-3 rounded-lg">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] text-outline mt-0.5">
                    apartment
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-outline">
                      Organization
                    </span>
                    <span className="text-xs text-on-surface font-semibold truncate">
                      {workspaceName}
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      Managed workspace
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] text-outline mt-0.5">
                    public
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-semibold uppercase text-outline">
                      Target Geography
                    </span>
                    <span className="text-xs text-on-surface font-semibold truncate">
                      North America &amp; Western Europe
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-on-surface-variant text-[10px] font-semibold uppercase mb-1">
                  <span>Platform Calibration</span>
                  <span className="text-primary font-bold">80%</span>
                </div>
                <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden">
                  <div className="h-full bg-primary-container rounded-full w-4/5" />
                </div>
              </div>
            </div>

            {/* Live Recommendation Widget */}
            <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm border border-outline-variant/20">
              <div className="flex items-center gap-1.5 mb-2">
                <span className="material-symbols-outlined text-secondary text-[18px]">
                  auto_awesome
                </span>
                <span className="text-[11px] uppercase text-on-surface font-bold tracking-wider">
                  AI Workflow Matches
                </span>
              </div>
              <p className="text-xs text-on-surface-variant mb-3">
                Based on selected goals, Clientol has pre-configured 3 SDR lead pipelines for {workspaceName}.
              </p>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary-container" />
                    <span className="text-xs font-medium text-on-surface">
                      C-Suite SaaS Radar
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-on-surface-variant">
                    1,420 leads
                  </span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-surface-container-low">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-secondary-container" />
                    <span className="text-xs font-medium text-on-surface">
                      Series B Hiring Signals
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-on-surface-variant">
                    880 leads
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-outline-variant/15 flex items-center justify-between text-on-surface-variant">
                <span className="text-xs">Credits upon activation</span>
                <span className="text-sm text-primary font-bold">+50 Free</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step 5 Modal Overlay */}
      {summaryOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-xl max-w-md w-full p-6 sm:p-8 shadow-xl flex flex-col items-center text-center relative border border-outline-variant/20">
            <button
              type="button"
              onClick={() => setSummaryOpen(false)}
              className="absolute top-4 right-4 text-on-surface-variant hover:text-on-surface cursor-pointer"
              aria-label="Close modal"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>

            <div className="w-16 h-16 rounded-full bg-primary-fixed flex items-center justify-center text-primary-container mb-4 relative">
              <span className="material-symbols-outlined text-[32px]">task_alt</span>
              <div className="absolute -top-1 -right-1 bg-secondary text-on-secondary text-[10px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                New
              </div>
            </div>

            <span className="text-[11px] uppercase text-primary tracking-wider font-semibold mb-1">
              Step 5 of 5 • Onboarding Finished
            </span>
            <h2 className="text-2xl font-bold text-on-surface mb-1">
              Setup Complete!
            </h2>
            <p className="text-[13px] text-on-surface-variant mb-5">
              {workspaceName} is primed. Your automated prospect lists and enrichment algorithms have been configured.
            </p>

            {/* Credit Bonus Box */}
            <div className="w-full bg-surface-container-low rounded-xl p-3.5 flex items-center justify-between mb-5">
              <div className="flex items-center gap-3 text-left">
                <div className="w-9 h-9 rounded-lg bg-primary-container text-on-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">toll</span>
                </div>
                <div>
                  <span className="text-sm text-on-surface block font-semibold leading-tight">
                    50 Free Credits
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    Applied to your workspace
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-mono text-primary font-bold bg-primary-fixed/50 px-2 py-1 rounded">
                CLAIMED
              </span>
            </div>

            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="w-full flex items-center justify-center gap-2 bg-primary-container text-on-primary hover:bg-primary text-xs py-3 rounded-lg shadow-sm hover:shadow transition-all duration-150 font-semibold cursor-pointer"
            >
              <span>Enter Dashboard</span>
              <span className="material-symbols-outlined text-[18px]">launch</span>
            </button>
            <span className="text-xs text-outline mt-3">
              Your workspace is ready to explore
            </span>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
