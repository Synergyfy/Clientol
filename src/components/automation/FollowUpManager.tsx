"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

import FollowUpSequenceEditor from "@/components/outreach/FollowUpSequenceEditor";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  FOLLOW_UP_PROGRESS_LABELS,
  FOLLOW_UP_PROGRESS_STYLES,
  FOLLOW_UP_RUN_LABELS,
  FOLLOW_UP_RUN_STYLES,
  formatAutomationDate,
  formatDelaySeconds,
} from "@/lib/automation-display";
import { formatApiError } from "@/lib/display";
import {
  CAMPAIGN_STATUS_STYLES,
  RECIPIENT_STATUS_STYLES,
  attemptStatusLabel,
  campaignStatusLabel,
  isCampaignEditableStatus,
  recipientStatusLabel,
} from "@/lib/outreach-display";
import type {
  Campaign,
  CampaignDetail,
  CampaignRecipient,
  FollowUpProgress,
  FollowUpSequence,
} from "@/lib/outreach-types";
import {
  canManageCampaigns,
  canReadCampaigns,
} from "@/lib/permissions";

interface FollowUpManagerProps {
  focusCampaignId: string | null;
  onSelectCampaign: (campaignId: string | null) => void;
}

interface CampaignFollowUpBundle {
  campaign: CampaignDetail;
  sequence: FollowUpSequence;
  progress: FollowUpProgress[];
  recipients: CampaignRecipient[];
}

type Feedback = { kind: "success" | "error"; message: string } | null;

function sequenceState(
  campaign: CampaignDetail,
  stepCount: number
): { label: string; tone: string; detail: string } {
  if (stepCount === 0) {
    return {
      label: "No sequence configured",
      tone: "bg-surface-container text-on-surface-variant",
      detail: "Only the initial campaign message is configured.",
    };
  }
  switch (campaign.status) {
    case "draft":
    case "in_review":
    case "approved":
      return {
        label: "In preparation",
        tone: "bg-amber-50 text-amber-800",
        detail:
          "Editable sequence. Follow-ups cannot run until the campaign is approved and launched.",
      };
    case "scheduled":
      return {
        label: "Prepared with campaign",
        tone: "bg-secondary-fixed text-on-secondary-fixed-variant",
        detail: "Follow-ups remain bound to the campaign approval and launch state.",
      };
    case "active":
      return {
        label: "Active with campaign",
        tone: "bg-primary text-on-primary",
        detail:
          "Follow-up steps can run only after the prior message is accepted and while eligibility remains valid.",
      };
    case "paused":
      return {
        label: "Paused with campaign",
        tone: "bg-error-container/40 text-error",
        detail: "Follow-ups are not active while the campaign is paused.",
      };
    case "completed":
      return {
        label: "Campaign completed",
        tone: "bg-secondary-fixed text-on-secondary-fixed-variant",
        detail:
          "No initial messages remain queued. Recorded follow-up runs keep their own individual status.",
      };
    case "cancelled":
      return {
        label: "Cancelled with campaign",
        tone: "bg-error-container/40 text-error",
        detail: "Cancelled campaigns do not activate or send follow-ups.",
      };
  }
}

function outreachCampaignHref(campaign: CampaignDetail): string {
  return `/outreach?campaign=${encodeURIComponent(campaign.id)}&step=${
    isCampaignEditableStatus(campaign.status) ? "review" : "activity"
  }`;
}

