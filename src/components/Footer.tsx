"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();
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
  return (
    <footer className="border-t border-outline-variant/30 bg-surface-container-lowest py-16">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-outline-variant/20">
          {/* Brand info */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="flex items-center gap-2.5 text-on-surface">
              <div className="w-8 h-8 rounded-lg bg-primary-container text-on-primary flex items-center justify-center shadow-sm">
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 48 48"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M24 45.8096C19.6865 45.8096 15.4698 44.5305 11.8832 42.134C8.29667 39.7376 5.50128 36.3314 3.85056 32.3462C2.19985 28.361 1.76794 23.9758 2.60947 19.7452C3.451 15.5145 5.52816 11.6284 8.57829 8.5783C11.6284 5.52817 15.5145 3.45101 19.7452 2.60948C23.9758 1.76795 28.361 2.19986 32.3462 3.85057C36.3314 5.50129 39.7376 8.29668 42.134 11.8833C44.5305 15.4698 45.8096 19.6865 45.8096 24L24 24L24 45.8096Z"
                    fill="currentColor"
                  />
                </svg>
              </div>
              <span className="font-bold tracking-tight text-xl text-on-surface font-sans">
                Clientol
              </span>
            </div>
            <p className="text-sm text-on-surface-variant max-w-sm leading-relaxed">
              The global B2B prospecting, sales intelligence, and customer acquisition engine. Find verified decision-makers and execute multi-touch outbound cadences seamlessly.
            </p>
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-secondary-container/60 text-on-secondary-container text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
              <span>Global Intelligence Graph: 240M+ Profiles</span>
            </div>
          </div>

          {/* Product links */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-outline">
              Product
            </h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  People Discovery
                </Link>
              </li>
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  Contact Intelligence
                </Link>
              </li>
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  Lead Management
                </Link>
              </li>
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  Sales Outreach
                </Link>
              </li>
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  AI Sales Assistant
                </Link>
              </li>
              <li>
                <Link href="/product" className="hover:text-primary transition-colors">
                  Integrations
                </Link>
              </li>
            </ul>
          </div>

          {/* Company links */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-outline">
              Company
            </h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>
                <Link href="/about" className="hover:text-primary transition-colors">
                  About Clientol
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-primary transition-colors">
                  Plans &amp; Pricing
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-primary transition-colors">
                  Contact Sales
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-primary transition-colors">
                  Operating Principles
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-primary transition-colors">
                  Security &amp; Compliance
                </Link>
              </li>
            </ul>
          </div>

          {/* Legal and compliance */}
          <div className="flex flex-col gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-outline">
              Trust &amp; Legal
            </h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>
                <a href="#" className="hover:text-primary transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-primary transition-colors">
                  Terms of Service
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-primary transition-colors">
                  GDPR &amp; CCPA Compliance
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-primary transition-colors">
                  Data Processing Agreement
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-primary transition-colors">
                  System Status (99.4%)
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-outline">
          <p>© 2026 Clientol Technologies, Inc. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-1.5 text-secondary font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
              Systems Operational (SLA 99.4%)
            </span>
            <span>US · UK · CA · NG · ZA</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
