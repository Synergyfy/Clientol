"use client";

import { useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/DashboardShell";
import AutonomyControlBar, {
  type AutonomyMode,
  type ExecutionStatus,
} from "@/components/dashboard/AutonomyControlBar";
import AcquisitionKpiStrip from "@/components/dashboard/AcquisitionKpiStrip";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatRole } from "@/lib/display";

interface CampaignRow {
  id: string;
  name: string;
  channel: string;
  status: "Active" | "Paused" | "Failed";
  sent: number;
  delivered: number;
  replies: number;
  bounced: number;
  note: string;
}

interface ConversationItem {
  id: string;
  prospect: string;
  role: string;
  company: string;
  type: "Meeting Request" | "Interested Reply" | "Opportunity Escalation";
  snippet: string;
  time: string;
  requiresHumanAction: boolean;
}

interface ActionCentreItem {
  id: string;
  category:
    | "Pending Approval"
    | "Uncertain Classification"
    | "Failed Step"
    | "Permission Alert"
    | "Onboarding";
  title: string;
  detail: string;
  actionLabel: string;
  href?: string;
  severity: "high" | "medium" | "info";
}

interface BuyingSignal {
  id: string;
  company: string;
  signal: string;
  source: string;
  date: string;
  relevance: string;
  confidence: "High" | "Medium";
}

const INITIAL_CAMPAIGNS: CampaignRow[] = [
  {
    id: "cmp-1",
    name: "EMEA SaaS Operations Outreach",
    channel: "Email (Authorised)",
    status: "Active",
    sent: 640,
    delivered: 632,
    replies: 46,
    bounced: 8,
    note: "Step 2 of 3 running",
  },
  {
    id: "cmp-2",
    name: "Series A Product Leaders",
    channel: "Email (Authorised)",
    status: "Active",
    sent: 410,
    delivered: 405,
    replies: 29,
    bounced: 5,
    note: "Checkpoint at 500 sends",
  },
  {
    id: "cmp-3",
    name: "UK Fintech Expansion Accounts",
    channel: "Email (Authorised)",
    status: "Paused",
    sent: 190,
    delivered: 186,
    replies: 11,
    bounced: 4,
    note: "Paused by user rule",
  },
  {
    id: "cmp-4",
    name: "DACH Compliance & Ops",
    channel: "Email (Authorised)",
    status: "Failed",
    sent: 45,
    delivered: 41,
    replies: 2,
    bounced: 4,
    note: "Mailbox token expired — reconnect in Settings",
  },
];

const CONVERSATIONS: ConversationItem[] = [
  {
    id: "conv-1",
    prospect: "Marcus Vance",
    role: "VP Engineering",
    company: "LinearScale",
    type: "Meeting Request",
    snippet: "Happy to explore a 20-minute walkthrough next Tuesday afternoon.",
    time: "18m ago",
    requiresHumanAction: true,
  },
  {
    id: "conv-2",
    prospect: "Elena Rostova",
    role: "Director of Revenue Ops",
    company: "FinScale",
    type: "Opportunity Escalation",
    snippet: "Asked about multi-seat pricing and procurement timeline for Q1.",
    time: "1h ago",
    requiresHumanAction: true,
  },
  {
    id: "conv-3",
    prospect: "David Kross",
    role: "Head of Growth",
    company: "Vanta",
    type: "Interested Reply",
    snippet: "Timing is good — can you share two relevant customer case studies?",
    time: "3h ago",
    requiresHumanAction: false,
  },
];

const ACTION_CENTRE_ITEMS: ActionCentreItem[] = [
  {
    id: "act-1",
    category: "Pending Approval",
    title: "6 personalised outreach drafts ready",
    detail: "Supervised checkpoint before sending to EMEA SaaS batch.",
    actionLabel: "Review Drafts",
    severity: "high",
  },
  {
    id: "act-2",
    category: "Uncertain Classification",
    title: "2 replies need human classification",
    detail: "AI flagged ambiguous out-of-office / referral responses.",
    actionLabel: "Classify Replies",
    severity: "medium",
  },
  {
    id: "act-3",
    category: "Failed Step",
    title: "DACH campaign mailbox disconnected",
    detail: "OAuth token expired; outbound steps halted safely.",
    actionLabel: "Fix Connection",
    href: "/settings",
    severity: "high",
  },
  {
    id: "act-4",
    category: "Permission Alert",
    title: "LinkedIn channel not authorised",
    detail: "Only authorised email channel is currently enabled.",
    actionLabel: "Manage Channels",
    href: "/settings",
    severity: "info",
  },
  {
    id: "act-5",
    category: "Onboarding",
    title: "Complete suppression list import",
    detail: "Upload existing customer domains to prevent unwanted outreach.",
    actionLabel: "Complete Step",
    href: "/settings",
    severity: "info",
  },
];

