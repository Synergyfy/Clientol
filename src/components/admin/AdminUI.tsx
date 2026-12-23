"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import type { SeriesPoint } from "@/lib/demo/platform-admin-metrics";

const FALLBACK_NOW = new Date("2026-12-22T12:00:00.000Z");
let clientNowMs: number | null = null;

function subscribeClientNow(onStoreChange: () => void): () => void {
  const timer = window.setTimeout(onStoreChange, 0);
  return () => window.clearTimeout(timer);
}

function getClientNow(): number {
  if (clientNowMs === null) clientNowMs = Date.now();
  return clientNowMs;
}

function getServerNow(): number {
  return FALLBACK_NOW.getTime();
}

/** Stable client timestamp for demo date filters without impure render calls. */
export function useAdminClientNow(): number {
  return useSyncExternalStore(
    subscribeClientNow,
    getClientNow,
    getServerNow
  );
}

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
    return { x, y, point, index };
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
        {coordinates.map(({ x, y, point, index }) =>
          point.href ? (
            <a
              key={`${point.label}-${index}`}
              href={point.href}
              aria-label={`${point.label}: ${point.value} — open related records`}
            >
              <circle
                cx={x}
                cy={y}
                r="6"
                fill="transparent"
                className="cursor-pointer"
              >
                <title>{`${point.label}: ${point.value.toLocaleString("en-US")}`}</title>
              </circle>
              <circle
                cx={x}
                cy={y}
                r="3"
                fill={accent}
                className="cursor-pointer"
              />
            </a>
          ) : (
            <circle key={`${point.label}-${index}`} cx={x} cy={y} r="3" fill={accent}>
              <title>{`${point.label}: ${point.value.toLocaleString("en-US")}`}</title>
            </circle>
          )
        )}
        {coordinates.map(({ x, point }, index) =>
          index % Math.max(1, Math.ceil(coordinates.length / 6)) === 0 ? (
            <text
              key={`label-${point.label}-${index}`}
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

export const adminFormatDate = (iso: string | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Not available";

export const adminFormatDateTime = (iso: string | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Not available";

export const adminFormatMoney = (amount: number, currency = "USD"): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);

export const adminFormatStatus = (status: string): string =>
  status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());

export function AdminMetricCard({
  label,
  value,
  filterHref,
  tone = "indigo",
  hint,
  title,
}: {
  label: string;
  value: string | number;
  filterHref?: string;
  tone?: "green" | "amber" | "red" | "indigo" | "slate";
  hint?: string;
  title?: string;
}) {
  const dot = {
    green: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-red-500",
    indigo: "bg-indigo-500",
    slate: "bg-slate-400",
  }[tone];
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase text-[#64748B]">{label}</p>
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      </div>
      <p className="mt-2 text-xl font-bold text-[#111827]">{value}</p>
      {hint ? <p className="mt-0.5 text-[10px] text-[#94A3B8]">{hint}</p> : null}
    </>
  );
  const className =
    "rounded-xl border border-[#E5E7EB] bg-white p-3 text-left transition-colors hover:border-[#4F46E5]/40";
  return filterHref ? (
    <a href={filterHref} title={title} className={className}>
      {body}
    </a>
  ) : (
    <div title={title} className={className}>
      {body}
    </div>
  );
}

export function AdminDetailRow({
  label,
  value,
  unavailable = "Not available in demo data",
}: {
  label: string;
  value: ReactNode;
  unavailable?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] py-2 last:border-0">
      <span className="text-[11px] font-medium text-[#64748B]">{label}</span>
      <span className="max-w-[62%] text-right text-[11px] font-semibold text-[#111827]">
        {value === null || value === undefined || value === "" ? unavailable : value}
      </span>
    </div>
  );
}

export function AdminSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AdminActionButton({
  children,
  onClick,
  tone = "default",
  title,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  tone?: "default" | "primary" | "danger" | "success";
  title?: string;
  disabled?: boolean;
}) {
  const tones = {
    default:
      "border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5]",
    primary: "border-[#4F46E5] bg-[#4F46E5] text-white hover:bg-[#4338CA]",
    danger: "border-red-200 text-[#B91C1C] hover:bg-red-50",
    success: "border-emerald-200 text-[#15803D] hover:bg-emerald-50",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`rounded border px-1.5 py-1 text-[10px] font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${tones}`}
    >
      {children}
    </button>
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  onClear,
}: {
  icon: string;
  title: string;
  description: string;
  onClear?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <span className="material-symbols-outlined text-3xl text-[#94A3B8]">
        {icon}
      </span>
      <p className="text-sm font-bold text-[#111827]">{title}</p>
      <p className="text-[11px] text-[#64748B]">{description}</p>
      {onClear ? (
        <button
          type="button"
          onClick={onClear}
          className="mt-1 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
        >
          Clear filters
        </button>
      ) : null}
    </div>
  );
}

export function AdminPagination({
  page,
  pageCount,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[11px] text-[#64748B]">
        Showing {total ? (page - 1) * pageSize + 1 : 0}–
        {Math.min(page * pageSize, total)} of {total} records
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
        >
          Previous
        </button>
        <p className="text-[11px] font-semibold text-[#475569]">
          Page {page} of {pageCount}
        </p>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[11px] font-bold text-[#475569] disabled:opacity-40 cursor-pointer"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function AdminDrawer({
  title,
  subtitle,
  onClose,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[70]">
      <button
        type="button"
        aria-label="Close detail drawer"
        onClick={onClose}
        className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px] cursor-default"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute right-0 top-0 flex h-full w-full max-w-2xl flex-col border-l border-[#E5E7EB] bg-[#F8FAFC] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#111827]">{title}</h2>
            <p className="truncate text-[11px] text-[#64748B]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
        {actions ? (
          <div className="flex flex-wrap gap-1.5 border-b border-[#E5E7EB] bg-white px-5 py-2.5">
            {actions}
          </div>
        ) : null}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  );
}
