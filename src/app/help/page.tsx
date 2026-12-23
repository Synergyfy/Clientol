"use client";

import { useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { useDemoStore } from "@/lib/demo/demo-api";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import {
  PLATFORM_SUPPORT_CATEGORIES,
  PLATFORM_SUPPORT_CATEGORY_LABELS,
  PLATFORM_SUPPORT_PRIORITY_LABELS,
  PLATFORM_SUPPORT_STATUS_LABELS,
  type PlatformSupportCategory,
} from "@/lib/demo/platform-a5-data";
import { supportOperations } from "@/lib/demo/platform-a5-operations";
import { getCustomerSupportTickets } from "@/lib/demo/platform-support";

const FAQS = [
  {
    q: "How does Clientol distinguish email verification from outreach eligibility?",
    a: "Email verification only checks technical syntax/deliverability. Outreach eligibility also enforces workspace suppression rules, legitimate-interest/consent status, and campaign approval.",
  },
  {
    q: "What are the three autonomy modes?",
    a: "Assisted prepares actions for manual approval; Supervised runs approved steps and pauses at human checkpoints; High Autonomy executes within your configured daily caps, suppression lists, and emergency stop controls.",
  },
  {
    q: "How are opportunities created?",
    a: "AI and inbound replies can suggest opportunities for review, but a human workspace member must confirm and qualify each commercial opportunity.",
  },
];

export default function HelpSupportPage() {
  const { isDemoMode } = useWorkspace();
  const store = useDemoStore();
  const { user: platformUser } = useCurrentPlatformUser();
  const customerTickets = getCustomerSupportTickets(store, platformUser?.id);
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [category, setCategory] =
    useState<PlatformSupportCategory>("general_enquiry");
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !details.trim()) {
      setSubmitError("Subject and request details are required.");
      return;
    }
    setSubmitError(null);
    if (platformUser) {
      const result = supportOperations.createCustomerRequest(
        platformUser.id,
        subject,
        details,
        category
      );
      if (!result.ok) {
        setSubmitError(result.error ?? "Unable to save support request.");
        return;
      }
      setSubmittedMessage(
        result.message ??
          "Support request saved to shared demo state. No email or external notification was sent."
      );
      setSubject("");
      setDetails("");
      setCategory("general_enquiry");
      return;
    }
    setSubmittedMessage(
      "Preview only: support requests are persisted only in the demo customer environment."
    );
    setSubject("");
    setDetails("");
  };

  return (
    <DashboardShell
      title="Help & Support"
      subtitle="Documentation, Frequently Asked Questions & Support Requests"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: "Prospect Discovery Guide",
              desc: "Filter foreign companies, buying signals, and decision-makers.",
              href: "/people-discovery",
            },
            {
              title: "Connected Accounts Setup",
              desc: "Configure authorised SMTP senders and IMAP reply inboxes.",
              href: "/settings/senders",
            },
            {
              title: "ICP & Acquisition Preferences",
              desc: "Define target countries, industries, and buyer roles.",
              href: "/business?tab=icp",
            },
          ].map((card) => (
            <Link
              key={card.title}
              href={card.href}
              className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-4 hover:border-primary/40 transition-colors block"
            >
              <h2 className="text-sm font-bold text-on-surface">{card.title}</h2>
              <p className="text-xs text-on-surface-variant mt-1">{card.desc}</p>
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-4">
            <h2 className="text-sm font-bold text-on-surface">
              Frequently Asked Questions
            </h2>
            <div className="space-y-3">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="rounded-xl bg-surface p-3.5 border border-outline-variant/20"
                >
                  <p className="text-xs font-semibold text-on-surface">{item.q}</p>
                  <p className="text-xs text-on-surface-variant mt-1">{item.a}</p>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-on-surface">
              Contact Clientol Support
            </h2>
            <p className="text-xs text-on-surface-variant">
              {isDemoMode
                ? "Demo support request — saved to shared demo state for Admin review. No email or external notification is sent."
                : "Submit an account or technical enquiry to our support team."}
            </p>
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as PlatformSupportCategory)
              }
              aria-label="Support request category"
              className="w-full h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs"
            >
              {PLATFORM_SUPPORT_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {PLATFORM_SUPPORT_CATEGORY_LABELS[value]}
                </option>
              ))}
            </select>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              aria-label="Support request subject"
              className="w-full h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs"
            />
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              placeholder="Describe your question or issue..."
              aria-label="Support request details"
              className="w-full rounded-xl border border-outline-variant/40 bg-surface p-3 text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
            >
              Submit Request
            </button>
            {submitError ? (
              <p role="alert" className="text-xs text-error font-medium">
                {submitError}
              </p>
            ) : null}
            {submittedMessage ? (
              <p className="text-xs text-emerald-700 font-medium">
                {submittedMessage}
              </p>
            ) : null}
          </form>
        </div>

        {platformUser ? (
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-on-surface">
                Your Support Requests (Demo)
              </h2>
              <p className="mt-0.5 text-xs text-on-surface-variant">
                Customer-visible conversation only. Admin replies and status
                changes are saved in demo state; internal Admin notes are never
                shown here and no real email notification is sent.
              </p>
            </div>
            {customerTickets.length === 0 ? (
              <p className="rounded-xl border border-dashed border-outline-variant/40 p-4 text-xs text-on-surface-variant">
                No support requests submitted yet. Use the form above to create
                a demo request for Admin review.
              </p>
            ) : (
              <div className="space-y-3">
                {customerTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="rounded-xl border border-outline-variant/25 bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-on-surface">
                          {ticket.id} · {ticket.subject}
                        </p>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          {PLATFORM_SUPPORT_CATEGORY_LABELS[ticket.category]} ·
                          Created {new Date(ticket.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                          {PLATFORM_SUPPORT_STATUS_LABELS[ticket.status]}
                        </span>
                        <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                          {PLATFORM_SUPPORT_PRIORITY_LABELS[ticket.priority]}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 space-y-2">
                      {ticket.messages.map((message) => (
                        <div
                          key={message.id}
                          className={`rounded-lg border p-3 ${
                            message.authorType === "admin"
                              ? "border-primary/20 bg-primary-fixed/20"
                              : "border-outline-variant/25 bg-surface-container-lowest"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-on-surface">
                              {message.authorType === "admin"
                                ? `Clientol Support · ${message.authorName}`
                                : message.authorName}
                            </p>
                            <span className="text-[10px] text-outline">
                              {new Date(message.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-xs text-on-surface-variant">
                            {message.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </DashboardShell>
  );
}
