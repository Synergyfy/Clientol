"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import type { BusinessProfile, ICP, Service } from "@/lib/business-types";
import type { Conversation } from "@/lib/conversation-types";
import {
  computeCustomerDashboardGuidance,
  type AcquisitionStageStatus,
  type CustomerDashboardData,
} from "@/lib/customer-dashboard";
import { formatApiError } from "@/lib/display";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import type { Opportunity } from "@/lib/opportunity-types";
import type { CampaignDetail, CampaignRecipient } from "@/lib/outreach-types";
import { canReadCampaigns } from "@/lib/permissions";
import { campaignStatusLabel, formatOutreachDate } from "@/lib/outreach-display";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";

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
  if (status === "action_required") return "bg-primary text-on-primary";
  if (status === "in_progress") return "bg-primary/80 text-on-primary";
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

    const campaignRecipients: Record<string, CampaignRecipient[]> = {};
    if (canReadCampaignProgress) {
      await Promise.all(
        campaigns.map(async (campaign) => {
          try {
            campaignRecipients[campaign.id] = await api.get<CampaignRecipient[]>(
              `${base}/campaigns/${encodeURIComponent(campaign.id)}/recipients`
            );
          } catch (recipientError) {
            if (!isNotFound(recipientError) && !firstFailure) {
              firstFailure = recipientError;
            }
            campaignRecipients[campaign.id] = [];
          }
        })
      );
    }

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
    });
    if (firstFailure) {
      setError(
        formatApiError(
          firstFailure,
          "Some home information could not be loaded."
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

  const latestReply = useMemo(() => {
    if (!data) return null;
    return (
      [...data.conversations]
        .filter((conversation) => Boolean(conversation.last_inbound_at))
        .sort((a, b) =>
          (b.last_inbound_at ?? "").localeCompare(a.last_inbound_at ?? "")
        )[0] ?? null
    );
  }, [data]);

  const recentCampaigns = useMemo(() => {
    if (!data) return [];
    return [...data.campaigns]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 2);
  }, [data]);

  const displayName = user?.display_name ?? platformUser?.name ?? "there";
  const firstName = displayName.split(/\s+/)[0] || "there";
  const workspaceName = workspace?.name ?? "Your workspace";
  const creditInfo = platformUser
    ? {
        available: platformUser.creditsBalance,
        plan: platformUser.subscriptionPlan,
      }
    : null;

  const potentialClients = guidance
    ? guidance.metrics.companiesFound + guidance.metrics.contactsFound
    : 0;

  return (
    <DashboardShell title="Home" subtitle="Your guided path to new clients">
      <div className="space-y-4 pb-4 sm:space-y-5">
        {workspaceError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-error/20 bg-error-container/20 px-4 py-3 text-xs text-error">
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg border border-error/20 bg-white px-3 py-1.5 text-[11px] font-bold text-error"
            >
              Retry
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900"
            >
              Retry
            </button>
          </div>
        ) : null}

        {!workspace && workspaceLoading ? (
          <div className="space-y-3 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
            <div className="h-6 w-48 animate-pulse rounded bg-surface-container" />
            <div className="h-20 animate-pulse rounded-xl bg-surface-container-low" />
            <div className="h-40 animate-pulse rounded-xl bg-surface-container-low" />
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
              Your guided client-acquisition path needs an active workspace.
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
            <div className="h-24 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.95fr)]">
              <div className="h-72 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
              <div className="h-56 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
            </div>
          </div>
        ) : null}

        {data && guidance && workspace ? (
          <>
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                    Your workspace
                  </p>
                  <h1 className="mt-1 text-xl font-extrabold tracking-tight text-on-surface sm:text-2xl">
                    Hello, {firstName}
                  </h1>
                  <p className="mt-1 text-xs text-on-surface-variant sm:text-sm">
                    Let&apos;s find your next{" "}
                    {guidance.isDesignBusiness ? "graphic design " : ""}client.
                  </p>
                </div>
                {isDemoMode ? (
                  <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800">
                    Demo · graphic designer sample
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-bold text-on-surface-variant">
                    {workspaceName}
                  </span>
                )}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.95fr)]">
              <div className="space-y-4">
                <section className="rounded-2xl border-2 border-primary/25 bg-surface-container-lowest p-4 shadow-xs sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-primary-fixed px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-on-primary-fixed-variant">
                      {guidance.recommendation.stepLabel}
                    </span>
                    <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-bold text-on-surface-variant">
                      Your next step
                    </span>
                  </div>
                  <h2 className="mt-3 text-lg font-extrabold tracking-tight text-on-surface sm:text-xl">
                    {guidance.recommendation.title}
                  </h2>
                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                    {guidance.recommendation.description}
                  </p>

                  {guidance.recommendation.requiresCredits ? (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900">
                      {creditInfo ? (
                        <>
                          This step may use credits. Available balance:{" "}
                          <strong>
                            {creditInfo.available.toLocaleString("en-US")}
                          </strong>
                          .{" "}
                        </>
                      ) : (
                        <>
                          This step may use credits. Credit balance is not
                          available in this session.{" "}
                        </>
                      )}
                      <Link
                        href="/settings#billing"
                        className="font-bold underline underline-offset-2"
                      >
                        View plans &amp; credits
                      </Link>
                    </div>
                  ) : null}

                  <Link
                    href={guidance.recommendation.href}
                    className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-5 py-3 text-xs font-bold text-on-primary transition-colors hover:bg-primary-container sm:w-auto sm:text-sm"
                  >
                    {guidance.recommendation.ctaLabel}
                    <span
                      className="material-symbols-outlined text-[18px]"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </Link>
                </section>

                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-extrabold text-on-surface sm:text-base">
                        Your client acquisition journey
                      </h2>
                      <p className="mt-0.5 text-[11px] text-on-surface-variant">
                        Four simple steps from telling us what you do to
                        managing replies.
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
                          (guidance.completedStages / guidance.totalStages) *
                            100
                        )}%`,
                      }}
                    />
                  </div>

                  <ol className="mt-4 space-y-2">
                    {guidance.stages.map((stage, index) => {
                      const isCurrent =
                        stage.id === guidance.recommendation.stageId &&
                        stage.status !== "completed";
                      return (
                        <li
                          key={stage.id}
                          className={`flex items-start gap-3 rounded-xl border px-3 py-3 ${
                            isCurrent
                              ? "border-primary/35 bg-primary-fixed/20"
                              : stage.status === "completed"
                                ? "border-emerald-500/20 bg-emerald-500/5"
                                : "border-outline-variant/20 bg-surface-container-low"
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${stageNumberClasses(
                              isCurrent
                                ? "action_required"
                                : stage.status
                            )}`}
                          >
                            {stage.status === "completed" ? (
                              <span
                                className="material-symbols-outlined text-[15px]"
                                aria-hidden="true"
                              >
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
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${stageStatusClasses(
                                  isCurrent
                                    ? "action_required"
                                    : stage.status
                                )}`}
                              >
                                {isCurrent ? "Your next step" : stage.statusLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-on-surface-variant">
                              {stage.description}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              </div>

              <aside className="space-y-4">
                <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-extrabold text-on-surface sm:text-base">
                        Your results so far
                      </h2>
                      <p className="mt-0.5 text-[11px] text-on-surface-variant">
                        Real counts from your workspace.
                      </p>
                    </div>
                    {isDemoMode ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        Demo data
                      </span>
                    ) : null}
                  </div>

                  {!guidance.hasPerformanceData ? (
                    <div className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-center">
                      <p className="text-xs font-bold text-on-surface">
                        Your first results will appear here
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                        Find potential clients to start building your pipeline.
                      </p>
                    </div>
                  ) : (
                    <dl className="mt-3 grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                          Potential clients
                        </dt>
                        <dd className="mt-1 text-xl font-extrabold text-on-surface">
                          {potentialClients.toLocaleString("en-US")}
                        </dd>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          Companies &amp; contacts recorded
                        </p>
                      </div>
                      <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                          Qualified leads
                        </dt>
                        <dd className="mt-1 text-xl font-extrabold text-on-surface">
                          {guidance.metrics.qualifiedLeads.toLocaleString("en-US")}
                        </dd>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          Ready for outreach
                        </p>
                      </div>
                      <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                          Replies received
                        </dt>
                        <dd className="mt-1 text-xl font-extrabold text-on-surface">
                          {guidance.metrics.repliesReceived.toLocaleString("en-US")}
                        </dd>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          Recorded in Messages
                        </p>
                      </div>
                      <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
                          Active opportunities
                        </dt>
                        <dd className="mt-1 text-xl font-extrabold text-on-surface">
                          {guidance.metrics.activeOpportunities.toLocaleString(
                            "en-US"
                          )}
                        </dd>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          Open or qualified
                        </p>
                      </div>
                    </dl>
                  )}
                </section>

                <section
                  className={`rounded-2xl border p-4 sm:p-5 ${
                    guidance.metrics.repliesNeedingReview > 0
                      ? "border-amber-200 bg-amber-50"
                      : "border-outline-variant/25 bg-surface-container-lowest"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-extrabold text-on-surface sm:text-base">
                        Messages
                      </h2>
                      <p
                        className={`mt-0.5 text-[11px] ${
                          guidance.metrics.repliesNeedingReview > 0
                            ? "text-amber-900"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {guidance.metrics.repliesNeedingReview > 0
                          ? `${guidance.metrics.repliesNeedingReview} repl${
                              guidance.metrics.repliesNeedingReview === 1
                                ? "y needs"
                                : "ies need"
                            } your review.`
                          : guidance.metrics.repliesReceived > 0
                            ? `${guidance.metrics.repliesReceived} repl${
                                guidance.metrics.repliesReceived === 1
                                  ? "y"
                                  : "ies"
                              } received.`
                            : "No replies yet."}
                      </p>
                    </div>
                    <span
                      className="material-symbols-outlined text-[20px] text-primary"
                      aria-hidden="true"
                    >
                      forum
                    </span>
                  </div>

                  {latestReply ? (
                    <div className="mt-3 rounded-xl border border-outline-variant/20 bg-white/70 p-3">
                      <p className="truncate text-[11px] font-bold text-on-surface">
                        {latestReply.contact_name ??
                          latestReply.organisation_name ??
                          "Prospect reply"}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-on-surface-variant">
                        {latestReply.subject}
                      </p>
                    </div>
                  ) : null}

                  <Link
                    href="/conversations"
                    className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                  >
                    Open messages
                    <span
                      className="material-symbols-outlined text-[15px]"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </Link>
                </section>

                {recentCampaigns.length > 0 ? (
                  <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-extrabold text-on-surface sm:text-base">
                          Recent campaign activity
                        </h2>
                        <p className="mt-0.5 text-[11px] text-on-surface-variant">
                          Latest recorded campaign updates.
                        </p>
                      </div>
                      <span
                        className="material-symbols-outlined text-[20px] text-primary"
                        aria-hidden="true"
                      >
                        campaign
                      </span>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {recentCampaigns.map((campaign) => (
                        <li key={campaign.id}>
                          <Link
                            href={`/outreach?campaign=${encodeURIComponent(
                              campaign.id
                            )}${
                              ["draft", "in_review", "approved"].includes(
                                campaign.status
                              )
                                ? "&step=review"
                                : "&step=activity"
                            }`}
                            className="block rounded-xl border border-outline-variant/20 bg-surface-container-low p-3 transition-colors hover:bg-surface-container"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="min-w-0 break-words text-[11px] font-bold text-on-surface">
                                {campaign.name}
                              </p>
                              <span className="shrink-0 rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                                {campaignStatusLabel(campaign.status)}
                              </span>
                            </div>
                            <p className="mt-1 text-[10px] text-on-surface-variant">
                              {campaign.recipient_count} prospect
                              {campaign.recipient_count === 1 ? "" : "s"} ·
                              Updated {formatOutreachDate(campaign.updated_at)}
                            </p>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href="/outreach"
                      className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
                    >
                      Open campaigns
                      <span
                        className="material-symbols-outlined text-[15px]"
                        aria-hidden="true"
                      >
                        arrow_forward
                      </span>
                    </Link>
                  </section>
                ) : null}
              </aside>
            </div>
          </>
        ) : null}
      </div>
    </DashboardShell>
  );
}
