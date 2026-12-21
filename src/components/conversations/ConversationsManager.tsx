"use client";

import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import ConvertToOpportunityButton from "@/components/opportunities/ConvertToOpportunityButton";
import { ApiError } from "@/lib/api";
import {
  CONVERSATION_STATUS_OPTIONS,
  REPLY_CLASSIFICATION_OPTIONS,
  deliveryMessageLabel,
  type Conversation,
  type ConversationAssociationStatus,
  type ConversationAuditEvent,
  type ConversationMessage,
  type ConversationStatus,
  type ReplyClassification,
  type ReplyClassificationCategory,
} from "@/lib/conversation-types";
import { formatApiError } from "@/lib/display";
import type { Contact } from "@/lib/intelligence-types";
import type { Campaign, CampaignRecipient } from "@/lib/outreach-types";
import { canManageConversations } from "@/lib/permissions";

interface ConversationsManagerProps {
  focusConversationId?: string;
}

interface ConversationDetail {
  conversation: Conversation;
  messages: ConversationMessage[];
  classifications: ReplyClassification[];
  audit: ConversationAuditEvent[];
}

const STATUS_STYLES: Record<ConversationStatus, string> = {
  open: "bg-surface-container text-on-surface",
  awaiting_reply: "bg-primary-fixed text-on-primary-fixed-variant",
  replied: "bg-secondary-fixed text-on-secondary-fixed-variant",
  needs_review: "bg-tertiary-container text-on-tertiary-container",
  closed: "bg-surface-container-high text-on-surface-variant",
};

const ASSOCIATION_STYLES: Record<ConversationAssociationStatus, string> = {
  linked: "bg-secondary-fixed text-on-secondary-fixed-variant",
  reviewed: "bg-primary-fixed text-on-primary-fixed-variant",
  ambiguous: "bg-error-container text-error",
  unmatched: "bg-surface-container-high text-on-surface-variant",
};

