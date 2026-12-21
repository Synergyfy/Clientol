"use client";

interface KpiMetric {
  id: string;
  label: string;
  value: string;
  sublabel: string;
  delta: string;
  icon: string;
  sourceType: "Platform-measured" | "Compliance-checked" | "Customer-confirmed";
  accentBg: string;
  accentText: string;
}

const PRIMARY_METRICS: KpiMetric[] = [
  {
    id: "discovered",
    label: "Prospects Discovered",
    value: "1,240",
    sublabel: "Matched ICP & signals",
    delta: "+14%",
    icon: "person_search",
    sourceType: "Platform-measured",
    accentBg: "bg-surface-container-low",
    accentText: "text-primary",
  },
  {
    id: "qualified",
    label: "Qualified Prospects",
    value: "418",
    sublabel: "33.7% of discovered",
    delta: "+9%",
    icon: "verified",
    sourceType: "Platform-measured",
    accentBg: "bg-primary-fixed/50",
    accentText: "text-primary",
  },
  {
    id: "eligible",
    label: "Outreach-Eligible",
    value: "312",
    sublabel: "Verified & permitted",
    delta: "74.6%",
    icon: "mark_email_read",
    sourceType: "Compliance-checked",
    accentBg: "bg-surface-container-low",
    accentText: "text-on-surface",
  },
  {
    id: "positive_replies",
    label: "Positive Replies",
    value: "28",
    sublabel: "Interested / meeting intent",
    delta: "+6",
    icon: "thumb_up",
    sourceType: "Platform-measured",
    accentBg: "bg-secondary-fixed/50",
    accentText: "text-secondary",
  },
  {
    id: "opportunities",
    label: "Qualified Opportunities",
    value: "9",
    sublabel: "Human-confirmed pipeline",
    delta: "+3",
    icon: "track_changes",
    sourceType: "Customer-confirmed",
    accentBg: "bg-emerald-50",
    accentText: "text-emerald-700",
  },
];

export default function AcquisitionKpiStrip() {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-outline">
          Acquisition Funnel Overview (Sample Workspace Data)
        </h2>
        <div className="flex items-center gap-3 text-[11px] text-on-surface-variant">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-primary" />
            Platform-measured
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
            Customer-confirmed
          </span>
        </div>
      </div>

      {/* 5-Column Clean White KPI Cards (matching reference layout) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {PRIMARY_METRICS.map((m) => (
          <div
            key={m.id}
            className="p-3.5 sm:p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/25 shadow-2xs flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className={`w-7 h-7 rounded-lg ${m.accentBg} ${m.accentText} flex items-center justify-center shrink-0`}>
                <span className="material-symbols-outlined text-[16px]">{m.icon}</span>
              </div>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant">
                {m.delta}
              </span>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-on-surface-variant truncate">
                {m.label}
              </p>
              <div className="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-0.5">
                {m.value}
              </div>
              <p className="text-[11px] text-outline mt-0.5 truncate">{m.sublabel}</p>
            </div>

            <div className="pt-2 border-t border-outline-variant/15 flex items-center justify-between">
              <span
                className={`text-[10px] font-semibold ${
                  m.sourceType === "Customer-confirmed"
                    ? "text-emerald-700"
                    : "text-on-surface-variant"
                }`}
              >
                {m.sourceType}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
