import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import AuthLayout from "@/components/auth/AuthLayout";
import DemoLoginPanel from "@/components/demo/DemoLoginPanel";


export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <AuthLayout>
      <div className="w-full max-w-[440px] flex flex-col items-center relative">
        <div className="absolute -top-12 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none -z-10" />
        <div className="relative w-12 h-12 rounded-xl bg-primary flex items-center justify-center shadow-md mb-3">
          <span className="material-symbols-outlined text-on-primary text-[26px]">
            token
          </span>
        </div>
        <h1 className="text-2xl font-bold text-on-surface tracking-tight mb-1">
          Welcome back
        </h1>
        <p className="text-[13px] text-on-surface-variant mb-5 text-center">
          Sign in to your Clientol workspace.
        </p>
        <SignIn
          routing="path"
          path="/login"
          signUpUrl={process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL ?? "/register"}
          fallbackRedirectUrl={
            process.env.NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL ?? "/workspace"
          }
        />
        <DemoLoginPanel />
      </div>
    </AuthLayout>
    </Suspense>
  );
}
