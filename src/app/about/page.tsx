import Link from "next/link";

export default function AboutPage() {
  const pillars = [
    {
      num: "01",
      title: "Prospect Discovery",
      desc: "Granular indexing of professional decision-makers across global geographies.",
      icon: "manage_search",
      badgeColor: "bg-surface-container text-primary",
    },
    {
      num: "02",
      title: "Contact Intelligence",
      desc: "Multi-source waterfall verification ensuring data freshness and deliverability.",
      icon: "verified",
      badgeColor: "bg-secondary-container text-on-secondary-container",
    },
    {
      num: "03",
      title: "Lead Management",
      desc: "Centralized list organization, team tagging, and duplicate suppression.",
      icon: "view_kanban",
      badgeColor: "bg-surface-container text-primary",
    },
    {
      num: "04",
      title: "AI Sales Assistance",
      desc: "Contextual prospect intelligence and hyper-personalized outreach creation.",
      icon: "auto_awesome",
      badgeColor: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    },
    {
      num: "05",
      title: "Sales Automation",
      desc: "Reliable sequence orchestration designed for high inbox deliverability.",
      icon: "mark_email_read",
      badgeColor: "bg-surface-container text-primary",
    },
  ];

  const principles = [
    {
      title: "Innovation",
      desc: "Pushing the boundaries of automated sales discovery and AI intelligence.",
      icon: "lightbulb",
      badge: "bg-surface-container text-primary",
    },
    {
      title: "Data Quality",
      desc: "Prioritizing accurate, verified, and well-sourced records over raw noisy volume.",
      icon: "fact_check",
      badge: "bg-secondary-container text-on-secondary-container",
    },
    {
      title: "Transparency",
      desc: "Clear credit consumption, honest data provenance, and upfront pricing.",
      icon: "policy",
      badge: "bg-surface-container text-primary",
    },
    {
      title: "Customer Success",
      desc: "Every feature is built to generate measurable sales pipeline and revenue.",
      icon: "emoji_events",
      badge: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
    },
    {
      title: "Responsible Practices",
      desc: "Strict compliance with international privacy standards, GDPR, and opt-outs.",
      icon: "shield",
      badge: "bg-surface-container text-secondary",
    },
    {
      title: "Continuous Iteration",
      desc: "Constant waterfall refinement and algorithmic data freshness cycles.",
      icon: "autorenew",
      badge: "bg-surface-container text-primary",
    },
  ];

  const audiences = [
    {
      title: "SMEs & Fast-Growing Startups",
      role: "Lean teams aiming for outsized market share",
      desc: "Affordable, turn-key prospecting and direct reach into high-intent niche verticals without bloated enterprise overhead.",
      tag: "0-50 Staff",
      tagColor: "bg-surface-container text-primary",
      icon: "rocket_launch",
    },
    {
      title: "B2B Sales & BD Teams",
      role: "SDRs, AEs and Sales Leaders",
      desc: "Verified direct dials, dynamic sequence automation, and native CRM syncing that removes manual prospect hunting.",
      tag: "High Velocity",
      tagColor: "bg-secondary-container text-on-secondary-container",
      icon: "groups",
    },
    {
      title: "Growth & Marketing Agencies",
      role: "Outbound consultancies & lead gen shops",
      desc: "Workspace tenant isolation, bulk credit allocations, and custom export formats to power campaigns on behalf of diverse clients.",
      tag: "Multi-Client",
      tagColor: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
      icon: "hub",
    },
    {
      title: "Enterprise Organizations",
      role: "Global corporations & cross-border sales",
      desc: "SOC-2 certified security, custom API webhooks, localized governance, and account deduplication across massive territories.",
      tag: "Global Scale",
      tagColor: "bg-surface-container text-on-surface",
      icon: "apartment",
    },
  ];

  return (
    <div className="bg-background text-on-surface antialiased min-h-screen">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-16">
        {/* Top Hero Section */}
        <section className="relative pt-4 pb-12 sm:pb-16 flex flex-col items-start max-w-4xl mx-auto text-left">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-primary text-xs font-semibold shadow-xs mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
            <span>About Clientol</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface mb-3 sm:mb-4 leading-tight">
            Making Business Growth More Intelligent.
          </h1>
          <p className="text-xs sm:text-base text-on-surface-variant leading-relaxed max-w-2xl mb-6">
            We believe finding the right customers should not be complicated. Clientol is building a smarter way for businesses around the world to discover opportunities, understand markets and build meaningful business relationships.
          </p>

          {/* Team Snapshot Ribbon (Mobile & Desktop) */}
          <div className="w-full bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-outline-variant/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2 overflow-hidden py-1">
                <div className="w-8 h-8 rounded-full bg-primary-fixed border-2 border-surface-container-lowest flex items-center justify-center font-bold text-xs text-primary">
                  JD
                </div>
                <div className="w-8 h-8 rounded-full bg-secondary-container border-2 border-surface-container-lowest flex items-center justify-center font-bold text-xs text-secondary">
                  SK
                </div>
                <div className="w-8 h-8 rounded-full bg-tertiary-fixed border-2 border-surface-container-lowest flex items-center justify-center font-bold text-xs text-tertiary">
                  AL
                </div>
              </div>
              <div className="flex flex-col">
                <span className="text-xs sm:text-sm font-semibold text-on-surface">50+ Data Engineers</span>
                <span className="text-[11px] text-on-surface-variant">Across 14 countries</span>
              </div>
            </div>
            <div className="px-3 py-1 bg-secondary-container rounded-full text-on-secondary-container text-xs font-semibold flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">public</span>
              <span>Distributed</span>
            </div>
          </div>
        </section>

        {/* Mission & Vision Dual Cards */}
        <section className="pb-14 sm:pb-20 flex flex-col sm:grid sm:grid-cols-2 gap-4 sm:gap-6">
          <div className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-xs border border-outline-variant/30">
            <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary mb-4">
              <span className="material-symbols-outlined text-2xl">flag</span>
            </div>
            <span className="text-[11px] uppercase tracking-wider text-outline font-bold">
              Purpose Driven
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-on-surface mt-1 mb-2">Our Mission</h2>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              Make business intelligence, prospect discovery and customer acquisition accessible to businesses of every size. We eliminate the friction of fragmented data so sales teams can focus on authentic human relationships.
            </p>
            <div className="mt-4 flex items-center gap-2 text-primary font-semibold text-xs">
              <span>Empowering 12,000+ teams</span>
              <span className="material-symbols-outlined text-sm">arrow_forward</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-xs border border-outline-variant/30">
            <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-tertiary mb-4">
              <span className="material-symbols-outlined text-2xl">visibility</span>
            </div>
            <span className="text-[11px] uppercase tracking-wider text-outline font-bold">
              Forward Looking
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-on-surface mt-1 mb-2">Our Vision</h2>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              Build a globally accessible intelligence platform that connects businesses with the people, organisations, and opportunities they need to grow sustainably.
            </p>
            <div className="mt-4 flex items-center gap-2 text-tertiary font-semibold text-xs">
              <span>Frictionless global commerce</span>
              <span className="material-symbols-outlined text-sm">trending_up</span>
            </div>
          </div>
        </section>

        {/* Architectural Pillars */}
        <section className="pb-14 sm:pb-20">
          <div className="mb-6">
            <span className="text-[11px] uppercase tracking-wider text-outline font-bold">
              Under The Hood
            </span>
            <h2 className="text-xl sm:text-3xl font-bold text-on-surface mt-1">What We Do</h2>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              Five structural intelligence pillars engineered for modern high-velocity revenue operations.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:grid sm:grid-cols-5 sm:gap-4">
            {pillars.map((pillar) => (
              <div
                key={pillar.num}
                className="bg-surface-container-lowest rounded-2xl p-4 sm:p-5 shadow-xs border border-outline-variant/30 flex items-start gap-3.5 sm:flex-col sm:justify-between"
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${pillar.badgeColor}`}>
                  <span className="material-symbols-outlined text-xl">{pillar.icon}</span>
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-xs sm:text-sm text-on-surface">{pillar.title}</h3>
                    <span className="text-[10px] text-outline px-1.5 py-0.5 rounded bg-surface-container sm:hidden">
                      {pillar.num}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1 leading-snug">{pillar.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Core Principles */}
        <section className="pb-14 sm:pb-20">
          <div className="mb-6">
            <span className="text-[11px] uppercase tracking-wider text-outline font-bold">
              What Guides Us
            </span>
            <h2 className="text-xl sm:text-3xl font-bold text-on-surface mt-1">Our Core Principles</h2>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              Non-negotiable ethical commitments embedded into every line of code we ship.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
            {principles.map((p) => (
              <div
                key={p.title}
                className="bg-surface-container-lowest rounded-2xl p-4 sm:p-6 shadow-xs border border-outline-variant/30 flex flex-col justify-between"
              >
                <div>
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${p.badge}`}>
                    <span className="material-symbols-outlined text-xl">{p.icon}</span>
                  </div>
                  <h3 className="font-bold text-sm text-on-surface mb-1">{p.title}</h3>
                  <p className="text-xs text-on-surface-variant leading-relaxed">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Who We Serve */}
        <section className="pb-14 sm:pb-20">
          <div className="mb-6">
            <span className="text-[11px] uppercase tracking-wider text-outline font-bold">
              Target Audiences
            </span>
            <h2 className="text-xl sm:text-3xl font-bold text-on-surface mt-1">Who We Serve</h2>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              Purpose-built workflows adapted for diverse go-to-market motions.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-6">
            {audiences.map((aud) => (
              <div
                key={aud.title}
                className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-xs border border-outline-variant/30 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-primary">
                      <span className="material-symbols-outlined text-xl">{aud.icon}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-xs sm:text-sm text-on-surface">{aud.title}</h3>
                      <p className="text-[11px] text-outline">{aud.role}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${aud.tagColor}`}>
                    {aud.tag}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">{aud.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Connected Cross-Border Data (Stylized Network Map) */}
        <section className="pb-14 sm:pb-20">
          <div className="relative bg-surface-container rounded-3xl p-6 sm:p-10 overflow-hidden flex flex-col items-center text-center shadow-xs border border-outline-variant/30">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-lowest text-primary text-[11px] font-semibold mb-3">
              <span className="w-2 h-2 rounded-full bg-secondary animate-ping"></span>
              <span>Global Graph Infrastructure</span>
            </div>
            <h2 className="text-xl sm:text-3xl font-bold text-on-surface">
              Connected Cross-Border Data
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm mt-1 mb-6">
              Real-time intelligence nodes synchronized across six continents to support multi-region expansion.
            </p>

            <div className="w-full relative rounded-2xl bg-surface-container-lowest p-4 sm:p-6 shadow-xs border border-outline-variant/30 overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs pb-3 border-b border-surface-container">
                <div className="p-2.5 rounded-xl bg-surface-container-low">
                  <p className="font-bold text-on-surface">US &amp; Canada</p>
                  <p className="text-[11px] text-outline">84M Profiles</p>
                </div>
                <div className="p-2.5 rounded-xl bg-surface-container-low">
                  <p className="font-bold text-on-surface">UK &amp; Europe</p>
                  <p className="text-[11px] text-outline">67M Profiles</p>
                </div>
                <div className="p-2.5 rounded-xl bg-surface-container-low">
                  <p className="font-bold text-on-surface">NG &amp; South Africa</p>
                  <p className="text-[11px] text-outline">38M Profiles</p>
                </div>
                <div className="p-2.5 rounded-xl bg-surface-container-low">
                  <p className="font-bold text-on-surface">APAC Corridor</p>
                  <p className="text-[11px] text-outline">52M Profiles</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
                  <span className="text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-primary text-base">travel_explore</span>
                    Market Reach
                  </span>
                  <span className="font-bold text-primary">180+ Countries</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
                  <span className="text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-secondary text-base">verified_user</span>
                    Verification
                  </span>
                  <span className="font-bold text-secondary">98.2% Accuracy</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low">
                  <span className="text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-tertiary text-base">bolt</span>
                    Platform SLA
                  </span>
                  <span className="font-bold text-tertiary">99.4% Active</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Final Call to Action */}
        <section className="bg-surface-container-lowest rounded-3xl p-6 sm:p-12 text-center shadow-md border border-outline-variant/30 flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center shadow-md mb-4">
            <span className="material-symbols-outlined text-2xl">rocket</span>
          </div>
          <h2 className="text-xl sm:text-3xl font-bold text-on-surface max-w-sm">
            Ready to see the intelligence behind your next customer?
          </h2>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-2 mb-6 max-w-sm">
            Join over 12,000 revenue professionals identifying, enriching, and closing qualified accounts worldwide.
          </p>
          <div className="w-full flex flex-col sm:flex-row justify-center gap-3 max-w-xs sm:max-w-none">
            <Link
              href="/product"
              className="w-full sm:w-auto px-6 py-3 bg-primary-container hover:bg-primary text-on-primary rounded-xl font-semibold text-xs sm:text-sm shadow-sm transition-all"
            >
              Explore the Platform
            </Link>
            <Link
              href="/pricing"
              className="w-full sm:w-auto px-6 py-3 bg-surface-container hover:bg-surface-variant text-on-surface rounded-xl font-semibold text-xs sm:text-sm transition-all"
            >
              Get Started Free
            </Link>
          </div>
          <div className="mt-4 flex items-center justify-center gap-3 text-[11px] text-outline">
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-secondary text-sm">check_circle</span>
              No credit card needed
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <span className="material-symbols-outlined text-secondary text-sm">check_circle</span>
              50 Free Credits
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}
