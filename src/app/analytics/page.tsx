"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type {
  Conversation,
  ReplyClassification,
} from "@/lib/conversation-types";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import type { Opportunity } from "@/lib/opportunity-types";
import type { CampaignDetail } from "@/lib/outreach-types";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";

export default function AnalyticsPage() {
  const { api, workspace, isDemoMode } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();

  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignDetail[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [classifications, setClassifications] = useState<ReplyClassification[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<"30d" | "90d" | "all">("90d");

  useEffect(() => {
    if (!workspace) return;
    let active = true;
    Promise.all([
      api.get<Organisation[]>(`/workspaces/${workspace.id}/organisations?limit=200`),
      api.get<Contact[]>(`/workspaces/${workspace.id}/contacts?limit=200`),
      api.get<Lead[]>(`/workspaces/${workspace.id}/leads?limit=200`),
      api.get<CampaignDetail[]>(`/workspaces/${workspace.id}/campaigns?limit=200`),
      api.get<Conversation[]>(`/workspaces/${workspace.id}/conversations?limit=200`),
      api.get<Opportunity[]>(`/workspaces/${workspace.id}/opportunities?limit=200`),
    ])
      .then(async ([orgs, cnts, lds, cmps, cnvs, opps]) => {
        const clsLists = await Promise.all(
          cnvs.map((c) =>
            api
              .get<ReplyClassification[]>(
                `/workspaces/${workspace.id}/conversations/${c.id}/classifications`
              )
              .catch(() => [] as ReplyClassification[])
          )
        );
        if (!active) return;
        setOrganisations(orgs);
        setContacts(cnts);
        setLeads(lds);
        setCampaigns(cmps);
        setConversations(cnvs);
        setClassifications(clsLists.flat());
        setOpportunities(opps);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load analytics data."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, workspace]);

  const metrics = useMemo(() => {
    const qualifiedLeads = leads.filter(
      (l) => l.qualification_status === "qualified"
    ).length;
    const outreachEligibleContacts = contacts.filter(
      (c) => c.email_verification_status === "verified"
    ).length;

    const activeCampaigns = campaigns.filter((c) => c.status === "active").length;
    const totalRecipients = campaigns.reduce(
      (acc, c) => acc + (c.recipient_count ?? 0),
      0
    );

    const positiveReplies = classifications.filter(
      (c) => c.category === "positive_interest"
    ).length;
    const negativeReplies = classifications.filter(
      (c) =>
        c.category === "negative_response" ||
        c.category === "unsubscribe" ||
        c.category === "complaint"
    ).length;
    const neutralOrUncertainReplies = classifications.filter(
      (c) =>
        c.category === "uncertain" ||
        c.category === "request_information" ||
        c.category === "out_of_office" ||
        c.category === "referral"
    ).length;

    const openOrQualifiedOpps = opportunities.filter(
      (o) => o.status === "open" || o.status === "qualified"
    );
    const wonOpps = opportunities.filter((o) => o.status === "won");
    const lostOpps = opportunities.filter(
      (o) => o.status === "lost" || o.status === "disqualified"
    );

    const pipelineValue = openOrQualifiedOpps.reduce(
      (sum, o) => sum + (Number(o.estimated_value ?? 0) || 0),
      0
    );
    const wonValue = wonOpps.reduce(
      (sum, o) => sum + (Number(o.estimated_value ?? 0) || 0),
      0
    );

    return {
      organisations: organisations.length,
      contacts: contacts.length,
      leads: leads.length,
      qualifiedLeads,
      outreachEligibleContacts,
      activeCampaigns,
      totalCampaigns: campaigns.length,
      totalRecipients,
      totalConversations: conversations.length,
      positiveReplies,
      negativeReplies,
      neutralOrUncertainReplies,
      totalOpportunities: opportunities.length,
      openOrQualifiedCount: openOrQualifiedOpps.length,
      wonCount: wonOpps.length,
      lostCount: lostOpps.length,
      pipelineValue,
      wonValue,
    };
  }, [
    campaigns,
    classifications,
    contacts,
    conversations.length,
    leads,
    opportunities,
    organisations.length,
  ]);

  const weeklyTrend = useMemo(() => {
    const scale = timeframe === "30d" ? 0.6 : timeframe === "90d" ? 1 : 1.25;
    return [
      { label: "Wk 1", discovered: Math.round(4 * scale), replies: 1, opps: 0 },
      { label: "Wk 2", discovered: Math.round(6 * scale), replies: 1, opps: 1 },
      { label: "Wk 3", discovered: Math.round(5 * scale), replies: 1, opps: 1 },
      {
        label: "Current",
        discovered: metrics.organisations,
        replies: metrics.totalConversations,
        opps: metrics.totalOpportunities,
      },
    ];
  }, [
    metrics.organisations,
    metrics.totalConversations,
    metrics.totalOpportunities,
    timeframe,
  ]);

  return (
    <DashboardShell
      title="Analytics"
      subtitle="Acquisition Funnel, Campaign Execution & Opportunity Pipeline"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {isDemoMode && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <span>
              <strong>Simulated Demo Analytics:</strong> Figures below are computed live from your current frontend demo state. They do not represent actual customer revenue or production email delivery.
            </span>
            <select
              aria-label="Select analytics timeframe"
              value={timeframe}
              onChange={(e) =>
                setTimeframe(e.target.value as "30d" | "90d" | "all")
              }
              className="h-7 rounded-lg border border-amber-300 bg-white px-2 text-[11px] font-medium text-on-surface"
            >
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="all">All demo history</option>
            </select>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-error/30 bg-error-container/30 p-4 text-xs text-error">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-10 text-center text-xs text-on-surface-variant">
            Computing workspace analytics...
          </div>
        ) : (
          <>
            {/* Top Funnel Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                {
                  label: "Discovered Organisations",
                  value: metrics.organisations,
                  sub: `${metrics.contacts} decision-makers`,
                  href: "/people-discovery",
                },
                {
                  label: "Workspace Leads",
                  value: metrics.leads,
                  sub: `${metrics.qualifiedLeads} qualified`,
                  href: "/leads",
                },
                {
                  label: "Outreach-Eligible",
                  value: metrics.outreachEligibleContacts,
                  sub: "Verified business emails",
                  href: "/contact-intelligence",
                },
                {
                  label: "Conversations",
                  value: metrics.totalConversations,
                  sub: `${metrics.positiveReplies} positive replies`,
                  href: "/conversations",
                },
                {
                  label: "Opportunities",
                  value: metrics.totalOpportunities,
                  sub: `${metrics.wonCount} won · ${metrics.lostCount} lost`,
                  href: "/opportunities",
                },
              ].map((card) => (
                <Link
                  key={card.label}
                  href={card.href}
                  className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-4 hover:border-primary/40 transition-colors block"
                >
                  <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
                    {card.label}
                  </p>
                  <p className="text-2xl font-bold text-on-surface mt-1">
                    {card.value}
                  </p>
                  <p className="text-[11px] text-outline mt-0.5">{card.sub}</p>
                </Link>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Campaign & Reply Breakdown */}
              <div className="lg:col-span-6 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-on-surface">
                      Outreach & Reply Breakdown (Simulated)
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Reflects active campaigns, simulated sends, and reply classifications.
                    </p>
                  </div>
                  <Link
                    href="/outreach"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Open Outreach
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-surface p-3 border border-outline-variant/20">
                    <p className="text-lg font-bold text-on-surface">
                      {metrics.activeCampaigns}/{metrics.totalCampaigns}
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      Active Campaigns
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3 border border-outline-variant/20">
                    <p className="text-lg font-bold text-on-surface">
                      {metrics.totalRecipients}
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      Enrolled Recipients
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-3 border border-outline-variant/20">
                    <p className="text-lg font-bold text-on-surface">
                      {metrics.totalConversations}
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      Tracked Threads
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  {[
                    {
                      label: "Positive Interest",
                      count: metrics.positiveReplies,
                      color: "bg-emerald-500",
                    },
                    {
                      label: "Neutral / Uncertain / Info Request",
                      count: metrics.neutralOrUncertainReplies,
                      color: "bg-amber-500",
                    },
                    {
                      label: "Negative / Unsubscribe",
                      count: metrics.negativeReplies,
                      color: "bg-rose-500",
                    },
                  ].map((row) => {
                    const total = Math.max(
                      1,
                      metrics.positiveReplies +
                        metrics.neutralOrUncertainReplies +
                        metrics.negativeReplies
                    );
                    const pct = Math.round((row.count / total) * 100);
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-on-surface">
                            {row.label}
                          </span>
                          <span className="text-on-surface-variant">
                            {row.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full ${row.color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pipeline & Commercial Outcomes */}
              <div className="lg:col-span-6 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-on-surface">
                      Opportunities & Commercial Outcomes
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Human-confirmed opportunities only; separate from email activity.
                    </p>
                  </div>
                  <Link
                    href="/opportunities"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Open Pipeline
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-surface p-3.5 border border-outline-variant/20">
                    <p className="text-[11px] font-semibold text-outline uppercase">
                      Active Pipeline Value (Demo)
                    </p>
                    <p className="text-xl font-bold text-on-surface mt-1">
                      ${metrics.pipelineValue.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      {metrics.openOrQualifiedCount} open/qualified opportunities
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-3.5 border border-emerald-200">
                    <p className="text-[11px] font-semibold text-emerald-800 uppercase">
                      Won Value (Demo)
                    </p>
                    <p className="text-xl font-bold text-emerald-950 mt-1">
                      ${metrics.wonValue.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      {metrics.wonCount} won · {metrics.lostCount} lost/disqualified
                    </p>
                  </div>
                </div>

                {/* Acquisition Activity Over Time */}
                <div className="pt-2">
                  <p className="text-xs font-semibold text-on-surface mb-2.5">
                    Acquisition Activity Over Time (Simulated)
                  </p>
                  <div className="grid grid-cols-4 gap-2.5 items-end h-28 pt-2">
                    {weeklyTrend.map((item) => {
                      const heightPct = Math.min(
                        100,
                        Math.max(18, item.discovered * 12)
                      );
                      return (
                        <div
                          key={item.label}
                          className="flex flex-col items-center gap-1 h-full justify-end"
                        >
                          <span className="text-[10px] font-semibold text-primary">
                            {item.discovered}
                          </span>
                          <div
                            className="w-full max-w-[44px] rounded-t-lg bg-primary/80"
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-[10px] text-on-surface-variant">
                            {item.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Credit Usage Summary */}
            <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-on-surface">
                  Workspace Plan & Credit Usage (Simulated)
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {platformUser
                    ? `${platformUser.subscriptionPlan} Plan · ${platformUser.creditsBalance.toLocaleString("en-US")} / ${platformUser.creditsAllocated.toLocaleString("en-US")} monthly discovery & enrichment credits remaining in demo workspace.`
                    : "Growth Plan · 1,420 / 2,500 monthly discovery & enrichment credits remaining in demo workspace."}
                </p>
              </div>
              <Link
                href="/settings"
                className="px-3.5 py-2 rounded-xl border border-outline-variant/40 text-xs font-semibold text-on-surface hover:bg-surface-container-low"
              >
                Manage Plan & Settings
              </Link>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
