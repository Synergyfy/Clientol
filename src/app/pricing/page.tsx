"use client";

import Link from "next/link";
import { useState } from "react";

export default function PricingPage() {
  const [billing, setBilling] = useState<"monthly" | "yearly">("yearly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const plans = [
    {
      name: "Starter",
      audience: "Essential prospecting for solo founders & independent consultants",
      icon: "person",
      priceMonthly: "$49",
      priceYearly: "$39",
      billingNoteMonthly: "Billed monthly, cancel anytime",
      billingNoteYearly: "Billed annually ($468/yr)",
      credits: "500 Search Credits / mo",
      unlocks: "100 Verified Email Unlocks / mo",
      featured: false,
      features: [
        "Core People Discovery & Basic Filters",
        "Basic Lead Lists & CSV Export",
        "Single Email Account Connection",
        "Standard Verification Waterfall",
        "Community & Email Support",
      ],
      cta: "Get Started",
      ctaVariant: "outline",
    },
    {
      name: "Growth",
      audience: "Complete prospecting, enrichment, and outreach for high-velocity teams",
      icon: "auto_awesome",
      priceMonthly: "$119",
      priceYearly: "$95",
      billingNoteMonthly: "Billed monthly ($119/mo)",
      billingNoteYearly: "Billed annually ($1,140/yr) — Save $288",
      credits: "2,500 Search Credits / mo",
      unlocks: "1,000 Verified Email & Phone Unlocks / mo",
      featured: true,
      features: [
        "Advanced Search & Natural-Language AI Filters",
        "Multi-Step Automated Outreach Sequences",
        "Contact Intelligence & Waterfall Enrichment",
        "AI Sales Assistant & Message Personalizer",
        "3 Connected Sending Accounts & CRM Sync",
        "Priority Email & Chat Support",
      ],
      cta: "Choose Growth",
      ctaVariant: "primary",
    },
    {
      name: "Business",
      audience: "Custom data limits, dedicated infrastructure, and team governance",
      icon: "domain",
      priceMonthly: "$299",
      priceYearly: "$249",
      billingNoteMonthly: "Billed monthly, cancel anytime",
      billingNoteYearly: "Billed annually ($2,988/yr)",
      credits: "10,000+ Search Credits / mo",
      unlocks: "Custom Enrichment Unlocks & Pools",
      featured: false,
      features: [
        "Unlimited Lead Lists & Team Workspaces",
        "Advanced Campaign Management & A/B Testing",
        "Custom Sending Domains & Dedicated IP Pools",
        "API Access & Webhook Integrations",
        "Dedicated Account Manager & SLA Guarantee",
      ],
      cta: "Contact Sales",
      ctaVariant: "dark",
    },
  ];

  const mobileComparison = [
    {
      feature: "Search Filters",
      icon: "filter_alt",
      starter: "Standard",
      growth: "AI + Boolean",
      business: "Full NLP",
    },
    {
      feature: "Contact Verification",
      icon: "verified_user",
      starter: "Email Only",
      growth: "Email + Phone",
      business: "Full Waterfall",
    },
    {
      feature: "Email Outreach Sequences",
      icon: "outgoing_mail",
      starter: "1 Account",
      growth: "3 Inboxes",
      business: "Unlimited",
    },
    {
      feature: "AI Message Generator",
      icon: "psychology",
      starter: "—",
      growth: "Included",
      business: "Custom LLM",
    },
    {
      feature: "Team Seats",
      icon: "group",
      starter: "1 User",
      growth: "3 Users",
      business: "Custom Seats",
    },
    {
      feature: "API & Webhooks",
      icon: "api",
      starter: "—",
      growth: "Add-on",
      business: "Full Access",
    },
  ];

  const faqs = [
    {
      q: "Can I change my plan later?",
      a: "Yes, you can upgrade, downgrade, or cancel your subscription at any time directly in your billing settings. Upgrades take effect immediately with prorated charges.",
    },
    {
      q: "What happens when I run out of credits?",
      a: "You can purchase flexible on-demand credit packs anytime without changing your monthly subscription, or wait until your monthly cycle refreshes.",
    },
    {
      q: "How does Clientol verify email addresses?",
      a: "Our multi-layer verification waterfall performs live SMTP pinging, MX record lookups, catch-all server detection, and domain reputation scoring with 98% deliverability accuracy.",
    },
    {
      q: "Do you offer team billing and custom invoicing?",
      a: "Yes. Business tier and enterprise customers can pay via Wire, ACH, or purchase orders with custom net-30 terms and consolidated company billing.",
    },
    {
      q: "Is Clientol data privacy compliant (GDPR & CCPA)?",
      a: "100%. All contact data is gathered strictly from legitimate public business registries and corporate directories. We honor opt-outs immediately and maintain strict SOC2 Type II controls.",
    },
    {
      q: "Do you provide custom API limits and high throughput?",
      a: "Yes. Our Business and Custom Enterprise agreements support custom rate limits up to 1,000 queries per second, bulk asynchronous webhook endpoints, and dedicated infrastructure.",
    },
  ];

  return (
    <div className="bg-background text-on-surface antialiased">
      {/* Header section */}
      <section className="pt-8 sm:pt-12 pb-6 max-w-4xl mx-auto px-4 sm:px-6 text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-primary text-xs font-semibold tracking-wide mb-3">
          <span className="material-symbols-outlined text-sm">verified</span>
          <span>Transparent &amp; Predictable</span>
        </div>
        <h1 className="text-2xl sm:text-5xl font-bold tracking-tight text-on-surface pb-3">
          Simple Pricing. Powerful Prospecting.
        </h1>
        <p className="text-on-surface-variant text-xs sm:text-base max-w-xs sm:max-w-2xl mx-auto leading-relaxed">
          Choose a plan that matches your prospecting needs and scale as your business grows. No hidden fees or lock-ins.
        </p>

        {/* Monthly/Yearly toggle */}
        <div className="flex justify-center mt-6 sm:mt-8">
          <div className="inline-flex h-11 items-center rounded-full bg-surface-container p-1 shadow-inner">
            <button
              onClick={() => setBilling("monthly")}
              className={`px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all ${
                billing === "monthly"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface font-medium"
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setBilling("yearly")}
              className={`px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 ${
                billing === "yearly"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface font-medium"
              }`}
            >
              <span>Yearly (Save 20%)</span>
              <span className="bg-secondary-container text-on-secondary-container text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                -20%
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Main Pricing Cards Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 sm:pb-24">
        <section className="mt-4 mb-14 sm:mb-20">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8 items-stretch">
            {plans.map((plan) => {
              const price = billing === "monthly" ? plan.priceMonthly : plan.priceYearly;
              const note =
                billing === "monthly" ? plan.billingNoteMonthly : plan.billingNoteYearly;

              return (
                <div
                  key={plan.name}
                  className={`flex flex-col justify-between rounded-2xl bg-surface-container-lowest border p-6 sm:p-8 shadow-xs transition-all relative ${
                    plan.featured
                      ? "border-2 border-primary-container shadow-xl shadow-primary-container/10 md:-translate-y-2 overflow-hidden"
                      : "border-outline-variant/50 hover:shadow-md"
                  }`}
                >
                  {plan.featured && (
                    <div className="absolute top-0 right-0 bg-primary-container text-on-primary text-[10px] sm:text-xs font-bold px-3 py-1 rounded-bl-xl tracking-wider flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">auto_awesome</span>
                      <span>MOST POPULAR · RECOMMENDED</span>
                    </div>
                  )}

                  <div>
                    <div className="flex items-start justify-between mb-3 mt-1">
                      <div>
                        <h3 className="text-lg sm:text-xl font-bold text-on-surface">{plan.name}</h3>
                        <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                          {plan.audience}
                        </p>
                      </div>
                      <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0 ml-2">
                        <span className="material-symbols-outlined text-lg">{plan.icon}</span>
                      </div>
                    </div>

                    <div className="py-3.5 border-y border-surface-container my-3 sm:my-4">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-on-surface">
                          {price}
                        </span>
                        <span className="text-xs text-on-surface-variant">/ month</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-1">{note}</p>
                    </div>

                    {/* Credit Allowance Box */}
                    <div className="bg-surface-container-low rounded-xl p-3 mb-5 border border-outline-variant/30 flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-primary text-xl shrink-0">
                        token
                      </span>
                      <p className="text-xs font-semibold text-on-surface leading-snug">
                        {plan.credits} · <span className="font-normal text-on-surface-variant">{plan.unlocks}</span>
                      </p>
                    </div>

                    <div className="space-y-2.5 text-xs text-on-surface">
                      <p className="text-[11px] uppercase font-bold tracking-wider text-outline mb-1">
                        What&apos;s included
                      </p>
                      {plan.features.map((feat) => (
                        <div key={feat} className="flex items-start gap-2.5">
                          <span className="material-symbols-outlined text-secondary text-base shrink-0 mt-0.5">
                            check_circle
                          </span>
                          <span className="leading-snug">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 pt-4">
                    <Link
                      href={plan.name === "Business" ? "/contact" : "/pricing"}
                      className={`w-full py-3 px-4 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
                        plan.ctaVariant === "primary"
                          ? "bg-primary-container text-on-primary shadow-md hover:bg-primary"
                          : plan.ctaVariant === "dark"
                          ? "bg-inverse-surface text-inverse-on-surface hover:bg-on-surface"
                          : "border-2 border-primary text-primary hover:bg-surface-container-high"
                      }`}
                    >
                      <span>{plan.cta}</span>
                      <span className="material-symbols-outlined text-sm">
                        {plan.name === "Business" ? "support_agent" : "arrow_forward"}
                      </span>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* How Clientol Credits Work */}
        <section className="mb-14 sm:mb-20 bg-surface-container-low rounded-2xl border border-outline-variant/30 p-6 sm:p-10">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-lg">info</span>
            </span>
            <h3 className="text-base sm:text-xl font-bold text-on-surface">
              How Clientol Credits Work
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-on-surface-variant mb-6">
            No confusing usage limits. Clientol splits actions into transparent credits so you only pay for actionable intelligence:
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-6">
            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30 flex items-start gap-3 shadow-xs">
              <span className="w-6 h-6 rounded-md bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                1
              </span>
              <div>
                <h4 className="font-semibold text-xs sm:text-sm text-on-surface">1 Search Credit</h4>
                <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                  Run an advanced query and browse matching prospect profiles.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30 flex items-start gap-3 shadow-xs">
              <span className="w-6 h-6 rounded-md bg-primary-fixed text-on-primary-fixed flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                2
              </span>
              <div>
                <h4 className="font-semibold text-xs sm:text-sm text-on-surface">1 Unlock Credit</h4>
                <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                  Reveal verified email, direct phone number, and data provenance.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/30 flex items-start gap-3 shadow-xs">
              <span className="w-6 h-6 rounded-md bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                3
              </span>
              <div>
                <h4 className="font-semibold text-xs sm:text-sm text-on-surface">Credits Roll Over</h4>
                <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                  Unused credits carry forward on active annual subscriptions.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Comparison Table */}
        <section className="mb-14 sm:mb-20">
          <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-10">
            <h3 className="text-lg sm:text-2xl font-bold text-on-surface">
              Feature Comparison
            </h3>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              Direct breakdown across core capability stacks
            </p>
          </div>

          {/* MOBILE OPTIMIZED SUMMARY CARDS (Visible on mobile < md) */}
          <div className="block md:hidden bg-surface-container-lowest rounded-2xl border border-outline-variant/40 overflow-hidden shadow-xs divide-y divide-surface-container">
            {mobileComparison.map((item) => (
              <div key={item.feature} className="p-3.5 flex flex-col gap-2">
                <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary text-base">
                    {item.icon}
                  </span>
                  <span>{item.feature}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center pt-0.5">
                  <div className="bg-surface-container-low p-2 rounded-lg">
                    <span className="block text-[10px] text-on-surface-variant">Starter</span>
                    <span className="font-semibold text-xs text-on-surface">{item.starter}</span>
                  </div>
                  <div className="bg-surface-container-high p-2 rounded-lg border border-primary/20">
                    <span className="block text-[10px] text-primary font-bold">Growth</span>
                    <span className="font-bold text-xs text-primary">{item.growth}</span>
                  </div>
                  <div className="bg-surface-container-low p-2 rounded-lg">
                    <span className="block text-[10px] text-on-surface-variant">Business</span>
                    <span className="font-semibold text-xs text-on-surface">{item.business}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* DESKTOP TABLE (Visible on md and above) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-outline-variant/50 bg-surface-container-lowest shadow-xs text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-surface-container-high bg-surface-container-low">
                  <th className="py-4 px-6 text-on-surface font-bold w-2/5">Capabilities &amp; Features</th>
                  <th className="py-4 px-6 text-on-surface font-bold text-center w-1/5">Starter</th>
                  <th className="py-4 px-6 text-primary font-bold text-center w-1/5 bg-surface-container-high/40">
                    Growth (Popular)
                  </th>
                  <th className="py-4 px-6 text-on-surface font-bold text-center w-1/5">Business</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-high/60">
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">Global Database Access</td>
                  <td className="py-3 px-6 text-center text-on-surface-variant">240M+ Profiles</td>
                  <td className="py-3 px-6 text-center text-primary font-semibold bg-surface-container-high/20">
                    240M+ Profiles
                  </td>
                  <td className="py-3 px-6 text-center text-on-surface">240M+ Profiles</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">Search Filters Available</td>
                  <td className="py-3 px-6 text-center text-on-surface-variant">12 Standard Filters</td>
                  <td className="py-3 px-6 text-center text-primary font-semibold bg-surface-container-high/20">
                    35+ Advanced &amp; Semantic
                  </td>
                  <td className="py-3 px-6 text-center text-on-surface">Full Filter Suite + Intent</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">Contact Verification Waterfall</td>
                  <td className="py-3 px-6 text-center text-on-surface-variant">Standard (2 nodes)</td>
                  <td className="py-3 px-6 text-center text-primary font-semibold bg-surface-container-high/20">
                    Priority (5 nodes)
                  </td>
                  <td className="py-3 px-6 text-center text-on-surface">Real-Time SMTP Deep-Ping</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">Direct Mobile Dials</td>
                  <td className="py-3 px-6 text-center text-outline-variant">—</td>
                  <td className="py-3 px-6 text-center bg-surface-container-high/20">
                    <span className="material-symbols-outlined text-secondary text-base">check</span>
                  </td>
                  <td className="py-3 px-6 text-center">
                    <span className="material-symbols-outlined text-secondary text-base">check</span>
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">Connected Sending Accounts</td>
                  <td className="py-3 px-6 text-center text-on-surface-variant">1 Account</td>
                  <td className="py-3 px-6 text-center text-primary font-semibold bg-surface-container-high/20">
                    3 Inboxes
                  </td>
                  <td className="py-3 px-6 text-center text-on-surface">Unlimited Inboxes</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-on-surface">API Access &amp; Webhooks</td>
                  <td className="py-3 px-6 text-center text-outline-variant">—</td>
                  <td className="py-3 px-6 text-center text-outline-variant bg-surface-container-high/20">Add-on</td>
                  <td className="py-3 px-6 text-center">
                    <span className="material-symbols-outlined text-secondary text-base">check</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQs Accordion */}
        <section className="mb-14 sm:mb-20 max-w-3xl mx-auto">
          <div className="text-center mb-6 sm:mb-10">
            <h3 className="text-lg sm:text-2xl font-bold text-on-surface">
              Frequently Asked Questions
            </h3>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              Everything you need to know about plans &amp; credits
            </p>
          </div>

          <div className="space-y-2.5">
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={faq.q}
                  className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 overflow-hidden transition-all"
                >
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full text-left p-4 font-semibold text-xs sm:text-sm text-on-surface flex justify-between items-center gap-2"
                  >
                    <span>{faq.q}</span>
                    <span
                      className={`material-symbols-outlined text-outline transition-transform duration-200 text-lg ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    >
                      expand_more
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 text-xs text-on-surface-variant leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Conversion Prompt */}
        <section className="bg-surface-container rounded-2xl p-6 sm:p-10 text-center flex flex-col items-center space-y-3 border border-outline-variant/20 max-w-3xl mx-auto">
          <div className="w-10 h-10 rounded-full bg-primary-fixed text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-xl">corporate_fare</span>
          </div>
          <div>
            <h4 className="text-base sm:text-xl font-bold text-on-surface">
              Need a custom volume tier for your enterprise?
            </h4>
            <p className="text-xs text-on-surface-variant mt-1 max-w-md mx-auto">
              Get custom enrichment endpoints, multi-brand workspaces, and tailored SLAs.
            </p>
          </div>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 text-xs sm:text-sm text-primary font-bold hover:underline pt-1"
          >
            <span>Speak with our Solutions Team</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </Link>
        </section>
      </main>
    </div>
  );
}