const BUYING_SIGNALS: BuyingSignal[] = [
  {
    id: "sig-1",
    company: "FinScale Ltd",
    signal: "Posted 3 RevOps & CRM implementation roles",
    source: "Official Careers Page",
    date: "2 days ago",
    relevance: "Matches RevOps automation ICP",
    confidence: "High",
  },
  {
    id: "sig-2",
    company: "Northbridge Logistics",
    signal: "Announced UK & EU warehouse expansion",
    source: "Official Press Release",
    date: "4 days ago",
    relevance: "Indicates vendor procurement cycle",
    confidence: "Medium",
  },
  {
    id: "sig-3",
    company: "Helios Cloud",
    signal: "Published public RFP for outbound analytics",
    source: "Public Tender Registry",
    date: "5 days ago",
    relevance: "Direct service alignment",
    confidence: "High",
  },
];

const RECENT_ACTIVITY = [
  {
    id: "ev-1",
    kind: "Discovery",
    title: "Discovered 48 B2B SaaS accounts in UK & Ireland",
    meta: "Official Business Registry + Licensed Provider · 35m ago",
    icon: "person_search",
  },
  {
    id: "ev-2",
    kind: "Automation",
    title: "Prepared 6 personalised drafts for Supervised review",
    meta: "Automation Studio · 1h ago",
    icon: "smart_toy",
  },
  {
    id: "ev-3",
    kind: "Campaign",
    title: "EMEA SaaS Operations dispatched 84 permitted emails",
    meta: "Suppression & opt-out checks passed · 2h ago",
    icon: "forward_to_inbox",
  },
];