export default function FollowUpManager({
  focusCampaignId,
  onSelectCampaign,
}: FollowUpManagerProps) {
  const { api, workspace } = useWorkspace();
  const role = workspace?.role;
  const canRead = canReadCampaigns(role);
  const canManage = canManageCampaigns(role);

  const [items, setItems] = useState<CampaignFollowUpBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const showFeedback = (kind: "success" | "error", message: string) => {
    setFeedback({ kind, message });
  };

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const loadCampaignBundle = useCallback(
    async (
      workspaceId: string,
      campaign: Campaign
    ): Promise<CampaignFollowUpBundle> => {
      const base = `/workspaces/${workspaceId}/campaigns/${encodeURIComponent(
        campaign.id
      )}`;
      const [detail, sequence, progress, recipients] = await Promise.all([
        api.get<CampaignDetail>(base),
        api.get<FollowUpSequence>(`${base}/follow-up-sequence`),
        api.get<FollowUpProgress[]>(`${base}/follow-up-progress`),
        api.get<CampaignRecipient[]>(`${base}/recipients?limit=200`),
      ]);
      return { campaign: detail, sequence, progress, recipients };
    },
    [api]
  );

  const loadData = useCallback(async () => {
    if (!workspace || !canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const base = `/workspaces/${workspace.id}`;
      const list = await api.get<Campaign[]>(`${base}/campaigns?limit=200`);
      const bundles = await Promise.all(
        list.map((campaign) =>
          loadCampaignBundle(workspace.id, campaign)
        )
      );
      setItems(bundles);
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load campaign follow-up settings.")
      );
    } finally {
      setLoading(false);
    }
  }, [api, canRead, loadCampaignBundle, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const reloadCampaign = useCallback(
    async (campaignId: string) => {
      if (!workspace) return;
      try {
        const base = `/workspaces/${workspace.id}`;
        const detail = await api.get<CampaignDetail>(
          `${base}/campaigns/${encodeURIComponent(campaignId)}`
        );
        const [sequence, progress, recipients] = await Promise.all([
          api.get<FollowUpSequence>(
            `${base}/campaigns/${encodeURIComponent(campaignId)}/follow-up-sequence`
          ),
          api.get<FollowUpProgress[]>(
            `${base}/campaigns/${encodeURIComponent(campaignId)}/follow-up-progress`
          ),
          api.get<CampaignRecipient[]>(
            `${base}/campaigns/${encodeURIComponent(campaignId)}/recipients?limit=200`
          ),
        ]);
        const next: CampaignFollowUpBundle = {
          campaign: detail,
          sequence,
          progress,
          recipients,
        };
        setItems((current) =>
          current.some((item) => item.campaign.id === campaignId)
            ? current.map((item) =>
                item.campaign.id === campaignId ? next : item
              )
            : [next, ...current]
        );
      } catch (reloadError) {
        showFeedback(
          "error",
          formatApiError(
            reloadError,
            "Unable to refresh this campaign's follow-up data."
          )
        );
      }
    },
    [api, workspace]
  );

  const selectedBundle = useMemo(
    () =>
      focusCampaignId
        ? items.find((item) => item.campaign.id === focusCampaignId) ?? null
        : null,
    [focusCampaignId, items]
  );

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-sm text-on-surface-variant">
        Select or create a workspace to manage follow-ups.
      </div>
    );
  }

  if (!canRead) {
    return (
      <div className="rounded-2xl border border-error/25 bg-error-container/30 p-5 text-xs text-on-error-container">
        Your role does not include campaign access. Ask a workspace Owner or
        Admin.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-3 right-3 z-50 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-sm ${
            feedback.kind === "success"
              ? "bg-inverse-surface text-inverse-on-surface"
              : "bg-error-container text-on-error-container"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {focusCampaignId ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onSelectCampaign(null)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
            >
              <span
                className="material-symbols-outlined text-[16px]"
                aria-hidden="true"
              >
                arrow_back
              </span>
              All follow-up campaigns
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface disabled:opacity-50"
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

          {loading && !selectedBundle ? (
            <div className="space-y-3">
              <div className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
              <div className="h-48 animate-pulse rounded-2xl bg-surface-container-low" />
            </div>
          ) : !selectedBundle ? (
            <div
              role="alert"
              className="rounded-2xl border border-error/25 bg-error-container/20 p-5 text-xs text-on-error-container"
            >
              <p className="font-bold">Follow-up campaign not found</p>
              <p className="mt-1 leading-relaxed">
                This campaign may have been removed or the link may be invalid.
              </p>
              <button
                type="button"
                onClick={() => onSelectCampaign(null)}
                className="mt-3 min-h-9 rounded-xl bg-primary px-3 text-[11px] font-semibold text-on-primary"
              >
                Back to follow-up campaigns
              </button>
            </div>
          ) : (
            <FollowUpCampaignDetail
              bundle={selectedBundle}
              canManage={canManage}
              onReload={reloadCampaign}
              onSuccess={(message) => showFeedback("success", message)}
            />
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
                  Follow-ups
                </p>
                <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
                  Manage campaign follow-up sequences
                </h2>
                <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
                  Follow-ups belong to a campaign and use the same sequence,
                  approval and recipient safeguards as Outreach. A saved
                  sequence never sends email by itself.
                </p>
              </div>
              <Link
                href="/outreach"
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface hover:bg-surface-container"
              >
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  forward_to_inbox
                </span>
                Open Outreach
              </Link>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-fixed/25 px-3 py-2.5 text-[11px] leading-relaxed text-on-primary-fixed-variant">
              <span
                className="material-symbols-outlined shrink-0 text-[18px]"
                aria-hidden="true"
              >
                shield
              </span>
              <p>
                Built-in safeguards stop follow-ups for replies, opt-outs,
                suppression, ineligible contacts and paused or cancelled
                campaigns. Editing a sequence changes the campaign revision and
                requires fresh approval before launch.
              </p>
            </div>
          </section>

          {loading ? (
            <div className="space-y-2" aria-label="Loading follow-up campaigns">
              {[0, 1].map((value) => (
                <div
                  key={value}
                  className="h-36 animate-pulse rounded-2xl bg-surface-container-lowest"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadData()}
                className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/35 bg-surface-container-lowest p-6 text-center">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                forward_to_inbox
              </span>
              <p className="mt-2 text-xs font-bold text-on-surface">
                No campaigns yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-on-surface-variant">
                Prepare a campaign in Outreach first. You can then configure
                its optional finite follow-up sequence here or in Outreach
                without losing approval or recipient safeguards.
              </p>
              <Link
                href="/outreach"
                className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary"
              >
                Open Outreach
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const { campaign, sequence, progress, recipients } = item;
                const state = sequenceState(campaign, sequence.steps.length);
                const blockedCount = recipients.filter(
                  (recipient) =>
                    recipient.follow_up_blocked ||
                    ["replied", "opted_out", "excluded"].includes(
                      recipient.status
                    )
                ).length;
                return (
                  <button
                    key={campaign.id}
                    type="button"
                    onClick={() => onSelectCampaign(campaign.id)}
                    className="w-full rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3.5 text-left transition-colors hover:bg-surface-container-low"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-extrabold text-on-surface">
                        {campaign.name}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CAMPAIGN_STATUS_STYLES[campaign.status]}`}
                      >
                        Campaign: {campaignStatusLabel(campaign.status)}
                      </span>
                    </div>
                    {campaign.description ? (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-on-surface-variant">
                        {campaign.description}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${state.tone}`}
                      >
                        {state.label}
                      </span>
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                        {sequence.steps.length} follow-up step
                        {sequence.steps.length === 1 ? "" : "s"}
                      </span>
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                        Revision {campaign.revision}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-on-surface-variant">
                      {state.detail}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-on-surface-variant">
                      <span>
                        {progress.length} recorded progression
                        {progress.length === 1 ? "" : "s"}
                      </span>
                      <span>
                        {blockedCount} recipient
                        {blockedCount === 1 ? "" : "s"} stopped or excluded
                      </span>
                      <span>
                        {recipients.length} recipient
                        {recipients.length === 1 ? "" : "s"} total
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FollowUpCampaignDetailProps {
  bundle: CampaignFollowUpBundle;
  canManage: boolean;
  onReload: (campaignId: string) => Promise<void>;
  onSuccess: (message: string) => void;
}

function FollowUpCampaignDetail({
  bundle,
  canManage,
  onReload,
  onSuccess,
}: FollowUpCampaignDetailProps) {
  const { campaign, sequence, progress, recipients } = bundle;
  const state = sequenceState(campaign, sequence.steps.length);
  const campaignInactive =
    campaign.status === "paused" || campaign.status === "cancelled";

  const recipientsWithSafeguards = useMemo(
    () =>
      [...recipients].sort((a, b) => {
        const aStopped =
          a.follow_up_blocked ||
          ["replied", "opted_out", "excluded"].includes(a.status);
        const bStopped =
          b.follow_up_blocked ||
          ["replied", "opted_out", "excluded"].includes(b.status);
        if (aStopped !== bStopped) return aStopped ? -1 : 1;
        return (a.recipient_name ?? "").localeCompare(b.recipient_name ?? "");
      }),
    [recipients]
  );

  const sortedProgress = useMemo(
    () =>
      [...progress].sort((a, b) =>
        (b.updated_at ?? b.created_at ?? "").localeCompare(
          a.updated_at ?? a.created_at ?? ""
        )
      ),
    [progress]
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${CAMPAIGN_STATUS_STYLES[campaign.status]}`}
              >
                {campaignStatusLabel(campaign.status)}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${state.tone}`}
              >
                {state.label}
              </span>
              <span className="rounded-full bg-surface-container px-2.5 py-1 text-[10px] font-semibold text-on-surface-variant">
                Revision {campaign.revision}
              </span>
            </div>
            <h2 className="mt-2 break-words text-lg font-extrabold tracking-tight text-on-surface">
              {campaign.name}
            </h2>
            {campaign.description ? (
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-on-surface-variant">
                {campaign.description}
              </p>
            ) : null}
            <p className="mt-2 text-[10px] text-on-surface-variant">
              Created {formatAutomationDate(campaign.created_at)}
              {campaign.approved_at
                ? ` | Approved ${formatAutomationDate(campaign.approved_at)}`
                : ""}
              {campaign.paused_at
                ? ` | Paused ${formatAutomationDate(campaign.paused_at)}`
                : ""}
              {campaign.cancelled_at
                ? ` | Cancelled ${formatAutomationDate(campaign.cancelled_at)}`
                : ""}
            </p>
          </div>
          <Link
            href={outreachCampaignHref(campaign)}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
          >
            <span
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              forward_to_inbox
            </span>
            Open in Outreach
          </Link>
        </div>

        <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
          {state.detail} This follow-up sequence belongs to this campaign and
          reuses the same campaign revision and approval state as Outreach.
        </p>

        {campaignInactive ? (
          <p
            role="status"
            className="mt-2 rounded-xl border border-error/25 bg-error-container/20 px-3 py-2.5 text-[11px] font-semibold leading-relaxed text-error"
          >
            Campaign is {campaignStatusLabel(campaign.status).toLowerCase()}.
            Follow-ups are not active in this state. Any recorded progression
            below is shown only as stored history.
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Follow-up sequence
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              {sequence.steps.length === 0
                ? "No follow-up steps configured. Only the initial message will be sent."
                : `${sequence.steps.length} step${
                    sequence.steps.length === 1 ? "" : "s"
                  } configured: ${sequence.steps
                    .map(
                      (step) =>
                        `${formatDelaySeconds(step.delay_seconds)} after prior acceptance`
                    )
                    .join(", ")}.`}
            </p>
          </div>
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
            Sequence revision {sequence.revision}
          </span>
        </div>
        <div className="mt-3">
          <FollowUpSequenceEditor
            campaignId={campaign.id}
            campaignStatus={campaign.status}
            sequence={sequence}
            progressCount={progress.length}
            canManage={canManage}
            onSaved={async () => {
              await onReload(campaign.id);
            }}
            onSuccess={onSuccess}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Recipient safeguards
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Actual recipient status and follow-up block flags recorded by the
              campaign and reply handling.
            </p>
          </div>
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
            {recipients.length} recipient{recipients.length === 1 ? "" : "s"}
          </span>
        </div>

        {recipients.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] text-on-surface-variant">
            No recipients are attached to this campaign yet.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {recipientsWithSafeguards.map((recipient) => {
              const stopped =
                recipient.follow_up_blocked ||
                ["replied", "opted_out", "excluded"].includes(
                  recipient.status
                );
              return (
                <article
                  key={recipient.id}
                  className={`rounded-xl border p-3 ${
                    stopped
                      ? "border-error/20 bg-error-container/10"
                      : "border-outline-variant/20 bg-surface-container-low"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-xs font-bold text-on-surface">
                        {recipient.recipient_name}
                      </p>
                      <p className="break-all text-[10px] text-on-surface-variant">
                        {recipient.email}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${RECIPIENT_STATUS_STYLES[recipient.status]}`}
                    >
                      {recipientStatusLabel(recipient.status)}
                    </span>
                  </div>
                  {recipient.follow_up_blocked ? (
                    <div className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-2.5 py-2 text-[10px] leading-relaxed text-error">
                      <p className="font-bold">
                        Follow-ups stopped or blocked
                      </p>
                      <p className="mt-0.5">
                        {recipient.follow_up_block_reason ??
                          "A follow-up block is recorded."}
                      </p>
                      {recipient.follow_up_blocked_at ? (
                        <p className="mt-0.5 text-on-surface-variant">
                          Recorded{" "}
                          {formatAutomationDate(
                            recipient.follow_up_blocked_at
                          )}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-2 text-[10px] leading-relaxed text-on-surface-variant">
                      No follow-up block recorded. Follow-ups still require
                      prior message acceptance, campaign activity and
                      recipient eligibility.
                    </p>
                  )}
                  {recipient.status === "excluded" &&
                  recipient.exclusion_reason ? (
                    <p className="mt-1.5 text-[10px] leading-relaxed text-on-surface-variant">
                      Exclusion reason: {recipient.exclusion_reason}
                    </p>
                  ) : null}
                  {recipient.last_reply_at ? (
                    <p className="mt-1.5 text-[10px] text-on-surface-variant">
                      Last reply recorded{" "}
                      {formatAutomationDate(recipient.last_reply_at)}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        <ul className="mt-3 grid grid-cols-1 gap-1.5 text-[10px] leading-relaxed text-on-surface-variant sm:grid-cols-2">
          <li className="rounded-lg bg-surface-container-low px-2.5 py-1.5">
            Replies, opt-outs, complaints and bounce/no-contact decisions stop
            follow-ups at recipient level.
          </li>
          <li className="rounded-lg bg-surface-container-low px-2.5 py-1.5">
            Excluded, suppressed or archived contacts are not sent follow-ups.
          </li>
          <li className="rounded-lg bg-surface-container-low px-2.5 py-1.5">
            Pausing or cancelling the campaign prevents follow-ups from being
            presented or treated as active.
          </li>
          <li className="rounded-lg bg-surface-container-low px-2.5 py-1.5">
            Sequence changes create a new campaign revision and invalidate
            prior approval; they never send by themselves.
          </li>
        </ul>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Recorded follow-up progress
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
              Per-recipient progression and step runs supplied by the
              follow-up API. Pending, active, stopped, blocked, failed,
              uncertain and cancelled states remain distinct.
            </p>
          </div>
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
            {progress.length} progression
            {progress.length === 1 ? "" : "s"}
          </span>
        </div>

        {progress.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-[11px] leading-relaxed text-on-surface-variant">
            No follow-up progression has been recorded for this campaign yet.
            Progress appears only after the initial message is accepted and the
            existing follow-up engine records a step. Saving a sequence does
            not schedule or send anything by itself.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {sortedProgress.map((progression) => (
              <article
                key={progression.id}
                className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-on-surface">
                      {progression.recipient_name ?? "Recipient"}
                    </p>
                    <p className="break-all text-[10px] text-on-surface-variant">
                      {progression.recipient_email ?? "No recipient email"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${FOLLOW_UP_PROGRESS_STYLES[progression.status]}`}
                  >
                    {FOLLOW_UP_PROGRESS_LABELS[progression.status] ??
                      progression.status}
                  </span>
                </div>

                {campaignInactive &&
                ["pending", "active"].includes(progression.status) ? (
                  <p className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-2.5 py-1.5 text-[10px] font-semibold leading-relaxed text-error">
                    Campaign is {campaignStatusLabel(campaign.status).toLowerCase()}.
                    This progression is not active while the campaign is in
                    that state.
                  </p>
                ) : null}

                {progression.reason ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-on-surface-variant">
                    {progression.reason}
                  </p>
                ) : null}

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-on-surface-variant">
                  {progression.next_step_position !== null ? (
                    <span>
                      Next step position: {progression.next_step_position}
                    </span>
                  ) : (
                    <span>No next step position recorded</span>
                  )}
                  <span>
                    Updated {formatAutomationDate(progression.updated_at)}
                  </span>
                  {progression.completed_at ? (
                    <span>
                      Completed{" "}
                      {formatAutomationDate(progression.completed_at)}
                    </span>
                  ) : null}
                </div>

                {progression.runs.length > 0 ? (
                  <div className="mt-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-outline">
                      Recorded step runs ({progression.runs.length})
                    </p>
                    <ol className="mt-1.5 space-y-2">
                      {progression.runs.map((run) => (
                        <li
                          key={run.id}
                          className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-on-surface">
                              Step {run.step_position}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${FOLLOW_UP_RUN_STYLES[run.status]}`}
                            >
                              {FOLLOW_UP_RUN_LABELS[run.status] ?? run.status}
                            </span>
                          </div>
                          <div className="mt-1.5 grid grid-cols-1 gap-1 text-[10px] text-on-surface-variant sm:grid-cols-2">
                            <span>
                              Scheduled:{" "}
                              {formatAutomationDate(run.scheduled_at)}
                            </span>
                            <span>
                              Due: {formatAutomationDate(run.due_at)}
                            </span>
                            {run.completed_at ? (
                              <span>
                                Completed:{" "}
                                {formatAutomationDate(run.completed_at)}
                              </span>
                            ) : null}
                            {run.delivery_attempt_status ? (
                              <span>
                                Delivery attempt:{" "}
                                {attemptStatusLabel(
                                  run.delivery_attempt_status
                                )}
                              </span>
                            ) : null}
                          </div>
                          {run.reason ? (
                            <p className="mt-1.5 text-[10px] leading-relaxed text-on-surface-variant">
                              {run.reason}
                            </p>
                          ) : null}
                          {run.failure_category || run.failure_message ? (
                            <p className="mt-1.5 rounded-lg border border-error/20 bg-error-container/20 px-2 py-1.5 text-[10px] leading-relaxed text-error">
                              {run.failure_category
                                ? `${run.failure_category.replaceAll("_", " ")}: `
                                : ""}
                              {run.failure_message ??
                                "A failure was recorded for this step run."}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : (
                  <p className="mt-2 text-[10px] text-on-surface-variant">
                    No step runs are recorded for this progression yet.
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        <p className="mt-3 text-[10px] leading-relaxed text-outline">
          Accepted by the sending service means SMTP acceptance for processing,
          not inbox delivery confirmation. Follow-up runs are scheduled only by
          the existing backend engine after prior acceptance and are cancelled
          or blocked by its safeguards.
        </p>
      </section>
    </div>
  );
}
