"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";

export default function AdminPlatformSettingsPage() {
  const [trialDays, setTrialDays] = useState("14");
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <AdminShell
      title="Platform Settings"
      subtitle="Global Configuration, Supported Currencies & Feature Policies (Demo)"
    >
      <div className="max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="font-semibold text-[#111827]">
            Default Trial Duration (Days)
            <input
              value={trialDays}
              onChange={(e) => setTrialDays(e.target.value)}
              className="mt-1 w-full h-9 rounded-xl border border-[#E5E7EB] px-3 font-normal"
            />
          </label>
          <label className="font-semibold text-[#111827]">
            Default Billing Currency
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
              className="mt-1 w-full h-9 rounded-xl border border-[#E5E7EB] px-3 font-normal"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </label>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] p-3 text-[#64748B]">
          Supported markets: United Kingdom, European Union, United States, Canada. Global demo mode is active.
        </div>
        <button
          type="button"
          onClick={() => setSavedNotice(true)}
          className="px-4 py-2 rounded-xl bg-[#4F46E5] text-white font-semibold cursor-pointer"
        >
          Save Demo Settings
        </button>
        {savedNotice && (
          <p className="text-[#16A34A] font-medium">
            Demo settings updated locally (not persisted to production).
          </p>
        )}
      </div>
    </AdminShell>
  );
}
