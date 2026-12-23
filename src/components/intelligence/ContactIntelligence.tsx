"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import DashboardShell from "@/components/dashboard/DashboardShell";
import ContactDirectory from "@/components/intelligence/ContactDirectory";
import ProspectReview from "@/components/intelligence/ProspectReview";

type IntelligenceTab = "review" | "contacts";

export default function ContactIntelligence() {
  const searchParams = useSearchParams();
  const sourceRecordId = searchParams.get("source_record_id");
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<IntelligenceTab>(
    requestedTab === "contacts" ? "contacts" : "review"
  );

  useEffect(() => {
    if (sourceRecordId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveTab("review");
    }
  }, [sourceRecordId]);

  return (
    <DashboardShell
      title="Prospect Review"
      subtitle="Review prospect intelligence and manage saved contacts"
    >
      <div className="space-y-4 pb-4">
        <div className="flex flex-wrap gap-2 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-2">
          <button
            type="button"
            onClick={() => setActiveTab("review")}
            aria-pressed={activeTab === "review"}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors sm:flex-none ${
              activeTab === "review"
                ? "bg-primary text-on-primary"
                : "border border-outline-variant/25 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">
              travel_explore
            </span>
            Review prospect
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("contacts")}
            aria-pressed={activeTab === "contacts"}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors sm:flex-none ${
              activeTab === "contacts"
                ? "bg-primary text-on-primary"
                : "border border-outline-variant/25 bg-surface-container-low text-on-surface-variant hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">
              contacts
            </span>
            Saved contacts
          </button>
        </div>

        {activeTab === "review" ? <ProspectReview /> : <ContactDirectory />}
      </div>
    </DashboardShell>
  );
}
