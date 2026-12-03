"use client";

import { useState } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";

export default function DesignSystemPage() {
  const [toggle1, setToggle1] = useState(true);
  const [toggle2, setToggle2] = useState(false);
  const [segmentedScope, setSegmentedScope] = useState<"qualified" | "contacted" | "archived">("qualified");
  const [searchVal, setSearchVal] = useState("VP Product & Growth");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [desktopSegment, setDesktopSegment] = useState<"all" | "qualified" | "new">("qualified");
  const [desktopToggle1, setDesktopToggle1] = useState(true);
  const [desktopToggle2, setDesktopToggle2] = useState(false);

  return (
    <DashboardShell title="Design System" subtitle="UI Kit & Token Reference">

      {/* ─── DESKTOP LAYOUT ─────────────────────────────────────────────── */}
      <div className="hidden md:block pb-10">

        {/* Page Header */}
        <div className="flex items-start justify-between mb-8">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 bg-primary-fixed text-on-primary-fixed-variant px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[15px]" data-weight="fill">layers</span>
                DS-v1.0.0
              </span>
              <span className="inline-flex items-center gap-1 bg-secondary-fixed text-on-secondary-fixed-variant px-3 py-1 rounded-full text-xs font-bold">
                <span className="material-symbols-outlined text-[14px]">verified</span>
                WCAG AA Compliant
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-on-surface tracking-tight">Design Tokens & Components</h1>
            <p className="text-sm text-on-surface-variant">
              Clientol&apos;s canonical UI kit — Material Design 3 colour tokens, component specimens, and interaction patterns.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="h-10 px-5 bg-primary text-on-primary rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm hover:bg-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">open_in_new</span>
            Preview Modal Dialog
          </button>
        </div>

        {/* ── Section 1: Colour Tokens ───────────────────────────────── */}
        <section className="mb-10">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">1 · Colour Tokens</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">Material Design 3 role-based palette — 12 semantic tokens</p>
            </div>
            <span className="text-xs text-outline font-medium">tailwind.config.ts</span>
          </div>

          <div className="grid grid-cols-6 gap-3">
            {[
              { name: "Primary", hex: "#3525CD", bg: "bg-primary", text: "text-on-primary", token: "primary" },
              { name: "Primary Container", hex: "#4F46E5", bg: "bg-primary-container", text: "text-on-primary", token: "primary-container" },
              { name: "Secondary", hex: "#712AE2", bg: "bg-secondary", text: "text-on-secondary", token: "secondary" },
              { name: "Secondary Container", hex: "#8A4CFC", bg: "bg-secondary-container", text: "text-white", token: "secondary-container" },
              { name: "Tertiary", hex: "#7531E6", bg: "bg-tertiary-container", text: "text-white", token: "tertiary-container" },
              { name: "Surface", hex: "#F8F9FF", bg: "bg-surface", text: "text-on-surface", token: "surface", border: true },
              { name: "Surface Container", hex: "#EFF4FF", bg: "bg-surface-container-low", text: "text-on-surface", token: "surface-container-low", border: true },
              { name: "Outline", hex: "#777587", bg: "bg-outline", text: "text-white", token: "outline" },
              { name: "Outline Variant", hex: "#C7C4D8", bg: "bg-outline-variant", text: "text-on-surface", token: "outline-variant" },
              { name: "Error", hex: "#BA1A1A", bg: "bg-error", text: "text-on-error", token: "error" },
              { name: "Error Container", hex: "#FFDAD6", bg: "bg-error-container", text: "text-on-error-container", token: "error-container", border: true },
              { name: "Inverse Surface", hex: "#213145", bg: "bg-inverse-surface", text: "text-inverse-on-surface", token: "inverse-surface" },
            ].map((swatch) => (
              <div key={swatch.token} className="rounded-xl overflow-hidden border border-outline-variant/20 shadow-xs">
                <div className={`h-20 ${swatch.bg} ${swatch.border ? "border-b border-outline-variant/20" : ""} flex items-end p-2.5`}>
                  <span className={`text-[10px] font-bold font-mono ${swatch.text} opacity-90`}>{swatch.hex}</span>
                </div>
                <div className="bg-surface-container-lowest px-2.5 py-2">
                  <p className="text-[11px] font-semibold text-on-surface leading-tight">{swatch.name}</p>
                  <p className="text-[10px] text-outline font-mono mt-0.5">{swatch.token}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Section 2: Button Matrix ────────────────────────────────── */}
        <section className="mb-10">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">2 · Button Matrix</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">Variant × State — all interactive</p>
            </div>
            <span className="text-xs text-outline font-medium">h-10 / h-9 / h-8</span>
          </div>

          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 shadow-xs overflow-hidden">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/20 bg-surface-container-low">
                  <th className="text-left text-xs font-bold text-outline uppercase tracking-wider px-5 py-3 w-44">Variant</th>
                  {["Default", "Active / Focus", "Disabled", "Loading"].map((col) => (
                    <th key={col} className="text-center text-xs font-bold text-outline uppercase tracking-wider px-4 py-3">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10">

                {/* Primary Solid */}
                <tr>
                  <td className="px-5 py-4">
                    <span className="text-xs font-semibold text-on-surface">Primary Solid</span>
                    <span className="block text-[10px] text-outline font-mono mt-0.5">bg-primary</span>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-primary text-on-primary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:bg-primary-container transition-colors">
                      <span className="material-symbols-outlined text-[15px]">add</span>
                      Add Lead
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-primary-container text-on-primary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm ring-2 ring-primary ring-offset-1">
                      <span className="material-symbols-outlined text-[15px]">add</span>
                      Add Lead
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-surface-container text-outline rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-not-allowed opacity-50">
                      <span className="material-symbols-outlined text-[15px]">add</span>
                      Add Lead
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-primary text-on-primary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 opacity-80 cursor-wait">
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      Saving...
                    </button>
                  </td>
                </tr>

                {/* AI Violet */}
                <tr>
                  <td className="px-5 py-4">
                    <span className="text-xs font-semibold text-on-surface">AI Violet</span>
                    <span className="block text-[10px] text-outline font-mono mt-0.5">bg-secondary</span>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-secondary text-on-secondary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:opacity-90 transition-opacity">
                      <span className="material-symbols-outlined text-[15px]" data-weight="fill">bolt</span>
                      AI Enrich
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-secondary text-on-secondary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ring-2 ring-secondary ring-offset-1 shadow-sm">
                      <span className="material-symbols-outlined text-[15px]" data-weight="fill">bolt</span>
                      AI Enrich
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-surface-container text-outline rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-not-allowed opacity-50">
                      <span className="material-symbols-outlined text-[15px]">bolt</span>
                      AI Enrich
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-secondary text-on-secondary rounded-lg text-xs font-bold inline-flex items-center gap-1.5 opacity-80 cursor-wait">
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      Enriching...
                    </button>
                  </td>
                </tr>

                {/* Low / Outline */}
                <tr>
                  <td className="px-5 py-4">
                    <span className="text-xs font-semibold text-on-surface">Low Outline</span>
                    <span className="block text-[10px] text-outline font-mono mt-0.5">border-outline-variant</span>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-transparent text-on-surface border border-outline-variant rounded-lg text-xs font-bold inline-flex items-center gap-1.5 hover:bg-surface-container transition-colors">
                      <span className="material-symbols-outlined text-[15px]">download</span>
                      Export CSV
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-surface-container text-primary border border-primary rounded-lg text-xs font-bold inline-flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[15px]">download</span>
                      Export CSV
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-transparent text-outline border border-outline-variant/50 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-not-allowed opacity-50">
                      <span className="material-symbols-outlined text-[15px]">download</span>
                      Export CSV
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-surface-container text-on-surface-variant border border-outline-variant rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-wait">
                      <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0" />
                      Exporting...
                    </button>
                  </td>
                </tr>

                {/* Destructive */}
                <tr>
                  <td className="px-5 py-4">
                    <span className="text-xs font-semibold text-on-surface">Destructive</span>
                    <span className="block text-[10px] text-outline font-mono mt-0.5">bg-error-container</span>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-error-container text-on-error-container rounded-lg text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity">
                      <span className="material-symbols-outlined text-[15px]">delete</span>
                      Archive
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button className="h-9 px-4 bg-error text-on-error rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ring-2 ring-error ring-offset-1">
                      <span className="material-symbols-outlined text-[15px]">delete</span>
                      Archive
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-surface-container text-outline rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-not-allowed opacity-50">
                      <span className="material-symbols-outlined text-[15px]">delete</span>
                      Archive
                    </button>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <button disabled className="h-9 px-4 bg-error text-on-error rounded-lg text-xs font-bold inline-flex items-center gap-1.5 opacity-80 cursor-wait">
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                      Archiving...
                    </button>
                  </td>
                </tr>

              </tbody>
            </table>
          </div>
        </section>

        {/* ── Section 3: Form Controls ────────────────────────────────── */}
        <section className="mb-10">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">3 · Form Controls</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">Input states, omnibox, selects, toggles, checkboxes</p>
            </div>
            <span className="text-xs text-outline font-medium">Interactive</span>
          </div>

          <div className="grid grid-cols-3 gap-5">

            {/* Col 1 — Input States */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs space-y-4">
              <p className="text-xs font-bold text-outline uppercase tracking-wider">Input States</p>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Default</label>
                <input
                  type="text"
                  placeholder="e.g. acme-technologies.io"
                  className="w-full h-10 px-3.5 bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline rounded-xl text-sm outline-hidden focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-primary mb-1.5">Focused (with ring)</label>
                <input
                  type="text"
                  defaultValue="HyperScale Technologies"
                  className="w-full h-10 px-3.5 bg-white border border-primary ring-2 ring-primary/20 text-on-surface rounded-xl text-sm outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-error mb-1.5">Error State</label>
                <div className="relative">
                  <input
                    type="text"
                    defaultValue="sarah@invalid-bounce"
                    className="w-full h-10 pl-3.5 pr-10 bg-error-container/40 border border-error text-on-error-container rounded-xl text-sm outline-hidden"
                  />
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-error text-[18px]">error</span>
                </div>
                <p className="text-xs text-error font-medium mt-1">Domain MX records failed — high bounce risk.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline mb-1.5">Disabled</label>
                <input
                  type="text"
                  defaultValue="Locked field"
                  disabled
                  className="w-full h-10 px-3.5 bg-surface-container border border-outline-variant/40 text-outline rounded-xl text-sm cursor-not-allowed opacity-60"
                />
              </div>
            </div>

            {/* Col 2 — Omnibox + Select + Segmented */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs space-y-4">
              <p className="text-xs font-bold text-outline uppercase tracking-wider">Search & Select</p>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Omnibox Search</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">search</span>
                  <input
                    type="text"
                    value={searchVal}
                    onChange={(e) => setSearchVal(e.target.value)}
                    className="w-full h-10 pl-10 pr-9 bg-surface-container-low border border-outline-variant text-on-surface rounded-xl text-sm outline-hidden focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                  />
                  {searchVal && (
                    <button
                      type="button"
                      onClick={() => setSearchVal("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-outline hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-[16px]">cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Select Dropdown</label>
                <div className="relative">
                  <select className="w-full h-10 pl-3.5 pr-9 bg-surface-container-low border border-outline-variant text-on-surface rounded-xl text-sm outline-hidden focus:border-primary appearance-none">
                    <option>All Industries</option>
                    <option>SaaS / Technology</option>
                    <option>Financial Services</option>
                    <option>Healthcare</option>
                  </select>
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">expand_more</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Segmented Control</label>
                <div className="bg-surface-container p-1 rounded-xl flex gap-0.5">
                  {(["all", "qualified", "new"] as const).map((seg) => (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setDesktopSegment(seg)}
                      className={`flex-1 h-7 rounded-lg text-xs font-bold capitalize transition-all ${
                        desktopSegment === seg
                          ? "bg-surface-container-lowest text-primary shadow-xs"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {seg === "all" ? "All" : seg === "qualified" ? "Qualified" : "New"}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Textarea</label>
                <textarea
                  rows={3}
                  placeholder="Enter your outreach notes here..."
                  className="w-full px-3.5 py-2.5 bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline rounded-xl text-sm outline-hidden focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/20 resize-none transition-all"
                />
              </div>
            </div>

            {/* Col 3 — Toggles + Radio + Checkbox */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs space-y-4">
              <p className="text-xs font-bold text-outline uppercase tracking-wider">Toggles & Selection</p>

              {/* Toggle rows */}
              <div className="space-y-3">
                {[
                  { label: "Auto-enrich new domains", sub: "Deducts 2 credits per match", state: desktopToggle1, set: setDesktopToggle1 },
                  { label: "Phone enrichment", sub: "Direct mobile lines only", state: desktopToggle2, set: setDesktopToggle2 },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-on-surface block leading-tight">{item.label}</span>
                      <span className="text-xs text-on-surface-variant block">{item.sub}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => item.set(!item.state)}
                      className={`w-11 h-6 rounded-full relative flex items-center p-0.5 transition-colors shrink-0 ${
                        item.state ? "bg-primary justify-end" : "bg-surface-container justify-start"
                      }`}
                    >
                      <div className="w-5 h-5 bg-white rounded-full shadow-sm" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Radio Group */}
              <div className="border-t border-outline-variant/15 pt-3">
                <p className="text-xs font-bold text-outline uppercase tracking-wider mb-2">Radio Group</p>
                <div className="space-y-2">
                  {["ICP Tier A", "ICP Tier B", "ICP Tier C"].map((opt, i) => (
                    <label key={opt} className="flex items-center gap-2.5 cursor-pointer group">
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${i === 0 ? "border-primary" : "border-outline-variant group-hover:border-primary/50"} transition-colors`}>
                        {i === 0 && <div className="w-2 h-2 rounded-full bg-primary" />}
                      </div>
                      <span className={`text-sm ${i === 0 ? "font-semibold text-on-surface" : "text-on-surface-variant"}`}>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Checkboxes */}
              <div className="border-t border-outline-variant/15 pt-3">
                <p className="text-xs font-bold text-outline uppercase tracking-wider mb-2">Checkboxes</p>
                <div className="space-y-2">
                  {[
                    { label: "Email verified", checked: true },
                    { label: "Phone enriched", checked: true },
                    { label: "CRM synced", checked: false },
                  ].map((item) => (
                    <label key={item.label} className="flex items-center gap-2.5 cursor-pointer group">
                      <div className={`w-4 h-4 rounded border-2 flex items-center justify-center ${item.checked ? "bg-primary border-primary" : "border-outline-variant group-hover:border-primary/50"} transition-colors`}>
                        {item.checked && <span className="material-symbols-outlined text-on-primary text-[12px]">check</span>}
                      </div>
                      <span className={`text-sm ${item.checked ? "text-on-surface" : "text-on-surface-variant"}`}>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* ── Section 4: Data Badges & Filter Chips ──────────────────── */}
        <section className="mb-10">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">4 · Badges, Pills & Toasts</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">Deliverability states, ICP tiers, toast notifications</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-5">

            {/* Deliverability Pills */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs">
              <p className="text-xs font-bold text-outline uppercase tracking-wider mb-3">Deliverability Status</p>
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between p-2.5 bg-surface-container-low rounded-xl">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                    <span className="text-sm font-semibold text-on-surface">100% Valid</span>
                  </div>
                  <span className="text-xs font-bold text-primary bg-primary-fixed px-2 py-0.5 rounded-full">Deliverable</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-surface-container-low rounded-xl">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-tertiary-container shrink-0" />
                    <span className="text-sm font-semibold text-on-surface">98% Confidence</span>
                  </div>
                  <span className="text-xs font-bold text-on-secondary-fixed-variant bg-secondary-fixed px-2 py-0.5 rounded-full">Likely Valid</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-surface-container-low rounded-xl">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-outline shrink-0" />
                    <span className="text-sm font-semibold text-on-surface">Catch-All</span>
                  </div>
                  <span className="text-xs font-bold text-outline bg-surface-container-high px-2 py-0.5 rounded-full">Risky</span>
                </div>
                <div className="flex items-center justify-between p-2.5 bg-error-container/40 rounded-xl">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-error shrink-0" />
                    <span className="text-sm font-semibold text-on-surface">Unverified</span>
                  </div>
                  <span className="text-xs font-bold text-on-error-container bg-error-container px-2 py-0.5 rounded-full">Do Not Send</span>
                </div>
              </div>
            </div>

            {/* ICP Tiers + Filter Chips */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs">
              <p className="text-xs font-bold text-outline uppercase tracking-wider mb-3">ICP Tiers & Filter Chips</p>
              <div className="space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 bg-primary-fixed text-on-primary-fixed-variant px-3 py-1.5 rounded-xl text-xs font-bold">
                    <span className="material-symbols-outlined text-[14px]" data-weight="fill">star</span>
                    Tier A — Perfect Fit
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-secondary-fixed text-on-secondary-fixed-variant px-3 py-1.5 rounded-xl text-xs font-bold">
                    Tier B — Good Fit
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-surface-container text-on-surface-variant px-3 py-1.5 rounded-xl text-xs font-bold">
                    Tier C — Marginal
                  </span>
                </div>
                <div className="border-t border-outline-variant/15 pt-3">
                  <p className="text-xs text-outline mb-2">Dismissible Filter Chips</p>
                  <div className="flex flex-wrap gap-1.5">
                    {["Location: San Francisco", "Headcount: 50–200", "Tech: Salesforce", "Role: VP Sales"].map((chip) => (
                      <div key={chip} className="inline-flex items-center gap-1 bg-surface-container-high text-on-surface px-2.5 py-1 rounded-full text-xs font-semibold border border-outline-variant/20">
                        <span>{chip}</span>
                        <span className="material-symbols-outlined text-[13px] text-outline hover:text-error cursor-pointer">close</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-outline-variant/15 pt-3">
                  <p className="text-xs text-outline mb-2">Credit Indicators</p>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-primary-fixed text-on-primary-fixed-variant px-3 py-1.5 rounded-full text-xs font-bold">
                      <span className="material-symbols-outlined text-[15px]">bolt</span>
                      4,250 Credits
                    </div>
                    <div className="flex items-center gap-1.5 bg-error-container text-on-error-container px-3 py-1.5 rounded-full text-xs font-semibold">
                      <span className="material-symbols-outlined text-[15px] text-error">warning</span>
                      Low — 42 Left
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Toast Notifications */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs">
              <p className="text-xs font-bold text-outline uppercase tracking-wider mb-3">Toast Notifications</p>
              <div className="space-y-2.5">
                {/* Success */}
                <div className="flex items-center gap-3 p-3 bg-inverse-surface text-inverse-on-surface rounded-xl">
                  <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-on-primary text-[15px]">check</span>
                  </div>
                  <span className="text-sm flex-1 font-medium">Lead added to Enterprise SaaS list</span>
                  <button className="text-xs text-primary-fixed-dim font-bold hover:text-white shrink-0">UNDO</button>
                </div>
                {/* Warning */}
                <div className="flex items-center gap-3 p-3 bg-tertiary-container text-on-tertiary rounded-xl">
                  <div className="w-7 h-7 rounded-full bg-on-tertiary/20 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-on-tertiary text-[15px]">warning</span>
                  </div>
                  <span className="text-sm flex-1 font-medium">Credits below 100 — top up soon</span>
                  <button className="text-xs text-on-tertiary font-bold opacity-70 hover:opacity-100 shrink-0">BUY</button>
                </div>
                {/* Error */}
                <div className="flex items-center gap-3 p-3 bg-error text-on-error rounded-xl">
                  <div className="w-7 h-7 rounded-full bg-on-error/20 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-on-error text-[15px]">error</span>
                  </div>
                  <span className="text-sm flex-1 font-medium">Email bounce — domain MX failed</span>
                  <button className="text-xs text-on-error font-bold opacity-80 hover:opacity-100 shrink-0">RETRY</button>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* ── Section 5: Skeleton Loaders & Empty States ─────────────── */}
        <section className="mb-6">
          <div className="flex items-baseline justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-on-surface">5 · Skeleton Loaders & Empty States</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">Loading and zero-result UI patterns</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-5">

            {/* Skeleton Card */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 p-5 shadow-xs">
              <p className="text-xs font-bold text-outline uppercase tracking-wider mb-4">Skeleton Loader — Contact Card</p>
              <div className="space-y-3 animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-surface-container shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-surface-container rounded-lg w-3/4" />
                    <div className="h-3 bg-surface-container rounded-lg w-1/2" />
                  </div>
                  <div className="w-16 h-7 rounded-lg bg-surface-container" />
                </div>
                <div className="h-px bg-surface-container" />
                <div className="grid grid-cols-3 gap-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="space-y-1.5">
                      <div className="h-2.5 bg-surface-container rounded w-3/4" />
                      <div className="h-3.5 bg-surface-container rounded w-full" />
                    </div>
                  ))}
                </div>
                <div className="h-2.5 bg-surface-container rounded w-full" />
                <div className="h-2.5 bg-surface-container rounded w-5/6" />
              </div>
            </div>

            {/* Empty State */}
            <div className="bg-surface-container-low rounded-2xl border border-outline-variant/20 p-5 shadow-xs flex flex-col items-center justify-center text-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-surface-container-lowest shadow-xs flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-3xl">search_off</span>
              </div>
              <div>
                <h4 className="text-sm font-bold text-on-surface">No qualified prospects found</h4>
                <p className="text-xs text-on-surface-variant mt-1 max-w-xs">
                  Try broadening your filters, clearing the domain restriction, or importing a fresh contact list to begin.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button className="h-9 px-4 bg-surface-container-lowest text-primary border border-outline-variant rounded-xl text-xs font-bold hover:border-primary transition-colors shadow-xs">
                  Reset Filters
                </button>
                <button className="h-9 px-4 bg-primary text-on-primary rounded-xl text-xs font-bold shadow-sm hover:bg-primary-container transition-colors">
                  Import Contacts
                </button>
              </div>
            </div>

          </div>
        </section>

      </div>
      {/* ─── END DESKTOP LAYOUT ─────────────────────────────────────────── */}

      {/* ─── MOBILE LAYOUT ──────────────────────────────────────────────── */}
      <div className="md:hidden flex flex-col gap-4 pb-20">
        {/* System Header Overview */}
        <div className="flex flex-col gap-1 pt-0.5">
          <div className="inline-flex items-center gap-1 bg-primary-fixed text-on-primary-fixed-variant px-2 py-0.5 rounded-full self-start text-[10px] font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-[13px]" data-weight="fill">
              layers
            </span>
            <span>UI Kit v2.4</span>
          </div>
          <h1 className="text-sm sm:text-base font-bold text-on-surface tracking-tight">
            Mobile Design System & Components
          </h1>
          <p className="text-[10px] text-on-surface-variant">
            Production UI components optimized for tactile touch and 390px viewport geometry.
          </p>
        </div>

        {/* Interactive Sandbox Toolbar */}
        <div className="flex items-center justify-between p-2.5 bg-surface-container-low rounded-xl border border-outline-variant/20 shadow-2xs text-xs">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-primary text-[17px]">touch_app</span>
            <span className="font-semibold text-on-surface text-[11px]">Touch Target Preview: 44px+</span>
          </div>
          <span className="text-[10px] font-mono font-bold bg-surface-container-lowest text-primary px-1.5 py-0.5 rounded-lg border border-outline-variant/30">
            WCAG AA 2.1
          </span>
        </div>

        {/* Section 1: Touch Buttons & CTAs */}
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">
              1. Touch Buttons & CTAs
            </h2>
            <span className="text-[10px] text-outline font-medium">Height 44-48px</span>
          </div>

          <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/25 shadow-2xs space-y-3">
            {/* Primary Solid & Active State */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1.5">
                Primary Solid (Default & Tap)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="h-10 w-full bg-primary hover:bg-primary-container text-on-primary rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-2xs active:scale-95 transition-transform"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  <span>Create Lead</span>
                </button>
                <button
                  type="button"
                  className="h-10 w-full bg-primary-container text-on-primary rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-2xs scale-98 opacity-90"
                >
                  <span className="material-symbols-outlined text-[16px]">check</span>
                  <span>Tapped (Active)</span>
                </button>
              </div>
            </div>

            {/* AI Action & Loading State */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1.5">
                AI Violet Gradient & Loading
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="h-10 w-full bg-secondary text-on-secondary rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-2xs active:scale-95 transition-transform"
                >
                  <span className="material-symbols-outlined text-[16px]" data-weight="fill">
                    bolt
                  </span>
                  <span>AI Enrich</span>
                </button>
                <button
                  type="button"
                  disabled
                  className="h-10 w-full bg-secondary-fixed text-on-secondary-fixed-variant rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-wait"
                >
                  <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  <span>Synthesizing...</span>
                </button>
              </div>
            </div>

            {/* Secondary Neutral & Destructive */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1.5">
                Secondary Neutral & Destructive
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="h-10 w-full bg-surface-container text-on-surface rounded-xl text-xs font-bold flex items-center justify-center gap-1 active:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">tune</span>
                  <span>Filter</span>
                </button>
                <button
                  type="button"
                  className="h-10 w-full bg-error-container text-on-error-container rounded-xl text-xs font-bold flex items-center justify-center gap-1 active:opacity-80 transition-opacity"
                >
                  <span className="material-symbols-outlined text-[16px]">delete</span>
                  <span>Archive</span>
                </button>
              </div>
            </div>

            {/* Ghost / Icon Action Row */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1.5">
                Ghost & Touch Icon Anchors
              </label>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  className="h-10 px-3 text-primary text-xs font-bold rounded-xl hover:bg-surface-container-low active:bg-surface-container transition-colors flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[16px]">download</span>
                  <span>Export CSV</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    aria-label="Star"
                    className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant active:text-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">star</span>
                  </button>
                  <button
                    aria-label="Share"
                    className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant active:text-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">ios_share</span>
                  </button>
                  <button
                    aria-label="More"
                    className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant active:text-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">more_vert</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Mobile Form Controls & Inputs */}
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">
              2. Touch Form Inputs & Controls
            </h2>
            <span className="text-[10px] text-outline font-medium">Interactive</span>
          </div>

          <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/25 shadow-2xs space-y-3">
            {/* Search Input with Clear Button */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Active Mobile Search
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-2.5 text-outline text-[16px] pointer-events-none">
                  search
                </span>
                <input
                  type="text"
                  value={searchVal}
                  onChange={(e) => setSearchVal(e.target.value)}
                  className="w-full h-9 pl-8 pr-8 bg-surface-container-low border border-outline-variant/30 text-on-surface rounded-xl text-xs font-medium focus:bg-white focus:border-primary outline-hidden"
                />
                {searchVal && (
                  <button
                    type="button"
                    onClick={() => setSearchVal("")}
                    className="w-8 h-8 absolute right-0 flex items-center justify-center text-outline hover:text-on-surface"
                  >
                    <span className="material-symbols-outlined text-[15px]">cancel</span>
                  </button>
                )}
              </div>
            </div>

            {/* Standard Field */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Lead Source Domain
              </label>
              <input
                type="text"
                placeholder="e.g. acme-technologies.io"
                className="w-full h-9 px-3 bg-surface-container-low border border-outline-variant/30 text-on-surface placeholder:text-outline rounded-xl text-xs font-medium outline-hidden focus:bg-white focus:border-primary"
              />
            </div>

            {/* Error State Input */}
            <div>
              <label className="block text-[10px] font-bold text-error uppercase tracking-wider mb-1">
                Work Email Verification
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  defaultValue="sarah.connor@invalid-bounce"
                  className="w-full h-9 pl-3 pr-8 bg-error-container/40 border border-error text-on-error-container rounded-xl text-xs font-medium outline-hidden"
                />
                <span className="material-symbols-outlined absolute right-2.5 text-error text-[17px]">
                  error
                </span>
              </div>
              <p className="text-[10px] text-error font-medium flex items-center gap-1 mt-0.5">
                <span>Domain MX records failed ping test. High bounce rate.</span>
              </p>
            </div>

            {/* 3-Segmented Mobile Control */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Segmented Scope Switch
              </label>
              <div className="bg-surface-container p-0.5 rounded-xl flex items-center gap-0.5">
                {(["qualified", "contacted", "archived"] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setSegmentedScope(sc)}
                    className={`flex-1 h-7 rounded-lg text-xs font-bold capitalize transition-all text-center ${
                      segmentedScope === sc
                        ? "bg-surface-container-lowest text-primary shadow-2xs"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggles & Selectors Row */}
            <div className="space-y-2 pt-1 border-t border-outline-variant/15 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-on-surface block">
                    Auto-enrich new domains
                  </span>
                  <span className="text-[10px] text-on-surface-variant block">
                    Deducts 2 credits per matched prospect
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setToggle1(!toggle1)}
                  className={`w-10 h-6 rounded-full relative p-0.5 flex items-center transition-colors ${
                    toggle1 ? "bg-primary justify-end" : "bg-surface-container justify-start"
                  }`}
                >
                  <div className="w-5 h-5 bg-white rounded-full shadow-2xs" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-on-surface block">
                    Phone number enrichment
                  </span>
                  <span className="text-[10px] text-on-surface-variant block">
                    Direct mobile lines only
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setToggle2(!toggle2)}
                  className={`w-10 h-6 rounded-full relative p-0.5 flex items-center transition-colors ${
                    toggle2 ? "bg-primary justify-end" : "bg-surface-container justify-start"
                  }`}
                >
                  <div className="w-5 h-5 bg-white rounded-full shadow-2xs" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Filter Chips & Deliverability Badges */}
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">
              3. Filter Chips & Deliverability Badges
            </h2>
            <span className="text-[10px] text-outline font-medium">Pills & Credits</span>
          </div>

          <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/25 shadow-2xs space-y-2.5">
            {/* Deliverability Pills */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Lead Status Verification
              </label>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container text-on-surface">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  Verified 99%
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                  Unverified
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-container text-on-error-container">
                  <span className="w-1.5 h-1.5 rounded-full bg-error" />
                  Bounced
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed">
                  <span className="material-symbols-outlined text-[12px]">auto_awesome</span>
                  AI Fit 94/100
                </span>
              </div>
            </div>

            {/* Active Removable Chips */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Dismissible Filters
              </label>
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <div className="inline-flex items-center gap-1 bg-surface-container-high px-2 py-0.5 rounded-full text-on-surface font-semibold">
                  <span>Location: San Francisco</span>
                  <span className="material-symbols-outlined text-[13px] cursor-pointer hover:text-error">
                    close
                  </span>
                </div>
                <div className="inline-flex items-center gap-1 bg-surface-container-high px-2 py-0.5 rounded-full text-on-surface font-semibold">
                  <span>Headcount: 50-200</span>
                  <span className="material-symbols-outlined text-[13px] cursor-pointer hover:text-error">
                    close
                  </span>
                </div>
                <div className="inline-flex items-center gap-1 bg-surface-container-high px-2 py-0.5 rounded-full text-on-surface font-semibold">
                  <span>Tech: Salesforce</span>
                  <span className="material-symbols-outlined text-[13px] cursor-pointer hover:text-error">
                    close
                  </span>
                </div>
              </div>
            </div>

            {/* Credit Counter Badges */}
            <div>
              <label className="block text-[10px] font-bold text-outline uppercase tracking-wider mb-1">
                Credit Indicators
              </label>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-primary-fixed px-2 py-0.5 rounded-full text-[10px] text-on-primary-fixed-variant font-bold">
                  <span className="material-symbols-outlined text-[14px]">bolt</span>
                  <span>4,250 Credits</span>
                </div>
                <div className="flex items-center gap-1 bg-error-container px-2 py-0.5 rounded-full text-[10px] text-on-error-container font-semibold">
                  <span className="material-symbols-outlined text-[14px] text-error">warning</span>
                  <span>Low Credits (42 left)</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Mobile Cards & List Items */}
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">
              4. Mobile Cards & Actionable Rows
            </h2>
            <span className="text-[10px] text-outline font-medium">Lists & Metrics</span>
          </div>

          {/* Contact Row */}
          <div className="p-2.5 bg-surface-container-lowest rounded-xl border border-outline-variant/25 shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-bold text-xs shrink-0">
                ER
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-on-surface truncate">
                    Elena Rostova
                  </span>
                  <span className="material-symbols-outlined text-primary text-[14px]" data-weight="fill">
                    verified
                  </span>
                </div>
                <span className="text-[10px] text-on-surface-variant truncate">
                  VP Sales Ops @ HyperScale
                </span>
                <span className="text-[9px] text-primary font-bold">
                  Active Sequence: Cold Tier 1
                </span>
              </div>
            </div>
            <button
              type="button"
              className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-primary active:bg-primary active:text-white transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">outgoing_mail</span>
            </button>
          </div>

          {/* KPI Metric Card with Trend Sparkline */}
          <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/25 shadow-2xs flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[10px] font-bold text-outline uppercase tracking-wider">
                Pipeline Enrichment Rate
              </span>
              <span className="inline-flex items-center text-primary bg-primary-fixed px-1.5 py-0.2 rounded-full text-[9px] font-bold">
                <span className="material-symbols-outlined text-[11px]">trending_up</span>
                +18.4%
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-on-surface">88.6%</span>
              <span className="text-[10px] text-on-surface-variant">vs 70.2% last month</span>
            </div>
            <div className="w-full h-8 pt-0.5">
              <svg className="w-full h-full text-primary" fill="none" viewBox="0 0 300 40">
                <path
                  d="M0 35 C30 35, 50 28, 80 25 C110 22, 130 30, 160 18 C190 6, 220 15, 250 8 C270 3, 290 2, 300 2"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                />
                <path
                  d="M0 35 C30 35, 50 28, 80 25 C110 22, 130 30, 160 18 C190 6, 220 15, 250 8 C270 3, 290 2, 300 2 L 300 40 L 0 40 Z"
                  fill="currentColor"
                  fillOpacity="0.08"
                />
              </svg>
            </div>
          </div>
        </section>

        {/* Section 5: Mobile Feedback & Overlays */}
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-bold text-on-surface uppercase tracking-wider">
              5. Mobile Feedback & Overlays
            </h2>
            <span className="text-[10px] text-outline font-medium">Sheet, Toast & Skeleton</span>
          </div>

          {/* Mobile Toast Component Simulation */}
          {toastVisible && (
            <div className="bg-inverse-surface text-inverse-on-surface p-2.5 rounded-xl shadow-lg flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[14px] text-on-primary">check</span>
                </div>
                <span className="text-xs truncate">Prospect added to &ldquo;Enterprise SaaS&rdquo; list</span>
              </div>
              <button
                type="button"
                onClick={() => setToastVisible(false)}
                className="text-[10px] text-primary-fixed-dim hover:text-white font-bold shrink-0 px-1 py-0.5"
              >
                UNDO
              </button>
            </div>
          )}

          {/* Trigger Sheet Button */}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="h-10 w-full bg-surface-container hover:bg-surface-container-high text-on-surface rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors"
          >
            <span className="material-symbols-outlined text-sm">open_in_browser</span>
            <span>Trigger Bottom Action Sheet</span>
          </button>

          {/* Skeleton Loader State */}
          <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/25 shadow-2xs space-y-2 animate-pulse">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-full bg-surface-container" />
              <div className="flex-1 space-y-1">
                <div className="h-3 bg-surface-container rounded w-3/4" />
                <div className="h-2.5 bg-surface-container rounded w-1/2" />
              </div>
            </div>
            <div className="h-2 bg-surface-container rounded w-full" />
            <div className="h-2 bg-surface-container rounded w-4/5" />
          </div>

          {/* Empty State Screen */}
          <div className="bg-surface-container-low p-4 rounded-xl flex flex-col items-center text-center space-y-1.5">
            <div className="w-10 h-10 rounded-xl bg-surface-container-lowest shadow-2xs flex items-center justify-center text-primary mb-1">
              <span className="material-symbols-outlined text-xl">search_off</span>
            </div>
            <h4 className="text-xs font-bold text-on-surface">No qualified prospects found</h4>
            <p className="text-[10px] text-on-surface-variant max-w-[240px]">
              Try broadening your filters or clearing the domain restriction criteria.
            </p>
            <button
              type="button"
              className="h-8 px-3 mt-1 bg-surface-container-lowest text-primary rounded-xl text-xs font-bold shadow-2xs active:bg-surface-container transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        </section>
      </div>
      {/* ─── END MOBILE LAYOUT ──────────────────────────────────────────── */}

      {/* Mobile Bottom Action Sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex flex-col justify-end md:hidden">
          <div
            onClick={() => setSheetOpen(false)}
            className="fixed inset-0 bg-on-surface/40 backdrop-blur-xs transition-opacity"
          />
          <div className="relative w-full bg-surface-container-lowest rounded-t-2xl shadow-2xl p-4 space-y-3 z-50 animate-in slide-in-from-bottom duration-200">
            <div className="w-10 h-1 bg-surface-container rounded-full mx-auto" />
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-full bg-secondary-fixed flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-on-secondary-fixed-variant text-[18px]">
                  auto_fix_high
                </span>
              </div>
              <div>
                <h3 className="text-xs font-bold text-on-surface">Batch Enrich 24 Leads?</h3>
                <p className="text-[10px] text-on-surface-variant">
                  This action will consume 48 credits and sync validated phone numbers to HubSpot.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="h-9 w-full bg-primary text-on-primary rounded-xl text-xs font-bold flex items-center justify-center gap-1 shadow-2xs active:scale-95 transition-transform"
              >
                <span>Confirm & Deduct 48 Credits</span>
              </button>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="h-8 w-full bg-surface-container-low text-on-surface-variant rounded-xl text-xs font-bold flex items-center justify-center active:bg-surface-container transition-colors"
              >
                <span>Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Modal Dialog Specimen */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 hidden md:flex">
          <div
            onClick={() => setModalOpen(false)}
            className="absolute inset-0 bg-on-surface/50 backdrop-blur-sm"
          />
          <div className="relative bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-lg z-10 overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-outline-variant/20">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-fixed flex items-center justify-center">
                  <span className="material-symbols-outlined text-on-primary-fixed-variant text-[20px]">download</span>
                </div>
                <div>
                  <h3 className="text-base font-bold text-on-surface">Export Contact List</h3>
                  <p className="text-xs text-on-surface-variant">1,240 contacts selected across 3 lists</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">Export Format</label>
                <div className="relative">
                  <select className="w-full h-10 pl-3.5 pr-9 bg-surface-container-low border border-outline-variant text-on-surface rounded-xl text-sm outline-hidden focus:border-primary appearance-none">
                    <option>CSV — Comma Separated Values</option>
                    <option>XLSX — Microsoft Excel</option>
                    <option>JSON — Raw API Format</option>
                  </select>
                  <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">expand_more</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-2">Include Fields</label>
                <div className="grid grid-cols-2 gap-2">
                  {["Email (verified)", "Phone number", "LinkedIn URL", "Company size", "Job title", "Location"].map((field, i) => (
                    <label key={field} className="flex items-center gap-2 cursor-pointer">
                      <div className={`w-4 h-4 rounded border-2 flex items-center justify-center ${i < 4 ? "bg-primary border-primary" : "border-outline-variant"} transition-colors`}>
                        {i < 4 && <span className="material-symbols-outlined text-on-primary text-[12px]">check</span>}
                      </div>
                      <span className="text-sm text-on-surface">{field}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 p-3.5 bg-primary-fixed/60 rounded-xl">
                <span className="material-symbols-outlined text-on-primary-fixed-variant text-[18px]">info</span>
                <p className="text-xs text-on-primary-fixed-variant">
                  Exporting will deduct <strong>248 credits</strong> from your balance (1 credit per enriched contact field).
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2.5 p-6 pt-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 px-5 bg-surface-container text-on-surface rounded-xl text-sm font-bold hover:bg-surface-container-high transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-10 px-5 bg-primary text-on-primary rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm hover:bg-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[17px]">download</span>
                Export 1,240 Contacts
              </button>
            </div>
          </div>
        </div>
      )}

    </DashboardShell>
  );
}
