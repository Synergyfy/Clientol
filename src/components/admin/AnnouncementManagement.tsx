"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import AdminShell from "@/components/admin/AdminShell";
import {
  AdminActionButton,
  AdminConfirmDialog,
  AdminDetailRow,
  AdminDrawer,
  AdminEmptyState,
  AdminMetricCard,
  AdminPagination,
  AdminSection,
  AdminStatusPill,
  AdminToast,
  adminFormatDateTime,
  adminFormatStatus,
  adminInputClass,
  adminSelectClass,
  useAdminClientNow,
} from "@/components/admin/AdminUI";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { refreshDemoStore, useDemoStore } from "@/lib/demo/demo-api";
import {
  PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS,
  PLATFORM_ANNOUNCEMENT_CATEGORIES,
  PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS,
  PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS,
  PLATFORM_ANNOUNCEMENT_STATUS_LABELS,
  type PlatformAnnouncement,
  type PlatformAnnouncementAudienceType,
  type PlatformAnnouncementCategory,
  type PlatformAnnouncementChannel,
  type PlatformAnnouncementStatus,
} from "@/lib/demo/platform-a6-data";
import {
  announcementOperations,
  type AnnouncementInput,
} from "@/lib/demo/platform-a6-operations";
import {
  computeAnnouncementSummary,
  getAnnouncementAudienceUsers,
  getAnnouncementAuditEntries,
  getAnnouncementReadStats,
} from "@/lib/demo/platform-announcements";
import {
  ANALYTICS_RANGE_OPTIONS,
  getAnalyticsRange,
  type AnalyticsRangeKey,
} from "@/lib/demo/platform-analytics";
import {
  PLATFORM_PLAN_CATALOG,
  type PlatformPlanName,
} from "@/lib/demo/platform-admin-data";

const PAGE_SIZE = 6;
const PLAN_NAMES = PLATFORM_PLAN_CATALOG.map((plan) => plan.name);
const SORT_OPTIONS = [
  { value: "created_desc", label: "Created (newest)" },
  { value: "created_asc", label: "Created (oldest)" },
  { value: "published_desc", label: "Published (newest)" },
  { value: "published_asc", label: "Published (oldest)" },
  { value: "title_asc", label: "Title A–Z" },
  { value: "title_desc", label: "Title Z–A" },
];

type DrawerTab = "overview" | "activity" | "notes";
type ConfirmMode =
  | "publish"
  | "archive"
  | "schedule"
  | "cancel_schedule"
  | "composer_publish"
  | null;

interface AnnouncementFormState {
  title: string;
  summary: string;
  message: string;
  category: PlatformAnnouncementCategory;
  audienceType: PlatformAnnouncementAudienceType;
  channel: PlatformAnnouncementChannel;
  targetPlan: PlatformPlanName | null;
  targetUserIds: string[];
  targetWorkspaceIds: string[];
  scheduledAt: string;
}

const emptyForm: AnnouncementFormState = {
  title: "",
  summary: "",
  message: "",
  category: "product_updates",
  audienceType: "all_platform_users",
  channel: "in_app",
  targetPlan: null,
  targetUserIds: [],
  targetWorkspaceIds: [],
  scheduledAt: "",
};

