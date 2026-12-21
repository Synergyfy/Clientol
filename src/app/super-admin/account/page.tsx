"use client";

import AdminShell from "@/components/admin/AdminShell";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";

export default function AdminAccountPage() {
  const { demoAccount } = useWorkspace();
  return (
    <AdminShell
      title="Admin Account & Access"
      subtitle="Internal Administrator Profile, Session & Authorisation Info"
    >
      <div className="max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-6 space-y-4 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-tertiary text-white flex items-center justify-center font-bold text-sm">
            {demoAccount?.initials ?? "EV"}
          </div>
          <div>
            <p className="text-sm font-bold text-[#111827]">
              {demoAccount?.displayName ?? "Elena Vance"}
            </p>
            <p className="text-[#64748B]">
              {demoAccount?.email ?? "elena.vance@clientol.io"} · Platform Administrator
            </p>
          </div>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] p-4 space-y-1.5 text-[#64748B]">
          <p className="font-semibold text-[#111827]">
            Production Authorisation Requirement
          </p>
          <p>
            In production, internal administrator sessions must be verified server-side via trusted Clerk metadata/claims and backend RBAC before serving any `/super-admin/*` data.
          </p>
        </div>
      </div>
    </AdminShell>
  );
}
