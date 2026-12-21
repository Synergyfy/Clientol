"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import {
  ADMIN_ANNOUNCEMENTS,
  type AdminAnnouncement,
} from "@/lib/demo/admin-data";

export default function AdminAnnouncementsPage() {
  const [items, setItems] = useState<AdminAnnouncement[]>(ADMIN_ANNOUNCEMENTS);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setItems((prev) => [
      {
        id: `ann-${Date.now()}`,
        title: title.trim(),
        body: body.trim(),
        audience: "All Customers",
        status: "published",
        publishedAt: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
    setTitle("");
    setBody("");
  };

  return (
    <AdminShell
      title="Announcements & Notifications"
      subtitle="Publish Platform Notices & Service Updates (Demo)"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-3"
        >
          <h2 className="text-sm font-bold text-[#111827]">
            Create Demo Announcement
          </h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement title"
            className="w-full h-9 rounded-xl border border-[#E5E7EB] px-3 text-xs"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            placeholder="Notice details..."
            className="w-full rounded-xl border border-[#E5E7EB] p-3 text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#4F46E5] text-white text-xs font-semibold cursor-pointer"
          >
            Publish Demo Notice
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#111827]">
                  {item.title}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                    item.status === "published"
                      ? "bg-emerald-50 text-[#16A34A]"
                      : "bg-slate-100 text-[#64748B]"
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <p className="text-xs text-[#64748B]">{item.body}</p>
              <p className="text-[11px] text-slate-400">
                Audience: {item.audience} ·{" "}
                {item.publishedAt ? `Published ${item.publishedAt}` : "Draft"}
              </p>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
