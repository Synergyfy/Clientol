"use client";

import Link from "next/link";
import { useState } from "react";

export default function ProductPage() {
  const [showTourToast, setShowTourToast] = useState(false);

  const triggerTour = () => {
    setShowTourToast(true);
    setTimeout(() => {
      setShowTourToast(false);
    }, 2800);
  };

  return (
    <div className="bg-background text-on-surface antialiased min-h-screen">
      {/* Interactive Tour Toast Notification */}
      {showTourToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-4 py-2 rounded-full shadow-xl flex items-center gap-2 transition-all duration-300">
          <span className="material-symbols-outlined text-lg text-secondary-fixed">
            play_circle
          </span>
          <span className="text-xs font-medium">Launching 90-sec interactive product tour...</span>
        </div>
      )}

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 py-8 sm:py-16">
        {/* Hero Section */}
        <section className="flex flex-col items-center text-center mb-12 sm:mb-24">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-high border border-outline-variant text-primary text-[11px] sm:text-xs font-semibold tracking-wider uppercase mb-5">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            • CLIENTOL PLATFORM ARCHITECTURE
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface max-w-4xl mx-auto leading-tight">
            Everything You Need to Find, Understand and Reach Your Next Customer.
          </h1>
          <p className="text-sm sm:text-lg text-on-surface-variant max-w-2xl mx-auto mt-4 leading-relaxed">
            From discovering decision-makers to automating personalised outreach, Clientol brings your entire prospecting workflow together in one unified place.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto mt-6 sm:mt-8">
            <Link
              href="/pricing"
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl h-12 px-6 bg-primary-container text-on-primary font-semibold text-sm shadow-sm hover:bg-primary transition-all active:scale-[0.99]"
            >
              <span>Get Started Free</span>
              <span className="material-symbols-outlined text-lg">arrow_forward</span>
            </Link>
            <button
              onClick={triggerTour}
              type="button"
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl h-12 px-6 bg-surface-container-lowest border border-outline-variant text-on-surface font-semibold text-sm hover:bg-surface-container-low transition-all"
            >
              <span className="material-symbols-outlined text-primary text-lg">explore</span>
              <span>Interactive Tour</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-bold">
                3 min
              </span>
            </button>
          </div>

          {/* Stats Ribbon */}
          <div className="w-full max-w-3xl mt-8 sm:mt-12 py-3 px-4 sm:px-6 rounded-2xl bg-surface-container-low border border-outline-variant/60 shadow-xs flex flex-col sm:flex-row items-center justify-around gap-2.5 text-xs sm:text-sm font-medium text-on-surface-variant">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-base">groups</span>
              <span className="font-bold text-on-surface">240M+</span> B2B Contacts
            </div>
            <div className="hidden sm:block text-outline-variant">•</div>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary text-base">
                waterfall_chart
              </span>
              Continuous waterfall enrichment engine
            </div>
            <div className="hidden sm:block text-outline-variant">•</div>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-base">verified</span>
              <span className="font-bold text-on-surface">99.4%</span> Platform SLA
            </div>
          </div>
        </section>

        {/* Feature Modules */}
        <div className="space-y-16 sm:space-y-32">
          {/* MODULE 1: Discovery Engine */}
          <section id="discovery" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 sm:space-y-5">
              <div className="text-xs font-bold tracking-widest text-primary uppercase">
                01 / DISCOVERY ENGINE
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface leading-snug">
                Precision Search Across Global Decision-Makers
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                Search millions of verified profiles with precision filtering across seniority (Founders, C-Suite, VP, Director), departmental hierarchy, company headcount, revenue metrics, and technographic stacks.
              </p>
              <ul className="space-y-2.5 pt-1 text-xs sm:text-sm text-on-surface">
                <li className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-primary text-base sm:text-lg shrink-0 mt-0.5">
                    check_circle
                  </span>
                  <span>
                    <strong>Natural-Language AI Prompts:</strong> Query your ideal customer profile with free-text prompts.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-primary text-base sm:text-lg shrink-0 mt-0.5">
                    check_circle
                  </span>
                  <span>
                    <strong>Real-Time Firmographics:</strong> 60+ verified datapoints per enterprise account.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              {/* Card Mockup */}
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg overflow-hidden">
                <div className="bg-surface-container px-4 py-2.5 border-b border-outline-variant/40 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400"></span>
                    <span className="w-2.5 h-2.5 rounded-full bg-yellow-400"></span>
                    <span className="w-2.5 h-2.5 rounded-full bg-green-400"></span>
                    <span className="text-xs font-semibold text-on-surface-variant ml-1">
                      Clientol Search Studio
                    </span>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant font-semibold">
                    1,420 Matches
                  </span>
                </div>

                <div className="p-4 border-b border-outline-variant/30 bg-surface-container-low space-y-3">
                  <div className="flex items-center gap-2.5 bg-surface-container-lowest border border-primary/30 rounded-xl p-2.5 shadow-xs">
                    <span className="material-symbols-outlined text-primary text-lg">auto_awesome</span>
                    <p className="text-xs text-on-surface font-medium italic flex-1 truncate">
                      &quot;Founders of fintech companies with 20-100 staff in US &amp; UK&quot;
                    </p>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-primary">
                      NLP PARSED
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-outline">badge</span>
                      C-Level &amp; VP
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-outline">domain</span>
                      Fintech
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-surface-container text-on-surface flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-outline">location_on</span>
                      US &amp; UK
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-2 text-xs">
                  <div className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-primary-fixed text-primary flex items-center justify-center font-bold text-xs shrink-0">
                        MK
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-on-surface truncate">Maya Kova</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          Co-Founder &amp; CEO · PayStream (Series A)
                        </p>
                      </div>
                    </div>
                    <button className="shrink-0 px-2.5 py-1 bg-primary text-on-primary text-[11px] font-semibold rounded-lg">
                      + Save
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-secondary-fixed text-secondary flex items-center justify-center font-bold text-xs shrink-0">
                        DR
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-on-surface truncate">David Ross</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          VP Engineering · LedgerVault (64 FTEs)
                        </p>
                      </div>
                    </div>
                    <button className="shrink-0 px-2.5 py-1 bg-primary text-on-primary text-[11px] font-semibold rounded-lg">
                      + Save
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* MODULE 2: Waterfall Enrichment */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between pb-4 border-b border-outline-variant/30">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-primary-container text-on-primary font-bold text-lg flex items-center justify-center shadow-sm">
                      ER
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-bold text-sm sm:text-base text-on-surface">
                          Elena Rostova
                        </h3>
                        <span className="material-symbols-outlined text-secondary text-base">
                          verified
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Chief Product Officer · NovaScale
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-bold text-[11px]">
                    99.4% Confidence
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30">
                    <span className="material-symbols-outlined text-secondary text-base">dns</span>
                    <p className="font-bold text-[11px] text-on-surface mt-1">MX Valid</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30">
                    <span className="material-symbols-outlined text-secondary text-base">cloud_done</span>
                    <p className="font-bold text-[11px] text-on-surface mt-1">SMTP Ping</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/30">
                    <span className="material-symbols-outlined text-secondary text-base">security</span>
                    <p className="font-bold text-[11px] text-on-surface mt-1">Domain Rep</p>
                  </div>
                </div>

                <div className="bg-surface-container p-3.5 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">mail</span> Direct Work:
                    </span>
                    <span className="font-mono font-bold text-on-surface bg-surface-container-lowest px-2 py-0.5 rounded">
                      e.rostova@novascale.io
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">phone_iphone</span> Direct Dial:
                    </span>
                    <span className="font-mono font-bold text-secondary bg-surface-container-lowest px-2 py-0.5 rounded">
                      +1 (415) 892-••••
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4 sm:space-y-5 order-1 lg:order-2">
              <div className="text-xs font-bold tracking-widest text-secondary uppercase">
                02 / DATA QUALITY &amp; ENRICHMENT
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface leading-snug">
                Waterfall Enrichment with Proven Accuracy
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                Clientol cross-validates contact information across 15+ trusted enterprise data providers in real time. Experience multi-source verification, real-time bounce suppression, verified direct dials, and complete transparency into data provenance.
              </p>
            </div>
          </section>

          {/* MODULE 3: Pipeline Hygiene */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 sm:space-y-5">
              <div className="text-xs font-bold tracking-widest text-tertiary uppercase">
                03 / PIPELINE HYGIENE
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface leading-snug">
                Smart Lists, Segments, and Duplicate Suppression
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                Organise discovered prospects into dynamic lists. Automatically suppress duplicates, exclude previously contacted leads, tag account tiers, and export cleanly formatted CSVs with full schema consistency.
              </p>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-surface-container-high flex items-center justify-center text-tertiary">
                      <span className="material-symbols-outlined text-2xl">folder_special</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-on-surface">Q3 Enterprise Fintech ICP</h3>
                      <p className="text-xs text-on-surface-variant">Dynamic Smart Segment · 412 Contacts</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed-variant text-[11px] font-bold">
                    Auto-Sync On
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-surface-container-low rounded-xl">
                    <span className="text-[11px] text-on-surface-variant">Email Deliverability</span>
                    <p className="text-xl font-bold text-secondary mt-0.5">98.2%</p>
                    <span className="text-[10px] text-on-surface-variant">405 deliverable</span>
                  </div>
                  <div className="p-3 bg-surface-container-low rounded-xl">
                    <span className="text-[11px] text-on-surface-variant">Duplicate Suppression</span>
                    <p className="text-xl font-bold text-primary mt-0.5">0 Active</p>
                    <span className="text-[10px] text-on-surface-variant">28 suppressed</span>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 bg-surface-container-high rounded-xl text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-primary text-base">sync</span>
                    <span className="font-medium text-on-surface">Continuous CRM Deduping</span>
                  </div>
                  <button className="px-3 py-1 bg-surface-container-lowest text-on-surface font-semibold text-[11px] rounded-lg shadow-xs hover:bg-surface-container">
                    Export CSV
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* MODULE 4: Engagement Automation */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg p-5 sm:p-6 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-outline-variant/30 text-xs">
                  <span className="font-bold text-on-surface">Campaign: Outbound Tier A</span>
                  <span className="font-bold text-secondary">Active · 68% Open</span>
                </div>

                <div className="p-3 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs">
                      1
                    </div>
                    <div>
                      <p className="font-semibold text-on-surface">Day 1: Intro Email</p>
                      <p className="text-[11px] text-on-surface-variant">Contextual Icebreaker + Pitch</p>
                    </div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-surface-container-highest">Sent</span>
                </div>

                <div className="flex items-center justify-center py-0.5">
                  <div className="flex items-center gap-1 px-3 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[10px]">
                    <span className="material-symbols-outlined text-xs">schedule</span>
                    <span>Wait 2 business days</span>
                  </div>
                </div>

                <div className="p-3 bg-surface-container-low rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs">
                      2
                    </div>
                    <div>
                      <p className="font-semibold text-on-surface">Day 3: Case Study</p>
                      <p className="text-[11px] text-on-surface-variant">Fintech peer benchmark PDF</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-primary font-medium">10:00 AM Recipient</span>
                </div>

                <div className="p-2.5 bg-secondary-container/40 rounded-xl flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 text-on-secondary-container font-semibold text-[11px]">
                    <span className="material-symbols-outlined text-secondary text-sm">do_not_disturb_on</span>
                    Exit Rule: Reply Detected
                  </div>
                  <span className="text-[10px] text-on-surface-variant">Stops sequence &amp; alerts</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4 sm:space-y-5 order-1 lg:order-2">
              <div className="text-xs font-bold tracking-widest text-primary uppercase">
                04 / ENGAGEMENT AUTOMATION
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface leading-snug">
                Automate Multi-Step Email Sequences That Deliver
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                Build multi-step automated email campaigns with intelligent delays, personalization variables, and automatic stop-on-reply logic. Monitor open rates, reply sentiments, and bounce analytics in real time.
              </p>
            </div>
          </section>

          {/* MODULE 5: AI Intelligence */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 sm:space-y-5">
              <div className="text-xs font-bold tracking-widest text-tertiary uppercase">
                05 / AI INTELLIGENCE
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface leading-snug">
                Contextual Research and High-Converting Messaging
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm leading-relaxed">
                Stop sending robotic templates. Clientol Copilot reads recent corporate announcements, SEC filings, hiring trends, and LinkedIn activity to generate deeply personalized conversation starters that win replies.
              </p>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-outline-variant/60 bg-surface-container-lowest shadow-lg p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2 pb-1 text-xs">
                  <span className="material-symbols-outlined text-tertiary text-lg">psychology</span>
                  <span className="font-bold text-on-surface">Clientol Copilot</span>
                </div>

                <div className="bg-surface-container p-2.5 rounded-xl flex items-center gap-2 text-xs">
                  <span className="material-symbols-outlined text-primary text-base">magic_button</span>
                  <p className="italic text-on-surface truncate flex-1">
                    &quot;Draft personalized icebreaker based on CloudScale&apos;s Series B announcement&quot;
                  </p>
                </div>

                <div className="p-3 bg-surface-container-low rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-primary">Suggested Angle (Funding Expansion)</span>
                    <span className="text-secondary font-semibold">Ready to send</span>
                  </div>
                  <p className="text-on-surface leading-relaxed text-xs">
                    &quot;Hi Marcus, congratulations on the $24M Series B round. Saw your team is expanding enterprise go-to-market teams across EMEA this quarter...&quot;
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button className="px-2.5 py-1 bg-surface-container text-on-surface text-[11px] rounded-lg">
                      Regenerate
                    </button>
                    <button className="px-2.5 py-1 bg-primary text-on-primary text-[11px] font-semibold rounded-lg">
                      Insert into Step 1
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* MODULE 6: Connectivity */}
          <section className="space-y-6 sm:space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold tracking-widest text-primary uppercase">
                06 / SEAMLESS CONNECTIVITY
              </div>
              <h2 className="text-xl sm:text-3xl font-bold text-on-surface">
                Connects Directly With Your Sales Stack
              </h2>
              <p className="text-on-surface-variant text-xs sm:text-sm">
                Bi-directional synchronization ensures your revenue operations stay harmonized across every touchpoint without manual CSV manipulation.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6">
              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">cloud</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">Salesforce</p>
                  <p className="text-[10px] text-secondary font-medium">2-way Sync</p>
                </div>
              </div>

              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">hub</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">HubSpot</p>
                  <p className="text-[10px] text-secondary font-medium">Native App</p>
                </div>
              </div>

              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">mail</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">Gmail</p>
                  <p className="text-[10px] text-on-surface-variant">OAuth 2.0</p>
                </div>
              </div>

              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">mark_email_unread</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">Outlook 365</p>
                  <p className="text-[10px] text-on-surface-variant">Enterprise</p>
                </div>
              </div>

              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">bolt</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">Zapier</p>
                  <p className="text-[10px] text-on-surface-variant">5,000+ Apps</p>
                </div>
              </div>

              <div className="p-4 sm:p-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">webhook</span>
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm text-on-surface truncate">REST API</p>
                  <p className="text-[10px] text-primary font-semibold">Webhooks</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Bottom Conversion Section */}
        <section className="mt-16 sm:mt-24 rounded-3xl bg-surface-container p-6 sm:p-12 text-center flex flex-col items-center gap-4 shadow-sm border border-outline-variant/30">
          <div className="w-12 h-12 rounded-full bg-primary-container text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-2xl">rocket_launch</span>
          </div>
          <div className="space-y-1.5 max-w-md">
            <h2 className="text-xl sm:text-3xl font-bold text-on-surface">
              Ready to transform your prospecting workflow?
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              Start identifying high-intent accounts and verified decision-makers today. No credit card required.
            </p>
          </div>
          <div className="w-full flex flex-col sm:flex-row justify-center gap-3 max-w-xs sm:max-w-none pt-2">
            <Link
              href="/pricing"
              className="w-full sm:w-auto px-6 py-3 bg-primary-container hover:bg-primary text-on-primary rounded-xl font-semibold text-xs sm:text-sm shadow-sm transition-all"
            >
              Get Started Free
            </Link>
            <Link
              href="/contact"
              className="w-full sm:w-auto px-6 py-3 bg-surface-container-lowest text-on-surface rounded-xl font-semibold text-xs sm:text-sm shadow-xs hover:bg-surface-container transition-all"
            >
              Contact Sales
            </Link>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-on-surface-variant pt-2">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-secondary text-sm">check</span> 50 free credits
            </span>
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-secondary text-sm">check</span> Full API access
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
