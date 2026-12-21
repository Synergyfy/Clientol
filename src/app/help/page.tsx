"use client";

import { useState } from "react";
import Link from "next/link";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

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
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !details.trim()) return;
    setSubmitted(true);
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
                ? "Simulated support form in demo mode — requests are not sent to live support."
                : "Submit an account or technical enquiry to our support team."}
            </p>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="w-full h-9 rounded-xl border border-outline-variant/40 bg-surface px-3 text-xs"
            />
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              placeholder="Describe your question or issue..."
              className="w-full rounded-xl border border-outline-variant/40 bg-surface p-3 text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
            >
              Submit Request
            </button>
            {submitted && (
              <p className="text-xs text-emerald-700 font-medium">
                Support request recorded in demo state.
              </p>
            )}
          </form>
        </div>
      </div>
    </DashboardShell>
  );
}