export default function DashboardPage() {
  const { user, workspace } = useWorkspace();
  const [dateRange, setDateRange] = useState("Last 30 Days");
  const [autonomyMode, setAutonomyMode] = useState<AutonomyMode>("supervised");
  const [executionStatus, setExecutionStatus] = useState<ExecutionStatus>("active");
  const [campaigns, setCampaigns] = useState<CampaignRow[]>(INITIAL_CAMPAIGNS);
  const [activityTab, setActivityTab] = useState<"signals" | "activity">("signals");
  const [inlineToast, setInlineToast] = useState<string | null>(null);

  const handleTogglePause = () => {
    setExecutionStatus((prev) => (prev === "paused" ? "active" : "paused"));
  };

  const handleEmergencyStop = () => {
    setExecutionStatus("paused");
    setCampaigns((prev) =>
      prev.map((c) => (c.status === "Active" ? { ...c, status: "Paused", note: "Halted by Emergency Stop" } : c))
    );
    setInlineToast("Emergency Stop executed: all active outbound campaigns have been paused safely.");
  };

  const toggleCampaignStatus = (id: string) => {
    setCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== id || c.status === "Failed") return c;
        const nextStatus = c.status === "Active" ? "Paused" : "Active";
        return {
          ...c,
          status: nextStatus,
          note: nextStatus === "Paused" ? "Paused by user" : "Step 2 of 3 running",
        };
      })
    );
  };

  // Campaign-level totals (kept inside Campaign Overview per KPI rule)
  const totalSent = campaigns.reduce((acc, c) => acc + c.sent, 0);
  const totalDelivered = campaigns.reduce((acc, c) => acc + c.delivered, 0);
  const totalReplies = campaigns.reduce((acc, c) => acc + c.replies, 0);
  const totalBounced = campaigns.reduce((acc, c) => acc + c.bounced, 0);

  const firstName = user?.display_name.trim().split(/\s+/)[0] ?? "there";
  const workspaceName = workspace?.name ?? "Workspace";
  const roleLabel = workspace ? formatRole(workspace.role) : "Workspace";

  return (
    <DashboardShell
      title="Dashboard"
      subtitle="Client-Acquisition Control Centre"
    >
      {/* Inline feedback banner for actions */}
      {inlineToast && (
        <div className="mb-4 rounded-xl bg-surface-container-lowest border border-primary/25 px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2 text-xs text-on-surface">
            <span className="material-symbols-outlined text-primary text-[18px]">info</span>
            <span>{inlineToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setInlineToast(null)}
            className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* =========================================================================
          1. DESKTOP & TABLET VIEW (md+ screens)
          ========================================================================= */}
      <div className="hidden md:flex flex-col gap-5">
        {/* A. Welcome & Workspace Context */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-on-surface-variant">
              <span className="font-semibold text-on-surface">{workspaceName}</span>
              <span>·</span>
              <span className="px-2 py-0.5 rounded-full bg-surface-container text-[10px] font-bold text-on-surface-variant">
                {roleLabel}
              </span>
              <span>·</span>
              <span>Sample preview data</span>
            </div>
            <h1 className="text-xl font-bold text-on-surface tracking-tight mt-0.5">
              Welcome back, {firstName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              aria-label="Select date range"
              className="h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs font-medium text-on-surface outline-hidden shadow-2xs cursor-pointer"
            >
              <option>Last 7 Days</option>
              <option>Last 30 Days</option>
              <option>This Quarter</option>
            </select>

            <Link
              href="/people-discovery"
              className="h-9 px-3.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 shadow-2xs transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">person_search</span>
              <span>Discover Prospects</span>
            </Link>

            <button
              type="button"
              onClick={() => setInlineToast("Outreach campaign builder will open in the Outreach module.")}
              className="h-9 px-4 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>New Campaign</span>
            </button>
          </div>
        </div>

        {/* Autonomy & Control Area */}
        <AutonomyControlBar
          mode={autonomyMode}
          onModeChange={setAutonomyMode}
          status={executionStatus}
          onTogglePause={handleTogglePause}
          onEmergencyStop={handleEmergencyStop}
          onReviewControls={() =>
            setInlineToast("Automation Studio rules & checkpoint configuration will be managed in the Automation Studio module.")
          }
        />

        {/* B. 5 Primary Acquisition Metrics */}
        <AcquisitionKpiStrip />

        {/* Main 12-Col Operating Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Primary Column (8 cols on lg, full width on md tablet) */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* D. Campaign Overview (includes Sent, Delivered, Replies, Bounced) */}
            <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-outline-variant/15">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">
                    Campaign Overview &amp; Execution
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Authorised channel performance and campaigns requiring attention
                  </p>
                </div>

                {/* Delivery Summary Pills (kept out of main KPI strip) */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded-lg bg-surface-container-low text-on-surface font-medium">
                    Sent: <strong className="font-bold">{totalSent.toLocaleString()}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-surface-container-low text-on-surface font-medium">
                    Delivered: <strong className="font-bold">{totalDelivered.toLocaleString()}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-surface-container-low text-on-surface font-medium">
                    Replies: <strong className="font-bold text-primary">{totalReplies}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-error-container/50 text-on-error-container font-medium">
                    Bounced: <strong className="font-bold">{totalBounced}</strong>
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto mt-2">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant/15 text-[10px] font-bold uppercase tracking-wider text-outline">
                      <th className="py-2.5 pr-3">Campaign</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Sent</th>
                      <th className="py-2.5 px-3 text-right">Delivered</th>
                      <th className="py-2.5 px-3 text-right">Replies</th>
                      <th className="py-2.5 px-3 text-right">Bounced</th>
                      <th className="py-2.5 pl-3 text-right">Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/10">
                    {campaigns.map((c) => {
                      const badgeStyle =
                        c.status === "Active"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : c.status === "Paused"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-error-container text-on-error-container border-error/20";

                      return (
                        <tr key={c.id} className="hover:bg-surface-container-low/40 transition-colors">
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-on-surface">{c.name}</p>
                            <p className="text-[11px] text-on-surface-variant">
                              {c.channel} · {c.note}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeStyle}`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-on-surface">
                            {c.sent}
                          </td>
                          <td className="py-3 px-3 text-right text-on-surface-variant">
                            {c.delivered}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-primary">
                            {c.replies}
                          </td>
                          <td className="py-3 px-3 text-right text-on-surface-variant">
                            {c.bounced}
                          </td>
                          <td className="py-3 pl-3 text-right">
                            {c.status === "Failed" ? (
                              <Link
                                href="/settings"
                                className="text-[11px] font-bold text-error hover:underline"
                              >
                                Fix
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleCampaignStatus(c.id)}
                                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                              >
                                {c.status === "Active" ? "Pause" : "Resume"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* E. Conversations & Emerging Opportunities */}
            <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-outline-variant/15">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">
                    Conversations &amp; Opportunities
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Incoming responses, meeting requests, and deals escalated for human review
                  </p>
                </div>
                <span className="text-[11px] font-medium text-on-surface-variant bg-surface-container-low px-2.5 py-1 rounded-lg">
                  Human takeover required for commercial terms
                </span>
              </div>

              <div className="divide-y divide-outline-variant/15 mt-1">
                {CONVERSATIONS.map((item) => (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">
                          {item.prospect}
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          {item.role} · {item.company}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.type === "Opportunity Escalation"
                              ? "bg-secondary-fixed text-on-secondary-fixed-variant"
                              : item.type === "Meeting Request"
                              ? "bg-primary-fixed text-on-primary-fixed-variant"
                              : "bg-surface-container text-on-surface"
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className="text-[10px] text-outline">{item.time}</span>
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1 truncate">
                        &ldquo;{item.snippet}&rdquo;
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setInlineToast(
                            `Opened conversation preview for ${item.prospect} (${item.company}). Full inbox coming in Conversations module.`
                          )
                        }
                        className="h-8 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-[11px] font-semibold text-on-surface transition-colors cursor-pointer"
                      >
                        Open Conversation
                      </button>
                      {item.requiresHumanAction && (
                        <button
                          type="button"
                          onClick={() =>
                            setInlineToast(
                              `Reviewing escalated opportunity for ${item.company}. Commercial negotiations are always user-led.`
                            )
                          }
                          className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          Review Opportunity
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* C. Acquisition Activity & Evidence-Based Buying Signals */}
            <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-outline-variant/15">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">
                    Acquisition Activity &amp; Buying Signals
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Evidence-based indicators with source provenance — not guaranteed purchase intent
                  </p>
                </div>

                <div className="inline-flex p-0.5 rounded-lg bg-surface-container-low border border-outline-variant/25 text-xs">
                  <button
                    type="button"
                    onClick={() => setActivityTab("signals")}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      activityTab === "signals"
                        ? "bg-surface-container-lowest text-primary shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Buying Signals ({BUYING_SIGNALS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityTab("activity")}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                      activityTab === "activity"
                        ? "bg-surface-container-lowest text-primary shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Execution Log ({RECENT_ACTIVITY.length})
                  </button>
                </div>
              </div>

              {activityTab === "signals" ? (
                <div className="divide-y divide-outline-variant/15 mt-1">
                  {BUYING_SIGNALS.map((sig) => (
                    <div
                      key={sig.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-on-surface">
                            {sig.company}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary-fixed/60 text-on-secondary-fixed-variant">
                            {sig.confidence} Confidence Indicator
                          </span>
                          <span className="text-[11px] text-outline">
                            {sig.source} · {sig.date}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface mt-1">{sig.signal}</p>
                        <p className="text-[11px] text-on-surface-variant">
                          Relevance: {sig.relevance}
                        </p>
                      </div>

                      <Link
                        href="/people-discovery"
                        className="h-8 px-3 rounded-lg bg-surface-container-low hover:bg-surface-container text-[11px] font-semibold text-primary inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Inspect Account</span>
                        <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-outline-variant/15 mt-1">
                  {RECENT_ACTIVITY.map((ev) => (
                    <div key={ev.id} className="py-3 flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-surface-container-low text-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[17px]">{ev.icon}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-on-surface">{ev.title}</p>
                        <p className="text-[11px] text-on-surface-variant mt-0.5">
                          <span className="font-semibold text-primary">{ev.kind}</span> · {ev.meta}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Control Rail (4 cols on lg) */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* F. Action Centre */}
            <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-5">
              <div className="flex items-center justify-between pb-3 border-b border-outline-variant/15">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">Action Centre</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Approvals, exceptions &amp; account readiness
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[11px] font-bold">
                  {ACTION_CENTRE_ITEMS.length}
                </span>
              </div>

              <div className="space-y-2.5 mt-3.5">
                {ACTION_CENTRE_ITEMS.map((item) => {
                  const dotColor =
                    item.severity === "high"
                      ? "bg-error"
                      : item.severity === "medium"
                      ? "bg-amber-500"
                      : "bg-primary";

                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                          {item.category}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-on-surface">{item.title}</p>
                      <p className="text-[11px] text-on-surface-variant leading-snug">
                        {item.detail}
                      </p>
                      <div className="pt-1">
                        {item.href ? (
                          <Link
                            href={item.href}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                          >
                            <span>{item.actionLabel}</span>
                            <span className="material-symbols-outlined text-[13px]">
                              arrow_forward
                            </span>
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setInlineToast(
                                `Action "${item.actionLabel}" opened. Dedicated module view is scheduled in the next phase.`
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
                          >
                            <span>{item.actionLabel}</span>
                            <span className="material-symbols-outlined text-[13px]">
                              arrow_forward
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* G. Consolidated Usage & Subscription Overview */}
            <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-on-surface">Usage &amp; Subscription</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Pro Workspace · Team Plan
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-[10px] font-bold">
                  ACTIVE
                </span>
              </div>

              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-on-surface-variant">Remaining Credits</span>
                  <span className="font-bold text-on-surface">4,250 / 5,000</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: "85%" }} />
                </div>
                <div className="flex items-center justify-between text-[11px] text-outline">
                  <span>750 used this cycle</span>
                  <span>Renews in 12 days</span>
                </div>
              </div>

              <Link
                href="/settings"
                className="w-full h-9 rounded-lg bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 border border-outline-variant/25 transition-colors"
              >
                <span>Manage Plan &amp; Usage</span>
                <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
              </Link>
            </section>
          </div>
        </div>
      </div>

      {/* =========================================================================
          2. MOBILE VIEW (< md screens — Compact Action-First Layout)
          ========================================================================= */}
      <div className="flex flex-col gap-3 md:hidden">
        {/* Top Greeting & Date */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-medium text-outline block leading-none mb-1 truncate">
              {workspaceName} · Sample Data
            </span>
            <h1 className="text-sm font-bold text-on-surface tracking-tight truncate">
              Welcome back, {firstName}
            </h1>
          </div>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            aria-label="Date range"
            className="text-[11px] font-semibold text-primary bg-surface-container-low border border-outline-variant/30 rounded-full px-2.5 py-1 outline-hidden shrink-0"
          >
            <option>Last 30 Days</option>
            <option>Last 7 Days</option>
            <option>This Quarter</option>
          </select>
        </div>

        {/* Compact Autonomy & Emergency Stop Card */}
        <AutonomyControlBar
          mode={autonomyMode}
          onModeChange={setAutonomyMode}
          status={executionStatus}
          onTogglePause={handleTogglePause}
          onEmergencyStop={handleEmergencyStop}
        />

        {/* 3 Quick Action Tiles */}
        <div className="grid grid-cols-3 gap-2">
          <Link
            href="/people-discovery"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-primary text-on-primary shadow-2xs active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined text-[18px] mb-0.5">person_search</span>
            <span className="text-[11px] font-semibold whitespace-nowrap">Discover</span>
          </Link>
          <button
            type="button"
            onClick={() => setInlineToast("6 pending outreach drafts await your approval.")}
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-surface-container-lowest text-on-surface border border-outline-variant/25 shadow-2xs active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined text-[18px] text-secondary mb-0.5">
              pending_actions
            </span>
            <span className="text-[11px] font-semibold whitespace-nowrap">Approvals (6)</span>
          </button>
          <button
            type="button"
            onClick={() => setInlineToast("3 prospect replies need review.")}
            className="flex flex-col items-center justify-center py-2 px-1 rounded-xl bg-surface-container-lowest text-on-surface border border-outline-variant/25 shadow-2xs active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined text-[18px] text-primary mb-0.5">forum</span>
            <span className="text-[11px] font-semibold whitespace-nowrap">Inbox (3)</span>
          </button>
        </div>

        {/* Compact 2x2 Summary KPIs */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs">
            <span className="text-[10px] font-bold text-outline uppercase block">Qualified</span>
            <span className="text-lg font-bold text-on-surface leading-tight">418</span>
            <span className="text-[10px] text-on-surface-variant block truncate">
              312 outreach-eligible
            </span>
          </div>
          <div className="p-2.5 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs">
            <span className="text-[10px] font-bold text-outline uppercase block">Positive Replies</span>
            <span className="text-lg font-bold text-primary leading-tight">28</span>
            <span className="text-[10px] text-on-surface-variant block truncate">
              Platform-measured
            </span>
          </div>
          <div className="p-2.5 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs">
            <span className="text-[10px] font-bold text-outline uppercase block">Opportunities</span>
            <span className="text-lg font-bold text-emerald-700 leading-tight">9</span>
            <span className="text-[10px] text-on-surface-variant block truncate">
              Human-confirmed
            </span>
          </div>
          <div className="p-2.5 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs">
            <span className="text-[10px] font-bold text-outline uppercase block">Credits</span>
            <span className="text-lg font-bold text-on-surface leading-tight">4,250</span>
            <span className="text-[10px] text-on-surface-variant block truncate">
              Pro · 5,000 quota
            </span>
          </div>
        </div>

        {/* Mobile Priority Action Centre */}
        <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-on-surface">Pending Approvals &amp; Alerts</h2>
            <span className="text-[10px] font-bold text-primary bg-primary-fixed px-1.5 py-0.5 rounded-full">
              {ACTION_CENTRE_ITEMS.length}
            </span>
          </div>
          {ACTION_CENTRE_ITEMS.slice(0, 3).map((item) => (
            <div
              key={item.id}
              className="p-2 rounded-lg bg-surface-container-low flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-on-surface truncate">{item.title}</p>
                <p className="text-[10px] text-on-surface-variant truncate">{item.category}</p>
              </div>
              {item.href ? (
                <Link href={item.href} className="text-[10px] font-bold text-primary shrink-0">
                  {item.actionLabel}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setInlineToast(`Action "${item.actionLabel}" opened.`)}
                  className="text-[10px] font-bold text-primary shrink-0"
                >
                  {item.actionLabel}
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Mobile New Conversations */}
        <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs space-y-2">
          <h2 className="text-xs font-bold text-on-surface">New Conversations</h2>
          {CONVERSATIONS.slice(0, 2).map((c) => (
            <div
              key={c.id}
              className="p-2 rounded-lg bg-surface-container-low flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-on-surface truncate">
                  {c.prospect} · {c.company}
                </p>
                <p className="text-[10px] text-on-surface-variant truncate">{c.type}</p>
              </div>
              <button
                type="button"
                onClick={() => setInlineToast(`Opening conversation with ${c.prospect}.`)}
                className="text-[10px] font-bold text-primary shrink-0"
              >
                Open
              </button>
            </div>
          ))}
        </div>

        {/* Mobile Campaign Status */}
        <div className="p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs space-y-2">
          <h2 className="text-xs font-bold text-on-surface">Campaign Status</h2>
          {campaigns.slice(0, 3).map((c) => (
            <div
              key={c.id}
              className="p-2 rounded-lg bg-surface-container-low flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-on-surface truncate">{c.name}</p>
                <p className="text-[10px] text-on-surface-variant truncate">
                  Sent {c.sent} · Replies {c.replies}
                </p>
              </div>
              <span
                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                  c.status === "Active"
                    ? "bg-emerald-50 text-emerald-800"
                    : c.status === "Paused"
                    ? "bg-amber-50 text-amber-800"
                    : "bg-error-container text-on-error-container"
                }`}
              >
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
