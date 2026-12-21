"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  ADMIN_SUBSCRIPTIONS,
  type AdminSubscriptionRecord,
} from "@/lib/demo/admin-data";
import {
  DEFAULT_PLANS,
  PLANS_STORAGE_KEY,
  SUBSCRIPTIONS_STORAGE_KEY,
  type DemoPlan,
} from "@/lib/demo/admin-config";
import { useSessionState } from "@/lib/demo/session-state";

type EditableSubscription = Omit<AdminSubscriptionRecord, "plan"> & {
  plan: string;
};

interface PlanDraft {
  id: string;
  name: string;
  priceUsd: number | string;
  creditsPerMonth: number | string;
  description: string;
  status: DemoPlan["status"];
  featuresText: string;
}

function toDraft(plan: DemoPlan): PlanDraft {
  return {
    id: plan.id,
    name: plan.name,
    priceUsd: plan.priceUsd,
    creditsPerMonth: plan.creditsPerMonth,
    description: plan.description,
    status: plan.status,
    featuresText: plan.features.join(", "),
  };
}

const inputClass =
  "mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs text-[#111827] outline-none focus:border-[#4F46E5]";
const selectClass =
  "rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-semibold text-[#111827] outline-none focus:border-[#4F46E5]";

export default function AdminSubscriptionsPage() {
  const [plans, setPlans, plansHydrated] = useSessionState<DemoPlan[]>(
    PLANS_STORAGE_KEY,
    DEFAULT_PLANS
  );
  const [subs, setSubs, subsHydrated] = useSessionState<EditableSubscription[]>(
    SUBSCRIPTIONS_STORAGE_KEY,
    ADMIN_SUBSCRIPTIONS
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const hydrated = plansHydrated && subsHydrated;

  const showToast = (message: string) => setToast(message);

  const startNewPlan = () => {
    const next: PlanDraft = {
      id: `plan-${Date.now().toString(36)}`,
      name: "",
      priceUsd: 0,
      creditsPerMonth: 0,
      description: "",
      status: "draft",
      featuresText: "",
    };
    setDraft(next);
    setEditingId(next.id);
  };

  const startEdit = (plan: DemoPlan) => {
    setDraft(toDraft(plan));
    setEditingId(plan.id);
  };

  const savePlan = () => {
    if (!draft) return;
    const previous = plans.find((plan) => plan.id === draft.id);
    const saved: DemoPlan = {
      id: draft.id,
      name: draft.name.trim() || "Untitled plan",
      priceUsd: Number(draft.priceUsd) || 0,
      creditsPerMonth: Number(draft.creditsPerMonth) || 0,
      description: draft.description.trim(),
      status: draft.status,
      features: draft.featuresText
        .split(",")
        .map((feature) => feature.trim())
        .filter(Boolean),
    };

    setPlans((prev) =>
      prev.some((plan) => plan.id === saved.id)
        ? prev.map((plan) => (plan.id === saved.id ? saved : plan))
        : [...prev, saved]
    );

    if (previous && previous.name !== saved.name) {
      setSubs((prev) =>
        prev.map((sub) =>
          sub.plan === previous.name ? { ...sub, plan: saved.name } : sub
        )
      );
    }

    setEditingId(null);
    setDraft(null);
    showToast(`${saved.name} saved for this demo session.`);
  };

  const archivePlan = (plan: DemoPlan) => {
    setPlans((prev) =>
      prev.map((item) =>
        item.id === plan.id ? { ...item, status: "archived" } : item
      )
    );
    showToast(`${plan.name} archived. Existing assignments are unchanged.`);
  };

  const updateSubscription = (
    id: string,
    patch: Partial<EditableSubscription>
  ) => {
    setSubs((prev) =>
      prev.map((sub) => (sub.id === id ? { ...sub, ...patch } : sub))
    );
  };

  const toggleStatus = (sub: EditableSubscription) => {
    updateSubscription(sub.id, {
      status: sub.status === "cancelled" ? "active" : "cancelled",
    });
  };

  const availablePlans = plans.filter((plan) => plan.status !== "archived");

  return (
    <AdminShell
      title="Subscription & Billing Management"
      subtitle="Plan builder, workspace assignments and billing controls (demo)"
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

        <div className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#64748B]">
            {hydrated
              ? "Changes are stored in this browser session only. No billing provider is contacted."
              : "Loading saved demo configuration…"}
          </p>
          <button
            type="button"
            onClick={startNewPlan}
            className="px-3 py-1.5 rounded-lg bg-[#4F46E5] text-white text-[11px] font-bold hover:bg-[#4338CA] cursor-pointer"
          >
            + Add plan
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {plans.map((plan) => {
            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-4 flex flex-col"
              >
                {draft && editingId === plan.id ? (
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">
                        Plan name
                      </label>
                      <input
                        className={inputClass}
                        value={draft.name}
                        onChange={(event) =>
                          setDraft({ ...draft, name: event.target.value })
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#64748B]">
                          Price / month
                        </label>
                        <input
                          type="number"
                          min={0}
                          className={inputClass}
                          value={draft.priceUsd}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              priceUsd: event.target.value,
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-[#64748B]">
                          Credits
                        </label>
                        <input
                          type="number"
                          min={0}
                          className={inputClass}
                          value={draft.creditsPerMonth}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              creditsPerMonth: event.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">
                        Description
                      </label>
                      <textarea
                        rows={2}
                        className={inputClass}
                        value={draft.description}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            description: event.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">
                        Features (comma separated)
                      </label>
                      <textarea
                        rows={2}
                        className={inputClass}
                        value={draft.featuresText}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            featuresText: event.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#64748B]">
                        Status
                      </label>
                      <select
                        className={inputClass}
                        value={draft.status}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            status: event.target.value as DemoPlan["status"],
                          })
                        }
                      >
                        <option value="draft">Draft</option>
                        <option value="active">Active</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={savePlan}
                        className="px-3 py-1.5 rounded-lg bg-[#4F46E5] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Save plan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setDraft(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-[11px] font-semibold text-[#475569] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#111827]">
                          {plan.name}
                        </p>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            plan.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : plan.status === "draft"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {plan.status}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEdit(plan)}
                        className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] text-[11px] font-bold text-[#4F46E5] hover:bg-[#EEF2FF] cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                    <p className="text-xl font-bold text-[#4F46E5] mt-3">
                      ${plan.priceUsd}
                      <span className="text-xs font-medium text-[#64748B]">
                        /mo
                      </span>
                    </p>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {plan.creditsPerMonth.toLocaleString()} credits/mo
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-2 leading-snug flex-1">
                      {plan.description || "No description yet."}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {plan.features.map((feature) => (
                        <span
                          key={feature}
                          className="px-2 py-0.5 rounded bg-[#F8FAFC] border border-[#E5E7EB] text-[10px] text-[#475569]"
                        >
                          {feature}
                        </span>
                      ))}
                    </div>
                    {plan.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => archivePlan(plan)}
                        className="self-start mt-3 text-[10px] font-semibold text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                      >
                        Archive plan
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111827]">
                Workspace subscriptions
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Change a workspace&apos;s plan or billing status directly here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPlans(DEFAULT_PLANS);
                setSubs(ADMIN_SUBSCRIPTIONS);
                showToast("Subscription demo data reset.");
              }}
              className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] text-[11px] font-semibold text-[#475569] cursor-pointer"
            >
              Reset demo data
            </button>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B] uppercase">
                <th className="py-3 px-4">Workspace</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">MRR</th>
                <th className="py-3 px-4">Next Renewal</th>
                <th className="py-3 px-4">Last Payment</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Demo Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {subs.map((sub) => (
                <tr key={sub.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold">
                    {sub.workspaceName}
                  </td>
                  <td className="py-3 px-4">
                    <select
                      className={selectClass}
                      value={sub.plan}
                      onChange={(event) =>
                        updateSubscription(sub.id, {
                          plan: event.target.value,
                        })
                      }
                    >
                      {!availablePlans.some((plan) => plan.name === sub.plan) && (
                        <option value={sub.plan}>{sub.plan}</option>
                      )}
                      {availablePlans.map((plan) => (
                        <option key={plan.id} value={plan.name}>
                          {plan.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4">${sub.mrrUsd}</td>
                  <td className="py-3 px-4 text-[#64748B]">
                    {sub.nextRenewal}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        sub.lastPaymentStatus === "paid"
                          ? "bg-emerald-50 text-[#16A34A]"
                          : "bg-red-50 text-[#DC2626]"
                      }`}
                    >
                      {sub.lastPaymentStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      className={selectClass}
                      value={sub.status}
                      onChange={(event) =>
                        updateSubscription(sub.id, {
                          status: event.target.value as EditableSubscription["status"],
                        })
                      }
                    >
                      <option value="active">active</option>
                      <option value="past_due">past_due</option>
                      <option value="cancelled">cancelled</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleStatus(sub)}
                      className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                    >
                      {sub.status === "cancelled" ? "Restore" : "Cancel"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
