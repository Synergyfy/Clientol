"use client";

import Link from "next/link";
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
  type PlatformOperationalEventSeverity,
  type PlatformOperationalEventType,
} from "@/lib/demo/platform-a4-data";
import {
  campaignOperations,
  operationalEventOperations,
  senderOperations,
} from "@/lib/demo/platform-a4-operations";
import {
  computeOutreachSummary,
  filterCampaignRowsByRange,
  getAuditEntries,
  getCampaignEvents,
  getCampaignNotes,
  getCampaignReplyActivity,
  getCampaignRows,
  getOperationalEventRows,
  getOutreachRange,
  getSenderEvents,
  getSenderNotes,
  getSenderRows,
  OUTREACH_RANGE_OPTIONS,
  SENDER_OPERATIONAL_LABELS,
  type OutreachRangeKey,
  type SenderOperationalStatus,
} from "@/lib/demo/platform-outreach";
import { timestampInRange } from "@/lib/demo/platform-usage";

const PAGE_SIZE = 6;
const CAMPAIGN_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "scheduled",
  "active",
  "paused",
  "completed",
  "cancelled",
];
const OPERATION_FILTERS = [
  { value: "all", label: "All operation states" },
  { value: "failed", label: "Has failed operations / open events" },
  { value: "open_events", label: "Open operational events" },
  { value: "replies", label: "Has retrieved replies" },
  { value: "no_sends", label: "No send attempts" },
];
const CAMPAIGN_SORT_OPTIONS = [
  { value: "created_desc", label: "Created (newest)" },
  { value: "created_asc", label: "Created (oldest)" },
  { value: "activity_desc", label: "Last activity (newest)" },
  { value: "activity_asc", label: "Last activity (oldest)" },
  { value: "attempted_desc", label: "Attempted sends (high → low)" },
  { value: "attempted_asc", label: "Attempted sends (low → high)" },
  { value: "replies_desc", label: "Replies (high → low)" },
  { value: "replies_asc", label: "Replies (low → high)" },
];
const EVENT_TYPE_LABELS: Record<PlatformOperationalEventType, string> = {
  send_failure: "Send failure",
  authentication_error: "Authentication error",
  sender_connection: "Sender connection problem",
  campaign_execution: "Campaign execution error",
  reply_retrieval: "Reply retrieval failure",
  rate_limit: "Provider rate limit",
  delivery_failure: "Delivery / bounce failure",
};
const SEVERITIES: PlatformOperationalEventSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
];

type ViewKey = "campaigns" | "senders" | "events";
type CampaignTab = "overview" | "execution" | "notes";
type SenderTab = "overview" | "activity" | "notes";
type ConfirmMode =
  | "pause"
  | "resume"
  | "cancel"
  | "sender_disable"
  | "sender_enable"
  | "sender_review"
  | "sender_clear_review"
  | null;

const campaignTone = (status: string) =>
  status === "active"
    ? "green"
    : status === "paused"
      ? "amber"
      : status === "cancelled"
        ? "red"
        : status === "approved" || status === "scheduled"
          ? "indigo"
          : status === "in_review"
            ? "amber"
            : "slate";

const senderTone = (status: SenderOperationalStatus) =>
  status === "connected"
    ? "green"
    : status === "authentication_required" || status === "degraded"
      ? "amber"
      : status === "disabled"
        ? "red"
        : "slate";

const severityTone = (severity: PlatformOperationalEventSeverity) =>
  severity === "critical" || severity === "high"
    ? "red"
    : severity === "medium"
      ? "amber"
      : "slate";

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

