"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type { Conversation } from "@/lib/conversation-types";
import type { DeliveryAttempt } from "@/lib/delivery-types";
import { formatApiError } from "@/lib/display";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import {
  OPPORTUNITY_STAGE_STYLES,
  OPPORTUNITY_STATUS_STYLES,
  opportunityStageLabel,
  opportunityStatusLabel,
} from "@/lib/opportunity-display";
import type { Opportunity, OpportunityStatus } from "@/lib/opportunity-types";
import { campaignStatusLabel } from "@/lib/outreach-display";
import type {
  Campaign,
  CampaignRecipient,
} from "@/lib/outreach-types";
import { canReadDeliveries } from "@/lib/permissions";

type RangeKey = "30d" | "90d" | "all";

interface AnalyticsRaw {
  organisations: Organisation[];
  contacts: Contact[];
  leads: Lead[];
  campaigns: Campaign[];
  recipients: Record<string, CampaignRecipient[]>;
  attempts: Record<string, DeliveryAttempt[]>;
  conversations: Conversation[];
  opportunities: Opportunity[];
}

const RANGE_OPTIONS: Array<{ value: RangeKey; label: string }> = [
  { value: "all", label: "All recorded" },
  { value: "90d", label: "Last 90 days" },
  { value: "30d", label: "Last 30 days" },
];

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

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatAnalyticsDate(
  value: string | null | undefined,
  fallback = "Not recorded"
): string {
  const time = parseTime(value);
  if (time === null) return fallback;
  const date = new Date(time);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
}

