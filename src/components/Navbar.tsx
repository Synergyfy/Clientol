"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export default function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAppRoute =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/people-discovery") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/business") ||
    pathname.startsWith("/design-system") ||
    pathname.startsWith("/workspace") ||
    pathname.startsWith("/onboarding") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/forgot-password");

  if (isAppRoute) return null;

  const navLinks = [
    { label: "Home", href: "/" },
    { label: "Product", href: "/product" },
    { label: "Pricing", href: "/pricing" },
    { label: "About Us", href: "/about" },
    { label: "Contact", href: "/contact" },
    { label: "App Demo", href: "/dashboard" },
  ];

  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-surface/90 border-b border-outline-variant/30 shadow-[0_2px_12px_rgba(19,27,46,0.04)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="w-8 h-8 rounded-lg bg-primary-container text-on-primary flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <span className="material-symbols-outlined text-lg" data-weight="fill">
                bolt
              </span>
            </div>
            <span className="font-extrabold tracking-tight text-xl text-on-surface">
              Clientol
            </span>
          </Link>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-on-surface-variant">
          {navLinks.map((link) => {
            const isActive =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.label}
                href={link.href}
                className={`transition-colors py-1 ${
                  isActive
                    ? "text-primary font-semibold border-b-2 border-primary"
                    : "hover:text-primary"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/login"
            className="px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-on-surface hover:text-primary transition-colors"
          >
            Sign In
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all"
          >
            Launch App
          </Link>

          {/* Mobile Menu Hamburger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden w-10 h-10 flex items-center justify-center text-on-surface rounded-lg hover:bg-surface-container active:scale-95 transition-all ml-1"
            aria-label="Toggle menu"
          >
            <span className="material-symbols-outlined text-2xl">
              {mobileMenuOpen ? "close" : "menu"}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Drawer (Matches Stitch Mobile Spec) */}
      {mobileMenuOpen && (
        <div
          id="mobile-drawer"
          className="md:hidden bg-surface-container-lowest/95 backdrop-blur-2xl px-6 py-6 shadow-[0_8px_24px_rgba(15,23,42,0.08)] border-b border-outline-variant/30"
        >
          <div className="flex flex-col gap-2 font-medium text-sm">
            {navLinks.map((link) => {
              const isActive =
                link.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between py-2.5 px-3 rounded-lg transition-colors ${
                    isActive
                      ? "bg-surface-container text-primary font-semibold"
                      : "text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <span>{link.label}</span>
                  <span className="material-symbols-outlined text-lg text-outline">
                    chevron_right
                  </span>
                </Link>
              );
            })}
            <div className="pt-4 border-t border-outline-variant/30 flex flex-col gap-2">
              <Link
                href="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center min-h-[44px] rounded-lg font-medium text-sm text-on-surface bg-surface-container hover:bg-surface-container-high transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center min-h-[44px] rounded-lg font-medium text-sm text-on-primary bg-primary-container shadow-sm hover:bg-primary transition-all"
              >
                Get Started Free
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