const CLASSIFICATION_STYLES: Record<ReplyClassificationCategory, string> = {
  positive_interest: "bg-secondary-fixed text-on-secondary-fixed-variant",
  request_information: "bg-primary-fixed text-on-primary-fixed-variant",
  referral: "bg-primary-fixed text-on-primary-fixed-variant",
  out_of_office: "bg-surface-container text-on-surface-variant",
  negative_response: "bg-error-container text-error",
  complaint: "bg-error-container text-error",
  bounce_delivery_failure: "bg-error-container text-error",
  unsubscribe: "bg-error-container text-error",
  uncertain: "bg-tertiary-container text-on-tertiary-container",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function titleCase(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function ConversationsManager({
  focusConversationId,
}: ConversationsManagerProps) {
  const { api, workspace } = useWorkspace();
  const canManage = canManageConversations(workspace?.role);

  const [items, setItems] = useState<Conversation[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<ConversationStatus | "">("");
  const [needsReviewFilter, setNeedsReviewFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    focusConversationId ?? null
  );
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [resolveContact, setResolveContact] = useState("");
  const [resolveCampaign, setResolveCampaign] = useState("");
  const [resolveRecipient, setResolveRecipient] = useState("");
  const [resolveNote, setResolveNote] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [classificationCategory, setClassificationCategory] =
    useState<ReplyClassificationCategory>("positive_interest");
  const [classificationNote, setClassificationNote] = useState("");
  const [noContactNote, setNoContactNote] = useState("");

  const limit = 25;
  const activeConversationId =
    focusConversationId ??
    (selectedId && items.some((item) => item.id === selectedId)
      ? selectedId
      : (items[0]?.id ?? null));
  const activeDetail =
    activeConversationId && detail?.conversation.id === activeConversationId
      ? detail
      : null;

  const loadList = useCallback(async () => {
    if (!workspace) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (statusFilter) params.set("status", statusFilter);
      if (needsReviewFilter) params.set("needs_review", needsReviewFilter);
      const [listResponse, contactList, campaignList] = await Promise.all([
        api.getWithMeta<Conversation[]>(
          `/workspaces/${workspace.id}/conversations?${params.toString()}`
        ),
        api.get<Contact[]>(`/workspaces/${workspace.id}/contacts?limit=200`),
        api.get<Campaign[]>(`/workspaces/${workspace.id}/campaigns?limit=200`),
      ]);
      setItems(listResponse.data);
      setTotal(Number(listResponse.headers.get("X-Total-Count") ?? 0));
      setContacts(contactList);
      setCampaigns(campaignList);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setError(
          "Your role does not include conversation access. Ask a workspace Owner or Admin."
        );
      } else {
        setError(formatApiError(loadError, "Unable to load conversations."));
      }
    } finally {
      setLoading(false);
    }
  }, [api, needsReviewFilter, offset, statusFilter, workspace]);

  const loadDetail = useCallback(
    async (conversationId: string) => {
      if (!workspace) return;
      setDetailLoading(true);
      try {
        const prefix = `/workspaces/${workspace.id}/conversations/${encodeURIComponent(
          conversationId
        )}`;
        const [conversation, messageResponse, classifications, audit] =
          await Promise.all([
            api.get<Conversation>(prefix),
            api.getWithMeta<ConversationMessage[]>(`${prefix}/messages?limit=200`),
            api.get<ReplyClassification[]>(`${prefix}/classifications`),
            api.get<ConversationAuditEvent[]>(`${prefix}/audit`),
          ]);
        setDetail({
          conversation,
          messages: messageResponse.data,
          classifications,
          audit,
        });
        setResolveContact(conversation.contact_id ?? "");
        setResolveCampaign(conversation.campaign_id ?? "");
        setResolveRecipient(conversation.campaign_recipient_id ?? "");
      } catch (detailError) {
        setNotice(formatApiError(detailError, "Unable to load conversation detail."));
      } finally {
        setDetailLoading(false);
      }
    },
    [api, workspace]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!activeConversationId) return;
    // Synchronise the selected thread with the API when a user changes it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDetail(activeConversationId);
  }, [activeConversationId, loadDetail]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const campaignId =
      resolveCampaign || activeDetail?.conversation.campaign_id || "";
    if (!workspace || !campaignId) {
      // Clear stale options when no campaign is associated with the thread.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRecipients([]);
      return;
    }
    let active = true;
    void api
      .get<CampaignRecipient[]>(
        `/workspaces/${workspace.id}/campaigns/${encodeURIComponent(campaignId)}/recipients?limit=200`
      )
      .then((result) => {
        if (active) setRecipients(result);
      })
      .catch(() => {
        if (active) setRecipients([]);
      });
    return () => {
      active = false;
    };
  }, [api, activeDetail?.conversation.campaign_id, resolveCampaign, workspace]);

  const applyFilters = () => {
    setOffset(0);
  };

  const refresh = async (conversationId?: string) => {
    await loadList();
    const targetId = conversationId ?? activeConversationId;
    if (targetId) {
      await loadDetail(targetId);
    }
  };

  const runAction = async (
    suffix: string,
    body: Record<string, unknown>,
    success: string,
    method: "post" | "patch" = "post"
  ) => {
    if (!workspace || !activeConversationId) return;
    setActionBusy(true);
    setNotice(null);
    try {
      const path = `/workspaces/${workspace.id}/conversations/${encodeURIComponent(
        activeConversationId
      )}/${suffix}`;
      if (method === "patch") {
        await api.patch(path, body);
      } else {
        await api.post(path, body);
      }
      setNotice(success);
      setReviewNote("");
      setResolveNote("");
      setClassificationNote("");
      setNoContactNote("");
      await refresh(activeConversationId);
    } catch (actionError) {
      setNotice(formatApiError(actionError, "The conversation action failed."));
    } finally {
      setActionBusy(false);
    }
  };

  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + items.length, total);
  const page = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));

  if (!workspace && loading) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
        <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
          progress_activity
        </span>
        <p className="mt-2 text-xs text-on-surface-variant">Loading workspace…</p>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
        Select an active workspace before viewing conversations.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="fixed bottom-20 right-4 z-50 max-w-sm rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-on-surface">
              {workspace.name}
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-on-surface-variant">
              Evidence-backed inbound and outbound email threads. Reply meaning
              is recorded by authorised users; no automated reply or follow-up
              is sent from this screen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadList()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            Refresh
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Status
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as ConversationStatus | "")}
              className="mt-1 w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
            >
              <option value="">All statuses</option>
              {CONVERSATION_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Review queue
            <select
              value={needsReviewFilter}
              onChange={(event) => setNeedsReviewFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
            >
              <option value="">All conversations</option>
              <option value="true">Needs review</option>
              <option value="false">Reviewed / clear</option>
            </select>
          </label>
          <button
            type="button"
            onClick={applyFilters}
            className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
          >
            Apply filters
          </button>
        </div>
      </section>

      {error && (
        <section className="rounded-2xl border border-error/20 bg-error-container/20 p-5 text-sm text-error">
          {error}
          <button
            type="button"
            onClick={() => void loadList()}
            className="ml-3 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary"
          >
            Retry
          </button>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-on-surface">Threads</h2>
            <span className="text-[10px] text-on-surface-variant">{total} total</span>
          </div>
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((value) => (
                <div
                  key={value}
                  className="h-20 animate-pulse rounded-lg bg-surface-container-low"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-outline-variant/40 p-6 text-center text-xs text-on-surface-variant">
              No conversations match these filters.
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    activeConversationId === item.id
                      ? "border-primary/40 bg-primary-fixed/20"
                      : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-xs font-bold text-on-surface">
                      {item.subject || "(no subject)"}
                    </p>
                    {item.needs_review && (
                      <span className="material-symbols-outlined text-[16px] text-error">
                        priority
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-on-surface-variant">
                    {item.contact_name ||
                      item.primary_participant ||
                      "Unidentified sender"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[item.status]}`}
                    >
                      {titleCase(item.status)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ASSOCIATION_STYLES[item.association_status]}`}
                    >
                      {titleCase(item.association_status)}
                    </span>
                  </div>
                  <p className="mt-2 text-[10px] text-on-surface-variant">
                    {formatDate(item.last_message_at ?? item.created_at)}
                  </p>
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-outline-variant/20 pt-3 text-[10px] text-on-surface-variant">
            <span>
              Showing {showingFrom}–{showingTo} of {total}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - limit))}
                className="rounded-md border border-outline-variant/30 px-2 py-1 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                {page} / {pageCount}
              </span>
              <button
                type="button"
                disabled={offset + limit >= total}
                onClick={() => setOffset(offset + limit)}
                className="rounded-md border border-outline-variant/30 px-2 py-1 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
          {!activeConversationId ? (
            <div className="rounded-xl border border-dashed border-outline-variant/40 p-10 text-center text-xs text-on-surface-variant">
              Select a conversation to review its evidence.
            </div>
          ) : detailLoading || !activeDetail ? (
            <div className="space-y-3">
              <div className="h-16 animate-pulse rounded-lg bg-surface-container-low" />
              <div className="h-32 animate-pulse rounded-lg bg-surface-container-low" />
            </div>
          ) : (
            <ConversationDetailPanel
              detail={activeDetail}
              canManage={canManage}
              actionBusy={actionBusy}
              contacts={contacts}
              campaigns={campaigns}
              recipients={recipients}
              resolveContact={resolveContact}
              resolveCampaign={resolveCampaign}
              resolveRecipient={resolveRecipient}
              resolveNote={resolveNote}
              reviewNote={reviewNote}
              classificationCategory={classificationCategory}
              classificationNote={classificationNote}
              noContactNote={noContactNote}
              onResolveContact={setResolveContact}
              onResolveCampaign={setResolveCampaign}
              onResolveRecipient={setResolveRecipient}
              onResolveNote={setResolveNote}
              onReviewNote={setReviewNote}
              onClassificationCategory={setClassificationCategory}
              onClassificationNote={setClassificationNote}
              onNoContactNote={setNoContactNote}
              onStatusChange={(value) =>
                void runAction(
                  "status",
                  { status: value },
                  "Conversation status updated.",
                  "patch"
                )
              }
              onReview={() =>
                void runAction(
                  "review",
                  { note: reviewNote || null },
                  "Conversation marked for review."
                )
              }
              onResolve={() =>
                void runAction(
                  "resolve-association",
                  {
                    contact_id: resolveContact || null,
                    campaign_id: resolveCampaign || null,
                    campaign_recipient_id: resolveRecipient || null,
                    note: resolveNote || null,
                  },
                  "Association resolved."
                )
              }
              onClassify={() =>
                void runAction(
                  "classifications",
                  {
                    category: classificationCategory,
                    notes: classificationNote || null,
                  },
                  "Reply classification recorded."
                )
              }
              onNoContact={() => {
                if (
                  !window.confirm(
                    "Record a no-contact decision? This stops follow-up and suppresses the address."
                  )
                ) {
                  return;
                }
                void runAction(
                  "no-contact",
                  { notes: noContactNote || null },
                  "No-contact decision recorded and follow-up stopped."
                );
              }}
            />
          )}
        </section>
      </div>
    </div>
  );
}

interface ConversationDetailPanelProps {
  detail: ConversationDetail;
  canManage: boolean;
  actionBusy: boolean;
  contacts: Contact[];
  campaigns: Campaign[];
  recipients: CampaignRecipient[];
  resolveContact: string;
  resolveCampaign: string;
  resolveRecipient: string;
  resolveNote: string;
  reviewNote: string;
  classificationCategory: ReplyClassificationCategory;
  classificationNote: string;
  noContactNote: string;
  onResolveContact: (value: string) => void;
  onResolveCampaign: (value: string) => void;
  onResolveRecipient: (value: string) => void;
  onResolveNote: (value: string) => void;
  onReviewNote: (value: string) => void;
  onClassificationCategory: (value: ReplyClassificationCategory) => void;
  onClassificationNote: (value: string) => void;
  onNoContactNote: (value: string) => void;
  onStatusChange: (value: ConversationStatus) => void;
  onReview: () => void;
  onResolve: () => void;
  onClassify: () => void;
  onNoContact: () => void;
}

function ConversationDetailPanel({
  detail,
  canManage,
  actionBusy,
  contacts,
  campaigns,
  recipients,
  resolveContact,
  resolveCampaign,
  resolveRecipient,
  resolveNote,
  reviewNote,
  classificationCategory,
  classificationNote,
  noContactNote,
  onResolveContact,
  onResolveCampaign,
  onResolveRecipient,
  onResolveNote,
  onReviewNote,
  onClassificationCategory,
  onClassificationNote,
  onNoContactNote,
  onStatusChange,
  onReview,
  onResolve,
  onClassify,
  onNoContact,
}: ConversationDetailPanelProps) {
  const { conversation, messages, classifications, audit } = detail;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLES[conversation.status]}`}
            >
              {titleCase(conversation.status)}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ASSOCIATION_STYLES[conversation.association_status]}`}
            >
              {titleCase(conversation.association_status)}
            </span>
          </div>
          <h2 className="mt-2 text-base font-extrabold text-on-surface">
            {conversation.subject || "(no subject)"}
          </h2>
          <p className="mt-1 text-xs text-on-surface-variant">
            {conversation.contact_name ||
              conversation.primary_participant ||
              "Unidentified sender"}
            {conversation.campaign_name ? ` · ${conversation.campaign_name}` : ""}
            {conversation.organisation_name
              ? ` · ${conversation.organisation_name}`
              : ""}
          </p>
        </div>
        {canManage && (
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Status
            <select
              value={conversation.status}
              disabled={actionBusy}
              onChange={(event) =>
                onStatusChange(event.target.value as ConversationStatus)
              }
              className="mt-1 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
            >
              {CONVERSATION_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {conversation.association_notes && (
        <div className="rounded-lg border border-outline-variant/25 bg-surface-container-low p-3 text-xs text-on-surface-variant">
          {conversation.association_notes}
        </div>
      )}

      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-on-surface-variant">
          Message evidence
        </h3>
        {messages.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant/40 p-6 text-center text-xs text-on-surface-variant">
            No message evidence is linked yet.
          </p>
        ) : (
          <div className="space-y-2">
            {messages.map((message) => (
              <article
                key={message.id}
                className={`rounded-xl border p-3 ${
                  message.direction === "inbound"
                    ? "border-primary/20 bg-primary-fixed/10"
                    : "border-outline-variant/25 bg-surface-container-lowest"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold uppercase text-on-surface-variant">
                      {message.direction}
                    </span>
                    <span className="text-[11px] font-bold text-on-surface">
                      {message.subject || "(no subject)"}
                    </span>
                  </div>
                  <span className="text-[10px] text-on-surface-variant">
                    {formatDate(message.timestamp ?? message.occurred_at)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-on-surface-variant">
                  {message.from_name || message.from_email || "Unknown sender"}
                  {message.to_emails.length > 0
                    ? ` → ${message.to_emails.join(", ")}`
                    : ""}
                </p>
                <p
                  className={`mt-2 whitespace-pre-wrap text-xs ${
                    message.content_unavailable
                      ? "italic text-on-surface-variant"
                      : "text-on-surface"
                  }`}
                >
                  {message.content_unavailable
                    ? "Stored message content is unavailable for this evidence link."
                    : message.body_text}
                </p>
                <p className="mt-2 text-[10px] font-semibold text-on-surface-variant">
                  {deliveryMessageLabel(message)}
                </p>
                {message.direction === "outbound" &&
                  message.delivery_failure_message && (
                    <p className="mt-1 text-[10px] text-error">
                      {message.delivery_failure_message}
                    </p>
                  )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-on-surface-variant">
          Reply classification
        </h3>
        {classifications.length === 0 ? (
          <p className="text-xs text-on-surface-variant">
            No classification recorded for this conversation.
          </p>
        ) : (
          <div className="space-y-1.5">
            {classifications.map((classification) => (
              <div
                key={classification.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-outline-variant/25 p-2.5"
              >
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${CLASSIFICATION_STYLES[classification.category]}`}
                >
                  {titleCase(classification.category)}
                </span>
                <span className="text-[10px] text-on-surface-variant">
                  {classification.source} · {formatDate(classification.classified_at)}
                </span>
                {classification.notes && (
                  <span className="w-full text-[11px] text-on-surface">
                    {classification.notes}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {canManage && (
        <section className="grid gap-3 rounded-xl border border-outline-variant/25 bg-surface-container-low p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h3 className="text-xs font-bold text-on-surface">
              Human review actions
            </h3>
            <p className="mt-1 text-[10px] text-on-surface-variant">
              Classifications and association decisions are reviewable. No
              automated reply or negotiation is performed.
            </p>
          </div>

          <label className="text-[10px] font-semibold text-on-surface-variant">
            Classification
            <select
              value={classificationCategory}
              disabled={actionBusy}
              onChange={(event) =>
                onClassificationCategory(
                  event.target.value as ReplyClassificationCategory
                )
              }
              className="mt-1 w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
            >
              {REPLY_CLASSIFICATION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <input
            value={classificationNote}
            disabled={actionBusy}
            onChange={(event) => onClassificationNote(event.target.value)}
            placeholder="Classification note (optional)"
            className="mt-auto w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={onClassify}
            className="inline-flex h-8 items-center justify-center rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-40"
          >
            Record classification
          </button>

          <input
            value={reviewNote}
            disabled={actionBusy}
            onChange={(event) => onReviewNote(event.target.value)}
            placeholder="Review note (optional)"
            className="w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={onReview}
            className="inline-flex h-8 items-center justify-center rounded-lg border border-outline-variant/30 bg-surface-container-lowest px-3 text-[11px] font-semibold text-on-surface disabled:opacity-40"
          >
            Mark for review
          </button>
          <ConvertToOpportunityButton
            defaultTitle={conversation.subject || "Conversation Opportunity"}
            sourceConversationId={conversation.id}
            organisationId={conversation.organisation_id}
            contactId={conversation.contact_id}
            buttonLabel="Convert to Opportunity"
          />

          <label className="text-[10px] font-semibold text-on-surface-variant sm:col-span-2">
            Resolve association
            <div className="mt-1 grid gap-2 sm:grid-cols-3">
              <select
                value={resolveContact}
                disabled={actionBusy}
                onChange={(event) => onResolveContact(event.target.value)}
                className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">No contact change</option>
                {contacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.full_name}
                  </option>
                ))}
              </select>
              <select
                value={resolveCampaign}
                disabled={actionBusy}
                onChange={(event) => onResolveCampaign(event.target.value)}
                className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">No campaign change</option>
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </select>
              <select
                value={resolveRecipient}
                disabled={actionBusy || recipients.length === 0}
                onChange={(event) => onResolveRecipient(event.target.value)}
                className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
              >
                <option value="">No recipient change</option>
                {recipients.map((recipient) => (
                  <option key={recipient.id} value={recipient.id}>
                    {recipient.recipient_name} · {recipient.email}
                  </option>
                ))}
              </select>
            </div>
          </label>
          <input
            value={resolveNote}
            disabled={actionBusy}
            onChange={(event) => onResolveNote(event.target.value)}
            placeholder="Resolution note (optional)"
            className="w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={onResolve}
            className="inline-flex h-8 items-center justify-center rounded-lg border border-outline-variant/30 bg-surface-container-lowest px-3 text-[11px] font-semibold text-on-surface disabled:opacity-40"
          >
            Resolve association
          </button>

          <input
            value={noContactNote}
            disabled={actionBusy}
            onChange={(event) => onNoContactNote(event.target.value)}
            placeholder="No-contact note (optional)"
            className="w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={onNoContact}
            className="inline-flex h-8 items-center justify-center rounded-lg bg-error px-3 text-[11px] font-semibold text-on-error disabled:opacity-40"
          >
            Record no-contact
          </button>
        </section>
      )}

      {!canManage && (
        <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] text-on-surface-variant">
          Your role has read-only conversation access.
        </p>
      )}

      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-on-surface-variant">
          Audit trail
        </h3>
        {audit.length === 0 ? (
          <p className="text-xs text-on-surface-variant">
            No conversation audit events recorded.
          </p>
        ) : (
          <div className="space-y-1">
            {audit.map((event) => (
              <div
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline-variant/20 px-3 py-2 text-[10px]"
              >
                <span className="font-semibold text-on-surface">
                  {titleCase(event.event_type)}
                </span>
                <span className="text-on-surface-variant">
                  {formatDate(event.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
