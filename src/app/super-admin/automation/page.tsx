"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  AUTOMATION_DEFAULTS_STORAGE_KEY,
  DEFAULT_AUTOMATION_DEFAULTS,
  type AutomationDefaults,
} from "@/lib/demo/admin-config";
import { useSessionState } from "@/lib/demo/session-state";

const inputClass =
  "mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs text-[#111827] outline-none focus:border-[#4F46E5]";
const labelClass =
  "text-[10px] font-bold uppercase tracking-wide text-[#64748B]";

export default function AdminAutomationMonitoringPage() {
  const [defaults, setDefaults, hydrated, resetDefaults] = useSessionState(
    AUTOMATION_DEFAULTS_STORAGE_KEY,
    DEFAULT_AUTOMATION_DEFAULTS
  );
  const [toast, setToast] = useState<string | null>(null);

  const patch = <K extends keyof AutomationDefaults>(
    key: K,
    value: AutomationDefaults[K]
  ) => {
    setDefaults((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <AdminShell
      title="AI & Automation Monitoring"
      subtitle="Global automation defaults, approval gates and workflow health (demo)"
    >
      <div className="space-y-5">
        {toast && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-emerald-800">{toast}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
            <div>
              <h2 className="text-sm font-bold text-[#111827]">
                Configure automation defaults
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                These values describe the rules new workspaces start with. They
                are saved in this browser session only.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  hydrated
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {hydrated ? "Autosaved" : "Loading"}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetDefaults();
                  setToast("Automation defaults restored.");
                }}
                className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] text-[11px] font-semibold text-[#475569] cursor-pointer"
              >
                Reset defaults
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Default autonomy mode</label>
              <select
                className={inputClass}
                value={defaults.defaultMode}
                onChange={(event) =>
                  patch("defaultMode", event.target.value as AutomationDefaults["defaultMode"])
                }
              >
                <option value="manual">Manual — nothing runs automatically</option>
                <option value="supervised">Supervised — approve before sending</option>
                <option value="assisted">Assisted — draft and suggest actions</option>
                <option value="autonomous">Autonomous — within configured limits</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Default model</label>
              <select
                className={inputClass}
                value={defaults.defaultModel}
                onChange={(event) => patch("defaultModel", event.target.value)}
              >
                <option value="gpt-4.1-mini">gpt-4.1-mini (balanced)</option>
                <option value="gpt-4.1">gpt-4.1 (higher quality)</option>
                <option value="local-fallback">Local fallback (demo)</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Retry attempts</label>
              <select
                className={inputClass}
                value={defaults.retryAttempts}
                onChange={(event) =>
                  patch("retryAttempts", Number(event.target.value))
                }
              >
                {[0, 1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Daily send cap</label>
              <input
                type="number"
                min={1}
                className={inputClass}
                value={defaults.dailySendCap}
                onChange={(event) =>
                  patch("dailySendCap", Number(event.target.value))
                }
              />
            </div>

            <div>
              <label className={labelClass}>Approval checkpoint every</label>
              <input
                type="number"
                min={1}
                className={inputClass}
                value={defaults.approvalCheckpointEverySends}
                onChange={(event) =>
                  patch(
                    "approvalCheckpointEverySends",
                    Number(event.target.value)
                  )
                }
              />
            </div>

            <div>
              <label className={labelClass}>Monthly cost cap (USD)</label>
              <input
                type="number"
                min={0}
                className={inputClass}
                value={defaults.monthlyCostCapUsd}
                onChange={(event) =>
                  patch("monthlyCostCapUsd", Number(event.target.value))
                }
              />
            </div>

            <div>
              <label className={labelClass}>Pause on bounce rate above (%)</label>
              <input
                type="number"
                min={0}
                step={0.1}
                className={inputClass}
                value={defaults.bouncePauseThresholdPct}
                onChange={(event) =>
                  patch(
                    "bouncePauseThresholdPct",
                    Number(event.target.value)
                  )
                }
              />
            </div>

            <div>
              <label className={labelClass}>Quiet hours start</label>
              <input
                type="time"
                className={inputClass}
                disabled={!defaults.quietHoursEnabled}
                value={defaults.quietHoursStart}
                onChange={(event) =>
                  patch("quietHoursStart", event.target.value)
                }
              />
            </div>

            <div>
              <label className={labelClass}>Quiet hours end</label>
              <input
                type="time"
                className={inputClass}
                disabled={!defaults.quietHoursEnabled}
                value={defaults.quietHoursEnd}
                onChange={(event) => patch("quietHoursEnd", event.target.value)}
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={defaults.requireApprovalBeforeSend}
                onChange={(event) =>
                  patch("requireApprovalBeforeSend", event.target.checked)
                }
                className="mt-0.5 w-4 h-4 accent-[#4F46E5]"
              />
              <span>
                <span className="block text-xs font-bold text-[#111827]">
                  Require human approval
                </span>
                <span className="block text-[11px] text-[#64748B] mt-0.5">
                  No message leaves the workspace before a person approves it.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={defaults.quietHoursEnabled}
                onChange={(event) =>
                  patch("quietHoursEnabled", event.target.checked)
                }
                className="mt-0.5 w-4 h-4 accent-[#4F46E5]"
              />
              <span>
                <span className="block text-xs font-bold text-[#111827]">
                  Enforce quiet hours
                </span>
                <span className="block text-[11px] text-[#64748B] mt-0.5">
                  Pause dispatch during the configured local window.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={defaults.requireSuppressionList}
                onChange={(event) =>
                  patch("requireSuppressionList", event.target.checked)
                }
                className="mt-0.5 w-4 h-4 accent-[#4F46E5]"
              />
              <span>
                <span className="block text-xs font-bold text-[#111827]">
                  Require suppression list
                </span>
                <span className="block text-[11px] text-[#64748B] mt-0.5">
                  Block existing customers and opt-outs before any send.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-4">
            <label className={labelClass}>Admin notes / rollout guidance</label>
            <textarea
              rows={3}
              className={inputClass}
              value={defaults.notes}
              onChange={(event) => patch("notes", event.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Workflow Runs (30d)", value: "11,450", sub: "Supervised + Assisted" },
            { label: "Failed Jobs (24h)", value: "19", sub: "0.16% failure rate (demo)" },
            { label: "AI Cost Est. (30d)", value: "$642", sub: "Personalisation & planning" },
            { label: "Primary Model Status", value: "Online", sub: "Fallback ready (demo)" },
          ].map((metric) => (
            <div
              key={metric.label}
              className="rounded-2xl border border-[#E5E7EB] bg-white p-4"
            >
              <p className="text-[11px] font-semibold text-[#64748B] uppercase">
                {metric.label}
              </p>
              <p className="text-2xl font-bold text-[#111827] mt-1">
                {metric.value}
              </p>
              <p className="text-xs text-[#64748B] mt-0.5">{metric.sub}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 text-xs space-y-2">
          <h2 className="text-sm font-bold text-[#111827]">
            Recent Failed / Blocked Executions (Simulated)
          </h2>
          <div className="divide-y divide-[#E5E7EB]">
            <div className="py-2.5 flex justify-between">
              <span>ws-adm-03 · Checkpoint paused awaiting human approval</span>
              <span className="text-[#D97706] font-semibold">Needs Review</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>ws-adm-09 · Connector rate-limit retry scheduled</span>
              <span className="text-[#DC2626] font-semibold">Retry Queued</span>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
