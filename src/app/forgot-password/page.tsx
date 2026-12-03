import Link from "next/link";
import AuthLayout from "@/components/auth/AuthLayout";

export default function ForgotPasswordPage() {
  return (
    <AuthLayout>
      <div className="w-full max-w-[440px] bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/20 p-6 sm:p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center mx-auto mb-4">
          <span className="material-symbols-outlined text-[26px]" data-weight="fill">
            lock_reset
          </span>
        </div>
        <h1 className="text-xl font-bold text-on-surface tracking-tight">
          Password reset
        </h1>
        <p className="text-[13px] text-on-surface-variant mt-2 leading-relaxed">
          Password and account recovery are handled securely by our managed
          sign-in provider. Use the “Forgot password?” link on the sign-in page.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-xs font-bold text-on-primary hover:bg-primary-container transition-colors"
        >
          Go to sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
