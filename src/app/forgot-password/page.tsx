"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthLayout from "@/components/auth/AuthLayout";

export default function ForgotPasswordPage() {
  const [viewMode, setViewMode] = useState<"both" | "request" | "sent">("both");
  const [email, setEmail] = useState("alex.rivera@acmegrowth.io");
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(45);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setViewMode("sent");
      setCountdown(45);
    }, 800);
  };

  const handleResend = () => {
    if (countdown > 0 || resending) return;
    setResending(true);
    setTimeout(() => {
      setResending(false);
      setCountdown(45);
    }, 700);
  };

  return (
    <AuthLayout>
      <div className="flex flex-col w-full max-w-6xl mx-auto py-2">
        {/* Top Meta Context Indicator */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2 text-on-surface-variant text-xs">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-surface-container text-primary text-[11px] font-semibold">
              2
            </span>
            <span className="font-semibold text-on-surface">
              Dual State Authentication Workflow
            </span>
            <span className="text-outline-variant">/</span>
            <span className="text-[11px] font-mono text-outline">SEC-RFC-8693</span>
          </div>

          {/* Interactive State Switcher */}
          <div className="flex items-center bg-surface-container-high p-1 rounded-full self-start sm:self-auto">
            {[
              { id: "both", label: "Side-by-Side View" },
              { id: "request", label: "State 1: Form" },
              { id: "sent", label: "State 2: Sent" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id as "both" | "request" | "sent")}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                  viewMode === tab.id
                    ? "bg-surface-container-lowest shadow-xs text-primary font-semibold"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Comparison Grid */}
        <div
          className={
            viewMode === "both"
              ? "grid grid-cols-1 lg:grid-cols-2 gap-6 items-start"
              : "flex justify-center items-center w-full"
          }
        >
          {/* STATE 1 CARD: Reset Request Form */}
          {(viewMode === "both" || viewMode === "request") && (
            <div
              className={`w-full max-w-[440px] ${
                viewMode === "both" ? "mx-auto lg:ml-auto lg:mr-0" : "mx-auto"
              } bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/20 p-6 sm:p-8 flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-on-surface-variant bg-surface-container-low px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  State 01 • Reset Request
                </span>
                <span className="text-[11px] font-mono text-outline">
                  POST /auth/reset
                </span>
              </div>

              <div>
                <div className="relative w-14 h-14 rounded-full bg-primary-fixed flex items-center justify-center mb-5 text-primary shadow-xs">
                  <div className="absolute inset-0 rounded-full bg-primary opacity-10 animate-ping" />
                  <span className="material-symbols-outlined text-[28px]" data-weight="fill">
                    vpn_key
                  </span>
                </div>

                <h1 className="text-lg font-bold text-on-surface tracking-tight mb-1.5">
                  Reset your password
                </h1>
                <p className="text-[13px] text-on-surface-variant leading-relaxed mb-5">
                  Enter the email associated with your Clientol account and we&apos;ll send you a secure password reset link.
                </p>

                <form onSubmit={handleRequestSubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="resetEmail" className="text-xs font-semibold text-on-surface">
                        Work Email Address
                      </label>
                      <span className="text-[11px] text-outline">SSO Enabled</span>
                    </div>
                    <div className="relative flex items-center">
                      <span className="material-symbols-outlined absolute left-3 text-outline text-[18px] pointer-events-none">
                        mail
                      </span>
                      <input
                        id="resetEmail"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-10 pl-10 pr-4 bg-surface-container-low focus:bg-surface-container-lowest border border-outline-variant/25 focus:border-primary text-on-surface text-[13px] rounded-lg placeholder:text-outline-variant focus:outline-hidden transition-all"
                      />
                    </div>
                    <p className="text-[11px] text-outline">
                      Instructions expire 15 minutes after issuance.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 bg-primary-container hover:bg-primary text-on-primary text-xs font-semibold rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99] cursor-pointer mt-1 disabled:opacity-80"
                  >
                    {submitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Dispatching...</span>
                      </>
                    ) : (
                      <>
                        <span>Send Reset Link</span>
                        <span className="material-symbols-outlined text-[16px]">
                          arrow_forward
                        </span>
                      </>
                    )}
                  </button>
                </form>
              </div>

              <div className="pt-5 mt-5 border-t border-outline-variant/15 flex items-center justify-between">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-primary transition-colors group font-medium"
                >
                  <span className="material-symbols-outlined text-[16px] group-hover:-translate-x-0.5 transition-transform">
                    arrow_back
                  </span>
                  <span>Return to login</span>
                </Link>
                <div className="flex items-center gap-1 text-on-surface-variant text-[10px] font-semibold uppercase tracking-wider">
                  <span className="material-symbols-outlined text-[14px] text-tertiary">
                    lock
                  </span>
                  <span>256-bit TLS</span>
                </div>
              </div>
            </div>
          )}

          {/* STATE 2 CARD: Sent Confirmation State */}
          {(viewMode === "both" || viewMode === "sent") && (
            <div
              className={`w-full max-w-[440px] ${
                viewMode === "both" ? "mx-auto lg:mr-auto lg:ml-0" : "mx-auto"
              } bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/20 p-6 sm:p-8 flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-primary bg-primary-fixed/50 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                  State 02 • Link Dispatched
                </span>
                <span className="text-[11px] font-mono text-outline">HTTP 200 OK</span>
              </div>

              <div>
                <div className="relative w-14 h-14 rounded-full bg-secondary-fixed flex items-center justify-center mb-5 text-primary shadow-xs">
                  <div className="relative w-10 h-10 rounded-full bg-primary flex items-center justify-center text-on-primary">
                    <span className="material-symbols-outlined text-[22px] font-bold">
                      check
                    </span>
                  </div>
                </div>

                <h2 className="text-lg font-bold text-on-surface tracking-tight mb-1.5">
                  Check your inbox
                </h2>
                <p className="text-[13px] text-on-surface-variant leading-relaxed mb-4">
                  If an account exists for{" "}
                  <strong className="text-on-surface font-medium font-mono text-xs bg-surface-container px-1.5 py-0.5 rounded">
                    {email}
                  </strong>
                  , you will receive an email with instructions to reset your password within the next 2 minutes.
                </p>

                {/* Security Note */}
                <div className="p-3.5 bg-surface-container rounded-lg mb-5 flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-outline text-[18px] shrink-0 mt-0.5">
                    verified_user
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10px] uppercase text-on-surface-variant tracking-wider font-semibold">
                      Privacy Policy Standard
                    </span>
                    <p className="text-xs text-on-surface-variant leading-snug">
                      To protect account privacy, we do not confirm whether this email address is registered.
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2.5">
                  <a
                    href={`mailto:${email}`}
                    className="w-full h-10 bg-primary-container hover:bg-primary text-on-primary text-xs font-semibold rounded-lg shadow-sm flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99]"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      open_in_new
                    </span>
                    <span>Open Email Client</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={countdown > 0 || resending}
                    className="w-full h-10 bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-medium rounded-lg shadow-2xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-[16px] text-outline">
                      history
                    </span>
                    <span>
                      {resending
                        ? "Sending..."
                        : countdown > 0
                        ? `Resend email (wait ${countdown}s)`
                        : "Resend email now"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="pt-5 mt-5 border-t border-outline-variant/15 flex items-center justify-between">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-primary transition-colors group font-medium"
                >
                  <span className="material-symbols-outlined text-[16px] group-hover:-translate-x-0.5 transition-transform">
                    arrow_back
                  </span>
                  <span>Back to Sign In</span>
                </Link>
                <Link
                  href="/contact"
                  className="text-xs text-outline hover:text-on-surface transition-colors flex items-center gap-1 font-medium"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    contact_support
                  </span>
                  <span>Need Help?</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Security & Device Verification Strip */}
        <div className="max-w-4xl w-full mx-auto mt-8 p-4 rounded-xl bg-surface-container flex flex-col sm:flex-row items-center justify-between gap-4 text-on-surface-variant">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-surface-container-lowest flex items-center justify-center text-primary shadow-xs shrink-0">
              <span className="material-symbols-outlined text-[20px]">shield</span>
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-on-surface">
                Clientol Enterprise Session Guardian
              </span>
              <span className="text-[11px] font-mono text-outline">
                IP: 198.51.100.24 • Geographic Route: US-East (Virginia)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px] font-semibold text-outline">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-primary-container" />
              <span>Zero-Knowledge Proof</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-secondary-container" />
              <span>Strict Rate Limiting Active</span>
            </div>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}