function formatShortDate(time: number): string {
  const date = new Date(time);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

function inRange(
  value: string | null | undefined,
  range: RangeKey,
  nowMs: number
): boolean {
  if (range === "all") return true;
  const time = parseTime(value);
  if (time === null) return false;
  const days = range === "30d" ? 30 : 90;
  return time >= nowMs - days * 86_400_000 && time <= nowMs;
}

function bucketFor(
  time: number,
  range: RangeKey
): { key: string; label: string } {
  const date = new Date(time);
  if (range === "30d") {
    const key = `${date.getUTCFullYear()}-${String(
      date.getUTCMonth() + 1
    ).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
    return { key, label: formatShortDate(time) };
  }
  if (range === "90d") {
    const weekStart = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    );
    const offset = (weekStart.getUTCDay() + 6) % 7;
    weekStart.setUTCDate(weekStart.getUTCDate() - offset);
    const key = weekStart.toISOString().slice(0, 10);
    return {
      key,
      label: `Week of ${formatShortDate(weekStart.getTime())}`,
    };
  }
  const key = `${date.getUTCFullYear()}-${String(
    date.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  return {
    key,
    label: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`,
  };
}

function buildSeries(
  events: Array<{ timestamp: string | null | undefined; series: number }>,
  range: RangeKey,
  nowMs: number,
  seriesCount: number
): Array<{ label: string; values: number[] }> {
  const buckets = new Map<
    string,
    { label: string; values: number[] }
  >();
  for (const event of events) {
    const time = parseTime(event.timestamp);
    if (time === null) continue;
    if (range !== "all" && (time < nowMs - (range === "30d" ? 30 : 90) * 86_400_000 || time > nowMs)) {
      continue;
    }
    const bucket = bucketFor(time, range);
    const existing = buckets.get(bucket.key) ?? {
      label: bucket.label,
      values: Array.from({ length: seriesCount }, () => 0),
    };
    existing.values[event.series] += 1;
    buckets.set(bucket.key, existing);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => value);
}

function MetricCard({
  label,
  value,
  helper,
  icon,
  href,
}: {
  label: string;
  value: string;
  helper: string;
  icon: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
          {label}
        </p>
        <span
          className="material-symbols-outlined text-[18px] text-primary"
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-on-surface">
        {value}
      </p>
      <p className="mt-0.5 text-[10px] leading-relaxed text-on-surface-variant">
        {helper}
      </p>
    </>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3.5 transition-colors hover:border-primary/35 hover:bg-surface-container-low"
      >
        {body}
      </Link>
    );
  }
  return (
    <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3.5">
      {body}
    </div>
  );
}

function ActivityBarChart({
  title,
  description,
  seriesLabels,
  seriesClasses,
  rows,
  emptyText,
}: {
  title: string;
  description: string;
  seriesLabels: string[];
  seriesClasses: string[];
  rows: Array<{ label: string; values: number[] }>;
  emptyText: string;
}) {
  let maxValue = 0;
  rows.forEach((row) => {
    row.values.forEach((value) => {
      if (value > maxValue) maxValue = value;
    });
  });
  return (
    <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
      <h3 className="text-sm font-extrabold text-on-surface">{title}</h3>
      <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
        {description}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-on-surface-variant">
        {seriesLabels.map((label, index) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span
              className={`h-2 w-2 rounded-full ${seriesClasses[index] ?? "bg-primary"}`}
              aria-hidden="true"
            />
            {label}
          </span>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
          {emptyText}
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-[82px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[110px_minmax(0,1fr)]"
            >
              <span className="truncate text-[10px] font-semibold text-on-surface-variant">
                {row.label}
              </span>
              <div className="space-y-1">
                {row.values.map((value, index) => (
                  <div
                    key={`${row.label}-${index}`}
                    className="flex items-center gap-1.5"
                  >
                    <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-container">
                      <div
                        className={`h-full rounded-full ${
                          seriesClasses[index] ?? "bg-primary"
                        }`}
                        style={{
                          width:
                            value === 0
                              ? "0%"
                              : `${
                                  maxValue > 0
                                    ? Math.max(4, (value / maxValue) * 100)
                                    : 0
                                }%`,
                        }}
                      />
                    </div>
                    <span className="w-5 shrink-0 text-right text-[10px] font-bold text-on-surface">
                      {value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function AnalyticsWorkspace() {
  const { api, workspace, isDemoMode } = useWorkspace();
  const role = workspace?.role;
  const canReadAttempts = canReadDeliveries(role);

  const [raw, setRaw] = useState<AnalyticsRaw | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [truncatedNote, setTruncatedNote] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>("all");
  const [referenceNowMs, setReferenceNowMs] = useState(0);

  const loadAnalytics = useCallback(async () => {
    if (!workspace) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setPartialWarning(null);
    setTruncatedNote(null);
    setReferenceNowMs(Date.now());
    try {
      const base = `/workspaces/${workspace.id}`;
      const requests = [
        ["organisations", api.getWithMeta<Organisation[]>(`${base}/organisations?limit=200`)],
        ["contacts", api.getWithMeta<Contact[]>(`${base}/contacts?limit=200`)],
        ["leads", api.getWithMeta<Lead[]>(`${base}/leads?limit=200`)],
        ["campaigns", api.getWithMeta<Campaign[]>(`${base}/campaigns?limit=200`)],
        ["conversations", api.getWithMeta<Conversation[]>(`${base}/conversations?limit=200`)],
        ["opportunities", api.getWithMeta<Opportunity[]>(`${base}/opportunities?limit=200`)],
      ] as const;
      const results = await Promise.allSettled(requests.map(([, promise]) => promise));
      if (results.every((result) => result.status === "rejected")) {
        throw results[0].status === "rejected"
          ? results[0].reason
          : new Error("Unable to load analytics records.");
      }
      const failedLabels: string[] = [];
      const truncatedLabels: string[] = [];
      const values: Record<string, unknown[]> = {};
      results.forEach((result, index) => {
        const label = requests[index][0];
        if (result.status === "rejected") {
          failedLabels.push(label);
          values[label] = [];
          return;
        }
        const data = result.value.data as unknown[];
        values[label] = data;
        const totalHeader = result.value.headers.get("X-Total-Count");
        if (totalHeader !== null && Number(totalHeader) > data.length) {
          truncatedLabels.push(
            `${label} (${data.length} of ${Number(totalHeader)} loaded)`
          );
        }
      });

      const organisations = values.organisations as Organisation[];
      const contacts = values.contacts as Contact[];
      const leads = values.leads as Lead[];
      const campaigns = values.campaigns as Campaign[];
      const conversations = values.conversations as Conversation[];
      const opportunities = values.opportunities as Opportunity[];

      const recipientResults = await Promise.allSettled(
        campaigns.map((campaign) =>
          api.getWithMeta<CampaignRecipient[]>(
            `${base}/campaigns/${encodeURIComponent(campaign.id)}/recipients?limit=200`
          )
        )
      );
      const recipients: Record<string, CampaignRecipient[]> = {};
      recipientResults.forEach((result, index) => {
        const campaignId = campaigns[index].id;
        if (result.status === "fulfilled") {
          const data = result.value.data;
          recipients[campaignId] = data;
          const totalHeader = result.value.headers.get("X-Total-Count");
          if (
            totalHeader !== null &&
            Number(totalHeader) > data.length &&
            !truncatedLabels.includes("campaign recipients")
          ) {
            truncatedLabels.push("campaign recipients");
          }
        } else {
          recipients[campaignId] = [];
          if (!failedLabels.includes("campaign recipients")) {
            failedLabels.push("campaign recipients");
          }
        }
      });

      const attempts: Record<string, DeliveryAttempt[]> = {};
      if (canReadAttempts && campaigns.length > 0) {
        const attemptResults = await Promise.allSettled(
          campaigns.map((campaign) =>
            api.getWithMeta<DeliveryAttempt[]>(
              `${base}/campaigns/${encodeURIComponent(campaign.id)}/delivery-attempts`
            )
          )
        );
        attemptResults.forEach((result, index) => {
          const campaignId = campaigns[index].id;
          if (result.status === "fulfilled") {
            const data = result.value.data;
            attempts[campaignId] = data;
            const totalHeader = result.value.headers.get("X-Total-Count");
            if (
              totalHeader !== null &&
              Number(totalHeader) > data.length &&
              !truncatedLabels.includes("delivery attempts")
            ) {
              truncatedLabels.push("delivery attempts");
            }
          } else {
            attempts[campaignId] = [];
            if (!failedLabels.includes("delivery attempts")) {
              failedLabels.push("delivery attempts");
            }
          }
        });
      }

      setRaw({
        organisations,
        contacts,
        leads,
        campaigns,
        recipients,
        attempts,
        conversations,
        opportunities,
      });
      if (failedLabels.length > 0) {
        setPartialWarning(
          `Some analytics sources could not be loaded (${failedLabels.join(
            ", "
          )}); figures below may be incomplete.`
        );
      }
      if (truncatedLabels.length > 0) {
        setTruncatedNote(
          `Some list endpoints returned paginated records. This overview uses loaded records: ${truncatedLabels.join(
            ", "
          )}. A dedicated analytics endpoint is not available.`
        );
      }
    } catch (loadError) {
      setRaw(null);
      setError(
        formatApiError(loadError, "Unable to load acquisition analytics.")
      );
    } finally {
      setLoading(false);
    }
  }, [api, canReadAttempts, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAnalytics();
  }, [loadAnalytics]);

  const snapshot = useMemo(() => {
    const nowMs = referenceNowMs;
    const data = raw;
    if (!data) return null;
    const organisationsInRange = data.organisations.filter((organisation) =>
      inRange(
        organisation.created_at ?? organisation.first_observed_at,
        range,
        nowMs
      )
    );
    const contactsInRange = data.contacts.filter((contact) =>
      inRange(contact.created_at ?? contact.first_observed_at, range, nowMs)
    );
    const leadsInRange = data.leads.filter((lead) =>
      inRange(lead.created_at, range, nowMs)
    );
    const qualifiedLeads = data.leads.filter(
      (lead) =>
        !lead.archived_at &&
        lead.qualification_status === "qualified" &&
        (range === "all" ||
          inRange(lead.qualified_at, range, nowMs))
    );
    const allRecipients = Object.values(data.recipients).flat();
    const acceptedRecipients = allRecipients.filter(
      (recipient) =>
        ["sent", "replied"].includes(recipient.status) &&
        (range === "all" || inRange(recipient.updated_at, range, nowMs))
    );
    const inboundConversations = data.conversations.filter(
      (conversation) =>
        Boolean(conversation.last_inbound_at) &&
        inRange(conversation.last_inbound_at, range, nowMs)
    );
    const periodOpportunities = data.opportunities.filter((opportunity) =>
      inRange(opportunity.created_at, range, nowMs)
    );
    const activeOpportunities = data.opportunities.filter(
      (opportunity) =>
        ["open", "qualified"].includes(opportunity.status) &&
        (range === "all" || inRange(opportunity.created_at, range, nowMs))
    );
    const wonOpportunities = data.opportunities.filter(
      (opportunity) =>
        opportunity.status === "won" &&
        (range === "all" ||
          inRange(
            opportunity.won_at ?? opportunity.closed_at ?? opportunity.updated_at,
            range,
            nowMs
          ))
    );
    const lostOpportunities = data.opportunities.filter(
      (opportunity) =>
        opportunity.status === "lost" &&
        (range === "all" ||
          inRange(
            opportunity.lost_at ?? opportunity.closed_at ?? opportunity.updated_at,
            range,
            nowMs
          ))
    );
    const disqualifiedOpportunities = data.opportunities.filter(
      (opportunity) =>
        opportunity.status === "disqualified" &&
        (range === "all" ||
          inRange(
            opportunity.closed_at ?? opportunity.updated_at,
            range,
            nowMs
          ))
    );

    const wonValueByCurrency = new Map<string, number>();
    wonOpportunities.forEach((opportunity) => {
      if (
        opportunity.estimated_value === null ||
        opportunity.estimated_value === undefined ||
        String(opportunity.estimated_value).trim() === ""
      ) {
        return;
      }
      const numeric = Number(opportunity.estimated_value);
      if (!Number.isFinite(numeric)) return;
      const currency = opportunity.currency || "Currency not recorded";
      wonValueByCurrency.set(
        currency,
        (wonValueByCurrency.get(currency) ?? 0) + numeric
      );
    });
    const wonValueEntries = [...wonValueByCurrency.entries()].sort(([a], [b]) =>
      a.localeCompare(b)
    );

    const allAttempts = Object.values(data.attempts).flat();
    const hasAttempts = allAttempts.length > 0;
    const acceptedEvents: Array<{
      timestamp: string | null | undefined;
      series: number;
    }> = [];
    if (hasAttempts) {
      allAttempts
        .filter((attempt) => attempt.status === "accepted")
        .forEach((attempt) =>
          acceptedEvents.push({
            timestamp: attempt.completed_at ?? attempt.updated_at,
            series: 0,
          })
        );
    } else {
      allRecipients
        .filter((recipient) => ["sent", "replied"].includes(recipient.status))
        .forEach((recipient) =>
          acceptedEvents.push({
            timestamp: recipient.updated_at,
            series: 0,
          })
        );
    }
    const repliesEvents = data.conversations
      .filter((conversation) => Boolean(conversation.last_inbound_at))
      .map((conversation) => ({
        timestamp: conversation.last_inbound_at,
        series: 1,
      }));

    const prospectLeadSeries = buildSeries(
      [
        ...data.organisations.map((organisation) => ({
          timestamp:
            organisation.created_at ?? organisation.first_observed_at,
          series: 0,
        })),
        ...data.contacts.map((contact) => ({
          timestamp: contact.created_at ?? contact.first_observed_at,
          series: 0,
        })),
        ...data.leads.map((lead) => ({
          timestamp: lead.created_at,
          series: 1,
        })),
      ],
      range,
      nowMs,
      2
    );
    const outreachReplySeries = buildSeries(
      [...acceptedEvents, ...repliesEvents],
      range,
      nowMs,
      2
    );

    const stageDistribution = [
      "discovery",
      "initial_contact",
      "needs_assessment",
      "proposal",
      "negotiation",
      "closed",
    ].map((stage) => ({
      stage,
      label: opportunityStageLabel(stage as Opportunity["stage"]),
      count: periodOpportunities.filter(
        (opportunity) => opportunity.stage === stage
      ).length,
      style:
        OPPORTUNITY_STAGE_STYLES[stage as Opportunity["stage"]] ??
        "bg-surface-container text-on-surface-variant",
    }));

    const outcomeCounts: Record<OpportunityStatus, number> = {
      open: periodOpportunities.filter((item) => item.status === "open").length,
      qualified: periodOpportunities.filter(
        (item) => item.status === "qualified"
      ).length,
      won: wonOpportunities.length,
      lost: lostOpportunities.length,
      disqualified: disqualifiedOpportunities.length,
    };

    const failedRecipients = allRecipients.filter(
      (recipient) =>
        recipient.status === "failed" &&
        (range === "all" || inRange(recipient.updated_at, range, nowMs))
    );
    const failedAttempts = allAttempts.filter(
      (attempt) =>
        attempt.status === "failed" &&
        (range === "all" ||
          inRange(
            attempt.completed_at ?? attempt.updated_at,
            range,
            nowMs
          ))
    );

    const activityEvents: Array<{
      id: string;
      title: string;
      detail: string;
      timestamp: string;
      icon: string;
    }> = [];
    const addEvent = (
      id: string,
      title: string,
      detail: string,
      timestamp: string | null | undefined,
      icon: string
    ) => {
      const time = parseTime(timestamp);
      if (time === null) return;
      if (range !== "all" && !inRange(timestamp, range, nowMs)) return;
      activityEvents.push({
        id,
        title,
        detail,
        timestamp: new Date(time).toISOString(),
        icon,
      });
    };
    const campaignNameById = new Map(
      data.campaigns.map((campaign) => [campaign.id, campaign.name])
    );
    data.organisations.forEach((organisation) => {
      addEvent(
        `org-${organisation.id}`,
        "Prospect organisation recorded",
        organisation.name,
        organisation.created_at ?? organisation.first_observed_at,
        "business"
      );
    });
    data.contacts.forEach((contact) => {
      addEvent(
        `contact-${contact.id}`,
        "Contact recorded",
        contact.current_employment?.organisation_name
          ? `${contact.full_name} - ${contact.current_employment.organisation_name}`
          : contact.full_name,
        contact.created_at ?? contact.first_observed_at,
        "person"
      );
    });
    data.leads.forEach((lead) => {
      addEvent(
        `lead-created-${lead.id}`,
        "Lead saved",
        lead.display_name,
        lead.created_at,
        "folder_shared"
      );
      if (lead.qualification_status === "qualified") {
        addEvent(
          `lead-qualified-${lead.id}`,
          "Lead qualified",
          lead.display_name,
          lead.qualified_at,
          "verified"
        );
      }
    });
    data.campaigns.forEach((campaign) => {
      const statusTimestamp =
        campaign.status === "completed"
          ? campaign.completed_at ?? campaign.updated_at
          : campaign.status === "cancelled"
            ? campaign.cancelled_at ?? campaign.updated_at
            : campaign.status === "paused"
              ? campaign.paused_at ?? campaign.updated_at
              : campaign.status === "active" || campaign.status === "approved"
                ? campaign.approved_at ?? campaign.updated_at
                : campaign.updated_at ?? campaign.created_at;
      addEvent(
        `campaign-${campaign.id}-${campaign.status}`,
        `Campaign: ${campaignStatusLabel(campaign.status)}`,
        campaign.name,
        statusTimestamp,
        "forward_to_inbox"
      );
    });
    data.conversations.forEach((conversation) => {
      addEvent(
        `reply-${conversation.id}`,
        "Inbound reply recorded",
        [conversation.subject || "Conversation", conversation.campaign_name]
          .filter(Boolean)
          .join(" - "),
        conversation.last_inbound_at,
        "mark_email_read"
      );
    });
    data.opportunities.forEach((opportunity) => {
      if (opportunity.status === "won") {
        addEvent(
          `opp-won-${opportunity.id}`,
          "Opportunity marked won",
          opportunity.title,
          opportunity.won_at ?? opportunity.closed_at ?? opportunity.updated_at,
          "emoji_events"
        );
      } else if (opportunity.status === "lost") {
        addEvent(
          `opp-lost-${opportunity.id}`,
          "Opportunity marked lost",
          opportunity.title,
          opportunity.lost_at ?? opportunity.closed_at ?? opportunity.updated_at,
          "trending_down"
        );
      } else if (opportunity.status === "disqualified") {
        addEvent(
          `opp-disqualified-${opportunity.id}`,
          "Opportunity disqualified",
          opportunity.title,
          opportunity.closed_at ?? opportunity.updated_at,
          "block"
        );
      } else {
        addEvent(
          `opp-${opportunity.id}`,
          "Opportunity updated",
          opportunity.title,
          opportunity.updated_at ?? opportunity.created_at,
          "track_changes"
        );
      }
    });
    failedAttempts.forEach((attempt) => {
      addEvent(
        `attempt-failed-${attempt.id}`,
        "Delivery attempt failed",
        [attempt.recipient_name, campaignNameById.get(attempt.campaign_id)]
          .filter(Boolean)
          .join(" - ") || "Campaign delivery",
        attempt.completed_at ?? attempt.updated_at,
        "error"
      );
    });
    if (failedAttempts.length === 0) {
      failedRecipients.forEach((recipient) => {
        addEvent(
          `recipient-failed-${recipient.id}`,
          "Recipient sending failed",
          [recipient.recipient_name, campaignNameById.get(recipient.campaign_id)]
            .filter(Boolean)
            .join(" - ") || "Campaign recipient",
          recipient.updated_at,
          "error"
        );
      });
    }
    const recentActivity = activityEvents
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6);

    const replyCampaigns = [
      ...new Set(
        inboundConversations
          .map((conversation) =>
            conversation.campaign_id
              ? campaignNameById.get(conversation.campaign_id)
              : null
          )
          .filter((name): name is string => Boolean(name))
      ),
    ];
    const observations: string[] = [];
    if (range === "all") {
      if (qualifiedLeads.length > 0) {
        observations.push(
          `${qualifiedLeads.length} lead${
            qualifiedLeads.length === 1 ? "" : "s"
          } currently marked qualified.`
        );
      }
    } else if (qualifiedLeads.length > 0) {
      observations.push(
        `${qualifiedLeads.length} lead${
          qualifiedLeads.length === 1 ? " was" : "s were"
        } qualified in the selected period.`
      );
    }
    if (inboundConversations.length > 0) {
      observations.push(
        `${inboundConversations.length} recorded inbound repl${
          inboundConversations.length === 1 ? "y" : "ies"
        }${
          replyCampaigns.length > 0
            ? ` linked to ${replyCampaigns.join(", ")}`
            : ""
        }.`
      );
    }
    const sendingFailures = failedAttempts.length || failedRecipients.length;
    if (sendingFailures > 0) {
      observations.push(
        `${sendingFailures} sending failure${
          sendingFailures === 1 ? " was" : "s were"
        } recorded in the selected period.`
      );
    }
    if (wonOpportunities.length > 0) {
      observations.push(
        `${wonOpportunities.length} opportunit${
          wonOpportunities.length === 1 ? "y was" : "ies were"
        } recorded as won in the selected period.`
      );
    }
    if (observations.length === 0 && activeOpportunities.length > 0) {
      observations.push(
        `${activeOpportunities.length} active opportunit${
          activeOpportunities.length === 1 ? "y remains" : "ies remain"
        } open or qualified.`
      );
    }

    const hasAnyData =
      data.organisations.length +
        data.contacts.length +
        data.leads.length +
        data.campaigns.length +
        data.conversations.length +
        data.opportunities.length >
      0;
    const hasRangeActivity =
      organisationsInRange.length +
        contactsInRange.length +
        leadsInRange.length +
        acceptedRecipients.length +
        inboundConversations.length +
        activeOpportunities.length +
        wonOpportunities.length +
        lostOpportunities.length +
        disqualifiedOpportunities.length >
      0;

    return {
      metrics: {
        prospectsDiscovered:
          organisationsInRange.length + contactsInRange.length,
        organisationsInRange: organisationsInRange.length,
        contactsInRange: contactsInRange.length,
        leadsSaved: leadsInRange.length,
        qualifiedLeads: qualifiedLeads.length,
        outreachAccepted: acceptedRecipients.length,
        repliesReceived: inboundConversations.length,
        activeOpportunities: activeOpportunities.length,
        wonOpportunities: wonOpportunities.length,
        wonValueEntries,
      },
      prospectLeadSeries,
      outreachReplySeries,
      usedDeliveryAttempts: hasAttempts,
      stageDistribution,
      outcomeCounts,
      periodOpportunityCount: periodOpportunities.length,
      recentActivity,
      observations,
      failedSendingCount: sendingFailures,
      hasAnyData,
      hasRangeActivity,
    };
  }, [range, raw, referenceNowMs]);

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-sm text-on-surface-variant">
        Select or create a workspace to view analytics.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                Analytics
              </p>
              {isDemoMode ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                  Simulated demo data
                </span>
              ) : null}
            </div>
            <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
              Acquisition performance
            </h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
              A concise view of recorded acquisition activity. Metrics keep
              discovery, saved leads, qualification, outreach acceptance, inbound
              replies and opportunities distinct.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-[16px] ${
                loading ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            >
              refresh
            </span>
            Refresh
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-primary/20 bg-primary-fixed/25 px-3 py-2.5 text-[11px] leading-relaxed text-on-primary-fixed-variant">
          Computed from loaded workspace records using actual timestamps. The
          current API has no dedicated analytics endpoint or historical
          snapshots; missing timestamps are never invented.
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Analytics date range"
            className="grid w-full grid-cols-3 gap-1.5 sm:w-auto"
          >
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={range === option.value}
                onClick={() => setRange(option.value)}
                className={`min-h-9 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                  range === option.value
                    ? "border-primary bg-primary text-on-primary"
                    : "border-outline-variant/30 bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-on-surface-variant">
            Filtered by recorded event timestamps.
          </p>
        </div>
      </section>

      {partialWarning ? (
        <p
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] leading-relaxed text-amber-900"
        >
          {partialWarning}
        </p>
      ) : null}

      {truncatedNote ? (
        <p className="rounded-2xl border border-outline-variant/25 bg-surface-container-low px-4 py-3 text-[11px] leading-relaxed text-on-surface-variant">
          {truncatedNote}
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading && !snapshot ? (
        <div className="space-y-3" aria-label="Loading analytics">
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-2xl bg-surface-container-lowest"
              />
            ))}
          </div>
          <div className="h-48 animate-pulse rounded-2xl bg-surface-container-lowest" />
          <div className="h-48 animate-pulse rounded-2xl bg-surface-container-lowest" />
        </div>
      ) : null}

      {!loading && snapshot && !snapshot.hasAnyData ? (
        <div className="rounded-2xl border border-dashed border-outline-variant/35 bg-surface-container-lowest p-6 text-center">
          <span
            className="material-symbols-outlined text-3xl text-outline"
            aria-hidden="true"
          >
            bar_chart
          </span>
          <p className="mt-2 text-xs font-bold text-on-surface">
            No acquisition activity yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-on-surface-variant">
            Analytics will use recorded workspace activity after you discover
            prospects, save and qualify leads, prepare outreach, receive replies
            or create opportunities.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link
              href="/people-discovery"
              className="inline-flex min-h-9 items-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary"
            >
              Find clients
            </Link>
            <Link
              href="/leads"
              className="inline-flex min-h-9 items-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface"
            >
              Review leads
            </Link>
          </div>
        </div>
      ) : null}

      {snapshot && snapshot.hasAnyData ? (
        <>
          {!snapshot.hasRangeActivity ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline-variant/25 bg-surface-container-low px-4 py-3 text-[11px] text-on-surface-variant">
              <span>
                No recorded activity falls inside{" "}
                {RANGE_OPTIONS.find((option) => option.value === range)?.label.toLowerCase()}.
                Existing workspace records are outside this range.
              </span>
              {range !== "all" ? (
                <button
                  type="button"
                  onClick={() => setRange("all")}
                  className="min-h-8 rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-2.5 font-semibold text-on-surface"
                >
                  Show all recorded
                </button>
              ) : null}
            </div>
          ) : null}

          <section aria-label="Analytics metrics">
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <MetricCard
                label="Prospects discovered"
                value={snapshot.metrics.prospectsDiscovered.toLocaleString(
                  "en-US"
                )}
                helper={`${snapshot.metrics.organisationsInRange} organisation${
                  snapshot.metrics.organisationsInRange === 1 ? "" : "s"
                } - ${snapshot.metrics.contactsInRange} contact${
                  snapshot.metrics.contactsInRange === 1 ? "" : "s"
                } recorded`}
                icon="person_search"
                href="/people-discovery"
              />
              <MetricCard
                label="Leads saved"
                value={snapshot.metrics.leadsSaved.toLocaleString("en-US")}
                helper="Saved workspace leads; not automatically qualified"
                icon="folder_shared"
                href="/leads"
              />
              <MetricCard
                label="Qualified leads"
                value={snapshot.metrics.qualifiedLeads.toLocaleString("en-US")}
                helper="Non-archived leads marked qualified"
                icon="verified"
                href="/leads"
              />
              <MetricCard
                label="Outreach accepted"
                value={snapshot.metrics.outreachAccepted.toLocaleString("en-US")}
                helper="Accepted by sending service - not inbox delivery"
                icon="forward_to_inbox"
                href="/outreach"
              />
              <MetricCard
                label="Inbound replies"
                value={snapshot.metrics.repliesReceived.toLocaleString("en-US")}
                helper="Conversations with a recorded inbound reply"
                icon="mark_email_read"
                href="/conversations"
              />
              <MetricCard
                label="Active opportunities"
                value={snapshot.metrics.activeOpportunities.toLocaleString(
                  "en-US"
                )}
                helper="Open or qualified opportunities"
                icon="track_changes"
                href="/opportunities"
              />
              <MetricCard
                label="Won opportunities"
                value={snapshot.metrics.wonOpportunities.toLocaleString("en-US")}
                helper={
                  snapshot.metrics.wonValueEntries.length > 0
                    ? `Recorded value: ${snapshot.metrics.wonValueEntries
                        .map(
                          ([currency, amount]) =>
                            `${currency} ${amount.toLocaleString("en-US")}`
                        )
                        .join(", ")} (not collected revenue)`
                    : "No estimated won value recorded"
                }
                icon="emoji_events"
                href="/opportunities"
              />
              <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                  Sending failures
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-on-surface">
                  {snapshot.failedSendingCount.toLocaleString("en-US")}
                </p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-on-surface-variant">
                  Failed delivery attempts or recipients recorded in range
                </p>
              </div>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-on-surface-variant">
              Accepted outreach means SMTP/sending-service acceptance for
              processing, not inbox delivery. Outbound messages are never counted
              as replies. Opportunity value is an estimate, not revenue.
            </p>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ActivityBarChart
              title="Prospect and lead activity"
              description="Recorded organisations, contacts and saved leads grouped by actual creation timestamps."
              seriesLabels={["Prospects discovered", "Leads saved"]}
              seriesClasses={["bg-primary", "bg-secondary"]}
              rows={snapshot.prospectLeadSeries}
              emptyText="No prospect or lead creation timestamps are recorded in this range."
            />
            <ActivityBarChart
              title="Outreach acceptance and recorded replies"
              description={
                snapshot.usedDeliveryAttempts
                  ? "Accepted delivery attempts and recorded inbound reply timestamps from workspace records."
                  : "Accepted recipient statuses and recorded inbound reply timestamps; delivery attempt history was unavailable for the current role."
              }
              seriesLabels={["Outreach accepted", "Inbound replies"]}
              seriesClasses={["bg-primary", "bg-secondary"]}
              rows={snapshot.outreachReplySeries}
              emptyText="No outreach acceptance or inbound reply timestamps are recorded in this range."
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h3 className="text-sm font-extrabold text-on-surface">
                Opportunity stage distribution
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                Current recorded stage for opportunities created in the selected
                period.
              </p>
              {snapshot.periodOpportunityCount === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
                  No opportunities were created in this range.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {snapshot.stageDistribution.map((row) => {
                    const max = Math.max(
                      1,
                      ...snapshot.stageDistribution.map((item) => item.count)
                    );
                    return (
                      <li
                        key={row.stage}
                        className="grid grid-cols-[110px_minmax(0,1fr)_24px] items-center gap-2"
                      >
                        <span className="truncate text-[10px] font-semibold text-on-surface-variant">
                          {row.label}
                        </span>
                        <div className="h-2 overflow-hidden rounded-full bg-surface-container">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{
                              width: `${Math.max(
                                0,
                                (row.count / max) * 100
                              )}%`,
                            }}
                          />
                        </div>
                        <span className="text-right text-[10px] font-bold text-on-surface">
                          {row.count}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h3 className="text-sm font-extrabold text-on-surface">
                Recorded opportunity outcomes
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                Actual opportunity status counts for the selected period.
                Terminal outcomes use their recorded win/loss/closure dates.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  ["open", "qualified", "won", "lost", "disqualified"] as OpportunityStatus[]
                ).map((status) => (
                  <div
                    key={status}
                    className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
                  >
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${OPPORTUNITY_STATUS_STYLES[status]}`}
                    >
                      {opportunityStatusLabel(status)}
                    </span>
                    <p className="mt-1.5 text-lg font-extrabold text-on-surface">
                      {snapshot.outcomeCounts[status]}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-on-surface-variant">
                Open and qualified counts use opportunities created in the
                selected period; won, lost and disqualified counts use their
                recorded outcome dates. Won value is not necessarily collected
                revenue.
              </p>
              {snapshot.metrics.wonValueEntries.length > 0 ? (
                <p className="mt-2 text-[11px] font-semibold text-on-surface">
                  Recorded won value:{" "}
                  {snapshot.metrics.wonValueEntries
                    .map(
                      ([currency, amount]) =>
                        `${currency} ${amount.toLocaleString("en-US")}`
                    )
                    .join(", ")}
                </p>
              ) : null}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h3 className="text-sm font-extrabold text-on-surface">
                What the records show
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                Simple observations grounded in the selected records. No causal
                claims or AI recommendations are generated.
              </p>
              {snapshot.observations.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
                  No qualifying observations for this range. Observations appear
                  when relevant records exist.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {snapshot.observations.map((observation) => (
                    <li
                      key={observation}
                      className="flex items-start gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface"
                    >
                      <span className="material-symbols-outlined mt-0.5 shrink-0 text-[15px] text-primary" aria-hidden="true">
                        observations
                      </span>
                      <span className="min-w-0 break-words">{observation}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
              <h3 className="text-sm font-extrabold text-on-surface">
                Recent recorded activity
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                The latest recorded events in the selected range.
              </p>
              {snapshot.recentActivity.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
                  No recorded activity timestamps fall in this range.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {snapshot.recentActivity.map((event) => (
                    <li
                      key={event.id}
                      className="flex items-start gap-2.5 rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-fixed text-on-primary-fixed-variant">
                        <span
                          className="material-symbols-outlined text-[15px]"
                          aria-hidden="true"
                        >
                          {event.icon}
                        </span>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-on-surface">
                          {event.title}
                        </p>
                        <p className="break-words text-[10px] text-on-surface-variant">
                          {event.detail}
                        </p>
                        <p className="mt-0.5 text-[10px] text-outline">
                          {formatAnalyticsDate(event.timestamp)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
