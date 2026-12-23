"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";

import ConvertToOpportunityButton from "@/components/opportunities/ConvertToOpportunityButton";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import {
  ASSOCIATION_LABELS,
  ASSOCIATION_STYLES,
  CLASSIFICATION_LABELS,
  CLASSIFICATION_STYLES,
  CONVERSATION_STATUS_LABELS,
  CONVERSATION_STATUS_STYLES,
  conversationHasInboundMessages,
  conversationInboundSummary,
  conversationLastActivity,
  conversationParticipantLabel,
  formatRecordDate,
  messageDeliverySummary,
  messageDirectionLabel,
  messageEvidenceBorder,
  messageEvidenceTone,
} from "@/lib/conversation-display";
import {
  CONVERSATION_STATUS_OPTIONS,
  REPLY_CLASSIFICATION_OPTIONS,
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
import {
  opportunityStatusLabel,
  formatOpportunityValue,
} from "@/lib/opportunity-display";
import type { Opportunity } from "@/lib/opportunity-types";
import type { Campaign, CampaignRecipient } from "@/lib/outreach-types";
import {
  canManageConversations,
  canReadOpportunities,
} from "@/lib/permissions";

interface ConversationsManagerProps {
  focusConversationId?: string;
}

interface ConversationDetail {
  conversation: Conversation;
  messages: ConversationMessage[];
  classifications: ReplyClassification[];
  audit: ConversationAuditEvent[];
}

type Feedback = { kind: "success" | "error"; message: string } | null;

const LIMIT = 25;
const subscribeNoop = () => () => {};

function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

function isActiveOpportunity(opportunity: Opportunity): boolean {
  return opportunity.status === "open" || opportunity.status === "qualified";
}

export default function ConversationsManager({
  focusConversationId,
}: ConversationsManagerProps) {
  const router = useRouter();
  const { api, workspace } = useWorkspace();
  const hydrated = useHydrated();
  const canManage = canManageConversations(workspace?.role);
  const canReadOpps = canReadOpportunities(workspace?.role);

  const [items, setItems] = useState<Conversation[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<ConversationStatus | "">("");
  const [associationFilter, setAssociationFilter] = useState<
    ConversationAssociationStatus | ""
  >("");
  const [needsReviewFilter, setNeedsReviewFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    focusConversationId ?? null
  );

  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [linkedOpportunities, setLinkedOpportunities] = useState<Opportunity[]>(
    []
  );

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [resolveContact, setResolveContact] = useState("");
  const [resolveCampaign, setResolveCampaign] = useState("");
  const [resolveRecipient, setResolveRecipient] = useState("");
  const [resolveNote, setResolveNote] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [classificationCategory, setClassificationCategory] =
    useState<ReplyClassificationCategory>("positive_interest");
  const [classificationNote, setClassificationNote] = useState("");
  const [noContactNote, setNoContactNote] = useState("");
  const [confirmNoContact, setConfirmNoContact] = useState(false);

  const activeConversationId = selectedId;
  const activeDetail =
    activeConversationId && detail?.conversation.id === activeConversationId
      ? detail
      : null;
  const detailReady = Boolean(activeDetail) && !detailLoading;

  useEffect(() => {
    if (focusConversationId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedId(focusConversationId);
    }
  }, [focusConversationId]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const loadList = useCallback(async () => {
    if (!workspace) return;
    setLoading(true);
    setListError(null);
    try {
      const params = new URLSearchParams({
        limit: String(LIMIT),
        offset: String(offset),
      });
      if (statusFilter) params.set("status", statusFilter);
      if (associationFilter) params.set("association_status", associationFilter);
      if (needsReviewFilter) params.set("needs_review", needsReviewFilter);

      const base = `/workspaces/${workspace.id}`;
      const results = await Promise.allSettled([
        api.getWithMeta<Conversation[]>(
          `${base}/conversations?${params.toString()}`
        ),
        api.get<Contact[]>(`${base}/contacts?limit=200`),
        api.get<Campaign[]>(`${base}/campaigns?limit=200`),
        canReadOpps
          ? api.get<Opportunity[]>(`${base}/opportunities?limit=200`)
          : Promise.resolve([] as Opportunity[]),
      ]);
      const listResult = results[0];
      if (listResult.status === "rejected") throw listResult.reason;

      const listResponse = listResult.value;
      setItems(listResponse.data);
      setTotal(Number(listResponse.headers.get("X-Total-Count") ?? 0));
      setContacts(
        results[1].status === "fulfilled" ? results[1].value : []
      );
      setCampaigns(
        results[2].status === "fulfilled" ? results[2].value : []
      );
      setLinkedOpportunities(
        results[3].status === "fulfilled" ? results[3].value : []
      );
      if (!focusConversationId) {
        setSelectedId((previous) =>
          previous &&
          listResponse.data.some((conversation) => conversation.id === previous)
            ? previous
            : null
        );
      }
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setListError(
          "Your role does not include conversation access. Ask a workspace Owner or Admin."
        );
      } else {
        setListError(
          formatApiError(loadError, "Unable to load conversations.")
        );
      }
    } finally {
      setLoading(false);
    }
  }, [
    api,
    associationFilter,
    canReadOpps,
    focusConversationId,
    needsReviewFilter,
    offset,
    statusFilter,
    workspace,
  ]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadList();
  }, [loadList]);

  const loadDetail = useCallback(
    async (conversationId: string) => {
      if (!workspace) return;
      setDetailLoading(true);
      setDetailError(null);
      setActionError(null);
      setConfirmNoContact(false);
      try {
        const prefix = `/workspaces/${workspace.id}/conversations/${encodeURIComponent(
          conversationId
        )}`;
        const [conversation, messageResponse, classifications, audit] =
          await Promise.all([
            api.get<Conversation>(prefix),
            api.getWithMeta<ConversationMessage[]>(
              `${prefix}/messages?limit=200`
            ),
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
      } catch (loadError) {
        setDetail(null);
        setDetailError(
          formatApiError(loadError, "Unable to load conversation detail.")
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [api, workspace]
  );

  useEffect(() => {
    if (!activeConversationId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDetail(null);
      setDetailError(null);
      return;
    }
    void loadDetail(activeConversationId);
  }, [activeConversationId, loadDetail]);

  useEffect(() => {
    const campaignId =
      resolveCampaign || activeDetail?.conversation.campaign_id || "";
    if (!workspace || !campaignId) {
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
  }, [activeDetail?.conversation.campaign_id, api, resolveCampaign, workspace]);

  const refreshAll = async (conversationId: string) => {
    await loadList();
    await loadDetail(conversationId);
  };

  const runAction = async (
    suffix: string,
    body: Record<string, unknown>,
    successMessage: string,
    method: "post" | "patch" = "post"
  ) => {
    if (!workspace || !activeConversationId) return false;
    setActionBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const path = `/workspaces/${workspace.id}/conversations/${encodeURIComponent(
        activeConversationId
      )}/${suffix}`;
      if (method === "patch") {
        await api.patch(path, body);
      } else {
        await api.post(path, body);
      }
      setFeedback({ kind: "success", message: successMessage });
      setReviewNote("");
      setResolveNote("");
      setClassificationNote("");
      setNoContactNote("");
      setConfirmNoContact(false);
      await refreshAll(activeConversationId);
      return true;
    } catch (actionFailure) {
      setActionError(
        formatApiError(actionFailure, "The conversation action failed.")
      );
      return false;
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = (value: ConversationStatus) => {
    const current = activeDetail?.conversation;
    const reopened =
      current?.status === "closed" && value === "open";
    void runAction(
      "status",
      { status: value },
      reopened ? "Conversation reopened." : "Conversation status updated.",
      "patch"
    );
  };

  const handleResolve = () => {
    const conversation = activeDetail?.conversation;
    if (!conversation) return;
    const changes: Record<string, string | null> = {};
    if (resolveContact !== (conversation.contact_id ?? "")) {
      changes.contact_id = resolveContact || null;
    }
    if (resolveCampaign !== (conversation.campaign_id ?? "")) {
      changes.campaign_id = resolveCampaign || null;
    }
    if (resolveRecipient !== (conversation.campaign_recipient_id ?? "")) {
      changes.campaign_recipient_id = resolveRecipient || null;
    }
    if (Object.keys(changes).length === 0) {
      setActionError(
        "Choose at least one contact, campaign or recipient to change before resolving."
      );
      return;
    }
    void runAction(
      "resolve-association",
      { ...changes, note: resolveNote.trim() || null },
      "Conversation association resolved."
    );
  };

  const handleBackToList = () => {
    if (focusConversationId) {
      router.push("/conversations");
      return;
    }
    setSelectedId(null);
  };

  const handleOpportunityCreated = (opportunity: Opportunity) => {
    setLinkedOpportunities((previous) => [
      opportunity,
      ...previous.filter((item) => item.id !== opportunity.id),
    ]);
    setFeedback({
      kind: "success",
      message: "Opportunity created from this conversation.",
    });
  };

  const activeOpportunity = useMemo(() => {
    const conversationId = activeDetail?.conversation.id;
    if (!conversationId) return null;
    const linked = linkedOpportunities.filter(
      (opportunity) => opportunity.source_conversation_id === conversationId
    );
    return linked.find(isActiveOpportunity) ?? linked[0] ?? null;
  }, [activeDetail?.conversation.id, linkedOpportunities]);

  const pastOpportunities = useMemo(() => {
    const conversationId = activeDetail?.conversation.id;
    if (!conversationId) return [];
    return linkedOpportunities.filter(
      (opportunity) =>
        opportunity.source_conversation_id === conversationId &&
        opportunity.id !== activeOpportunity?.id
    );
  }, [activeDetail?.conversation.id, activeOpportunity?.id, linkedOpportunities]);

  const hasFilters = Boolean(
    statusFilter || associationFilter || needsReviewFilter
  );
  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + items.length, total);
  const page = Math.floor(offset / LIMIT) + 1;
  const pageCount = Math.max(1, Math.ceil(total / LIMIT));

  if (!hydrated) {
    return (
      <div
        className="space-y-3"
        aria-label="Loading conversations"
      >
        <div className="h-28 animate-pulse rounded-2xl bg-surface-container-low" />
        <div className="h-36 animate-pulse rounded-2xl bg-surface-container-low" />
        <div className="h-48 animate-pulse rounded-2xl bg-surface-container-low" />
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-sm text-on-surface-variant">
        Select or create a workspace to review conversations.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-3 right-3 z-50 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:max-w-sm ${
            feedback.kind === "success"
              ? "bg-inverse-surface text-inverse-on-surface"
              : "bg-error-container text-on-error-container"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <section
        className={`rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 ${
          activeConversationId ? "hidden lg:block" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary">
              Conversations
            </p>
            <h2 className="mt-1 text-base font-extrabold tracking-tight text-on-surface sm:text-lg">
              Review replies with evidence
            </h2>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-on-surface-variant sm:text-xs">
              Read linked inbound and outbound email evidence, confirm the
              relationship and record human review decisions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadList()}
            disabled={loading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface hover:bg-surface-container disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-[16px] ${
                loading ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            >
              refresh
            </span>
            Refresh
          </button>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-fixed/25 px-3 py-2.5 text-[11px] leading-relaxed text-on-primary-fixed-variant">
          <span
            className="material-symbols-outlined shrink-0 text-[18px]"
            aria-hidden="true"
          >
            info
          </span>
          <p>
            <strong>Replies cannot be sent from Clientol here.</strong> The
            current conversation API supports reading evidence, workflow
            status, review and classification only. Outbound activity shown
            below comes from existing delivery attempts and never counts as an
            inbound reply.
          </p>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="text-[11px] font-semibold text-on-surface-variant">
            Workflow status
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as ConversationStatus | ""
                );
                setOffset(0);
              }}
              className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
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
            Association
            <select
              value={associationFilter}
              onChange={(event) => {
                setAssociationFilter(
                  event.target.value as ConversationAssociationStatus | ""
                );
                setOffset(0);
              }}
              className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
            >
              <option value="">All associations</option>
              {(
                Object.keys(ASSOCIATION_LABELS) as ConversationAssociationStatus[]
              ).map((value) => (
                <option key={value} value={value}>
                  {ASSOCIATION_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <label className="flex-1 text-[11px] font-semibold text-on-surface-variant">
              Review queue
              <select
                value={needsReviewFilter}
                onChange={(event) => {
                  setNeedsReviewFilter(event.target.value);
                  setOffset(0);
                }}
                className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
              >
                <option value="">All conversations</option>
                <option value="true">Needs review only</option>
                <option value="false">Clear / reviewed</option>
              </select>
            </label>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("");
                  setAssociationFilter("");
                  setNeedsReviewFilter("");
                  setOffset(0);
                }}
                className="min-h-10 rounded-xl border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-low"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {listError ? (
        <section
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-error/25 bg-error-container/20 p-4 text-xs text-on-error-container"
        >
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => void loadList()}
            className="min-h-9 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
          >
            Retry
          </button>
        </section>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <section
          aria-label="Conversation list"
          className={`min-w-0 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-3 sm:p-4 ${
            activeConversationId ? "hidden lg:block" : ""
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div>
              <h2 className="text-sm font-extrabold text-on-surface">
                Threads
              </h2>
              <p className="text-[10px] text-on-surface-variant">
                Newest recorded activity first
              </p>
            </div>
            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
              {total} total
            </span>
          </div>

          {loading ? (
            <div className="space-y-2" aria-label="Loading conversations">
              {[0, 1, 2].map((value) => (
                <div
                  key={value}
                  className="h-28 animate-pulse rounded-2xl bg-surface-container-low"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-low/50 p-6 text-center">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                mark_email_unread
              </span>
              <p className="mt-2 text-xs font-bold text-on-surface">
                {hasFilters ? "No conversations match" : "No conversations yet"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                {hasFilters
                  ? "Try clearing the status, association or review filter."
                  : "Replies associated with your outreach campaigns will appear here with their evidence."}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter("");
                    setAssociationFilter("");
                    setNeedsReviewFilter("");
                    setOffset(0);
                  }}
                  className="mt-3 min-h-9 rounded-lg border border-outline-variant/35 bg-surface-container-lowest px-3 text-[11px] font-semibold text-on-surface"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((conversation) => {
                const selected = activeConversationId === conversation.id;
                const lastActivity = conversationLastActivity(conversation);
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.id)}
                    aria-current={selected ? "true" : undefined}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                      selected
                        ? "border-primary/45 bg-primary-fixed/25"
                        : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 min-w-0 break-words text-xs font-bold leading-snug text-on-surface">
                        {conversation.subject || "(no subject)"}
                      </p>
                      {conversation.needs_review ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-tertiary-container px-2 py-0.5 text-[9px] font-bold text-on-tertiary-container">
                          <span
                            className="material-symbols-outlined text-[12px]"
                            aria-hidden="true"
                          >
                            priority_high
                          </span>
                          Review
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-on-surface-variant">
                      {conversationParticipantLabel(conversation)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CONVERSATION_STATUS_STYLES[conversation.status]}`}
                      >
                        {CONVERSATION_STATUS_LABELS[conversation.status]}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ASSOCIATION_STYLES[conversation.association_status]}`}
                      >
                        {ASSOCIATION_LABELS[conversation.association_status]}
                      </span>
                    </div>
                    <div className="mt-2 space-y-0.5 text-[10px] leading-relaxed text-on-surface-variant">
                      <p>{lastActivity.label}</p>
                      <p
                        className={
                          conversation.last_inbound_at
                            ? "font-semibold text-secondary"
                            : ""
                        }
                      >
                        {conversationInboundSummary(conversation)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/20 px-1 pt-3 text-[10px] text-on-surface-variant">
            <span>
              Showing {showingFrom}-{showingTo} of {total}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset(Math.max(0, offset - LIMIT))}
                className="min-h-8 rounded-lg border border-outline-variant/30 px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                {page} / {pageCount}
              </span>
              <button
                type="button"
                disabled={offset + LIMIT >= total || loading}
                onClick={() => setOffset(offset + LIMIT)}
                className="min-h-8 rounded-lg border border-outline-variant/30 px-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>

        <section
          aria-label="Conversation detail"
          className={`min-w-0 rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5 ${
            activeConversationId ? "" : "hidden lg:block"
          }`}
        >
          {!activeConversationId ? (
            <div className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-low/40 p-8 text-center">
              <span
                className="material-symbols-outlined text-3xl text-outline"
                aria-hidden="true"
              >
                forum
              </span>
              <p className="mt-2 text-sm font-bold text-on-surface">
                Select a conversation
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-on-surface-variant">
                Choose a thread to inspect message evidence, recorded
                classifications and human review actions.
              </p>
            </div>
          ) : detailError ? (
            <div
              role="alert"
              className="rounded-2xl border border-error/25 bg-error-container/20 p-5 text-xs text-on-error-container"
            >
              <p className="font-bold">Conversation could not be loaded</p>
              <p className="mt-1 leading-relaxed">{detailError}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void loadDetail(activeConversationId)}
                  className="min-h-9 rounded-lg bg-primary px-3 font-semibold text-on-primary"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={handleBackToList}
                  className="min-h-9 rounded-lg border border-outline-variant/35 px-3 font-semibold text-on-surface"
                >
                  Back to conversations
                </button>
              </div>
            </div>
          ) : !detailReady || !activeDetail ? (
            <div className="space-y-3" aria-label="Loading conversation detail">
              <div className="h-20 animate-pulse rounded-2xl bg-surface-container-low" />
              <div className="h-36 animate-pulse rounded-2xl bg-surface-container-low" />
              <div className="h-28 animate-pulse rounded-2xl bg-surface-container-low" />
            </div>
          ) : (
            <ConversationDetailPanel
              detail={activeDetail}
              canManage={canManage}
              actionBusy={actionBusy}
              actionError={actionError}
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
              confirmNoContact={confirmNoContact}
              activeOpportunity={activeOpportunity}
              pastOpportunities={pastOpportunities}
              canReadOpportunities={canReadOpps}
              onBack={handleBackToList}
              onResolveContact={(value) => {
                setResolveContact(value);
                const originalContact =
                  activeDetail?.conversation.contact_id ?? "";
                if (value !== originalContact) {
                  setResolveRecipient("");
                }
              }}
              onResolveCampaign={(value) => {
                setResolveCampaign(value);
                const originalCampaign =
                  activeDetail?.conversation.campaign_id ?? "";
                setResolveRecipient(
                  value === originalCampaign
                    ? activeDetail?.conversation.campaign_recipient_id ?? ""
                    : ""
                );
              }}
              onResolveRecipient={setResolveRecipient}
              onResolveNote={setResolveNote}
              onReviewNote={setReviewNote}
              onClassificationCategory={setClassificationCategory}
              onClassificationNote={setClassificationNote}
              onNoContactNote={setNoContactNote}
              onShowNoContactConfirm={() => setConfirmNoContact(true)}
              onCancelNoContactConfirm={() => setConfirmNoContact(false)}
              onStatusChange={handleStatusChange}
              onReview={() =>
                void runAction(
                  "review",
                  { note: reviewNote.trim() || null },
                  "Conversation marked for review."
                )
              }
              onResolve={handleResolve}
              onClassify={() =>
                void runAction(
                  "classifications",
                  {
                    category: classificationCategory,
                    notes: classificationNote.trim() || null,
                  },
                  "Reply classification recorded."
                )
              }
              onNoContact={() =>
                void runAction(
                  "no-contact",
                  { notes: noContactNote.trim() || null },
                  "No-contact decision recorded and follow-up stopped."
                )
              }
              onOpportunityCreated={handleOpportunityCreated}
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
  actionError: string | null;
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
  confirmNoContact: boolean;
  activeOpportunity: Opportunity | null;
  pastOpportunities: Opportunity[];
  canReadOpportunities: boolean;
  onBack: () => void;
  onResolveContact: (value: string) => void;
  onResolveCampaign: (value: string) => void;
  onResolveRecipient: (value: string) => void;
  onResolveNote: (value: string) => void;
  onReviewNote: (value: string) => void;
  onClassificationCategory: (value: ReplyClassificationCategory) => void;
  onClassificationNote: (value: string) => void;
  onNoContactNote: (value: string) => void;
  onShowNoContactConfirm: () => void;
  onCancelNoContactConfirm: () => void;
  onStatusChange: (value: ConversationStatus) => void;
  onReview: () => void;
  onResolve: () => void;
  onClassify: () => void;
  onNoContact: () => void;
  onOpportunityCreated: (opportunity: Opportunity) => void;
}

function ConversationDetailPanel({
  detail,
  canManage,
  actionBusy,
  actionError,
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
  confirmNoContact,
  activeOpportunity,
  pastOpportunities,
  canReadOpportunities,
  onBack,
  onResolveContact,
  onResolveCampaign,
  onResolveRecipient,
  onResolveNote,
  onReviewNote,
  onClassificationCategory,
  onClassificationNote,
  onNoContactNote,
  onShowNoContactConfirm,
  onCancelNoContactConfirm,
  onStatusChange,
  onReview,
  onResolve,
  onClassify,
  onNoContact,
  onOpportunityCreated,
}: ConversationDetailPanelProps) {
  const { conversation, messages, classifications, audit } = detail;
  const closed = conversation.status === "closed";
  const hasInboundEvidence = conversationHasInboundMessages(messages);
  const hasAssociationChanges =
    resolveContact !== (conversation.contact_id ?? "") ||
    resolveCampaign !== (conversation.campaign_id ?? "") ||
    resolveRecipient !== (conversation.campaign_recipient_id ?? "");
  const activeLinkedOpportunity =
    activeOpportunity && isActiveOpportunity(activeOpportunity)
      ? activeOpportunity
      : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-outline-variant/35 bg-surface-container-low px-3 text-[11px] font-semibold text-on-surface lg:hidden"
        >
          <span
            className="material-symbols-outlined text-[16px]"
            aria-hidden="true"
          >
            arrow_back
          </span>
          All conversations
        </button>
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${CONVERSATION_STATUS_STYLES[conversation.status]}`}
          >
            {CONVERSATION_STATUS_LABELS[conversation.status]}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${ASSOCIATION_STYLES[conversation.association_status]}`}
          >
            {ASSOCIATION_LABELS[conversation.association_status]}
          </span>
          {conversation.needs_review ? (
            <span className="rounded-full bg-tertiary-container px-2.5 py-1 text-[10px] font-bold text-on-tertiary-container">
              Needs human review
            </span>
          ) : null}
        </div>
        <h2 className="break-words text-base font-extrabold leading-snug text-on-surface sm:text-lg">
          {conversation.subject || "(no subject)"}
        </h2>
        <p className="text-xs leading-relaxed text-on-surface-variant">
          {conversationParticipantLabel(conversation)}
          {conversation.organisation_name
            ? ` | ${conversation.organisation_name}`
            : ""}
          {conversation.campaign_name
            ? ` | ${conversation.campaign_name}`
            : ""}
        </p>
        <dl className="grid grid-cols-1 gap-2 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] sm:grid-cols-3">
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Last inbound reply
            </dt>
            <dd className="mt-0.5 font-semibold text-on-surface">
              {conversation.last_inbound_at
                ? formatRecordDate(conversation.last_inbound_at)
                : "No inbound reply recorded"}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Last outbound activity
            </dt>
            <dd className="mt-0.5 font-semibold text-on-surface">
              {conversation.last_outbound_at
                ? formatRecordDate(conversation.last_outbound_at)
                : "No outbound activity recorded"}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-outline">
              Last message
            </dt>
            <dd className="mt-0.5 font-semibold text-on-surface">
              {conversation.last_message_at
                ? formatRecordDate(conversation.last_message_at)
                : "Not recorded"}
            </dd>
          </div>
        </dl>
        {conversation.association_notes ? (
          <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-[11px] leading-relaxed text-on-surface-variant">
            <span className="font-bold text-on-surface">
              Association note:{" "}
            </span>
            {conversation.association_notes}
          </p>
        ) : null}
      </header>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            Message evidence
          </h3>
          <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
            {messages.length} {messages.length === 1 ? "message" : "messages"}
          </span>
        </div>
        {messages.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-low/40 p-6 text-center text-xs text-on-surface-variant">
            No message evidence is linked to this conversation yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {messages.map((message) => (
              <article
                key={message.id}
                className={`rounded-2xl border p-3.5 ${messageEvidenceBorder(
                  message
                )}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${messageEvidenceTone(
                          message
                        )}`}
                      >
                        {messageDirectionLabel(message)}
                      </span>
                      <span className="min-w-0 break-words text-[11px] font-bold text-on-surface">
                        {message.subject || "(no subject)"}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-on-surface-variant">
                    {formatRecordDate(
                      message.timestamp ?? message.occurred_at,
                      "Time not recorded"
                    )}
                  </span>
                </div>
                <p className="mt-1.5 break-words text-[11px] leading-relaxed text-on-surface-variant">
                  {message.from_name || message.from_email || "Unknown sender"}
                  {message.to_emails.length > 0
                    ? ` -> ${message.to_emails.join(", ")}`
                    : ""}
                </p>
                <p
                  className={`mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed ${
                    message.content_unavailable
                      ? "italic text-on-surface-variant"
                      : "text-on-surface"
                  }`}
                >
                  {message.content_unavailable
                    ? "Stored message content is unavailable for this evidence link."
                    : message.body_text}
                </p>
                <div className="mt-2 border-t border-outline-variant/20 pt-2">
                  <p className="text-[10px] font-semibold text-on-surface-variant">
                    {messageDeliverySummary(message)}
                  </p>
                  {message.direction === "outbound" &&
                  message.delivery_failure_message ? (
                    <p className="mt-1 text-[10px] font-semibold text-error">
                      {message.delivery_failure_message}
                    </p>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
          Recorded reply classifications
        </h3>
        {classifications.length === 0 ? (
          <p className="rounded-xl border border-dashed border-outline-variant/35 bg-surface-container-low/40 p-4 text-[11px] text-on-surface-variant">
            No human or rule classification has been recorded for this
            conversation.
          </p>
        ) : (
          <div className="space-y-2">
            {classifications.map((classification) => (
              <div
                key={classification.id}
                className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-3"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CLASSIFICATION_STYLES[classification.category]}`}
                  >
                    {CLASSIFICATION_LABELS[classification.category]}
                  </span>
                  <span className="text-[10px] text-on-surface-variant">
                    {classification.source === "manual" ? "Manual" : "Rule"}{" "}
                    - {formatRecordDate(classification.classified_at)}
                  </span>
                </div>
                {classification.notes ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-on-surface">
                    {classification.notes}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {activeOpportunity || pastOpportunities.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            Linked opportunities
          </h3>
          <div className="space-y-2">
            {[activeOpportunity, ...pastOpportunities]
              .filter((item): item is Opportunity => Boolean(item))
              .map((opportunity) => (
                <a
                  key={opportunity.id}
                  href={
                    canReadOpportunities
                      ? `/opportunities?opportunity=${encodeURIComponent(
                          opportunity.id
                        )}`
                      : undefined
                  }
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/25 bg-surface-container-low px-3 py-2.5 text-xs ${
                    canReadOpportunities ? "hover:bg-surface-container" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="break-words font-bold text-on-surface">
                      {opportunity.title}
                    </p>
                    <p className="mt-0.5 text-[10px] text-on-surface-variant">
                      {opportunityStatusLabel(opportunity.status)}
                      {formatOpportunityValue(opportunity)
                        ? ` | ${formatOpportunityValue(opportunity)}`
                        : ""}
                    </p>
                  </div>
                  {canReadOpportunities ? (
                    <span className="text-[10px] font-bold text-primary">
                      Open opportunity -&gt;
                    </span>
                  ) : null}
                </a>
              ))}
          </div>
        </section>
      ) : null}

      {canManage ? (
        <section className="space-y-3 rounded-2xl border border-outline-variant/25 bg-surface-container-low p-3.5 sm:p-4">
          <div>
            <h3 className="text-sm font-extrabold text-on-surface">
              Human review and next steps
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
              Changes are recorded as workspace review actions. Replies are not
              composed or sent from Clientol in this release.
            </p>
          </div>

          {actionError ? (
            <p
              role="alert"
              className="rounded-xl border border-error/25 bg-error-container/30 px-3 py-2.5 text-[11px] font-semibold text-on-error-container"
            >
              {actionError}
            </p>
          ) : null}

          {closed ? (
            <div className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-3">
              <p className="text-xs font-bold text-on-surface">
                This conversation is closed.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                Reopen it before marking review, recording classifications or
                resolving associations. Only reopening to Open is allowed.
              </p>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => onStatusChange("open")}
                className="mt-2.5 inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary disabled:opacity-50"
              >
                Reopen conversation
              </button>
            </div>
          ) : (
            <>
              <label className="block text-[11px] font-semibold text-on-surface-variant">
                Workflow status
                <select
                  value={conversation.status}
                  disabled={actionBusy}
                  onChange={(event) =>
                    onStatusChange(event.target.value as ConversationStatus)
                  }
                  className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                >
                  {CONVERSATION_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10px] font-normal leading-relaxed text-on-surface-variant">
                  Workflow status is a review label. It is not read/unread or
                  archive state.
                </span>
              </label>

              {activeLinkedOpportunity ? (
                <div className="rounded-xl border border-secondary/25 bg-secondary-fixed/30 p-3 text-[11px] text-on-secondary-fixed-variant">
                  <p className="font-bold">
                    An active opportunity already exists for this conversation.
                  </p>
                  <a
                    href={`/opportunities?opportunity=${encodeURIComponent(
                      activeLinkedOpportunity.id
                    )}`}
                    className="mt-1 inline-flex min-h-8 items-center font-bold underline"
                  >
                    Open {activeLinkedOpportunity.title}
                  </a>
                </div>
              ) : (
                <div className="rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-3">
                  <p className="text-xs font-bold text-on-surface">
                    Turn qualified interest into an opportunity
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-on-surface-variant">
                    The opportunity keeps this conversation as its source.
                    Existing duplicate protection remains enforced.
                  </p>
                  <div className="mt-2">
                    <ConvertToOpportunityButton
                      defaultTitle={
                        conversation.subject || "Conversation Opportunity"
                      }
                      sourceConversationId={conversation.id}
                      organisationId={conversation.organisation_id}
                      contactId={conversation.contact_id}
                      buttonLabel="Convert to opportunity"
                      onOpportunityCreated={onOpportunityCreated}
                    />
                  </div>
                </div>
              )}

              <details className="group rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-bold text-on-surface [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span
                      className="material-symbols-outlined text-[17px] text-primary"
                      aria-hidden="true"
                    >
                      label
                    </span>
                    Record reply classification
                  </span>
                  <span
                    className="material-symbols-outlined text-[18px] text-outline transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <div className="space-y-2.5 border-t border-outline-variant/20 p-3">
                  {hasInboundEvidence ? (
                    <>
                      <label className="block text-[11px] font-semibold text-on-surface-variant">
                        Reply meaning
                        <select
                          value={classificationCategory}
                          disabled={actionBusy}
                          onChange={(event) =>
                            onClassificationCategory(
                              event.target.value as ReplyClassificationCategory
                            )
                          }
                          className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                        >
                          {REPLY_CLASSIFICATION_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-[11px] font-semibold text-on-surface-variant">
                        Classification note (optional)
                        <input
                          value={classificationNote}
                          disabled={actionBusy}
                          onChange={(event) =>
                            onClassificationNote(event.target.value)
                          }
                          maxLength={2000}
                          placeholder="Evidence for this classification"
                          className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                        />
                      </label>
                      <p className="text-[10px] leading-relaxed text-on-surface-variant">
                        An uncertain classification keeps the conversation in
                        the review queue. Confirmed classifications may stop
                        follow-up for the linked campaign recipient.
                      </p>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={onClassify}
                        className="inline-flex min-h-9 items-center justify-center rounded-xl bg-primary px-3.5 text-[11px] font-semibold text-on-primary disabled:opacity-50"
                      >
                        {actionBusy ? "Recording..." : "Record classification"}
                      </button>
                    </>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-on-surface-variant">
                      No inbound message is linked to this conversation, so
                      there is no reply evidence to classify. Outbound messages
                      are never treated as replies.
                    </p>
                  )}
                </div>
              </details>

              <details className="group rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-bold text-on-surface [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span
                      className="material-symbols-outlined text-[17px] text-primary"
                      aria-hidden="true"
                    >
                      rule
                    </span>
                    Queue for human review
                  </span>
                  <span
                    className="material-symbols-outlined text-[18px] text-outline transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <div className="space-y-2.5 border-t border-outline-variant/20 p-3">
                  <p className="text-[11px] leading-relaxed text-on-surface-variant">
                    Marking for review sets this conversation to Needs review
                    and Association to Ambiguous until a human resolves it.
                  </p>
                  <label className="block text-[11px] font-semibold text-on-surface-variant">
                    Review note (optional)
                    <input
                      value={reviewNote}
                      disabled={actionBusy}
                      onChange={(event) => onReviewNote(event.target.value)}
                      maxLength={1000}
                      placeholder="What needs a human decision?"
                      className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={onReview}
                    className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
                  >
                    {actionBusy ? "Working..." : "Mark for review"}
                  </button>
                </div>
              </details>

              <details className="group rounded-xl border border-outline-variant/25 bg-surface-container-lowest">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-bold text-on-surface [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span
                      className="material-symbols-outlined text-[17px] text-primary"
                      aria-hidden="true"
                    >
                      link
                    </span>
                    Resolve association
                  </span>
                  <span
                    className="material-symbols-outlined text-[18px] text-outline transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <div className="space-y-2.5 border-t border-outline-variant/20 p-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <label className="block text-[11px] font-semibold text-on-surface-variant">
                      Contact
                      <select
                        value={resolveContact}
                        disabled={actionBusy}
                        onChange={(event) =>
                          onResolveContact(event.target.value)
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface"
                      >
                        <option value="">No contact</option>
                        {contacts.map((contact) => (
                          <option key={contact.id} value={contact.id}>
                            {contact.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[11px] font-semibold text-on-surface-variant">
                      Campaign
                      <select
                        value={resolveCampaign}
                        disabled={actionBusy}
                        onChange={(event) =>
                          onResolveCampaign(event.target.value)
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface"
                      >
                        <option value="">No campaign</option>
                        {campaigns.map((campaign) => (
                          <option key={campaign.id} value={campaign.id}>
                            {campaign.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[11px] font-semibold text-on-surface-variant">
                      Campaign recipient
                      <select
                        value={resolveRecipient}
                        disabled={actionBusy || recipients.length === 0}
                        onChange={(event) =>
                          onResolveRecipient(event.target.value)
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-2.5 text-xs text-on-surface disabled:opacity-60"
                      >
                        <option value="">No recipient</option>
                        {recipients.map((recipient) => (
                          <option key={recipient.id} value={recipient.id}>
                            {recipient.recipient_name} - {recipient.email}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="text-[10px] leading-relaxed text-on-surface-variant">
                    Only changed fields are submitted, so unchanged
                    associations stay intact. Clearing a contact also clears
                    its organisation.
                  </p>
                  <label className="block text-[11px] font-semibold text-on-surface-variant">
                    Resolution note (optional)
                    <input
                      value={resolveNote}
                      disabled={actionBusy}
                      onChange={(event) => onResolveNote(event.target.value)}
                      maxLength={1000}
                      placeholder="Evidence used to resolve this association"
                      className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={actionBusy || !hasAssociationChanges}
                    onClick={onResolve}
                    className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
                  >
                    {actionBusy
                      ? "Resolving..."
                      : "Resolve association"}
                  </button>
                  {!hasAssociationChanges ? (
                    <p className="text-[10px] text-on-surface-variant">
                      Change a contact, campaign or recipient first.
                    </p>
                  ) : null}
                </div>
              </details>

              <details className="group rounded-xl border border-error/25 bg-error-container/10">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-bold text-error [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span
                      className="material-symbols-outlined text-[17px]"
                      aria-hidden="true"
                    >
                      block
                    </span>
                    No-contact stop signal
                  </span>
                  <span
                    className="material-symbols-outlined text-[18px] transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <div className="space-y-2.5 border-t border-error/20 p-3">
                  <p className="text-[11px] leading-relaxed text-on-surface-variant">
                    Record an explicit no-contact decision to close the
                    conversation, mark the linked recipient opted out and stop
                    scheduled follow-up. Use only when contact should stop.
                  </p>
                  <label className="block text-[11px] font-semibold text-on-surface-variant">
                    No-contact note (optional)
                    <input
                      value={noContactNote}
                      disabled={actionBusy}
                      onChange={(event) => onNoContactNote(event.target.value)}
                      maxLength={1000}
                      placeholder="Why contact should stop"
                      className="mt-1 min-h-10 w-full rounded-xl border border-outline-variant/40 bg-surface-container-lowest px-3 text-xs text-on-surface"
                    />
                  </label>
                  {!confirmNoContact ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={onShowNoContactConfirm}
                      className="inline-flex min-h-9 items-center justify-center rounded-xl border border-error/35 bg-surface-container-lowest px-3.5 text-[11px] font-semibold text-error disabled:opacity-50"
                    >
                      Record no-contact...
                    </button>
                  ) : (
                    <div
                      role="alertdialog"
                      aria-label="Confirm no-contact decision"
                      className="space-y-2 rounded-xl border border-error/30 bg-surface-container-lowest p-3"
                    >
                      <p className="text-[11px] font-bold text-error">
                        Confirm no-contact decision?
                      </p>
                      <p className="text-[11px] leading-relaxed text-on-surface-variant">
                        This records an unsubscribe classification, closes the
                        conversation and stops follow-up for the linked
                        recipient.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={onNoContact}
                          className="inline-flex min-h-9 items-center justify-center rounded-xl bg-error px-3.5 text-[11px] font-semibold text-on-error disabled:opacity-50"
                        >
                          {actionBusy
                            ? "Recording..."
                            : "Confirm no-contact"}
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={onCancelNoContactConfirm}
                          className="inline-flex min-h-9 items-center justify-center rounded-xl border border-outline-variant/35 px-3.5 text-[11px] font-semibold text-on-surface disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </details>
            </>
          )}
        </section>
      ) : (
        <p className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3 text-[11px] leading-relaxed text-on-surface-variant">
          Your role has read-only conversation access. Review actions are
          hidden.
        </p>
      )}

      <details className="group rounded-2xl border border-outline-variant/25 bg-surface-container-lowest">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-xs font-bold text-on-surface [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-[17px] text-outline"
              aria-hidden="true"
            >
              history
            </span>
            Audit trail
            <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-semibold text-on-surface-variant">
              {audit.length}
            </span>
          </span>
          <span
            className="material-symbols-outlined text-[18px] text-outline transition-transform group-open:rotate-180"
            aria-hidden="true"
          >
            expand_more
          </span>
        </summary>
        <div className="border-t border-outline-variant/20 p-3.5">
          {audit.length === 0 ? (
            <p className="text-[11px] text-on-surface-variant">
              No conversation audit events have been recorded.
            </p>
          ) : (
            <ol className="space-y-2">
              {audit.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-outline-variant/20 bg-surface-container-low px-3 py-2 text-[10px]"
                >
                  <span className="font-semibold text-on-surface">
                    {event.event_type
                      .replaceAll("_", " ")
                      .replace(/\b\w/g, (character) =>
                        character.toUpperCase()
                      )}
                  </span>
                  <span className="text-on-surface-variant">
                    {formatRecordDate(event.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </details>
    </div>
  );
}
