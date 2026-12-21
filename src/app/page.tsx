import Link from "next/link";

export default function HomePage() {
  return (
    <div className="bg-background text-on-surface antialiased">
      {/* Hero Section */}
      <section className="relative pt-8 pb-12 md:pt-16 md:pb-28 overflow-hidden bg-gradient-to-b from-surface-container-low to-background md:bg-none">
        {/* Ambient Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[400px] bg-gradient-to-b from-primary-fixed/40 via-surface-container-high/20 to-transparent blur-3xl -z-10 pointer-events-none"></div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed/60 border border-primary-fixed-dim/50 text-on-primary-fixed-variant text-xs font-semibold tracking-wide uppercase mb-5 shadow-xs">
                <span className="material-symbols-outlined text-sm text-primary" data-weight="fill">
                  auto_awesome
                </span>
                <span>Global B2B Sales Intelligence &amp; Automation</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface leading-[1.18] sm:leading-[1.15]">
                Find Your Next Customer. Before Your Competitors Do.
              </h1>

              <p className="mt-4 sm:mt-5 text-sm sm:text-lg text-on-surface-variant leading-relaxed max-w-md lg:max-w-none">
                Discover decision-makers, build targeted prospect lists and automate your sales outreach with one intelligent platform built to help your business grow.
              </p>

              {/* Dual CTAs (Vertical on mobile, row on desktop) */}
              <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto max-w-xs sm:max-w-none">
                <Link
                  href="/pricing"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-primary-container text-on-primary font-semibold text-sm hover:bg-primary transition shadow-md shadow-primary-container/20 active:scale-[0.98]"
                >
                  <span>Get Started Free</span>
                  <span className="material-symbols-outlined text-base">arrow_forward</span>
                </Link>
                <Link
                  href="/product"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl border border-outline-variant/60 bg-surface-container-lowest text-on-surface font-semibold text-sm hover:bg-surface-container-low transition shadow-xs"
                >
                  <span className="material-symbols-outlined text-base text-outline">
                    play_circle
                  </span>
                  <span>Explore the Platform</span>
                </Link>
              </div>

              {/* MetaText Banner */}
              <div className="mt-6 flex items-center justify-center lg:justify-start gap-2 px-3 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant/60 shadow-xs text-on-surface-variant text-xs">
                <span className="w-2 h-2 rounded-full bg-secondary shrink-0"></span>
                <span className="font-medium text-[11px] sm:text-xs">
                  100k+ Verified Company Records · 98% Deliverability Confidence
                </span>
              </div>
            </div>

            {/* Right Hero / Mobile & Desktop Mockup */}
            <div className="lg:col-span-7 w-full">
              {/* DESKTOP VIEW (Visible lg and above) */}
              <div className="hidden lg:block relative rounded-2xl border border-outline-variant/50 bg-surface-container-lowest shadow-2xl overflow-hidden backdrop-blur-xl">
                <div className="px-4 py-3 bg-surface-container-low/70 border-b border-outline-variant/30 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-error/70"></span>
                    <span className="w-3 h-3 rounded-full bg-tertiary-fixed-dim"></span>
                    <span className="w-3 h-3 rounded-full bg-secondary-fixed-dim"></span>
                    <span className="ml-2 text-xs font-medium text-on-surface-variant/80 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-xs text-primary">
                        search_insights
                      </span>
                      Clientol / Prospect Discovery Engine
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-secondary-container/60 text-on-secondary-container flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                      Live Feed
                    </span>
                  </div>
                </div>

                <div className="p-4 border-b border-outline-variant/20 bg-surface-container-lowest">
                  <div className="relative flex items-center">
                    <span className="material-symbols-outlined absolute left-3 text-outline text-lg">
                      search
                    </span>
                    <input
                      className="w-full pl-9 pr-24 py-2 bg-surface-container-low/50 border border-outline-variant/40 rounded-lg text-xs font-medium text-on-surface focus:outline-none"
                      readOnly
                      type="text"
                      value="Search VP, Director, C-Level by title, department, company..."
                    />
                    <button className="absolute right-1.5 px-2.5 py-1 rounded bg-primary-container text-[11px] font-semibold text-on-primary">
                      Filter
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-outline text-[11px] font-medium">Active:</span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary-fixed/60 text-on-primary-fixed-variant text-[11px] font-medium border border-primary-fixed-dim/60">
                      VP Sales
                      <span className="material-symbols-outlined text-xs">close</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary-fixed/60 text-on-primary-fixed-variant text-[11px] font-medium border border-primary-fixed-dim/60">
                      United States
                      <span className="material-symbols-outlined text-xs">close</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary-fixed/60 text-on-primary-fixed-variant text-[11px] font-medium border border-primary-fixed-dim/60">
                      50-200 Headcount
                      <span className="material-symbols-outlined text-xs">close</span>
                    </span>
                    <span className="text-[11px] text-primary font-medium hover:underline cursor-pointer ml-auto">
                      + Add Filter
                    </span>
                  </div>
                </div>

                <div className="px-4 py-2.5 bg-surface-container-low/30 border-b border-outline-variant/20 flex items-center justify-between text-xs">
                  <span className="font-semibold text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-primary">group</span>
                    14,820 Matching Decision-Makers
                  </span>
                  <button className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant/60 text-[11px] font-semibold text-on-surface hover:bg-surface-container-low transition">
                    <span className="material-symbols-outlined text-xs">bookmark_add</span>
                    Save Segment
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-outline-variant/20 text-outline text-[11px] uppercase tracking-wider bg-surface-container-lowest font-medium">
                        <th className="py-2.5 px-4">Contact</th>
                        <th className="py-2.5 px-3">Location</th>
                        <th className="py-2.5 px-3">Enrichment</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20">
                      <tr className="hover:bg-surface-container-low/40 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-primary-fixed flex items-center justify-center font-bold text-on-primary-fixed text-xs">
                              EV
                            </div>
                            <div>
                              <p className="font-semibold text-on-surface">Elena Vance</p>
                              <p className="text-[11px] text-on-surface-variant">
                                VP of Sales · <span className="font-medium text-primary">CloudScale AI</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-on-surface-variant text-[11px]">San Francisco, CA</td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-container text-on-secondary-container">
                            <span className="material-symbols-outlined text-xs">phone_in_talk</span>
                            Direct Dial Ready
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1 text-[11px] text-on-surface-variant font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                            elena@cloudscale.ai
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary-container text-on-primary font-semibold text-[11px] hover:bg-primary transition">
                            <span className="material-symbols-outlined text-xs">add</span> Add to List
                          </button>
                        </td>
                      </tr>
                      <tr className="hover:bg-surface-container-low/40 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-tertiary-fixed flex items-center justify-center font-bold text-on-tertiary-fixed text-xs">
                              MS
                            </div>
                            <div>
                              <p className="font-semibold text-on-surface">Marcus Sterling</p>
                              <p className="text-[11px] text-on-surface-variant">
                                Head of Revenue · <span className="font-medium text-primary">FinPulse</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-on-surface-variant text-[11px]">London, UK</td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-fixed text-on-primary-fixed-variant">
                            <span className="material-symbols-outlined text-xs">bolt</span>
                            Intent: High (94%)
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1 text-[11px] text-on-surface-variant font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                            m.sterling@finpulse.io
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-low text-on-surface font-semibold text-[11px] hover:bg-surface-container transition">
                            <span className="material-symbols-outlined text-xs">add</span> Add to List
                          </button>
                        </td>
                      </tr>
                      <tr className="hover:bg-surface-container-low/40 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-secondary-fixed flex items-center justify-center font-bold text-on-secondary-fixed text-xs">
                              SC
                            </div>
                            <div>
                              <p className="font-semibold text-on-surface">Dr. Sarah Chen</p>
                              <p className="text-[11px] text-on-surface-variant">
                                Chief Technology Officer · <span className="font-medium text-primary">BioNova</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-on-surface-variant text-[11px]">Toronto, Canada</td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-container text-on-surface-variant">
                            <span className="material-symbols-outlined text-xs">terminal</span>
                            Tech Buyer
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1 text-[11px] text-on-surface-variant font-mono">
                            <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                            s.chen@bionova.ca
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-low text-on-surface font-semibold text-[11px] hover:bg-surface-container transition">
                            <span className="material-symbols-outlined text-xs">add</span> Add to List
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-2.5 bg-surface-container-low/80 border-t border-outline-variant/30 flex items-center justify-between text-[11px] text-outline">
                  <div className="flex items-center gap-2">
                    <span className="inline-block w-2 h-2 rounded-full bg-secondary"></span>
                    <span>Waterfall Enrichment: <strong>3 Data Providers Connected</strong></span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span>API Latency: <strong>42ms</strong></span>
                    <span className="text-primary font-medium cursor-pointer">Export CSV</span>
                  </div>
                </div>
              </div>

              {/* MOBILE VIEW (Card-Based Spec from Stitch) */}
              <div className="block lg:hidden">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-primary text-lg">manage_search</span>
                    Live Preview: People Discovery
                  </h2>
                  <span className="flex items-center gap-1 text-[11px] text-secondary font-semibold bg-secondary-container/40 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-pulse"></span>
                    Live Sync
                  </span>
                </div>

                <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-2xl shadow-xl overflow-hidden">
                  {/* Toolbar */}
                  <div className="bg-surface-container-low px-3 py-2 border-b border-outline-variant/40 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
                      <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
                      <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
                      <span className="text-[11px] text-on-surface-variant ml-1 font-semibold">
                        people_discovery_v4.app
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-primary bg-primary-fixed/50 px-2 py-0.5 rounded text-[10px] font-semibold">
                      <span className="material-symbols-outlined text-xs">cloud_sync</span>
                      <span>Pipeline Ready</span>
                    </div>
                  </div>

                  <div className="p-3.5 space-y-3">
                    {/* Search Bar */}
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-outline text-base">
                        search
                      </span>
                      <input
                        className="w-full pl-8 pr-7 py-2 bg-surface-container text-on-surface text-xs rounded-lg border-0 focus:ring-1 focus:ring-primary"
                        readOnly
                        type="text"
                        value="Search 14,820 Matching Decision-Makers..."
                      />
                      <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-sm">
                        tune
                      </span>
                    </div>

                    {/* Filter Chips Scroll */}
                    <div className="flex gap-1.5 overflow-x-auto pb-1 text-nowrap no-scrollbar text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-semibold">
                        <span className="material-symbols-outlined text-xs">work</span>
                        Job Title: VP Sales
                        <span className="material-symbols-outlined text-xs">close</span>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface">
                        <span className="material-symbols-outlined text-xs">location_on</span>
                        Location: United States
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface">
                        <span className="material-symbols-outlined text-xs">groups</span>
                        Company Size: 50-200
                      </span>
                    </div>

                    {/* Live Count */}
                    <div className="flex items-center justify-between pt-1 text-on-surface-variant text-[11px] border-b border-outline-variant/30 pb-2">
                      <span className="font-semibold text-on-surface flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm text-primary">checklist</span>
                        14,820 Matching Decision-Makers
                      </span>
                      <span className="text-outline text-[10px]">Updated 2m ago</span>
                    </div>

                    {/* Mobile Prospect Cards */}
                    <div className="space-y-2.5">
                      {/* Elena */}
                      <div className="p-3 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-primary-container/10 border border-primary-container/20 flex items-center justify-center text-primary font-bold text-xs">
                              EV
                            </div>
                            <div>
                              <h3 className="font-semibold text-xs text-on-surface">Elena Vance</h3>
                              <p className="text-[11px] text-on-surface-variant">
                                VP of Sales @ <span className="font-semibold text-on-surface">CloudScale AI</span>
                              </p>
                            </div>
                          </div>
                          <button className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container text-primary text-[10px] rounded font-semibold">
                            <span className="material-symbols-outlined text-xs">add</span> Add
                          </button>
                        </div>
                        <div className="flex items-center gap-3 text-on-surface-variant text-[10px] mb-2">
                          <span className="flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-xs">pin_drop</span> San Francisco, CA
                          </span>
                          <span className="flex items-center gap-0.5 text-secondary font-medium">
                            <span className="material-symbols-outlined text-xs">phone_enabled</span> Direct Phone
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary-container/40 text-on-secondary-container font-mono text-[10px]">
                          <span className="material-symbols-outlined text-xs text-secondary">verified</span>
                          <span>elena@cloudscale.ai</span>
                        </div>
                      </div>

                      {/* Marcus */}
                      <div className="p-3 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center font-bold text-xs">
                              MS
                            </div>
                            <div>
                              <h3 className="font-semibold text-xs text-on-surface">Marcus Sterling</h3>
                              <p className="text-[11px] text-on-surface-variant">
                                Head of Revenue @ <span className="font-semibold text-on-surface">FinPulse</span>
                              </p>
                            </div>
                          </div>
                          <button className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container text-primary text-[10px] rounded font-semibold">
                            <span className="material-symbols-outlined text-xs">add</span> Add
                          </button>
                        </div>
                        <div className="flex items-center gap-3 text-on-surface-variant text-[10px] mb-2">
                          <span className="flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-xs">pin_drop</span> London, UK
                          </span>
                          <span className="text-outline">Fintech · Series B</span>
                        </div>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary-container/40 text-on-secondary-container font-mono text-[10px]">
                          <span className="material-symbols-outlined text-xs text-secondary">verified</span>
                          <span>m.sterling@finpulse.io</span>
                        </div>
                      </div>

                      {/* Dr Sarah */}
                      <div className="p-3 rounded-xl border border-outline-variant/60 bg-surface-container-lowest shadow-xs">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center font-bold text-xs">
                              SC
                            </div>
                            <div>
                              <h3 className="font-semibold text-xs text-on-surface">Dr. Sarah Chen</h3>
                              <p className="text-[11px] text-on-surface-variant">
                                Chief Technology Officer @ <span className="font-semibold text-on-surface">BioNova</span>
                              </p>
                            </div>
                          </div>
                          <button className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface-container text-primary text-[10px] rounded font-semibold">
                            <span className="material-symbols-outlined text-xs">add</span> Add
                          </button>
                        </div>
                        <div className="flex items-center gap-3 text-on-surface-variant text-[10px] mb-2">
                          <span className="flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-xs">pin_drop</span> Toronto, Canada
                          </span>
                          <span className="text-outline">BioTech · 180 Emp</span>
                        </div>
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary-container/40 text-on-secondary-container font-mono text-[10px]">
                          <span className="material-symbols-outlined text-xs text-secondary">verified</span>
                          <span>s.chen@bionova.ca</span>
                        </div>
                      </div>
                    </div>

                    {/* Docked Mini-Pill */}
                    <div className="pt-2 flex items-center justify-center">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-high border border-outline-variant/60 text-on-surface text-[11px]">
                        <span className="flex h-2 w-2 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                        </span>
                        <span>Waterfall: 3 Providers Connected</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trusted By Section (Responsive Grid) */}
      <section className="py-8 sm:py-12 border-y border-outline-variant/30 bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <p className="text-center text-[11px] sm:text-xs font-bold uppercase tracking-wider text-outline mb-6">
            TRUSTED BY FORWARD-THINKING SALES TEAMS GLOBALLY
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-6 sm:gap-8 items-center justify-center opacity-70">
            <div className="flex items-center justify-center gap-1.5 font-bold tracking-tight text-on-surface-variant text-sm sm:text-base">
              <span className="material-symbols-outlined text-primary text-xl">hexagon</span>
              HEXACORP
            </div>
            <div className="flex items-center justify-center gap-1.5 font-bold tracking-tight text-on-surface-variant text-sm sm:text-base">
              <span className="material-symbols-outlined text-secondary text-xl">flash_on</span>
              VELOCE
            </div>
            <div className="flex items-center justify-center gap-1.5 font-bold tracking-tight text-on-surface-variant text-sm sm:text-base">
              <span className="material-symbols-outlined text-tertiary-container text-xl">grain</span>
              HORIZON.AI
            </div>
            <div className="flex items-center justify-center gap-1.5 font-bold tracking-tight text-on-surface-variant text-sm sm:text-base">
              <span className="material-symbols-outlined text-primary text-xl">layers</span>
              APEX DATA
            </div>
            <div className="flex items-center justify-center gap-1.5 font-bold tracking-tight text-on-surface-variant text-sm sm:text-base col-span-2 sm:col-span-1">
              <span className="material-symbols-outlined text-secondary text-xl">schema</span>
              STRATAFLOW
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities Section (6 Bento Cards) */}
      <section className="py-16 sm:py-24 bg-surface" id="capabilities">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed/60 text-on-primary-fixed-variant text-xs font-semibold uppercase tracking-wider mb-3">
              Full-Cycle Pipeline Architecture
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-on-surface">
              Built for Speed, Accuracy, and High-Conversion Sales.
            </h2>
            <p className="mt-3 sm:mt-4 text-on-surface-variant text-sm sm:text-base">
              Replace fragmented prospecting tools with an integrated intelligence engine designed for modern B2B outbound teams.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {/* Card 1 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">person_search</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">People Discovery</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Search verified decision-makers across seniority, department, company, and geography with sub-second accuracy.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>Explore 40+ filters</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>

            {/* Card 2 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-secondary-container flex items-center justify-center text-secondary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">verified</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">Contact Intelligence</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Multi-vendor waterfall enrichment cross-validates deliverable work emails, mobile dials, and LinkedIn URLs in milliseconds.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>Waterfall verification engine</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>

            {/* Card 3 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-tertiary-fixed flex items-center justify-center text-tertiary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">sync_alt</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">Lead Management</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Auto-deduplication, territory routing, dynamic lead scoring, and 2-way native sync with HubSpot, Salesforce, and Pipedrive.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>CRM integrations</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>

            {/* Card 4 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-surface-container-high flex items-center justify-center text-primary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">send_and_archive</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">Sales Outreach</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Automate high-converting multichannel cadences with email ramp-up, mailbox rotation, spintax, and built-in domain health guards.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>Sequence builder</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>

            {/* Card 5 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">auto_awesome</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">AI Sales Assistant</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Draft hyper-contextualized icebreakers using annual report telemetry, executive podcast quotes, and recent corporate announcements.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>AI personalization</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>

            {/* Card 6 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 hover:border-primary/50 transition-all shadow-xs flex flex-col justify-between">
              <div>
                <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-xl bg-secondary-fixed flex items-center justify-center text-secondary mb-4 sm:mb-5">
                  <span className="material-symbols-outlined text-xl sm:text-2xl">insights</span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-on-surface">Business Intelligence</h3>
                <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Identify companies in buying mode with third-party intent signals, leadership turnover alerts, and software renewal calendars.
                </p>
              </div>
              <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-outline-variant/20 flex items-center text-xs font-semibold text-primary gap-1">
                <span>Intent &amp; signals</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How Clientol Works (3-Step Workflow) */}
      <section className="py-16 sm:py-24 bg-surface-container-low/40 border-t border-outline-variant/30" id="how-it-works">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              Execution Made Simple
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-on-surface mt-2">
              From Search to Closed Deal in Three Moves
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-8">
            {/* Step 1 */}
            <div className="p-4 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs flex gap-4 sm:flex-col items-start">
              <div className="w-8 sm:w-auto h-8 sm:h-auto rounded-full sm:rounded-lg bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-sm px-0 sm:px-3 py-0 sm:py-1 shrink-0">
                1
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold text-on-surface mb-1">Discover</h4>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Find the right prospects using granular multi-attribute search and AI filters across 100k+ validated databases.
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="p-4 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs flex gap-4 sm:flex-col items-start">
              <div className="w-8 sm:w-auto h-8 sm:h-auto rounded-full sm:rounded-lg bg-secondary-container text-on-secondary-container flex items-center justify-center font-bold text-sm px-0 sm:px-3 py-0 sm:py-1 shrink-0">
                2
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold text-on-surface mb-1">Organise</h4>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Build targeted lists, enrich contact records via triple-source waterfalls, and verify email deliverability before sending.
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="p-4 sm:p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs flex gap-4 sm:flex-col items-start">
              <div className="w-8 sm:w-auto h-8 sm:h-auto rounded-full sm:rounded-lg bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center font-bold text-sm px-0 sm:px-3 py-0 sm:py-1 shrink-0">
                3
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold text-on-surface mb-1">Engage</h4>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Launch dynamic multi-step sequences with mailbox rotation and automated reply detection.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Top Teams Choose Clientol */}
      <section className="py-16 sm:py-24 bg-surface border-t border-outline-variant/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-16">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-on-surface">
              Why Top Teams Choose Clientol
            </h2>
            <p className="mt-2 sm:mt-3 text-xs sm:text-sm text-on-surface-variant">
              Built to replace disjointed lead lists, scrape tools, and separate cold email senders.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-primary text-xl">public</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                Global Prospect Discovery
              </span>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-secondary text-xl">verified_user</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                Multi-Source Waterfall Verification
              </span>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-tertiary text-xl">trending_up</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                Actionable Intelligence &amp; Signals
              </span>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-primary-container text-xl">alt_route</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                Integrated Outreach &amp; Sequence Builder
              </span>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-tertiary-container text-xl">smart_toy</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                AI-Assisted Sales Productivity
              </span>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/40 flex items-center gap-3">
              <span className="material-symbols-outlined text-on-surface text-xl">all_inclusive</span>
              <span className="font-semibold text-xs sm:text-sm text-on-surface">
                Single Unified Workspace (No tabs)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Closing Conversion Banner (Dark Modern Card) */}
      <section className="py-12 sm:py-20 bg-surface">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#111827] text-white p-6 sm:p-14 text-center shadow-2xl">
            <div className="absolute -top-24 -left-24 w-96 h-96 bg-primary-container/30 rounded-full blur-3xl pointer-events-none"></div>
            <div className="relative z-10 max-w-2xl mx-auto flex flex-col items-center">
              <div className="w-10 h-10 rounded-full bg-primary/30 flex items-center justify-center text-primary-fixed mb-4 border border-primary/40">
                <span className="material-symbols-outlined text-xl">rocket_launch</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white mb-3">
                Your Next Customer Is Out There. Go Find Them.
              </h2>
              <p className="text-xs sm:text-base text-gray-300 max-w-sm sm:max-w-md mx-auto mb-6">
                Join thousands of revenue leaders using Clientol to book more qualified meetings and eliminate pipeline guesswork.
              </p>
              <div className="w-full flex flex-col sm:flex-row justify-center gap-3 max-w-xs sm:max-w-none mb-4">
                <Link
                  href="/pricing"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-primary-container text-white font-bold text-xs sm:text-sm hover:bg-primary transition shadow-md shadow-primary-container/30"
                >
                  Get Started Free
                  <span className="material-symbols-outlined text-sm">arrow_forward</span>
                </Link>
                <Link
                  href="/contact"
                  className="w-full sm:w-auto inline-flex items-center justify-center px-7 py-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs sm:text-sm transition"
                >
                  Book a Demo
                </Link>
              </div>
              <p className="text-[11px] text-gray-400">
                No credit card required · 50 free prospect credits · Instant setup
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
