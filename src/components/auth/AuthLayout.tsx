"use client";

import Link from "next/link";

interface AuthLayoutProps {
  children: React.ReactNode;
}

export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className="bg-surface font-sans text-on-surface antialiased min-h-screen flex flex-col justify-between">
      {/* Top Header */}
      <header className="fixed top-0 left-0 right-0 w-full z-50 bg-surface/80 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-b border-outline-variant/10">
        <div className="h-14 sm:h-16 w-full px-4 sm:px-6 max-w-7xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shadow-xs">
              <span className="material-symbols-outlined text-on-primary text-[18px]">
                token
              </span>
            </div>
            <span className="text-base font-bold tracking-tight text-on-surface">
              Clientol
            </span>
          </Link>

          <div className="flex items-center gap-4 sm:gap-6">
            <nav className="hidden sm:flex items-center gap-4 text-xs font-medium">
              <Link
                href="/contact"
                className="text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Help Center
              </Link>
              <Link
                href="/contact"
                className="text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Contact Support
              </Link>
              <Link
                href="/product"
                className="text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Security
              </Link>
            </nav>

            <div className="flex items-center gap-1 text-on-surface-variant hover:text-on-surface text-xs font-medium cursor-pointer transition-colors">
              <span className="material-symbols-outlined text-[16px]">
                language
              </span>
              <span>EN</span>
            </div>

            <Link
              href="/login"
              className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shadow-xs hover:bg-primary-container transition-colors"
              aria-label="Account"
            >
              <span className="material-symbols-outlined text-on-primary text-[18px]">
                person
              </span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full pt-16 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 bg-surface">
        {children}
      </main>

      {/* Footer */}
      <footer className="w-full py-4 sm:py-5 bg-surface/60 border-t border-outline-variant/10">
        <div className="w-full px-4 sm:px-6 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-on-surface-variant text-xs font-medium">
          <div>© 2025 Clientol Technologies Inc. All rights reserved.</div>
          <div className="flex items-center gap-5">
            <Link href="/about" className="hover:text-on-surface transition-colors">
              Privacy Policy
            </Link>
            <Link href="/about" className="hover:text-on-surface transition-colors">
              Terms of Service
            </Link>
            <Link href="/dashboard" className="hover:text-on-surface transition-colors">
              System Status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