const statusTone = (status: PlatformAnnouncementStatus) =>
  status === "published"
    ? "green"
    : status === "scheduled"
      ? "amber"
      : status === "archived"
        ? "slate"
        : "indigo";

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function toDateTimeLocal(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDateTimeLocal(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function audienceSummary(
  state: ReturnType<typeof useDemoStore>,
  announcement: Pick<
    PlatformAnnouncement,
    | "audienceType"
    | "targetPlan"
    | "targetUserIds"
    | "targetWorkspaceIds"
  >
): string {
  if (announcement.audienceType === "all_platform_users") {
    return "All Platform Users";
  }
  if (announcement.audienceType === "selected_users") {
    const count = announcement.targetUserIds.length;
    return `Selected Platform Users (${count} selected)`;
  }
  if (announcement.audienceType === "selected_workspaces") {
    const count = announcement.targetWorkspaceIds.length;
    return `Selected Workspaces (${count} selected)`;
  }
  return `Subscription Plan: ${announcement.targetPlan ?? "Not selected"}`;
}

function formToInput(form: AnnouncementFormState): AnnouncementInput {
  return {
    title: form.title,
    summary: form.summary,
    message: form.message,
    category: form.category,
    audienceType: form.audienceType,
    targetUserIds: form.targetUserIds,
    targetWorkspaceIds: form.targetWorkspaceIds,
    targetPlan: form.targetPlan,
    channel: form.channel,
  };
}

export default function AnnouncementManagement() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const announcements = store.platformAdmin.announcements;
  const platformUsers = useMemo(
    () =>
      store.platformAdmin.users.filter(
        (user) => user.accountType === "Platform User"
      ),
    [store.platformAdmin.users]
  );

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [dialogDate, setDialogDate] = useState("");
  const [dialogNote, setDialogNote] = useState("");
  const [internalNote, setInternalNote] = useState("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AnnouncementFormState>(emptyForm);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [workspaceSearch, setWorkspaceSearch] = useState("");

  const rawRange = searchParams.get("range") ?? "30d";
  const rangeKey: AnalyticsRangeKey = ANALYTICS_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as AnalyticsRangeKey)
    : "30d";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getAnalyticsRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );

  const search = searchParams.get("search") ?? "";
  const categoryFilter = searchParams.get("category") ?? "all";
  const statusFilter = searchParams.get("status") ?? "all";
  const audienceFilter = searchParams.get("audience") ?? "all";
  const creatorFilter = searchParams.get("creator") ?? "all";
  const sort = searchParams.get("sort") ?? "created_desc";
  const selectedAnnouncementId = searchParams.get("announcement");
  const selectedAnnouncement = announcements.find(
    (item) => item.id === selectedAnnouncementId
  );

  const updateParams = (
    changes: Record<string, string | null>,
    resetPage = true
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === "" || value === "all") params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) params.delete("page");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openAnnouncement = (
    announcementId: string,
    tab: DrawerTab = "overview"
  ) => {
    const target = announcements.find((item) => item.id === announcementId);
    if (!target) return;
    setDrawerTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setInternalNote("");
    updateParams({ announcement: announcementId }, false);
  };

  const closeDrawer = () => {
    setDrawerTab("overview");
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ announcement: null }, false);
  };

  const openComposer = (announcement?: PlatformAnnouncement) => {
    if (announcement) {
      if (announcement.status !== "draft") {
        setToast("Only draft announcements can be edited. Use Duplicate to create a new draft.");
        return;
      }
      setEditingId(announcement.id);
      setForm({
        title: announcement.title,
        summary: announcement.summary,
        message: announcement.message,
        category: announcement.category,
        audienceType: announcement.audienceType,
        channel: announcement.channel,
        targetPlan: announcement.targetPlan,
        targetUserIds: [...announcement.targetUserIds],
        targetWorkspaceIds: [...announcement.targetWorkspaceIds],
        scheduledAt: toDateTimeLocal(announcement.scheduledAt),
      });
    } else {
      setEditingId(null);
      const defaultChannel =
        store.platformAdmin.settings?.notifications?.defaultAnnouncementChannel ??
        "in_app";
      setForm({ ...emptyForm, channel: defaultChannel });
    }
    setComposerError(null);
    setErrorMessage(null);
    setCustomerSearch("");
    setWorkspaceSearch("");
    setComposerOpen(true);
  };

  const closeComposer = () => {
    setComposerOpen(false);
    setEditingId(null);
    setComposerError(null);
    setConfirmMode(null);
  };

  const rangeAnnouncements = useMemo(
    () =>
      announcements.filter((announcement) => {
        const created = new Date(announcement.createdAt).getTime();
        return (
          created >= range.from.getTime() && created <= range.to.getTime()
        );
      }),
    [announcements, range]
  );

  const summary = useMemo(
    () => computeAnnouncementSummary(store, range),
    [range, store]
  );

  const creators = useMemo(
    () =>
      [...new Set(announcements.map((item) => item.createdByEmail))].map(
        (email) => ({
          value: email,
          label:
            announcements.find((item) => item.createdByEmail === email)
              ?.createdBy ?? email,
        })
      ),
    [announcements]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = rangeAnnouncements.filter((announcement) => {
      if (q) {
        const matches =
          announcement.title.toLowerCase().includes(q) ||
          announcement.id.toLowerCase().includes(q) ||
          announcement.summary.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (categoryFilter !== "all" && announcement.category !== categoryFilter)
        return false;
      if (statusFilter !== "all" && announcement.status !== statusFilter)
        return false;
      if (
        audienceFilter !== "all" &&
        announcement.audienceType !== audienceFilter
      )
        return false;
      if (
        creatorFilter !== "all" &&
        announcement.createdByEmail !== creatorFilter
      )
        return false;
      return true;
    });

    result.sort((a, b) => {
      if (sort === "created_asc")
        return a.createdAt.localeCompare(b.createdAt);
      if (sort === "published_desc")
        return (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
      if (sort === "published_asc")
        return (a.publishedAt ?? "9999").localeCompare(
          b.publishedAt ?? "9999"
        );
      if (sort === "title_asc") return a.title.localeCompare(b.title);
      if (sort === "title_desc") return b.title.localeCompare(a.title);
      return b.createdAt.localeCompare(a.createdAt);
    });
    return result;
  }, [
    audienceFilter,
    categoryFilter,
    creatorFilter,
    rangeAnnouncements,
    search,
    sort,
    statusFilter,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const page = Math.min(
    Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1),
    pageCount
  );
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const draftAudienceUsers = useMemo(() => {
    if (form.audienceType === "all_platform_users") return platformUsers;
    if (form.audienceType === "selected_users") {
      const ids = new Set(form.targetUserIds);
      return platformUsers.filter((user) => ids.has(user.id));
    }
    if (form.audienceType === "selected_workspaces") {
      const ids = new Set(form.targetWorkspaceIds);
      return platformUsers.filter((user) => ids.has(user.workspaceId));
    }
    if (form.audienceType === "subscription_plan") {
      return form.targetPlan
        ? platformUsers.filter(
            (user) => user.subscriptionPlan === form.targetPlan
          )
        : [];
    }
    return [];
  }, [form, platformUsers]);

  const composerAudienceUsers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return platformUsers;
    return platformUsers.filter(
      (user) =>
        user.name.toLowerCase().includes(q) ||
        user.email.toLowerCase().includes(q) ||
        user.business.name.toLowerCase().includes(q) ||
        user.workspaceId.toLowerCase().includes(q) ||
        user.subscriptionPlan.toLowerCase().includes(q)
    );
  }, [customerSearch, platformUsers]);

  const workspaceChoices = useMemo(() => {
    const map = new Map<
      string,
      { workspaceId: string; workspaceName: string; owner: string; plan: string }
    >();
    platformUsers.forEach((user) => {
      if (!map.has(user.workspaceId)) {
        map.set(user.workspaceId, {
          workspaceId: user.workspaceId,
          workspaceName: user.business.name,
          owner: user.name,
          plan: user.subscriptionPlan,
        });
      }
    });
    const q = workspaceSearch.trim().toLowerCase();
    return [...map.values()].filter(
      (workspace) =>
        !q ||
        workspace.workspaceName.toLowerCase().includes(q) ||
        workspace.workspaceId.toLowerCase().includes(q) ||
        workspace.owner.toLowerCase().includes(q) ||
        workspace.plan.toLowerCase().includes(q)
    );
  }, [platformUsers, workspaceSearch]);

  const handleHeaderExport = () => {
    const rows: string[][] = [
      [
        "Announcement ID",
        "Title",
        "Summary",
        "Message",
        "Category",
        "Audience",
        "Status",
        "Created By",
        "Created By Email",
        "Created",
        "Published",
        "Scheduled",
        "Archived",
        "Channel",
        "Targeted Users",
        "In-App Notifications Created",
        "Read Notifications",
        "Unread Notifications",
        "Failed Deliveries",
      ],
      ...filtered.map((announcement) => {
        const stats = getAnnouncementReadStats(store, announcement);
        const targetCount = getAnnouncementAudienceUsers(
          store,
          announcement
        ).length;
        return [
          announcement.id,
          announcement.title,
          announcement.summary,
          announcement.message,
          PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[announcement.category],
          audienceSummary(store, announcement),
          PLATFORM_ANNOUNCEMENT_STATUS_LABELS[announcement.status],
          announcement.createdBy,
          announcement.createdByEmail,
          announcement.createdAt,
          announcement.publishedAt ?? "",
          announcement.scheduledAt ?? "",
          announcement.archivedAt ?? "",
          PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[announcement.channel],
          String(targetCount),
          String(stats.created),
          String(stats.read),
          String(stats.unread),
          "Not tracked",
        ];
      }),
    ];
    downloadCsv("clientol-demo-announcements.csv", rows);
    setToast(
      `Exported ${filtered.length} filtered demo announcements to CSV (internal notes excluded).`
    );
  };

  const handleExportAnnouncement = (announcement: PlatformAnnouncement) => {
    const stats = getAnnouncementReadStats(store, announcement);
    const targets = getAnnouncementAudienceUsers(store, announcement);
    const audit = getAnnouncementAuditEntries(store, announcement.id);
    const rows: string[][] = [
      ["Announcement export (demo; internal notes excluded)"],
      ["Announcement ID", announcement.id],
      ["Title", announcement.title],
      ["Summary", announcement.summary],
      ["Message", announcement.message],
      ["Category", PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[announcement.category]],
      ["Audience", audienceSummary(store, announcement)],
      ["Status", PLATFORM_ANNOUNCEMENT_STATUS_LABELS[announcement.status]],
      ["Created By", `${announcement.createdBy} (${announcement.createdByEmail})`],
      ["Created", announcement.createdAt],
      ["Published", announcement.publishedAt ?? ""],
      ["Scheduled", announcement.scheduledAt ?? ""],
      ["Archived", announcement.archivedAt ?? ""],
      ["Channel", PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[announcement.channel]],
      ["Targeted Users", String(targets.length)],
      ["In-App Notifications Created", String(stats.created)],
      ["Read Notifications", String(stats.read)],
      ["Unread Notifications", String(stats.unread)],
      ["Failed Deliveries", "Not tracked"],
      [],
      ["Targeted Platform Users (never internal Admins)"],
      ["User ID", "Name", "Email", "Workspace ID", "Workspace Name", "Plan"],
      ...targets.map((user) => [
        user.id,
        user.name,
        user.email,
        user.workspaceId,
        user.business.name,
        user.subscriptionPlan,
      ]),
      [],
      ["Activity history"],
      ["Timestamp", "Type", "Actor", "Detail"],
      ...announcement.activity.map((event) => [
        event.timestamp,
        event.type,
        event.actor,
        event.detail,
      ]),
      [],
      ["Admin audit (excluding internal notes)"],
      ["Timestamp", "Action", "Actor", "Detail", "Reason"],
      ...audit.map((entry) => [
        entry.timestamp,
        entry.action,
        entry.actor,
        entry.detail,
        entry.reason ?? "",
      ]),
    ];
    downloadCsv(`clientol-demo-announcement-${announcement.id}.csv`, rows);
    setToast(
      "Exported announcement details, audience and activity. Internal notes were excluded."
    );
  };

  const openConfirm = (
    mode: Exclude<ConfirmMode, null>,
    announcement?: PlatformAnnouncement
  ) => {
    setErrorMessage(null);
    setDialogNote("");
    setDialogDate(
      mode === "schedule"
        ? toDateTimeLocal(announcement?.scheduledAt ?? null)
        : ""
    );
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    if (confirmMode === "composer_publish") {
      let targetId = editingId;
      if (!targetId) {
        const draftResult = announcementOperations.saveDraft(
          null,
          adminIdentity,
          formToInput(form)
        );
        if (!draftResult.ok || !draftResult.id) {
          setErrorMessage(
            draftResult.error ?? "Unable to save draft before publishing."
          );
          return;
        }
        targetId = draftResult.id;
        setEditingId(targetId);
      }
      const result = announcementOperations.publish(
        targetId,
        adminIdentity,
        dialogNote
      );
      if (!result.ok) {
        setErrorMessage(result.error ?? "Unable to publish announcement.");
        return;
      }
      setConfirmMode(null);
      setComposerOpen(false);
      setEditingId(null);
      setToast(result.message ?? "Announcement published.");
      updateParams({ announcement: targetId }, false);
      return;
    }
    if (!selectedAnnouncement) return;
    let result;
    if (confirmMode === "publish") {
      result = announcementOperations.publish(
        selectedAnnouncement.id,
        adminIdentity,
        dialogNote
      );
    } else if (confirmMode === "archive") {
      result = announcementOperations.archive(
        selectedAnnouncement.id,
        adminIdentity,
        dialogNote
      );
    } else if (confirmMode === "schedule") {
      result = announcementOperations.schedule(
        selectedAnnouncement.id,
        adminIdentity,
        fromDateTimeLocal(dialogDate),
        dialogNote
      );
    } else if (confirmMode === "cancel_schedule") {
      result = announcementOperations.cancelSchedule(
        selectedAnnouncement.id,
        adminIdentity
      );
    } else {
      return;
    }
    if (!result.ok) {
      setErrorMessage(result.error ?? "Action could not be completed.");
      return;
    }
    setConfirmMode(null);
    setErrorMessage(null);
    setToast(result.message ?? "Announcement updated.");
  };

  const handleSaveDraft = () => {
    const result = announcementOperations.saveDraft(
      editingId,
      adminIdentity,
      formToInput(form)
    );
    if (!result.ok) {
      setComposerError(result.error ?? "Unable to save draft.");
      return;
    }
    setComposerError(null);
    setToast(result.message ?? "Draft saved.");
    const savedId = result.id;
    setComposerOpen(false);
    setEditingId(null);
    if (savedId) updateParams({ announcement: savedId }, false);
  };

  const handleComposerSchedule = () => {
    if (!form.scheduledAt) {
      setComposerError("Select a schedule date and time.");
      return;
    }
    let targetId = editingId;
    if (!targetId) {
      const draftResult = announcementOperations.saveDraft(
        null,
        adminIdentity,
        formToInput(form)
      );
      if (!draftResult.ok || !draftResult.id) {
        setComposerError(
          draftResult.error ?? "Unable to save draft before scheduling."
        );
        return;
      }
      targetId = draftResult.id;
      setEditingId(targetId);
    }
    const result = announcementOperations.schedule(
      targetId,
      adminIdentity,
      fromDateTimeLocal(form.scheduledAt)
    );
    if (!result.ok) {
      setComposerError(result.error ?? "Unable to schedule announcement.");
      return;
    }
    setComposerError(null);
    setToast(result.message ?? "Announcement scheduled.");
    setComposerOpen(false);
    setEditingId(null);
    updateParams({ announcement: targetId }, false);
  };

  const handleDuplicate = (announcement: PlatformAnnouncement) => {
    const result = announcementOperations.duplicate(
      announcement.id,
      adminIdentity
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to duplicate announcement.");
      return;
    }
    setErrorMessage(null);
    setToast(result.message ?? "Announcement duplicated.");
    if (result.id) updateParams({ announcement: result.id }, false);
  };

  const handleSaveNote = () => {
    if (!selectedAnnouncement) return;
    const result = announcementOperations.addNote(
      selectedAnnouncement.id,
      adminIdentity,
      internalNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save announcement note.");
      return;
    }
    setInternalNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal announcement note saved.");
  };

  const selectedTargets = selectedAnnouncement
    ? getAnnouncementAudienceUsers(store, selectedAnnouncement)
    : [];
  const selectedStats = selectedAnnouncement
    ? getAnnouncementReadStats(store, selectedAnnouncement)
    : null;
  const selectedAudit = selectedAnnouncement
    ? getAnnouncementAuditEntries(store, selectedAnnouncement.id)
    : [];
  const composerChannelEmailSimulated =
    form.channel === "email" || form.channel === "both";

  const confirmTitle =
    confirmMode === "publish" || confirmMode === "composer_publish"
      ? "Publish announcement"
      : confirmMode === "archive"
        ? "Archive announcement"
        : confirmMode === "schedule"
          ? "Schedule announcement"
          : "Cancel scheduled publication";

  const confirmDescription =
    confirmMode === "publish" || confirmMode === "composer_publish"
      ? `Publishing creates in-app demo notifications for targeted Platform Users only (never internal Admin accounts). ${
          (confirmMode === "composer_publish"
            ? form.channel
            : selectedAnnouncement?.channel ?? "in_app") !== "in_app"
            ? "Email delivery is simulated and not delivered. "
            : ""
        }Published announcements become historical and cannot be edited.`
      : confirmMode === "archive"
        ? "Archiving preserves historical audit records and customer notifications; nothing is deleted. Archived announcements cannot be published again."
        : confirmMode === "schedule"
          ? "Scheduling stores a scheduled state in shared demo state only. No background scheduler exists; publish or cancel it manually. No notifications are created until published."
          : "Cancelling the schedule returns the announcement to Draft and keeps it customer-invisible. No notifications were created.";

  const confirmLabel =
    confirmMode === "publish" || confirmMode === "composer_publish"
      ? "Publish announcement"
      : confirmMode === "archive"
        ? "Archive announcement"
        : confirmMode === "schedule"
          ? "Schedule announcement"
          : "Cancel schedule";

  return (
    <AdminShell
      title="Announcements & Notifications"
      subtitle="Create, publish and monitor customer-facing announcements and in-app notifications."
    >
      <div className="space-y-5">
        {toast ? <AdminToast message={toast} onDismiss={() => setToast(null)} /> : null}
        {errorMessage && !confirmMode ? (
          <AdminToast
            message={errorMessage}
            tone="error"
            onDismiss={() => setErrorMessage(null)}
          />
        ) : null}

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#111827]">
                  Announcements &amp; Notifications
                </h1>
                <AdminStatusPill tone="indigo">Demo records</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Create, manage, publish and monitor platform announcements and
                customer-facing in-app notifications · {announcements.length}{" "}
                announcements
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Only in-app demo notifications are created. Email delivery is
                simulated and not delivered. Internal Admin accounts are never
                targeted as customers.
              </p>
              {refreshedAt ? (
                <p className="mt-1 text-[10px] text-[#94A3B8]">
                  Shared demo state refreshed at {refreshedAt}.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Date range
                </label>
                <select
                  aria-label="Announcement date range"
                  value={rangeKey}
                  onChange={(event) =>
                    updateParams({
                      range:
                        event.target.value === "30d"
                          ? null
                          : event.target.value,
                      from: null,
                      to: null,
                    })
                  }
                  className={adminSelectClass}
                >
                  {ANALYTICS_RANGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              {rangeKey === "custom" ? (
                <>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      From
                    </label>
                    <input
                      type="date"
                      aria-label="Announcement range from date"
                      value={from}
                      onChange={(event) =>
                        updateParams({ from: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                      To
                    </label>
                    <input
                      type="date"
                      aria-label="Announcement range to date"
                      value={to}
                      onChange={(event) =>
                        updateParams({ to: event.target.value })
                      }
                      className={adminInputClass}
                    />
                  </div>
                </>
              ) : null}
              <input
                value={search}
                onChange={(event) =>
                  updateParams({ search: event.target.value })
                }
                placeholder="Search title or announcement ID"
                aria-label="Search announcements"
                className="w-60 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Announcement demo state refreshed from shared store.");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">refresh</span>
                Refresh
              </button>
              <button
                type="button"
                onClick={handleHeaderExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">download</span>
                Export
              </button>
              <button
                type="button"
                onClick={() => openComposer()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Create Announcement
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo notification scope</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Publishing an in-app or both-channel announcement creates
              customer-visible notifications in the shared demo store for
              targeted Platform Users only. Drafts and archived announcements
              never create notifications.
            </li>
            <li>
              Email delivery is simulated and not delivered; failed deliveries
              are Not tracked. No push notifications, real email or delivery
              receipts exist.
            </li>
            <li>
              Scheduling is stored in shared demo state only; no background
              scheduler exists, so scheduled announcements must be published or
              cancelled manually. Admin notes are never customer-visible.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <AdminMetricCard
            label="Total Announcements"
            value={summary.total}
            filterHref="/super-admin/announcements"
            tone="indigo"
            hint={`Created in ${range.label}`}
          />
          <AdminMetricCard
            label="Published Announcements"
            value={summary.published}
            filterHref="/super-admin/announcements?status=published"
            tone="green"
            hint="Published customer announcements"
          />
          <AdminMetricCard
            label="Draft Announcements"
            value={summary.draft}
            filterHref="/super-admin/announcements?status=draft"
            tone="indigo"
            hint="Not customer-visible"
          />
          <AdminMetricCard
            label="Scheduled Announcements"
            value={summary.scheduled}
            filterHref="/super-admin/announcements?status=scheduled"
            tone="amber"
            hint="Demo state only; no background scheduler"
          />
          <AdminMetricCard
            label="Archived Announcements"
            value={summary.archived}
            filterHref="/super-admin/announcements?status=archived"
            tone="slate"
            hint="History preserved"
          />
          <AdminMetricCard
            label="Total Targeted Users"
            value={summary.totalTargetedUsers}
            tone="indigo"
            hint="Sum of audience counts across announcements in range"
          />
          <AdminMetricCard
            label="In-App Notifications Created"
            value={summary.inAppNotificationsCreated}
            tone="indigo"
            hint="Demo notifications linked to announcements"
          />
          <AdminMetricCard
            label="Read Notifications"
            value={summary.readNotifications}
            tone="green"
            hint="Read state from shared demo notifications"
          />
          <AdminMetricCard
            label="Unread Notifications"
            value={summary.unreadNotifications}
            tone="amber"
            hint="Unread demo notifications"
          />
          <AdminMetricCard
            label="Failed Deliveries"
            value="Not tracked"
            tone="slate"
            hint="Email simulated/not delivered; no delivery failure telemetry"
            title="No real email or push delivery exists; delivery failures are not tracked in the demo model."
          />
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Category
              </label>
              <select
                aria-label="Filter announcements by category"
                value={categoryFilter}
                onChange={(event) =>
                  updateParams({ category: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All categories</option>
                {PLATFORM_ANNOUNCEMENT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Status
              </label>
              <select
                aria-label="Filter announcements by status"
                value={statusFilter}
                onChange={(event) =>
                  updateParams({ status: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All statuses</option>
                {(
                  ["draft", "scheduled", "published", "archived"] as const
                ).map((status) => (
                  <option key={status} value={status}>
                    {PLATFORM_ANNOUNCEMENT_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Audience
              </label>
              <select
                aria-label="Filter announcements by audience"
                value={audienceFilter}
                onChange={(event) =>
                  updateParams({ audience: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All audiences</option>
                {(
                  Object.keys(
                    PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS
                  ) as PlatformAnnouncementAudienceType[]
                ).map((audience) => (
                  <option key={audience} value={audience}>
                    {PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS[audience]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Creator
              </label>
              <select
                aria-label="Filter announcements by creator"
                value={creatorFilter}
                onChange={(event) =>
                  updateParams({ creator: event.target.value })
                }
                className={adminSelectClass}
              >
                <option value="all">All creators</option>
                {creators.map((creator) => (
                  <option key={creator.value} value={creator.value}>
                    {creator.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Sort by
              </label>
              <select
                aria-label="Sort announcements"
                value={sort}
                onChange={(event) => updateParams({ sort: event.target.value })}
                className={adminSelectClass}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => router.replace(pathname, { scroll: false })}
                className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          </div>
          <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
            {filtered.length} of {announcements.length} demo announcements shown
            · {range.label}
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
          <table className="w-full min-w-[1850px] border-collapse text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-3 py-3">Announcement ID</th>
                <th className="px-3 py-3">Title</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Audience</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Created by</th>
                <th className="px-3 py-3">Created</th>
                <th className="px-3 py-3">Published</th>
                <th className="px-3 py-3">Scheduled</th>
                <th className="px-3 py-3">Target users</th>
                <th className="px-3 py-3">Channel</th>
                <th className="px-3 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {pageRows.map((announcement) => {
                const targetCount = getAnnouncementAudienceUsers(
                  store,
                  announcement
                ).length;
                return (
                  <tr key={announcement.id} className="hover:bg-[#FAFAFF]">
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openAnnouncement(announcement.id)}
                        className="text-left font-mono text-[11px] font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {announcement.id}
                      </button>
                    </td>
                    <td className="max-w-[260px] px-3 py-3">
                      <button
                        type="button"
                        onClick={() => openAnnouncement(announcement.id)}
                        className="text-left font-semibold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                      >
                        {announcement.title}
                      </button>
                      <p className="line-clamp-2 text-[10px] text-[#64748B]">
                        {announcement.summary}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[announcement.category]}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-[#475569]">
                      {audienceSummary(store, announcement)}
                    </td>
                    <td className="px-3 py-3">
                      <AdminStatusPill tone={statusTone(announcement.status)}>
                        {PLATFORM_ANNOUNCEMENT_STATUS_LABELS[announcement.status]}
                      </AdminStatusPill>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-[#111827]">
                        {announcement.createdBy}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {announcement.createdByEmail}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {adminFormatDateTime(announcement.createdAt)}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {announcement.publishedAt
                        ? adminFormatDateTime(announcement.publishedAt)
                        : "Not published"}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {announcement.scheduledAt
                        ? adminFormatDateTime(announcement.scheduledAt)
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-[#475569]">
                      {targetCount.toLocaleString("en-US")}
                    </td>
                    <td className="max-w-[170px] px-3 py-3 text-[10px] text-[#475569]">
                      {PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[announcement.channel]}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <AdminActionButton
                          onClick={() => openAnnouncement(announcement.id)}
                        >
                          View
                        </AdminActionButton>
                        {announcement.status === "draft" ? (
                          <>
                            <AdminActionButton
                              onClick={() => openComposer(announcement)}
                            >
                              Edit
                            </AdminActionButton>
                            <AdminActionButton
                              tone="primary"
                              onClick={() => {
                                openAnnouncement(announcement.id);
                                openConfirm("publish", announcement);
                              }}
                            >
                              Publish
                            </AdminActionButton>
                            <AdminActionButton
                              onClick={() => {
                                openAnnouncement(announcement.id);
                                openConfirm("schedule", announcement);
                              }}
                            >
                              Schedule
                            </AdminActionButton>
                          </>
                        ) : null}
                        {announcement.status === "scheduled" ? (
                          <>
                            <AdminActionButton
                              tone="primary"
                              onClick={() => {
                                openAnnouncement(announcement.id);
                                openConfirm("publish", announcement);
                              }}
                            >
                              Publish now
                            </AdminActionButton>
                            <AdminActionButton
                              tone="danger"
                              onClick={() => {
                                openAnnouncement(announcement.id);
                                openConfirm("cancel_schedule", announcement);
                              }}
                            >
                              Cancel schedule
                            </AdminActionButton>
                          </>
                        ) : null}
                        {announcement.status === "published" ? (
                          <AdminActionButton
                            tone="danger"
                            onClick={() => {
                              openAnnouncement(announcement.id);
                              openConfirm("archive", announcement);
                            }}
                          >
                            Archive
                          </AdminActionButton>
                        ) : null}
                        {announcement.status === "archived" ? (
                          <AdminActionButton
                            onClick={() => handleDuplicate(announcement)}
                          >
                            Duplicate
                          </AdminActionButton>
                        ) : null}
                        <AdminActionButton
                          onClick={() => openAnnouncement(announcement.id, "notes")}
                        >
                          Note
                        </AdminActionButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 ? (
            <AdminEmptyState
              icon="campaign"
              title="No announcements match these filters"
              description="Try clearing filters, widening the date range or searching a different title or announcement ID."
              onClear={() => router.replace(pathname, { scroll: false })}
            />
          ) : null}
        </div>

        <AdminPagination
          page={page}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={PAGE_SIZE}
          onPage={(next) => updateParams({ page: String(next) }, false)}
        />
      </div>

      {composerOpen ? (
        <AdminDrawer
          title={editingId ? `Edit draft ${editingId}` : "Create Announcement"}
          subtitle="Draft composer — only in-app notifications are created; email is simulated/not delivered"
          onClose={closeComposer}
          actions={
            <>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Save draft
              </button>
              <button
                type="button"
                onClick={handleComposerSchedule}
                className="rounded-lg border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B45309] hover:bg-amber-50 cursor-pointer"
              >
                Schedule
              </button>
              <button
                type="button"
                onClick={() => openConfirm("composer_publish")}
                className="rounded-lg border border-[#4F46E5] bg-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
              >
                Publish
              </button>
              <button
                type="button"
                onClick={closeComposer}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Cancel
              </button>
            </>
          }
        >
          {composerError ? (
            <AdminToast
              message={composerError}
              tone="error"
              onDismiss={() => setComposerError(null)}
            />
          ) : null}

          <AdminSection title="Announcement content">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Announcement title *
                </label>
                <input
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  placeholder="Short announcement title"
                  aria-label="Announcement title"
                  className={adminInputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Short summary *
                </label>
                <textarea
                  rows={2}
                  value={form.summary}
                  onChange={(event) =>
                    setForm({ ...form, summary: event.target.value })
                  }
                  placeholder="One-line summary shown in notification previews"
                  aria-label="Announcement summary"
                  className={adminInputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Full message *
                </label>
                <textarea
                  rows={5}
                  value={form.message}
                  onChange={(event) =>
                    setForm({ ...form, message: event.target.value })
                  }
                  placeholder="Full announcement message"
                  aria-label="Announcement full message"
                  className={adminInputClass}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Category *
                  </label>
                  <select
                    aria-label="Announcement category"
                    value={form.category}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        category: event.target.value as PlatformAnnouncementCategory,
                      })
                    }
                    className={adminSelectClass}
                  >
                    {PLATFORM_ANNOUNCEMENT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[category]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Delivery channel *
                  </label>
                  <select
                    aria-label="Announcement delivery channel"
                    value={form.channel}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        channel: event.target.value as PlatformAnnouncementChannel,
                      })
                    }
                    className={adminSelectClass}
                  >
                    {(
                      Object.keys(
                        PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS
                      ) as PlatformAnnouncementChannel[]
                    ).map((channel) => (
                      <option key={channel} value={channel}>
                        {PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[channel]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {composerChannelEmailSimulated ? (
                <p className="rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                  Email delivery is simulated and not delivered in this demo.
                  Only in-app notifications are created in shared demo state;
                  no delivery confirmation or email failure telemetry exists.
                </p>
              ) : null}
            </div>
          </AdminSection>

          <AdminSection title="Audience targeting (Platform Users only)">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                  Audience *
                </label>
                <select
                  aria-label="Announcement audience"
                  value={form.audienceType}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      audienceType: event.target.value as PlatformAnnouncementAudienceType,
                      targetPlan: null,
                      targetUserIds: [],
                      targetWorkspaceIds: [],
                    })
                  }
                  className={adminSelectClass}
                >
                  {(
                    Object.keys(
                      PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS
                    ) as PlatformAnnouncementAudienceType[]
                  ).map((audience) => (
                    <option key={audience} value={audience}>
                      {PLATFORM_ANNOUNCEMENT_AUDIENCE_LABELS[audience]}
                    </option>
                  ))}
                </select>
              </div>

              {form.audienceType === "subscription_plan" ? (
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Subscription plan *
                  </label>
                  <select
                    aria-label="Announcement target subscription plan"
                    value={form.targetPlan ?? ""}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        targetPlan:
                          (event.target.value as PlatformPlanName) || null,
                      })
                    }
                    className={adminSelectClass}
                  >
                    <option value="">Select a plan</option>
                    {PLAN_NAMES.map((plan) => (
                      <option key={plan} value={plan}>
                        {plan}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {form.audienceType === "selected_users" ? (
                <div>
                  <input
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                    placeholder="Search existing Platform Users by name, email, workspace or plan"
                    aria-label="Search Platform Users for audience"
                    className={`${adminInputClass} mb-2`}
                  />
                  <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-[#F1F5F9] bg-white p-2">
                    {composerAudienceUsers.length === 0 ? (
                      <p className="p-2 text-[11px] text-[#94A3B8]">
                        No Platform Users match this search.
                      </p>
                    ) : (
                      composerAudienceUsers.map((user) => {
                        const checked = form.targetUserIds.includes(user.id);
                        return (
                          <label
                            key={user.id}
                            className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F8FAFC]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setForm({
                                  ...form,
                                  targetUserIds: checked
                                    ? form.targetUserIds.filter(
                                        (id) => id !== user.id
                                      )
                                    : [...form.targetUserIds, user.id],
                                })
                              }
                              className="mt-0.5 h-3.5 w-3.5 accent-[#4F46E5]"
                            />
                            <span className="min-w-0">
                              <span className="block text-[11px] font-semibold text-[#111827]">
                                {user.name} · {user.business.name}
                              </span>
                              <span className="block text-[10px] text-[#64748B]">
                                {user.email} · {user.workspaceId} ·{" "}
                                {user.subscriptionPlan}
                              </span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}

              {form.audienceType === "selected_workspaces" ? (
                <div>
                  <input
                    value={workspaceSearch}
                    onChange={(event) =>
                      setWorkspaceSearch(event.target.value)
                    }
                    placeholder="Search existing workspaces by name, owner, ID or plan"
                    aria-label="Search workspaces for audience"
                    className={`${adminInputClass} mb-2`}
                  />
                  <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-[#F1F5F9] bg-white p-2">
                    {workspaceChoices.length === 0 ? (
                      <p className="p-2 text-[11px] text-[#94A3B8]">
                        No workspaces match this search.
                      </p>
                    ) : (
                      workspaceChoices.map((workspace) => {
                        const checked = form.targetWorkspaceIds.includes(
                          workspace.workspaceId
                        );
                        return (
                          <label
                            key={workspace.workspaceId}
                            className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-[#F8FAFC]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setForm({
                                  ...form,
                                  targetWorkspaceIds: checked
                                    ? form.targetWorkspaceIds.filter(
                                        (id) => id !== workspace.workspaceId
                                      )
                                    : [
                                        ...form.targetWorkspaceIds,
                                        workspace.workspaceId,
                                      ],
                                })
                              }
                              className="mt-0.5 h-3.5 w-3.5 accent-[#4F46E5]"
                            />
                            <span className="min-w-0">
                              <span className="block text-[11px] font-semibold text-[#111827]">
                                {workspace.workspaceName} ·{" "}
                                {workspace.owner}
                              </span>
                              <span className="block text-[10px] text-[#64748B]">
                                {workspace.workspaceId} · {workspace.plan}
                              </span>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}

              <p className="rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                Audience summary: {draftAudienceUsers.length} targeted Platform
                User(s). Internal Admin accounts are never included in
                announcement audiences.
              </p>
            </div>
          </AdminSection>

          <AdminSection title="Optional publication / schedule date">
            <div className="mb-3 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
              Status: <span className="font-bold text-[#111827]">Draft</span>{" "}
              while composing or saving. Use{" "}
              <span className="font-bold text-[#111827]">Save draft</span> to
              keep it customer-invisible,{" "}
              <span className="font-bold text-[#111827]">Schedule</span> to store
              a scheduled state, or{" "}
              <span className="font-bold text-[#111827]">Publish</span> to create
              in-app demo notifications. Published announcements cannot be
              edited.
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Schedule date and time (demo state only)
              </label>
              <input
                type="datetime-local"
                aria-label="Announcement schedule date"
                value={form.scheduledAt}
                onChange={(event) =>
                  setForm({ ...form, scheduledAt: event.target.value })
                }
                className={adminInputClass}
              />
              <p className="mt-1 text-[10px] text-[#94A3B8]">
                Scheduling stores a scheduled status and date in shared demo
                state only. No background scheduler exists; use Schedule then
                Publish now or Cancel schedule. No notifications are created
                until published.
              </p>
            </div>
          </AdminSection>

          <AdminSection title="Draft preview">
            <div className="rounded-xl border border-[#F1F5F9] bg-white p-4">
              <p className="text-[10px] font-bold uppercase text-[#64748B]">
                In-app notification preview
              </p>
              <p className="mt-1 text-sm font-bold text-[#111827]">
                {form.title || "Announcement title"}
              </p>
              <p className="mt-1 text-[11px] text-[#475569]">
                {form.summary || "Short summary preview appears here."}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-[#475569]">
                {form.message || "Full message preview appears here."}
              </p>
              <p className="mt-2 text-[10px] text-[#94A3B8]">
                Audience:{" "}
                {audienceSummary(store, {
                  audienceType: form.audienceType,
                  targetPlan: form.targetPlan,
                  targetUserIds: form.targetUserIds,
                  targetWorkspaceIds: form.targetWorkspaceIds,
                })}{" "}
                · Channel:{" "}
                {PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[form.channel]}
              </p>
            </div>
          </AdminSection>
        </AdminDrawer>
      ) : null}

      {!composerOpen && selectedAnnouncement ? (
        <AdminDrawer
          title={selectedAnnouncement.title}
          subtitle={`${selectedAnnouncement.id} · ${PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[selectedAnnouncement.category]} · ${PLATFORM_ANNOUNCEMENT_STATUS_LABELS[selectedAnnouncement.status]}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "activity", label: "Activity" },
                  { key: "notes", label: "Internal notes" },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setDrawerTab(tabItem.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    drawerTab === tabItem.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
              {selectedAnnouncement.status === "draft" ? (
                <>
                  <button
                    type="button"
                    onClick={() => openComposer(selectedAnnouncement)}
                    className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Edit draft
                  </button>
                  <button
                    type="button"
                    onClick={() => openConfirm("schedule", selectedAnnouncement)}
                    className="rounded-lg border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B45309] hover:bg-amber-50 cursor-pointer"
                  >
                    Schedule
                  </button>
                  <button
                    type="button"
                    onClick={() => openConfirm("publish", selectedAnnouncement)}
                    className="rounded-lg border border-[#4F46E5] bg-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                  >
                    Publish
                  </button>
                </>
              ) : null}
              {selectedAnnouncement.status === "scheduled" ? (
                <>
                  <button
                    type="button"
                    onClick={() => openConfirm("publish", selectedAnnouncement)}
                    className="rounded-lg border border-[#4F46E5] bg-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                  >
                    Publish now
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openConfirm("cancel_schedule", selectedAnnouncement)
                    }
                    className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                  >
                    Cancel schedule
                  </button>
                </>
              ) : null}
              {selectedAnnouncement.status === "published" ? (
                <button
                  type="button"
                  onClick={() => openConfirm("archive", selectedAnnouncement)}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Archive
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => handleDuplicate(selectedAnnouncement)}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("notes")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Add internal note
              </button>
              <button
                type="button"
                onClick={() => handleExportAnnouncement(selectedAnnouncement)}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export announcement
              </button>
            </>
          }
        >
          {errorMessage && !confirmMode ? (
            <AdminToast
              message={errorMessage}
              tone="error"
              onDismiss={() => setErrorMessage(null)}
            />
          ) : null}

          {drawerTab === "overview" ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <AdminStatusPill
                  tone={statusTone(selectedAnnouncement.status)}
                >
                  Status:{" "}
                  {PLATFORM_ANNOUNCEMENT_STATUS_LABELS[selectedAnnouncement.status]}
                </AdminStatusPill>
                <AdminStatusPill tone="indigo">
                  {PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[selectedAnnouncement.category]}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  {audienceSummary(store, selectedAnnouncement)}
                </AdminStatusPill>
                {selectedAnnouncement.channel !== "in_app" ? (
                  <AdminStatusPill tone="amber">
                    Email simulated / not delivered
                  </AdminStatusPill>
                ) : null}
              </div>

              <AdminSection title="Announcement details">
                <AdminDetailRow
                  label="Announcement ID"
                  value={selectedAnnouncement.id}
                />
                <AdminDetailRow
                  label="Title"
                  value={selectedAnnouncement.title}
                />
                <AdminDetailRow
                  label="Short summary"
                  value={selectedAnnouncement.summary}
                />
                <AdminDetailRow
                  label="Full message"
                  value={selectedAnnouncement.message}
                />
                <AdminDetailRow
                  label="Category"
                  value={
                    PLATFORM_ANNOUNCEMENT_CATEGORY_LABELS[
                      selectedAnnouncement.category
                    ]
                  }
                />
                <AdminDetailRow
                  label="Audience"
                  value={audienceSummary(store, selectedAnnouncement)}
                />
                <AdminDetailRow
                  label="Creator"
                  value={`${selectedAnnouncement.createdBy} · ${selectedAnnouncement.createdByEmail}`}
                />
                <AdminDetailRow
                  label="Created"
                  value={adminFormatDateTime(selectedAnnouncement.createdAt)}
                />
                <AdminDetailRow
                  label="Updated"
                  value={adminFormatDateTime(selectedAnnouncement.updatedAt)}
                />
                <AdminDetailRow
                  label="Published"
                  value={
                    selectedAnnouncement.publishedAt
                      ? adminFormatDateTime(selectedAnnouncement.publishedAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Scheduled"
                  value={
                    selectedAnnouncement.scheduledAt
                      ? adminFormatDateTime(selectedAnnouncement.scheduledAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Archived"
                  value={
                    selectedAnnouncement.archivedAt
                      ? adminFormatDateTime(selectedAnnouncement.archivedAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Notification channel"
                  value={
                    PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[
                      selectedAnnouncement.channel
                    ]
                  }
                />
              </AdminSection>

              <AdminSection title="Audience and delivery statistics">
                <AdminDetailRow
                  label="Targeted Platform Users"
                  value={selectedTargets.length.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="In-app notifications created"
                  value={(selectedStats?.created ?? 0).toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Read notifications"
                  value={(selectedStats?.read ?? 0).toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Unread notifications"
                  value={(selectedStats?.unread ?? 0).toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Failed deliveries"
                  value={null}
                  unavailable="Not tracked — email is simulated/not delivered; no failure telemetry"
                />
                <p className="mt-2 text-[10px] text-[#94A3B8]">
                  Read/unread counts come from shared demo in-app notifications.
                  Internal Admin accounts are never included in audiences.
                </p>
                <div className="mt-3">
                  <p className="mb-1 text-[10px] font-bold uppercase text-[#64748B]">
                    Targeted Platform Users
                  </p>
                  {selectedTargets.length === 0 ? (
                    <p className="text-[11px] text-[#94A3B8]">
                      No Platform Users resolve for this audience.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1 overflow-y-auto">
                      {selectedTargets.map((user) => (
                        <p key={user.id} className="text-[10px] text-[#475569]">
                          {user.name} · {user.email} · {user.business.name} ·{" "}
                          {user.subscriptionPlan}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "activity" ? (
            <>
              <AdminSection title="Announcement activity history">
                {selectedAnnouncement.activity.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No activity recorded for this announcement yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedAnnouncement.activity.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {adminFormatStatus(event.type)}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(event.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {event.detail}
                        </p>
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Actor: {event.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Admin audit (Admin-only)">
                {selectedAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin audit entries recorded for this announcement yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <p className="text-[11px] font-bold text-[#111827]">
                          {adminFormatStatus(entry.action)} ·{" "}
                          {adminFormatDateTime(entry.timestamp)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Actor: {entry.actor}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
            </>
          ) : null}

          {drawerTab === "notes" ? (
            <>
              <AdminSection title="Add internal announcement note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in shared demo state and never
                  appear in customer notifications, customer views or
                  announcement exports.
                </p>
                <textarea
                  rows={3}
                  value={internalNote}
                  onChange={(event) => setInternalNote(event.target.value)}
                  placeholder="Internal announcement note"
                  aria-label="Internal announcement note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (Admin-only)">
                {selectedAnnouncement.notes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal announcement notes recorded yet.
                  </p>
                ) : (
                  selectedAnnouncement.notes.map((entry) => (
                    <div
                      key={entry.id}
                      className="border-b border-[#F1F5F9] py-2 last:border-0"
                    >
                      <p className="text-[11px] text-[#111827]">{entry.body}</p>
                      <p className="mt-0.5 text-[10px] text-[#94A3B8]">
                        {entry.author} · {adminFormatDateTime(entry.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </AdminSection>
            </>
          ) : null}
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode)}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={confirmLabel}
        tone={confirmMode === "archive" || confirmMode === "cancel_schedule" ? "danger" : "primary"}
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "publish" ||
        confirmMode === "composer_publish" ? (
          <>
            <p className="rounded-lg bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
              {confirmMode === "composer_publish"
                ? `${form.title || "Untitled announcement"} · ${
                    draftAudienceUsers.length
                  } targeted Platform User(s) · ${
                    PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[form.channel]
                  }`
                : selectedAnnouncement
                  ? `${selectedAnnouncement.title} · ${selectedTargets.length} targeted Platform User(s) · ${
                      PLATFORM_ANNOUNCEMENT_CHANNEL_LABELS[
                        selectedAnnouncement.channel
                      ]
                    }`
                  : ""}
            </p>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional, Admin-only)
              </label>
              <textarea
                rows={2}
                value={dialogNote}
                onChange={(event) => setDialogNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}
        {confirmMode === "schedule" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Schedule date and time *
              </label>
              <input
                type="datetime-local"
                aria-label="Schedule announcement date"
                value={dialogDate}
                onChange={(event) => setDialogDate(event.target.value)}
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional, Admin-only)
              </label>
              <textarea
                rows={2}
                value={dialogNote}
                onChange={(event) => setDialogNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}
        {confirmMode === "archive" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Archive reason (optional)
            </label>
            <input
              value={dialogNote}
              onChange={(event) => setDialogNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {errorMessage && confirmMode ? (
          <p role="alert" className="text-[11px] font-semibold text-[#B91C1C]">
            {errorMessage}
          </p>
        ) : null}
      </AdminConfirmDialog>
    </AdminShell>
  );
}
