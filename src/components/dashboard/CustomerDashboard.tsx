"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import {
  FOLLOW_UP_PROGRESS_LABELS,
  WORKFLOW_EXECUTION_STATUS_LABELS,
} from "@/lib/automation-display";
import type { BusinessProfile, ICP, Service } from "@/lib/business-types";
import type { Conversation } from "@/lib/conversation-types";
import {
  computeCustomerDashboardGuidance,
  type AcquisitionStageStatus,
  type CustomerDashboardData,
} from "@/lib/customer-dashboard";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import type { Opportunity } from "@/lib/opportunity-types";
import type {
  CampaignDetail,
  CampaignRecipient,
  FollowUpProgress,
} from "@/lib/outreach-types";
import {
  canReadCampaigns,
  canReadWorkflows,
} from "@/lib/permissions";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import { formatApiError } from "@/lib/display";
import type {
  Workflow,
  WorkflowExecution,
} from "@/lib/workflow-types";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatActivityDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function stageStatusClasses(status: AcquisitionStageStatus): string {
  if (status === "completed") return "bg-emerald-50 text-emerald-700";
  if (status === "action_required") return "bg-amber-50 text-amber-700";
  if (status === "in_progress") return "bg-primary-fixed text-on-primary-fixed-variant";
  return "bg-surface-container text-on-surface-variant";
}

function stageNumberClasses(status: AcquisitionStageStatus): string {
  if (status === "completed") return "bg-emerald-600 text-white";
  if (status === "action_required") return "bg-amber-500 text-white";
  if (status === "in_progress") return "bg-primary text-on-primary";
  return "bg-surface-container-high text-on-surface-variant";
}

