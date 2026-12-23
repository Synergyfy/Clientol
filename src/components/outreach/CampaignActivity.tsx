"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import type {
  CampaignExecution,
  DeliveryAttempt,
  DeliveryProcessResult,
} from "@/lib/delivery-types";
import { formatApiError } from "@/lib/display";
import { formatSenderIdentity } from "@/lib/managed-email";
import {
  ATTEMPT_STATUS_STYLES,
  CAMPAIGN_STATUS_STYLES,
  EXECUTION_STATUS_STYLES,
  RECIPIENT_STATUS_STYLES,
  attemptStatusLabel,
  campaignStatusLabel,
  countCampaignRecipients,
  executionStatusLabel,
  formatOutreachDateTime,
  isCampaignTerminalStatus,
  recipientStatusLabel,
} from "@/lib/outreach-display";
import type {
  CampaignApproval,
  CampaignDetail,
  CampaignRecipient,
  FollowUpProgress,
  MessageDraft,
} from "@/lib/outreach-types";
import type { SenderAccount } from "@/lib/sender-account-types";

interface CampaignActivityProps {
  campaign: CampaignDetail;
  recipients: CampaignRecipient[];
  approvals: CampaignApproval[];
  execution: CampaignExecution | null;
  attempts: DeliveryAttempt[];
  drafts: Record<string, MessageDraft | null>;
  followUpProgress: FollowUpProgress[];
  senderAccounts: SenderAccount[];
  isDemoMode: boolean;
  canPause: boolean;
  canResume: boolean;
  canCancel: boolean;
  canManageDelivery: boolean;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
}

const FOLLOW_UP_STATUS_STYLES: Record<string, string> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  active: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  completed: "bg-secondary-container text-on-secondary-container",
  stopped: "bg-surface-container-high text-on-surface-variant",
  blocked: "bg-error-container/30 text-error",
  failed: "bg-error-container/40 text-error",
  uncertain: "bg-amber-50 text-amber-900",
  cancelled: "bg-surface-container-high text-on-surface-variant",
};