export default function PlatformOutreach() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const store = useDemoStore();
  const { demoAccount } = useWorkspace();
  const adminIdentity = demoAccount?.email ?? "elena.vance@clientol.io";
  const now = useAdminClientNow();

  const [toast, setToast] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [campaignTab, setCampaignTab] = useState<CampaignTab>("overview");
  const [senderTab, setSenderTab] = useState<SenderTab>("overview");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [campaignNote, setCampaignNote] = useState("");
  const [senderNote, setSenderNote] = useState("");
  const [eventNote, setEventNote] = useState("");

  const rawView = searchParams.get("view") ?? "campaigns";
  const view: ViewKey =
    rawView === "senders" || rawView === "events" ? rawView : "campaigns";
  const rawRange = searchParams.get("range") ?? "12m";
  const rangeKey: OutreachRangeKey = OUTREACH_RANGE_OPTIONS.some(
    (option) => option.value === rawRange
  )
    ? (rawRange as OutreachRangeKey)
    : "12m";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const range = useMemo(
    () => getOutreachRange(rangeKey, from, to, now),
    [from, now, rangeKey, to]
  );

  const search = searchParams.get("search") ?? "";
  const statusFilter = searchParams.get("status") ?? "all";
  const workspaceFilter = searchParams.get("workspace") ?? "all";
  const senderFilter = searchParams.get("senderFilter") ?? "all";
  const operationFilter = searchParams.get("operation") ?? "all";
  const sort = searchParams.get("sort") ?? "created_desc";
  const eventStatusFilter = searchParams.get("eventStatus") ?? "all";
  const eventSeverityFilter = searchParams.get("eventSeverity") ?? "all";
  const selectedCampaignId = searchParams.get("campaign");
  const selectedSenderId = searchParams.get("senderDrawer");
  const selectedEventId = searchParams.get("event");

  const allCampaignRows = useMemo(() => getCampaignRows(store), [store]);
  const allSenderRows = useMemo(() => getSenderRows(store), [store]);
  const allEventRows = useMemo(() => getOperationalEventRows(store), [store]);
  const summary = useMemo(
    () => computeOutreachSummary(store, range),
    [range, store]
  );

  const selectedCampaignRow =
    allCampaignRows.find((row) => row.campaign.id === selectedCampaignId) ?? null;
  const selectedSenderRow =
    allSenderRows.find((row) => row.account.id === selectedSenderId) ?? null;
  const selectedEventRow =
    allEventRows.find((row) => row.event.id === selectedEventId) ?? null;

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

  const switchView = (nextView: ViewKey) => {
    const params = new URLSearchParams();
    if (nextView !== "campaigns") params.set("view", nextView);
    if (rangeKey !== "12m") params.set("range", rangeKey);
    if (rangeKey === "custom") {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    const query = params.toString();
    setConfirmMode(null);
    setErrorMessage(null);
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const openCampaign = (
    campaignId: string,
    tab: CampaignTab = "overview"
  ) => {
    const target = allCampaignRows.find(
      (row) => row.campaign.id === campaignId
    );
    if (!target) return;
    setCampaignTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setCampaignNote("");
    setReason("");
    setNote("");
    updateParams({ campaign: campaignId, senderDrawer: null, event: null }, false);
  };

  const openSender = (senderId: string, tab: SenderTab = "overview") => {
    const target = allSenderRows.find((row) => row.account.id === senderId);
    if (!target) return;
    setSenderTab(tab);
    setConfirmMode(null);
    setErrorMessage(null);
    setSenderNote("");
    setReason("");
    setNote("");
    updateParams({ senderDrawer: senderId, campaign: null, event: null }, false);
  };

  const openEvent = (eventId: string) => {
    const target = allEventRows.find((row) => row.event.id === eventId);
    if (!target) return;
    setConfirmMode(null);
    setErrorMessage(null);
    setEventNote("");
    updateParams({ event: eventId, campaign: null, senderDrawer: null }, false);
  };

  const closeDrawer = () => {
    setConfirmMode(null);
    setErrorMessage(null);
    updateParams({ campaign: null, senderDrawer: null, event: null }, false);
  };

  const filteredCampaignRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = filterCampaignRowsByRange(allCampaignRows, range).filter(
      (row) => {
        if (q) {
          const matches =
            row.campaign.name.toLowerCase().includes(q) ||
            row.campaign.id.toLowerCase().includes(q) ||
            row.workspace.workspaceName.toLowerCase().includes(q) ||
            row.workspace.workspaceId.toLowerCase().includes(q) ||
            row.workspace.ownerName.toLowerCase().includes(q) ||
            row.workspace.ownerEmail.toLowerCase().includes(q) ||
            (row.sender?.name ?? "").toLowerCase().includes(q) ||
            (row.sender?.from_email ?? "").toLowerCase().includes(q);
          if (!matches) return false;
        }
        if (statusFilter !== "all" && row.campaign.status !== statusFilter)
          return false;
        if (
          workspaceFilter !== "all" &&
          row.workspace.workspaceId !== workspaceFilter &&
          row.workspace.adminWorkspaceId !== workspaceFilter
        )
          return false;
        if (
          senderFilter !== "all" &&
          (senderFilter === "none"
            ? row.campaign.sender_account_id !== null
            : row.campaign.sender_account_id !== senderFilter)
        )
          return false;
        if (operationFilter === "failed") {
          if (
            row.failedOperations === 0 &&
            row.openEventCount === 0 &&
            row.failedSends === 0
          )
            return false;
        }
        if (operationFilter === "open_events" && row.openEventCount === 0)
          return false;
        if (operationFilter === "replies" && row.repliesRetrieved === 0)
          return false;
        if (operationFilter === "no_sends" && row.attemptedSends > 0)
          return false;
        return true;
      }
    );

    rows.sort((a, b) => {
      if (sort === "created_asc")
        return a.createdAt.localeCompare(b.createdAt);
      if (sort === "activity_desc")
        return b.lastActivityAt.localeCompare(a.lastActivityAt);
      if (sort === "activity_asc")
        return a.lastActivityAt.localeCompare(b.lastActivityAt);
      if (sort === "attempted_desc")
        return b.attemptedSends - a.attemptedSends;
      if (sort === "attempted_asc")
        return a.attemptedSends - b.attemptedSends;
      if (sort === "replies_desc")
        return b.repliesRetrieved - a.repliesRetrieved;
      if (sort === "replies_asc")
        return a.repliesRetrieved - b.repliesRetrieved;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return rows;
  }, [
    allCampaignRows,
    operationFilter,
    range,
    search,
    senderFilter,
    sort,
    statusFilter,
    workspaceFilter,
  ]);

  const campaignPageCount = Math.max(
    1,
    Math.ceil(filteredCampaignRows.length / PAGE_SIZE)
  );
  const requestedPage = Number(searchParams.get("page") ?? "1");
  const campaignPage = Math.min(
    Math.max(Number.isFinite(requestedPage) ? requestedPage : 1, 1),
    campaignPageCount
  );
  const campaignPageRows = filteredCampaignRows.slice(
    (campaignPage - 1) * PAGE_SIZE,
    campaignPage * PAGE_SIZE
  );

  const filteredSenderRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allSenderRows;
    return allSenderRows.filter(
      (row) =>
        row.account.name.toLowerCase().includes(q) ||
        row.account.from_email.toLowerCase().includes(q) ||
        row.account.from_name?.toLowerCase().includes(q) ||
        row.workspace.workspaceName.toLowerCase().includes(q) ||
        row.workspace.ownerName.toLowerCase().includes(q) ||
        row.workspace.ownerEmail.toLowerCase().includes(q)
    );
  }, [allSenderRows, search]);

  const filteredEventRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEventRows.filter((row) => {
      if (!timestampInRange(row.event.timestamp, range.from, range.to))
        return false;
      if (q) {
        const matches =
          row.event.summary.toLowerCase().includes(q) ||
          row.event.safeError.toLowerCase().includes(q) ||
          EVENT_TYPE_LABELS[row.event.type].toLowerCase().includes(q) ||
          row.workspace.workspaceName.toLowerCase().includes(q) ||
          row.workspace.workspaceId.toLowerCase().includes(q) ||
          (row.campaignName ?? "").toLowerCase().includes(q) ||
          (row.senderName ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (eventStatusFilter !== "all" && row.event.status !== eventStatusFilter)
        return false;
      if (
        eventSeverityFilter !== "all" &&
        row.event.severity !== eventSeverityFilter
      )
        return false;
      return true;
    });
  }, [
    allEventRows,
    eventSeverityFilter,
    eventStatusFilter,
    range.from,
    range.to,
    search,
  ]);

  const workspaceOptions = useMemo(() => {
    const map = new Map<string, string>();
    allCampaignRows.forEach((row) => {
      map.set(row.workspace.workspaceId, row.workspace.workspaceName);
    });
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [allCampaignRows]);

  const senderOptions = useMemo(
    () =>
      store.senderAccounts.map((account) => ({
        value: account.id,
        label: `${account.name} · ${account.from_email}`,
      })),
    [store.senderAccounts]
  );

  const handleHeaderExport = () => {
    if (view === "campaigns") {
      const rows: string[][] = [
        [
          "Campaign ID",
          "Campaign Name",
          "Workspace",
          "Workspace ID",
          "Owner",
          "Owner Email",
          "Sender Account",
          "Campaign Status",
          "Recipients",
          "Attempted Sends",
          "SMTP Accepted",
          "Confirmed Deliveries",
          "Bounces",
          "Replies Retrieved",
          "Failed Operations",
          "Created",
          "Last Activity",
        ],
        ...filteredCampaignRows.map((row) => [
          row.campaign.id,
          row.campaign.name,
          row.workspace.workspaceName,
          row.workspace.workspaceId,
          row.workspace.ownerName,
          row.workspace.ownerEmail,
          row.sender ? `${row.sender.name} (${row.sender.from_email})` : "Not assigned",
          row.campaign.status,
          String(row.recipientCount),
          String(row.attemptedSends),
          String(row.acceptedSends),
          "Not tracked",
          "Not tracked",
          String(row.repliesRetrieved),
          String(row.failedOperations),
          row.createdAt,
          row.lastActivityAt,
        ]),
      ];
      downloadCsv("clientol-demo-outreach-campaigns.csv", rows);
      setToast(
        `Exported ${filteredCampaignRows.length} filtered demo campaign monitoring records to CSV.`
      );
      return;
    }
    if (view === "senders") {
      const rows: string[][] = [
        [
          "Sender ID",
          "Sender Name",
          "Workspace",
          "Owner",
          "From Email",
          "Provider",
          "Connection Status",
          "Account Status",
          "Identity Status",
          "Operational Status",
          "Marked For Review",
          "Last Successful Connection",
          "Last Send Activity",
          "Failed Send Count",
          "Open Events",
        ],
        ...filteredSenderRows.map((row) => [
          row.account.id,
          row.account.name,
          row.workspace.workspaceName,
          row.workspace.ownerName,
          row.account.from_email,
          "SMTP",
          row.account.connection_status,
          row.account.account_status,
          row.account.identity_status,
          row.operationalStatus,
          row.review?.marked ? "Yes" : "No",
          row.account.last_success_at ?? "Not available",
          row.lastSendActivityAt ?? "Not available",
          String(row.failedSendCount),
          String(row.openEventCount),
        ]),
      ];
      downloadCsv("clientol-demo-outreach-senders.csv", rows);
      setToast(
        `Exported ${filteredSenderRows.length} demo sender monitoring records to CSV.`
      );
      return;
    }
    const rows: string[][] = [
      [
        "Event ID",
        "Event Type",
        "Severity",
        "Status",
        "Timestamp",
        "Workspace",
        "Campaign",
        "Sender Account",
        "Safe Error Summary",
        "Reviewed At",
      ],
      ...filteredEventRows.map((row) => [
        row.event.id,
        EVENT_TYPE_LABELS[row.event.type],
        row.event.severity,
        row.event.status,
        row.event.timestamp,
        row.workspace.workspaceName,
        row.campaignName ?? "",
        row.senderName ?? "",
        row.event.safeError,
        row.event.reviewedAt ?? "",
      ]),
    ];
    downloadCsv("clientol-demo-operational-events.csv", rows);
    setToast(
      `Exported ${filteredEventRows.length} demo operational event records to CSV.`
    );
  };

  const handleExportCampaignActivity = () => {
    if (!selectedCampaignRow) return;
    const row = selectedCampaignRow;
    const replyActivity = getCampaignReplyActivity(store, row.campaign.id);
    const events = getCampaignEvents(store, row.campaign.id);
    const audit = getAuditEntries(store, "campaign", row.campaign.id);
    const lines: string[][] = [
      ["Campaign activity export (demo / simulated)"],
      ["Campaign ID", row.campaign.id],
      ["Campaign Name", row.campaign.name],
      ["Workspace", row.workspace.workspaceName],
      ["Owner", `${row.workspace.ownerName} (${row.workspace.ownerEmail})`],
      ["Campaign Status", row.campaign.status],
      ["Sender", row.sender ? `${row.sender.name} (${row.sender.from_email})` : "Not assigned"],
      ["Recipients", String(row.recipientCount)],
      ["Attempted Sends", String(row.attemptedSends)],
      ["SMTP Accepted", String(row.acceptedSends)],
      ["Confirmed Deliveries", "Not tracked"],
      ["Bounces", "Not tracked"],
      ["Replies Retrieved", String(row.repliesRetrieved)],
      ["Failed Operations", String(row.failedOperations)],
      ["Created", row.createdAt],
      ["Last Activity", row.lastActivityAt],
      [],
      ["Recipients"],
      [
        "Recipient ID",
        "Recipient Name",
        "Email",
        "Recipient Status",
        "Exclusion Reason",
        "Last Reply At",
        "Updated At",
      ],
      ...row.recipients.map((recipient) => [
        recipient.id,
        recipient.recipient_name,
        recipient.email,
        recipient.status,
        recipient.exclusion_reason ?? "",
        recipient.last_reply_at ?? "",
        recipient.updated_at,
      ]),
      [],
      ["Replies / conversations (references only; no message body)"],
      ["Conversation ID", "Subject", "Conversation Status", "Last Inbound", "Classifications"],
      ...replyActivity.map((item) => [
        item.conversation.id,
        item.conversation.subject,
        item.conversation.status,
        item.conversation.last_inbound_at ?? "",
        item.classifications.map((c) => c.category).join("; "),
      ]),
      [],
      ["Operational events"],
      ["Event ID", "Type", "Severity", "Status", "Timestamp", "Safe Error"],
      ...events.map((event) => [
        event.id,
        EVENT_TYPE_LABELS[event.type],
        event.severity,
        event.status,
        event.timestamp,
        event.safeError,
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
    downloadCsv(
      `clientol-demo-campaign-${row.campaign.id}-activity.csv`,
      lines
    );
    setToast("Exported selected campaign operational activity to CSV.");
  };

  const openCampaignConfirm = (
    mode: Exclude<ConfirmMode, "sender_disable" | "sender_enable" | "sender_review" | "sender_clear_review">
  ) => {
    setReason("");
    setNote("");
    setErrorMessage(null);
    setConfirmMode(mode);
  };

  const openSenderConfirm = (
    mode: "sender_disable" | "sender_enable" | "sender_review" | "sender_clear_review"
  ) => {
    setReason("");
    setNote("");
    setErrorMessage(null);
    setConfirmMode(mode);
  };

  const handleConfirm = () => {
    let result;
    if (confirmMode === "pause") {
      if (!selectedCampaignRow) return;
      result = campaignOperations.pause(
        selectedCampaignRow.campaign.id,
        adminIdentity,
        reason,
        note
      );
    } else if (confirmMode === "resume") {
      if (!selectedCampaignRow) return;
      result = campaignOperations.resume(
        selectedCampaignRow.campaign.id,
        adminIdentity,
        note
      );
    } else if (confirmMode === "cancel") {
      if (!selectedCampaignRow) return;
      result = campaignOperations.cancel(
        selectedCampaignRow.campaign.id,
        adminIdentity,
        reason,
        note
      );
    } else if (confirmMode === "sender_disable") {
      if (!selectedSenderRow) return;
      result = senderOperations.disable(
        selectedSenderRow.account.id,
        adminIdentity,
        reason,
        note
      );
    } else if (confirmMode === "sender_enable") {
      if (!selectedSenderRow) return;
      result = senderOperations.enable(
        selectedSenderRow.account.id,
        adminIdentity,
        note
      );
    } else if (confirmMode === "sender_review") {
      if (!selectedSenderRow) return;
      result = senderOperations.markForReview(
        selectedSenderRow.account.id,
        adminIdentity,
        reason
      );
    } else if (confirmMode === "sender_clear_review") {
      if (!selectedSenderRow) return;
      result = senderOperations.clearReview(
        selectedSenderRow.account.id,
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
    setToast(result.message ?? "Demo state updated.");
  };

  const handleSaveCampaignNote = () => {
    if (!selectedCampaignRow) return;
    const result = campaignOperations.addNote(
      selectedCampaignRow.campaign.id,
      adminIdentity,
      campaignNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save campaign note.");
      return;
    }
    setCampaignNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal campaign note saved.");
  };

  const handleSaveSenderNote = () => {
    if (!selectedSenderRow) return;
    const result = senderOperations.addNote(
      selectedSenderRow.account.id,
      adminIdentity,
      senderNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save sender note.");
      return;
    }
    setSenderNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal sender note saved.");
  };

  const handleSaveEventNote = () => {
    if (!selectedEventRow) return;
    const result = operationalEventOperations.addNote(
      selectedEventRow.event.id,
      adminIdentity,
      eventNote
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to save event note.");
      return;
    }
    setEventNote("");
    setErrorMessage(null);
    setToast(result.message ?? "Internal event note saved.");
  };

  const handleMarkEventReviewed = (eventId: string) => {
    const result = operationalEventOperations.markReviewed(
      eventId,
      adminIdentity
    );
    if (!result.ok) {
      setErrorMessage(result.error ?? "Unable to mark event reviewed.");
      return;
    }
    setErrorMessage(null);
    setToast(result.message ?? "Demo operational event marked reviewed.");
  };

  const confirmTitle =
    confirmMode === "pause"
      ? "Pause demo campaign"
      : confirmMode === "resume"
        ? "Resume demo campaign"
        : confirmMode === "cancel"
          ? "Cancel demo campaign"
          : confirmMode === "sender_disable"
            ? "Disable demo sender account"
            : confirmMode === "sender_enable"
              ? "Enable demo sender account"
              : confirmMode === "sender_review"
                ? "Mark sender for review"
                : "Clear sender review flag";

  const confirmDescription =
    confirmMode === "pause"
      ? "Sets the campaign status to paused in shared demo state. Further simulated execution is blocked while paused; historical campaign, recipient, message and conversation records are preserved."
      : confirmMode === "resume"
        ? "Sets the campaign status to active again in shared demo state. Simulated execution eligibility is restored where campaign prerequisites are met. No real email is sent."
        : confirmMode === "cancel"
          ? "Sets the campaign status to cancelled in shared demo state. Further simulated execution is blocked; historical campaign, recipient, message and conversation records are preserved and no messages or conversations are deleted."
          : confirmMode === "sender_disable"
            ? "Marks the sender account suspended/disabled in shared demo state. Future simulated campaign execution using this sender is blocked; historical activity is preserved. No real SMTP provider account is disconnected."
            : confirmMode === "sender_enable"
              ? "Marks the sender account active again in shared demo state. No connectivity test is performed, sender identity remains not verified, and no real provider connection is claimed."
              : confirmMode === "sender_review"
                ? "Sets an Admin-only review flag on the sender account with reason and timestamp. It does not change connection state or claim a real provider repair."
                : "Clears the Admin-only sender review flag in shared demo state.";

  const selectedCampaignEvents = selectedCampaignRow
    ? getCampaignEvents(store, selectedCampaignRow.campaign.id)
    : [];
  const selectedCampaignReplies = selectedCampaignRow
    ? getCampaignReplyActivity(store, selectedCampaignRow.campaign.id)
    : [];
  const selectedCampaignAudit = selectedCampaignRow
    ? getAuditEntries(store, "campaign", selectedCampaignRow.campaign.id)
    : [];
  const selectedCampaignNotes = selectedCampaignRow
    ? getCampaignNotes(store, selectedCampaignRow.campaign.id)
    : [];
  const selectedSenderEvents = selectedSenderRow
    ? getSenderEvents(store, selectedSenderRow.account.id)
    : [];
  const selectedSenderAudit = selectedSenderRow
    ? getAuditEntries(store, "sender", selectedSenderRow.account.id)
    : [];
  const selectedSenderNotes = selectedSenderRow
    ? getSenderNotes(store, selectedSenderRow.account.id)
    : [];
  const selectedEventAudit = selectedEventRow
    ? getAuditEntries(store, "operational_event", selectedEventRow.event.id)
    : [];

  return (
    <AdminShell
      title="Outreach & Delivery Monitoring"
      subtitle="Platform-wide campaign, sender infrastructure, delivery and operational failure monitoring."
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
                  Outreach &amp; Delivery Monitoring
                </h1>
                <AdminStatusPill tone="indigo">Demo / simulated</AdminStatusPill>
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                Operational monitoring of customer campaigns, sender
                infrastructure, sending activity, reply retrieval and simulated
                failures · {range.label}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                This is not a customer campaign management page. No real email,
                SMTP/IMAP provider or delivery receipt system is connected in
                this frontend demo.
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
                  aria-label="Outreach monitoring date range"
                  value={rangeKey}
                  onChange={(event) =>
                    updateParams({
                      range:
                        event.target.value === "12m"
                          ? null
                          : event.target.value,
                      from: null,
                      to: null,
                    })
                  }
                  className={adminSelectClass}
                >
                  {OUTREACH_RANGE_OPTIONS.map((option) => (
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
                      aria-label="Outreach range from date"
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
                      aria-label="Outreach range to date"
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
                placeholder={
                  view === "campaigns"
                    ? "Search campaign, ID, customer, workspace or sender"
                    : view === "senders"
                      ? "Search sender, email, workspace or owner"
                      : "Search events, customer, campaign or sender"
                }
                aria-label={
                  view === "campaigns"
                    ? "Search campaigns"
                    : view === "senders"
                      ? "Search sender accounts"
                      : "Search operational events"
                }
                className="w-64 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs outline-none focus:border-[#4F46E5]"
              />
              <button
                type="button"
                onClick={() => {
                  refreshDemoStore();
                  setRefreshedAt(new Date().toLocaleTimeString("en-GB"));
                  setToast("Outreach demo state refreshed from shared demo store.");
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
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-[11px] leading-relaxed text-[#4338CA]">
          <p className="font-bold">Demo monitoring scope & delivery definitions</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              Attempted sends, SMTP-accepted demo sends, failed recipient
              records and replies are derived from the shared demo campaign,
              recipient and conversation records.
            </li>
            <li>
              Confirmed inbox delivery and bounce receipts are not tracked by the
              demo model and are shown as Not tracked. SMTP acceptance is not
              confirmed delivery.
            </li>
            <li>
              Operational events are simulated demo records; no live provider
              health check, SMTP/IMAP repair or real message delivery exists.
              Admin actions update shared demo state only.
            </li>
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <AdminMetricCard
            label="Total Campaigns"
            value={summary.totalCampaigns}
            filterHref="/super-admin/outreach?view=campaigns"
            tone="indigo"
            hint={`Campaigns created in ${range.label}`}
          />
          <AdminMetricCard
            label="Active Campaigns"
            value={summary.activeCampaigns}
            filterHref="/super-admin/outreach?view=campaigns&status=active"
            tone="green"
            hint="Campaign status active"
          />
          <AdminMetricCard
            label="Completed Campaigns"
            value={summary.completedCampaigns}
            filterHref="/super-admin/outreach?view=campaigns&status=completed"
            tone="slate"
            hint="Campaign status completed"
          />
          <AdminMetricCard
            label="Paused Campaigns"
            value={summary.pausedCampaigns}
            filterHref="/super-admin/outreach?view=campaigns&status=paused"
            tone="amber"
            hint="Campaign status paused"
          />
          <AdminMetricCard
            label="Failed Campaigns"
            value="Not tracked"
            tone="slate"
            hint="Campaign model has no failed status"
            title="The existing campaign model has no failed status; failed recipient records and operational events are shown separately."
          />
          <AdminMetricCard
            label="Total Emails Sent"
            value={summary.totalEmailsAttempted.toLocaleString("en-US")}
            filterHref="/super-admin/outreach?view=campaigns&sort=attempted_desc"
            tone="indigo"
            hint="Attempted demo sends"
          />
          <AdminMetricCard
            label="SMTP Accepted"
            value={summary.smtpAcceptedSends.toLocaleString("en-US")}
            filterHref="/super-admin/outreach?view=campaigns&sort=attempted_desc"
            tone="indigo"
            hint="Accepted by simulated SMTP; not delivery"
          />
          <AdminMetricCard
            label="Delivery Confirmations"
            value="Not tracked"
            tone="slate"
            hint="No inbox delivery receipts in demo"
            title="Confirmed inbox delivery is not tracked in the demo model."
          />
          <AdminMetricCard
            label="Bounced Emails"
            value="Not tracked"
            tone="slate"
            hint="No bounce receipts in demo model"
            title="Bounce receipts are not tracked in the demo model."
          />
          <AdminMetricCard
            label="Replies Retrieved"
            value={summary.repliesRetrieved.toLocaleString("en-US")}
            filterHref="/super-admin/outreach?view=campaigns&operation=replies"
            tone="green"
            hint="Simulated demo conversations with inbound reply"
          />
          <AdminMetricCard
            label="Failed Sending Operations"
            value={summary.failedSendingOperations.toLocaleString("en-US")}
            filterHref="/super-admin/outreach?view=events"
            tone="red"
            hint="Failed recipients + simulated send/auth/execution events"
          />
          <AdminMetricCard
            label="Open Operational Events"
            value={summary.openOperationalEvents.toLocaleString("en-US")}
            filterHref="/super-admin/outreach?view=events&eventStatus=open"
            tone="amber"
            hint={`Simulated events in ${range.label}`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
          {(
            [
              { key: "campaigns", label: `Campaigns (${filteredCampaignRows.length})` },
              { key: "senders", label: `Sender accounts (${filteredSenderRows.length})` },
              { key: "events", label: `Operational events (${filteredEventRows.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => switchView(tab.key)}
              className={`rounded-lg px-3 py-2 text-[11px] font-bold cursor-pointer ${
                view === tab.key
                  ? "bg-[#4F46E5] text-white"
                  : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
              }`}
            >
              {tab.label}
            </button>
          ))}
          <p className="ml-auto text-[10px] text-[#94A3B8]">
            {view === "senders"
              ? "Date range applies to campaign metrics and operational events; sender accounts are a current snapshot."
              : "All values are simulated demo records from the shared store."}
          </p>
        </div>

        {view === "campaigns" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Campaign status
                  </label>
                  <select
                    aria-label="Filter campaigns by status"
                    value={statusFilter}
                    onChange={(event) =>
                      updateParams({ status: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All statuses</option>
                    {CAMPAIGN_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {adminFormatStatus(status)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Customer / workspace
                  </label>
                  <select
                    aria-label="Filter campaigns by workspace"
                    value={workspaceFilter}
                    onChange={(event) =>
                      updateParams({ workspace: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All customers / workspaces</option>
                    {workspaceOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sender account
                  </label>
                  <select
                    aria-label="Filter campaigns by sender account"
                    value={senderFilter}
                    onChange={(event) =>
                      updateParams({ senderFilter: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All sender accounts</option>
                    {senderOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                    <option value="none">No sender assigned</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Delivery / operation
                  </label>
                  <select
                    aria-label="Filter campaigns by delivery or operation status"
                    value={operationFilter}
                    onChange={(event) =>
                      updateParams({ operation: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    {OPERATION_FILTERS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Sort by
                  </label>
                  <select
                    aria-label="Sort campaigns"
                    value={sort}
                    onChange={(event) =>
                      updateParams({ sort: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    {CAMPAIGN_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(
                        `${pathname}${view === "campaigns" ? "" : "?view=campaigns"}`,
                        { scroll: false }
                      )
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredCampaignRows.length} of {allCampaignRows.length} demo
                campaigns shown · {range.label}
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1950px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Campaign / ID</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3">Sender account</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Recipients</th>
                    <th className="px-3 py-3">Attempted</th>
                    <th className="px-3 py-3">SMTP accepted</th>
                    <th className="px-3 py-3">Confirmed deliveries</th>
                    <th className="px-3 py-3">Bounces</th>
                    <th className="px-3 py-3">Replies</th>
                    <th className="px-3 py-3">Failed ops</th>
                    <th className="px-3 py-3">Created</th>
                    <th className="px-3 py-3">Last activity</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {campaignPageRows.map((row) => {
                    const canPause = ["active", "scheduled"].includes(
                      row.campaign.status
                    );
                    const canResume = row.campaign.status === "paused";
                    const canCancel = !["cancelled", "completed"].includes(
                      row.campaign.status
                    );
                    return (
                      <tr key={row.campaign.id} className="hover:bg-[#FAFAFF]">
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => openCampaign(row.campaign.id)}
                            className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                          >
                            {row.campaign.name}
                          </button>
                          <p className="font-mono text-[10px] text-[#64748B]">
                            {row.campaign.id}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-[#111827]">
                            {row.workspace.workspaceName}
                          </p>
                          <p className="font-mono text-[10px] text-[#64748B]">
                            {row.workspace.workspaceId}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-[#111827]">
                            {row.workspace.ownerName}
                          </p>
                          <p className="text-[10px] text-[#64748B]">
                            {row.workspace.ownerEmail}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          {row.sender ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openSender(row.sender!.id)}
                                className="text-left font-medium text-[#4F46E5] hover:underline cursor-pointer"
                              >
                                {row.sender.name}
                              </button>
                              <p className="text-[10px] text-[#64748B]">
                                {row.sender.from_email}
                              </p>
                            </>
                          ) : (
                            <span className="text-[10px] text-[#94A3B8]">
                              Not assigned
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <AdminStatusPill
                            tone={campaignTone(row.campaign.status)}
                          >
                            {adminFormatStatus(row.campaign.status)}
                          </AdminStatusPill>
                          {row.openEventCount > 0 ? (
                            <p className="mt-1 text-[10px] font-semibold text-[#B45309]">
                              {row.openEventCount} open event
                              {row.openEventCount === 1 ? "" : "s"}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {row.recipientCount.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {row.attemptedSends.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {row.acceptedSends.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-3 text-[10px] text-[#94A3B8]">
                          Not tracked
                        </td>
                        <td className="px-3 py-3 text-[10px] text-[#94A3B8]">
                          Not tracked
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {row.repliesRetrieved.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {row.failedOperations.toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {adminFormatDateTime(row.createdAt)}
                        </td>
                        <td className="px-3 py-3 text-[#475569]">
                          {adminFormatDateTime(row.lastActivityAt)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            <AdminActionButton
                              onClick={() => openCampaign(row.campaign.id)}
                            >
                              View
                            </AdminActionButton>
                            {canPause ? (
                              <AdminActionButton
                                tone="danger"
                                onClick={() => {
                                  openCampaign(row.campaign.id);
                                  openCampaignConfirm("pause");
                                }}
                              >
                                Pause
                              </AdminActionButton>
                            ) : null}
                            {canResume ? (
                              <AdminActionButton
                                tone="success"
                                onClick={() => {
                                  openCampaign(row.campaign.id);
                                  openCampaignConfirm("resume");
                                }}
                              >
                                Resume
                              </AdminActionButton>
                            ) : null}
                            {canCancel ? (
                              <AdminActionButton
                                tone="danger"
                                onClick={() => {
                                  openCampaign(row.campaign.id);
                                  openCampaignConfirm("cancel");
                                }}
                              >
                                Cancel
                              </AdminActionButton>
                            ) : null}
                            <AdminActionButton
                              onClick={() =>
                                openCampaign(row.campaign.id, "notes")
                              }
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
              {filteredCampaignRows.length === 0 ? (
                <AdminEmptyState
                  icon="campaign"
                  title="No campaigns match these filters"
                  description="Seeded demo campaigns are dated Feb–Mar 2026; choose Last 12 months or a custom range covering those dates, or clear filters."
                  onClear={() => router.replace(pathname, { scroll: false })}
                />
              ) : null}
            </div>

            <AdminPagination
              page={campaignPage}
              pageCount={campaignPageCount}
              total={filteredCampaignRows.length}
              pageSize={PAGE_SIZE}
              onPage={(next) => updateParams({ page: String(next) }, false)}
            />
          </>
        ) : null}

        {view === "senders" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#64748B]">
                  {filteredSenderRows.length} of {allSenderRows.length} demo
                  sender account records · no SMTP passwords, app passwords,
                  OAuth tokens or API keys are stored or displayed.
                </p>
                {search ? (
                  <button
                    type="button"
                    onClick={() => updateParams({ search: null })}
                    className="rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear search
                  </button>
                ) : null}
              </div>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1600px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Sender account</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Email address</th>
                    <th className="px-3 py-3">Provider</th>
                    <th className="px-3 py-3">Connection status</th>
                    <th className="px-3 py-3">Verification / configuration</th>
                    <th className="px-3 py-3">Last successful connection</th>
                    <th className="px-3 py-3">Last send activity</th>
                    <th className="px-3 py-3">Failed sends</th>
                    <th className="px-3 py-3">Operational status</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredSenderRows.map((row) => (
                    <tr key={row.account.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openSender(row.account.id)}
                          className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {row.account.name}
                        </button>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.account.id}
                        </p>
                        {row.review?.marked ? (
                          <AdminStatusPill tone="amber">
                            Marked for review
                          </AdminStatusPill>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.workspaceName}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.workspace.ownerName} · {row.workspace.ownerEmail}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        <p>{row.account.from_email}</p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.account.from_name ?? "No sender name"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        <p>SMTP</p>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.account.smtp_host}:{row.account.smtp_port}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={
                            row.account.connection_status === "connected"
                              ? "green"
                              : row.account.connection_status === "failed"
                                ? "red"
                                : "slate"
                          }
                        >
                          {adminFormatStatus(row.account.connection_status)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[10px] text-[#475569]">
                        <p>
                          Identity: {adminFormatStatus(row.account.identity_status)}
                        </p>
                        <p>
                          Account: {adminFormatStatus(row.account.account_status)} · auth{" "}
                          {row.account.auth_mode} ·{" "}
                          {row.account.has_credentials
                            ? "credential stored"
                            : "no credential"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.account.last_success_at
                          ? adminFormatDateTime(row.account.last_success_at)
                          : "Not available"}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.lastSendActivityAt
                          ? adminFormatDateTime(row.lastSendActivityAt)
                          : "Not available"}
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {row.failedSendCount.toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={senderTone(row.operationalStatus)}>
                          {SENDER_OPERATIONAL_LABELS[row.operationalStatus]}
                        </AdminStatusPill>
                        <p className="mt-1 text-[10px] text-[#94A3B8]">
                          Simulated demo record
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <AdminActionButton
                            onClick={() => openSender(row.account.id)}
                          >
                            View
                          </AdminActionButton>
                          <AdminActionButton
                            onClick={() =>
                              openSender(row.account.id, "activity")
                            }
                          >
                            Activity
                          </AdminActionButton>
                          {row.account.account_status === "active" ? (
                            <AdminActionButton
                              tone="danger"
                              onClick={() => {
                                openSender(row.account.id);
                                openSenderConfirm("sender_disable");
                              }}
                            >
                              Disable
                            </AdminActionButton>
                          ) : (
                            <AdminActionButton
                              tone="success"
                              onClick={() => {
                                openSender(row.account.id);
                                openSenderConfirm("sender_enable");
                              }}
                            >
                              Enable
                            </AdminActionButton>
                          )}
                          {row.review?.marked ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => {
                                openSender(row.account.id);
                                openSenderConfirm("sender_clear_review");
                              }}
                            >
                              Clear review
                            </AdminActionButton>
                          ) : (
                            <AdminActionButton
                              onClick={() => {
                                openSender(row.account.id);
                                openSenderConfirm("sender_review");
                              }}
                            >
                              Mark review
                            </AdminActionButton>
                          )}
                          <AdminActionButton
                            onClick={() => openSender(row.account.id, "notes")}
                          >
                            Note
                          </AdminActionButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredSenderRows.length === 0 ? (
                <AdminEmptyState
                  icon="alternate_email"
                  title="No sender accounts match this search"
                  description="Try a different sender name, email address, workspace or owner."
                  onClear={() => updateParams({ search: null })}
                />
              ) : null}
            </div>
          </>
        ) : null}

        {view === "events" ? (
          <>
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Event status
                  </label>
                  <select
                    aria-label="Filter operational events by status"
                    value={eventStatusFilter}
                    onChange={(event) =>
                      updateParams({ eventStatus: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All statuses</option>
                    <option value="open">Open</option>
                    <option value="reviewed">Reviewed</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                    Severity
                  </label>
                  <select
                    aria-label="Filter operational events by severity"
                    value={eventSeverityFilter}
                    onChange={(event) =>
                      updateParams({ eventSeverity: event.target.value })
                    }
                    className={adminSelectClass}
                  >
                    <option value="all">All severities</option>
                    {SEVERITIES.map((severity) => (
                      <option key={severity} value={severity}>
                        {adminFormatStatus(severity)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() =>
                      router.replace(`${pathname}?view=events`, {
                        scroll: false,
                      })
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] px-2.5 py-2 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
              <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                {filteredEventRows.length} simulated demo operational events
                shown · {range.label}. No live provider telemetry exists.
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white">
              <table className="w-full min-w-[1450px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E5E7EB] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-3 py-3">Event type</th>
                    <th className="px-3 py-3">Customer / workspace</th>
                    <th className="px-3 py-3">Campaign / sender reference</th>
                    <th className="px-3 py-3">Severity</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Timestamp</th>
                    <th className="px-3 py-3">Safe error summary</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredEventRows.map((row) => (
                    <tr key={row.event.id} className="hover:bg-[#FAFAFF]">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => openEvent(row.event.id)}
                          className="text-left font-bold text-[#111827] hover:text-[#4F46E5] cursor-pointer"
                        >
                          {EVENT_TYPE_LABELS[row.event.type]}
                        </button>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {row.event.id}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-[#111827]">
                          {row.workspace.workspaceName}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.workspace.ownerName}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-[#475569]">
                        <p>Campaign: {row.campaignName ?? "Not linked"}</p>
                        <p>Sender: {row.senderName ?? "Not linked"}</p>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill tone={severityTone(row.event.severity)}>
                          {adminFormatStatus(row.event.severity)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3">
                        <AdminStatusPill
                          tone={row.event.status === "open" ? "amber" : "green"}
                        >
                          {adminFormatStatus(row.event.status)}
                        </AdminStatusPill>
                      </td>
                      <td className="px-3 py-3 text-[#475569]">
                        {adminFormatDateTime(row.event.timestamp)}
                      </td>
                      <td className="max-w-[260px] px-3 py-3 text-[11px] text-[#475569]">
                        <p className="font-medium text-[#111827]">
                          {row.event.summary}
                        </p>
                        <p className="text-[10px] text-[#64748B]">
                          {row.event.safeError}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          <AdminActionButton
                            onClick={() => openEvent(row.event.id)}
                          >
                            View
                          </AdminActionButton>
                          {row.event.status === "open" ? (
                            <AdminActionButton
                              tone="success"
                              onClick={() => handleMarkEventReviewed(row.event.id)}
                              title="Marks this demo event reviewed; does not repair real infrastructure"
                            >
                              Mark reviewed
                            </AdminActionButton>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredEventRows.length === 0 ? (
                <AdminEmptyState
                  icon="report"
                  title="No operational events match these filters"
                  description="Try clearing filters, widening the date range or searching a different event, workspace, campaign or sender."
                  onClear={() =>
                    router.replace(`${pathname}?view=events`, {
                      scroll: false,
                    })
                  }
                />
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {selectedCampaignRow ? (
        <AdminDrawer
          title={selectedCampaignRow.campaign.name}
          subtitle={`${selectedCampaignRow.campaign.id} · ${selectedCampaignRow.workspace.workspaceName} · ${adminFormatStatus(selectedCampaignRow.campaign.status)}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "execution", label: "Execution history" },
                  { key: "notes", label: "Internal notes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setCampaignTab(tab.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    campaignTab === tab.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {["active", "scheduled"].includes(
                selectedCampaignRow.campaign.status
              ) ? (
                <button
                  type="button"
                  onClick={() => openCampaignConfirm("pause")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Pause
                </button>
              ) : null}
              {selectedCampaignRow.campaign.status === "paused" ? (
                <button
                  type="button"
                  onClick={() => openCampaignConfirm("resume")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Resume
                </button>
              ) : null}
              {!["cancelled", "completed"].includes(
                selectedCampaignRow.campaign.status
              ) ? (
                <button
                  type="button"
                  onClick={() => openCampaignConfirm("cancel")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Stop / cancel
                </button>
              ) : null}
              {selectedCampaignRow.workspace.customerHref ? (
                <Link
                  href={selectedCampaignRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
              <Link
                href={selectedCampaignRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
              {selectedCampaignRow.sender ? (
                <Link
                  href={`/super-admin/outreach?view=senders&senderDrawer=${selectedCampaignRow.sender.id}`}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Sender Account
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => setCampaignTab("notes")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Add internal note
              </button>
              <button
                type="button"
                onClick={handleExportCampaignActivity}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Export activity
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

          {campaignTab === "overview" ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <AdminStatusPill
                  tone={campaignTone(selectedCampaignRow.campaign.status)}
                >
                  Campaign:{" "}
                  {adminFormatStatus(selectedCampaignRow.campaign.status)}
                </AdminStatusPill>
                <AdminStatusPill tone="slate">
                  Revision {selectedCampaignRow.campaign.revision}
                </AdminStatusPill>
                <AdminStatusPill tone="indigo">Simulated demo record</AdminStatusPill>
                {selectedCampaignRow.openEventCount > 0 ? (
                  <AdminStatusPill tone="amber">
                    {selectedCampaignRow.openEventCount} open operational event
                    {selectedCampaignRow.openEventCount === 1 ? "" : "s"}
                  </AdminStatusPill>
                ) : null}
              </div>

              <AdminSection title="Campaign overview">
                <AdminDetailRow
                  label="Campaign name"
                  value={selectedCampaignRow.campaign.name}
                />
                <AdminDetailRow
                  label="Campaign ID"
                  value={selectedCampaignRow.campaign.id}
                />
                <AdminDetailRow
                  label="Workspace / customer"
                  value={`${selectedCampaignRow.workspace.workspaceName} · ${selectedCampaignRow.workspace.workspaceId}`}
                />
                <AdminDetailRow
                  label="Owner"
                  value={`${selectedCampaignRow.workspace.ownerName} · ${selectedCampaignRow.workspace.ownerEmail}`}
                />
                <AdminDetailRow
                  label="Campaign status"
                  value={adminFormatStatus(selectedCampaignRow.campaign.status)}
                />
                <AdminDetailRow
                  label="Creation date"
                  value={adminFormatDateTime(selectedCampaignRow.campaign.created_at)}
                />
                <AdminDetailRow
                  label="Last activity"
                  value={adminFormatDateTime(selectedCampaignRow.lastActivityAt)}
                />
              </AdminSection>

              <AdminSection title="Sending activity">
                <AdminDetailRow
                  label="Recipients"
                  value={selectedCampaignRow.recipientCount.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Attempted sends"
                  value={selectedCampaignRow.attemptedSends.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="SMTP accepted (demo)"
                  value={selectedCampaignRow.acceptedSends.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Failed recipient records"
                  value={selectedCampaignRow.failedSends.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Blocked / excluded"
                  value={selectedCampaignRow.blockedOrExcluded.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Pending / approved"
                  value={selectedCampaignRow.pendingOrApproved.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Submitted at"
                  value={
                    selectedCampaignRow.campaign.submitted_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.submitted_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Approved at"
                  value={
                    selectedCampaignRow.campaign.approved_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.approved_at)
                      : null
                  }
                />
              </AdminSection>

              <AdminSection title="Delivery information">
                <AdminDetailRow
                  label="Confirmed inbox delivery"
                  value={null}
                  unavailable="Not tracked — no delivery receipts in demo model"
                />
                <AdminDetailRow
                  label="Bounces"
                  value={null}
                  unavailable="Not tracked — no bounce receipts in demo model"
                />
                <AdminDetailRow
                  label="Failed recipient records"
                  value={selectedCampaignRow.failedSends.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Latest approval"
                  value={
                    selectedCampaignRow.campaign.latest_approval
                      ? `${adminFormatStatus(selectedCampaignRow.campaign.latest_approval.status)} · ${adminFormatDateTime(selectedCampaignRow.campaign.latest_approval.decided_at)}`
                      : null
                  }
                />
                <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
                  SMTP acceptance is not confirmed inbox delivery. Delivery
                  receipts and bounce telemetry are unavailable in this
                  frontend demo; no delivery confirmation is fabricated.
                </p>
              </AdminSection>

              <AdminSection title="Reply activity">
                <AdminDetailRow
                  label="Replies retrieved"
                  value={selectedCampaignRow.repliesRetrieved.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Positive replies (demo)"
                  value={selectedCampaignRow.positiveReplies.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Negative replies (demo)"
                  value={selectedCampaignRow.negativeReplies.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Classifications"
                  value={selectedCampaignRow.classificationCount.toLocaleString("en-US")}
                />
                {selectedCampaignReplies.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#94A3B8]">
                    No linked demo conversations or reply classifications for
                    this campaign.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {selectedCampaignReplies.map((item) => (
                      <div
                        key={item.conversation.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {item.conversation.subject}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {item.conversation.id}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          Conversation status:{" "}
                          {adminFormatStatus(item.conversation.status)} · Last
                          inbound:{" "}
                          {item.conversation.last_inbound_at
                            ? adminFormatDateTime(item.conversation.last_inbound_at)
                            : "Not available"}
                        </p>
                        {item.classifications.length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {item.classifications.map((classification) => (
                              <AdminStatusPill
                                key={classification.id}
                                tone={
                                  classification.category === "positive_interest"
                                    ? "green"
                                    : ["negative_response", "unsubscribe", "complaint"].includes(
                                          classification.category
                                        )
                                      ? "red"
                                      : "amber"
                                }
                              >
                                {adminFormatStatus(classification.category)}
                                {classification.confidence !== null
                                  ? ` · ${Math.round(classification.confidence * 100)}%`
                                  : ""}
                              </AdminStatusPill>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-1 text-[10px] text-[#94A3B8]">
                            No reply classification recorded.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                  No dedicated Admin conversation view exists in this demo.
                  Conversation references and classification summaries are shown
                  here only; message bodies are not exposed through an
                  unprotected Admin route. Replies are simulated demo records,
                  not real customer responses.
                </p>
              </AdminSection>

              <AdminSection title="Sender information">
                {selectedCampaignRow.sender ? (
                  <>
                    <AdminDetailRow
                      label="Sender account"
                      value={selectedCampaignRow.sender.name}
                    />
                    <AdminDetailRow
                      label="From email"
                      value={selectedCampaignRow.sender.from_email}
                    />
                    <AdminDetailRow
                      label="Provider / type"
                      value={`SMTP · ${selectedCampaignRow.sender.smtp_host}:${selectedCampaignRow.sender.smtp_port}`}
                    />
                    <AdminDetailRow
                      label="Connection state"
                      value={adminFormatStatus(
                        selectedCampaignRow.sender.connection_status
                      )}
                    />
                    <AdminDetailRow
                      label="Account status"
                      value={adminFormatStatus(
                        selectedCampaignRow.sender.account_status
                      )}
                    />
                    <AdminDetailRow
                      label="Sender identity"
                      value={adminFormatStatus(
                        selectedCampaignRow.sender.identity_status
                      )}
                    />
                    <AdminDetailRow
                      label="Last success"
                      value={
                        selectedCampaignRow.sender.last_success_at
                          ? adminFormatDateTime(
                              selectedCampaignRow.sender.last_success_at
                            )
                          : null
                      }
                    />
                    <AdminDetailRow
                      label="Sender health"
                      value={null}
                      unavailable="Not tracked separately — connection status shown above"
                    />
                  </>
                ) : (
                  <p className="text-[11px] text-[#94A3B8]">
                    No sender account is assigned to this campaign.
                  </p>
                )}
              </AdminSection>
            </>
          ) : null}

          {campaignTab === "execution" ? (
            <>
              <AdminSection title="Execution history">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Campaign lifecycle timestamps from the shared demo record and
                  Admin intervention audit entries. No real email execution
                  occurred.
                </p>
                <AdminDetailRow
                  label="Campaign created"
                  value={adminFormatDateTime(selectedCampaignRow.campaign.created_at)}
                />
                <AdminDetailRow
                  label="Submitted"
                  value={
                    selectedCampaignRow.campaign.submitted_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.submitted_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Approved"
                  value={
                    selectedCampaignRow.campaign.approved_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.approved_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Paused"
                  value={
                    selectedCampaignRow.campaign.paused_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.paused_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Cancelled"
                  value={
                    selectedCampaignRow.campaign.cancelled_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.cancelled_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Completed"
                  value={
                    selectedCampaignRow.campaign.completed_at
                      ? adminFormatDateTime(selectedCampaignRow.campaign.completed_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Updated"
                  value={adminFormatDateTime(selectedCampaignRow.campaign.updated_at)}
                />
              </AdminSection>
              <AdminSection title="Operational events linked to campaign">
                {selectedCampaignEvents.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No simulated operational events linked to this campaign.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedCampaignEvents.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {EVENT_TYPE_LABELS[event.type]} · {event.summary}
                          </p>
                          <AdminStatusPill
                            tone={event.status === "open" ? "amber" : "green"}
                          >
                            {adminFormatStatus(event.status)}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {adminFormatDateTime(event.timestamp)} · Severity{" "}
                          {adminFormatStatus(event.severity)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#475569]">
                          {event.safeError}
                        </p>
                        <button
                          type="button"
                          onClick={() => openEvent(event.id)}
                          className="mt-1 text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Open event details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Admin interventions (Admin-only audit)">
                {selectedCampaignAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin interventions recorded for this campaign yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedCampaignAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {adminFormatStatus(entry.action)}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        {entry.note ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Internal note: {entry.note}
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

          {campaignTab === "notes" ? (
            <>
              <AdminSection title="Add internal campaign note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in the shared demo state and never
                  appear in the customer application.
                </p>
                <textarea
                  rows={3}
                  value={campaignNote}
                  onChange={(event) => setCampaignNote(event.target.value)}
                  placeholder="Internal campaign monitoring note"
                  aria-label="Internal campaign note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveCampaignNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (Admin-only)">
                {selectedCampaignNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal campaign notes recorded yet.
                  </p>
                ) : (
                  selectedCampaignNotes.map((entry) => (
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

      {selectedSenderRow ? (
        <AdminDrawer
          title={selectedSenderRow.account.name}
          subtitle={`${selectedSenderRow.account.from_email} · ${selectedSenderRow.workspace.workspaceName} · ${SENDER_OPERATIONAL_LABELS[selectedSenderRow.operationalStatus]}`}
          onClose={closeDrawer}
          actions={
            <>
              {(
                [
                  { key: "overview", label: "Overview" },
                  { key: "activity", label: "Activity" },
                  { key: "notes", label: "Internal notes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setSenderTab(tab.key);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                    senderTab === tab.key
                      ? "bg-[#4F46E5] text-white"
                      : "border border-[#E5E7EB] text-[#475569] hover:border-[#4F46E5]/40"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {selectedSenderRow.account.account_status === "active" ? (
                <button
                  type="button"
                  onClick={() => openSenderConfirm("sender_disable")}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-bold text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                >
                  Disable sender
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openSenderConfirm("sender_enable")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Enable sender
                </button>
              )}
              {selectedSenderRow.review?.marked ? (
                <button
                  type="button"
                  onClick={() => openSenderConfirm("sender_clear_review")}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Clear review flag
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openSenderConfirm("sender_review")}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  Mark for review
                </button>
              )}
              <button
                type="button"
                onClick={() => setSenderTab("notes")}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#475569] hover:border-[#4F46E5]/40 cursor-pointer"
              >
                Add internal note
              </button>
              <Link
                href={selectedSenderRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
              {selectedSenderRow.workspace.customerHref ? (
                <Link
                  href={selectedSenderRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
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

          {senderTab === "overview" ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                <AdminStatusPill
                  tone={senderTone(selectedSenderRow.operationalStatus)}
                >
                  Operational:{" "}
                  {SENDER_OPERATIONAL_LABELS[selectedSenderRow.operationalStatus]}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={
                    selectedSenderRow.account.connection_status === "connected"
                      ? "green"
                      : selectedSenderRow.account.connection_status === "failed"
                        ? "red"
                        : "slate"
                  }
                >
                  Connection:{" "}
                  {adminFormatStatus(selectedSenderRow.account.connection_status)}
                </AdminStatusPill>
                <AdminStatusPill
                  tone={
                    selectedSenderRow.account.account_status === "active"
                      ? "green"
                      : "red"
                  }
                >
                  Account:{" "}
                  {adminFormatStatus(selectedSenderRow.account.account_status)}
                </AdminStatusPill>
                {selectedSenderRow.review?.marked ? (
                  <AdminStatusPill tone="amber">
                    Marked for review
                  </AdminStatusPill>
                ) : null}
                <AdminStatusPill tone="indigo">Simulated demo record</AdminStatusPill>
              </div>

              <AdminSection title="Sender overview">
                <AdminDetailRow
                  label="Sender account"
                  value={selectedSenderRow.account.name}
                />
                <AdminDetailRow
                  label="Customer / workspace"
                  value={`${selectedSenderRow.workspace.workspaceName} · ${selectedSenderRow.workspace.workspaceId}`}
                />
                <AdminDetailRow
                  label="Owner"
                  value={`${selectedSenderRow.workspace.ownerName} · ${selectedSenderRow.workspace.ownerEmail}`}
                />
                <AdminDetailRow
                  label="From email"
                  value={selectedSenderRow.account.from_email}
                />
                <AdminDetailRow
                  label="From name"
                  value={selectedSenderRow.account.from_name}
                />
                <AdminDetailRow
                  label="Reply-to email"
                  value={selectedSenderRow.account.reply_to_email}
                />
                <AdminDetailRow
                  label="Provider"
                  value={`SMTP · ${selectedSenderRow.account.smtp_host}:${selectedSenderRow.account.smtp_port}`}
                />
              </AdminSection>

              <AdminSection title="Connection and configuration">
                <AdminDetailRow
                  label="Connection status"
                  value={adminFormatStatus(
                    selectedSenderRow.account.connection_status
                  )}
                />
                <AdminDetailRow
                  label="Account status"
                  value={adminFormatStatus(
                    selectedSenderRow.account.account_status
                  )}
                />
                <AdminDetailRow
                  label="Verification / identity"
                  value={adminFormatStatus(
                    selectedSenderRow.account.identity_status
                  )}
                />
                <AdminDetailRow
                  label="Security / auth mode"
                  value={`${selectedSenderRow.account.security_mode} · auth ${selectedSenderRow.account.auth_mode}`}
                />
                <AdminDetailRow
                  label="Credential state"
                  value={
                    selectedSenderRow.account.has_credentials
                      ? "Credential stored (secret never displayed)"
                      : "No credential stored"
                  }
                />
                <AdminDetailRow
                  label="Last tested"
                  value={
                    selectedSenderRow.account.last_tested_at
                      ? adminFormatDateTime(selectedSenderRow.account.last_tested_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Last successful connection"
                  value={
                    selectedSenderRow.account.last_success_at
                      ? adminFormatDateTime(selectedSenderRow.account.last_success_at)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Last failure"
                  value={
                    selectedSenderRow.account.last_failure_category
                      ? `${adminFormatStatus(selectedSenderRow.account.last_failure_category)} · ${selectedSenderRow.account.last_failure_message ?? ""}`
                      : null
                  }
                />
                <p className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[10px] leading-relaxed text-[#64748B]">
                  SMTP authentication does not verify ownership of the From
                  address or domain. Sender identity remains not verified.
                  Passwords, tokens, credential keys and secret configuration are
                  never displayed.
                </p>
              </AdminSection>

              <AdminSection title="Sending activity and review">
                <AdminDetailRow
                  label="Campaigns using sender"
                  value={selectedSenderRow.campaignCount.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Last send activity"
                  value={
                    selectedSenderRow.lastSendActivityAt
                      ? adminFormatDateTime(selectedSenderRow.lastSendActivityAt)
                      : null
                  }
                />
                <AdminDetailRow
                  label="Failed send count"
                  value={selectedSenderRow.failedSendCount.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Open operational events"
                  value={selectedSenderRow.openEventCount.toLocaleString("en-US")}
                />
                <AdminDetailRow
                  label="Review flag"
                  value={
                    selectedSenderRow.review?.marked
                      ? `Marked by ${selectedSenderRow.review.markedBy} · ${selectedSenderRow.review.reason}`
                      : "Not marked for review"
                  }
                />
              </AdminSection>
            </>
          ) : null}

          {senderTab === "activity" ? (
            <>
              <AdminSection title="Sender operational events">
                {selectedSenderEvents.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No simulated operational events linked to this sender.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedSenderEvents.map((event) => (
                      <div
                        key={event.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {EVENT_TYPE_LABELS[event.type]} · {event.summary}
                          </p>
                          <AdminStatusPill
                            tone={event.status === "open" ? "amber" : "green"}
                          >
                            {adminFormatStatus(event.status)}
                          </AdminStatusPill>
                        </div>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {adminFormatDateTime(event.timestamp)} · Severity{" "}
                          {adminFormatStatus(event.severity)}
                        </p>
                        <p className="mt-1 text-[10px] text-[#475569]">
                          {event.safeError}
                        </p>
                        <button
                          type="button"
                          onClick={() => openEvent(event.id)}
                          className="mt-1 text-[10px] font-bold text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Open event details
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSection>
              <AdminSection title="Admin audit (Admin-only)">
                {selectedSenderAudit.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No Admin audit entries recorded for this sender yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedSenderAudit.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-[#F1F5F9] bg-white p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-[#111827]">
                            {adminFormatStatus(entry.action)}
                          </p>
                          <span className="text-[10px] text-[#94A3B8]">
                            {adminFormatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {entry.detail}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Reason: {entry.reason}
                          </p>
                        ) : null}
                        {entry.note ? (
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            Internal note: {entry.note}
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

          {senderTab === "notes" ? (
            <>
              <AdminSection title="Add internal sender note">
                <p className="mb-2 text-[11px] text-[#64748B]">
                  Admin-only notes are stored in the shared demo state and never
                  appear in the customer application.
                </p>
                <textarea
                  rows={3}
                  value={senderNote}
                  onChange={(event) => setSenderNote(event.target.value)}
                  placeholder="Internal sender monitoring note"
                  aria-label="Internal sender note"
                  className={adminInputClass}
                />
                <button
                  type="button"
                  onClick={handleSaveSenderNote}
                  className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
                >
                  Save note
                </button>
              </AdminSection>
              <AdminSection title="Internal notes (Admin-only)">
                {selectedSenderNotes.length === 0 ? (
                  <p className="text-[11px] text-[#94A3B8]">
                    No internal sender notes recorded yet.
                  </p>
                ) : (
                  selectedSenderNotes.map((entry) => (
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

      {selectedEventRow ? (
        <AdminDrawer
          title={EVENT_TYPE_LABELS[selectedEventRow.event.type]}
          subtitle={`${selectedEventRow.event.id} · ${selectedEventRow.workspace.workspaceName} · ${adminFormatStatus(selectedEventRow.event.status)}`}
          onClose={closeDrawer}
          actions={
            <>
              {selectedEventRow.event.status === "open" ? (
                <button
                  type="button"
                  onClick={() => handleMarkEventReviewed(selectedEventRow.event.id)}
                  className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-[#15803D] hover:bg-emerald-50 cursor-pointer"
                >
                  Mark reviewed
                </button>
              ) : null}
              {selectedEventRow.event.campaignId ? (
                <button
                  type="button"
                  onClick={() => openCampaign(selectedEventRow.event.campaignId!)}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  View Campaign
                </button>
              ) : null}
              {selectedEventRow.event.senderAccountId ? (
                <button
                  type="button"
                  onClick={() => openSender(selectedEventRow.event.senderAccountId!)}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40 cursor-pointer"
                >
                  View Sender
                </button>
              ) : null}
              {selectedEventRow.workspace.customerHref ? (
                <Link
                  href={selectedEventRow.workspace.customerHref}
                  className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
                >
                  View Customer
                </Link>
              ) : null}
              <Link
                href={selectedEventRow.workspace.workspaceHref}
                className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-[11px] font-bold text-[#4F46E5] hover:border-[#4F46E5]/40"
              >
                View Workspace
              </Link>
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
          <div className="flex flex-wrap gap-1.5">
            <AdminStatusPill
              tone={severityTone(selectedEventRow.event.severity)}
            >
              Severity: {adminFormatStatus(selectedEventRow.event.severity)}
            </AdminStatusPill>
            <AdminStatusPill
              tone={selectedEventRow.event.status === "open" ? "amber" : "green"}
            >
              Status: {adminFormatStatus(selectedEventRow.event.status)}
            </AdminStatusPill>
            <AdminStatusPill tone="indigo">Simulated demo event</AdminStatusPill>
          </div>

          <AdminSection title="Operational event details">
            <AdminDetailRow
              label="Event type"
              value={EVENT_TYPE_LABELS[selectedEventRow.event.type]}
            />
            <AdminDetailRow
              label="Customer / workspace"
              value={`${selectedEventRow.workspace.workspaceName} · ${selectedEventRow.workspace.workspaceId}`}
            />
            <AdminDetailRow
              label="Owner"
              value={`${selectedEventRow.workspace.ownerName} · ${selectedEventRow.workspace.ownerEmail}`}
            />
            <AdminDetailRow
              label="Campaign reference"
              value={selectedEventRow.campaignName}
            />
            <AdminDetailRow
              label="Sender reference"
              value={selectedEventRow.senderName}
            />
            <AdminDetailRow
              label="Severity"
              value={adminFormatStatus(selectedEventRow.event.severity)}
            />
            <AdminDetailRow
              label="Status"
              value={adminFormatStatus(selectedEventRow.event.status)}
            />
            <AdminDetailRow
              label="Timestamp"
              value={adminFormatDateTime(selectedEventRow.event.timestamp)}
            />
            <AdminDetailRow
              label="Summary"
              value={selectedEventRow.event.summary}
            />
            <AdminDetailRow
              label="Safe error summary"
              value={selectedEventRow.event.safeError}
            />
            <AdminDetailRow
              label="Reviewed at"
              value={
                selectedEventRow.event.reviewedAt
                  ? adminFormatDateTime(selectedEventRow.event.reviewedAt)
                  : null
              }
            />
            <AdminDetailRow
              label="Reviewed by"
              value={selectedEventRow.event.reviewedBy}
            />
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] leading-relaxed text-[#B45309]">
              Marking an event reviewed is an Admin demo workflow state only. It
              does not repair, verify or reconnect any real SMTP, IMAP or
              provider infrastructure.
            </p>
          </AdminSection>

          <AdminSection title="Internal event notes (Admin-only)">
            <textarea
              rows={3}
              value={eventNote}
              onChange={(event) => setEventNote(event.target.value)}
              placeholder="Internal operational note"
              aria-label="Internal event note"
              className={adminInputClass}
            />
            <button
              type="button"
              onClick={handleSaveEventNote}
              className="mt-2 rounded-lg bg-[#4F46E5] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#4338CA] cursor-pointer"
            >
              Save note
            </button>
            <div className="mt-3">
              {selectedEventRow.event.notes.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  No internal notes recorded for this event.
                </p>
              ) : (
                selectedEventRow.event.notes.map((entry) => (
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
            </div>
          </AdminSection>

          <AdminSection title="Admin audit (Admin-only)">
            {selectedEventAudit.length === 0 ? (
              <p className="text-[11px] text-[#94A3B8]">
                No Admin audit entries recorded for this event yet.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedEventAudit.map((entry) => (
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
                    <p className="mt-1 text-[10px] text-[#94A3B8]">
                      Actor: {entry.actor}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </AdminSection>
        </AdminDrawer>
      ) : null}

      <AdminConfirmDialog
        open={Boolean(confirmMode)}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={
          confirmMode === "pause"
            ? "Pause campaign"
            : confirmMode === "resume"
              ? "Resume campaign"
              : confirmMode === "cancel"
                ? "Cancel campaign"
                : confirmMode === "sender_disable"
                  ? "Disable sender"
                  : confirmMode === "sender_enable"
                    ? "Enable sender"
                    : confirmMode === "sender_review"
                      ? "Mark for review"
                      : "Clear review flag"
        }
        tone={
          confirmMode === "pause" ||
          confirmMode === "cancel" ||
          confirmMode === "sender_disable"
            ? "danger"
            : "primary"
        }
        onCancel={() => {
          setConfirmMode(null);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirm}
      >
        {confirmMode === "pause" || confirmMode === "cancel" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                {confirmMode === "pause" ? "Pause reason *" : "Cancellation reason *"}
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={
                  confirmMode === "pause"
                    ? "Reason for pausing campaign"
                    : "Reason for cancelling campaign"
                }
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional, Admin-only)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}
        {confirmMode === "resume" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional, Admin-only)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {confirmMode === "sender_disable" ? (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Disable reason *
              </label>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Reason for disabling this demo sender"
                className={adminInputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
                Internal note (optional, Admin-only)
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className={adminInputClass}
              />
            </div>
          </>
        ) : null}
        {confirmMode === "sender_enable" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Internal note (optional, Admin-only)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className={adminInputClass}
            />
          </div>
        ) : null}
        {confirmMode === "sender_review" ? (
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase text-[#64748B]">
              Review reason *
            </label>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Reason for marking this sender for review"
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