export default function CustomerDashboard() {
  const {
    api,
    workspace,
    user,
    isLoading: workspaceLoading,
    error: workspaceError,
    refresh,
    isDemoMode,
  } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();

  const [data, setData] = useState<CustomerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspace) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const base = `/workspaces/${workspace.id}`;
    const canReadAutomation = canReadWorkflows(workspace.role);
    const canReadCampaignProgress = canReadCampaigns(workspace.role);
    const results = await Promise.allSettled([
      api.get<BusinessProfile>(`${base}/business-profile`),
      api.get<Service[]>(`${base}/services`),
      api.get<ICP>(`${base}/icp`),
      api.get<Lead[]>(`${base}/leads`),
      api.get<Organisation[]>(`${base}/organisations`),
      api.get<Contact[]>(`${base}/contacts`),
      api.get<CampaignDetail[]>(`${base}/campaigns`),
      api.get<Conversation[]>(`${base}/conversations`),
      api.get<Opportunity[]>(`${base}/opportunities`),
      canReadAutomation
        ? api.get<Workflow[]>(`${base}/workflows?limit=100`)
        : Promise.resolve([] as Workflow[]),
    ]);

    let firstFailure: unknown = null;
    const read = <T,>(
      result: PromiseSettledResult<unknown>,
      fallback: T,
      allowNotFound = false
    ): T => {
      if (result.status === "fulfilled") return result.value as T;
      if (allowNotFound && isNotFound(result.reason)) return fallback;
      if (!firstFailure) firstFailure = result.reason;
      return fallback;
    };

    const profile = read<BusinessProfile | null>(results[0], null, true) ?? null;
    const services = read<Service[]>(results[1], []) ?? [];
    const icp = read<ICP | null>(results[2], null, true) ?? null;
    const leads = read<Lead[]>(results[3], []);
    const organisations = read<Organisation[]>(results[4], []);
    const contacts = read<Contact[]>(results[5], []);
    const campaigns = read<CampaignDetail[]>(results[6], []);
    const conversations = read<Conversation[]>(results[7], []);
    const opportunities = read<Opportunity[]>(results[8], []);
    const workflows = read<Workflow[]>(results[9], []);

    const campaignRecipients: Record<string, CampaignRecipient[]> = {};
    await Promise.all(
      campaigns.map(async (campaign) => {
        try {
          campaignRecipients[campaign.id] = await api.get<CampaignRecipient[]>(
            `${base}/campaigns/${campaign.id}/recipients`
          );
        } catch (recipientError) {
          if (!isNotFound(recipientError) && !firstFailure) {
            firstFailure = recipientError;
          }
          campaignRecipients[campaign.id] = [];
        }
      })
    );

    const workflowExecutions: Record<string, WorkflowExecution[]> = {};
    await Promise.all(
      workflows.map(async (workflow) => {
        if (!canReadAutomation) {
          workflowExecutions[workflow.id] = [];
          return;
        }
        try {
          workflowExecutions[workflow.id] = await api.get<
            WorkflowExecution[]
          >(`${base}/workflows/${workflow.id}/executions?limit=20`);
        } catch (executionError) {
          if (!isNotFound(executionError) && !firstFailure) {
            firstFailure = executionError;
          }
          workflowExecutions[workflow.id] = [];
        }
      })
    );

    const followUpProgress: Record<string, FollowUpProgress[]> = {};
    await Promise.all(
      campaigns.map(async (campaign) => {
        if (!canReadCampaignProgress) {
          followUpProgress[campaign.id] = [];
          return;
        }
        try {
          followUpProgress[campaign.id] = await api.get<FollowUpProgress[]>(
            `${base}/campaigns/${campaign.id}/follow-up-progress`
          );
        } catch (progressError) {
          if (!isNotFound(progressError) && !firstFailure) {
            firstFailure = progressError;
          }
          followUpProgress[campaign.id] = [];
        }
      })
    );

    setData({
      profile,
      services,
      icp,
      leads,
      organisations,
      contacts,
      campaigns,
      campaignRecipients,
      conversations,
      opportunities,
      workflows,
      workflowExecutions,
      followUpProgress,
    });
    if (firstFailure) {
      setError(
        formatApiError(
          firstFailure,
          "Some dashboard information could not be loaded."
        )
      );
    }
    setLoading(false);
  }, [api, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const guidance = useMemo(
    () => (data ? computeCustomerDashboardGuidance(data) : null),
    [data]
  );

  const automationAttentionItems = useMemo(() => {
    if (!data) return [];
    return data.workflows
      .flatMap((workflow) =>
        (data.workflowExecutions[workflow.id] ?? [])
          .filter((execution) =>
            ["failed", "blocked", "needs_review"].includes(execution.status)
          )
          .map((execution) => ({ workflow, execution }))
      )
      .sort((a, b) =>
        b.execution.requested_at.localeCompare(a.execution.requested_at)
      );
  }, [data]);

  const followUpAttentionItems = useMemo(() => {
    if (!data) return [];
    return data.campaigns.flatMap((campaign) =>
      (data.followUpProgress[campaign.id] ?? [])
        .filter((progression) =>
          ["blocked", "failed", "uncertain"].includes(progression.status)
        )
        .map((progression) => ({ campaign, progression }))
    );
  }, [data]);

  const creditInfo = platformUser
    ? {
        available: platformUser.creditsBalance,
        allocated: platformUser.creditsAllocated,
        used: platformUser.creditsConsumed,
        plan: platformUser.subscriptionPlan,
        status: platformUser.subscriptionStatus,
        currency: platformUser.currency,
      }
    : null;
  const insufficientCredits = creditInfo !== null && creditInfo.available <= 0;
  const creditPercent =
    creditInfo && creditInfo.allocated > 0
      ? Math.min(100, Math.round((creditInfo.used / creditInfo.allocated) * 100))
      : 0;

  const displayName = user?.display_name ?? platformUser?.name ?? "there";
  const firstName = displayName.split(/\s+/)[0] || "there";
  const workspaceName = workspace?.name ?? "Your workspace";

  const metricItems = guidance
    ? [
        {
          label: "Prospects discovered",
          value: guidance.metrics.prospectsDiscovered,
          helper: "Companies and contacts saved",
          icon: "person_search",
        },
        {
          label: "Qualified leads",
          value: guidance.metrics.qualifiedLeads,
          helper: "Leads marked qualified",
          icon: "verified",
        },
        {
          label: "Outreach sent",
          value: guidance.metrics.outreachSent,
          helper: "Accepted by sending service or replied",
          icon: "forward_to_inbox",
        },
        {
          label: "Replies received",
          value: guidance.metrics.repliesReceived,
          helper: "Conversations with recorded inbound replies",
          icon: "mark_email_read",
        },
        {
          label: "Active opportunities",
          value: guidance.metrics.activeOpportunities,
          helper: "Open or qualified opportunities",
          icon: "track_changes",
        },
      ]
    : [];

  return (
    <DashboardShell title="Home" subtitle="Your guided path to new clients">
      <div className="space-y-4 sm:space-y-6 pb-4">
        {workspaceError ? (
          <div className="rounded-xl border border-error/20 bg-error-container/20 px-4 py-3 text-xs text-error flex flex-wrap items-center justify-between gap-2">
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-error border border-error/20"
            >
              Retry
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900 border border-amber-200"
            >
              Retry
            </button>
          </div>
        ) : null}

        {!workspace && workspaceLoading ? (
          <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 space-y-3">
            <div className="h-5 w-40 animate-pulse rounded bg-surface-container" />
            <div className="h-28 animate-pulse rounded-xl bg-surface-container-low" />
            <div className="h-36 animate-pulse rounded-xl bg-surface-container-low" />
          </div>
        ) : null}

        {!workspace && !workspaceLoading ? (
          <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center">
            <span className="material-symbols-outlined text-2xl text-primary">
              workspace_premium
            </span>
            <h1 className="mt-2 text-base font-bold text-on-surface">
              Select a workspace to get started
            </h1>
            <p className="mt-1 text-xs text-on-surface-variant">
              Your guided acquisition path needs an active workspace.
            </p>
            <Link
              href="/workspace"
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
            >
              Choose workspace
            </Link>
          </div>
        ) : null}

        {loading && !data && workspace ? (
          <div className="space-y-4">
            <div className="h-24 animate-pulse rounded-2xl bg-surface-container-lowest border border-outline-variant/20" />
            <div className="h-40 animate-pulse rounded-2xl bg-surface-container-lowest border border-outline-variant/20" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="h-64 animate-pulse rounded-2xl bg-surface-container-lowest border border-outline-variant/20 lg:col-span-2" />
              <div className="h-64 animate-pulse rounded-2xl bg-surface-container-lowest border border-outline-variant/20" />
            </div>
          </div>
        ) : null}

        {data && guidance && workspace ? (
          <>
            <section className="rounded-2xl bg-primary p-4 sm:p-6 text-on-primary shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-on-primary/80">
                    Platform User · Home
                  </p>
                  <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight">
                    Welcome back, {firstName}
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-on-primary/90">
                    {workspaceName} · Here is where you are and what to do next.
                  </p>
                </div>
                {isDemoMode ? (
                  <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold">
                    Demo workspace
                  </span>
                ) : null}
              </div>
            </section>

            <section className="rounded-2xl border-2 border-primary/25 bg-surface-container-lowest p-4 sm:p-6 shadow-xs">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-primary-fixed px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-on-primary-fixed-variant">
                      {guidance.recommendation.eyebrow}
                    </span>
                    <span className="text-[10px] font-semibold text-outline">
                      {guidance.completedStages === guidance.totalStages
                        ? "All stages complete"
                        : `Step ${guidance.completedStages + 1} of ${guidance.totalStages}`}
                    </span>
                  </div>
                  <h2 className="mt-2 text-lg sm:text-xl font-extrabold text-on-surface tracking-tight">
                    {guidance.recommendation.title}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-on-surface-variant">
                    {guidance.recommendation.description}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
                    <strong className="font-bold text-on-surface">Why it helps:</strong>{" "}
                    {guidance.recommendation.why}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
                    <strong className="font-bold text-on-surface">Before you start:</strong>{" "}
                    {guidance.recommendation.requirement}
                  </p>
                  {guidance.recommendation.requiresCredits ? (
                    <div
                      className={`mt-3 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${
                        insufficientCredits
                          ? "border-red-200 bg-red-50 text-red-800"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                      }`}
                    >
                      {creditInfo ? (
                        insufficientCredits ? (
                          <>
                            <strong>Insufficient credits:</strong> your available
                            balance is {creditInfo.available.toLocaleString("en-US")}.
                            Review your plan or add credits before using discovery or
                            outreach.
                          </>
                        ) : (
                          <>
                            This step may use credits. Available balance:{" "}
                            <strong>{creditInfo.available.toLocaleString("en-US")}</strong>.
                            Check your balance before continuing.
                          </>
                        )
                      ) : (
                        <>
                          This step may use credits. Credit balance is not available in
                          this session; review your plan before continuing.
                        </>
                      )}{" "}
                      <Link
                        href="/settings#billing"
                        className="font-bold underline underline-offset-2"
                      >
                        View plans &amp; credits
                      </Link>
                    </div>
                  ) : null}
                </div>
                <Link
                  href={guidance.recommendation.href}
                  className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs sm:text-sm font-bold text-on-primary hover:bg-primary-container transition-colors sm:w-auto"
                >
                  {guidance.recommendation.ctaLabel}
                  <span className="material-symbols-outlined text-[18px]">
                    arrow_forward
                  </span>
                </Link>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-on-surface">
                        Your acquisition progress
                      </h2>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        Based on saved profile, ICP, prospects, leads, campaigns and
                        opportunities.
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-bold text-on-surface-variant">
                      {guidance.completedStages}/{guidance.totalStages} complete
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{
                        width: `${Math.round(
                          (guidance.completedStages / guidance.totalStages) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <ol className="mt-4 space-y-2">
                    {guidance.stages.map((stage, index) => (
                      <li
                        key={stage.id}
                        className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
                          stage.status === "action_required"
                            ? "border-amber-200 bg-amber-50/40"
                            : stage.status === "completed"
                              ? "border-emerald-500/20 bg-emerald-500/5"
                              : "border-outline-variant/20 bg-surface-container-low"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${stageNumberClasses(stage.status)}`}
                        >
                          {stage.status === "completed" ? (
                            <span className="material-symbols-outlined text-[15px]">
                              check
                            </span>
                          ) : (
                            index + 1
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-on-surface">
                              {stage.title}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${stageStatusClasses(stage.status)}`}
                            >
                              {stage.statusLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-on-surface-variant">
                            {stage.description}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-on-surface">
                        Performance summary
                      </h2>
                      <p className="text-[11px] text-on-surface-variant mt-0.5">
                        Simple counts from your saved workspace data.
                      </p>
                    </div>
                    {isDemoMode ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        Demo data
                      </span>
                    ) : null}
                  </div>
                  {!guidance.hasPerformanceData ? (
                    <div className="mt-3 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-low p-4 text-center">
                      <span className="material-symbols-outlined text-2xl text-outline">
                        insights
                      </span>
                      <p className="mt-1 text-xs font-bold text-on-surface">
                        Your results will appear here after your first steps
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-on-surface-variant">
                        Discover prospects, qualify leads and prepare outreach to start
                        building your performance summary.
                      </p>
                      <Link
                        href={guidance.recommendation.href}
                        className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                      >
                        {guidance.recommendation.ctaLabel}
                      </Link>
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                      {metricItems.map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
                        >
                          <span className="material-symbols-outlined text-[18px] text-primary">
                            {metric.icon}
                          </span>
                          <p className="mt-1.5 text-xl font-extrabold tracking-tight text-on-surface">
                            {metric.value.toLocaleString("en-US")}
                          </p>
                          <p className="text-[11px] font-bold text-on-surface leading-tight">
                            {metric.label}
                          </p>
                          <p className="mt-0.5 text-[10px] text-on-surface-variant leading-snug">
                            {metric.helper}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-on-surface">
                        Automation &amp; follow-ups
                      </h2>
                      <p className="mt-0.5 text-[11px] text-on-surface-variant">
                        Counts and attention items from recorded workflows and
                        campaign follow-up progress.
                      </p>
                    </div>
                    <Link
                      href="/automation"
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      Open Automation Studio
                    </Link>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                        Active automations
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                        {guidance.metrics.activeAutomations}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                        Paused automations
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                        {guidance.metrics.pausedAutomations}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                        Runs needing attention
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                        {guidance.metrics.automationAttention}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                        Follow-up progress
                      </p>
                      <p className="mt-0.5 text-xl font-extrabold text-on-surface">
                        {guidance.metrics.followUpActivity}
                      </p>
                      <p className="text-[10px] text-on-surface-variant">
                        {guidance.metrics.followUpAttention} need attention
                      </p>
                    </div>
                  </div>

                  {automationAttentionItems.length === 0 &&
                  followUpAttentionItems.length === 0 ? (
                    <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
                      No automation runs or follow-up progress currently need
                      attention.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {automationAttentionItems.slice(0, 2).map((item) => (
                        <li key={item.execution.id}>
                          <Link
                            href={`/automation?workflow=${encodeURIComponent(
                              item.workflow.id
                            )}`}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-[11px] text-amber-950 hover:bg-amber-50"
                          >
                            <div className="min-w-0">
                              <p className="font-bold">{item.workflow.name}</p>
                              <p className="mt-0.5 text-amber-900">
                                {item.execution.failure_reason ??
                                  "Recorded run needs human attention."}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold">
                              {WORKFLOW_EXECUTION_STATUS_LABELS[
                                item.execution.status
                              ]}
                            </span>
                          </Link>
                        </li>
                      ))}
                      {followUpAttentionItems.slice(0, 2).map((item) => (
                        <li key={item.progression.id}>
                          <Link
                            href={`/automation?tab=followups&campaign=${encodeURIComponent(
                              item.campaign.id
                            )}`}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-[11px] text-amber-950 hover:bg-amber-50"
                          >
                            <div className="min-w-0">
                              <p className="font-bold">
                                {item.progression.recipient_name ??
                                  "Follow-up recipient"}
                              </p>
                              <p className="mt-0.5 text-amber-900">
                                {item.campaign.name}
                                {item.progression.reason
                                  ? ` - ${item.progression.reason}`
                                  : ""}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold">
                              {FOLLOW_UP_PROGRESS_LABELS[
                                item.progression.status
                              ] ?? item.progression.status}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="space-y-4">
                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-on-surface">
                      Credits
                    </h2>
                    <Link
                      href="/settings#billing"
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      Plans &amp; credits
                    </Link>
                  </div>
                  {creditInfo ? (
                    <>
                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div>
                          <p className="text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface">
                            {creditInfo.available.toLocaleString("en-US")}
                          </p>
                          <p className="text-[11px] text-on-surface-variant">
                            available credits · {creditInfo.plan} plan
                          </p>
                        </div>
                        <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                          {creditInfo.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-on-surface-variant">
                          <span>Credits used</span>
                          <span>
                            {creditInfo.used.toLocaleString("en-US")} /{" "}
                            {creditInfo.allocated.toLocaleString("en-US")}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
                          <div
                            className={`h-full rounded-full ${
                              insufficientCredits ? "bg-red-500" : "bg-primary"
                            }`}
                            style={{ width: `${creditPercent}%` }}
                          />
                        </div>
                      </div>
                      {insufficientCredits ? (
                        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] leading-relaxed text-red-800">
                          <strong>Insufficient balance:</strong> you do not have credits
                          available for discovery or outreach. Review your plan or add
                          credits before continuing.
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
                      <p className="text-xs font-bold text-on-surface">
                        Credit balance unavailable
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                        Credit balance and usage are not returned by the current
                        workspace session. Open plans &amp; credits to review your
                        subscription.
                      </p>
                    </div>
                  )}
                  <Link
                    href="/settings#billing"
                    className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      credit_card
                    </span>
                    View plans &amp; credits
                  </Link>
                </section>

                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-on-surface">
                      Recent activity
                    </h2>
                    {isDemoMode ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        Simulated demo data
                      </span>
                    ) : null}
                  </div>
                  {guidance.activity.length === 0 ? (
                    <div className="mt-3 rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-low p-4 text-center">
                      <span className="material-symbols-outlined text-2xl text-outline">
                        history
                      </span>
                      <p className="mt-1 text-xs font-bold text-on-surface">
                        No activity yet
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                        Prospects, leads, campaigns and replies will appear here as you
                        work through the steps.
                      </p>
                      <Link
                        href={guidance.recommendation.href}
                        className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                      >
                        {guidance.recommendation.ctaLabel}
                      </Link>
                    </div>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {guidance.activity.map((item) => (
                        <li key={item.id} className="flex items-start gap-2.5">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-fixed text-on-primary-fixed-variant">
                            <span className="material-symbols-outlined text-[16px]">
                              {item.icon}
                            </span>
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-on-surface leading-snug">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-on-surface-variant truncate">
                              {item.detail}
                            </p>
                            <p className="mt-0.5 text-[10px] text-outline">
                              {formatActivityDate(item.timestamp)}
                              {isDemoMode ? " · Simulated demo activity" : ""}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </DashboardShell>
  );
}
