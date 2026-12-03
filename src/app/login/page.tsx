"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthLayout from "@/components/auth/AuthLayout";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("alex.rivera@acmegrowth.io");
  const [password, setPassword] = useState("SecurePass1234!");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      router.push("/dashboard");
    }, 900);
  };

  return (
    <AuthLayout>
      <div className="flex flex-col w-full items-center justify-center relative">
        {/* Ambient radial glows */}
        <div className="absolute -top-12 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none -z-10" />
        <div className="absolute -bottom-8 w-80 h-80 bg-secondary/5 rounded-full blur-2xl pointer-events-none -z-10" />

        {/* Focused Authentication Card */}
        <div className="w-full max-w-[440px] bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/20 p-6 sm:p-8 flex flex-col relative z-10">
          {/* Card Header */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="relative flex items-center justify-center mb-3">
              <div className="absolute inset-0 bg-primary/20 blur-md rounded-xl" />
              <div className="relative w-12 h-12 rounded-xl bg-primary flex items-center justify-center shadow-md">
                <span className="material-symbols-outlined text-on-primary text-[26px]">
                  token
                </span>
              </div>
            </div>
            <h1 className="text-2xl font-bold text-on-surface tracking-tight mb-1">
              Welcome back
            </h1>
            <p className="text-[13px] text-on-surface-variant max-w-[320px]">
              Enter your credentials to access your sales workspace
            </p>
          </div>

          {/* Social SSO Provider */}
          <div className="w-full flex flex-col gap-4">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="w-full h-10 px-4 bg-surface-container-lowest hover:bg-surface-container-low text-on-surface text-[13px] font-medium rounded-lg border border-outline-variant/30 flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] cursor-pointer"
            >
              <svg aria-hidden="true" className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.02h3.87c2.26-2.09 3.67-5.17 3.67-9.12z"
                  fill="#4285F4"
                />
                <path
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3.02c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.26v3.12C3.29 21.36 7.37 24 12 24z"
                  fill="#34A853"
                />
                <path
                  d="M5.27 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.61H1.26C.46 8.23 0 10.06 0 12s.46 3.77 1.26 5.39l4.01-3.12z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.29 2.64 1.26 6.61l4.01 3.12c.95-2.85 3.6-4.98 6.73-4.98z"
                  fill="#EA4335"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            {/* Divider */}
            <div className="relative flex items-center justify-center my-1">
              <div className="w-full h-px bg-surface-container" />
              <span className="absolute px-2 bg-surface-container-lowest text-on-surface-variant text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap">
                or continue with work email
              </span>
            </div>

            {/* Auth Form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Work Email */}
              <div className="flex flex-col gap-1 text-left">
                <label
                  htmlFor="workEmail"
                  className="text-xs font-semibold text-on-surface"
                >
                  Work Email
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-on-surface-variant text-[18px] pointer-events-none">
                    mail
                  </span>
                  <input
                    id="workEmail"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-10 pl-10 pr-10 bg-surface-container-low focus:bg-surface-container-lowest border border-outline-variant/20 focus:border-primary text-on-surface text-[13px] rounded-lg transition-colors placeholder:text-outline focus:outline-hidden"
                  />
                  {email.includes("@") && email.includes(".") && (
                    <div
                      className="absolute right-3 flex items-center pointer-events-none text-emerald-600"
                      title="Valid company domain"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        check_circle
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Password Field */}
              <div className="flex flex-col gap-1 text-left">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="passwordInput"
                    className="text-xs font-semibold text-on-surface"
                  >
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs text-primary hover:text-primary-container transition-colors font-medium"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-on-surface-variant text-[18px] pointer-events-none">
                    lock
                  </span>
                  <input
                    id="passwordInput"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`w-full h-10 pl-10 pr-10 bg-surface-container-low focus:bg-surface-container-lowest border border-outline-variant/20 focus:border-primary text-on-surface text-[13px] rounded-lg transition-colors placeholder:text-outline focus:outline-hidden ${
                      !showPassword ? "tracking-widest" : ""
                    }`}
                  />
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 p-1 rounded-md text-on-surface-variant hover:text-on-surface transition-colors flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showPassword ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
                <p className="text-[11px] font-medium text-on-surface-variant flex items-center gap-1 mt-0.5">
                  <span className="material-symbols-outlined text-[14px]">
                    shield
                  </span>
                  Must contain 12+ characters and a symbol
                </p>
              </div>

              {/* Remember Me Checkbox */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none group">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="sr-only"
                  />
                  <div
                    className={`w-4 h-4 rounded transition-all flex items-center justify-center ${
                      rememberDevice
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container border border-outline-variant"
                    }`}
                  >
                    {rememberDevice && (
                      <span className="material-symbols-outlined text-[13px] font-bold">
                        check
                      </span>
                    )}
                  </div>
                  <span className="text-[13px] text-on-surface-variant group-hover:text-on-surface transition-colors">
                    Remember this device for 30 days
                  </span>
                </label>
              </div>

              {/* Primary CTA Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-10 mt-1 bg-primary hover:bg-primary-container text-on-primary text-[13px] font-semibold rounded-lg shadow-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-80"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Authenticating...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to Clientol</span>
                    <span className="material-symbols-outlined text-[18px]">
                      arrow_forward
                    </span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Workspace Registration Callout */}
          <div className="mt-6 text-center bg-surface-container-low rounded-lg p-3">
            <p className="text-[13px] text-on-surface-variant">
              Don&apos;t have a workspace?
              <Link
                href="/register"
                className="font-semibold text-primary hover:text-primary-container transition-colors ml-1.5"
              >
                Create account
              </Link>
            </p>
          </div>
        </div>

        {/* Micro-badge / Trust & Compliance Footer */}
        <div className="mt-4 flex items-center gap-1.5 text-on-surface-variant text-[11px] font-semibold text-center">
          <span className="material-symbols-outlined text-[16px] text-emerald-600">
            verified_user
          </span>
          <span>Enterprise 256-bit SSL encryption • SOC2 Type II Certified</span>
        </div>
      </div>
    </AuthLayout>
  );
}
