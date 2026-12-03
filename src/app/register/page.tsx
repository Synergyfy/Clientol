"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthLayout from "@/components/auth/AuthLayout";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("Alex Rivera");
  const [workEmail, setWorkEmail] = useState("alex@acmegrowth.io");
  const [password, setPassword] = useState("Val!dPassw0rd99");
  const [confirmPassword, setConfirmPassword] = useState("Val!dPassw0rd99");
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const hasLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasNumberOrSpecial = /[0-9!@#$%^&*(),.?":{}|<>]/.test(password);
  const strengthScore = [hasLength, hasUpper, hasNumberOrSpecial, password.length >= 12].filter(Boolean).length;
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      router.push("/onboarding");
    }, 900);
  };

  return (
    <AuthLayout>
      <div className="flex flex-col w-full items-center justify-center py-2">
        <div className="w-full max-w-[460px] mx-auto">
          {/* Elevated Card Container */}
          <div className="bg-surface-container-lowest rounded-xl shadow-xl shadow-primary/5 border border-outline-variant/20 p-6 sm:p-8 relative overflow-hidden">
            {/* Ambient Glow */}
            <div className="absolute -top-12 -right-12 w-40 h-40 bg-primary-fixed/20 rounded-full blur-2xl pointer-events-none" />

            {/* Card Header */}
            <div className="flex flex-col items-center text-center relative z-10 mb-5">
              <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center shadow-md shadow-primary/20 mb-3">
                <span className="material-symbols-outlined text-on-primary text-[24px]">
                  token
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight mb-1">
                Create your Clientol account
              </h1>
              <p className="text-[13px] text-on-surface-variant max-w-sm">
                Start uncovering verified B2B leads and automated sequences with{" "}
                <span className="font-semibold text-primary">50 free credits</span>.
              </p>
            </div>

            {/* Social Auth Button */}
            <div className="flex flex-col gap-3 mb-4 relative z-10">
              <button
                type="button"
                onClick={() => router.push("/onboarding")}
                className="w-full h-10 px-4 bg-surface-container-lowest hover:bg-surface-container-low text-on-surface rounded-lg border border-outline-variant/30 shadow-xs text-xs font-medium flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15Z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z"
                    fill="#EA4335"
                  />
                </svg>
                <span>Sign up with Google</span>
              </button>

              <div className="relative flex items-center justify-center my-1">
                <div className="w-full h-px bg-surface-container-high" />
                <span className="absolute px-2 bg-surface-container-lowest text-[10px] font-semibold text-outline uppercase tracking-wider whitespace-nowrap">
                  or register with work email
                </span>
              </div>
            </div>

            {/* Registration Form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 relative z-10">
              {/* Full Name */}
              <div className="flex flex-col gap-1">
                <label htmlFor="full_name" className="text-xs font-semibold text-on-surface">
                  Full Name
                </label>
                <div className="relative">
                  <input
                    id="full_name"
                    type="text"
                    required
                    placeholder="e.g. Alex Rivera"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-9 px-3 pr-9 bg-surface-container-lowest border border-outline-variant/30 text-on-surface rounded-lg text-[13px] shadow-2xs focus:outline-hidden focus:border-primary focus:bg-surface-container-low transition-all"
                  />
                  <span className="material-symbols-outlined absolute right-3 top-2 text-[18px] text-outline">
                    badge
                  </span>
                </div>
              </div>

              {/* Work Email */}
              <div className="flex flex-col gap-1">
                <label htmlFor="work_email" className="text-xs font-semibold text-on-surface">
                  Work Email
                </label>
                <div className="relative">
                  <input
                    id="work_email"
                    type="email"
                    required
                    placeholder="name@company.com"
                    value={workEmail}
                    onChange={(e) => setWorkEmail(e.target.value)}
                    className="w-full h-9 px-3 pr-9 bg-surface-container-lowest border border-outline-variant/30 text-on-surface rounded-lg text-[13px] shadow-2xs focus:outline-hidden focus:border-primary focus:bg-surface-container-low transition-all"
                  />
                  <span className="material-symbols-outlined absolute right-3 top-2 text-[18px] text-outline">
                    mail
                  </span>
                </div>
                <div className="flex items-start gap-1 mt-0.5">
                  <span className="material-symbols-outlined text-[14px] text-primary mt-0.5">
                    info
                  </span>
                  <span className="text-[11px] text-on-surface-variant leading-tight">
                    We recommend using your company email for instant team matching.
                  </span>
                </div>
              </div>

              {/* Password Field & Strength Meter */}
              <div className="flex flex-col gap-1">
                <label htmlFor="password" className="text-xs font-semibold text-on-surface">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    placeholder="Enter secure password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-9 pl-3 pr-10 bg-surface-container-lowest border border-outline-variant/30 text-on-surface rounded-lg text-[13px] shadow-2xs focus:outline-hidden focus:border-primary focus:bg-surface-container-low transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2 text-outline hover:text-on-surface transition-colors flex items-center justify-center"
                    aria-label="Toggle password visibility"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>

                {/* Real-Time Password Strength Meter */}
                <div className="bg-surface-container-low p-2.5 rounded-lg flex flex-col gap-1.5 mt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase text-on-surface-variant tracking-wider">
                      Strength
                    </span>
                    <span className="text-[11px] text-primary font-bold">
                      {strengthScore >= 3
                        ? "Strong Password"
                        : strengthScore === 2
                        ? "Moderate"
                        : "Weak"}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 w-full h-1.5">
                    {[1, 2, 3, 4].map((bar) => (
                      <div
                        key={bar}
                        className={`rounded-full h-full transition-colors ${
                          strengthScore >= bar ? "bg-primary" : "bg-surface-variant"
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-1 pt-0.5">
                    {[
                      { ok: hasLength, label: "8+ characters" },
                      { ok: hasUpper, label: "1 uppercase letter" },
                      { ok: hasNumberOrSpecial, label: "1 number or special character" },
                    ].map((rule) => (
                      <div
                        key={rule.label}
                        className="flex items-center gap-1.5 text-[11px] text-on-surface"
                      >
                        <span
                          className={`material-symbols-outlined text-[14px] ${
                            rule.ok ? "text-primary" : "text-outline"
                          }`}
                          data-weight={rule.ok ? "fill" : undefined}
                        >
                          {rule.ok ? "check_circle" : "radio_button_unchecked"}
                        </span>
                        <span className={rule.ok ? "text-on-surface" : "text-on-surface-variant"}>
                          {rule.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Confirm Password */}
              <div className="flex flex-col gap-1">
                <label htmlFor="confirm_password" className="text-xs font-semibold text-on-surface">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="confirm_password"
                    type={showPassword ? "text" : "password"}
                    required
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-9 pl-3 pr-10 bg-surface-container-lowest border border-outline-variant/30 text-on-surface rounded-lg text-[13px] shadow-2xs focus:outline-hidden focus:border-primary focus:bg-surface-container-low transition-all"
                  />
                  {passwordsMatch && (
                    <div
                      className="absolute right-3 top-2 flex items-center justify-center text-primary"
                      title="Passwords Match"
                    >
                      <span className="material-symbols-outlined text-[18px]" data-weight="fill">
                        verified
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Terms and Privacy */}
              <div className="flex items-start gap-2 pt-0.5">
                <input
                  id="terms"
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-0 cursor-pointer accent-primary"
                />
                <label
                  htmlFor="terms"
                  className="text-xs text-on-surface-variant cursor-pointer select-none leading-snug"
                >
                  I agree to the{" "}
                  <Link href="/about" className="text-primary hover:underline font-medium">
                    Terms of Service
                  </Link>{" "}
                  and{" "}
                  <Link href="/about" className="text-primary hover:underline font-medium">
                    Privacy Policy
                  </Link>
                  , and consent to receive product updates.
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading || !agreedTerms}
                className="w-full h-10 mt-1 bg-primary hover:bg-primary-container text-on-primary text-sm font-semibold rounded-lg shadow-md shadow-primary/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Creating Workspace...</span>
                  </>
                ) : (
                  <>
                    <span>Create Free Account</span>
                    <span className="material-symbols-outlined text-[18px]">
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </form>

            {/* Bottom Link */}
            <div className="mt-6 pt-4 bg-surface-container-low -mx-6 sm:-mx-8 -mb-6 sm:-mb-8 px-6 py-4 text-center border-t border-outline-variant/15">
              <p className="text-[13px] text-on-surface-variant">
                Already have an account?
                <Link
                  href="/login"
                  className="text-primary font-semibold hover:underline transition-colors ml-1.5"
                >
                  Sign in
                </Link>
              </p>
            </div>
          </div>

          {/* Security & Trust Indicators */}
          <div className="flex items-center justify-center gap-5 mt-4 text-on-surface-variant text-[11px] font-medium">
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[15px] text-outline">
                lock
              </span>
              <span>256-bit TLS Encryption</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[15px] text-outline">
                verified_user
              </span>
              <span>SOC-2 Type II Certified</span>
            </div>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}
