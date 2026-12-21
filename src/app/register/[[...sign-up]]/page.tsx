import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import AuthLayout from "@/components/auth/AuthLayout";


export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <AuthLayout>
      <div className="w-full max-w-[460px] flex flex-col items-center relative">
        <div className="absolute -top-12 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none -z-10" />
        <div className="relative w-12 h-12 rounded-xl bg-primary flex items-center justify-center shadow-md mb-3">
          <span className="material-symbols-outlined text-on-primary text-[24px]">
            token
          </span>
        </div>
        <h1 className="text-2xl font-bold text-on-surface tracking-tight mb-1">
          Create your Clientol account
        </h1>
        <p className="text-[13px] text-on-surface-variant mb-5 text-center max-w-sm">
          Start with a secure managed account and set up your first workspace.
        </p>
        <SignUp
          routing="path"
          path="/register"
          signInUrl={process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL ?? "/login"}
          fallbackRedirectUrl={
            process.env.NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL ?? "/workspace"
          }
        />
      </div>
    </AuthLayout>
    </Suspense>
  );
}
