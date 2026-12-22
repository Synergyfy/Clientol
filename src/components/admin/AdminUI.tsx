"use client";

import type { ReactNode } from "react";

import type { SeriesPoint } from "@/lib/demo/platform-admin-metrics";

export const adminInputClass =
  "w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs text-[#111827] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10";

export const adminSelectClass = `${adminInputClass} cursor-pointer`;

export function AdminStatusPill({
  children,
  tone = "slate",
}: {
  children: ReactNode;
  tone?: "green" | "amber" | "red" | "indigo" | "slate";
}) {
  const tones = {
    green: "bg-emerald-50 text-[#15803D]",
    amber: "bg-amber-50 text-[#B45309]",
    red: "bg-red-50 text-[#B91C1C]",
    indigo: "bg-indigo-50 text-[#4338CA]",
    slate: "bg-slate-100 text-[#475569]",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function AdminToast({
  message,
  tone = "success",
  onDismiss,
}: {
  message: string;
  tone?: "success" | "error";
  onDismiss: () => void;
}) {
  const styles =
    tone === "error"
      ? "border-red-200 bg-red-50 text-[#B91C1C]"
      : "border-emerald-200 bg-emerald-50 text-[#15803D]";
  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold ${styles}`}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold hover:bg-white/60 cursor-pointer"
      >
        Dismiss
      </button>
    </div>
  );
}

export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = "primary",
  confirmDisabled = false,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  confirmDisabled?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  const confirmStyle =
    tone === "danger"
      ? "bg-red-600 hover:bg-red-700 text-white"
      : "bg-[#4F46E5] hover:bg-[#4338CA] text-white";
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onCancel}
        className="absolute inset-0 bg-[#0F172A]/45 backdrop-blur-[2px] cursor-default"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xl"
      >
        <h2 className="text-sm font-bold text-[#111827]">{title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">{description}</p>
        {children ? <div className="mt-4 space-y-3">{children}</div> : null}
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            className={`rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${confirmStyle}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminLineChart({
  points,
  label,
  accent = "#4F46E5",
  height = 132,
}: {
  points: SeriesPoint[];
  label: string;
  accent?: string;
  height?: number;
}) {
  const width = 480;
  const padding = 24;
  const values = points.map((point) => point.value);
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const stepX = points.length > 1 ? (width - padding * 2) / (points.length - 1) : 0;
  const coordinates = points.map((point, index) => {
    const x = padding + stepX * index;
    const y = height - padding - ((point.value - min) / span) * (height - padding * 2);
    return { x, y, point };
  });
  const line = coordinates.map(({ x, y }) => `${x},${y}`).join(" ");
  const area = `${padding},${height - padding} ${line} ${
    padding + stepX * Math.max(0, points.length - 1)
  },${height - padding}`;

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${label}: ${points
          .map((point) => `${point.label} ${point.value}`)
          .join(", ")}`}
      >
        <defs>
          <linearGradient id={`chart-fill-${label.replace(/\W/g, "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.22" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padding}
          x2={width - padding}
          y1={height - padding}
          y2={height - padding}
          stroke="#E5E7EB"
          strokeWidth="1"
        />
        <polygon
          points={area}
          fill={`url(#chart-fill-${label.replace(/\W/g, "")})`}
        />
        {coordinates.length > 1 ? (
          <polyline
            points={line}
            fill="none"
            stroke={accent}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {coordinates.map(({ x, y, point }) => (
          <circle key={point.label} cx={x} cy={y} r="3" fill={accent} />
        ))}
        {coordinates.map(({ x, point }, index) =>
          index % Math.max(1, Math.ceil(coordinates.length / 6)) === 0 ? (
            <text
              key={`label-${point.label}`}
              x={x}
              y={height - 6}
              textAnchor="middle"
              className="fill-[#94A3B8]"
              fontSize="9"
            >
              {point.label}
            </text>
          ) : null
        )}
      </svg>
    </div>
  );
}

export function AdminBarList({
  items,
}: {
  items: { label: string; value: number; display: string }[];
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-[#475569]">{item.label}</span>
            <span className="font-bold text-[#111827]">{item.display}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className="h-full rounded-full bg-[#4F46E5]"
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