export default function CampaignActivity({
  campaign,
  recipients,
  approvals,
  execution,
  attempts,
  drafts,
  followUpProgress,
  senderAccounts,
  isDemoMode,
  canPause,
  canResume,
  canCancel,
  canManageDelivery,
  onRefresh,
  onSuccess,
}: CampaignActivityProps) {
  const { api, workspace } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const counts = useMemo(
    () => countCampaignRecipients(recipients),
    [recipients]
  );
  const sender = campaign.sender_account_id
    ? senderAccounts.find((item) => item.id === campaign.sender_account_id) ??
      null
    : null;
  const latestApproval = useMemo(
    () =>
      campaign.latest_approval ??
      approvals.find(
        (approval) => approval.campaign_revision === campaign.revision
      ) ??
      approvals[0] ??
      null,
    [approvals, campaign.latest_approval, campaign.revision]
  );

  const runExecutionAction = useCallback(
    async (action: "pause" | "resume" | "cancel") => {
      if (!workspace || busy) return;
      setBusy(action);
      setError(null);
      try {
        if (execution) {
          await api.post<CampaignExecution>(
            `/workspaces/${workspace.id}/campaigns/${campaign.id}/execution/${action}`,
            {}
          );
        } else {
          await api.post<CampaignDetail>(
            `/workspaces/${workspace.id}/campaigns/${campaign.id}/cancel`,
            {}
          );
        }
        setConfirmCancel(false);
        await onRefresh();
        onSuccess(
          action === "pause"
            ? "Campaign sending paused."
            : action === "resume"
              ? "Campaign sending resumed."
              : "Campaign cancelled."
        );
      } catch (actionError) {
        setError(
          formatApiError(actionError, `Unable to ${action} the campaign.`)
        );
      } finally {
        setBusy(null);
      }
    },
    [api, busy, campaign.id, execution, onRefresh, onSuccess, workspace]
  );

  const processDemoDeliveries = async () => {
    if (!workspace || busy || !isDemoMode) return;
    setBusy("process");
    setError(null);
    try {
      const result = await api.post<DeliveryProcessResult>(
        `/workspaces/${workspace.id}/campaigns/${campaign.id}/execution/process`,
        { limit: 20 }
      );
      await onRefresh();
      onSuccess(
        `Simulated demo sending processed ${result.processed_count} queued message(s).`
      );
    } catch (processError) {
      setError(
        formatApiError(processError, "Unable to process simulated sending.")
      );
    } finally {
      setBusy(null);
    }
  };

  const sortedAttempts = useMemo(
    () =>
      [...attempts].sort((a, b) =>
        (b.completed_at ?? b.created_at).localeCompare(
          a.completed_at ?? a.created_at
        )
      ),
    [attempts]
  );

  const messageDrafts = useMemo(
    () =>
      recipients
        .filter((recipient) => recipient.status !== "excluded")
        .map((recipient) => ({
          recipient,
          draft: drafts[recipient.id] ?? null,
        }))
        .filter((item) => item.draft !== null),
    [drafts, recipients]
  );

  const canCancelNow = canCancel && !isCampaignTerminalStatus(campaign.status);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words text-base font-extrabold text-on-surface sm:text-lg">
                {campaign.name}
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CAMPAIGN_STATUS_STYLES[campaign.status]}`}
              >
                {campaignStatusLabel(campaign.status)}
              </span>
              {execution ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${EXECUTION_STATUS_STYLES[execution.status]}`}
                >
                  Sending: {executionStatusLabel(execution.status)}
                </span>
              ) : null}
            </div>
            {campaign.description ? (
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-on-surface-variant">
                {campaign.description}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-on-surface-variant">
              <span>Revision {campaign.revision}</span>
              <span>Created {formatOutreachDateTime(campaign.created_at)}</span>
              {campaign.approved_at ? (
                <span>
                  Approved {formatOutreachDateTime(campaign.approved_at)}
                </span>
              ) : null}
              {campaign.paused_at ? (
                <span>Paused {formatOutreachDateTime(campaign.paused_at)}</span>
              ) : null}
              {campaign.cancelled_at ? (
                <span>
                  Cancelled {formatOutreachDateTime(campaign.cancelled_at)}
                </span>
              ) : null}
              {campaign.completed_at ? (
                <span>
                  Completed {formatOutreachDateTime(campaign.completed_at)}
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 text-[11px] text-on-surface-variant">
              Clientol sending identity:{" "}
              <strong className="font-semibold text-on-surface">
                {sender
                  ? formatSenderIdentity(sender) ?? "Clientol sending identity"
                  : "Clientol is preparing a sending identity"}
              </strong>
              {isDemoMode ? " · simulated demo sending" : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDemoMode &&
            canManageDelivery &&
            execution?.status === "active" &&
            execution.pending_count > 0 ? (
              <button
                type="button"
                onClick={() => void processDemoDeliveries()}
                disabled={busy !== null}
                className="min-h-10 rounded-lg bg-secondary px-3.5 text-[11px] font-bold text-on-secondary disabled:opacity-50"
              >
                {busy === "process"
                  ? "Processing…"
                  : "Simulate due deliveries"}
              </button>
            ) : null}
            {canPause &&
            execution?.status === "active" &&
            campaign.status === "active" ? (
              <button
                type="button"
                onClick={() => void runExecutionAction("pause")}
                disabled={busy !== null}
                className="min-h-10 rounded-lg border border-outline-variant/35 px-3.5 text-[11px] font-bold text-on-surface-variant disabled:opacity-50"
              >
                {busy === "pause" ? "Pausing…" : "Pause sending"}
              </button>
            ) : null}
            {canResume &&
            (execution?.status === "paused" || campaign.status === "paused") ? (
              <button
                type="button"
                onClick={() => void runExecutionAction("resume")}
                disabled={busy !== null}
                className="min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
              >
                {busy === "resume" ? "Resuming…" : "Resume sending"}
              </button>
            ) : null}
            {canCancelNow && !confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                disabled={busy !== null}
                className="min-h-10 rounded-lg border border-error/30 px-3.5 text-[11px] font-bold text-error disabled:opacity-50"
              >
                Cancel campaign
              </button>
            ) : null}
            <Link
              href="/conversations"
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
            >
              Open Messages
            </Link>
          </div>
        </div>

        {confirmCancel ? (
          <div className="mt-3 rounded-xl border border-error/25 bg-error-container/20 p-3">
            <p className="text-xs font-bold text-error">
              Cancel this campaign?
            </p>
            <p className="mt-1 text-[11px] text-on-surface-variant">
              Cancelling stops further sending and cannot be undone.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runExecutionAction("cancel")}
                disabled={busy !== null}
                className="min-h-10 rounded-lg border border-error/30 bg-error-container/30 px-3 text-[11px] font-bold text-error disabled:opacity-50"
              >
                {busy === "cancel" ? "Cancelling…" : "Confirm cancel"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                disabled={busy !== null}
                className="min-h-10 rounded-lg border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface"
              >
                Keep campaign
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Recipients
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-on-surface">
              {counts.total}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Queued
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-on-surface">
              {execution?.pending_count ?? counts.queued}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Accepted by email service
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-on-surface">
              {execution?.accepted_count ?? counts.sent + counts.replied}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
              Failed / blocked
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-on-surface">
              {(execution?.failed_count ?? counts.failed) +
                (execution?.blocked_count ?? counts.excluded)}
            </p>
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-outline">
          Accepted means the email service accepted a message for processing;
          it is not inbox-delivery confirmation. Inbox delivery, opens and bounce
          telemetry are not tracked by the current API. Recipient replies:{" "}
          {counts.replied}.
        </p>
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              Campaign activity
            </h3>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Recorded sending attempts and outcomes. Accepted means the email
              service accepted the message for processing, not inbox delivery.
            </p>
          </div>
          {execution ? (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${EXECUTION_STATUS_STYLES[execution.status]}`}
            >
              {executionStatusLabel(execution.status)}
            </span>
          ) : null}
        </div>

        {!execution ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-xs text-on-surface-variant">
            No sending execution exists for this campaign yet. Launching an
            approved campaign creates delivery attempts.
          </p>
        ) : sortedAttempts.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low p-4 text-xs text-on-surface-variant">
            No delivery attempts have been recorded yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {sortedAttempts.map((attempt) => (
              <li
                key={attempt.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-on-surface">
                      {attempt.recipient_name ?? "Recipient"}
                    </p>
                    <p className="break-all text-[11px] text-on-surface-variant">
                      {attempt.recipient_email ?? "No email"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${ATTEMPT_STATUS_STYLES[attempt.status]}`}
                  >
                    {attemptStatusLabel(attempt.status)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-on-surface-variant">
                  <span>Attempt {attempt.attempt_number}</span>
                  <span>
                    Created {formatOutreachDateTime(attempt.created_at)}
                  </span>
                  {attempt.completed_at ? (
                    <span>
                      Completed {formatOutreachDateTime(attempt.completed_at)}
                    </span>
                  ) : null}
                  {attempt.next_retry_at ? (
                    <span>
                      Next retry {formatOutreachDateTime(attempt.next_retry_at)}
                    </span>
                  ) : null}
                  {attempt.response_category ? (
                    <span>Response: {attempt.response_category}</span>
                  ) : null}
                </div>
                {attempt.failure_category || attempt.failure_message ? (
                  <p className="mt-1.5 text-[11px] text-error">
                    {attempt.failure_category
                      ? `${attempt.failure_category.replaceAll("_", " ")}: `
                      : ""}
                    {attempt.failure_message ?? ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-on-surface">
          Recipient statuses ({recipients.length})
        </summary>
        {recipients.length === 0 ? (
          <p className="mt-3 text-xs text-on-surface-variant">
            No recipients are associated with this campaign.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {recipients.map((recipient) => (
              <li
                key={recipient.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-on-surface">
                      {recipient.recipient_name}
                    </p>
                    <p className="break-all text-[11px] text-on-surface-variant">
                      {recipient.email}
                      {recipient.organisation_name
                        ? ` · ${recipient.organisation_name}`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${RECIPIENT_STATUS_STYLES[recipient.status]}`}
                  >
                    {recipientStatusLabel(recipient.status)}
                  </span>
                </div>
                {recipient.exclusion_reason ? (
                  <p className="mt-1 text-[11px] text-error">
                    {recipient.exclusion_reason}
                  </p>
                ) : null}
                {recipient.last_reply_at ? (
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Reply recorded {formatOutreachDateTime(recipient.last_reply_at)}
                  </p>
                ) : null}
                {recipient.eligibility_notes.length > 0 ? (
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    {recipient.eligibility_notes.join(" ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </details>

      <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-on-surface">
          Message previews ({messageDrafts.length})
        </summary>
        {messageDrafts.length === 0 ? (
          <p className="mt-3 text-xs text-on-surface-variant">
            No message drafts are stored for these recipients.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {messageDrafts.map(({ recipient, draft }) => (
              <article
                key={recipient.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-outline">
                  To {recipient.recipient_name} · {recipient.email}
                </p>
                <p className="mt-1 break-words text-xs font-bold text-on-surface">
                  {draft!.subject || "No subject"}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-on-surface-variant">
                  {draft!.body || "No message body"}
                </p>
                <p className="mt-1 text-[10px] text-outline">
                  Format: {draft!.body_format} · Draft status: {draft!.status}
                </p>
              </article>
            ))}
          </div>
        )}
      </details>

      {followUpProgress.length > 0 ? (
        <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-on-surface">
            Follow-up progress ({followUpProgress.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {followUpProgress.map((progression) => (
              <li
                key={progression.id}
                className="rounded-xl border border-outline-variant/20 bg-surface-container-low p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-on-surface">
                      {progression.recipient_name ?? "Recipient"}
                    </p>
                    <p className="break-all text-[11px] text-on-surface-variant">
                      {progression.recipient_email ?? "No email"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      FOLLOW_UP_STATUS_STYLES[progression.status] ??
                      "bg-surface-container-high text-on-surface-variant"
                    }`}
                  >
                    {progression.status}
                  </span>
                </div>
                {progression.next_step_position !== null ? (
                  <p className="mt-1 text-[10px] text-on-surface-variant">
                    Next step position: {progression.next_step_position}
                  </p>
                ) : null}
                {progression.reason ? (
                  <p className="mt-1 text-[11px] text-error">
                    {progression.reason}
                  </p>
                ) : null}
                {progression.runs.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {progression.runs.map((run) => (
                      <li
                        key={run.id}
                        className="rounded-lg bg-surface-container-lowest px-2 py-1.5 text-[10px] text-on-surface-variant"
                      >
                        <span className="font-semibold text-on-surface">
                          Step {run.step_position}:
                        </span>{" "}
                        {run.status}
                        {run.delivery_attempt_status
                          ? ` · attempt ${run.delivery_attempt_status}`
                          : ""}{" "}
                        · due {formatOutreachDateTime(run.due_at)}
                        {run.failure_message
                          ? ` · ${run.failure_message}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <details className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold text-on-surface">
          Approval history ({approvals.length})
        </summary>
        {latestApproval ? (
          <p className="mt-2 text-[11px] text-on-surface-variant">
            Latest:{" "}
            <strong className="font-semibold text-on-surface">
              {latestApproval.status}
            </strong>{" "}
            for revision {latestApproval.campaign_revision} ·{" "}
            {formatOutreachDateTime(latestApproval.decided_at)}
          </p>
        ) : null}
        {approvals.length === 0 ? (
          <p className="mt-2 text-xs text-on-surface-variant">
            No approval decisions recorded yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {approvals.map((approval) => (
              <li
                key={approval.id}
                className="rounded-lg bg-surface-container-low px-3 py-2 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold uppercase text-on-surface">
                    {approval.status}
                  </span>
                  <span className="text-on-surface-variant">
                    Revision {approval.campaign_revision} ·{" "}
                    {formatOutreachDateTime(approval.decided_at)}
                  </span>
                </div>
                {approval.comment ? (
                  <p className="mt-1 text-on-surface-variant">
                    {approval.comment}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
