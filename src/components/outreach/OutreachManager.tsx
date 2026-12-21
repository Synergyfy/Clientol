"use client";

import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import { ApiError } from "@/lib/api";
import { formatApiError } from "@/lib/display";
import type { Contact } from "@/lib/intelligence-types";
import type { SenderAccount } from "@/lib/sender-account-types";
import {
  type CampaignExecution,
  type DeliveryAttempt,
  type DeliveryProcessResult,
  type DeliveryRecoveryResult,
  type DeliverySettings,
} from "@/lib/delivery-types";
import {
  type Campaign,
  type CampaignApproval,
  type CampaignDetail,
  type CampaignMessageFormat,
  type CampaignRecipient,
  type CampaignRecipientStatus,
  type CampaignStatus,
  type FollowUpProgress,
  type FollowUpProgressionStatus,
  type FollowUpSequence,
  type MessageDraft,
  type RecipientEligibility,
  RECIPIENT_STATUS_OPTIONS,
  CAMPAIGN_STATUS_OPTIONS,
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

interface OutreachManagerProps {
  campaigns: Campaign[];
  contacts: Contact[];
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
}

interface SequenceDraftStep {
  key: string;
  delaySeconds: string;
  subjectTemplate: string;
  bodyTemplate: string;
  bodyFormat: CampaignMessageFormat;
}

const FOLLOW_UP_PROGRESSION_STYLES: Record<FollowUpProgressionStatus, string> = {
  pending: "bg-surface-container-high text-on-surface-variant",
  active: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  completed: "bg-secondary-container text-on-secondary-container",
  stopped: "bg-surface-container-high text-on-surface-variant",
  blocked: "bg-error-container/30 text-error",
  failed: "bg-error-container/40 text-error",
  uncertain: "bg-error-container/30 text-error",
  cancelled: "bg-surface-container-high text-on-surface-variant",
};

const FOLLOW_UP_SEQUENCE_EDITABLE_STATUSES: CampaignStatus[] = [
  "draft",
  "in_review",
  "approved",
];

function newSequenceStepKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function sequenceDraftFromServer(sequence: FollowUpSequence): SequenceDraftStep[] {
  return sequence.steps.map((step) => ({
    key: step.id,
    delaySeconds: String(step.delay_seconds),
    subjectTemplate: step.subject_template,
    bodyTemplate: step.body_template,
    bodyFormat: step.body_format,
  }));
}

const inputClass =
  "w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";
const labelClass =
  "mb-1 block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant";

const STATUS_STYLES: Record<CampaignStatus, string> = {
  draft: "bg-surface-container-high text-on-surface-variant",
  in_review: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  approved: "bg-secondary-container text-on-secondary-container",
  scheduled: "bg-secondary-fixed/50 text-on-secondary-fixed-variant",
  active: "bg-primary text-on-primary",
  paused: "bg-error-container/30 text-error",
  completed: "bg-surface-container-high text-on-surface-variant",
  cancelled: "bg-error-container/40 text-error",
};

const RECIPIENT_STYLES: Record<CampaignRecipientStatus, string> = {
  pending_review: "bg-primary-fixed/40 text-on-primary-fixed-variant",
  approved: "bg-secondary-container text-on-secondary-container",
  excluded: "bg-error-container/40 text-error",
  queued: "bg-surface-container-high text-on-surface-variant",
  sent: "bg-secondary-fixed/50 text-on-secondary-fixed-variant",
  failed: "bg-error-container/40 text-error",
  replied: "bg-secondary text-on-secondary",
  opted_out: "bg-error-container/40 text-error",
};

function statusLabel(status: CampaignStatus): string {
  return (
    CAMPAIGN_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
    status
  );
}

function recipientStatusLabel(status: CampaignRecipientStatus): string {
  return (
    RECIPIENT_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
    status
  );
}

function formatDate(value: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function OutreachManager({
  campaigns,
  contacts,
  onRefresh,
  onSuccess,
}: OutreachManagerProps) {
  const { api, workspace } = useWorkspace();
  const canManage = canManageCampaigns(workspace?.role);
  const canApprove = canApproveCampaigns(workspace?.role);
  const canActivate = canActivateCampaigns(workspace?.role);
  const canPause = canPauseCampaigns(workspace?.role);
  const canResume = canResumeCampaigns(workspace?.role);
  const canCancel = canCancelCampaigns(workspace?.role);
  const canReadDelivery = canReadDeliveries(workspace?.role);
  const canManageDelivery = canManageDeliveries(workspace?.role);
  const canReadSenders = canReadSenderAccounts(workspace?.role);

  const [selectedId, setSelectedId] = useState<string | null>(
    campaigns[0]?.id ?? null
  );
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [approvals, setApprovals] = useState<CampaignApproval[]>([]);
  const [followUpSequence, setFollowUpSequence] =
    useState<FollowUpSequence | null>(null);
  const [followUpProgress, setFollowUpProgress] = useState<FollowUpProgress[]>(
    []
  );
  const [sequenceSteps, setSequenceSteps] = useState<SequenceDraftStep[]>([]);
  const [sequenceSaving, setSequenceSaving] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [senderAccounts, setSenderAccounts] = useState<SenderAccount[]>([]);
  const [senderAccountId, setSenderAccountId] = useState("");
  const [execution, setExecution] = useState<CampaignExecution | null>(null);
  const [deliveryAttempts, setDeliveryAttempts] = useState<DeliveryAttempt[]>([]);
  const [deliverySettings, setDeliverySettings] =
    useState<DeliverySettings | null>(null);
  const [deliveryBusy, setDeliveryBusy] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [updating, setUpdating] = useState(false);

  const [contactId, setContactId] = useState("");
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [approvalComment, setApprovalComment] = useState("");

  const [eligibility, setEligibility] = useState<
    Record<string, RecipientEligibility>
  >({});
  const [draftRecipientId, setDraftRecipientId] = useState<string | null>(null);
  const [draftSubject, setDraftSubject] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftFormat, setDraftFormat] = useState<"plain_text" | "html">(
    "plain_text"
  );
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);

  useEffect(() => {
    if (campaigns.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedId(null);
      return;
    }
    if (!selectedId || !campaigns.some((campaign) => campaign.id === selectedId)) {
      setSelectedId(campaigns[0].id);
    }
  }, [campaigns, selectedId]);

  const loadExecutionData = useCallback(
    async (campaignId: string) => {
      if (!workspace || !canReadDelivery) {
        setExecution(null);
        setDeliveryAttempts([]);
        return;
      }
      try {
        const current = await api.get<CampaignExecution>(
          `/workspaces/${workspace.id}/campaigns/${campaignId}/execution`
        );
        setExecution(current);
        const attempts = await api.get<DeliveryAttempt[]>(
          `/workspaces/${workspace.id}/campaigns/${campaignId}/delivery-attempts`
        );
        setDeliveryAttempts(attempts);
      } catch (loadError) {
        if (!(loadError instanceof ApiError && loadError.status === 404)) {
          setError(
            formatApiError(loadError, "Unable to load delivery execution.")
          );
        }
        setExecution(null);
        setDeliveryAttempts([]);
      }
    },
    [api, canReadDelivery, workspace]
  );

  const loadDetail = useCallback(async () => {
    if (!workspace || !selectedId) {
      setDetail(null);
      setRecipients([]);
      setApprovals([]);
      setFollowUpSequence(null);
      setSequenceSteps([]);
      setFollowUpProgress([]);
      return;
    }
    setDetailLoading(true);
    setError(null);
    try {
      const [
        campaign,
        recipientList,
        approvalList,
        sequence,
        progressList,
      ] = await Promise.all([
        api.get<CampaignDetail>(
          `/workspaces/${workspace.id}/campaigns/${selectedId}`
        ),
        api.get<CampaignRecipient[]>(
          `/workspaces/${workspace.id}/campaigns/${selectedId}/recipients`
        ),
        api.get<CampaignApproval[]>(
          `/workspaces/${workspace.id}/campaigns/${selectedId}/approvals`
        ),
        api.get<FollowUpSequence>(
          `/workspaces/${workspace.id}/campaigns/${selectedId}/follow-up-sequence`
        ),
        api.get<FollowUpProgress[]>(
          `/workspaces/${workspace.id}/campaigns/${selectedId}/follow-up-progress`
        ),
      ]);
      setDetail(campaign);
      setRecipients(recipientList);
      setApprovals(approvalList);
      setFollowUpSequence(sequence);
      setSequenceSteps(sequenceDraftFromServer(sequence));
      setFollowUpProgress(progressList);
      setSenderAccountId(campaign.sender_account_id ?? "");
      await loadExecutionData(selectedId);
    } catch (loadError) {
      setError(
        formatApiError(loadError, "Unable to load the outreach campaign.")
      );
      setDetail(null);
      setRecipients([]);
      setApprovals([]);
      setFollowUpSequence(null);
      setSequenceSteps([]);
      setFollowUpProgress([]);
    } finally {
      setDetailLoading(false);
    }
  }, [api, loadExecutionData, selectedId, workspace]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!workspace || !canReadSenders) return;
    void api
      .get<SenderAccount[]>(`/workspaces/${workspace.id}/sender-accounts`)
      .then(setSenderAccounts)
      .catch(() => setSenderAccounts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id, canReadSenders]);

  useEffect(() => {
    if (!workspace || !canReadDelivery) return;
    void api
      .get<DeliverySettings>(`/workspaces/${workspace.id}/delivery-settings`)
      .then(setDeliverySettings)
      .catch(() => setDeliverySettings(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id, canReadDelivery]);

  const refreshAll = async () => {
    await onRefresh();
    await loadDetail();
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || creating) return;
    if (!createName.trim()) {
      setError("Campaign name is required.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const created = await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns`,
        {
          name: createName.trim(),
          description: createDescription.trim() || null,
        }
      );
      setCreateName("");
      setCreateDescription("");
      setShowCreate(false);
      setSelectedId(created.id);
      await onRefresh();
      setDetail(created);
      onSuccess("Draft campaign created.");
    } catch (createError) {
      setError(formatApiError(createError, "Unable to create the campaign."));
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || !detail || updating) return;
    if (!editName.trim()) {
      setError("Campaign name is required.");
      return;
    }
    setUpdating(true);
    setError(null);
    try {
      await api.patch<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}`,
        {
          name: editName.trim(),
          description: editDescription.trim() || null,
        }
      );
      setShowEdit(false);
      await refreshAll();
      onSuccess(
        "Campaign updated. Any previous approval was invalidated if the campaign had been approved."
      );
    } catch (updateError) {
      setError(formatApiError(updateError, "Unable to update the campaign."));
    } finally {
      setUpdating(false);
    }
  };

  const handleAddRecipient = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!workspace || !detail || addingRecipient || !contactId) return;
    setAddingRecipient(true);
    setError(null);
    try {
      const recipient = await api.post<CampaignRecipient>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients`,
        { contact_id: contactId }
      );
      setContactId("");
      await refreshAll();
      setEligibility((current) => {
        const next = { ...current };
        delete next[recipient.id];
        return next;
      });
      onSuccess(
        recipient.status === "excluded"
          ? "Recipient added with an exclusion warning."
          : recipient.status === "pending_review"
            ? "Recipient added and requires review."
            : "Recipient added and approved for preparation."
      );
    } catch (addError) {
      setError(formatApiError(addError, "Unable to add the recipient."));
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleReviewRecipient = async (
    recipientId: string,
    status: "approved" | "excluded"
  ) => {
    if (!workspace || !detail || actionBusy) return;
    const reason = status === "excluded" ? "Excluded during manual review" : null;
    setActionBusy(recipientId);
    setError(null);
    try {
      await api.post<CampaignRecipient>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients/${recipientId}/review`,
        { status, reason }
      );
      await refreshAll();
      onSuccess(
        status === "approved"
          ? "Recipient approved for campaign preparation."
          : "Recipient excluded."
      );
    } catch (reviewError) {
      setError(formatApiError(reviewError, "Unable to review the recipient."));
    } finally {
      setActionBusy(null);
    }
  };

  const handleRemoveRecipient = async (recipientId: string) => {
    if (!workspace || !detail || actionBusy) return;
    setActionBusy(recipientId);
    setError(null);
    try {
      await api.delete(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients/${recipientId}`
      );
      if (draftRecipientId === recipientId) {
        setDraftRecipientId(null);
      }
      await refreshAll();
      onSuccess("Recipient removed.");
    } catch (removeError) {
      setError(formatApiError(removeError, "Unable to remove the recipient."));
    } finally {
      setActionBusy(null);
    }
  };

  const handleEligibility = async (recipientId: string) => {
    if (!workspace || !detail || actionBusy) return;
    setActionBusy(recipientId);
    setError(null);
    try {
      const result = await api.get<RecipientEligibility>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients/${recipientId}/eligibility`
      );
      setEligibility((current) => ({ ...current, [recipientId]: result }));
    } catch (eligibilityError) {
      setError(
        formatApiError(eligibilityError, "Unable to evaluate eligibility.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  const openDraft = async (recipient: CampaignRecipient) => {
    if (!workspace || !detail) return;
    setDraftRecipientId(recipient.id);
    setDraftSubject("");
    setDraftBody("");
    setDraftFormat("plain_text");
    setDraftLoading(true);
    setError(null);
    try {
      const draft = await api.get<MessageDraft>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients/${recipient.id}/message-draft`
      );
      setDraftSubject(draft.subject);
      setDraftBody(draft.body);
      setDraftFormat(draft.body_format);
    } catch (draftError) {
      if (!(draftError instanceof ApiError && draftError.status === 404)) {
        setError(formatApiError(draftError, "Unable to load the message draft."));
      }
    } finally {
      setDraftLoading(false);
    }
  };

  const saveDraft = async () => {
    if (!workspace || !detail || !draftRecipientId || draftSaving) return;
    setDraftSaving(true);
    setError(null);
    try {
      await api.put<MessageDraft>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/recipients/${draftRecipientId}/message-draft`,
        {
          subject: draftSubject,
          body: draftBody,
          body_format: draftFormat,
          status: "ready",
        }
      );
      await refreshAll();
      onSuccess("Message draft saved.");
    } catch (draftError) {
      setError(formatApiError(draftError, "Unable to save the message draft."));
    } finally {
      setDraftSaving(false);
    }
  };

  const runCampaignAction = async (
    action: "submit-review" | "approve" | "reject" | "pause" | "cancel",
    successMessage: string,
  ) => {
    if (!workspace || !detail || actionBusy) return;
    setActionBusy(action);
    setError(null);
    try {
      await api.post<CampaignDetail>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/${action}`,
        action === "approve" || action === "reject"
          ? { comment: approvalComment.trim() || null }
          : {}
      );
      setApprovalComment("");
      await refreshAll();
      onSuccess(successMessage);
    } catch (actionError) {
      setError(formatApiError(actionError, "The campaign action failed."));
    } finally {
      setActionBusy(null);
    }
  };

  const assignSender = async () => {
    if (!workspace || !detail || !senderAccountId || actionBusy) return;
    setActionBusy("assign-sender");
    setError(null);
    try {
      await api.put(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/sender-account`,
        { sender_account_id: senderAccountId }
      );
      await refreshAll();
      onSuccess(
        "Sender account assigned. The campaign revision and approval state were updated."
      );
    } catch (assignError) {
      setError(
        formatApiError(assignError, "Unable to assign the sender account.")
      );
    } finally {
      setActionBusy(null);
    }
  };

  const updateSequenceStep = (
    key: string,
    patch: Partial<SequenceDraftStep>
  ) => {
    setSequenceSteps((current) =>
      current.map((step) =>
        step.key === key ? { ...step, ...patch } : step
      )
    );
  };

  const addSequenceStep = () => {
    if (!followUpSequence) return;
    if (sequenceSteps.length >= followUpSequence.max_steps) {
      setError(
        `A follow-up sequence can contain at most ${followUpSequence.max_steps} steps.`
      );
      return;
    }
    setSequenceSteps((current) => [
      ...current,
      {
        key: newSequenceStepKey(),
        delaySeconds: String(followUpSequence.min_delay_seconds),
        subjectTemplate: "",
        bodyTemplate: "",
        bodyFormat: "plain_text",
      },
    ]);
  };

  const removeSequenceStep = (key: string) => {
    setSequenceSteps((current) => current.filter((step) => step.key !== key));
  };

  const moveSequenceStep = (index: number, direction: -1 | 1) => {
    setSequenceSteps((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const saveFollowUpSequence = async () => {
    if (!workspace || !detail || !followUpSequence || sequenceSaving) return;
    if (!FOLLOW_UP_SEQUENCE_EDITABLE_STATUSES.includes(detail.status)) return;
    const steps = [];
    for (let index = 0; index < sequenceSteps.length; index += 1) {
      const step = sequenceSteps[index];
      const delay = Number.parseInt(step.delaySeconds, 10);
      const subject = step.subjectTemplate.trim();
      const body = step.bodyTemplate.trim();
      if (
        !Number.isInteger(delay) ||
        String(delay) !== step.delaySeconds.trim() ||
        delay < followUpSequence.min_delay_seconds ||
        delay > followUpSequence.max_delay_seconds
      ) {
        setError(
          `Follow-up step ${index + 1} delay must be a whole number of seconds between ${followUpSequence.min_delay_seconds} and ${followUpSequence.max_delay_seconds}.`
        );
        return;
      }
      if (!subject || !body) {
        setError(
          `Follow-up step ${index + 1} requires both a subject and body template.`
        );
        return;
      }
      steps.push({
        position: index + 1,
        delay_seconds: delay,
        subject_template: subject,
        body_template: body,
        body_format: step.bodyFormat,
      });
    }
    setSequenceSaving(true);
    setError(null);
    try {
      const saved = await api.put<FollowUpSequence>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/follow-up-sequence`,
        { steps }
      );
      setFollowUpSequence(saved);
      setSequenceSteps(sequenceDraftFromServer(saved));
      await refreshAll();
      onSuccess(
        "Follow-up sequence saved. A changed sequence creates a new campaign revision and invalidates prior approval."
      );
    } catch (sequenceError) {
      setError(
        formatApiError(
          sequenceError,
          "Unable to save the follow-up sequence."
        )
      );
    } finally {
      setSequenceSaving(false);
    }
  };

  const activateCampaign = async () => {
    if (!workspace || !detail || deliveryBusy) return;
    setDeliveryBusy("activate");
    setError(null);
    try {
      await api.post<CampaignExecution>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/activate`,
        {}
      );
      await refreshAll();
      await loadExecutionData(detail.id);
      onSuccess(
        "Execution activated. Messages are queued and still subject to the pre-send safety gate."
      );
    } catch (activateError) {
      setError(
        formatApiError(activateError, "Unable to activate the campaign.")
      );
    } finally {
      setDeliveryBusy(null);
    }
  };

  const runExecutionAction = async (
    action: "pause" | "resume" | "cancel"
  ) => {
    if (!workspace || !detail || deliveryBusy) return;
    setDeliveryBusy(action);
    setError(null);
    try {
      await api.post<CampaignExecution>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/execution/${action}`,
        {}
      );
      await refreshAll();
      await loadExecutionData(detail.id);
      onSuccess(
        action === "pause"
          ? "Campaign execution paused."
          : action === "resume"
            ? "Campaign execution resumed."
            : "Campaign execution cancelled."
      );
    } catch (actionError) {
      setError(
        formatApiError(actionError, "Unable to change campaign execution.")
      );
    } finally {
      setDeliveryBusy(null);
    }
  };

  const processDeliveries = async () => {
    if (!workspace || !detail || deliveryBusy) return;
    setDeliveryBusy("process");
    setError(null);
    try {
      const result = await api.post<DeliveryProcessResult>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/execution/process`,
        { limit: 20 }
      );
      await loadExecutionData(detail.id);
      await loadDetail();
      onSuccess(
        `Processed ${result.processed_count} due delivery attempt(s).`
      );
    } catch (processError) {
      setError(
        formatApiError(processError, "Unable to process delivery attempts.")
      );
    } finally {
      setDeliveryBusy(null);
    }
  };

  const recoverDeliveries = async () => {
    if (!workspace || !detail || deliveryBusy) return;
    setDeliveryBusy("recover");
    setError(null);
    try {
      const result = await api.post<DeliveryRecoveryResult>(
        `/workspaces/${workspace.id}/campaigns/${detail.id}/execution/recover`,
        {}
      );
      await loadExecutionData(detail.id);
      onSuccess(result.message);
    } catch (recoverError) {
      setError(
        formatApiError(recoverError, "Unable to recover delivery attempts.")
      );
    } finally {
      setDeliveryBusy(null);
    }
  };

  const toggleEmergencyStop = async () => {
    if (!workspace || !deliverySettings || deliveryBusy) return;
    setDeliveryBusy("emergency");
    setError(null);
    try {
      const updated = await api.put<DeliverySettings>(
        `/workspaces/${workspace.id}/delivery-settings`,
        { emergency_stop: !deliverySettings.emergency_stop }
      );
      setDeliverySettings(updated);
      onSuccess(
        updated.emergency_stop
          ? "Workspace delivery emergency stop is active."
          : "Workspace delivery emergency stop was cleared."
      );
    } catch (stopError) {
      setError(
        formatApiError(stopError, "Unable to change the emergency stop.")
      );
    } finally {
      setDeliveryBusy(null);
    }
  };

  const draftRecipient = recipients.find(
    (recipient) => recipient.id === draftRecipientId
  );
  const progressByRecipient = new Map(
    followUpProgress.map((item) => [item.campaign_recipient_id, item])
  );
  const sequenceEditable =
    detail !== null &&
    canManage &&
    FOLLOW_UP_SEQUENCE_EDITABLE_STATUSES.includes(detail.status);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-on-surface">Outreach campaigns</h2>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            Prepare and approve a campaign first. Delivery begins only after
            explicit activation and every send passes the current safety gate.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setShowCreate((current) => !current);
              setError(null);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary"
          >
            <span className="material-symbols-outlined text-[15px]">
              {showCreate ? "close" : "add"}
            </span>
            {showCreate ? "Cancel" : "New campaign"}
          </button>
        )}
      </div>

      {showCreate && canManage && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="campaign-name">
                Campaign name
              </label>
              <input
                id="campaign-name"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                className={inputClass}
                placeholder="e.g. EMEA operations outreach"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="campaign-description">
                Description
              </label>
              <input
                id="campaign-description"
                value={createDescription}
                onChange={(event) => setCreateDescription(event.target.value)}
                className={inputClass}
                placeholder="Optional internal context"
              />
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-50"
            >
              {creating ? "Creating…" : "Create draft"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-error/25 bg-error-container/20 px-4 py-3">
          <p className="text-xs font-semibold text-error">Outreach action failed</p>
          <p className="mt-1 text-[11px] text-on-surface-variant">{error}</p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-2">
          {campaigns.length === 0 && (
            <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-6 text-center">
              <span className="material-symbols-outlined text-2xl text-outline">
                campaign
              </span>
              <p className="mt-2 text-xs font-semibold text-on-surface">
                No campaigns yet
              </p>
              <p className="mt-1 text-[11px] text-on-surface-variant">
                Create a draft to prepare recipients and messages.
              </p>
            </div>
          )}
          {campaigns.map((campaign) => (
            <button
              key={campaign.id}
              type="button"
              onClick={() => setSelectedId(campaign.id)}
              className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                campaign.id === selectedId
                  ? "border-primary/40 bg-primary-fixed/20"
                  : "border-outline-variant/25 bg-surface-container-lowest hover:bg-surface-container-low"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-on-surface">
                  {campaign.name}
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${STATUS_STYLES[campaign.status]}`}
                >
                  {statusLabel(campaign.status)}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-on-surface-variant">
                Revision {campaign.revision} · {campaign.channel}
              </p>
            </button>
          ))}
        </aside>

        <section className="min-w-0 rounded-xl border border-outline-variant/25 bg-surface-container-lowest p-4">
          {detailLoading && (
            <div className="space-y-2">
              {[1, 2].map((item) => (
                <div
                  key={item}
                  className="h-16 animate-pulse rounded-lg bg-surface-container-low"
                />
              ))}
            </div>
          )}

          {!detailLoading && !detail && (
            <p className="p-6 text-center text-xs text-on-surface-variant">
              Select a campaign to prepare it.
            </p>
          )}

          {!detailLoading && detail && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-extrabold text-on-surface">
                      {detail.name}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${STATUS_STYLES[detail.status]}`}
                    >
                      {statusLabel(detail.status)}
                    </span>
                    <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[9px] font-bold text-on-surface-variant">
                      Revision {detail.revision}
                    </span>
                    {detail.latest_approval && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                          detail.latest_approval.status === "approved"
                            ? "bg-secondary-container text-on-secondary-container"
                            : "bg-error-container/40 text-error"
                        }`}
                      >
                        Approval {detail.latest_approval.status} · rev{" "}
                        {detail.latest_approval.campaign_revision}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 max-w-2xl text-[11px] text-on-surface-variant">
                    {detail.description ?? "No campaign description recorded."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canManage &&
                    ["draft", "in_review", "approved"].includes(
                      detail.status
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditName(detail.name);
                          setEditDescription(detail.description ?? "");
                          setShowEdit((current) => !current);
                          setError(null);
                        }}
                        className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface-variant"
                      >
                        {showEdit ? "Cancel edit" : "Edit details"}
                      </button>
                    )}
                  {canManage && detail.status === "draft" && (
                    <button
                      type="button"
                      onClick={() =>
                        void runCampaignAction(
                          "submit-review",
                          "Campaign submitted for review.",
                        )
                      }
                      disabled={actionBusy !== null}
                      className="h-8 rounded-lg bg-primary px-3 text-[11px] font-semibold text-on-primary disabled:opacity-50"
                    >
                      {actionBusy === "submit-review"
                        ? "Submitting…"
                        : "Submit for review"}
                    </button>
                  )}
                  {canApprove && detail.status === "in_review" && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void runCampaignAction(
                            "approve",
                            "Campaign revision approved.",
                          )
                        }
                        disabled={actionBusy !== null}
                        className="h-8 rounded-lg bg-secondary px-3 text-[11px] font-semibold text-on-secondary disabled:opacity-50"
                      >
                        Approve preparation
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void runCampaignAction(
                            "reject",
                            "Campaign returned to draft.",
                          )
                        }
                        disabled={actionBusy !== null}
                        className="h-8 rounded-lg border border-error/30 px-3 text-[11px] font-semibold text-error disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {canManage &&
                    !["completed", "cancelled"].includes(detail.status) && (
                      <button
                        type="button"
                        onClick={() =>
                          execution &&
                          ["active", "paused"].includes(execution.status)
                            ? void runExecutionAction("cancel")
                            : void runCampaignAction(
                                "cancel",
                                "Campaign cancelled.",
                              )
                        }
                        disabled={actionBusy !== null || deliveryBusy !== null}
                        className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[11px] font-semibold text-on-surface-variant disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}
                </div>
              </div>

              {showEdit && (
                <form
                  onSubmit={handleUpdate}
                  className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className={labelClass} htmlFor="edit-campaign-name">
                        Campaign name
                      </label>
                      <input
                        id="edit-campaign-name"
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        className={labelClass}
                        htmlFor="edit-campaign-description"
                      >
                        Description
                      </label>
                      <input
                        id="edit-campaign-description"
                        value={editDescription}
                        onChange={(event) =>
                          setEditDescription(event.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-[10px] text-on-surface-variant">
                      Editing an approved or in-review campaign returns it to
                      draft with a new revision.
                    </p>
                    <button
                      type="submit"
                      disabled={updating}
                      className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                    >
                      {updating ? "Saving…" : "Save changes"}
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-lg bg-surface-container-low px-3 py-2 text-[10px] text-on-surface-variant">
                Approval prepares the campaign revision only. Email is sent only
                after explicit activation, and every send is rechecked against
                approval, sender connectivity, recipient eligibility, suppression,
                limits, quiet hours and emergency stops.
                {detail.status === "in_review" &&
                  " The campaign creator cannot approve their own campaign."}
              </div>

              {canReadSenders &&
                ["draft", "in_review", "approved"].includes(detail.status) && (
                  <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-on-surface">
                          Sender account
                        </h4>
                        <p className="mt-0.5 text-[10px] text-on-surface-variant">
                          The approval is bound to this exact revision and sender
                          account. Changing it creates a new revision and
                          invalidates approval.
                        </p>
                      </div>
                      <span className="text-[10px] text-on-surface-variant">
                        {detail.sender_account_id
                          ? "Sender assigned"
                          : "No sender assigned"}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Campaign sender account"
                        value={senderAccountId}
                        onChange={(event) => setSenderAccountId(event.target.value)}
                        className="h-8 max-w-md rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-2 text-[11px] text-on-surface"
                      >
                        <option value="">Select an active sender…</option>
                        {senderAccounts.map((sender) => (
                          <option key={sender.id} value={sender.id}>
                            {sender.name} · {sender.from_email} ·{" "}
                            {sender.connection_status} · identity{" "}
                            {sender.identity_status}
                          </option>
                        ))}
                      </select>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => void assignSender()}
                          disabled={
                            !senderAccountId ||
                            actionBusy === "assign-sender"
                          }
                          className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                        >
                          {actionBusy === "assign-sender"
                            ? "Assigning…"
                            : "Assign sender"}
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-[10px] text-on-surface-variant">
                      SMTP connection success does not verify ownership of the From
                      address or domain. Production delivery remains blocked for
                      unverified sender identities.
                    </p>
                  </div>
                )}

              {followUpSequence && (
                <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-on-surface">
                        Follow-up sequence
                      </h4>
                      <p className="mt-0.5 text-[10px] text-on-surface-variant">
                        Finite sequence (maximum {followUpSequence.max_steps}{" "}
                        steps). A step is scheduled only after the previous
                        campaign message or follow-up is accepted by SMTP.
                        Saving a changed sequence creates a new campaign
                        revision and invalidates prior approval.
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[9px] font-bold text-on-surface-variant">
                      Sequence revision {followUpSequence.revision}
                    </span>
                  </div>
                  {sequenceSteps.length === 0 ? (
                    <p className="mt-2 text-[10px] text-on-surface-variant">
                      No follow-up steps configured. Only the initial campaign
                      message is sent.
                    </p>
                  ) : (
                    <ol className="mt-2 space-y-2">
                      {sequenceSteps.map((step, index) => (
                        <li
                          key={step.key}
                          className="rounded-lg border border-outline-variant/20 bg-surface-container-lowest px-2.5 py-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[10px] font-bold text-on-surface">
                              Step {index + 1}
                            </p>
                            {sequenceEditable && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => moveSequenceStep(index, -1)}
                                  disabled={index === 0}
                                  className="rounded border border-outline-variant/35 px-2 py-1 text-[9px] font-semibold text-on-surface-variant disabled:opacity-40"
                                >
                                  Move up
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveSequenceStep(index, 1)}
                                  disabled={index === sequenceSteps.length - 1}
                                  className="rounded border border-outline-variant/35 px-2 py-1 text-[9px] font-semibold text-on-surface-variant disabled:opacity-40"
                                >
                                  Move down
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeSequenceStep(step.key)}
                                  className="rounded border border-error/25 px-2 py-1 text-[9px] font-semibold text-error"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </div>
                          {sequenceEditable ? (
                            <div className="mt-2 grid gap-2 sm:grid-cols-[160px_minmax(0,1fr)]">
                              <div>
                                <label
                                  className={labelClass}
                                  htmlFor={`follow-up-delay-${step.key}`}
                                >
                                  Delay (seconds)
                                </label>
                                <input
                                  id={`follow-up-delay-${step.key}`}
                                  value={step.delaySeconds}
                                  onChange={(event) =>
                                    updateSequenceStep(step.key, {
                                      delaySeconds: event.target.value,
                                    })
                                  }
                                  inputMode="numeric"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label
                                  className={labelClass}
                                  htmlFor={`follow-up-subject-${step.key}`}
                                >
                                  Subject template
                                </label>
                                <input
                                  id={`follow-up-subject-${step.key}`}
                                  value={step.subjectTemplate}
                                  onChange={(event) =>
                                    updateSequenceStep(step.key, {
                                      subjectTemplate: event.target.value,
                                    })
                                  }
                                  placeholder="e.g. Following up, {{recipient_name}}"
                                  className={inputClass}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label
                                  className={labelClass}
                                  htmlFor={`follow-up-body-${step.key}`}
                                >
                                  Body template
                                </label>
                                <textarea
                                  id={`follow-up-body-${step.key}`}
                                  value={step.bodyTemplate}
                                  onChange={(event) =>
                                    updateSequenceStep(step.key, {
                                      bodyTemplate: event.target.value,
                                    })
                                  }
                                  rows={3}
                                  placeholder="Plain-text follow-up body using supported variables only"
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label
                                  className={labelClass}
                                  htmlFor={`follow-up-format-${step.key}`}
                                >
                                  Format
                                </label>
                                <select
                                  id={`follow-up-format-${step.key}`}
                                  value={step.bodyFormat}
                                  onChange={(event) =>
                                    updateSequenceStep(step.key, {
                                      bodyFormat: event.target
                                        .value as CampaignMessageFormat,
                                    })
                                  }
                                  className="h-8 w-full rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-2 text-[11px] text-on-surface"
                                >
                                  <option value="plain_text">Plain text</option>
                                  <option value="html">HTML</option>
                                </select>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-1 space-y-0.5 text-[10px] text-on-surface-variant">
                              <p>
                                Delay: {step.delaySeconds} seconds after prior
                                acceptance · {step.bodyFormat}
                              </p>
                              <p className="font-semibold text-on-surface">
                                Subject: {step.subjectTemplate}
                              </p>
                              <p className="whitespace-pre-wrap">
                                Body: {step.bodyTemplate}
                              </p>
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  {sequenceEditable && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] text-on-surface-variant">
                        Supported variables: {"{{recipient_name}}"},{" "}
                        {"{{organisation_name}}"}, {"{{campaign_name}}"},{" "}
                        {"{{sender_name}}"}. Missing values render blank.
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={addSequenceStep}
                          disabled={
                            sequenceSteps.length >= followUpSequence.max_steps
                          }
                          className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant disabled:opacity-40"
                        >
                          Add step
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveFollowUpSequence()}
                          disabled={sequenceSaving}
                          className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                        >
                          {sequenceSaving ? "Saving…" : "Save sequence"}
                        </button>
                      </div>
                    </div>
                  )}
                  {followUpProgress.length > 0 && (
                    <p className="mt-2 text-[10px] text-on-surface-variant">
                      {followUpProgress.length} recipient follow-up{" "}
                      {followUpProgress.length === 1
                        ? "progression"
                        : "progressions"}{" "}
                      recorded. The sequence cannot be replaced once follow-ups
                      have been scheduled.
                    </p>
                  )}
                </div>
              )}

              {canReadDelivery && (
                <div className="rounded-xl border border-outline-variant/25 bg-surface-container-low p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-on-surface">
                        Delivery execution
                      </h4>
                      <p className="mt-0.5 text-[10px] text-on-surface-variant">
                        SMTP acceptance means the server accepted the message for
                        processing. It is not proof of inbox delivery or a reply.
                      </p>
                    </div>
                    {deliverySettings && (
                      <button
                        type="button"
                        onClick={() => void toggleEmergencyStop()}
                        disabled={!canManageDelivery || deliveryBusy === "emergency"}
                        className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase ${
                          deliverySettings.emergency_stop
                            ? "bg-error text-on-error"
                            : "bg-secondary-container text-on-secondary-container"
                        } disabled:opacity-50`}
                      >
                        {deliverySettings.emergency_stop
                          ? "Emergency stop active"
                          : "Workspace sending enabled"}
                      </button>
                    )}
                  </div>

                  {deliverySettings && (
                    <p className="mt-1 text-[10px] text-on-surface-variant">
                      Limits: {deliverySettings.max_per_sender_per_hour}/sender/hour ·{" "}
                      {deliverySettings.max_per_campaign_per_hour}/campaign/hour
                      {deliverySettings.quiet_hours_start !== null
                        ? ` · quiet ${deliverySettings.quiet_hours_start}:00–${deliverySettings.quiet_hours_end}:00 ${deliverySettings.quiet_hours_timezone}`
                        : " · no quiet hours"}
                    </p>
                  )}

                  {execution ? (
                    <div className="mt-2 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-on-surface-variant">
                        <span className="rounded-full bg-surface-container-high px-2 py-0.5 font-bold uppercase text-on-surface">
                          {execution.status}
                        </span>
                        <span>Revision {execution.campaign_revision}</span>
                        <span>{execution.pending_count} pending</span>
                        <span>{execution.accepted_count} SMTP accepted</span>
                        <span>{execution.failed_count} failed</span>
                        <span>{execution.blocked_count} blocked</span>
                        <span>{execution.uncertain_count} uncertain</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {canPause && execution.status === "active" && (
                          <button
                            type="button"
                            onClick={() => void runExecutionAction("pause")}
                            disabled={deliveryBusy !== null}
                            className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant disabled:opacity-50"
                          >
                            Pause
                          </button>
                        )}
                        {canResume && execution.status === "paused" && (
                          <button
                            type="button"
                            onClick={() => void runExecutionAction("resume")}
                            disabled={deliveryBusy !== null}
                            className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                          >
                            Resume
                          </button>
                        )}
                        {canCancel &&
                          ["active", "paused"].includes(execution.status) && (
                            <button
                              type="button"
                              onClick={() => void runExecutionAction("cancel")}
                              disabled={deliveryBusy !== null}
                              className="h-8 rounded-lg border border-error/25 px-3 text-[10px] font-semibold text-error disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        {canManageDelivery && execution.status === "active" && (
                          <button
                            type="button"
                            onClick={() => void processDeliveries()}
                            disabled={deliveryBusy !== null}
                            className="h-8 rounded-lg bg-secondary px-3 text-[10px] font-semibold text-on-secondary disabled:opacity-50"
                          >
                            {deliveryBusy === "process"
                              ? "Processing…"
                              : "Process due deliveries"}
                          </button>
                        )}
                        {canManageDelivery && (
                          <button
                            type="button"
                            onClick={() => void recoverDeliveries()}
                            disabled={deliveryBusy !== null}
                            className="h-8 rounded-lg border border-outline-variant/35 px-3 text-[10px] font-semibold text-on-surface-variant disabled:opacity-50"
                          >
                            Recover stale
                          </button>
                        )}
                      </div>

                      {deliveryAttempts.length > 0 && (
                        <ul className="max-h-72 space-y-1 overflow-y-auto">
                          {deliveryAttempts.map((attempt) => (
                            <li
                              key={attempt.id}
                              className="rounded-lg bg-surface-container-lowest px-2.5 py-2 text-[10px]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-on-surface">
                                  {attempt.recipient_name ?? "Recipient"}
                                </span>
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                    attempt.status === "accepted"
                                      ? "bg-secondary-container text-on-secondary-container"
                                      : attempt.status === "failed" ||
                                          attempt.status === "blocked"
                                        ? "bg-error-container/40 text-error"
                                        : attempt.status === "uncertain"
                                          ? "bg-error-container/30 text-error"
                                          : "bg-surface-container-high text-on-surface-variant"
                                  }`}
                                >
                                  {attempt.status}
                                </span>
                              </div>
                              <p className="truncate text-on-surface-variant">
                                {attempt.recipient_email ?? "No email"} · attempt{" "}
                                {attempt.attempt_number} ·{" "}
                                {attempt.failure_category ?? "no failure"}
                              </p>
                              {attempt.failure_message && (
                                <p className="text-error">
                                  {attempt.failure_message}
                                </p>
                              )}
                              {attempt.next_retry_at && (
                                <p className="text-on-surface-variant">
                                  Retry at {formatDate(attempt.next_retry_at)}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : detail.status === "approved" && canActivate ? (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => void activateCampaign()}
                        disabled={deliveryBusy !== null}
                        className="h-8 rounded-lg bg-secondary px-3 text-[10px] font-semibold text-on-secondary disabled:opacity-50"
                      >
                        {deliveryBusy === "activate"
                          ? "Activating…"
                          : "Activate approved campaign"}
                      </button>
                      <p className="mt-1 text-[10px] text-on-surface-variant">
                        Activation revalidates approval, sender assignment,
                        connectivity and recipient readiness before creating
                        durable queued attempts.
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-[10px] text-on-surface-variant">
                      No execution exists. The campaign must be approved with a
                      valid sender before activation.
                    </p>
                  )}
                </div>
              )}

              {(detail.status === "draft" ||
                detail.status === "in_review") && (
                <div className="flex flex-wrap gap-2">
                  <input
                    value={approvalComment}
                    onChange={(event) => setApprovalComment(event.target.value)}
                    placeholder="Approval or rejection comment (optional)"
                    className={`${inputClass} max-w-md`}
                  />
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-4">
                {[
                  ["Recipients", detail.recipient_count],
                  ["Approved", detail.approved_recipient_count],
                  ["Pending review", detail.pending_recipient_count],
                  ["Messages", detail.message_draft_count],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-outline-variant/20 bg-surface-container-low px-3 py-2"
                  >
                    <p className="text-[9px] font-bold uppercase tracking-wider text-outline">
                      {label}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-on-surface">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-on-surface">
                    Recipients
                  </h4>
                  {canManage && detail.status === "draft" && (
                    <form
                      onSubmit={handleAddRecipient}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <select
                        aria-label="Select a contact to add"
                        value={contactId}
                        onChange={(event) => setContactId(event.target.value)}
                        className="h-8 max-w-xs rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-2 text-[11px] text-on-surface"
                      >
                        <option value="">Add a workspace contact…</option>
                        {contacts.map((contact) => (
                          <option key={contact.id} value={contact.id}>
                            {contact.full_name}
                            {contact.email ? ` · ${contact.email}` : " · no email"}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={!contactId || addingRecipient}
                        className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                      >
                        {addingRecipient ? "Adding…" : "Add"}
                      </button>
                    </form>
                  )}
                </div>

                <div className="mt-2 space-y-2">
                  {recipients.length === 0 && (
                    <p className="rounded-lg border border-dashed border-outline-variant/40 px-3 py-4 text-center text-[11px] text-on-surface-variant">
                      No recipients added. Missing email, suppression and risky
                      verification are surfaced as exclusion reasons.
                    </p>
                  )}
                  {recipients.map((recipient) => {
                    const liveEligibility = eligibility[recipient.id];
                    const recipientProgress = progressByRecipient.get(
                      recipient.id
                    );
                    return (
                      <div
                        key={recipient.id}
                        className="rounded-lg border border-outline-variant/25 bg-surface-container-low px-3 py-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-[11px] font-bold text-on-surface">
                                {recipient.recipient_name}
                              </p>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${RECIPIENT_STYLES[recipient.status]}`}
                              >
                                {recipientStatusLabel(recipient.status)}
                              </span>
                            </div>
                            <p className="truncate text-[10px] text-on-surface-variant">
                              {recipient.email}
                              {recipient.organisation_name
                                ? ` · ${recipient.organisation_name}`
                                : ""}
                            </p>
                            <p className="text-[9px] text-outline">
                              Verification: {recipient.email_verification_status} ·
                              Consent: {recipient.consent_status}
                            </p>
                            {recipient.exclusion_reason && (
                              <p className="mt-1 text-[10px] text-error">
                                {recipient.exclusion_reason}
                              </p>
                            )}
                            {recipient.eligibility_notes.map((note) => (
                              <p
                                key={note}
                                className="mt-0.5 text-[10px] text-on-surface-variant"
                              >
                                {note}
                              </p>
                            ))}
                            {recipient.follow_up_blocked && (
                              <div className="mt-1 rounded bg-error-container/20 px-2 py-1 text-[10px] text-error">
                                <p className="font-semibold">
                                  Follow-ups blocked
                                </p>
                                {recipient.follow_up_block_reason && (
                                  <p>{recipient.follow_up_block_reason}</p>
                                )}
                                {recipient.follow_up_blocked_at && (
                                  <p className="text-on-surface-variant">
                                    Blocked at{" "}
                                    {formatDate(recipient.follow_up_blocked_at)}
                                  </p>
                                )}
                              </div>
                            )}
                            {recipientProgress && (
                              <div className="mt-1 rounded bg-surface-container-lowest px-2 py-1 text-[10px]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${FOLLOW_UP_PROGRESSION_STYLES[recipientProgress.status]}`}
                                  >
                                    Follow-ups: {recipientProgress.status}
                                  </span>
                                  {recipientProgress.next_step_position !==
                                    null && (
                                    <span className="text-on-surface-variant">
                                      Next step{" "}
                                      {recipientProgress.next_step_position}
                                    </span>
                                  )}
                                  {recipientProgress.completed_at && (
                                    <span className="text-on-surface-variant">
                                      Completed{" "}
                                      {formatDate(
                                        recipientProgress.completed_at
                                      )}
                                    </span>
                                  )}
                                </div>
                                {recipientProgress.reason && (
                                  <p className="mt-0.5 text-error">
                                    {recipientProgress.reason}
                                  </p>
                                )}
                                {recipientProgress.runs.length > 0 && (
                                  <ul className="mt-1 space-y-1">
                                    {recipientProgress.runs.map((run) => (
                                      <li
                                        key={run.id}
                                        className="rounded bg-surface-container-low px-2 py-1"
                                      >
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-semibold text-on-surface">
                                            Step {run.step_position}
                                          </span>
                                          <span className="rounded-full bg-surface-container-high px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-surface-variant">
                                            {run.status}
                                          </span>
                                          {run.delivery_attempt_status && (
                                            <span className="text-on-surface-variant">
                                              Attempt:{" "}
                                              {run.delivery_attempt_status}
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-on-surface-variant">
                                          Scheduled{" "}
                                          {formatDate(run.scheduled_at)} · Due{" "}
                                          {formatDate(run.due_at)}
                                          {run.completed_at
                                            ? ` · Ended ${formatDate(run.completed_at)}`
                                            : ""}
                                        </p>
                                        {(run.failure_category ||
                                          run.failure_message) && (
                                          <p className="text-error">
                                            {run.failure_category
                                              ? `${run.failure_category}: `
                                              : ""}
                                            {run.failure_message ?? ""}
                                          </p>
                                        )}
                                        {run.reason &&
                                          run.reason !==
                                            run.failure_message && (
                                            <p className="text-on-surface-variant">
                                              {run.reason}
                                            </p>
                                          )}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                            {liveEligibility && (
                              <div className="mt-1 rounded bg-surface-container-lowest px-2 py-1 text-[10px]">
                                <p className="font-semibold text-on-surface">
                                  Live eligibility: {liveEligibility.status}
                                  {liveEligibility.suppressed
                                    ? " · suppressed"
                                    : ""}
                                </p>
                                {liveEligibility.reasons.length > 0 && (
                                  <p className="text-error">
                                    Reasons: {liveEligibility.reasons.join(", ")}
                                  </p>
                                )}
                                {liveEligibility.warnings.length > 0 && (
                                  <p className="text-on-surface-variant">
                                    {liveEligibility.warnings.join(" ")}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleEligibility(recipient.id)}
                              disabled={actionBusy === recipient.id}
                              className="rounded border border-outline-variant/35 px-2 py-1 text-[9px] font-semibold text-on-surface-variant"
                            >
                              Recheck
                            </button>
                            {canManage &&
                              recipient.status === "pending_review" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReviewRecipient(
                                        recipient.id,
                                        "approved",
                                      )
                                    }
                                    disabled={actionBusy === recipient.id}
                                    className="rounded bg-secondary-container px-2 py-1 text-[9px] font-semibold text-on-secondary-container"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleReviewRecipient(
                                        recipient.id,
                                        "excluded",
                                      )
                                    }
                                    disabled={actionBusy === recipient.id}
                                    className="rounded bg-error-container/40 px-2 py-1 text-[9px] font-semibold text-error"
                                  >
                                    Exclude
                                  </button>
                                </>
                              )}
                            {canManage &&
                              detail.status === "draft" &&
                              recipient.status !== "excluded" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void openDraft(recipient)}
                                    className="rounded border border-outline-variant/35 px-2 py-1 text-[9px] font-semibold text-on-surface-variant"
                                  >
                                    Message
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveRecipient(recipient.id)
                                    }
                                    disabled={actionBusy === recipient.id}
                                    className="rounded border border-error/25 px-2 py-1 text-[9px] font-semibold text-error"
                                  >
                                    Remove
                                  </button>
                                </>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {draftRecipientId && draftRecipient && (
                <div className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-on-surface">
                      Message draft · {draftRecipient.recipient_name}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setDraftRecipientId(null)}
                      className="text-[10px] font-semibold text-on-surface-variant"
                    >
                      Close
                    </button>
                  </div>
                  {draftLoading ? (
                    <p className="mt-2 text-[11px] text-on-surface-variant">
                      Loading draft…
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <input
                        value={draftSubject}
                        onChange={(event) => setDraftSubject(event.target.value)}
                        placeholder="Subject"
                        className={inputClass}
                      />
                      <textarea
                        value={draftBody}
                        onChange={(event) => setDraftBody(event.target.value)}
                        placeholder="Plain-text message body"
                        rows={5}
                        className={inputClass}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label="Message format"
                          value={draftFormat}
                          onChange={(event) =>
                            setDraftFormat(
                              event.target.value as "plain_text" | "html"
                            )
                          }
                          className="h-8 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-2 text-[11px] text-on-surface"
                        >
                          <option value="plain_text">Plain text</option>
                          <option value="html">HTML</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void saveDraft()}
                          disabled={draftSaving}
                          className="h-8 rounded-lg bg-primary px-3 text-[10px] font-semibold text-on-primary disabled:opacity-50"
                        >
                          {draftSaving ? "Saving…" : "Save draft"}
                        </button>
                      </div>
                      <p className="text-[10px] text-on-surface-variant">
                        Subject and body must be non-empty before submission.
                        Clientol does not generate message content.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h4 className="text-xs font-bold text-on-surface">
                  Approval history
                </h4>
                {approvals.length === 0 ? (
                  <p className="mt-1 text-[11px] text-on-surface-variant">
                    No approval decisions recorded.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {approvals.map((approval) => (
                      <li
                        key={approval.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low px-3 py-2 text-[10px]"
                      >
                        <span className="font-semibold uppercase text-on-surface">
                          {approval.status}
                        </span>
                        <span className="text-on-surface-variant">
                          Revision {approval.campaign_revision} ·{" "}
                          {formatDate(approval.decided_at)}
                        </span>
                        {approval.comment && (
                          <span className="w-full text-on-surface-variant">
                            {approval.comment}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
