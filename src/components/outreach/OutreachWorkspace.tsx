"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import CampaignActivity from "@/components/outreach/CampaignActivity";
import CampaignPreparation, {
  type PrepStep,
} from "@/components/outreach/CampaignPreparation";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import type {
  CampaignExecution,
  DeliveryAttempt,
} from "@/lib/delivery-types";
import { useCurrentPlatformUser } from "@/lib/demo/platform-admin-hooks";
import { formatApiError } from "@/lib/display";
import type { Contact, Lead, Organisation } from "@/lib/intelligence-types";
import {
  CAMPAIGN_STATUS_STYLES,
  campaignStatusLabel,
  formatOutreachDate,
  isCampaignEditableStatus,
} from "@/lib/outreach-display";
import type {
  Campaign,
  CampaignApproval,
  CampaignDetail,
  CampaignRecipient,
  FollowUpProgress,
  FollowUpSequence,
  MessageDraft,
} from "@/lib/outreach-types";
import {
  canActivateCampaigns,
  canApproveCampaigns,
  canCancelCampaigns,
  canManageCampaigns,
  canManageDeliveries,
  canPauseCampaigns,
  canReadDeliveries,
  canReadSenderAccounts,
  canResumeCampaigns,
} from "@/lib/permissions";
import type { SenderAccount } from "@/lib/sender-account-types";

const PREP_STEPS: PrepStep[] = ["basics", "audience", "message", "review"];

function parsePrepStep(value: string | null): PrepStep | null {
  return value && (PREP_STEPS as string[]).includes(value)
    ? (value as PrepStep)
    : null;
}

function defaultPrepStep(campaign: CampaignDetail): PrepStep {
  if (campaign.status === "in_review" || campaign.status === "approved") {
    return "review";
  }
  if (campaign.recipient_count === 0) return "audience";
  if (campaign.message_draft_count < campaign.approved_recipient_count) {
    return "message";
  }
  return "review";
}

function campaignUrl(campaign: CampaignDetail): string {
  const params = new URLSearchParams({ campaign: campaign.id });
  if (isCampaignEditableStatus(campaign.status)) {
    params.set("step", defaultPrepStep(campaign));
  } else {
    params.set("step", "activity");
  }
  return `/outreach?${params.toString()}`;
}

function campaignActionLabel(campaign: CampaignDetail): string {
  if (!isCampaignEditableStatus(campaign.status)) return "View activity";
  if (campaign.status === "in_review") return "Review approval";
  if (campaign.status === "approved") return "Review and launch";
  return "Continue preparation";
}

