"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { formatApiError } from "@/lib/display";
import type { MailboxAccount } from "@/lib/mailbox-types";
import {
  getManagedReplyReadiness,
  getManagedSenderReadiness,
  managedStatusClasses,
  managedStatusDot,
} from "@/lib/managed-email";
import {
  canReadMailboxAccounts,
  canReadSenderAccounts,
} from "@/lib/permissions";
import type { SenderAccount } from "@/lib/sender-account-types";

interface ManagedEmailStatusProps {
  section: "sending" | "inbox";
}

const STATUS_PILL: Record<string, string> = {
  ready: "bg-emerald-600 text-white",
  preparing: "bg-amber-500 text-white",
  restricted: "bg-error text-on-error",
};

export default function ManagedEmailStatus({
  section,
}: ManagedEmailStatusProps) {
  const { api, workspace, isDemoMode } = useWorkspace();
  const role = workspace?.role;
  const canReadSenders = canReadSenderAccounts(role);
  const canReadMailboxes = canReadMailboxAccounts(role);

  const [senders, setSenders] = useState<SenderAccount[]>([]);
  const [mailboxes, setMailboxes] = useState<MailboxAccount[]>([]);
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
    const results = await Promise.allSettled([
      canReadSenders
        ? api.get<SenderAccount[]>(`${base}/sender-accounts`)
        : Promise.resolve([] as SenderAccount[]),
      canReadMailboxes
        ? api.get<MailboxAccount[]>(`${base}/mailbox-accounts`)
        : Promise.resolve([] as MailboxAccount[]),
    ]);
    const failures: string[] = [];
    if (results[0].status === "fulfilled") {
      setSenders(results[0].value ?? []);
    } else {
      setSenders([]);
      failures.push("sending status");
    }
    if (results[1].status === "fulfilled") {
      setMailboxes(results[1].value ?? []);
    } else {
      setMailboxes([]);
      failures.push("reply routing status");
    }
    if (failures.length > 0) {
      const first = results.find(
        (result): result is PromiseRejectedResult =>
          result.status === "rejected"
      );
      setError(
        formatApiError(
          first?.reason,
          `Unable to load ${failures.join(" and ")}.`
        )
      );
    }
    setLoading(false);
  }, [api, canReadMailboxes, canReadSenders, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center text-sm text-on-surface-variant">
        Select an active workspace to view email status.
      </div>
    );
  }

  const senderReadiness = getManagedSenderReadiness(senders, isDemoMode);
  const replyReadiness = getManagedReplyReadiness(mailboxes, isDemoMode);
  const readiness = section === "sending" ? senderReadiness : replyReadiness;

  return (
    <div className="space-y-4 pb-4">
      {isDemoMode ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11px] leading-relaxed text-amber-900">
          Demo mode: sending, follow-ups and reply routing are simulated. No
          real email is sent.
        </div>
      ) : null}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-fixed text-on-primary-fixed-variant">
            <span className="material-symbols-outlined text-[21px]">
              {section === "sending" ? "forward_to_inbox" : "mark_email_read"}
            </span>
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
              {section === "sending"
                ? "Clientol sends outreach for you"
                : "Clientol routes replies for you"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-on-surface-variant sm:text-sm">
              {section === "sending"
                ? "You do not need to configure email servers, domains or other technical settings. Clientol manages sending, sender setup, delivery rules, follow-up timing and reply routing."
                : "You do not need to configure mailbox connections. Clientol collects replies from approved campaigns and places them in Messages for you."}
            </p>
          </div>
        </div>

        {error ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-error/25 bg-error-container/20 px-3 py-2.5 text-xs text-error">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="min-h-9 rounded-lg border border-error/25 px-3 text-[11px] font-bold"
            >
              Try again
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="mt-4 h-28 animate-pulse rounded-xl bg-surface-container-low" />
        ) : (
          <div
            className={`mt-4 rounded-2xl border p-4 ${managedStatusClasses(
              readiness.status
            )}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span
                  className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${managedStatusDot(
                    readiness.status
                  )}`}
                />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                    {section === "sending"
                      ? "Sending status"
                      : "Reply routing status"}
                  </p>
                  <h3 className="mt-0.5 text-sm font-extrabold">
                    {readiness.headline}
                  </h3>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${STATUS_PILL[readiness.status]}`}
              >
                {readiness.label}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed opacity-90">
              {readiness.description}
            </p>
            {readiness.identityLabel ? (
              <p className="mt-2 rounded-lg bg-white/60 px-3 py-2 text-[11px] font-semibold text-on-surface">
                {section === "sending" ? "Sending identity" : "Reply inbox"}:{" "}
                {readiness.identityLabel}
              </p>
            ) : null}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5">
        <h3 className="text-sm font-bold text-on-surface">
          What Clientol handles
        </h3>
        <ul className="mt-3 grid grid-cols-1 gap-2 text-[11px] leading-relaxed text-on-surface-variant sm:grid-cols-2">
          {[
            "Email infrastructure and sending provider configuration",
            "Sender identity setup and verification",
            "Sending limits, suppression and eligibility checks",
            "Follow-up timing and stopping rules",
            "Reply routing and campaign monitoring",
            "Failure and restriction alerts inside Clientol",
          ].map((item) => (
            <li
              key={item}
              className="flex items-start gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-3 py-2.5"
            >
              <span className="material-symbols-outlined mt-0.5 text-[15px] text-primary">
                check_circle
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
          Your role can view status and approvals here. Credentials, provider
          secrets and internal email infrastructure are never shown to
          customers.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={section === "sending" ? "/outreach" : "/conversations"}
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-bold text-on-primary"
          >
            {section === "sending" ? "Open campaigns" : "Open Messages"}
          </Link>
          <Link
            href={
              section === "sending"
                ? "/settings/mailboxes"
                : "/settings/senders"
            }
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
          >
            {section === "sending" ? "View reply routing" : "View sending status"}
          </Link>
        </div>
      </section>
    </div>
  );
}