export default function OutreachWorkspace() {
  const { api, workspace, isDemoMode } = useWorkspace();
  const { user: platformUser } = useCurrentPlatformUser();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const selectedCampaignId = searchParams.get("campaign");
  const requestedStep = parsePrepStep(searchParams.get("step"));
  const role = workspace?.role;
  const canManage = canManageCampaigns(role);
  const canApprove = canApproveCampaigns(role);
  const canActivate = canActivateCampaigns(role);
  const canPause = canPauseCampaigns(role);
  const canResume = canResumeCampaigns(role);
  const canCancel = canCancelCampaigns(role);
  const canReadDelivery = canReadDeliveries(role);
  const canManageDelivery = canManageDeliveries(role);
  const canReadSenders = canReadSenderAccounts(role);
  const creditBalance = isDemoMode ? platformUser?.creditsBalance ?? null : null;

  const [campaigns, setCampaigns] = useState<CampaignDetail[]>([]);
  const [executionByCampaign, setExecutionByCampaign] = useState<
    Record<string, CampaignExecution | null>
  >({});
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [senderAccounts, setSenderAccounts] = useState<SenderAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<CampaignDetail | null>(
    null
  );
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [approvals, setApprovals] = useState<CampaignApproval[]>([]);
  const [drafts, setDrafts] = useState<Record<string, MessageDraft | null>>({});
  const [followUpSequence, setFollowUpSequence] =
    useState<FollowUpSequence | null>(null);
  const [followUpProgress, setFollowUpProgress] = useState<FollowUpProgress[]>(
    []
  );
  const [execution, setExecution] = useState<CampaignExecution | null>(null);
  const [attempts, setAttempts] = useState<DeliveryAttempt[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const updateQuery = useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(changes).forEach(([key, value]) => {
        if (value === null || value === "") params.delete(key);
        else params.set(key, value);
      });
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const loadExecutionMap = useCallback(
    async (base: string, details: CampaignDetail[]) => {
      if (!canReadDelivery) {
        setExecutionByCampaign({});
        return;
      }
      const results = await Promise.allSettled(
        details.map((campaign) =>
          api.get<CampaignExecution>(`${base}/campaigns/${campaign.id}/execution`)
        )
      );
      const next: Record<string, CampaignExecution | null> = {};
      results.forEach((result, index) => {
        next[details[index].id] =
          result.status === "fulfilled" ? result.value : null;
      });
      setExecutionByCampaign(next);
    },
    [api, canReadDelivery]
  );

  const refreshCampaignList = useCallback(async () => {
    if (!workspace) return;
    const base = `/workspaces/${workspace.id}`;
    try {
      const campaignList = await api.get<Campaign[]>(
        `${base}/campaigns?limit=200`
      );
      const details = await Promise.all(
        campaignList.map((campaign) =>
          api.get<CampaignDetail>(`${base}/campaigns/${campaign.id}`)
        )
      );
      setCampaigns(details);
      await loadExecutionMap(base, details);
    } catch (refreshError) {
      setError(
        formatApiError(refreshError, "Unable to refresh outreach campaigns.")
      );
    }
  }, [api, loadExecutionMap, workspace]);

  const loadWorkspaceData = useCallback(async () => {
    if (!workspace) {
      setLoading(false);
      return;
    }
    const base = `/workspaces/${workspace.id}`;
    setLoading(true);
    setError(null);
    try {
      const campaignList = await api.get<Campaign[]>(
        `${base}/campaigns?limit=200`
      );
      const details = await Promise.all(
        campaignList.map((campaign) =>
          api.get<CampaignDetail>(`${base}/campaigns/${campaign.id}`)
        )
      );
      const [contactList, leadList, organisationList] = await Promise.all([
        api.get<Contact[]>(`${base}/contacts?limit=200`),
        api.get<Lead[]>(`${base}/leads?limit=200`),
        api.get<Organisation[]>(`${base}/organisations?limit=200`),
      ]);
      let senders: SenderAccount[] = [];
      if (canReadSenders) {
        try {
          senders = await api.get<SenderAccount[]>(
            `${base}/sender-accounts`
          );
        } catch {
          senders = [];
        }
      }
      setCampaigns(details);
      setContacts(contactList);
      setLeads(leadList);
      setOrganisations(organisationList);
      setSenderAccounts(senders);
      await loadExecutionMap(base, details);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 403) {
        setError(
          "Your role does not include outreach campaign access. Ask a workspace Owner or Admin."
        );
      } else {
        setError(formatApiError(loadError, "Unable to load outreach campaigns."));
      }
    } finally {
      setLoading(false);
    }
  }, [api, canReadSenders, loadExecutionMap, workspace]);

  const loadSelectedCampaign = useCallback(async () => {
    if (!workspace || !selectedCampaignId) {
      setSelectedDetail(null);
      setRecipients([]);
      setApprovals([]);
      setDrafts({});
      setFollowUpSequence(null);
      setFollowUpProgress([]);
      setExecution(null);
      setAttempts([]);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    const base = `/workspaces/${workspace.id}`;
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [detail, recipientList, approvalList, sequence, progressList] =
        await Promise.all([
          api.get<CampaignDetail>(
            `${base}/campaigns/${selectedCampaignId}`
          ),
          api.get<CampaignRecipient[]>(
            `${base}/campaigns/${selectedCampaignId}/recipients`
          ),
          api.get<CampaignApproval[]>(
            `${base}/campaigns/${selectedCampaignId}/approvals`
          ),
          api.get<FollowUpSequence>(
            `${base}/campaigns/${selectedCampaignId}/follow-up-sequence`
          ),
          api.get<FollowUpProgress[]>(
            `${base}/campaigns/${selectedCampaignId}/follow-up-progress`
          ),
        ]);

      let currentExecution: CampaignExecution | null = null;
      let currentAttempts: DeliveryAttempt[] = [];
      if (canReadDelivery) {
        try {
          currentExecution = await api.get<CampaignExecution>(
            `${base}/campaigns/${selectedCampaignId}/execution`
          );
          currentAttempts = await api.get<DeliveryAttempt[]>(
            `${base}/campaigns/${selectedCampaignId}/delivery-attempts`
          );
        } catch (executionError) {
          if (
            !(executionError instanceof ApiError && executionError.status === 404)
          ) {
            throw executionError;
          }
        }
      }

      const draftEntries = await Promise.all(
        recipientList
          .filter((recipient) => recipient.status !== "excluded")
          .map(async (recipient) => {
            try {
              const draft = await api.get<MessageDraft>(
                `${base}/campaigns/${selectedCampaignId}/recipients/${recipient.id}/message-draft`
              );
              return [recipient.id, draft] as const;
            } catch (draftError) {
              if (draftError instanceof ApiError && draftError.status === 404) {
                return [recipient.id, null] as const;
              }
              throw draftError;
            }
          })
      );

      setSelectedDetail(detail);
      setRecipients(recipientList);
      setApprovals(approvalList);
      setFollowUpSequence(sequence);
      setFollowUpProgress(progressList);
      setExecution(currentExecution);
      setAttempts(currentAttempts);
      setDrafts(Object.fromEntries(draftEntries));
    } catch (loadError) {
      setSelectedDetail(null);
      setRecipients([]);
      setApprovals([]);
      setDrafts({});
      setFollowUpSequence(null);
      setFollowUpProgress([]);
      setExecution(null);
      setAttempts([]);
      setDetailError(
        formatApiError(loadError, "Unable to load the outreach campaign.")
      );
    } finally {
      setDetailLoading(false);
    }
  }, [api, canReadDelivery, selectedCampaignId, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSelectedCampaign();
  }, [loadSelectedCampaign]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refreshSelected = useCallback(async () => {
    await Promise.all([loadSelectedCampaign(), refreshCampaignList()]);
  }, [loadSelectedCampaign, refreshCampaignList]);

  const activePrepStep: PrepStep =
    selectedDetail &&
    isCampaignEditableStatus(selectedDetail.status) &&
    requestedStep
      ? requestedStep
      : selectedDetail
        ? defaultPrepStep(selectedDetail)
        : "basics";

  const nextPrepCampaign = useMemo(
    () =>
      campaigns.find((campaign) =>
        ["draft", "in_review", "approved"].includes(campaign.status)
      ) ?? null,
    [campaigns]
  );
  const issueCampaigns = useMemo(
    () =>
      campaigns.filter((campaign) => {
        const item = executionByCampaign[campaign.id];
        return Boolean(
          item &&
            (item.failed_count > 0 ||
              item.status === "failed" ||
              item.uncertain_count > 0)
        );
      }),
    [campaigns, executionByCampaign]
  );

  const connectedSenders = useMemo(
    () =>
      senderAccounts.filter(
        (account) =>
          account.account_status === "active" &&
          account.connection_status === "connected"
      ),
    [senderAccounts]
  );

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || creating) return;
    if (!createName.trim()) {
      setCreateError("Campaign name is required.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns`,
        {
          name: createName.trim(),
          description: createDescription.trim() || null,
        }
      );
      if (
        !created.sender_account_id &&
        connectedSenders.length > 0 &&
        canManage
      ) {
        try {
          await api.put<CampaignDetail>(
            `/workspaces/${workspace.id}/campaigns/${created.id}/sender-account`,
            { sender_account_id: connectedSenders[0].id }
          );
        } catch {
          // The review step will surface the missing sending identity.
        }
      }
      setShowCreate(false);
      setCreateName("");
      setCreateDescription("");
      await refreshCampaignList();
      updateQuery({ campaign: created.id, step: "audience" });
      onSuccess("Draft campaign created.");
    } catch (createErrorValue) {
      setCreateError(
        formatApiError(createErrorValue, "Unable to create the campaign.")
      );
    } finally {
      setCreating(false);
    }
  };

  const onSuccess = useCallback((message: string) => {
    setNotice(message);
  }, []);

  if (!workspace && loading) {
    return (
      <DashboardShell
        title="Outreach"
        subtitle="Prepare campaigns and launch when ready"
      >
        <div className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-10 text-center">
          <span className="material-symbols-outlined inline-block animate-spin text-2xl text-primary">
            progress_activity
          </span>
          <p className="mt-2 text-xs text-on-surface-variant">
            Loading workspace…
          </p>
        </div>
      </DashboardShell>
    );
  }

  if (!workspace) {
    return (
      <DashboardShell
        title="Outreach"
        subtitle="Prepare campaigns and launch when ready"
      >
        <div className="rounded-2xl border border-error/20 bg-error-container/20 p-6 text-sm text-error">
          Select an active workspace before preparing outreach.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Outreach"
      subtitle="Prepare campaigns and launch when ready"
    >
      {notice ? (
        <div className="fixed bottom-20 right-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-inverse-surface px-4 py-2.5 text-xs font-semibold text-inverse-on-surface shadow-lg sm:left-auto">
          <span className="material-symbols-outlined text-[16px] text-secondary">
            check_circle
          </span>
          <span>{notice}</span>
        </div>
      ) : null}

      {selectedCampaignId ? (
        <div className="space-y-4 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/outreach"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[17px]">
                arrow_back
              </span>
              Back to campaigns
            </Link>
            <button
              type="button"
              onClick={() => void refreshSelected()}
              disabled={detailLoading}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[11px] font-bold text-on-surface disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]">
                refresh
              </span>
              Refresh
            </button>
          </div>

          {detailLoading && !selectedDetail ? (
            <div className="space-y-3">
              <div className="h-32 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
              <div className="h-56 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
            </div>
          ) : null}

          {!detailLoading && detailError ? (
            <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
              <p className="text-sm font-bold text-error">
                Unable to load this campaign
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">
                {detailError}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void refreshSelected()}
                  className="min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                >
                  Try again
                </button>
                <Link
                  href="/outreach"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-outline-variant/35 bg-surface-container-low px-3.5 text-[11px] font-bold text-on-surface"
                >
                  Back to campaigns
                </Link>
              </div>
            </div>
          ) : null}

          {selectedDetail ? (
            isCampaignEditableStatus(selectedDetail.status) ? (
              <CampaignPreparation
                key={selectedDetail.id}
                campaign={selectedDetail}
                recipients={recipients}
                approvals={approvals}
                drafts={drafts}
                followUpSequence={followUpSequence}
                followUpProgress={followUpProgress}
                contacts={contacts}
                leads={leads}
                organisations={organisations}
                senderAccounts={senderAccounts}
                execution={execution}
                activeStep={activePrepStep}
                onStepChange={(step) =>
                  updateQuery({
                    campaign: selectedDetail.id,
                    step,
                  })
                }
                canManage={canManage}
                canApprove={canApprove}
                canActivate={canActivate}
                canCancel={canCancel}
                isDemoMode={isDemoMode}
                creditBalance={creditBalance}
                onRefresh={refreshSelected}
                onSuccess={onSuccess}
              />
            ) : (
              <CampaignActivity
                key={selectedDetail.id}
                campaign={selectedDetail}
                recipients={recipients}
                approvals={approvals}
                execution={execution}
                attempts={attempts}
                drafts={drafts}
                followUpProgress={followUpProgress}
                senderAccounts={senderAccounts}
                isDemoMode={isDemoMode}
                canPause={canPause}
                canResume={canResume}
                canCancel={canCancel}
                canManageDelivery={canManageDelivery}
                onRefresh={refreshSelected}
                onSuccess={onSuccess}
              />
            )
          ) : null}
        </div>
      ) : (
        <div className="space-y-4 pb-4">
          {loading ? (
            <div className="space-y-3">
              <div className="h-36 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
              <div className="h-48 animate-pulse rounded-2xl border border-outline-variant/20 bg-surface-container-lowest" />
            </div>
          ) : null}

          {!loading && error ? (
            <div className="rounded-2xl border border-error/20 bg-error-container/20 p-5">
              <p className="text-sm font-bold text-error">
                Unable to load outreach
              </p>
              <p className="mt-1 text-xs text-on-surface-variant">{error}</p>
              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                className="mt-3 min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
              >
                Try again
              </button>
            </div>
          ) : null}

          {!loading && !error ? (
            <>
              <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
                        Platform User · Outreach
                      </p>
                      {isDemoMode ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          Simulated demo sending
                        </span>
                      ) : null}
                    </div>
                    <h1 className="mt-1 text-xl font-extrabold tracking-tight text-on-surface sm:text-2xl">
                      Campaigns
                    </h1>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                      Select saved leads, prepare messages, review readiness and
                      launch when you are ready. Saving a draft never sends
                      email.
                    </p>
                  </div>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreate((current) => !current);
                        setCreateError(null);
                      }}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        {showCreate ? "close" : "add"}
                      </span>
                      {showCreate ? "Cancel" : "New campaign"}
                    </button>
                  ) : (
                    <p className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2 text-[11px] text-on-surface-variant">
                      Read-only: your role can view campaigns but cannot create
                      or edit them.
                    </p>
                  )}
                </div>

                {showCreate && canManage ? (
                  <form
                    onSubmit={handleCreate}
                    className="mt-4 rounded-xl border border-outline-variant/25 bg-surface-container-low p-3.5"
                  >
                    <h2 className="text-sm font-bold text-on-surface">
                      New campaign
                    </h2>
                    <p className="mt-0.5 text-[11px] text-on-surface-variant">
                      Create a draft first. You will choose recipients, prepare
                      messages and review readiness before launch.
                    </p>
                    {createError ? (
                      <p
                        role="alert"
                        className="mt-2 rounded-lg border border-error/20 bg-error-container/20 px-3 py-2 text-xs text-error"
                      >
                        {createError}
                      </p>
                    ) : null}
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant"
                          htmlFor="outreach-create-name"
                        >
                          Campaign name *
                        </label>
                        <input
                          id="outreach-create-name"
                          value={createName}
                          onChange={(event) =>
                            setCreateName(event.target.value)
                          }
                          className="w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
                          placeholder="e.g. UK FinTech RevOps Q2"
                        />
                      </div>
                      <div>
                        <label
                          className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant"
                          htmlFor="outreach-create-description"
                        >
                          Description or objective (optional)
                        </label>
                        <input
                          id="outreach-create-description"
                          value={createDescription}
                          onChange={(event) =>
                            setCreateDescription(event.target.value)
                          }
                          className="w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface"
                          placeholder="Optional internal context"
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="submit"
                        disabled={creating}
                        className="min-h-10 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary disabled:opacity-50"
                      >
                        {creating ? "Creating…" : "Create draft"}
                      </button>
                    </div>
                  </form>
                ) : null}
              </section>

              {issueCampaigns.length > 0 ? (
                <section className="rounded-2xl border border-error/20 bg-error-container/20 p-4 sm:p-5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-error">
                    <span className="material-symbols-outlined text-[17px]">
                      report
                    </span>
                    Campaign issues need attention
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {issueCampaigns.map((campaign) => {
                      const item = executionByCampaign[campaign.id];
                      return (
                        <li
                          key={campaign.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant"
                        >
                          <span>
                            <strong className="font-semibold text-on-surface">
                              {campaign.name}
                            </strong>
                            : {item?.failed_count ?? 0} failed
                            {item?.uncertain_count
                              ? ` · ${item.uncertain_count} uncertain`
                              : ""}
                            .
                          </span>
                          <Link
                            href={campaignUrl(campaign)}
                            className="font-bold text-primary hover:underline"
                          >
                            Review activity
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              {nextPrepCampaign ? (
                <section className="rounded-2xl border border-primary/25 bg-primary-fixed/25 p-4 sm:p-5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                    Next step
                  </p>
                  <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-bold text-on-surface">
                        {nextPrepCampaign.status === "draft"
                          ? `Continue preparing ${nextPrepCampaign.name}`
                          : nextPrepCampaign.status === "in_review"
                            ? `Review approval for ${nextPrepCampaign.name}`
                            : `Review and launch ${nextPrepCampaign.name}`}
                      </h2>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-on-surface-variant">
                        {nextPrepCampaign.status === "draft"
                          ? "Complete audience, message and readiness checks before submitting for approval."
                          : nextPrepCampaign.status === "in_review"
                            ? "An authorised approver must approve this revision before it can launch."
                            : "Approval is recorded. Review sending requirements and confirm launch when ready."}
                      </p>
                    </div>
                    <Link
                      href={campaignUrl(nextPrepCampaign)}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-[11px] font-bold text-on-primary"
                    >
                      Open campaign
                      <span className="material-symbols-outlined text-[16px]">
                        arrow_forward
                      </span>
                    </Link>
                  </div>
                </section>
              ) : null}

              {campaigns.length === 0 ? (
                <section className="rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 sm:p-10 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-fixed text-on-primary-fixed-variant">
                    <span className="material-symbols-outlined text-2xl">
                      campaign
                    </span>
                  </div>
                  <h2 className="mt-3 text-lg font-extrabold text-on-surface">
                    Create your first campaign
                  </h2>
                  <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                    Start with a name, choose saved leads and eligible contacts,
                    prepare a message, review readiness and explicitly launch.
                  </p>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreate(true);
                        setCreateError(null);
                      }}
                      className="mt-4 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-on-primary"
                    >
                      <span className="material-symbols-outlined text-[17px]">
                        add
                      </span>
                      New campaign
                    </button>
                  ) : null}
                </section>
              ) : (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-on-surface">
                      Your campaigns ({campaigns.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => void refreshCampaignList()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low px-3 text-[10px] font-bold text-on-surface"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        refresh
                      </span>
                      Refresh
                    </button>
                  </div>
                  <div className="space-y-3">
                    {campaigns.map((campaign) => {
                      const item = executionByCampaign[campaign.id];
                      const editable = isCampaignEditableStatus(campaign.status);
                      return (
                        <article
                          key={campaign.id}
                          className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-5"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="break-words text-base font-extrabold text-on-surface">
                                  {campaign.name}
                                </h3>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${CAMPAIGN_STATUS_STYLES[campaign.status]}`}
                                >
                                  {campaignStatusLabel(campaign.status)}
                                </span>
                              </div>
                              {campaign.description ? (
                                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-on-surface-variant">
                                  {campaign.description}
                                </p>
                              ) : null}
                              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">
                                <span>
                                  {campaign.recipient_count} recipient
                                  {campaign.recipient_count === 1 ? "" : "s"}
                                </span>
                                {campaign.approved_recipient_count > 0 &&
                                editable ? (
                                  <span>
                                    {campaign.approved_recipient_count} approved
                                  </span>
                                ) : null}
                                {item ? (
                                  <span>
                                    {item.accepted_count} accepted ·{" "}
                                    {item.failed_count} failed
                                  </span>
                                ) : null}
                                <span>
                                  Created {formatOutreachDate(campaign.created_at)}
                                </span>
                              </div>
                              {item &&
                              (item.failed_count > 0 ||
                                item.uncertain_count > 0 ||
                                item.status === "paused") ? (
                                <p className="mt-1.5 rounded-lg bg-error-container/20 px-2.5 py-1.5 text-[10px] text-error">
                                  {item.failed_count > 0
                                    ? `${item.failed_count} delivery attempt${item.failed_count === 1 ? "" : "s"} failed.`
                                    : item.uncertain_count > 0
                                      ? `${item.uncertain_count} attempt${item.uncertain_count === 1 ? "" : "s"} need review.`
                                      : "Sending is paused."}
                                </p>
                              ) : null}
                            </div>
                            <Link
                              href={campaignUrl(campaign)}
                              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary-fixed/30 px-4 text-xs font-bold text-primary hover:bg-primary-fixed"
                            >
                              {campaignActionLabel(campaign)}
                              <span className="material-symbols-outlined text-[17px]">
                                arrow_forward
                              </span>
                            </Link>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : null}
        </div>
      )}
    </DashboardShell>
  );
}
